import type { IList } from '@pnp/sp/lists';
import type { IWeb } from '@pnp/sp/webs';
import { AppError, type IPerson, ROLES, type Role } from '../domain';
import { guard, orUndefined, translateError } from '../data/sharepoint/errors';
import { isOwner } from '../data/sharepoint/IdentityStore';
import { SharePointAppSettingsStore, SharePointSettingsStore } from '../data/sharepoint/jsonStores';
import { LIST, type ListName, ROLE_GROUP } from '../data/sharepoint/listNames';
import { type IRights, type SharePointSite } from '../data/sharepoint/SharePointSite';
import { SharePointReferenceStore } from '../data/sharepoint/ReferenceStore';
import { columnLabels, setupContent } from '../loc/columns';
import { product } from '../product';
import type { SetupState } from '../services/contracts';
import type { IMembers, IProvisioner, ISetupFinding, ISetupOptions, ISetupPeople, ISetupProgress, ISetupResult } from './contracts';
import { addChoices, missingChoices, SHAREPOINT_TYPE, toFieldXml } from './fieldXml';
import { ACCESS, type Access, type LevelName, LEVELS, toMask } from './permissions';
import { SharePointMembers } from './SharePointMembers';
import { type IColumn, type IListSchema, OLDEST_USABLE_VERSION, SCHEMA, SCHEMA_VERSION } from './schema';
import { addStarterContent } from './starterContent';

/** In the description of every list that Setup created. Lists of an earlier product do not have it. */
const MARK = '[hd-setup]';
/** Numbers of SharePoint's own levels, the same in every language. */
const READER = 2;
const ADMINISTRATOR = 5;
const LIMITED_ACCESS = 1;
/** Lists worked on at the same time. Two changes to one list at once would disturb each other. */
const PARALLEL = 4;
/** The options "use the internal name" and, in libraries and in lists that administrators open in SharePoint, "show in the standard view". */
const NAME_HINT = 8;
const IN_DEFAULT_VIEW = 16;

/** A change of existing data that a new schema version needs, beyond new columns. */
export interface IUpgrade {
  /** Runs once, on sites with a lower version. Must be safe to repeat after an interruption. */
  to: number;
  run: (site: SharePointSite) => Promise<void>;
}
export const UPGRADES: readonly IUpgrade[] = [];

interface IFieldRow {
  InternalName: string;
  TypeAsString: string;
  Indexed: boolean;
  SchemaXml: string;
}

interface IAssignmentRow {
  PrincipalId: number;
  Member: { LoginName: string; Title: string };
  RoleDefinitionBindings: { Id: number; RoleTypeKind: number }[];
}

type ListSettings = Record<string, string | number | boolean>;

interface IPrincipals {
  /** IDs of the three groups; missing while a group does not exist. */
  groups: Partial<Record<Role, number>>;
  owners?: number;
  /** IDs of levels by our name, plus `Read` and `Full`. */
  levels: Partial<Record<Access | 'Full', number>>;
  /** Levels whose rights differ from ours. */
  changedLevels: LevelName[];
}

interface IPermissionPlan {
  isShared: boolean;
  add: { principal: number; level: number }[];
  remove: { principal: number; level: number }[];
}

/** Pauses before each look at the permissions of a list. The first two are usually enough. */
const SETTLE_PAUSES_MS = [0, 0, 700, 1500, 3000] as const;

export interface IProvisionerOptions {
  tenantId: string;
  now?: () => Date;
  schemaVersion?: number;
  upgrades?: readonly IUpgrade[];
}

/**
 * Creates and repairs the data structure of a site. Every step first looks at what exists and then changes only the
 * difference, so it can be repeated after an interruption or an update of the app. It never deletes lists, columns or rows.
 */
export class SharePointProvisioner implements IProvisioner {
  public readonly members: IMembers;
  private readonly _settings: SharePointSettingsStore;

  public constructor(private readonly _site: SharePointSite, private readonly _options: IProvisionerOptions) {
    this._settings = new SharePointSettingsStore(_site);
    this.members = new SharePointMembers(_site);
  }

  // State ------------------------------------------------------------------------------------------------------------

  public getState(): Promise<SetupState> {
    return guard(async () => {
      const lists = await this._site.getLists();
      const owner = await isOwner(this._site);
      if (!lists[LIST.tickets] && !lists[LIST.config]) {
        // Without any access SharePoint hides the lists. The groups show that a setup has run, so the user has no role.
        return !owner && (await this._hasGroups()) ? 'ready' : Object.keys(lists).length > 0 ? 'incomplete' : 'missing';
      }
      if (owner && SCHEMA.some(schema => !lists[schema.name])) {
        return 'incomplete';
      }
      const stored = lists[LIST.config] ? await this._storedVersion() : undefined;
      if (stored === undefined) {
        return owner || lists[LIST.config] ? 'incomplete' : 'ready';
      }
      return stored < Math.min(this._version, OLDEST_USABLE_VERSION) ? 'incomplete' : stored < this._version ? 'update_available' : 'ready';
    });
  }

  public canRun(): Promise<boolean> {
    return guard(() => isOwner(this._site));
  }

  public check(): Promise<ISetupFinding[]> {
    return guard(async () => {
      this._site.forgetLists();
      const [lists, version] = await Promise.all([this._site.getLists(), this._storedVersionIfAny()]);
      const foreign = version === undefined ? this._foreignLists(lists) : [];
      const findings: ISetupFinding[] = foreign.map(name => ({ area: 'list', name, problem: 'different' }));
      const principals = await this._readPrincipals();
      ROLES.filter(role => !principals.groups[role]).forEach(role => findings.push({ area: 'group', name: ROLE_GROUP[role], problem: 'missing' }));
      (Object.keys(LEVELS) as LevelName[]).forEach(name => {
        if (!principals.levels[name] || principals.changedLevels.indexOf(name) >= 0) {
          findings.push({ area: 'permission', name, problem: principals.levels[name] ? 'different' : 'missing' });
        }
      });
      const perList = await inParallel(SCHEMA, async schema => {
        const info = lists[schema.name];
        return !info ? [{ area: 'list', name: schema.name, problem: 'missing' } as ISetupFinding]
          : foreign.indexOf(schema.name) >= 0 ? [] : this._checkList(schema, info.id, principals);
      });
      findings.push(...perList.flat());
      if (version === undefined || version < this._version) {
        findings.push({ area: 'settings', name: 'schemaVersion', problem: version === undefined ? 'missing' : 'different' });
      }
      return findings;
    });
  }

  // Setup ------------------------------------------------------------------------------------------------------------

  /** Two runs at the same time would create parts twice, for example after the user left the screen and came back. */
  private _isRunning: boolean = false;

  public async run(options: ISetupOptions, onProgress: (progress: ISetupProgress) => void): Promise<ISetupResult> {
    if (this._isRunning) {
      throw new AppError('rule', 'Setup is running already.', { rule: 'setupRunning' });
    }
    this._isRunning = true;
    try {
      return await this._run(options, onProgress);
    } finally {
      this._isRunning = false;
    }
  }

  public addPeople(people: ISetupPeople): Promise<void> {
    return guard(async () => {
      if (!(await this.canRun())) {
        throw new AppError('access_denied', 'Changing members needs full control on the site.');
      }
      const principals = await this._readPrincipals(true);
      if (ROLES.some(role => !principals.groups[role])) {
        throw new AppError('not_found', 'A group of the helpdesk is missing.', { rule: 'groupsMissing' });
      }
      await this._addMembers(people, principals);
      await this._addAgents(people.agents);
    });
  }

  private _run(options: ISetupOptions, onProgress: (progress: ISetupProgress) => void): Promise<ISetupResult> {
    return guard(async () => {
      if (!(await this.canRun())) {
        throw new AppError('access_denied', 'Setup needs full control on the site.');
      }
      this._site.forgetLists();
      this._siteColumns = undefined;
      this._ownAccess = undefined;
      const [before, storedVersion] = await Promise.all([this._site.getLists(), this._storedVersionIfAny()]);
      const foreign = storedVersion === undefined ? this._foreignLists(before) : [];
      if (foreign.length > 0) {
        // Old internal notes stand between the public replies there. Taking such lists over could show them to requesters.
        throw new AppError('rule', `These lists belong to another helpdesk: ${foreign.join(', ')}`, { rule: 'earlierVersion' });
      }
      const result: ISetupResult = { created: [], failed: [] };
      const progress = progressOf(onProgress, 5 + SCHEMA.length * 3);
      const attempt = async (name: string, work: () => Promise<void>): Promise<boolean> => {
        try {
          await work();
          return true;
        } catch (error) {
          const { code, message, reference } = translateError(error);
          result.failed.push({ name, code, message: reference ? `${message} (${reference})` : message });
          return false;
        } finally {
          progress(name);
        }
      };

      await attempt('HD-Groups', () => this._ensureGroups(result));
      await attempt('HD-Levels', () => this._ensureLevels(result));
      const principals = await this._readPrincipals();

      // Each list is closed for everybody but the owners before it receives columns or content.
      await inParallel(SCHEMA, schema => attempt(schema.name, () => this._ensureList(schema, principals, result)));
      this._site.forgetLists();
      const lists = await this._site.getLists();
      const existing = SCHEMA.filter(schema => !!lists[schema.name]);
      await inParallel(existing, schema => attempt(schema.name, () =>
        this._ensureColumns(schema, lists[schema.name]?.id ?? '', schema.columns.filter(column => !column.target), {}, result)));
      const ids: Partial<Record<ListName, string>> = {};
      existing.forEach(schema => { ids[schema.name] = lists[schema.name]?.id; });
      await inParallel(existing, schema => attempt(schema.name, async () => {
        await this._ensureColumns(schema, ids[schema.name] ?? '', schema.columns.filter(column => !!column.target), ids, result);
        await this._ensureSystemIndexes(schema, ids[schema.name] ?? '');
      }));

      await attempt('HD-Members', () => this._addMembers(options, principals));
      await attempt('HD-Access', () => this._openSite(principals));
      const isComplete = result.failed.length === 0;
      if (isComplete && storedVersion !== undefined) {
        for (const upgrade of (this._options.upgrades ?? UPGRADES).filter(item => item.to > storedVersion && item.to <= this._version).sort((a, b) => a.to - b.to)) {
          await attempt(`HD-Upgrade-${upgrade.to}`, () => upgrade.run(this._site));
        }
      }
      if (result.failed.length === 0) {
        await attempt('HD-Content', async () => {
          await new SharePointAppSettingsStore(this._site).seed({
            TenantId: this._options.tenantId,
            // Without the publisher's key no release is read, so the placeholder address is not stored.
            ReleaseBaseUrl: product.releasePublicKeyJwk ? product.releaseBaseUrl : ''
          });
          await this._addAgents(options.agents);
          if (options.addStarterSettings) {
            await addStarterContent(new SharePointReferenceStore(this._site), this._settings);
          }
        });
      }
      if (result.failed.length === 0) {
        // Written last: without it the app does not open, so nobody works on a half-finished structure.
        await attempt('schemaVersion', async () => this._settings.write('schemaVersion', {
          version: this._version, lastRunAt: (this._options.now?.() ?? new Date()).toISOString(), by: (await this._site.getCurrentUser()).name
        }));
      }
      this._site.forgetLists();
      onProgress({ percent: 100, current: 'schemaVersion' });
      return result;
    });
  }

  private get _version(): number {
    return this._options.schemaVersion ?? SCHEMA_VERSION;
  }

  /** `undefined` when no setup has been completed. */
  private async _storedVersion(): Promise<number | undefined> {
    try {
      const stored = await this._settings.read('schemaVersion');
      return typeof stored?.version === 'number' && stored.version > 0 ? stored.version : undefined;
    } catch (error) {
      const { code } = translateError(error);
      // Damaged text, or the column does not exist yet because the first run was interrupted.
      if (code === 'validation' || code === 'unexpected') {
        return undefined;
      }
      throw error;
    }
  }

  private async _storedVersionIfAny(): Promise<number | undefined> {
    return (await this._site.getLists())[LIST.config] ? this._storedVersion() : undefined;
  }

  private _foreignLists(lists: Awaited<ReturnType<SharePointSite['getLists']>>): ListName[] {
    return (Object.keys(lists) as ListName[]).filter(name => (lists[name]?.description ?? '').indexOf(MARK) < 0);
  }

  private async _hasGroups(): Promise<boolean> {
    try {
      return Object.keys((await this._readPrincipals(true)).groups).length > 0;
    } catch {
      // Not even the groups may be read: "no access" is then the right message, too.
      return true;
    }
  }

  // Groups and levels ------------------------------------------------------------------------------------------------

  /** Levels belong to the top site of the collection and are used by every site below it. */
  private get _rootWeb(): IWeb {
    return this._site.sp.site.rootWeb;
  }

  private async _readPrincipals(groupsOnly: boolean = false): Promise<IPrincipals> {
    const groups = await this._site.web.siteGroups.select('Id', 'Title').top(1000)() as unknown as { Id: number; Title: string }[];
    const result: IPrincipals = { groups: {}, levels: {}, changedLevels: [] };
    ROLES.forEach(role => {
      const group = groups.find(item => item.Title === ROLE_GROUP[role]);
      if (group) {
        result.groups[role] = group.Id;
      }
    });
    if (groupsOnly) {
      return result;
    }
    const [owners, levels] = await Promise.all([
      orUndefined(this._site.web.associatedOwnerGroup.select('Id')()) as unknown as Promise<{ Id?: number } | undefined>,
      this._rootWeb.roleDefinitions.select('Id', 'Name', 'RoleTypeKind', 'BasePermissions')() as unknown as
        Promise<{ Id: number; Name: string; RoleTypeKind: number; BasePermissions: IRights }[]>
    ]);
    result.owners = owners?.Id;
    result.levels.Read = levels.find(level => level.RoleTypeKind === READER)?.Id;
    result.levels.Full = levels.find(level => level.RoleTypeKind === ADMINISTRATOR)?.Id;
    (Object.keys(LEVELS) as LevelName[]).forEach(name => {
      const level = levels.find(item => item.Name === name);
      const mask = toMask(LEVELS[name]);
      if (level) {
        result.levels[name] = level.Id;
        if (Number(level.BasePermissions.Low) !== mask.Low || Number(level.BasePermissions.High) !== mask.High) {
          result.changedLevels.push(name);
        }
      }
    });
    return result;
  }

  private async _ensureGroups(result: ISetupResult): Promise<void> {
    const { groups } = await this._readPrincipals(true);
    const descriptions: Record<Role, string> = {
      requester: setupContent.requesterGroup, agent: setupContent.agentGroup, supervisor: setupContent.supervisorGroup
    };
    for (const role of ROLES.filter(item => !groups[item])) {
      await this._site.web.siteGroups.add({
        Title: ROLE_GROUP[role], Description: descriptions[role], AllowMembersEditMembership: false, AllowRequestToJoinLeave: false,
        // Agents and supervisors choose colleagues from these lists, so they must be able to read them.
        OnlyAllowMembersViewMembership: role === 'requester'
      });
      result.created.push(ROLE_GROUP[role]);
    }
  }

  private async _ensureLevels(result: ISetupResult): Promise<void> {
    const principals = await this._readPrincipals();
    let order = 200;
    for (const name of Object.keys(LEVELS) as LevelName[]) {
      const mask = toMask(LEVELS[name]);
      const id = principals.levels[name];
      if (id === undefined) {
        await this._rootWeb.roleDefinitions.add(name, setupContent.levelDescription, order++, mask);
        result.created.push(name);
      } else if (principals.changedLevels.indexOf(name) >= 0) {
        await this._rootWeb.roleDefinitions.getById(id).update({ BasePermissions: { ...mask } } as never);
      }
    }
  }

  private async _addMembers(options: ISetupPeople, principals: IPrincipals): Promise<void> {
    const me = await this._site.getCurrentUser();
    const add = async (role: Role, login: string): Promise<void> => {
      await this._site.web.siteGroups.getById(principals.groups[role] ?? 0).users.add(login);
    };
    const loginOf = async (person: IPerson): Promise<string> => {
      const id = await this._site.users.idOf(person);
      return ((await this._site.web.siteUsers.getById(id).select('LoginName')()) as unknown as { LoginName: string }).LoginName;
    };
    for (const person of [me, ...options.supervisors]) {
      await add('supervisor', await loginOf(person));
    }
    for (const person of options.agents) {
      await add('agent', await loginOf(person));
    }
    for (const person of options.requesterPeople ?? []) {
      await add('requester', await loginOf(person));
    }
    if (options.requesters === 'everyone') {
      const everyone = `c:0-.f|rolemanager|spo-grid-all-users/${this._options.tenantId}`;
      await this._site.users.ensureLogin(everyone);
      await add('requester', everyone);
    }
  }

  private async _addAgents(people: IPerson[]): Promise<void> {
    if (people.length === 0) {
      return;
    }
    const store = new SharePointReferenceStore(this._site);
    const known = (await store.listAgents()).map(agent => agent.person.id);
    for (const person of people) {
      const id = await this._site.users.idOf(person);
      if (known.indexOf(id) < 0) {
        known.push(id);
        await store.saveAgent({ id: 0, person: { ...person, id }, availability: 'Available', specializations: [], maxOpenTickets: 15, isActive: true });
      }
    }
  }

  /** The page of the app is on this site, so everybody who uses the helpdesk must be able to read the site. */
  private async _openSite(principals: IPrincipals): Promise<void> {
    const { roleAssignments } = this._site.web;
    const existing = await this._readAssignments(roleAssignments);
    for (const role of ROLES) {
      const group = principals.groups[role];
      const read = principals.levels.Read;
      if (group && read && !existing.some(item => item.PrincipalId === group && item.RoleDefinitionBindings.some(level => level.Id === read))) {
        await roleAssignments.add(group, read);
      }
    }
  }

  // Lists ------------------------------------------------------------------------------------------------------------

  /** A new object for every request: PnPjs mixes up two requests that run on one object at the same time. */
  private _list(id: string): IList {
    return this._site.web.lists.getById(id);
  }

  private async _ensureList(schema: IListSchema, principals: IPrincipals, result: ISetupResult): Promise<void> {
    let id = (await this._site.getLists())[schema.name]?.id;
    if (!id) {
      const created = await this._site.web.lists.add(
        schema.name, `${setupContent.listDescription} ${MARK}`, schema.kind === 'library' ? 101 : 100, false, { OnQuickLaunch: false }
      ) as unknown as { Id: string };
      id = created.Id;
      result.created.push(schema.name);
    }
    const wanted = settingsOf(schema);
    const differences = await this._settingDifferences(id, wanted);
    if (Object.keys(differences).length > 0) {
      // SharePoint accepts drafts and approval only when versions are on already.
      const { EnableVersioning, ...rest } = differences;
      if (EnableVersioning !== undefined) {
        await this._list(id).update({ EnableVersioning } as never);
      }
      if (Object.keys(rest).length > 0) {
        await this._list(id).update(rest as never);
      }
    }
    await this._applyPermissions(schema, id, principals);
  }

  private async _settingDifferences(listId: string, wanted: ListSettings): Promise<ListSettings> {
    const actual = await this._list(listId).select(...Object.keys(wanted))() as unknown as ListSettings;
    const differences: ListSettings = {};
    Object.keys(wanted).forEach(name => {
      if (actual[name] !== wanted[name]) {
        differences[name] = wanted[name];
      }
    });
    return differences;
  }

  private async _checkList(schema: IListSchema, listId: string, principals: IPrincipals): Promise<ISetupFinding[]> {
    const [fields, settings, plan] = await Promise.all([
      this._readFields(listId), this._settingDifferences(listId, settingsOf(schema)), this._planPermissions(schema, listId, principals)
    ]);
    const findings: ISetupFinding[] = [];
    for (const column of schema.columns) {
      const field = fields.find(item => item.InternalName === column.name);
      if (!field) {
        findings.push({ area: 'column', name: column.name, problem: 'missing', parent: schema.name });
      } else if (field.TypeAsString !== SHAREPOINT_TYPE[column.type] || missingChoices(column, field.SchemaXml).length > 0) {
        findings.push({ area: 'column', name: column.name, problem: 'different', parent: schema.name });
      } else if (column.isIndexed && !field.Indexed) {
        findings.push({ area: 'index', name: column.name, problem: 'missing', parent: schema.name });
      }
    }
    schema.systemIndexes
      .filter(name => !fields.find(item => item.InternalName === name)?.Indexed)
      .forEach(name => findings.push({ area: 'index', name, problem: 'missing', parent: schema.name }));
    Object.keys(settings).forEach(name => findings.push({ area: 'settings', name, problem: 'different', parent: schema.name }));
    if (plan.isShared || plan.add.length > 0 || plan.remove.length > 0) {
      findings.push({ area: 'permission', name: schema.name, problem: 'different' });
    }
    return findings;
  }

  // Columns ----------------------------------------------------------------------------------------------------------

  private async _readFields(listId: string): Promise<IFieldRow[]> {
    return this._list(listId).fields.select('InternalName', 'TypeAsString', 'Indexed', 'SchemaXml').top(500)() as unknown as Promise<IFieldRow[]>;
  }

  private async _ensureColumns(
    schema: IListSchema, listId: string, columns: IColumn[], targets: Partial<Record<ListName, string>>, result: ISetupResult
  ): Promise<void> {
    const fields = await this._readFields(listId);
    for (const column of columns) {
      const field = fields.find(item => item.InternalName === column.name);
      if (!field) {
        const targetListId = column.target && targets[column.target.list];
        if (column.target && !targetListId) {
          throw new AppError('unexpected', `The list ${column.target.list} for column ${column.name} is missing.`);
        }
        const xml = column.siteColumnId ? await this._ensureSiteColumn(column) : toFieldXml(column, { label: labelOf(column), targetListId });
         
        await this._list(listId).fields.createFieldAsXml({ SchemaXml: xml, Options: schema.kind === 'library' || schema.isReadInSharePoint ? NAME_HINT | IN_DEFAULT_VIEW : NAME_HINT } as never);
        result.created.push(`${schema.name}.${column.name}`);
        continue;
      }
      if (field.TypeAsString !== SHAREPOINT_TYPE[column.type]) {
        // Changing the type could destroy content, so a person has to decide.
        throw new AppError('unexpected', `The column ${column.name} has the type ${field.TypeAsString} instead of ${SHAREPOINT_TYPE[column.type]}.`);
      }
      const choices = missingChoices(column, field.SchemaXml);
      if (choices.length > 0) {
        await this._list(listId).fields.getByInternalNameOrTitle(column.name).update({ SchemaXml: addChoices(field.SchemaXml, choices) }, 'SP.Field');
      }
      if (column.isIndexed && !field.Indexed) {
        await this._list(listId).fields.getByInternalNameOrTitle(column.name).update({ Indexed: true }, 'SP.Field');
      }
    }
  }

  private async _ensureSystemIndexes(schema: IListSchema, listId: string): Promise<void> {
    const fields = schema.systemIndexes.length > 0 ? await this._readFields(listId) : [];
    for (const name of schema.systemIndexes) {
      if (!fields.find(field => field.InternalName === name)?.Indexed) {
        await this._list(listId).fields.getByInternalNameOrTitle(name).update({ Indexed: true }, 'SP.Field');
      }
    }
  }

  private _siteColumns: Promise<{ webId: string; ids: string[] }> | undefined;
  /** Both libraries use the same site columns and are prepared at the same time, so creation goes one by one. */
  private _siteColumnQueue: Promise<unknown> = Promise.resolve();

  /** Creates the column on the site when needed and returns the definition for the library. */
  private _ensureSiteColumn(column: IColumn): Promise<string> {
    const work = this._siteColumnQueue.then(async () => {
      this._siteColumns = this._siteColumns ?? this._readSiteColumns();
      const known = await this._siteColumns;
      const id = (column.siteColumnId ?? '').toLowerCase();
      const xml = toFieldXml(column, { label: labelOf(column), group: setupContent.siteColumnGroup, webId: known.webId });
      if (known.ids.indexOf(id) < 0) {
        await this._site.web.fields.createFieldAsXml({ SchemaXml: xml, Options: NAME_HINT } as never);
        known.ids.push(id);
      }
      return xml;
    });
    this._siteColumnQueue = work.catch(() => { this._siteColumns = undefined; });
    return work;
  }

  private async _readSiteColumns(): Promise<{ webId: string; ids: string[] }> {
    const [web, fields] = await Promise.all([
      this._site.web.select('Id')() as unknown as Promise<{ Id: string }>,
      this._site.web.fields.select('Id').filter(`Group eq '${setupContent.siteColumnGroup.replace(/'/g, "''")}'`)() as unknown as Promise<{ Id: string }[]>
    ]);
    return { webId: web.Id, ids: fields.map(field => field.Id.replace(/[{}]/g, '').toLowerCase()) };
  }

  // Permissions ------------------------------------------------------------------------------------------------------

  private async _readAssignments(roleAssignments: IList['roleAssignments']): Promise<IAssignmentRow[]> {
    const rows = await roleAssignments
      .select('PrincipalId', 'Member/LoginName', 'Member/Title', 'RoleDefinitionBindings/Id', 'RoleDefinitionBindings/RoleTypeKind')
      .expand('Member', 'RoleDefinitionBindings')() as unknown as IAssignmentRow[];
    // SharePoint adds "Limited Access" by itself where somebody may open a single file. It gives no access here.
    return rows.map(row => ({ ...row, RoleDefinitionBindings: row.RoleDefinitionBindings.filter(level => level.RoleTypeKind !== LIMITED_ACCESS) }));
  }

  private async _planPermissions(schema: IListSchema, listId: string, principals: IPrincipals): Promise<IPermissionPlan> {
    const { HasUniqueRoleAssignments: isOwn } = await this._list(listId).select('HasUniqueRoleAssignments')() as unknown as { HasUniqueRoleAssignments: boolean };
    const actual = isOwn ? await this._readAssignments(this._list(listId).roleAssignments) : [];
    const wanted: { principal: number; level: number }[] = [];
    const want = (principal: number | undefined, level: number | undefined): void => {
      if (principal && level) {
        wanted.push({ principal, level });
      }
    };
    want(principals.owners, principals.levels.Full);
    ROLES.forEach(role => {
      const access = ACCESS[schema.name][role];
      want(principals.groups[role], access && principals.levels[access]);
    });
    const isWanted = (principal: number, level: number): boolean => wanted.some(item => item.principal === principal && item.level === level);
    const keepsOwnAccess = await this._canRemoveOwnAccess(principals);
    const me = await this._site.getCurrentUserId();
    return {
      isShared: !isOwn,
      add: wanted.filter(item => !actual.some(row => row.PrincipalId === item.principal && row.RoleDefinitionBindings.some(level => level.Id === item.level))),
      remove: actual
        // The AI backend reads the knowledge library. An application on any other list is foreign: it is reported and removed.
        .filter(row => schema.name !== LIST.knowledge || !isApplication(row.Member.LoginName))
        .filter(row => row.PrincipalId !== me || keepsOwnAccess)
        .flatMap(row => row.RoleDefinitionBindings.filter(level => !isWanted(row.PrincipalId, level.Id)).map(level => ({ principal: row.PrincipalId, level: level.Id })))
    };
  }

  private async _applyPermissions(schema: IListSchema, listId: string, principals: IPrincipals): Promise<void> {
    const missing = ROLES.filter(role => ACCESS[schema.name][role] && !principals.groups[role]);
    if (missing.length > 0 || !principals.levels.Full || !principals.levels.Read) {
      // Without the groups the list stays closed, but it must not stay open for the whole site.
      await this._closeList(listId);
      throw new AppError('unexpected', 'The groups or permission levels are missing.');
    }
    await this._closeList(listId);
    // The result is read again until nothing is left to change: a permission that did not take effect must never stay unnoticed,
    // above all the direct full control that SharePoint gives the person who separates a list.
    let refusal: unknown;
    for (const pause of SETTLE_PAUSES_MS) {
      await new Promise(resolve => setTimeout(resolve, pause));
      const plan = await this._planPermissions(schema, listId, principals);
      if (!plan.isShared && plan.add.length === 0 && plan.remove.length === 0) {
        return;
      }
      for (const { principal, level } of plan.add) {
        await this._list(listId).roleAssignments.add(principal, level);
      }
      for (const { principal, level } of plan.remove) {
        // An old answer can still name a right that is already gone. The next look decides.
        await this._list(listId).roleAssignments.remove(principal, level).catch(error => { refusal = error; });
      }
    }
    const { isShared, add, remove } = await this._planPermissions(schema, listId, principals);
    if (isShared || add.length > 0 || remove.length > 0) {
      throw refusal ?? new AppError('unexpected', `The permissions of ${schema.name} did not take effect.`);
    }
  }

  private async _closeList(listId: string): Promise<void> {
    const { HasUniqueRoleAssignments: isOwn } = await this._list(listId).select('HasUniqueRoleAssignments')() as unknown as { HasUniqueRoleAssignments: boolean };
    if (!isOwn) {
      await this._list(listId).breakRoleInheritance(false, false);
    }
  }

  private _ownAccess: Promise<boolean> | undefined;

  /** SharePoint gives the person who separates a list direct full control. It can go only if he or she has access otherwise. */
  private _canRemoveOwnAccess({ owners }: IPrincipals): Promise<boolean> {
    this._ownAccess = this._ownAccess ?? (async () => {
      const user = await this._site.web.currentUser.select('Id', 'IsSiteAdmin')() as unknown as { Id: number; IsSiteAdmin: boolean };
      if (user.IsSiteAdmin || !owners) {
        return user.IsSiteAdmin;
      }
      const members = await this._site.web.siteGroups.getById(owners).users.select('Id')() as unknown as { Id: number }[];
      return members.some(member => member.Id === user.Id);
    })();
    return this._ownAccess;
  }
}

/** Settings of a list as SharePoint names them. */
function settingsOf(schema: IListSchema): ListSettings {
  const settings: ListSettings = {
    EnableVersioning: schema.hasVersions,
    // Tickets, notes and settings must never come up in SharePoint or Microsoft 365 search.
    NoCrawl: !schema.isSearchable
  };
  if (schema.kind === 'library') {
    settings.EnableMinorVersions = !!schema.hasApproval;
    settings.EnableModeration = !!schema.hasApproval;
    // Files must not stay checked out, invisible to others, after a normal upload.
    settings.ForceCheckout = false;
    if (schema.hasApproval) {
      // 2 = drafts are visible to their author and to people who can approve.
      settings.DraftVersionVisibility = 2;
    }
  } else {
    // 2 = only items created by the user, for reading and for writing.
    settings.ReadSecurity = schema.isOwnItemsOnly ? 2 : 1;
    settings.WriteSecurity = schema.isOwnItemsOnly ? 2 : 1;
    settings.ExcludeFromOfflineClient = true;
  }
  return settings;
}

function isApplication(loginName: string): boolean {
  return /\|ms\.sp\.ext\||^i:0i\.t\|/i.test(loginName);
}

function labelOf(column: IColumn): string {
  return (columnLabels as Readonly<Record<string, string>>)[column.name] ?? column.name;
}

function progressOf(report: (progress: ISetupProgress) => void, steps: number): (current: string) => void {
  let done = 0;
  return current => {
    done++;
    report({ percent: Math.min(99, Math.round((done / steps) * 100)), current });
  };
}

async function inParallel<T, R>(items: readonly T[], work: (item: T) => Promise<R>): Promise<R[]> {
  const results: R[] = [];
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(PARALLEL, items.length) }, async () => {
    while (next < items.length) {
      const index = next++;
      results[index] = await work(items[index]);
    }
  }));
  return results;
}
