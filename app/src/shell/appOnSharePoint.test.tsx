import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import * as React from 'react';
import { AGENT, OWNER, REQUESTER, SUPERVISOR, World } from '../data/sharepoint/testing/world';
import type { Role } from '../domain';
import { HelpdeskRequests } from '../libraries/helpdeskModule/HelpdeskRequests';
import { chooseOption } from '../testing/chooseOption';
import { fakeHost } from '../testing/harness';
import type { IAppParts } from './context';
import { createAppParts } from './createAppParts';
import { HelpdeskApp } from './HelpdeskApp';
import { allRoutes } from './routes';

/** The parts of the product put together as the web part does it, with every screen, on a simulated SharePoint. */
const NOW = Date.parse('2026-12-23T09:00:00Z');

function partsOf(world: World, email: string): IAppParts {
  const { data, provisioner } = world.as(email);
  return createAppParts({ host: fakeHost(), data, provisioner, now: () => new Date(world.server.time) });
}

const open = (world: World, email: string, hash: string): ReturnType<typeof render> => {
  cleanup();
  window.location.hash = hash;
  return render(<HelpdeskApp parts={partsOf(world, email)} />);
};

async function fillSite(world: World): Promise<number> {
  await world.setUp();
  const sam = partsOf(world, SUPERVISOR).services;
  sam.users.setActiveRole('supervisor');
  const [category] = await sam.configuration.listCategories();
  const agents = await sam.configuration.listAgents();
  await sam.configuration.saveCategory({ ...category, agents: agents.map((agent, index) => ({ rowId: 0, agent: agent.person, stage: index + 1, subCategoryIds: [] })) });
  const { ticket } = await partsOf(world, REQUESTER).services.tickets.create({
    title: 'No network in room 12', descriptionHtml: '<p>Since this morning.</p>', priority: 'High', type: 'Incident', channel: 'Portal', categoryId: category.id
  });
  // Only a site owner may change knowledge.
  const olga = partsOf(world, OWNER).services;
  olga.users.setActiveRole('supervisor');
  const article = await olga.knowledge.createDraft({ title: 'Reset the network', summary: 'Short', categoryId: category.id, tags: [], html: '<p>Pull the plug.</p>' });
  await olga.knowledge.publish(article.id);
  return ticket.id;
}

describe('the whole app on a simulated SharePoint', () => {
  beforeEach(() => {
    sessionStorage.clear();
    expect(NOW).toBe(new World().server.time);
  });

  it('starts with setup and then opens the supervisor area for the person who ran it', async () => {
    const world = new World();
    open(world, REQUESTER, '');
    expect(await screen.findByText('Setup required')).toBeInTheDocument();
    open(world, OWNER, '');
    await userEvent.click(await screen.findByRole('button', { name: 'Start setup' }));
    await userEvent.click(await screen.findByRole('combobox', { name: /^Employees/ }));
    await chooseOption('All users in the organization');
    await userEvent.click(screen.getByRole('button', { name: 'Set up application' }));
    await screen.findByText(/Setup completed/, undefined, { timeout: 40000 });
    await userEvent.click(screen.getByRole('button', { name: 'Open helpdesk' }));
    // The start page of supervisors, whose menu has the configuration. The person also gets the tab for admins.
    expect((await screen.findByRole('link', { name: 'Configuration' })).getAttribute('href')).toBe('#/supervisor/configuration');
    await userEvent.click(within(screen.getByRole('group', { name: 'Role' })).getByRole('button', { name: 'Admin' }));
    expect((await screen.findByRole('link', { name: 'AI assistant' })).getAttribute('href')).toBe('#/supervisor/ai');
  }, 90000);

  it('lets a requester create a ticket on screen, staff answer it, and the chatbot library see the same', async () => {
    const world = new World();
    await fillSite(world);
    open(world, REQUESTER, '#/requester/tickets/new');
    await userEvent.type(await screen.findByRole('textbox', { name: /Subject/ }), 'Screen is black');
    await userEvent.click(within(screen.getByRole('radiogroup', { name: /^Category/ })).getAllByRole('radio')[0]);
    const editor = screen.getByRole('textbox', { name: /Description/ });
    act(() => {
      editor.innerHTML = '<p>Since lunch</p>';
      editor.dispatchEvent(new Event('input', { bubbles: true }));
    });
    const subCategory = screen.queryByRole('radiogroup', { name: /^Sub-category/ });
    if (subCategory) {
      await userEvent.click(within(subCategory).getAllByRole('radio')[0]);
    }
    await userEvent.click(screen.getByRole('button', { name: 'Submit ticket' }));
    await waitFor(() => expect(window.location.hash).toMatch(/#\/requester\/tickets\/\d+/), { timeout: 10000 });
    const id = Number(/(\d+)/.exec(window.location.hash)?.[1]);
    const alex = partsOf(world, AGENT).services;
    alex.users.setActiveRole('agent');
    await alex.tickets.reply(id, { html: '<p>Is the cable in?</p>' });
    open(world, REQUESTER, `#/requester/tickets/${id}`);
    expect(await screen.findByText('Is the cable in?')).toBeInTheDocument();
    const module = new HelpdeskRequests(partsOf(world, REQUESTER));
    expect(await module.getRequestDetail(`HD-${id}`)).toMatchObject({ title: 'Screen is black', comments: [{ text: 'Is the cable in?' }] });
    expect((await module.getMyRequests()).items).toHaveLength(2);
    expect(await new HelpdeskRequests(partsOf(world, SUPERVISOR)).ownsReference(`HD-${id}`)).toBe(false);
  }, 60000);

  const people: Record<Role, string> = { requester: REQUESTER, agent: AGENT, supervisor: SUPERVISOR };
  const extra: Partial<Record<Role, string[]>> = {
    agent: ['/tickets?queue=others', '/tickets?queue=unassigned', '/tickets?queue=waiting', '/tickets?queue=resolved'],
    supervisor: [
      ...['assigned', 'open', 'breached', 'unassigned', 'resolved', 'linked', 'spam', 'waiting'].map(queue => `/tickets?queue=${queue}`),
      ...['agents', 'assignment', 'time', 'notifications', 'merge', 'branding'].map(tab => `/configuration?tab=${tab}`), '/due-dates?tab=waiting'
    ]
  };

  it.each(Object.keys(people) as Role[])('shows every %s screen without an error', async role => {
    const world = new World();
    const ticketId = await fillSite(world);
    const paths = allRoutes.filter(route => route.roles.indexOf(role) >= 0 && ['/ai', '/setup'].indexOf(route.path) < 0)
      .map(route => route.path.replace('/tickets/:id', `/tickets/${ticketId}`).replace('/:id', '/1'));
    for (const path of [...paths, ...(extra[role] ?? [])]) {
      open(world, people[role], `#/${role}${path}`);
      expect(await screen.findByRole('heading', { level: 1 }, { timeout: 10000 })).toBeInTheDocument();
      await waitFor(() => expect(screen.queryAllByText('Loading')).toHaveLength(0), { timeout: 10000 });
      const problems = ['An error occurred', 'This section could not be displayed', 'This item does not exist', 'The action could not be completed'];
      problems.forEach(problem => {
        const found = screen.queryAllByText(new RegExp(problem)).map(element => element.textContent);
        expect({ path, found }).toEqual({ path, found: [] });
      });
    }
  }, 120000);

  it('would notice a screen that fails', async () => {
    const world = new World();
    await fillSite(world);
    const { id } = world.server.list('HD_AuditLog');
    world.server.intercept = (_method, path) => (path.indexOf(id) >= 0 ? { status: 400 } : undefined);
    open(world, SUPERVISOR, '#/supervisor/audit');
    expect(await screen.findByText(/Something went wrong|could not be completed/, undefined, { timeout: 10000 })).toBeInTheDocument();
  }, 60000);

  it('shows the site owner the health of the site and the page for AI and Azure', async () => {
    const world = new World();
    await fillSite(world);
    open(world, OWNER, '#/supervisor/setup');
    expect(await screen.findByRole('heading', { level: 1 }, { timeout: 10000 })).toBeInTheDocument();
    open(world, OWNER, '#/supervisor/ai');
    expect(await screen.findByRole('heading', { level: 1, name: 'AI assistant' }, { timeout: 10000 })).toBeInTheDocument();
  }, 60000);
});
