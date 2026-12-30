import { AGENT, OWNER, SUPERVISOR, World } from '../data/sharepoint/testing/world';
import type { IMemberCandidate } from './contracts';

const RITA: IMemberCandidate = { login: 'i:0#.f|membership|rita.requester@example.com', name: 'Rita Requester', email: 'rita.requester@example.com', kind: 'person' };

describe('members of the groups on a simulated SharePoint', () => {
  const start = async (): Promise<World> => {
    const world = new World();
    world.server.directoryGroups.push({ name: 'IT Department', login: 'c:0t.c|tenant|11111111-1111-4111-8111-111111111111' });
    await world.setUp({ requesters: 'named' });
    // SharePoint puts the person who created the site into its owners group.
    world.server.groups.find(group => group.title === 'Helpdesk Owners')!.members.push(world.server.users.find(user => user.email === OWNER)!.id);
    return world;
  };

  it('lists the owners and the three groups, and finds people and security groups', async () => {
    const world = await start();
    const { members } = world.as(OWNER).provisioner;
    const list = await members.list();
    expect(list.admin.map(({ email }) => email)).toEqual([OWNER]);
    expect(list.agent.map(({ email }) => email)).toContain(AGENT);
    expect(list.supervisor.map(({ email }) => email)).toContain(SUPERVISOR);
    expect(await members.search('rit')).toEqual([RITA]);
    expect(await members.search('IT Dep')).toEqual([expect.objectContaining({ name: 'IT Department', kind: 'group' })]);
    expect(await members.search('r')).toEqual([]);
  });

  it('adds a person as agent, also to the list of agents, and takes both back', async () => {
    const world = await start();
    const { provisioner, data } = world.as(OWNER);
    await provisioner.members.add('agent', RITA);
    const added = (await provisioner.members.list()).agent.find(({ email }) => email === RITA.email)!;
    expect(added.kind).toBe('person');
    expect((await data.reference.listAgents()).find(agent => agent.person.email === RITA.email)?.isActive).toBe(true);
    expect((await world.as(RITA.email).data.identity.getCurrentUser()).roles).toContain('agent');
    await provisioner.members.remove('agent', added);
    expect((await provisioner.members.list()).agent.map(({ email }) => email)).not.toContain(RITA.email);
    expect((await data.reference.listAgents()).find(agent => agent.person.email === RITA.email)?.isActive).toBe(false);
  });

  it('keeps the last supervisor, and lets only a site owner change the groups', async () => {
    const world = await start();
    const { members } = world.as(OWNER).provisioner;
    const supervisors = (await members.list()).supervisor;
    for (const member of supervisors.slice(1)) {
      await members.remove('supervisor', member);
    }
    await expect(members.remove('supervisor', supervisors[0])).rejects.toMatchObject({ rule: 'lastSupervisor' });
    await expect(world.as(SUPERVISOR).provisioner.members.add('agent', RITA)).rejects.toMatchObject({ code: 'access_denied' });
  });
});
