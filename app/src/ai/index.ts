import type { IDataContext } from '../data/contracts';
import { AppError, type ErrorCode } from '../domain';
import { product } from '../product';
import type { IServices } from '../services/contracts';
import type { IHostContext } from '../shell/hostContext';
import { AiAdminService } from './admin/AiAdminService';
import { AzureApi } from './admin/AzureApi';
import { AzureInstaller } from './admin/AzureInstaller';
import { AzureReader } from './admin/AzureReader';
import { type IReleaseSource, ReleaseService } from './admin/release';
import { AiConnection } from './AiConnection';
import { answerOnce, type SingleAnswer } from './assistant/answerOnce';
import { AssistantController, type IAssistantDependencies } from './assistant/AssistantController';
import type { IPreviousTurn } from './askRequest';
import { removeOldQuestions } from './housekeeping';

/** Entry point of the AI area. The rest of the app relies only on `openAssistant`. */
export interface IAiModule {
  /** Opens the assistant panel from any screen, optionally with a question that the user can still change. */
  openAssistant: (question?: string) => void;
  /** For `features/assistant`. */
  assistant: AssistantController;
  /** One question without the panel, for `src/libraries`. */
  answerOnce: (question: string, history: IPreviousTurn[]) => Promise<SingleAnswer>;
  /** For `features/aiAdmin`. */
  admin: AiAdminService;
  /** For supervisors: daily removal of old question texts and, if a site owner switched it on, the weekly look for a new version. Never throws. */
  runHousekeeping: () => Promise<void>;
}

export interface IAiDependencies {
  host: IHostContext;
  data: IDataContext;
  /** A function, because services and AI need each other. */
  getServices: () => IServices;
  now?: () => Date;
  /** Release files of the backend. Default: product.json. The demo and tests bring their own. */
  release?: IReleaseSource;
}

export function createAiModule({ host, data, getServices, now, release }: IAiDependencies): IAiModule {
  const connection = new AiConnection(host, data);
  const assistantParts: IAssistantDependencies = { host, data, connection, getServices, now };
  const assistant = new AssistantController(assistantParts);
  const releaseService = new ReleaseService(host, release ?? {
    baseUrl: product.releaseBaseUrl,
    publicKey: product.releasePublicKeyJwk,
    readBaseUrl: async () => (await data.appSettings.read()).ReleaseBaseUrl
  });
  const azure = new AzureApi(host);
  const admin = new AiAdminService({
    host, data, connection, release: releaseService, azure, reader: new AzureReader(azure), installer: new AzureInstaller(azure), getServices, now
  });
  return {
    openAssistant: question => assistant.open(question),
    assistant,
    answerOnce: (question, history) => answerOnce(assistantParts, question, history),
    admin,
    runHousekeeping: async () => {
      try {
        await removeOldQuestions(getServices(), data, now ? now() : new Date());
      } catch (error) {
        console.warn(`[Helpdesk] Removal of old questions: ${error instanceof AppError ? error.code : 'unexpected' satisfies ErrorCode}`);
      }
      // The next try is a week later. A click on "Check for updates" names the cause.
      await admin.checkForUpdatesWhenDue().catch(() => undefined);
    }
  };
}
