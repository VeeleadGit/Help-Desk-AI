import { inDays } from '../rules/testData';
import { PermissionKind } from '@pnp/sp/security';
import { LIST } from '../data/sharepoint/listNames';
import { AGENT, OWNER, REQUESTER, STRANGER, SUPERVISOR, World } from '../data/sharepoint/testing/world';
import { SITE } from '../data/sharepoint/testing/FakeSharePoint';
import { columnLabels } from '../loc/columns';
import { ACCESS, LEVELS, toMask } from './permissions';
import { SCHEMA, SCHEMA_VERSION } from './schema';

const can = (world: World, email: string, list: string, kind: PermissionKind): boolean =>
   
  (world.server.rightsOn(email, list).low & (1 << (kind - 1))) !== 0;

describe('Schema', () => {
  it('has a label for every column and stays inside the limits of SharePoint', () => {
    SCHEMA.forEach(list => {
      const names = list.columns.map(column => column.name);
      expect(names.filter(name => !(name in columnLabels))).toEqual([]);
      expect(new Set(names).size).toBe(names.length);
      // 20 indexes and 12 lookups per list; person columns count as lookups, "Created By" and "Modified By" too.
      expect(list.columns.filter(column => column.isIndexed).length + list.systemIndexes.length).toBeLessThanOrEqual(20);
      expect(list.columns.filter(column => /person|lookup/.test(column.type)).length + 2).toBeLessThanOrEqual(12);
      expect(list.columns.filter(column => column.type === 'note' || column.type === 'richNote' ? column.isIndexed : false)).toEqual([]);
    });
    expect(SCHEMA.map(list => list.name).sort()).toEqual(Object.values(LIST).sort());
  });

  it('gives nobody the right to change lists, and requesters no right to delete', () => {
    Object.values(LEVELS).forEach(kinds => {
      expect(kinds).not.toContain(PermissionKind.ManageLists);
      expect(kinds).not.toContain(PermissionKind.ManagePermissions);
      expect(kinds).not.toContain(PermissionKind.DeleteVersions);
    });
    ['Helpdesk Requester', 'Helpdesk Add Only'].forEach(name => {
      expect(LEVELS[name as keyof typeof LEVELS]).not.toContain(PermissionKind.DeleteListItems);
      expect(LEVELS[name as keyof typeof LEVELS]).not.toContain(PermissionKind.CancelCheckout);
    });
  });

  it('converts permissions to the two numbers of SharePoint', () => {
    expect(toMask([PermissionKind.ViewListItems, PermissionKind.EditListItems, PermissionKind.UseRemoteAPIs])).toEqual({ Low: 5, High: 32 });
    expect(toMask([32 as PermissionKind])).toEqual({ Low: 0x80000000, High: 0 });
  });
});

describe('Setup', () => {
  it('leaves no direct access for the person who runs it, although a browser remembers the state before', async () => {
    const world = new World();
    expect((await world.setUp()).failed).toEqual([]);
    expect(await world.as(OWNER).provisioner.check()).toEqual([]);
  }, 90000);

  it('creates everything on an empty site and leaves nothing to repair', async () => {
    const world = new World();
    const owner = world.as(OWNER);
    expect(await owner.provisioner.getState()).toBe('missing');
    const percents: number[] = [];
    const result = await world.setUp({}, percent => percents.push(percent));
    expect(result.failed).toEqual([]);
    expect(result.created).toEqual(expect.arrayContaining(['HD_Tickets', 'HD_Tickets.Status', 'HD-Agents', 'Helpdesk Staff']));
    expect(percents[percents.length - 1]).toBe(100);
    expect([...percents].sort((a, b) => a - b)).toEqual(percents);
    expect(await owner.provisioner.check()).toEqual([]);
    expect(await owner.provisioner.getState()).toBe('ready');
    expect(await world.as(REQUESTER).provisioner.getState()).toBe('ready');
    expect(await world.as(AGENT).provisioner.getState()).toBe('ready');
  });

  it('gives each role exactly the access of the design', async () => {
    const world = new World();
    await world.setUp();
    [REQUESTER, AGENT, SUPERVISOR].forEach(email => world.as(email));
    [LIST.notes, LIST.links, LIST.archive].forEach(name => {
      expect(can(world, REQUESTER, name, PermissionKind.ViewListItems)).toBe(false);
      expect(can(world, AGENT, name, PermissionKind.ViewListItems)).toBe(true);
    });
    expect(can(world, REQUESTER, LIST.tickets, PermissionKind.EditListItems)).toBe(true);
    expect(can(world, REQUESTER, LIST.tickets, PermissionKind.CancelCheckout)).toBe(false);
    expect(can(world, REQUESTER, LIST.comments, PermissionKind.EditListItems)).toBe(false);
    expect(can(world, REQUESTER, LIST.config, PermissionKind.EditListItems)).toBe(false);
    expect(can(world, AGENT, LIST.config, PermissionKind.EditListItems)).toBe(false);
    expect(can(world, SUPERVISOR, LIST.config, PermissionKind.EditListItems)).toBe(true);
    expect(can(world, AGENT, LIST.audit, PermissionKind.EditListItems)).toBe(false);
    expect(can(world, SUPERVISOR, LIST.audit, PermissionKind.EditListItems)).toBe(false);
    expect(can(world, AGENT, LIST.knowledge, PermissionKind.ApproveItems)).toBe(false);
    // Knowledge belongs to the admins: the assistant answers from it.
    [AGENT, SUPERVISOR].forEach(email => [LIST.knowledge, LIST.archive].forEach(name => {
      [PermissionKind.AddListItems, PermissionKind.EditListItems, PermissionKind.DeleteListItems, PermissionKind.ApproveItems]
        .forEach(kind => expect(can(world, email, name, kind)).toBe(false));
    }));
    // Tickets and what was written on them cannot be removed by anybody but an admin.
    [REQUESTER, AGENT, SUPERVISOR].forEach(email => [LIST.tickets, LIST.comments, LIST.notes, LIST.links, LIST.notifications, LIST.audit]
      .forEach(name => expect(can(world, email, name, PermissionKind.DeleteListItems)).toBe(false)));
    expect(can(world, SUPERVISOR, LIST.categories, PermissionKind.DeleteListItems)).toBe(true);
    expect(can(world, SUPERVISOR, LIST.aiConnection, PermissionKind.EditListItems)).toBe(false);
    [AGENT, SUPERVISOR].forEach(email => Object.values(LIST).forEach(name => expect(can(world, email, name, PermissionKind.ManageLists)).toBe(false)));
    Object.values(LIST).filter(name => ACCESS[name].requester && name !== LIST.knowledge && /Requester|Add Only/.test(ACCESS[name].requester ?? ''))
      .forEach(name => expect(world.server.list(name).settings).toMatchObject({ ReadSecurity: 2, WriteSecurity: 2 }));
  });

  it('shows the list of app settings to site owners only, filled with every name', async () => {
    const world = new World();
    await world.setUp();
    [REQUESTER, AGENT, SUPERVISOR].forEach(email => {
      world.as(email);
      expect(can(world, email, LIST.appSettings, PermissionKind.ViewListItems)).toBe(false);
    });
    expect(can(world, OWNER, LIST.appSettings, PermissionKind.EditListItems)).toBe(true);
    const { data } = world.as(OWNER);
    await data.appSettings.write({ FunctionAppUrl: 'https://one.azurewebsites.net' });
    expect(await data.appSettings.read()).toMatchObject({ FunctionAppUrl: 'https://one.azurewebsites.net', AskEndpoint: '' });
    // A second setup keeps what is there.
    await world.setUp();
    expect((await world.as(OWNER).data.appSettings.read()).FunctionAppUrl).toBe('https://one.azurewebsites.net');
  });

  it('shows the columns of the lists that administrators open in SharePoint', async () => {
    const world = new World();
    await world.setUp();
    const shown = (name: string): string[] => world.server.list(name).viewFields;
    expect(shown(LIST.appSettings)).toEqual(['SettingValue', 'SettingDescription']);
    expect(shown(LIST.emailLog)).toEqual(expect.arrayContaining(['RecipientEmail', 'EmailSent', 'EmailError']));
    expect(shown(LIST.errorLog)).toContain('ErrorMessage');
    expect(shown(LIST.tickets)).toEqual([]);
  });

  it('keeps everything except knowledge out of search and turns approval on for knowledge', async () => {
    const world = new World();
    await world.setUp();
    Object.values(LIST).forEach(name => expect(world.server.list(name).settings.NoCrawl).toBe(name !== LIST.knowledge));
    expect(world.server.list(LIST.knowledge).settings).toMatchObject({ EnableModeration: true, EnableMinorVersions: true, DraftVersionVisibility: 2 });
    expect(world.server.list(LIST.aiLog).settings.EnableVersioning).toBe(false);
  });

  it('admits only named people when "everyone" is not chosen', async () => {
    const world = new World();
    await world.setUp({ requesters: 'named' });
    world.as(REQUESTER);
    expect(can(world, REQUESTER, LIST.tickets, PermissionKind.ViewListItems)).toBe(false);
    expect((await world.as(REQUESTER).data.identity.getCurrentUser()).roles).toEqual([]);
  });

  it('changes nothing when it runs again', async () => {
    const world = new World();
    await world.setUp();
    const { data } = world.as(OWNER);
    await data.settings.write('sla_targets', inDays({ Critical: 9, High: 9, Medium: 9, Low: 9 }));
    const categories = (await data.reference.listCategories()).length;
    const position = world.server.requests.length;
    const result = await world.setUp();
    expect(result).toEqual({ created: [], failed: [] });
    const writes = world.server.requests.slice(position).filter(request => request.method !== 'GET' && !/peoplepicker|users$|ensureuser/i.test(request.path));
    expect(writes.map(request => request.path)).toEqual([expect.stringMatching(/items\(\d+\)$/)]);
    expect(await data.settings.read('sla_targets')).toMatchObject({ Low: { solve: { value: 9 } } });
    expect((await data.reference.listCategories()).length).toBe(categories);
    expect((await data.reference.listAgents()).map(agent => agent.person.email).sort()).toEqual([AGENT, 'bea.agent@example.com']);
  });

  it('stays closed after an interruption and finishes on the next run', async () => {
    const world = new World();
    world.server.intercept = (method, path) => (method === 'POST' && /createfieldasxml/i.test(path) && world.server.lists.length === SCHEMA.length
      && world.server.requests.filter(request => /createfieldasxml/i.test(request.path)).length > 60 ? { status: 503 } : undefined);
    const first = await world.setUp();
    expect(first.failed.length).toBeGreaterThan(0);
    expect(await world.as(OWNER).provisioner.getState()).toBe('incomplete');
    world.server.intercept = undefined;
    const second = await world.setUp();
    expect(second.failed).toEqual([]);
    expect(await world.as(OWNER).provisioner.check()).toEqual([]);
  });

  it('refuses lists of another helpdesk and does not touch them', async () => {
    const world = new World();
    await world.as(OWNER).site.web.lists.add('HD_Tickets', 'Tickets', 100);
    expect(await world.as(OWNER).provisioner.check()).toContainEqual({ area: 'list', name: 'HD_Tickets', problem: 'different' });
    const position = world.server.requests.length;
    await expect(world.setUp()).rejects.toMatchObject({ code: 'rule', rule: 'earlierVersion' });
    expect(world.server.requests.slice(position).every(request => request.method === 'GET')).toBe(true);
  });

  it('can only be run by a site owner', async () => {
    const world = new World();
    await world.setUp();
    const { provisioner } = world.as(SUPERVISOR);
    expect(await provisioner.canRun()).toBe(false);
    await expect(provisioner.run({ requesters: 'everyone', supervisors: [], agents: [], addStarterSettings: false }, () => undefined))
      .rejects.toMatchObject({ code: 'access_denied' });
  });

  it('tells a person without a role apart from a missing setup', async () => {
    const world = new World();
    expect(await world.as(STRANGER).provisioner.getState()).toBe('missing');
    await world.setUp({ requesters: 'named' });
    expect(await world.as(STRANGER).provisioner.getState()).toBe('ready');
  });
});

describe('Repair', () => {
  it('removes foreign access, restores list settings and keeps the grant of the AI backend', async () => {
    const world = new World();
    await world.setUp();
    const members = world.server.group('Helpdesk Members');
    const backend = world.server.addUser('AI backend', '');
    backend.login = 'i:0i.t|ms.sp.ext|99999999-0000-4000-8000-000000000000@tenant';
    const tickets = world.server.list(LIST.tickets);
    const knowledge = world.server.list(LIST.knowledge);
    tickets.assignments.push({ principal: members.id, level: 1003 });
    tickets.settings.ReadSecurity = 1;
    knowledge.assignments.push({ principal: backend.id, level: 1002 });
    const owner = world.as(OWNER);
    expect(await owner.provisioner.check()).toEqual(expect.arrayContaining([
      { area: 'permission', name: 'HD_Tickets', problem: 'different' },
      { area: 'settings', name: 'ReadSecurity', problem: 'different', parent: 'HD_Tickets' }
    ]));
    expect((await owner.provisioner.check()).some(finding => finding.name === LIST.knowledge)).toBe(false);
    expect((await world.setUp()).failed).toEqual([]);
    expect(tickets.assignments.some(item => item.principal === members.id)).toBe(false);
    expect(tickets.settings.ReadSecurity).toBe(2);
    expect(knowledge.assignments).toContainEqual({ principal: backend.id, level: 1002 });
  });

  it('D7: reports and removes an application on a list of tickets', async () => {
    const world = new World();
    await world.setUp();
    const app = world.server.addUser('Foreign application', '');
    app.login = 'i:0i.t|ms.sp.ext|99999999-0000-4000-8000-000000000001@tenant';
    [LIST.tickets, LIST.archive].forEach(name => world.server.list(name).assignments.push({ principal: app.id, level: 1001 }));
    expect(await world.as(OWNER).provisioner.check()).toEqual(expect.arrayContaining([
      { area: 'permission', name: LIST.tickets, problem: 'different' }, { area: 'permission', name: LIST.archive, problem: 'different' }
    ]));
    expect((await world.setUp()).failed).toEqual([]);
    [LIST.tickets, LIST.archive].forEach(name => expect(world.server.list(name).assignments.some(item => item.principal === app.id)).toBe(false));
    expect(await world.as(OWNER).provisioner.check()).toEqual([]);
  });

  it('takes the wider rights of version 1.3 away', async () => {
    const world = new World();
    await world.setUp();
    const agents = world.server.group('HD-Agents');
    world.server.levels.push({ ...world.server.levels.find(item => item.name === 'Helpdesk Settings')!, id: 1999, name: 'Helpdesk Knowledge Author' });
    world.server.list(LIST.knowledge).assignments.push({ principal: agents.id, level: 1999 });
    expect(await world.as(OWNER).provisioner.check()).toContainEqual({ area: 'permission', name: LIST.knowledge, problem: 'different' });
    expect((await world.setUp()).failed).toEqual([]);
    expect(world.server.list(LIST.knowledge).assignments.some(item => item.level === 1999)).toBe(false);
  });

  it('restores a level that somebody widened', async () => {
    const world = new World();
    await world.setUp();
    const level = world.server.levels.find(item => item.name === 'Helpdesk Requester');
    level!.low = 0xffffffff;
    expect(await world.as(OWNER).provisioner.check()).toContainEqual({ area: 'permission', name: 'Helpdesk Requester', problem: 'different' });
    await world.setUp();
    expect(level!.low).toBe(toMask(LEVELS['Helpdesk Requester']).Low);
  });

  it('keeps an owner who has no other access, so that nobody is locked out', async () => {
    const world = new World();
    const olga = world.server.users[0];
    olga.isSiteAdmin = false;
    world.server.siteAssignments.push({ principal: olga.id, level: 1001 });
    expect((await world.setUp()).failed).toEqual([]);
    expect(can(world, OWNER, LIST.tickets, PermissionKind.ManageLists)).toBe(true);
    expect(await world.as(OWNER).provisioner.check()).toEqual([]);
  });

  it('adds missing columns, choices and indexes, but never changes the type of a column', async () => {
    const world = new World();
    await world.setUp();
    const tickets = world.server.list(LIST.tickets);
    tickets.fields.splice(tickets.fields.findIndex(field => field.name === 'PublicThread'), 1);
    const status = tickets.fields.find(field => field.name === 'Status');
    status!.xml = status!.xml.replace('<CHOICE>Spam</CHOICE>', '');
    status!.isIndexed = false;
    const findings = await world.as(OWNER).provisioner.check();
    expect(findings).toContainEqual({ area: 'column', name: 'PublicThread', problem: 'missing', parent: 'HD_Tickets' });
    expect(findings).toContainEqual({ area: 'column', name: 'Status', problem: 'different', parent: 'HD_Tickets' });
    expect((await world.setUp()).failed).toEqual([]);
    expect(status!.xml).toContain('<CHOICE>Spam</CHOICE></CHOICES>');
    expect(status!.isIndexed).toBe(true);
    expect(await world.as(OWNER).provisioner.check()).toEqual([]);

    tickets.fields.find(field => field.name === 'ReopenCount')!.type = 'Text';
    const result = await world.setUp();
    expect(result.failed).toEqual([{ name: 'HD_Tickets', code: 'unexpected', message: expect.stringContaining('ReopenCount') }]);
    expect(tickets.fields.find(field => field.name === 'ReopenCount')!.type).toBe('Text');
  });
});

describe('Update of the data structure', () => {
  it('leads a site of an older version through the setup window, which adds only what is missing', async () => {
    const world = new World();
    await world.setUp();
    const { data } = world.as(OWNER);
    await data.settings.write('schemaVersion', { version: 1 });
    const tickets = world.server.list('HD_Tickets');
    tickets.fields.splice(tickets.fields.findIndex(field => field.name === 'FirstReplyDue'), 1);
    const { provisioner } = world.as(OWNER);
    expect(await provisioner.getState()).toBe('incomplete');
    expect(await provisioner.check()).toContainEqual({ area: 'column', name: 'FirstReplyDue', problem: 'missing', parent: 'HD_Tickets' });
    const result = await world.setUp();
    expect(result).toEqual({ created: ['HD_Tickets.FirstReplyDue'], failed: [] });
    expect(await world.as(OWNER).provisioner.getState()).toBe('ready');
  });

  it('runs each upgrade once and in order', async () => {
    const world = new World();
    await world.setUp();
    const steps: number[] = [];
    const next = SCHEMA_VERSION + 1;
    const upgrades = [next + 1, next, next - 1].map(to => ({ to, run: async () => { steps.push(to); } }));
    const { provisioner } = world.as(OWNER, { schemaVersion: next + 1, upgrades });
    expect(await provisioner.getState()).toBe('update_available');
    expect(await provisioner.check()).toEqual([{ area: 'settings', name: 'schemaVersion', problem: 'different' }]);
    const options = { requesters: 'named', supervisors: [], agents: [], addStarterSettings: false } as const;
    expect((await provisioner.run({ ...options, supervisors: [], agents: [] }, () => undefined)).failed).toEqual([]);
    expect(steps).toEqual([next, next + 1]);
    expect(await provisioner.getState()).toBe('ready');
    await provisioner.run({ ...options, supervisors: [], agents: [] }, () => undefined);
    expect(steps).toEqual([next, next + 1]);
  });

  it('does not raise the version when an upgrade fails', async () => {
    const world = new World();
    await world.setUp();
    const next = SCHEMA_VERSION + 1;
    const { provisioner } = world.as(OWNER, { schemaVersion: next, upgrades: [{ to: next, run: () => Promise.reject(new Error('stopped')) }] });
    const result = await provisioner.run({ requesters: 'named', supervisors: [], agents: [], addStarterSettings: false }, () => undefined);
    expect(result.failed).toEqual([{ name: `HD-Upgrade-${next}`, code: 'unexpected', message: 'stopped' }]);
    expect(await provisioner.getState()).toBe('update_available');
  });
});

it('uses the site of the web part only', async () => {
  const world = new World();
  expect(world.as(OWNER).site.url).toBe(SITE);
  expect(() => world.as(OWNER).site.toPath('https://evil.example.com/sites/helpdesk/x.txt')).toThrow('not on this SharePoint');
});
