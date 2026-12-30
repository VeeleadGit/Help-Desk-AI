import { configure, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { axe } from 'jest-axe';
import * as React from 'react';
import { chooseOption } from '../../testing/chooseOption';
import { createWorld, type ITestWorld } from '../../testing/harness';
import { renderScreen } from '../../testing/renderScreen';
import { basicSeed, HARDWARE, NETWORK, people, VPN } from '../../testing/seed';
import { configurationStrings as strings } from '../../loc';
import ConfigurationScreen from './ConfigurationScreen';
import { eventKey, isLogoAddress, moveEntry, OTHER_EVENTS, parseDates, planOrder, TICKET_EVENTS } from './model';
import { AppError, NOTIFICATION_EVENTS } from '../../domain';
import { notificationStrings } from '../../loc';

// Other suites run at the same time; the default of one second is then too short.
configure({ asyncUtilTimeout: 5000 });
jest.setTimeout(30000);

type Open = ReturnType<typeof renderScreen>;
const open = (tab: string, world?: ITestWorld, query: Record<string, string> = {}, confirmLeave?: () => Promise<boolean>): Open =>
  renderScreen(<ConfigurationScreen />, { role: 'supervisor', path: '/configuration', query: { tab, ...query }, world, confirmLeave });
const save = (): Promise<void> => userEvent.click(screen.getByRole('button', { name: 'Save' }));
const button = (name: string | RegExp): HTMLElement => screen.getByRole('button', { name });
/** Entries are cards: the name is the strong text of the card. */
const names = (list: string): (string | null | undefined)[] => within(screen.getByRole('list', { name: list })).getAllByRole('listitem').map(item => item.querySelector('strong')?.textContent);
const cardOf = (name: string): HTMLElement => screen.getAllByText(name, { selector: 'strong' })[0].closest('li') as HTMLElement;
const rowOf = (name: string | RegExp): HTMLElement => screen.getByRole('row', { name });
/** Chooses a command from the menu of a card. */
const act = async (name: string, command: string): Promise<void> => {
  await userEvent.click(await screen.findByRole('button', { name: `Actions for ${name}` }));
  await userEvent.click(await screen.findByRole('menuitem', { name: command }));
};
const type = async (field: HTMLElement, text: string): Promise<void> => {
  await userEvent.clear(field);
  await userEvent.type(field, text);
};
const audit = (world: ITestWorld): { action: string; title: string; newValue?: string }[] => world.db.tables.audit;

describe('categories', () => {
  it('adds, changes, orders and refuses to delete what is in use', async () => {
    const { world, container } = await open('categories');
    await screen.findByText('Network', { selector: 'strong' });
    expect((await axe(container)).violations).toEqual([]);

    await userEvent.click(button('Add category'));
    const dialog = await screen.findByRole('dialog');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(within(dialog).getByText('This field is required.')).toBeInTheDocument();
    await userEvent.type(within(dialog).getByRole('textbox', { name: 'Name' }), 'network');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(await within(dialog).findByText('An entry with this name already exists.')).toBeInTheDocument();
    await type(within(dialog).getByRole('textbox', { name: 'Name' }), 'Software');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('Software', { selector: 'strong' })).toBeInTheDocument();
    expect(audit(world).map(entry => entry.action)).toContain('Config Added');

    await act('Hardware', 'Move up');
    await waitFor(() => expect(names('Categories')).toEqual(['Hardware', 'Network', 'Software']));

    await act('Network', 'Delete');
    await userEvent.click(await screen.findByRole('button', { name: 'Delete' }));
    expect(await screen.findByText('This entry is in use. Set it to inactive instead.')).toBeInTheDocument();
    expect(world.db.tables.categories).toHaveLength(3);
  });

  it('manages the sub-categories of the chosen category', async () => {
    const { world } = await open('categories');
    await userEvent.click(await screen.findByRole('button', { name: 'Show the sub-categories of Hardware' }));
    expect(await screen.findByRole('rowheader', { name: 'Laptop' })).toBeInTheDocument();
    await userEvent.click(button('Add sub-category'));
    const dialog = await screen.findByRole('dialog');
    await userEvent.type(within(dialog).getByRole('textbox', { name: 'Name' }), 'Printer');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(await screen.findByRole('rowheader', { name: 'Printer' })).toBeInTheDocument();
    expect(world.db.tables.subCategories.find(item => item.name === 'Printer')).toMatchObject({ categoryId: HARDWARE, isActive: true });
    await userEvent.click(button('Delete Printer'));
    await userEvent.click(await screen.findByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(world.db.tables.subCategories.some(item => item.name === 'Printer')).toBe(false));
  });

  it('does not overwrite what a colleague changed in the meantime', async () => {
    const { world } = await open('categories');
    await act('Hardware', 'Edit');
    world.db.tables.categories.find(item => item.id === HARDWARE)!.description = 'Changed by a colleague';
    const dialog = await screen.findByRole('dialog');
    await type(within(dialog).getByRole('textbox', { name: 'Name' }), 'Devices');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(await within(dialog).findByText(strings.conflictItem)).toBeInTheDocument();
    expect(world.db.tables.categories.find(item => item.id === HARDWARE)?.name).toBe('Hardware');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(await screen.findByText('Changed by a colleague')).toBeInTheDocument();
  });
});

describe('agents', () => {
  it('shows who receives tickets, and names people who are missing in the group', async () => {
    const seed = basicSeed();
    seed.agents!.push({ id: 3, person: { id: 1, name: people.rita.name, email: people.rita.email }, availability: 'Busy', specializations: [], maxOpenTickets: 0, isActive: true });
    const { container } = await open('agents', createWorld(seed));
    expect(await screen.findByText('Not a direct member')).toBeInTheDocument();
    expect(cardOf('Rita Requester')).toHaveTextContent('Busy');
    expect(cardOf('Rita Requester')).toHaveTextContent('15 (default)');
    expect(rowOf(/^Hardware/)).toHaveTextContent('None. The fallback rule applies');
    expect(within(rowOf(/^Network/)).getAllByRole('listitem').map(item => item.textContent)).toEqual(['Ana AgentWhole category', 'Ben AgentWhole category']);
    expect((await axe(container)).violations).toEqual([]);
  });

  it('changes an agent, and keeps one who is mapped to a category', async () => {
    const { world } = await open('agents');
    await act('Ana Agent', 'Edit');
    const dialog = await screen.findByRole('dialog');
    await userEvent.click(within(dialog).getByRole('combobox', { name: /^Availability/ }));
    await chooseOption('Unavailable');
    await userEvent.clear(within(dialog).getByRole('spinbutton'));
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(world.db.tables.agents.find(item => item.id === 1)).toMatchObject({ availability: 'Unavailable', maxOpenTickets: 0 }));
    await act('Ana Agent', 'Delete');
    await userEvent.click(await screen.findByRole('button', { name: 'Delete' }));
    // Without a row she would count as available again.
    expect(await screen.findByText(strings.agentInUse)).toBeInTheDocument();
    expect(world.db.tables.agents).toHaveLength(2);
  });

  it('changes order and sub-categories of a mapping; new tickets follow it', async () => {
    const { world } = await open('agents');
    await userEvent.click(await screen.findByRole('button', { name: 'Edit agents of Network' }));
    const dialog = await screen.findByRole('dialog');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Move Ben Agent up' }));
    await userEvent.click(within(dialog).getByRole('combobox', { name: /^Sub-categories of Ben Agent/ }));
    await chooseOption('VPN');
    await userEvent.keyboard('{Escape}');
    await userEvent.click(within(screen.getByRole('dialog', { hidden: true })).getByRole('button', { name: 'Save', hidden: true }));
    await waitFor(() => expect(world.db.tables.categories.find(item => item.id === NETWORK)?.agents.map(entry => [entry.agent.name, entry.stage, entry.subCategoryIds]))
      .toEqual([['Ben Agent', 1, [VPN]], ['Ana Agent', 2, []]]));
    const rita = world.as('rita');
    const { ticket } = await rita.services.tickets.create({
      title: 'VPN', descriptionHtml: '<p>x</p>', priority: 'Low', type: 'Incident', categoryId: NETWORK, subCategoryId: VPN, channel: 'Portal'
    });
    expect(ticket.assignedAgent?.name).toBe('Ben Agent');
  });

  it('refuses the same agent twice for the same tickets', async () => {
    const { world } = await open('agents');
    await userEvent.click(await screen.findByRole('button', { name: 'Edit agents of Network' }));
    const dialog = await screen.findByRole('dialog');
    await userEvent.click(within(dialog).getByRole('combobox', { name: /^Add agent/ }));
    await chooseOption('Ana Agent');
    expect(await screen.findByText(/An agent is named twice/)).toBeInTheDocument();
    const network = world.db.tables.categories[0];
    await expect(world.as('sue').services.configuration.saveCategory({ ...network, agents: [...network.agents, { ...network.agents[0], rowId: 0 }] }))
      .rejects.toMatchObject({ rule: 'repeatedAgent' });
  });
});

describe('settings', () => {
  it('saves the assignment rule and uses it at once', async () => {
    const { world, session } = await open('assignment');
    await userEvent.click(await screen.findByRole('radio', { name: /Assign to the selected supervisors in rotation/ }));
    await save();
    expect(await screen.findByText('Select at least one user.')).toBeInTheDocument();
    expect(world.db.tables.settings.auto_assignment).toBeUndefined();
    await userEvent.click(screen.getByRole('radio', { name: /any available agent/ }));
    await save();
    expect(await screen.findByText('Settings saved.')).toBeInTheDocument();
    const { ticket } = await session.services.tickets.create({
      title: 'Screen', descriptionHtml: '<p>x</p>', priority: 'Low', type: 'Incident', categoryId: HARDWARE, channel: 'Portal'
    });
    expect(ticket.assignedAgent).toBeDefined();
    expect(audit(world).filter(entry => entry.action === 'Config Updated')).toHaveLength(1);
  });

  it('checks working time, days and waiting hours before saving', async () => {
    const { world, container } = await open('time');
    await type(await screen.findByLabelText('End time'), '08:00');
    for (const day of ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday']) {
      await userEvent.click(screen.getByRole('checkbox', { name: day }));
    }
    await type(screen.getByLabelText('Second reminder after (hours)'), '10');
    await userEvent.clear(screen.getByLabelText('Critical: resolution (TAT)'));
    await save();
    expect(await screen.findByText('The end time must be later than the start time.')).toBeInTheDocument();
    expect(screen.getByText('Select at least one day.')).toBeInTheDocument();
    expect(screen.getByText('Must be later than the first reminder.')).toBeInTheDocument();
    expect(screen.getByText('Enter a whole number of 1 or more.')).toBeInTheDocument();
    expect(world.db.tables.settings).toEqual({});
    expect((await axe(container)).violations).toEqual([]);
    await userEvent.click(button('Discard changes'));
    expect(screen.getByLabelText('End time')).toHaveValue('18:00');
    expect(button('Save')).toBeDisabled();
    expect(screen.queryByText(strings.checkFields)).not.toBeInTheDocument();
  });

  it('AUT-8: takes the old error away when the corrected page is saved', async () => {
    await open('time');
    await type(await screen.findByLabelText('End time'), '08:00');
    await save();
    expect(await screen.findByText(strings.checkFields)).toBeInTheDocument();
    await type(screen.getByLabelText('End time'), '17:00');
    await save();
    expect(await screen.findByText(strings.saved)).toBeInTheDocument();
    expect(screen.queryByText(strings.checkFields)).not.toBeInTheDocument();
  });

  it('adds holidays one by one and as a list, and keeps what is not a date in the field', async () => {
    const { world } = await open('time');
    await userEvent.type(await screen.findByLabelText('Add multiple dates'), '2027-01-01, 2026-12-25; 01.05.2027');
    await userEvent.click(button('Add dates'));
    expect(screen.getByText(/Invalid dates.*01.05.2027/)).toBeInTheDocument();
    expect(screen.getByLabelText('Add multiple dates')).toHaveValue('01.05.2027');
    await userEvent.click(button('Remove Dec 25, 2026'));
    await save();
    await waitFor(() => expect(world.db.tables.settings.sla_config).toMatchObject({ holidays: ['2027-01-01'], workStart: '09:00' }));
  });

  it('shows a conflict, saves nothing and offers the stored values', async () => {
    const { world } = await open('merge');
    const field = await screen.findByLabelText('Maximum tickets per group');
    world.db.tables.settings.merge_settings = { enabled: true, maxPerGroup: 5 };
    await type(field, '7');
    await save();
    expect(await screen.findByText(/These settings were changed by another user/)).toBeInTheDocument();
    expect(world.db.tables.settings.merge_settings).toEqual({ enabled: true, maxPerGroup: 5 });
    expect(screen.getByLabelText('Maximum tickets per group')).toHaveValue(7);
    await userEvent.click(button('Load saved values'));
    await waitFor(() => expect(screen.getByLabelText('Maximum tickets per group')).toHaveValue(5));
  });

  it('reads "no limit" for merging and refuses a group of one', async () => {
    const seed = createWorld();
    seed.db.tables.settings.merge_settings = { enabled: true, maxPerGroup: 0 };
    await open('merge', seed);
    expect(await screen.findByRole('switch', { name: 'Limit group size' })).not.toBeChecked();
    await userEvent.click(screen.getByRole('switch', { name: 'Limit group size' }));
    await type(screen.getByLabelText('Maximum tickets per group'), '1');
    await save();
    expect(await screen.findByText('Enter a whole number of 2 or more.')).toBeInTheDocument();
  });

  it('names damaged settings and repairs them by saving', async () => {
    const world = createWorld();
    world.db.tables.settings.sla_targets = { Critical: 'soon' } as never;
    await open('time', world);
    expect(await screen.findByText(/Default values are in use: response targets/)).toBeInTheDocument();
    await waitFor(() => expect(button('Save')).toBeEnabled());
    await save();
    await waitFor(() => expect(world.db.tables.settings.sla_targets).toMatchObject({ Critical: { solve: { value: 4, unit: 'hours' } } }));
    await waitFor(() => expect(screen.queryByText(/Default values are in use/)).not.toBeInTheDocument());
  });

  it('asks before unsaved changes are lost', async () => {
    const confirmLeave = jest.fn(() => Promise.resolve(false));
    await open('merge', undefined, {}, confirmLeave);
    await userEvent.click(await screen.findByRole('switch', { name: 'Allow ticket merging' }));
    expect(screen.getByText('You have unsaved changes.')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('tab', { name: 'Categories' }));
    await waitFor(() => expect(confirmLeave).toHaveBeenCalled());
    expect(screen.getByRole('switch', { name: 'Allow ticket merging' })).not.toBeChecked();
  });

  it('lets an admin choose the colours of the SharePoint site instead of the standard ones', async () => {
    const { world } = await open('branding');
    await userEvent.click(await screen.findByRole('radio', { name: /SharePoint site theme/ }));
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(world.db.tables.settings.branding).toMatchObject({ colors: 'site' }));
  });

  it('accepts a logo from the own SharePoint only', async () => {
    const { world } = await open('branding');
    await userEvent.type(await screen.findByLabelText('Helpdesk name'), 'Service Point');
    await userEvent.type(screen.getByLabelText('Logo URL'), 'https://other.example/logo.png');
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
    await save();
    expect(await screen.findByText(/External images are not permitted/)).toBeInTheDocument();
    await type(screen.getByLabelText('Logo URL'), 'https://contoso.sharepoint.com/sites/x/logo.png');
    expect(screen.getByRole('img', { name: 'Logo preview' })).toBeInTheDocument();
    await save();
    await waitFor(() => expect(world.db.tables.settings.branding).toMatchObject({ productTitle: 'Service Point', logoUrl: 'https://contoso.sharepoint.com/sites/x/logo.png' }));
  });
});

describe('failures', () => {
  it('says when SharePoint refuses the change, and keeps what was typed', async () => {
    const { world } = await open('merge');
    await userEvent.click(await screen.findByRole('switch', { name: 'Allow ticket merging' }));
    await waitFor(() => expect(button('Save')).toBeEnabled());
    world.db.failNext(new AppError('access_denied', 'x'));
    await save();
    expect(await screen.findByText(/You do not have permission for this/)).toBeInTheDocument();
    expect(screen.getByRole('switch', { name: 'Allow ticket merging' })).not.toBeChecked();
    await save();
    await waitFor(() => expect(world.db.tables.settings.merge_settings).toMatchObject({ enabled: false }));
  });
});

describe('notifications', () => {
  it('has a name and an audience for every event, and shows each event once', () => {
    expect([...TICKET_EVENTS, ...OTHER_EVENTS].sort()).toEqual([...NOTIFICATION_EVENTS].sort());
    NOTIFICATION_EVENTS.forEach(event => {
      expect(notificationStrings).toHaveProperty(`event${eventKey(event)}`);
      expect(strings).toHaveProperty(`audience_${eventKey(event)}`);
    });
  });

  it('switches events, and offers an own text only where one is shown', async () => {
    const { world, container } = await open('notifications');
    await userEvent.click(await screen.findByRole('switch', { name: 'Reopened: enabled' }));
    expect(screen.getByRole('button', { name: 'Edit text for Reopened' })).toBeDisabled();
    // Requesters see the number of the ticket and who changed it, so an own text would have no effect.
    expect(cardOf('Resolved')).toHaveTextContent('Fixed text');
    expect(screen.queryByRole('button', { name: 'Edit text for Resolved' })).not.toBeInTheDocument();
    // E-mail for the same events is one switch, on from the start.
    await userEvent.click(screen.getByRole('switch', { name: 'Send e-mail for these events' }));
    expect((await axe(container)).violations).toEqual([]);
    await save();
    await waitFor(() => expect(world.db.tables.settings.notification_rules).toMatchObject({ sendEmail: false, rules: { Reopened: { active: false }, Closed: { active: true } } }));
  });

  it('changes the text, warns about placeholders, and the next message uses it', async () => {
    const { world } = await open('notifications');
    await userEvent.click(await screen.findByRole('button', { name: 'Edit text for Reopened' }));
    const dialog = await screen.findByRole('dialog');
    const field = within(dialog).getByRole('textbox', { name: 'Message text' });
    await userEvent.type(field, 'Look at [[Tiket] now');
    expect(within(dialog).getByText(/Unknown placeholders: \[Tiket\]/)).toBeInTheDocument();
    await userEvent.click(within(dialog).getByRole('button', { name: 'Apply' }));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    await type(field, 'Again:');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Ticket ID' }));
    expect(within(dialog).getByRole('group', { name: 'Preview' })).toHaveTextContent('Again: HD-125');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Apply' }));
    await waitFor(() => expect(cardOf('Reopened')).toHaveTextContent('Custom text'));
    await save();
    await waitFor(() => expect(world.db.tables.settings.notification_rules).toMatchObject({ rules: { Reopened: { message: 'Again: [Ticket ID]' } } }));
  });
});

describe('access', () => {
  it('refuses every change by an agent, whatever the screen shows', async () => {
    const { configuration } = createWorld().as('ana').services;
    const refused = { rule: 'role' };
    await expect(configuration.set('merge_settings', { enabled: false, maxPerGroup: 0 })).rejects.toMatchObject(refused);
    await expect(configuration.saveCategory({ ...basicSeed().categories![0] })).rejects.toMatchObject(refused);
    await expect(configuration.saveAgent({ ...basicSeed().agents![0] })).rejects.toMatchObject(refused);
    await expect(configuration.deleteAgent(1)).rejects.toMatchObject(refused);
  });
});

describe('model', () => {
  it('knows which logo addresses stay inside the organization', () => {
    const origin = 'https://contoso.sharepoint.com';
    expect(['', '/sites/x/a.png', `${origin}/a.png`].map(address => isLogoAddress(address, origin))).toEqual([true, true, true]);
    expect(['//evil.example/a.png', 'http://contoso.sharepoint.com/a.png', 'https://contoso.sharepoint.com.evil.example/a.png', 'javascript:alert(1)', 'logo.png', '/\\evil.example/a.png']
      .map(address => isLogoAddress(address, origin))).toEqual([false, false, false, false, false, false]);
  });

  it('reads lists of dates', () => {
    expect(parseDates('2027-02-30 2027-01-01\n2027-01-01')).toEqual({ valid: ['2027-01-01'], invalid: ['2027-02-30'] });
  });

  it('saves only categories whose number changes', () => {
    const [first, second] = basicSeed().categories!;
    expect(planOrder([first, second])).toEqual([]);
    expect(planOrder(moveEntry([first, second], 1, -1)).map(item => [item.name, item.sortOrder])).toEqual([['Hardware', 1], ['Network', 2]]);
    expect(planOrder([second, { ...first, sortOrder: 2 }]).map(item => item.sortOrder)).toEqual([10, 20]);
    expect(moveEntry(['a'], 0, -1)).toEqual(['a']);
  });
});
