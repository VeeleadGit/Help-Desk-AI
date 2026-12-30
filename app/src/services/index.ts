import type { IDataContext } from '../data/contracts';
import { AiLogService, AuditService, ConfigurationService, UserService } from './basicServices';
import type { IServices } from './contracts';
import { ErrorLogService } from './ErrorLogService';
import { KnowledgeService } from './KnowledgeService';
import { KnowledgeSourceService } from './KnowledgeSourceService';
import { Mailer, type SendMail } from './Mailer';
import { NotificationService } from './NotificationService';
import { ReportService } from './ReportService';
import { ServiceContext } from './ServiceContext';
import { TicketService } from './TicketService';

export * from './contracts';
export * from './sanitizeHtml';
export * from './ticketDraft';

export interface IServiceOptions {
  now?: () => Date;
  /** From the host. Without it no e-mail is sent. */
  sendMail?: SendMail;
  /** Written into the error log. */
  appVersion?: string;
}

/** The business functions on top of any storage: SharePoint in the product, memory in tests and the demo. */
export function createServices(data: IDataContext, options: IServiceOptions = {}): IServices {
  const context = new ServiceContext(data, options.now ?? (() => new Date()));
  const audit = new AuditService(context);
  const configuration = new ConfigurationService(context, audit);
  const notifications = new NotificationService(context, new Mailer(context, options.sendMail));
  const knowledge = new KnowledgeService(context, audit, notifications, { configuration });
  const tickets = new TicketService(context, audit, notifications, { getKnowledge: () => knowledge });
  return {
    sources: new KnowledgeSourceService(context, audit),
    errors: new ErrorLogService(context, options.appVersion ?? ''),
    tickets,
    knowledge,
    notifications,
    configuration,
    audit,
    users: new UserService(context),
    reports: new ReportService(context, tickets),
    aiLog: new AiLogService(context, notifications)
  };
}
