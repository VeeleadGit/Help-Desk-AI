import {
  AppError, type AuditAction, type IAgent, type IAiPause, type IAiSession, type IAiSessionInput, type IAiSessionQuery,
  type IAuditEntry, type IAuditQuery, type ICategory, type ICurrentUser, type INewAuditEntry,
  type IPage, type IPerson, type ISettingsMap, type ISubCategory, type IsoDate, type Role, type SettingKey
} from '../domain';
import type { ISiteInfo } from '../data/contracts';
import { serviceStrings } from '../loc';
import {
  checkSetting, configAudit, type ConfigAuditAction, defaultSettings, repeatedAgents, type RuleSettingKey, sameEmail, startRole, toCsv
} from '../rules';
import type { IAiLogService, IAuditService, IConfigurationService, INotificationService, IReport, IUserService } from './contracts';
import { logProblem, readAll, ruleError, type ServiceContext } from './ServiceContext';

const EXPORT_LIMIT = 20000;

export class UserService implements IUserService {
  public constructor(private readonly _context: ServiceContext) {}

  public getCurrentUser(): Promise<ICurrentUser> {
    return this._context.getUser();
  }
  public refreshUser(): Promise<ICurrentUser> {
    return this._context.refreshUser();
  }
  public getSiteInfo(): Promise<ISiteInfo> {
    return this._context.getSite();
  }
  public searchPeople(text: string): Promise<IPerson[]> {
    return this._context.data.identity.searchPeople(text, 10);
  }
  public listRoleMembers(role: Role): Promise<IPerson[]> {
    return this._context.data.identity.listRoleMembers(role);
  }
  public setActiveRole(role: Role): void {
    if (role === this._context.role) {
      return;
    }
    this._context.role = role;
    // Only a comfort for the next visit: a failure must not disturb anybody.
    this._context.data.userState.write('view', { lastRole: role }).catch(error => logProblem('Save last role', error));
  }
  public getActiveRole(): Role {
    return this._context.role;
  }
  public async getLastRole(): Promise<Role | undefined> {
    const { roles } = await this._context.getUser();
    try {
      return startRole(roles, (await this._context.data.userState.read('view'))?.lastRole);
    } catch (error) {
      logProblem('Read last role', error);
      return startRole(roles);
    }
  }
}

export class AuditService implements IAuditService {
  public readonly configActions: readonly AuditAction[] = [
    'Config Added', 'Config Updated', 'Config Deleted', 'Config Enabled', 'Config Disabled', 'AI Connected',
    'AI Disconnected', 'AI State Changed'
  ];

  public constructor(private readonly _context: ServiceContext) {}

  public async query(query: IAuditQuery): Promise<IPage<IAuditEntry>> {
    await this._context.demandStaff();
    return this._context.data.audit.query(query);
  }

  public async record(entry: INewAuditEntry): Promise<void> {
    try {
      await this._context.data.audit.add(entry);
    } catch (error) {
      logProblem('Write audit entry', error);
    }
  }

  public async recordAll(entries: INewAuditEntry[]): Promise<void> {
    for (const entry of entries) {
      await this.record(entry);
    }
  }

  public async exportCsv(query: IAuditQuery): Promise<IReport<string>> {
    await this._context.demandSupervisor();
    const { items, isComplete } = await readAll(request => this._context.data.audit.query({ ...query, ...request }), EXPORT_LIMIT);
    const csv = toCsv(
      [
        serviceStrings.csvDate, serviceStrings.csvPerson, serviceStrings.csvAction, serviceStrings.csvTitle,
        serviceStrings.csvOldValue, serviceStrings.csvNewValue, serviceStrings.csvDetails
      ],
      items.map(entry => [entry.at, entry.by.name, entry.action, entry.title, entry.oldValue, entry.newValue, entry.details])
    );
    return { data: csv, isComplete, readAt: this._context.now().toISOString() };
  }
}

/** Settings and reference lists. Every change writes an audit entry. */
export class ConfigurationService implements IConfigurationService {
  public constructor(private readonly _context: ServiceContext, private readonly _audit: AuditService) {}

  public get<K extends SettingKey>(key: K): Promise<ISettingsMap[K]> {
    return this._context.getSetting(key);
  }

  public async getInvalidKeys(): Promise<SettingKey[]> {
    const keys = Object.keys(defaultSettings()) as SettingKey[];
    const issues = await Promise.all(keys.map(key => this._context.getSettingIssues(key)));
    return keys.filter((_key, index) => issues[index].length > 0);
  }

  public async set<K extends SettingKey>(key: K, value: ISettingsMap[K], basedOn?: ISettingsMap[K]): Promise<void> {
    await this._context.demandSupervisor();
    if (key !== 'index_cleanup') {
      const problems = checkSetting(key as RuleSettingKey, value as never);
      if (problems.length > 0) {
        throw new AppError('validation', `Invalid fields: ${problems.join(', ')}`, { rule: problems[0] });
      }
    }
    // Read the stored value, not the one in memory, so that the audit entry shows what was really replaced.
    this._context.forgetSettings(key);
    const before = await this._context.getSetting(key);
    demandUnchanged(before, basedOn);
    await this._context.data.settings.write(key, key === 'index_cleanup' ? { ...before, ...value } : value);
    this._context.forgetSettings(key);
    if (key !== 'index_cleanup') {
      await this._record('Config Updated', key, JSON.stringify(before), JSON.stringify(value));
    }
  }

  public refresh(): void {
    this._context.forgetSettings();
  }

  public async listCategories(includeInactive: boolean = false): Promise<ICategory[]> {
    const items = await this._context.data.reference.listCategories();
    return includeInactive ? items : items.filter(item => item.isActive);
  }

  public async saveCategory(category: ICategory, basedOn?: ICategory): Promise<ICategory> {
    await this._context.demandSupervisor();
    const existing = await this.listCategories(true);
    checkName(category, existing);
    const before = existing.find(item => item.id === category.id);
    demandUnchanged(before, basedOn);
    if (repeatedAgents(category.agents).length > 0) {
      throw ruleError('repeatedAgent');
    }
    const saved = await this._context.data.reference.saveCategory({ ...category, name: category.name.trim() });
    await this._recordItem('Category', before, saved, describeCategory);
    return saved;
  }

  public async deleteCategory(id: number): Promise<void> {
    await this._context.demandSupervisor();
    const { data } = this._context;
    const [categories, subCategories, tickets, articles] = await Promise.all([
      data.reference.listCategories(), data.reference.listSubCategories(),
      data.tickets.query({ categoryId: id, pageSize: 1 }), data.knowledge.query({ categoryId: id, pageSize: 1 })
    ]);
    if (tickets.items.length > 0 || articles.items.length > 0 || subCategories.some(item => item.categoryId === id)) {
      throw ruleError('inUse');
    }
    await data.reference.deleteCategory(id);
    await this._record('Config Deleted', 'Category', categories.find(item => item.id === id)?.name ?? '', '');
  }

  public async listSubCategories(categoryId?: number, includeInactive: boolean = false): Promise<ISubCategory[]> {
    const items = await this._context.data.reference.listSubCategories();
    return items.filter(item => (includeInactive || item.isActive) && (categoryId === undefined || item.categoryId === categoryId));
  }

  public async saveSubCategory(subCategory: ISubCategory, basedOn?: ISubCategory): Promise<ISubCategory> {
    await this._context.demandSupervisor();
    const existing = await this._context.data.reference.listSubCategories();
    checkName(subCategory, existing.filter(item => item.categoryId === subCategory.categoryId));
    const before = existing.find(item => item.id === subCategory.id);
    demandUnchanged(before, basedOn);
    const saved = await this._context.data.reference.saveSubCategory({ ...subCategory, name: subCategory.name.trim() });
    await this._recordItem('Sub-category', before, saved, item => item.name);
    return saved;
  }

  public async deleteSubCategory(id: number): Promise<void> {
    await this._context.demandSupervisor();
    const { data } = this._context;
    const [items, categories, tickets, articles] = await Promise.all([
      data.reference.listSubCategories(), data.reference.listCategories(),
      data.tickets.query({ subCategoryId: id, pageSize: 1 }), data.knowledge.query({ subCategoryId: id, pageSize: 1 })
    ]);
    const isMapped = categories.some(category => category.agents.some(entry => entry.subCategoryIds.indexOf(id) >= 0));
    if (tickets.items.length > 0 || articles.items.length > 0 || isMapped) {
      throw ruleError('inUse');
    }
    await data.reference.deleteSubCategory(id);
    await this._record('Config Deleted', 'Sub-category', items.find(item => item.id === id)?.name ?? '', '');
  }

  public async listAgents(includeInactive: boolean = false): Promise<IAgent[]> {
    const items = await this._context.data.reference.listAgents();
    return includeInactive ? items : items.filter(item => item.isActive);
  }

  public async saveAgent(agent: IAgent, basedOn?: IAgent): Promise<IAgent> {
    await this._context.demandSupervisor();
    const existing = await this.listAgents(true);
    if (existing.some(item => item.id !== agent.id && sameEmail(item.person.email, agent.person.email))) {
      throw ruleError('duplicate');
    }
    const before = existing.find(item => item.id === agent.id);
    demandUnchanged(before, basedOn);
    const saved = await this._context.data.reference.saveAgent(agent);
    await this._recordItem('Agent', before, saved, item =>
      [item.person.name, item.availability, `max. ${item.maxOpenTickets}`, item.specializations.join('/')].filter(Boolean).join(', '));
    return saved;
  }

  public async deleteAgent(id: number): Promise<void> {
    await this._context.demandSupervisor();
    const [agents, categories] = await Promise.all([this.listAgents(true), this.listCategories(true)]);
    const agent = agents.find(item => item.id === id);
    if (agent && categories.some(category => category.agents.some(entry => sameEmail(entry.agent.email, agent.person.email)))) {
      throw ruleError('inUse');
    }
    await this._context.data.reference.deleteAgent(id);
    await this._record('Config Deleted', 'Agent', agent?.person.name ?? '', '');
  }

  public async setAiPause(paused: boolean, reason: string = ''): Promise<IAiPause> {
    const actor = await this._context.demandSupervisor();
    const value: IAiPause = paused ? { paused, by: actor.name, at: this._context.now().toISOString(), reason: reason.trim() } : { paused };
    await this._context.data.settings.write('ai_pause', value);
    this._context.forgetSettings('ai_pause');
    await this._record('AI State Changed', 'Assistant', paused ? 'on' : 'paused', paused ? `paused: ${value.reason}` : 'on');
    return value;
  }

  private _record(action: ConfigAuditAction, area: string, oldValue: string, newValue: string): Promise<void> {
    return this._audit.record(configAudit(action, area, '', oldValue, newValue));
  }

  private _recordItem<T extends { isActive: boolean }>(area: string, before: T | undefined, after: T, describe: (item: T) => string): Promise<void> {
    const action: ConfigAuditAction = !before ? 'Config Added'
      : before.isActive !== after.isActive ? (after.isActive ? 'Config Enabled' : 'Config Disabled') : 'Config Updated';
    return this._record(action, area, before ? describe(before) : '', describe(after));
  }
}

/** Two people can have the same form open: the second one must not remove the change of the first without a word. */
function demandUnchanged<T>(stored: T | undefined, basedOn: T | undefined): void {
  if (basedOn !== undefined && toComparable(stored) !== toComparable(basedOn)) {
    throw new AppError('conflict', 'Somebody else changed this entry.');
  }
}

/** Text of a value that does not depend on the order of its fields. */
function toComparable(value: unknown): string {
  return JSON.stringify(value, (_key, part: unknown) => (typeof part === 'object' && part && !Array.isArray(part)
    ? Object.fromEntries(Object.entries(part).sort(([a], [b]) => (a < b ? -1 : 1))) : part)) ?? '';
}

function checkName<T extends { id: number; name: string }>(item: T, existing: T[]): void {
  const name = item.name.trim().toLowerCase();
  if (!name) {
    throw ruleError('titleRequired');
  }
  if (existing.some(other => other.id !== item.id && other.name.trim().toLowerCase() === name)) {
    throw ruleError('duplicate');
  }
}

function describeCategory(category: ICategory): string {
  const agents = category.agents.map(entry => `${entry.stage}. ${entry.agent.name}`).join(', ');
  return agents ? `${category.name} (${agents})` : category.name;
}

export class AiLogService implements IAiLogService {
  public constructor(private readonly _context: ServiceContext, private readonly _notifications: INotificationService) {}

  public async save(session: IAiSessionInput): Promise<void> {
    const { storeQuestions } = await this._context.getSetting('aibot_settings');
    // The setting is checked here, so that no caller can store a question by mistake.
    await this._context.data.aiLog.save(storeQuestions ? session : { ...session, question: undefined, answer: undefined });
  }

  public query(query: IAiSessionQuery): Promise<IPage<IAiSession>> {
    return this._context.data.aiLog.query(query);
  }

  public async report(session: IAiSessionInput): Promise<void> {
    await this.save({ ...session, outcome: 'reported_harmful' });
    await this._notifications.notify({ kind: 'answerReported' });
  }

  public async cleanUp(now: IsoDate = this._context.now().toISOString()): Promise<number> {
    const actor = await this._context.demandSupervisor();
    const { storeQuestionsDays } = await this._context.getSetting('aibot_settings');
    const removed = await this._context.data.aiLog.clearTextBefore(new Date(Date.parse(now) - storeQuestionsDays * 86400000).toISOString());
    await this._context.data.settings.write('ai_text_cleanup', { lastRunAt: now, by: actor.name, removed });
    this._context.forgetSettings('ai_text_cleanup');
    return removed;
  }
}
