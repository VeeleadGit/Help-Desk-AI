/**
 * Compile-time check: values of the shared types can be passed to the rules, and results can be written by the
 * stores. The rules import nothing from outside, so a change on either side has to show up here.
 * `npx tsc --noEmit` does the checking; the test only keeps the file in use.
 */
import type {
  AuditAction, IAgent, ICategoryAgent, IPerson, IPublicThreadEntry, ISettingsMap, ITicket, ITicketLink,
  NotificationEvent, Role, SlaState, TicketStatus
} from '../domain';
import type { ITicketFields } from '../data/contracts';
import type * as rules from './index';

interface IInstalledRules {
  ticket: rules.IRuleTicket;
  change: rules.ITicketChange;
  person: rules.IRulePerson;
  rosterEntry: rules.IRosterEntry;
  rotationEntry: rules.IRotationEntry;
  measuredTicket: rules.IMeasuredTicket;
  measuredAgent: rules.IMeasuredAgent;
  threadEntry: rules.IThreadEntry;
  link: rules.ITicketLink;
  status: rules.TicketStatus;
  slaState: rules.SlaState;
  role: rules.Role;
  auditAction: rules.AuditAction;
  event: rules.NotificationEvent;
  settings: rules.IRuleSettings;
}

type Accepts<Target, Source extends Target> = Source;

export type Checks = [
  Accepts<IInstalledRules['ticket'], ITicket>,
  Accepts<ITicketFields, IInstalledRules['change']>,
  Accepts<IInstalledRules['person'], IPerson>,
  Accepts<IInstalledRules['rosterEntry'], IAgent>,
  Accepts<IInstalledRules['rotationEntry'], ICategoryAgent>,
  Accepts<IInstalledRules['measuredTicket'], ITicket>,
  Accepts<IInstalledRules['measuredAgent'], IAgent>,
  Accepts<IInstalledRules['threadEntry'], IPublicThreadEntry>,
  Accepts<IPublicThreadEntry, IInstalledRules['threadEntry']>,
  Accepts<IInstalledRules['link'], ITicketLink>,
  Accepts<Omit<ITicketLink, 'id' | 'etag'>, IInstalledRules['link']>,
  Accepts<TicketStatus, IInstalledRules['status']>,
  Accepts<IInstalledRules['status'], TicketStatus>,
  Accepts<SlaState, IInstalledRules['slaState']>,
  Accepts<Role, IInstalledRules['role']>,
  Accepts<AuditAction, IInstalledRules['auditAction']>,
  Accepts<IInstalledRules['auditAction'], AuditAction>,
  Accepts<NotificationEvent, IInstalledRules['event']>,
  Accepts<IInstalledRules['event'], NotificationEvent>,
  Accepts<ISettingsMap, IInstalledRules['settings']>
];

describe('contracts', () => {
  it('are checked by the TypeScript compiler', () => expect(true).toBe(true));
});
