import type { BaseComponentContext } from '@microsoft/sp-component-base';
import type {
  IAnswer, IAnswerTurn, ICreateRequestInput, ICreateRequestResult, IFieldOptions, IHelpdeskModule, IHelpdeskModuleOptions, IMyRequests, IRequestDetail,
  IRequestFilter
} from './types';

export * from './types';

/**
 * Library component for a separate chatbot in the same tenant:
 * `const helpdesk = new HelpdeskModule(this.context, { dataSiteUrl })`.
 * The helpdesk itself is loaded with the first call, so that a page with a chatbot does not become slower.
 */
export class HelpdeskModule implements IHelpdeskModule {
  private _module: Promise<IHelpdeskModule> | undefined;

  public constructor(private readonly _context: BaseComponentContext, private readonly _options: IHelpdeskModuleOptions = {}) {}

  public async createRequest(input: ICreateRequestInput): Promise<ICreateRequestResult> {
    return (await this._load()).createRequest(input);
  }

  public async getMyRequests(filter?: IRequestFilter): Promise<IMyRequests> {
    return (await this._load()).getMyRequests(filter);
  }

  public async getRequestDetail(referenceNumber: string): Promise<IRequestDetail> {
    return (await this._load()).getRequestDetail(referenceNumber);
  }

  public async getAIAnswer(question: string, history?: IAnswerTurn[]): Promise<IAnswer> {
    return (await this._load()).getAIAnswer(question, history);
  }

  public async getFieldOptions(field: string, dependsOn?: { department?: string }): Promise<IFieldOptions> {
    return (await this._load()).getFieldOptions(field, dependsOn);
  }

  public async ownsReference(referenceNumber: string): Promise<boolean> {
    return (await this._load()).ownsReference(referenceNumber);
  }

  private _load(): Promise<IHelpdeskModule> {
    this._module = this._module ?? import(/* webpackChunkName: 'hd-module' */ './connect').then(({ connect }) => connect(this._context, this._options));
    // A failed start is tried again with the next call.
    this._module.catch(() => { this._module = undefined; });
    return this._module;
  }
}
