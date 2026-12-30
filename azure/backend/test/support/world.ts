import { HttpRequest, type HttpResponseInit } from "@azure/functions";
import type { Config } from "../../src/config";
import { EntraTokenValidator } from "../../src/core/auth/tokenValidator";
import { TableStateStore, TableUsageStore } from "../../src/core/state/tableStores";
import { LogTelemetry } from "../../src/core/telemetry";
import { createAskHandler } from "../../src/functions/ask";
import { createConnectionTestHandler } from "../../src/functions/connectionTest";
import { createHealthHandler } from "../../src/functions/health";
import { createPrepareHandler } from "../../src/functions/prepare";
import { createGetSettingsHandler, createPutSettingsHandler } from "../../src/functions/settings";
import { createUsageCleanup } from "../../src/functions/usageCleanup";
import type { Handler, Runtime } from "../../src/http/handler";
import { createServices } from "../../src/services/container";
import { checkAnswer } from "./contract";
import { FakeModel } from "./fakeAzure";
import { FakeTable } from "./fakeTable";
import { API_APP, createToken, entraKeys, SPFX, TENANT, type TokenOptions } from "./tokens";

export const ALICE = "aaaaaaaa-0000-4000-8000-000000000001";
export const BOB = "bbbbbbbb-0000-4000-8000-000000000002";
export const EDDA = "eeeeeeee-0000-4000-8000-000000000003";
/** Administrator through the role in the token. */
export const ADMIN = "dddddddd-0000-4000-8000-000000000004";
/** Administrator because this person installed the backend. */
export const OWNER = "cccccccc-0000-4000-8000-000000000005";

export const ORIGIN = "https://contoso.sharepoint.com";
export const VPN = {
  title: "Reset the VPN client",
  url: `${ORIGIN}/sites/it/HDKnowledgeDocuments/vpn.html`,
  last_modified: "2026-11-02T09:00:00Z",
  passages: [{ heading: "VPN", text: "Sign out of the VPN client and sign in with the new password." }],
};
export const PRINTER = { title: "Printer rooms", url: `${ORIGIN}/sites/hr/Guides/printer.docx`, passages: [{ text: "The payroll printer is in room 4711." }] };

export const config: Config = {
  tenantId: TENANT,
  apiAppId: API_APP,
  sharePointOrigin: ORIGIN,
  identityClientId: "66666666-6666-4666-8666-666666666666",
  allowedClientIds: new Set([SPFX]),
  adminObjectIds: new Set([OWNER]),
  openAiEndpoint: "https://example.openai.azure.com",
  openAiResourceId: undefined,
  chatDeployment: "chat",
  tableEndpoint: "https://example.table.core.windows.net",
  monthlyQuestionCeiling: 2_000,
  dailyQuestionsPerUser: 30,
};

export type Operation = "health" | "connection-test" | "prepare" | "ask" | "get-settings" | "put-settings";

const ROUTES: Record<Operation, [string, string]> = {
  health: ["GET", "health"],
  "connection-test": ["GET", "connection-test"],
  ask: ["POST", "ask"],
  prepare: ["POST", "prepare"],
  "get-settings": ["GET", "settings"],
  "put-settings": ["PUT", "settings"],
};

export interface Answer {
  status: number;
  headers: Record<string, string>;
  // Tests read arbitrary fields of the JSON answer.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  body: any;
  raw: string;
}

/** The whole backend with real rules, real token checks and real store logic. Only the outside world is replaced. */
export class World {
  now = new Date("2026-12-25T10:00:00Z");
  readonly model = new FakeModel();
  readonly stateTable = new FakeTable();
  readonly usageTable = new FakeTable();
  readonly logLines: string[] = [];
  readonly runtime: Runtime;
  readonly cleanup: () => Promise<void>;
  private readonly handlers: Record<Operation, Handler>;

  constructor(overrides: Partial<Config> = {}, shared?: Pick<World, "stateTable">) {
    if (shared) this.stateTable = shared.stateTable;
    const settings = { ...config, ...overrides };
    const clock = (): Date => this.now;
    const telemetry = new LogTelemetry((line) => this.logLines.push(line));
    const services = createServices(
      settings,
      {
        validator: new EntraTokenValidator(settings, entraKeys, clock),
        chat: this.model,
        catalog: { retirementDate: async () => "2028-03-11" },
        state: new TableStateStore(this.stateTable.asClient(), { ceiling: settings.monthlyQuestionCeiling, defaultDaily: settings.dailyQuestionsPerUser }),
        usage: new TableUsageStore(this.usageTable.asClient()),
      },
      telemetry,
      clock,
    );
    this.runtime = { telemetry, clock, getServices: () => ({ ok: true, services }) };
    this.handlers = {
      health: createHealthHandler(this.runtime),
      "connection-test": createConnectionTestHandler(this.runtime),
      ask: createAskHandler(this.runtime),
      prepare: createPrepareHandler(this.runtime),
      "get-settings": createGetSettingsHandler(this.runtime),
      "put-settings": createPutSettingsHandler(this.runtime),
    };
    this.cleanup = createUsageCleanup(this.runtime);
  }

  async call(operation: Operation, options: { user?: string; token?: string | null; tokenOptions?: TokenOptions; body?: unknown; rawBody?: string; query?: Record<string, string> } = {}): Promise<Answer> {
    const { user } = options;
    const roles = user === ADMIN ? { roles: ["Helpdesk.Admin"] } : {};
    const token =
      options.token !== undefined
        ? options.token
        : user === undefined
          ? null
          : await createToken(user, { issuedAt: this.now, ...options.tokenOptions, claims: { ...roles, ...options.tokenOptions?.claims } });
    const [method, route] = ROUTES[operation];
    const text = options.rawBody ?? (options.body === undefined ? undefined : JSON.stringify(options.body));
    const request = new HttpRequest({
      method,
      url: `https://backend.example/api/${route}`,
      headers: { ...(token === null ? {} : { authorization: `Bearer ${token}` }), ...(text === undefined ? {} : { "content-type": "application/json" }) },
      ...(options.query === undefined ? {} : { query: options.query }),
      ...(text === undefined ? {} : { body: { string: text } }),
    });
    const response: HttpResponseInit = await this.handlers[operation](request);
    const raw = String(response.body);
    const answer: Answer = { status: response.status ?? 200, headers: response.headers as Record<string, string>, raw, body: JSON.parse(raw) as unknown };
    // Every answer in every test is checked against the contract file.
    checkAnswer(`/api/${route}`, method, answer.status, answer.headers["Content-Type"] ?? "", answer.body);
    return answer;
  }

  ask(user: string, question: string, extra: Record<string, unknown> = {}): Promise<Answer> {
    return this.call("ask", { user, body: { question, categories: [{ name: "Network", subcategories: ["VPN", "Wi-Fi"] }], articles: [VPN], ...extra } });
  }

  prepare(user: string, question: string, extra: Record<string, unknown> = {}): Promise<Answer> {
    return this.call("prepare", { user, body: { question, client_request_id: "7c9e6679-7425-40de-944b-e07fc1f90ae7", ...extra } });
  }

  async setState(state: "off" | "admins" | "everyone"): Promise<void> {
    const answer = await this.call("put-settings", { user: ADMIN, body: { state } });
    if (answer.status !== 200) throw new Error(`Could not set the state: ${answer.raw}`);
  }

  /** With AI on for everyone. */
  async open(): Promise<this> {
    await this.setState("everyone");
    return this;
  }

  get events(): Record<string, unknown>[] {
    return this.logLines.map((line) => JSON.parse(line) as Record<string, unknown>);
  }
}
