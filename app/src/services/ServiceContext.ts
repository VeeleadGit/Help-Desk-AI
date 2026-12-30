import {
  AppError, type ICurrentUser, type ILeftFiles, type IPage, type IPerson, type ISettingsMap, type ITicket, type Role, type SettingKey, TICKET_PRIORITIES
} from '../domain';
import type { IDataContext, ISiteInfo } from '../data/contracts';
import {
  completeSetting, defaultSettings, type IActor, type IRefusal, isStaff, isUsableTimeZone, type RuleSettingKey, samePerson, WorkingCalendar
} from '../rules';

const SETTINGS_MINUTES = 5;

interface ICached<T> {
  value: Promise<T>;
  until: number;
}

/** Shared state of all services: user, active role, clock and settings. */
export class ServiceContext {
  public role: Role = 'requester';
  private _user: Promise<ICurrentUser> | undefined;
  private _site: Promise<ISiteInfo> | undefined;
  private _staff: ICached<IPerson[]> | undefined;
  private readonly _settings: Partial<Record<SettingKey, ICached<{ value: unknown; issues: string[] }>>> = {};

  public constructor(public readonly data: IDataContext, private readonly _now: () => Date) {}

  public now(): Date {
    return this._now();
  }

  public getUser(): Promise<ICurrentUser> {
    this._user = this._user ?? remember(this.data.identity.getCurrentUser(), () => { this._user = undefined; });
    return this._user;
  }

  public refreshUser(): Promise<ICurrentUser> {
    this._user = undefined;
    return this.getUser();
  }

  public getSite(): Promise<ISiteInfo> {
    this._site = this._site ?? remember(this.data.identity.getSiteInfo(), () => { this._site = undefined; });
    return this._site;
  }

  /** The current person in the role he or she works in. Falls back to a role the person really has. */
  public async getActor(): Promise<IActor> {
    const { person, roles } = await this.getUser();
    if (roles.length === 0) {
      throw new AppError('access_denied', 'The user has no role.');
    }
    return { ...person, role: roles.indexOf(this.role) >= 0 ? this.role : roles[0] };
  }

  public async demandStaff(): Promise<IActor> {
    const actor = await this.getActor();
    if (actor.role === 'requester') {
      throw ruleError('role');
    }
    return actor;
  }

  public async demandSupervisor(): Promise<IActor> {
    const actor = await this.getActor();
    if (actor.role !== 'supervisor') {
      throw ruleError('role');
    }
    return actor;
  }

  /**
   * Everybody named as agent, or as member of a staff group. For staff only. Members of nested groups are missing,
   * because reading such a group needs a directory permission; the signed-in person counts by his or her own rights.
   */
  public async getKnownStaff(): Promise<IPerson[]> {
    if (!this._staff || this._staff.until <= Date.now()) {
      const { identity, reference } = this.data;
      const value = remember(
        Promise.all([reference.listAgents(), identity.listRoleMembers('agent'), identity.listRoleMembers('supervisor')])
          .then(([agents, members, supervisors]) => [...agents.map(agent => agent.person), ...members, ...supervisors]),
        () => { this._staff = undefined; }
      );
      this._staff = { value, until: Date.now() + SETTINGS_MINUTES * 60000 };
    }
    const [staff, { person, roles }] = await Promise.all([this._staff.value, this.getUser()]);
    return roles.some(role => isStaff({ role })) ? [...staff, person] : staff;
  }

  /**
   * The person whom a ticket really belongs to: the one in the column Requester only when that person or a member of
   * staff created the ticket. Otherwise somebody wrote a foreign name directly in SharePoint, and "Created By" counts.
   */
  public async getOwner(ticket: Pick<ITicket, 'id' | 'requester' | 'createdBy'>): Promise<IPerson> {
    const { requester, createdBy } = ticket;
    if (samePerson(requester, createdBy)) {
      return requester;
    }
    const { roles } = await this.getUser();
    if (!roles.some(role => isStaff({ role }))) {
      return createdBy;
    }
    if ((await this.getKnownStaff()).some(member => samePerson(member, createdBy))) {
      return requester;
    }
    // Only staff can write this list. It proves tickets of colleagues who have left or are missing in the list above.
    const links = await this.data.links.query({ primaryIds: [ticket.id] });
    return links.some(link => link.kind === 'raisedFor' && samePerson(link.expectedPerson, requester)) ? requester : createdBy;
  }

  public async getSetting<K extends SettingKey>(key: K): Promise<ISettingsMap[K]> {
    return (await this._readSetting(key)).value as ISettingsMap[K];
  }

  public async getSettingIssues(key: SettingKey): Promise<string[]> {
    return (await this._readSetting(key)).issues;
  }

  public forgetSettings(key?: SettingKey): void {
    (key ? [key] : (Object.keys(this._settings) as SettingKey[])).forEach(item => delete this._settings[item]);
  }

  /** Time zone of the data site. */
  public async getTimeZone(): Promise<string> {
    const { timeZone } = await this.getSite();
    return isUsableTimeZone(timeZone.id) ? timeZone.id : 'UTC';
  }

  /** Working calendar in the time zone of the data site. */
  public async getCalendar(): Promise<WorkingCalendar> {
    const [settings, targets, timeZone] = await Promise.all([this.getSetting('sla_config'), this.getSetting('sla_targets'), this.getTimeZone()]);
    return new WorkingCalendar(settings, timeZone, TICKET_PRIORITIES.filter(priority => targets[priority].isAroundTheClock));
  }

  private _readSetting(key: SettingKey): Promise<{ value: unknown; issues: string[] }> {
    const cached = this._settings[key];
    if (cached && cached.until > Date.now()) {
      return cached.value;
    }
    const value = remember(this._loadSetting(key), () => { delete this._settings[key]; });
    this._settings[key] = { value, until: Date.now() + SETTINGS_MINUTES * 60000 };
    return value;
  }

  private async _loadSetting(key: SettingKey): Promise<{ value: unknown; issues: string[] }> {
    let stored: unknown;
    let isBroken = false;
    try {
      stored = await this.data.settings.read(key);
    } catch (error) {
      // Text that is not JSON: work with the default and tell staff. Every other failure is a real one.
      if (!(error instanceof AppError) || error.code !== 'validation') {
        throw error;
      }
      isBroken = true;
    }
    if (key === 'index_cleanup') {
      const { itemIds, files } = (stored ?? {}) as { itemIds?: unknown; files?: unknown };
      return {
        value: {
          itemIds: Array.isArray(itemIds) ? itemIds.filter(id => typeof id === 'number') : [],
          files: Array.isArray(files) ? files.filter(isLeftFiles) : []
        },
        issues: []
      };
    }
    const ruleKey = key as RuleSettingKey;
    return isBroken ? { value: defaultSettings()[ruleKey], issues: ['*'] } : completeSetting(ruleKey, stored);
  }
}

function isLeftFiles(value: Partial<ILeftFiles> | null): value is ILeftFiles {
  return !!value && typeof value.articleKey === 'string' && typeof value.title === 'string' && Array.isArray(value.fileNames)
    && value.fileNames.every(name => typeof name === 'string');
}

/** Keeps a promise, but forgets it when it fails, so that the next call tries again. */
function remember<T>(promise: Promise<T>, forget: () => void): Promise<T> {
  promise.catch(forget);
  return promise;
}

export function ruleError(rule: string): AppError {
  return new AppError('rule', `Refused by rule: ${rule}`, { rule });
}

/** Turns "not allowed" into an error; otherwise returns the plan. */
export function demandAllowed<T extends { allowed: boolean }>(result: T): Extract<T, { allowed: true }> {
  if (!result.allowed) {
    throw ruleError((result as unknown as IRefusal).reason);
  }
  return result as Extract<T, { allowed: true }>;
}

/** Reads page after page up to `limit`. */
export async function readAll<T>(
  read: (request: { cursor?: string; pageSize: number }) => Promise<IPage<T>>, limit: number, onProgress?: (loaded: number) => void
): Promise<{ items: T[]; isComplete: boolean }> {
  const items: T[] = [];
  let cursor: string | undefined;
  do {
    const page: IPage<T> = await read({ cursor, pageSize: 200 });
    items.push(...page.items);
    cursor = page.nextCursor;
    onProgress?.(items.length);
  } while (cursor && items.length < limit);
  return { items, isComplete: !cursor };
}

/** Writes a technical note without any ticket text or name. */
export function logProblem(where: string, error: unknown): void {
  const code = error instanceof AppError ? error.code : error instanceof Error ? error.name : 'unknown';
  console.warn(`[Helpdesk] ${where}: ${code}`);
}
