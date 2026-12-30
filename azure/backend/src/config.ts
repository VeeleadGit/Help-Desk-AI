/** Settings written by the Azure template. None of them is a secret. */
export interface Config {
  tenantId: string;
  apiAppId: string;
  sharePointOrigin: string;
  identityClientId: string;
  allowedClientIds: ReadonlySet<string>;
  /** Object IDs of the persons who may change the settings. The template enters who installed or updated. */
  adminObjectIds: ReadonlySet<string>;
  openAiEndpoint: string;
  openAiResourceId: string | undefined;
  chatDeployment: string;
  tableEndpoint: string;
  monthlyQuestionCeiling: number;
  dailyQuestionsPerUser: number;
}

export type ConfigResult = { ok: true; config: Config } | { ok: false; invalid: string[] };

const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DEPLOYMENT = /^[A-Za-z0-9._-]{1,64}$/;
const RESOURCE_ID =
  /^\/subscriptions\/[0-9a-f-]{36}\/resourceGroups\/[^/?#]+\/providers\/Microsoft\.CognitiveServices\/accounts\/[^/?#]+$/i;

/**
 * "SharePoint Online Web Client Extensibility": the client that requests tokens for SharePoint Framework apps.
 * An administrator can add the tenant's older client in HELPDESK_ALLOWED_CLIENT_IDS if needed.
 */
export const SPFX_CLIENT_ID = "08e18876-6177-487e-b8b5-cf950c1e598c";

/** Reads and checks all settings. Returns only the names of wrong settings, never their values. */
export function readConfig(env: Record<string, string | undefined>): ConfigResult {
  const invalid: string[] = [];

  const read = (name: string, valid: (value: string) => boolean): string => {
    const value = env[name]?.trim() ?? "";
    if (!valid(value)) invalid.push(name);
    return value;
  };
  const origin = (name: string, hostSuffix: RegExp): string => {
    const value = read(name, (text) => {
      const url = parseUrl(text);
      return (
        url !== undefined &&
        url.protocol === "https:" &&
        url.username === "" &&
        url.port === "" &&
        (url.pathname === "/" || url.pathname === "") &&
        url.search === "" &&
        hostSuffix.test(url.hostname)
      );
    });
    return parseUrl(value)?.origin ?? "";
  };
  const integer = (name: string, min: number, max: number, fallback?: number): number => {
    const text = env[name]?.trim();
    if ((text === undefined || text === "") && fallback !== undefined) return fallback;
    const value = Number(text);
    if (!text || !Number.isInteger(value) || value < min || value > max) invalid.push(name);
    return value;
  };

  const tenantId = read("HELPDESK_TENANT_ID", (value) => GUID.test(value)).toLowerCase();
  const apiAppId = read("HELPDESK_API_APP_ID", (value) => GUID.test(value)).toLowerCase();
  const sharePointOrigin = origin("HELPDESK_SHAREPOINT_ORIGIN", /\.sharepoint\.com$/i);
  const identityClientId = read("HELPDESK_IDENTITY_CLIENT_ID", (value) => GUID.test(value)).toLowerCase();

  const ids = (name: string, fallback: string): string[] => {
    const values = (env[name]?.trim() || fallback)
      .split(",")
      .map((value) => value.trim().toLowerCase())
      .filter((value) => value !== "");
    if (values.length === 0 || !values.every((value) => GUID.test(value))) invalid.push(name);
    return values;
  };
  const clients = ids("HELPDESK_ALLOWED_CLIENT_IDS", SPFX_CLIENT_ID);
  const admins = ids("HELPDESK_ADMIN_OBJECT_IDS", "");

  const openAiEndpoint = origin(
    "HELPDESK_OPENAI_ENDPOINT",
    /\.(openai\.azure\.com|cognitiveservices\.azure\.com|services\.ai\.azure\.com)$/i,
  );
  const openAiResourceId = env["HELPDESK_OPENAI_RESOURCE_ID"]?.trim() || undefined;
  if (openAiResourceId !== undefined && !RESOURCE_ID.test(openAiResourceId)) invalid.push("HELPDESK_OPENAI_RESOURCE_ID");

  const chatDeployment = read("HELPDESK_CHAT_DEPLOYMENT", (value) => DEPLOYMENT.test(value));
  const tableEndpoint = origin("HELPDESK_TABLE_ENDPOINT", /\.table\.core\.windows\.net$/i);
  const monthlyQuestionCeiling = integer("HELPDESK_MONTHLY_QUESTION_CEILING", 0, 10_000_000);
  const dailyQuestionsPerUser = integer("HELPDESK_DAILY_QUESTIONS_PER_USER", 1, 200, 30);

  if (invalid.length > 0) return { ok: false, invalid };
  return {
    ok: true,
    config: {
      tenantId,
      apiAppId,
      sharePointOrigin,
      identityClientId,
      allowedClientIds: new Set(clients),
      adminObjectIds: new Set(admins),
      openAiEndpoint,
      openAiResourceId,
      chatDeployment,
      tableEndpoint,
      monthlyQuestionCeiling,
      dailyQuestionsPerUser,
    },
  };
}

function parseUrl(text: string): URL | undefined {
  try {
    return new URL(text);
  } catch {
    return undefined;
  }
}
