import { ManagedIdentityCredential } from "@azure/identity";
import { TableClient } from "@azure/data-tables";
import type { Config } from "../config";
import { EntraTokenValidator, type TokenValidator } from "../core/auth/tokenValidator";
import { AzureModelCatalog } from "../core/model/azureModelCatalog";
import { OpenAiModel } from "../core/model/openAiModel";
import type { UsageStore } from "../core/state/stores";
import { STATE_TABLE, TableStateStore, TableUsageStore, USAGE_TABLE } from "../core/state/tableStores";
import type { Telemetry } from "../core/telemetry";
import { AskService } from "./ask";
import { ConnectionTestService, type ConnectionTestDependencies } from "./connectionTest";
import { PrepareService } from "./prepare";
import { QuestionGate } from "./questionGate";
import { SettingsService } from "./settings";

export interface Services {
  tokens: TokenValidator;
  prepare: PrepareService;
  ask: AskService;
  settings: SettingsService;
  connectionTest: ConnectionTestService;
  usage: UsageStore;
  sharePointOrigin: string;
}

/** Everything that talks to the outside world. Tests replace exactly these parts. */
export interface Adapters extends Omit<ConnectionTestDependencies, "clock"> {
  validator: TokenValidator;
}

export function createAzureAdapters(config: Config): Adapters {
  const identity = new ManagedIdentityCredential({ clientId: config.identityClientId });
  const tableOptions = { retryOptions: { maxRetries: 2, retryDelayInMs: 200, maxRetryDelayInMs: 1_000 } };
  return {
    validator: new EntraTokenValidator(config),
    chat: new OpenAiModel(config, identity),
    catalog: new AzureModelCatalog(config, identity),
    state: new TableStateStore(new TableClient(config.tableEndpoint, STATE_TABLE, identity, tableOptions), {
      ceiling: config.monthlyQuestionCeiling,
      defaultDaily: config.dailyQuestionsPerUser,
    }),
    usage: new TableUsageStore(new TableClient(config.tableEndpoint, USAGE_TABLE, identity, tableOptions)),
  };
}

export function createServices(config: Config, adapters: Adapters, telemetry: Telemetry, clock?: () => Date): Services {
  const gate = new QuestionGate(adapters.state, adapters.usage, clock);
  return {
    tokens: adapters.validator,
    prepare: new PrepareService(gate, adapters.chat),
    ask: new AskService(gate, adapters.chat),
    settings: new SettingsService(config, adapters.state, adapters.usage, telemetry, clock),
    connectionTest: new ConnectionTestService({ ...adapters, ...(clock === undefined ? {} : { clock }) }),
    usage: adapters.usage,
    sharePointOrigin: config.sharePointOrigin,
  };
}
