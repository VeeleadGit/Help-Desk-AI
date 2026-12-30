import type { TokenCredential } from "@azure/identity";
import type { Config } from "../../config";
import { systemClock, type Clock } from "../clock";
import type { ModelCatalog } from "./model";

const API_VERSION = "2024-10-01";

interface Deployment {
  properties?: { model?: { name?: unknown; version?: unknown } };
}
interface CatalogModel {
  name?: unknown;
  version?: unknown;
  deprecation?: { inference?: unknown };
}

/**
 * Asks Azure which model version the chat deployment uses now and when that version retires. The role "Cognitive Services
 * OpenAI User" includes the right to read both.
 */
export class AzureModelCatalog implements ModelCatalog {
  private cached: { value: string | null; until: number } | undefined;

  constructor(
    private readonly config: Pick<Config, "openAiResourceId" | "chatDeployment">,
    private readonly credential: TokenCredential,
    private readonly fetcher: typeof fetch = fetch,
    private readonly clock: Clock = systemClock,
  ) {}

  async retirementDate(signal: AbortSignal): Promise<string | null> {
    if (this.config.openAiResourceId === undefined) return null;
    const now = this.clock().getTime();
    if (this.cached !== undefined && this.cached.until > now) return this.cached.value;
    try {
      const deployment = (await this.read(`/deployments/${encodeURIComponent(this.config.chatDeployment)}`, signal)) as Deployment;
      const inUse = deployment.properties?.model;
      const catalog = (await this.read("/models", signal)) as { value?: CatalogModel[] };
      const model = catalog.value?.find((entry) => entry.name === inUse?.name && entry.version === inUse?.version);
      const date = model?.deprecation?.inference;
      const value = typeof date === "string" && /^\d{4}-\d{2}-\d{2}/.test(date) ? date.slice(0, 10) : null;
      this.cached = { value, until: now + 6 * 60 * 60 * 1000 };
      return value;
    } catch {
      return null;
    }
  }

  private async read(path: string, signal: AbortSignal): Promise<unknown> {
    const token = await this.credential.getToken("https://management.azure.com/.default");
    const response = await this.fetcher(`https://management.azure.com${this.config.openAiResourceId}${path}?api-version=${API_VERSION}`, {
      headers: { Authorization: `Bearer ${token?.token ?? ""}` },
      redirect: "error",
      signal,
    });
    if (!response.ok) throw new Error("Azure management request failed.");
    return response.json();
  }
}
