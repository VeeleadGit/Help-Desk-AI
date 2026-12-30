import type { TimelinePipe } from '@pnp/core';
import { DefaultParse } from '@pnp/queryable';
import { DefaultHeaders, DefaultInit } from '@pnp/sp';
import { PermissionKind } from '@pnp/sp/security';
import { columnsOf, conjuncts, evaluate, type Node, parseFilter } from './odata';

/**
 * An in-memory SharePoint behind PnPjs, on the level of HTTP requests. It checks what the product relies on: columns must
 * exist and take the right values, queries over more than 5,000 rows are refused without a suitable index, ETags are
 * compared, permissions and "own items" are applied, drafts are hidden from readers.
 *
 * It is our model of SharePoint. It finds our mistakes; it cannot prove how a real tenant behaves (tests L4 and L6).
 */
export const SITE = 'https://contoso.sharepoint.com/sites/helpdesk';
const PATH = '/sites/helpdesk';
const THRESHOLD = 5000;
const FULL_LOW = 0xffffffff;
const FULL_HIGH = 0x7fffffff;

export interface IFakeUser {
  id: number;
  title: string;
  email: string;
  login: string;
  isSiteAdmin?: boolean;
  /** 1 = person, 4 = security group. */
  type: number;
}

interface IFakeGroup {
  id: number;
  title: string;
  members: number[];
}

interface ILevel {
  id: number;
  name: string;
  kind: number;
  low: number;
  high: number;
}

interface IField {
  name: string;
  type: string;
  isIndexed: boolean;
  xml: string;
  /** Name of the list a lookup points to. */
  target?: string;
  show?: string;
  isMultiple?: boolean;
}

interface IVersion {
  major: number;
  minor: number;
  values: Record<string, unknown>;
  /** Text, or the file itself where the browser can read its bytes. */
  content?: string | Blob;
  editor: number;
  at: string;
  comment: string;
  /** 0 approved, 2 pending, 3 draft. */
  moderation: number;
}

export interface IFakeItem {
  id: number;
  guid: string;
  values: Record<string, unknown>;
  author: number;
  editor: number;
  created: string;
  modified: string;
  attachments: { name: string; content: Blob }[];
  versions: IVersion[];
  path?: string;
  isFolder?: boolean;
  /** Text, or the file itself where the browser can read its bytes. */
  content?: string | Blob;
  checkedOutBy?: number;
}

export interface IFakeList {
  id: string;
  title: string;
  description: string;
  template: number;
  path: string;
  fields: IField[];
  /** Columns that the setup put into the standard view. */
  viewFields: string[];
  items: IFakeItem[];
  nextId: number;
  settings: Record<string, unknown>;
  hasOwnPermissions: boolean;
  assignments: { principal: number; level: number }[];
}

interface IRequest {
  /** The read goes past the cache of the browser. */
  isFresh: boolean;
  user: IFakeUser;
  method: string;
  path: string;
  query: URLSearchParams;
  headers: Record<string, string>;
  body: Record<string, unknown>;
  raw: unknown;
}

class Failure extends Error {
  public constructor(public readonly status: number, public readonly code: string, message: string, public readonly headers: Record<string, string> = {}) {
    super(message);
  }
}
const notFound = (what: string = 'Item does not exist.'): Failure => new Failure(404, '-2130575338', what);
const denied = (): Failure => new Failure(403, '-2147024891', 'Access denied.');

const SYSTEM_FIELDS: [string, string][] = [
  ['ID', 'Counter'], ['Title', 'Text'], ['Created', 'DateTime'], ['Modified', 'DateTime'], ['Author', 'User'], ['Editor', 'User'], ['Attachments', 'Attachments']
];
const PERSON_PARTS: Record<string, keyof IFakeUser> = { Id: 'id', Title: 'title', EMail: 'email', Email: 'email' };

export class FakeSharePoint {
  public readonly users: IFakeUser[] = [];
  public readonly groups: IFakeGroup[] = [];
  public readonly levels: ILevel[] = [];
  public readonly lists: IFakeList[] = [];
  public readonly siteFields: IField[] = [];
  public readonly siteAssignments: { principal: number; level: number }[] = [];
  public readonly requests: { user: string; method: string; path: string; query: string }[] = [];
  /** People of the organisation who have never been on the site. */
  public readonly directory: { name: string; email: string }[] = [];
  public searchHits: number[] = [];
  /** Files of other libraries that the search returns, with the names of its fields. */
  public searchFiles: Record<string, string>[] = [];
  /** The texts that were searched. */
  public readonly searches: string[] = [];
  /** Lets chosen requests fail: return a status, or nothing for a normal answer. */
  public intercept: ((method: string, path: string) => { status: number; headers?: Record<string, string> } | undefined) | undefined;
  /** What a browser remembers of each list: SharePoint answers "not modified" after a change of permissions, so an old copy comes back. */
  private readonly _browserCache: Record<string, boolean> = {};
  public time: number = Date.parse('2026-12-23T09:00:00Z');
  private _guid: number = 0;
  private _principal: number = 0;

  public constructor() {
    this.levels.push(
      { id: 1001, name: 'Vollzugriff', kind: 5, low: FULL_LOW, high: FULL_HIGH },
      { id: 1002, name: 'Lesen', kind: 2, low: 0x18031061, high: 0x30 },
      { id: 1003, name: 'Bearbeiten', kind: 6, low: 0x181310ef, high: 0x30 },
      { id: 1004, name: 'Beschränkter Zugriff', kind: 1, low: 0x8010000, high: 0x30 }
    );
    const owners = this.addGroup('Helpdesk Owners');
    const members = this.addGroup('Helpdesk Members');
    this.siteAssignments.push({ principal: owners.id, level: 1001 }, { principal: members.id, level: 1003 });
  }

  // Set-up of a test -------------------------------------------------------------------------------------------------

  public addUser(title: string, email: string, options: { isSiteAdmin?: boolean; groups?: string[] } = {}): IFakeUser {
    const user: IFakeUser = { id: ++this._principal, title, email, login: `i:0#.f|membership|${email}`, isSiteAdmin: options.isSiteAdmin, type: 1 };
    this.users.push(user);
    (options.groups ?? []).forEach(name => this.group(name).members.push(user.id));
    return user;
  }

  public addGroup(title: string): IFakeGroup {
    const group = { id: ++this._principal, title, members: [] as number[] };
    this.groups.push(group);
    return group;
  }

  public group(title: string): IFakeGroup {
    const group = this.groups.find(item => item.title === title);
    if (!group) {
      throw notFound(`Group ${title}`);
    }
    return group;
  }

  public list(title: string): IFakeList {
    const list = this.lists.find(item => item.title === title);
    if (!list) {
      throw notFound(`List ${title}`);
    }
    return list;
  }

  /** Behaviours for `new SharePointSite(SITE, ...)`: requests of this connection act as one person. */
  public as(email: string): TimelinePipe[] {
    return [
      DefaultHeaders(), DefaultInit(), DefaultParse(),
      ((instance: { on: { send: { replace: (work: (url: URL, init: RequestInit) => Promise<unknown>) => void } } }) => {
        instance.on.send.replace((url, init) => this._send(email, url, init));
        return instance;
      }) as unknown as TimelinePipe
    ];
  }

  /** Puts a row into a list without a request, for large lists. */
  public seed(title: string, author: number, values: Record<string, unknown>): IFakeItem {
    const list = this.list(title);
    const at = this._now();
    const item: IFakeItem = { id: list.nextId++, guid: this._newGuid(), values, author, editor: author, created: at, modified: at, attachments: [], versions: [] };
    list.items.push(item);
    return item;
  }

  // Requests ---------------------------------------------------------------------------------------------------------

  private async _send(email: string, url: URL, init: RequestInit): Promise<unknown> {
    const parsed = new URL(url.toString());
    const position = parsed.pathname.toLowerCase().indexOf('/_api/');
    const method = String((init.headers as Record<string, string> | undefined)?.['X-HTTP-Method'] ?? init.method ?? 'GET').toUpperCase();
    const path = decodeURIComponent(parsed.pathname.slice(position + 6)).replace(/^web(?=\/|$)/i, 'web').replace(/^site\/rootweb/i, 'web');
    this.requests.push({ user: email, method, path, query: decodeURIComponent(parsed.search.replace(/\+/g, ' ')) });
    this.time += 1000;
    try {
      const planned = this.intercept?.(method, path);
      if (planned) {
        throw new Failure(planned.status, '', 'Planned failure', planned.headers);
      }
      const user = this.users.find(item => item.email.toLowerCase() === email.toLowerCase());
      if (!user) {
        throw new Failure(401, '', 'Not signed in');
      }
      const isJson = typeof init.body === 'string' && /json/.test(String((init.headers as Record<string, string>)['Content-Type'] ?? '')) && /^\s*[{[]/.test(init.body);
      const request: IRequest = {
        isFresh: init.cache === 'no-store', user, method, path, query: parsed.searchParams, headers: init.headers as Record<string, string>,
        body: isJson ? JSON.parse(init.body as string) : {}, raw: init.body
      };
      const answer = await this._handle(request);
      return respond(200, answer);
    } catch (error) {
      if (error instanceof Failure) {
        const body = JSON.stringify({ 'odata.error': { code: `${error.code}, Microsoft.SharePoint.SPException`, message: { lang: 'en-US', value: error.message } } });
        return respond(error.status, body, error.headers);
      }
      return respond(400, JSON.stringify({ 'odata.error': { code: '-1, Test', message: { value: `${(error as Error).message} [${method} ${path}]` } } }));
    }
  }

  private async _handle(request: IRequest): Promise<unknown> {
    const { path, method, user, body } = request;
    let match: RegExpExecArray | null;
    const is = (pattern: RegExp): boolean => !!(match = pattern.exec(path));
    const part = (index: number): string => ((match as RegExpExecArray)[index] ?? '').replace(/''/g, "'");

    if (is(/^contextinfo$/i)) {
      return { FormDigestValue: 'digest', FormDigestTimeoutSeconds: 1800 };
    }
    if (is(/^site$/)) {
      return { Id: 'AAAAAAAA-0000-4000-8000-000000000001' };
    }
    if (is(/^web$/)) {
      return { Id: 'BBBBBBBB-0000-4000-8000-000000000002', Title: 'Helpdesk', EffectiveBasePermissions: toRights(this._webRights(user)) };
    }
    if (is(/^web\/currentuser$/i)) {
      return userJson(user);
    }
    if (is(/^web\/regionalsettings\/timezone$/i)) {
      return { Id: 4, Description: '(UTC+01:00) Amsterdam, Berlin, Bern, Rome, Stockholm, Vienna' };
    }
    if (is(/^web\/ensureuser\('?(.*?)'?\)$/i) || is(/^web\/ensureuser$/i)) {
      return this._ensureUser(String(body.logonName ?? part(1)));
    }
    if (is(/^web\/siteusers\/getbyemail\('(.*)'\)$/i)) {
      const found = this.users.find(item => item.email.toLowerCase() === decodeURIComponent(part(1)).toLowerCase());
      if (!found) {
        throw notFound('User cannot be found.');
      }
      return userJson(found);
    }
    if (is(/^web\/siteusers\/getbyid\((\d+)\)$/i)) {
      return userJson(this._user(Number(part(1))));
    }
    if (is(/clientpeoplepickerresolveuser$/i)) {
      const found = this._pick(String((body.queryParams as Record<string, string>).QueryString))[0];
      return { value: JSON.stringify(found ? { ...found, IsResolved: true } : { Key: '', IsResolved: false }) };
    }
    if (is(/clientpeoplepickersearchuser$/i)) {
      const { QueryString: wanted, PrincipalType: kinds } = body.queryParams as Record<string, string | number>;
      return { value: JSON.stringify(this._pick(String(wanted), Number(kinds) > 1)) };
    }
    if (is(/^search\/postquery$/i)) {
      this.searches.push(String((body.request as Record<string, unknown> | undefined)?.Querytext ?? ''));
      return this._search();
    }
    if (is(/^web\/(sitegroups|associatedownergroup)(.*)$/i)) {
      return this._handleGroups(request, part(1).toLowerCase() === 'associatedownergroup' ? `/getByName('Helpdesk Owners')${part(2)}` : part(2));
    }
    if (is(/^web\/roledefinitions(.*)$/i)) {
      return this._handleLevels(request, part(1));
    }
    if (is(/^web\/roleassignments(.*)$/i)) {
      this._demandOwner(user);
      return this._handleAssignments(this.siteAssignments, request, part(1));
    }
    if (is(/^web\/fields(.*)$/i)) {
      if (method === 'GET') {
        return { value: this.siteFields.map(field => ({ Id: /ID="\{([^}]+)\}"/.exec(field.xml)?.[1] ?? '' })) };
      }
      this._demandOwner(user);
      this.siteFields.push(this._toField(String((body.parameters as Record<string, string>).SchemaXml)));
      return {};
    }
    if (is(/^web\/lists$/i)) {
      return method === 'GET' ? this._visibleLists(user) : this._addList(request);
    }
    if (is(/^web\/lists\('([^']+)'\)(.*)$/i)) {
      const list = this.lists.find(item => item.id === part(1));
      if (!list || !this._can(user, list, PermissionKind.ViewListItems)) {
        throw notFound('List does not exist.');
      }
      return this._handleList(list, request, part(2));
    }
    if (is(/^web\/getfilebyserverrelativepath\(decodedurl='((?:[^']|'')*)'\)(.*)$/i)) {
      return this._handleFile(part(1), request, part(2));
    }
    if (is(/^web\/getfilebyid\('([^']+)'\)(.*)$/i)) {
      const item = this.lists.flatMap(list => list.items).find(entry => entry.guid.toLowerCase() === part(1).toLowerCase());
      if (!item?.path) {
        throw notFound('File not found.');
      }
      return this._handleFile(item.path, request, part(2));
    }
    if (is(/^web\/getfolderbyserverrelativepath\(decodedurl='((?:[^']|'')*)'\)(.*)$/i)) {
      return this._handleFolder(part(1), request, part(2));
    }
    if (is(/^web\/folders\/addusingpath\(decodedurl='((?:[^']|'')*)',overwrite=false\)$/i)) {
      return this._addFolder(part(1), user);
    }
    if (is(/^sp\.movecopyutil\.movefilebypath/i)) {
      return this._move(request);
    }
    throw new Error('This request is not part of the test model.');
  }

  // Permissions ------------------------------------------------------------------------------------------------------

  private _principalsOf(user: IFakeUser): number[] {
    const everyone = this.users.find(item => /spo-grid-all-users/.test(item.login));
    const own = [user.id, ...(everyone ? [everyone.id] : [])];
    return [...own, ...this.groups.filter(group => group.members.some(member => own.indexOf(member) >= 0)).map(group => group.id)];
  }

  private _rights(user: IFakeUser, assignments: { principal: number; level: number }[]): { low: number; high: number } {
    if (user.isSiteAdmin) {
      return { low: FULL_LOW, high: FULL_HIGH };
    }
    const principals = this._principalsOf(user);
    let low = 0;
    let high = 0;
    assignments.filter(item => principals.indexOf(item.principal) >= 0).forEach(item => {
      const level = this.levels.find(entry => entry.id === item.level);
       
      low = (low | (level?.low ?? 0)) >>> 0;
      high = (high | (level?.high ?? 0)) >>> 0;
       
    });
    return { low, high };
  }

  private _webRights(user: IFakeUser): { low: number; high: number } {
    return this._rights(user, this.siteAssignments);
  }

  public rightsOn(email: string, title: string): { low: number; high: number } {
    const user = this.users.find(item => item.email === email) as IFakeUser;
    return this._listRights(user, this.list(title));
  }

  private _listRights(user: IFakeUser, list: IFakeList): { low: number; high: number } {
    return this._rights(user, list.hasOwnPermissions ? list.assignments : this.siteAssignments);
  }

  private _can(user: IFakeUser, list: IFakeList, kind: PermissionKind): boolean {
     
    return (this._listRights(user, list).low & (1 << (kind - 1))) !== 0;
  }

  private _demand(user: IFakeUser, list: IFakeList, kind: PermissionKind): void {
    if (!this._can(user, list, kind)) {
      throw denied();
    }
  }

  private _demandOwner(user: IFakeUser): void {
    if (this._webRights(user).low !== FULL_LOW) {
      throw denied();
    }
  }

  private _canSee(user: IFakeUser, list: IFakeList, item: IFakeItem): boolean {
    if (list.settings.ReadSecurity === 2 && item.author !== user.id && !this._can(user, list, PermissionKind.CancelCheckout)) {
      return false;
    }
    return !list.settings.EnableModeration || this._seesDrafts(user, list, item) || !!approvedVersion(item);
  }

  private _seesDrafts(user: IFakeUser, list: IFakeList, item: IFakeItem): boolean {
    return !list.settings.EnableModeration || item.author === user.id || item.checkedOutBy === user.id || this._can(user, list, PermissionKind.ApproveItems);
  }

  /** The state of an item for this user: readers of a library get the last approved version. */
  private _view(user: IFakeUser, list: IFakeList, item: IFakeItem): IFakeItem {
    if (item.path === undefined || this._seesDrafts(user, list, item)) {
      return item;
    }
    const approved = approvedVersion(item) as IVersion;
    return { ...item, values: approved.values, content: approved.content, versions: item.versions.slice(0, item.versions.indexOf(approved) + 1), modified: approved.at, editor: approved.editor };
  }

  // Lists ------------------------------------------------------------------------------------------------------------

  private _visibleLists(user: IFakeUser): unknown {
    return {
      value: this.lists.filter(list => this._can(user, list, PermissionKind.ViewListItems)).map(list => ({
        Id: list.id, Title: list.title, Description: list.description, ItemCount: list.items.length,
        EffectiveBasePermissions: toRights(this._listRights(user, list)), RootFolder: { ServerRelativeUrl: list.path }
      }))
    };
  }

  private _addList({ user, body }: IRequest): unknown {
    this._demandOwner(user);
    const title = String(body.Title);
    if (this.lists.some(list => list.title === title)) {
      throw new Failure(500, '-2130575342', 'A list with this title exists.');
    }
    const isLibrary = body.BaseTemplate === 101;
    const list: IFakeList = {
      id: this._newGuid(), title, description: String(body.Description), template: Number(body.BaseTemplate),
      path: `${PATH}/${isLibrary ? '' : 'Lists/'}${title}`, items: [], nextId: 1, hasOwnPermissions: false, assignments: [],
      viewFields: [],
      fields: [
        ...SYSTEM_FIELDS.map(([name, type]): IField => ({ name, type, isIndexed: name === 'ID', xml: `<Field Type="${type}" Name="${name}"/>` })),
        ...(isLibrary ? ['FileLeafRef', 'FileRef', 'OData__UIVersionString', 'OData__ModerationStatus', 'FSObjType'].map((name): IField =>
          ({ name, type: 'File', isIndexed: false, xml: '' })) : [])
      ],
      settings: {
        EnableVersioning: isLibrary, EnableMinorVersions: false, EnableModeration: false, DraftVersionVisibility: 0, ReadSecurity: 1, WriteSecurity: 1,
        NoCrawl: false, ExcludeFromOfflineClient: false, ForceCheckout: false
      }
    };
    this.lists.push(list);
    return { Id: list.id };
  }

  private async _handleList(list: IFakeList, request: IRequest, rest: string): Promise<unknown> {
    const { user, method, body, query } = request;
    let match: RegExpExecArray | null;
    if (rest === '') {
      if (method === 'GET') {
        const all: Record<string, unknown> = { ...list.settings, Id: list.id, Title: list.title, HasUniqueRoleAssignments: this._cached(list, request.isFresh) };
        return pick(all, query.get('$select'));
      }
      this._demandOwner(user);
      Object.keys(body).forEach(name => {
        if (!(name in list.settings)) {
          throw new Error(`The list has no property ${name}`);
        }
        if (name === 'EnableModeration' && body[name] && !list.settings.EnableVersioning) {
          throw new Error('Approval needs versions.');
        }
        list.settings[name] = body[name];
      });
      return {};
    }
    if (rest === '/fields') {
      return { value: list.fields.map(field => ({ InternalName: field.name, TypeAsString: field.type, Indexed: field.isIndexed, SchemaXml: field.xml })) };
    }
    if (/^\/fields\/createfieldasxml$/i.test(rest)) {
      this._demandOwner(user);
      const field = this._toField(String((body.parameters as Record<string, string>).SchemaXml));
      // 16 = "add to the standard view".
      if (Number((body.parameters as Record<string, unknown>).Options) & 16) {
        list.viewFields.push(field.name);
      }
      if (list.fields.some(item => item.name === field.name)) {
        throw new Error(`Column ${field.name} exists.`);
      }
      list.fields.push(field);
      return {};
    }
    if ((match = /^\/fields\/getbyinternalnameortitle\('([^']+)'\)$/i.exec(rest))) {
      this._demandOwner(user);
      const field = this._field(list, match[1]);
      if (body.Indexed) {
        field.isIndexed = true;
      }
      if (body.SchemaXml) {
        field.xml = String(body.SchemaXml);
      }
      return {};
    }
    if (/^\/breakroleinheritance\(copyroleassignments=false/i.test(rest)) {
      this._demandOwner(user);
      list.hasOwnPermissions = true;
      list.assignments = [{ principal: user.id, level: 1001 }];
      return {};
    }
    if ((match = /^\/roleassignments(.*)$/i.exec(rest))) {
      this._demandOwner(user);
      return this._handleAssignments(list.assignments, request, match[1]);
    }
    if (rest === '/items') {
      return method === 'GET' ? this._queryItems(list, user, query) : this._addItem(list, user, body);
    }
    if ((match = /^\/items\((\d+)\)(.*)$/i.exec(rest))) {
      return this._handleItem(list, Number(match[1]), request, match[2]);
    }
    throw new Error('Unknown list request.');
  }

  private _toField(xml: string): IField {
    const attribute = (name: string): string | undefined => new RegExp(`\\s${name}="([^"]*)"`).exec(xml)?.[1];
    const target = attribute('List');
    const targetList = target && target !== 'UserInfo' ? this.lists.find(list => `{${list.id}}` === target) : undefined;
    if (target && target !== 'UserInfo' && !targetList) {
      throw new Error(`Unknown list ${target}`);
    }
    return {
      name: attribute('Name') ?? '', type: attribute('Type') ?? '', isIndexed: attribute('Indexed') === 'TRUE', xml, target: targetList?.title,
      show: attribute('ShowField'), isMultiple: attribute('Mult') === 'TRUE'
    };
  }

  private _field(list: IFakeList, name: string): IField {
    const field = list.fields.find(item => item.name === name || (name === 'Id' && item.name === 'ID'));
    if (!field) {
      throw new Error(`The field or property '${name}' does not exist in ${list.title}.`);
    }
    return field;
  }

  // Rows -------------------------------------------------------------------------------------------------------------

  /** Value of a column in a filter or in `$select`. Unknown names and forgotten `$expand` are errors, as in SharePoint. */
  private _read(list: IFakeList, item: IFakeItem, name: string, expanded: string[]): unknown {
    const [column, inner] = name.split('/');
    if (inner) {
      if (expanded.indexOf(column) < 0) {
        throw new Error(`The query to field '${name}' needs $expand=${column}.`);
      }
      if (column === 'AttachmentFiles') {
        return undefined;
      }
      if (column === 'File') {
        return item.guid;
      }
      const field = this._field(list, column);
      const values = asArray(this._value(item, field)).map(id => this._readTarget(field, Number(id), inner));
      return field.isMultiple ? values : values[0];
    }
    const idOf = /^(.+)Id$/.exec(name);
    if (idOf && list.fields.some(field => field.name === idOf[1] && /^(User|Lookup|LookupMulti)$/.test(field.type))) {
      return this._value(item, this._field(list, idOf[1]));
    }
    const field = this._field(list, name);
    if (/^(User|Lookup|LookupMulti)$/.test(field.type)) {
      throw new Error(`Column ${name} must be expanded or read as ${name}Id.`);
    }
    return this._value(item, field);
  }

  private _value(item: IFakeItem, field: IField): unknown {
    const newest = item.versions[item.versions.length - 1];
    switch (field.name) {
      case 'ID': return item.id;
      case 'Created': return item.created;
      case 'Modified': return item.modified;
      case 'Author': return item.author;
      case 'Editor': return item.editor;
      case 'Attachments': return item.attachments.length > 0;
      case 'FileRef': return item.path;
      case 'FileLeafRef': return item.path?.split('/').pop();
      case 'FSObjType': return item.isFolder ? 1 : 0;
      case 'OData__UIVersionString': return `${newest?.major ?? 1}.${newest?.minor ?? 0}`;
      case 'OData__ModerationStatus': return newest?.moderation ?? 0;
      default: return item.values[field.name] ?? null;
    }
  }

  private _readTarget(field: IField, id: number, inner: string): unknown {
    if (field.type === 'User') {
      const user = this.users.find(entry => entry.id === id);
      return user ? user[PERSON_PARTS[inner]] : undefined;
    }
    const target = this.list(field.target ?? '');
    const row = target.items.find(entry => entry.id === id);
    return row && (inner === 'Id' ? row.id : this._value(row, this._field(target, inner)));
  }

  private _toJson(list: IFakeList, item: IFakeItem, query: URLSearchParams): Record<string, unknown> {
    const expanded = (query.get('$expand') ?? '').split(',').filter(Boolean);
    const newest = item.versions[item.versions.length - 1];
    const json: Record<string, unknown> = {
      'odata.etag': `"${item.guid},${item.versions.length || 1}"`, 'odata.id': `${SITE}/_api/Web/Lists(guid'${list.id}')/Items(${item.id})`
    };
    for (const name of (query.get('$select') ?? 'Id').split(',')) {
      const [column, inner] = name.split('/');
      if (column === 'AttachmentFiles') {
        json.AttachmentFiles = item.attachments.map(file => ({ FileName: file.name, ServerRelativeUrl: this._attachmentPath(list, item, file.name) }));
        continue;
      }
      const value = this._read(list, item, name, expanded);
      if (!inner) {
        json[name] = value ?? null;
        continue;
      }
      if (column === 'File') {
        json.File = { UniqueId: value };
        continue;
      }
      const isMultiple = this._field(list, column).isMultiple;
      if (isMultiple) {
        json[column] = (value as unknown[]).map(entry => ({ [inner]: entry }));
      } else if (value !== undefined) {
        json[column] = { ...(json[column] as object | undefined), [inner]: value };
      } else {
        json[column] = json[column] ?? (newest ? null : null);
      }
    }
    return json;
  }

  private _queryItems(list: IFakeList, user: IFakeUser, query: URLSearchParams): unknown {
    const source = query.get('$filter');
    const node = source ? parseFilter(source) : undefined;
    const expanded = (query.get('$expand') ?? '').split(',').filter(Boolean);
    const [orderBy, direction] = (query.get('$orderby') ?? 'Id asc').split(' ');
    if (node) {
      columnsOf(node).forEach(name => {
        if (name.indexOf('/') < 0 && list.fields.some(field => field.name === name && field.type === 'Note')) {
          throw new Error(`The field '${name}' of type 'Note' cannot be used in the query filter expression.`);
        }
      });
    }
    this._demandThreshold(list, node, orderBy);
    const rows = list.items
      .filter(item => this._canSee(user, list, item))
      .map(item => this._view(user, list, item))
      .filter(item => !node || evaluate(node, name => this._read(list, item, name, expanded)));
    if (orderBy !== 'Id') {
      throw new Error(`Sorting by ${orderBy} is not expected.`);
    }
    rows.sort((a, b) => (a.id - b.id) * (direction === 'desc' ? -1 : 1));
    const top = Number(query.get('$top') ?? 100);
    if (top > THRESHOLD) {
      throw new Error('At most 5,000 rows.');
    }
    return { value: rows.slice(0, top).map(item => this._toJson(list, item, query)) };
  }

  /** In a large list, one of the conditions must use indexes only and must leave at most 5,000 rows. */
  private _demandThreshold(list: IFakeList, node: Node | undefined, orderBy: string): void {
    if (list.items.length <= THRESHOLD || (!node && orderBy === 'Id')) {
      return;
    }
    const helps = (name: string): boolean => {
      if (name.indexOf('/') >= 0) {
        return false;
      }
      const field = list.fields.find(item => item.name === name || (name === 'Id' && item.name === 'ID'));
      // Person and lookup columns can have an index, but it does not help against the limit.
      return !!field?.isIndexed && !/^(User|Lookup|LookupMulti)$/.test(field.type);
    };
    const parts = node ? conjuncts(node).filter(part => columnsOf(part).every(helps)) : [];
    const idRange = parts.filter(part => columnsOf(part).every(name => name === 'Id'));
    const groups = [...parts.filter(part => idRange.indexOf(part) < 0).map(part => [part]), ...(idRange.length > 0 ? [idRange] : [])];
    const isSmall = groups.some(group =>
      list.items.filter(item => group.every(part => evaluate(part, name => this._read(list, item, name, [])))).length <= THRESHOLD);
    if (!isSmall) {
      throw new Failure(500, '-2147024860', 'The attempted operation is prohibited because it exceeds the list view threshold.');
    }
  }

  private _addItem(list: IFakeList, user: IFakeUser, body: Record<string, unknown>): unknown {
    this._demand(user, list, PermissionKind.AddListItems);
    const at = this._now();
    const item: IFakeItem = {
      id: list.nextId++, guid: this._newGuid(), values: this._defaults(list), author: user.id, editor: user.id, created: at, modified: at, attachments: [], versions: []
    };
    this._write(list, item, body);
    this._remember(item, user, 1, 0);
    list.items.push(item);
    return this._toJson(list, item, new URLSearchParams({ $select: 'Id' }));
  }

  private _defaults(list: IFakeList): Record<string, unknown> {
    const values: Record<string, unknown> = {};
    list.fields.forEach(field => {
      const initial = /<Default>([^<]*)<\/Default>/.exec(field.xml)?.[1];
      if (initial !== undefined) {
        values[field.name] = field.type === 'Boolean' ? initial === '1' : initial;
      }
    });
    return values;
  }

  private _write(list: IFakeList, item: IFakeItem, body: Record<string, unknown>): void {
    Object.keys(body).forEach(name => {
      const value = body[name];
      const reference = /^(.+)Id$/.exec(name);
      const target = reference && list.fields.find(field => field.name === reference[1] && /^(User|Lookup|LookupMulti)$/.test(field.type));
      if (target) {
        if (target.isMultiple !== Array.isArray(value) && value !== null) {
          throw new Error(`Wrong kind of value for ${name}.`);
        }
        asArray(value).forEach(id => {
          const exists = target.type === 'User' ? this.users.some(user => user.id === id) : this.list(target.target ?? '').items.some(row => row.id === id);
          if (!exists) {
            throw new Error(`${name}: ${String(id)} does not exist.`);
          }
        });
        item.values[target.name] = value;
        return;
      }
      if (name === 'FileLeafRef') {
        item.path = `${(item.path ?? '').slice(0, (item.path ?? '').lastIndexOf('/'))}/${String(value)}`;
        return;
      }
      const field = this._field(list, name);
      if (['ID', 'Created', 'Author', 'Editor', 'Modified'].indexOf(field.name) >= 0) {
        throw new Error(`${name} is read-only.`);
      }
      item.values[field.name] = this._checked(field, value);
    });
  }

  private _checked(field: IField, value: unknown): unknown {
    const isRight = value === null || ({
      Text: () => typeof value === 'string' && value.length <= 255 && !/\n/.test(value),
      Note: () => typeof value === 'string',
      Number: () => typeof value === 'number',
      Boolean: () => typeof value === 'boolean',
      DateTime: () => typeof value === 'string' && /^\d{4}-.*Z$/.test(value) && !isNaN(Date.parse(value)),
      Choice: () => field.xml.indexOf(`<CHOICE>${String(value).replace(/&/g, '&amp;')}</CHOICE>`) >= 0
    } as Record<string, () => boolean>)[field.type]?.();
    if (!isRight) {
      throw new Error(`The value ${JSON.stringify(value)} does not fit column ${field.name} (${field.type}).`);
    }
    return value === '' ? null : value;
  }

  private _remember(item: IFakeItem, user: IFakeUser, major: number, minor: number, moderation: number = 0, comment: string = ''): void {
    item.versions.push({ major, minor, values: { ...item.values }, content: item.content, editor: user.id, at: item.modified, moderation, comment });
  }

  private _changed(list: IFakeList, item: IFakeItem, user: IFakeUser, comment: string = ''): void {
    item.modified = this._now();
    item.editor = user.id;
    const { major, minor } = item.versions[item.versions.length - 1] ?? { major: 0, minor: 0 };
    if (list.settings.EnableMinorVersions && !item.isFolder) {
      this._remember(item, user, major, minor + 1, 3, comment);
    } else {
      this._remember(item, user, major + 1, 0, list.settings.EnableModeration ? 2 : 0, comment);
    }
  }

  private async _handleItem(list: IFakeList, id: number, request: IRequest, rest: string): Promise<unknown> {
    const { user, method, body, query, headers, raw } = request;
    const item = list.items.find(entry => entry.id === id);
    if (!item || !this._canSee(user, list, item)) {
      throw notFound();
    }
    if (method === 'GET' && rest === '') {
      return this._toJson(list, this._view(user, list, item), query);
    }
    if (method === 'GET' && /^\/attachmentfiles$/i.test(rest)) {
      return { value: item.attachments.map(file => ({ FileName: file.name, ServerRelativeUrl: this._attachmentPath(list, item, file.name) })) };
    }
    if (method === 'GET' && /^\/versions$/i.test(rest)) {
      return { value: item.versions.map((version, index) => this._versionJson(list, version, index)).reverse() };
    }
    if (method === 'DELETE' || /^\/recycle$/i.test(rest)) {
      this._demand(user, list, PermissionKind.DeleteListItems);
      list.items.splice(list.items.indexOf(item), 1);
      return {};
    }
    const canWrite = list.settings.WriteSecurity !== 2 || item.author === user.id || this._can(user, list, PermissionKind.CancelCheckout);
    if (!canWrite || !this._can(user, list, PermissionKind.EditListItems)) {
      throw denied();
    }
    const upload = /^\/attachmentfiles\/add\(filename='((?:[^']|'')*)'\)$/i.exec(rest);
    if (upload) {
      const name = decodeURIComponent(upload[1].replace(/''/g, "'"));
      if (item.attachments.some(file => file.name.toLowerCase() === name.toLowerCase())) {
        throw new Failure(400, '-2130575257', 'The specified name is already in use.');
      }
      item.attachments.push({ name, content: raw as Blob });
      this._changed(list, item, user);
      return { FileName: name, ServerRelativeUrl: this._attachmentPath(list, item, name) };
    }
    if (rest === '' && method === 'MERGE') {
      const wanted = headers['IF-Match'] ?? headers['If-Match'];
      if (wanted !== undefined && wanted !== '*' && wanted !== `"${item.guid},${item.versions.length || 1}"`) {
        throw new Failure(412, '-1', 'The request ETag value does not match.');
      }
      if (item.checkedOutBy && item.checkedOutBy !== user.id) {
        throw new Failure(423, '-2147018894', 'The file is checked out.');
      }
      if (body.OData__ModerationStatus !== undefined) {
        this._demand(user, list, PermissionKind.ApproveItems);
        item.versions[item.versions.length - 1].moderation = Number(body.OData__ModerationStatus);
        return {};
      }
      this._write(list, item, body);
      if (!item.checkedOutBy) {
        this._changed(list, item, user);
      }
      return {};
    }
    throw new Error('Unknown item request.');
  }

  private _versionJson(list: IFakeList, version: IVersion, index: number): Record<string, unknown> {
    const json: Record<string, unknown> = {};
    list.fields.forEach(field => {
      const value = version.values[field.name] ?? null;
      const label = value === null ? undefined : field.type === 'User' ? this._user(Number(value)).title : String(value);
      json[field.name] = /^(User|Lookup)$/.test(field.type) ? (value === null ? null : { LookupId: value, LookupValue: label }) : value;
    });
    const editor = this._user(version.editor);
    return { ...json, VersionId: (index + 1) * 512, Created: version.at, Modified: version.at, Editor: { LookupId: editor.id, LookupValue: editor.title, Email: editor.email } };
  }

  private _attachmentPath(list: IFakeList, item: IFakeItem, name: string): string {
    return `${list.path}/Attachments/${item.id}/${name}`;
  }

  // Files ------------------------------------------------------------------------------------------------------------

  private _find(path: string): { list: IFakeList; item: IFakeItem } {
    for (const list of this.lists) {
      const item = list.items.find(entry => entry.path?.toLowerCase() === path.toLowerCase());
      if (item) {
        return { list, item };
      }
    }
    throw notFound('File not found.');
  }

  private async _handleFile(path: string, request: IRequest, rest: string): Promise<unknown> {
    const { user, method, raw, query } = request;
    const attachment = /^(.*)\/Attachments\/(\d+)\/(.+)$/.exec(path);
    if (attachment) {
      const list = this.lists.find(entry => entry.path === attachment[1]);
      const item = list?.items.find(entry => entry.id === Number(attachment[2]));
      const file = item?.attachments.find(entry => entry.name === attachment[3]);
      if (!list || !item || !file || !this._can(user, list, PermissionKind.ViewListItems) || !this._canSee(user, list, item)) {
        throw notFound('File not found.');
      }
      return file.content;
    }
    const { list, item } = this._find(path);
    if (!this._can(user, list, PermissionKind.ViewListItems) || !this._canSee(user, list, item)) {
      throw notFound('File not found.');
    }
    const view = this._view(user, list, item);
    const newest = view.versions[view.versions.length - 1];
    if (method === 'GET') {
      if (rest === '/$value') {
        return view.content ?? '';
      }
      if (/^\/listitemallfields$/i.test(rest)) {
        return this._toJson(list, view, query);
      }
      if (rest === '/versions') {
        return {
          value: view.versions.slice(0, -1).map(version => ({
            ID: version.major * 512 + version.minor, VersionLabel: `${version.major}.${version.minor}`, Created: version.at, CheckInComment: version.comment,
            CreatedBy: { Id: version.editor, Title: this._user(version.editor).title, Email: this._user(version.editor).email }
          }))
        };
      }
      const old = /^\/versions\((\d+)\)\/\$value$/.exec(rest);
      if (old) {
        const version = view.versions.find(entry => entry.major * 512 + entry.minor === Number(old[1]));
        if (!version) {
          throw notFound('Version not found.');
        }
        return version.content ?? '';
      }
      if (rest === '') {
        return {
          'odata.id': `${SITE}/_api/Web/GetFileById('${item.guid}')`, ServerRelativeUrl: item.path, Name: item.path?.split('/').pop(), MajorVersion: newest.major,
          // The person who has checked the file out works on the next minor version already.
          MinorVersion: newest.minor + (item.checkedOutBy === user.id ? 1 : 0), CheckInComment: newest.comment, UniqueId: item.guid
        };
      }
      throw new Error('Unknown file request.');
    }
    if (item.checkedOutBy && item.checkedOutBy !== user.id) {
      throw new Failure(423, '-2147018894', 'The file is checked out by somebody else.');
    }
    const action = /^\/([$a-z]+)/i.exec(rest)?.[1].toLowerCase();
    if (action === 'recycle') {
      this._demand(user, list, PermissionKind.DeleteListItems);
      list.items.splice(list.items.indexOf(item), 1);
      return {};
    }
    if (action === 'approve') {
      this._demand(user, list, PermissionKind.ApproveItems);
      if (newest.moderation !== 2) {
        throw new Error('Only a pending version can be approved.');
      }
      newest.moderation = 0;
      return {};
    }
    this._demand(user, list, PermissionKind.EditListItems);
    switch (action) {
      case '$value':
        item.content = await fileContent(raw);
        if (!item.checkedOutBy) {
          this._changed(list, item, user);
        }
        return {};
      case 'checkout':
        item.checkedOutBy = user.id;
        return {};
      case 'checkin':
        item.checkedOutBy = undefined;
        this._changed(list, item, user, (query.get('@a2') ?? "''").slice(1, -1));
        return {};
      case 'undocheckout':
        item.checkedOutBy = undefined;
        item.values = { ...newest.values };
        item.content = newest.content;
        return {};
      case 'publish':
        if (newest.minor === 0) {
          throw new Error('Nothing to publish.');
        }
        Object.assign(newest, { major: newest.major + 1, minor: 0, moderation: list.settings.EnableModeration ? 2 : 0 });
        return {};
      case 'versions': {
        const label = /restorebylabel\((?:versionlabel=)?'([^']+)'\)/i.exec(rest)?.[1];
        const version = item.versions.find(entry => `${entry.major}.${entry.minor}` === label);
        if (!version) {
          throw notFound('Version not found.');
        }
        item.values = { ...version.values };
        item.content = version.content;
        this._changed(list, item, user);
        return {};
      }
      default: throw new Error('Unknown file request.');
    }
  }

  private async _handleFolder(path: string, request: IRequest, rest: string): Promise<unknown> {
    const { user, method, raw, query } = request;
    const root = this.lists.find(list => list.path.toLowerCase() === path.toLowerCase());
    const found = root ? undefined : this._find(path);
    const list = root ?? (found as { list: IFakeList }).list;
    this._demand(user, list, PermissionKind.ViewListItems);
    if (method === 'GET') {
      if (rest === '') {
        return { Name: path.split('/').pop(), ServerRelativeUrl: path };
      }
      if (/^\/files$/i.test(rest)) {
        return {
          value: list.items
            .filter(item => !item.isFolder && item.path?.slice(0, item.path.lastIndexOf('/')) === path && this._canSee(user, list, item))
            .map(item => ({ Name: item.path?.split('/').pop(), ServerRelativeUrl: item.path }))
        };
      }
      if (/^\/listitemallfields$/i.test(rest) && found) {
        return this._toJson(list, found.item, query);
      }
    }
    const upload = /^\/files\/addusingpath\(decodedurl='((?:[^']|'')*)'(,overwrite=true)?\)$/i.exec(rest);
    if (upload) {
      const name = upload[1].replace(/''/g, "'");
      return this._addFile(list, `${path}/${name}`, await fileContent(raw), user, !!upload[2]);
    }
    if (/^\/recycle$/i.test(rest)) {
      this._demand(user, list, PermissionKind.DeleteListItems);
      list.items = list.items.filter(item => item.path !== path && item.path?.indexOf(`${path}/`) !== 0);
      return {};
    }
    throw new Error('Unknown folder request.');
  }

  private _addFolder(path: string, user: IFakeUser): unknown {
    const list = this.lists.find(entry => path.indexOf(`${entry.path}/`) === 0);
    if (!list) {
      throw notFound('Folder not found.');
    }
    this._demand(user, list, PermissionKind.AddListItems);
    const at = this._now();
    const item: IFakeItem = {
      id: list.nextId++, guid: this._newGuid(), values: {}, author: user.id, editor: user.id, created: at, modified: at, attachments: [], versions: [], path, isFolder: true
    };
    this._remember(item, user, 1, 0, list.settings.EnableModeration ? 2 : 0);
    list.items.push(item);
    return { ServerRelativeUrl: path };
  }

  private _addFile(list: IFakeList, path: string, content: string | Blob, user: IFakeUser, overwrite: boolean): unknown {
    const existing = list.items.find(item => item.path?.toLowerCase() === path.toLowerCase());
    if (existing) {
      if (!overwrite) {
        throw new Failure(400, '-2130575257', 'A file with the name already exists.');
      }
      this._demand(user, list, PermissionKind.EditListItems);
      existing.content = content;
      this._changed(list, existing, user);
      return { ServerRelativeUrl: path, Name: path.split('/').pop() };
    }
    this._demand(user, list, PermissionKind.AddListItems);
    const at = this._now();
    const item: IFakeItem = {
      id: list.nextId++, guid: this._newGuid(), values: this._defaults(list), author: user.id, editor: user.id, created: at, modified: at, attachments: [], versions: [],
      path, content
    };
    list.items.push(item);
    this._changed(list, item, user);
    return { ServerRelativeUrl: path, Name: path.split('/').pop() };
  }

  private _move({ user, body }: IRequest): unknown {
    const pathOf = (value: unknown): string => decodeURIComponent(new URL((value as { DecodedUrl: string }).DecodedUrl).pathname);
    const { list, item } = this._find(pathOf(body.srcPath));
    const target = pathOf(body.destPath);
    const destination = this.lists.find(entry => target.indexOf(`${entry.path}/`) === 0);
    if (!destination) {
      throw notFound('Destination not found.');
    }
    this._demand(user, list, PermissionKind.DeleteListItems);
    this._demand(user, destination, PermissionKind.AddListItems);
    list.items.splice(list.items.indexOf(item), 1);
    // The version history travels with the file, and the item gets a new number.
    destination.items.push({ ...item, id: destination.nextId++, path: target });
    return {};
  }

  private _search(): unknown {
    const rows = [
      ...this.searchHits.map(id => ({ Cells: [{ Key: 'ListItemID', Value: String(id) }, { Key: 'Path', Value: '' }] })),
      ...this.searchFiles.map(file => ({ Cells: Object.entries(file).map(([Key, Value]) => ({ Key, Value })) }))
    ];
    return { PrimaryQueryResult: { RelevantResults: { RowCount: rows.length, Table: { Rows: rows } } } };
  }

  // People, groups, levels -------------------------------------------------------------------------------------------

  private _user(id: number): IFakeUser {
    const user = this.users.find(item => item.id === id);
    if (!user) {
      throw notFound('User cannot be found.');
    }
    return user;
  }

  /** Security groups of the organisation. */
  public readonly directoryGroups: { name: string; login: string }[] = [];

  private _pick(text: string, withGroups: boolean = false): { Key: string; DisplayText: string; EntityType?: string; EntityData: { Email: string } }[] {
    const all = [...this.users.filter(user => user.type === 1).map(user => ({ name: user.title, email: user.email })), ...this.directory];
    return all
      .filter(entry => `${entry.name} ${entry.email}`.toLowerCase().indexOf(text.toLowerCase()) >= 0)
      .map((entry): ReturnType<FakeSharePoint['_pick']>[0] => ({ Key: `i:0#.f|membership|${entry.email}`, DisplayText: entry.name, EntityData: { Email: entry.email } }))
      .concat(!withGroups ? [] : this.directoryGroups.filter(({ name }) => name.toLowerCase().indexOf(text.toLowerCase()) >= 0)
        .map(({ name, login }) => ({ Key: login, DisplayText: name, EntityType: 'SecGroup', EntityData: { Email: '' } })));
  }

  private _ensureUser(login: string): unknown {
    const known = this.users.find(user => user.login === login);
    if (known) {
      return userJson(known);
    }
    if (/spo-grid-all-users/.test(login)) {
      const everyone: IFakeUser = { id: ++this._principal, title: 'Everyone except external users', email: '', login, type: 4 };
      this.users.push(everyone);
      return userJson(everyone);
    }
    const securityGroup = this.directoryGroups.find(item => item.login === login);
    if (securityGroup) {
      const added: IFakeUser = { id: ++this._principal, title: securityGroup.name, email: '', login, type: 4 };
      this.users.push(added);
      return userJson(added);
    }
    const entry = this.directory.find(item => login === `i:0#.f|membership|${item.email}`);
    if (!entry) {
      throw notFound('The specified user could not be found.');
    }
    return userJson(this.addUser(entry.name, entry.email));
  }

  private _handleGroups({ method, user, body }: IRequest, rest: string): unknown {
    if (rest === '') {
      if (method === 'GET') {
        return { value: this.groups.map(group => ({ Id: group.id, Title: group.title })) };
      }
      this._demandOwner(user);
      return { Id: this.addGroup(String(body.Title)).id };
    }
    const match = /^(?:\/getbyname\('([^']+)'\)|\((\d+)\))(\/users)?(?:\/removebyid\((\d+)\))?$/i.exec(rest);
    const group = match && this.groups.find(item => (match[1] ? item.title === match[1] : item.id === Number(match[2])));
    if (!match || !group) {
      throw notFound('Group cannot be found.');
    }
    if (!match[3]) {
      return { Id: group.id, Title: group.title };
    }
    if (method === 'GET') {
      return { value: group.members.map(id => userJson(this._user(id))) };
    }
    this._demandOwner(user);
    if (match[4]) {
      group.members = group.members.filter(id => id !== Number(match[4]));
      return {};
    }
    const member = this.users.find(item => item.login === body.LoginName);
    if (!member) {
      throw notFound('The user does not exist on the site.');
    }
    if (group.members.indexOf(member.id) < 0) {
      group.members.push(member.id);
    }
    return userJson(member);
  }

  private _handleLevels({ method, user, body }: IRequest, rest: string): unknown {
    if (method === 'GET') {
      return { value: this.levels.map(level => ({ Id: level.id, Name: level.name, RoleTypeKind: level.kind, BasePermissions: toRights(level) })) };
    }
    this._demandOwner(user);
    const rights = body.BasePermissions as { Low: string; High: string };
    const id = /getbyid\((\d+)\)/i.exec(rest)?.[1];
    if (id) {
      const level = this.levels.find(item => item.id === Number(id)) as ILevel;
      Object.assign(level, { low: Number(rights.Low), high: Number(rights.High) });
      return {};
    }
    const level: ILevel = { id: 1100 + this.levels.length, name: String(body.Name), kind: 0, low: Number(rights.Low), high: Number(rights.High) };
    this.levels.push(level);
    return { Id: level.id };
  }

  private _handleAssignments(assignments: { principal: number; level: number }[], { method }: IRequest, rest: string): unknown {
    if (method === 'GET') {
      const principals = assignments.map(item => item.principal).filter((id, index, all) => all.indexOf(id) === index);
      return {
        value: principals.map(id => ({
          PrincipalId: id,
          Member: { LoginName: this.users.find(user => user.id === id)?.login ?? this.groups.find(group => group.id === id)?.title, Title: '' },
          RoleDefinitionBindings: assignments.filter(item => item.principal === id).map(item => ({ Id: item.level, RoleTypeKind: this.levels.find(level => level.id === item.level)?.kind }))
        }))
      };
    }
    const match = /^\/(add|remove)roleassignment\(principalid=(\d+), roledefid=(\d+)\)$/i.exec(rest);
    if (!match) {
      throw new Error('Unknown permission request.');
    }
    const [principal, level] = [Number(match[2]), Number(match[3])];
    const index = assignments.findIndex(item => item.principal === principal && item.level === level);
    if (match[1].toLowerCase() === 'remove') {
      if (index < 0) {
        throw notFound('Assignment not found.');
      }
      assignments.splice(index, 1);
    } else if (index < 0) {
      assignments.push({ principal, level });
    }
    return {};
  }

  private _cached(list: IFakeList, isFresh: boolean): boolean {
    if (isFresh || this._browserCache[list.id] === undefined) {
      this._browserCache[list.id] = list.hasOwnPermissions;
    }
    return this._browserCache[list.id];
  }

  private _now(): string {
    return new Date(this.time).toISOString().replace(/\.\d+Z$/, 'Z');
  }

  private _newGuid(): string {
    this._guid++;
    return `00000000-0000-4000-9000-${String(this._guid).padStart(12, '0')}`;
  }
}

function approvedVersion(item: IFakeItem): IVersion | undefined {
  return [...item.versions].reverse().find(version => version.minor === 0 && version.moderation === 0);
}

function userJson(user: IFakeUser): Record<string, unknown> {
  return { Id: user.id, Title: user.title, Email: user.email, LoginName: user.login, IsSiteAdmin: !!user.isSiteAdmin, PrincipalType: user.type, UserPrincipalName: user.email };
}

function toRights({ low, high }: { low: number; high: number }): { High: string; Low: string } {
  return { High: String(high), Low: String(low) };
}

function pick(all: Record<string, unknown>, select: string | null): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  (select ?? Object.keys(all).join(',')).split(',').forEach(name => {
    if (!(name in all)) {
      throw new Error(`Unknown property ${name}`);
    }
    result[name] = all[name];
  });
  return result;
}

function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : value === null || value === undefined ? [] : [value];
}

/** jsdom has no `Blob.arrayBuffer`, so tests keep text; a real browser keeps the bytes of a Word file. */
function fileContent(raw: unknown): Promise<string | Blob> {
  return raw instanceof Blob && typeof raw.arrayBuffer === 'function' ? Promise.resolve(raw) : textOf(raw);
}

function textOf(content: unknown): Promise<string> {
  if (typeof content === 'string' || content === undefined || content === null) {
    return Promise.resolve(String(content ?? ''));
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsText(content as Blob);
  });
}

/** Just enough of a fetch response for PnPjs. */
function respond(status: number, content: unknown, headers: Record<string, string> = {}): unknown {
  const text = (): Promise<string> => (content instanceof Blob ? textOf(content) : Promise.resolve(typeof content === 'string' ? content : JSON.stringify(content)));
  const all: Record<string, string> = { ...headers };
  const response = {
    ok: status < 400, status, statusText: String(status),
    headers: {
      get: (name: string) => all[Object.keys(all).find(key => key.toLowerCase() === name.toLowerCase()) ?? ''] ?? null,
      has: (name: string) => Object.keys(all).some(key => key.toLowerCase() === name.toLowerCase())
    },
    text,
    json: async () => JSON.parse(await text()),
    blob: async () => (content instanceof Blob ? content : new Blob([await text()])),
    arrayBuffer: async () => (content instanceof Blob && typeof content.arrayBuffer === 'function') ? content.arrayBuffer() : new TextEncoder().encode(await text()).buffer,
    clone: () => response
  };
  return response;
}
