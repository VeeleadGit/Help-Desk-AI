import type { ITicket } from '../../domain';
import type { ITicketDraft } from '../../services';
import { createdFrom, hasFilters, readFilters, statusesOf, writeFilters } from './ticketFilters';
import { EMPTY_FORM, fromDraft, guessCategory, isBlank, type ITicketFormOptions, toNewTicket, validate } from './ticketFormModel';
import { noticesFor } from './ticketNotices';

const options: ITicketFormOptions = {
  categories: [
    { id: 1, name: 'Network', description: '', iconName: '', sortOrder: 1, isActive: true, agents: [] },
    { id: 2, name: 'Other', description: '', iconName: '', sortOrder: 2, isActive: true, agents: [] }
  ],
  subCategories: [{ id: 11, name: 'VPN', categoryId: 1, isActive: true }]
};
const draft: ITicketDraft = {
  title: 'VPN', descriptionHtml: '<p>No connection</p>', priority: 'High', type: 'Request', categoryId: 1, subCategoryId: 11,
  origin: 'assistant', aiSessionId: 's1', aiAnswerText: 'Restart it'
};

describe('filters of "My tickets"', () => {
  it('come back unchanged from the address', () => {
    const query = { q: 'vpn', status: 'open', priority: 'High', channel: 'Assistant', created: '7', pinned: '1', sort: 'dueAt', order: 'asc' };
    expect(writeFilters(readFilters(query))).toEqual(query);
  });

  it('ignore values that do not exist, and never offer spam', () => {
    const filters = readFilters({ status: 'Spam', priority: 'Urgent', created: '8', sort: 'requester', channel: 'x' });
    expect(hasFilters(filters)).toBe(false);
    expect(filters).toMatchObject({ status: undefined, sortBy: 'modifiedAt', sortDescending: true });
    expect(Object.values(writeFilters(filters)).filter(Boolean)).toEqual([]);
  });

  it('turn groups into statuses and days into a start date', () => {
    expect(statusesOf('open')).toEqual(['New', 'Assigned', 'InProgress', 'Pending', 'Escalated']);
    expect(statusesOf('finished')).toEqual(['Resolved', 'Closed', 'Merged']);
    expect(statusesOf('Pending')).toEqual(['Pending']);
    expect(statusesOf(undefined)).toBeUndefined();
    expect(createdFrom('today', '2026-12-14T00:00:00.000Z')).toBe('2026-12-14T00:00:00.000Z');
    expect(createdFrom('7', '2026-12-14T00:00:00.000Z')).toBe('2026-12-08T00:00:00.000Z');
  });
});

describe('ticket form', () => {
  it('names every field that is missing, and treats blanks and empty HTML as missing', () => {
    expect(Object.keys(validate({ ...EMPTY_FORM, title: '   ', descriptionHtml: '<p><br></p>' }, options))).toEqual(['title', 'descriptionHtml', 'categoryId']);
    expect(Object.keys(validate({ ...fromDraft(draft, options), subCategoryId: undefined }, options))).toEqual(['subCategoryId']);
    expect(Object.keys(validate({ ...fromDraft(draft, options), title: 'x'.repeat(201) }, options))).toEqual(['title']);
  });

  it('asks for a sub-category only where there is one, and for a category only when some exist', () => {
    expect(validate({ ...fromDraft(draft, options), categoryId: 2, subCategoryId: undefined }, options)).toEqual({});
    expect(validate({ ...fromDraft(draft, options), categoryId: undefined, subCategoryId: undefined }, { categories: [], subCategories: [] })).toEqual({});
  });

  it('takes over a draft but not categories that do not exist or do not fit', () => {
    expect(fromDraft(draft, options)).toMatchObject({ title: 'VPN', priority: 'High', type: 'Request', categoryId: 1, subCategoryId: 11 });
    expect(fromDraft({ ...draft, categoryId: 9 }, options)).toMatchObject({ categoryId: undefined, subCategoryId: undefined });
    expect(fromDraft({ ...draft, categoryId: 2 }, options)).toMatchObject({ categoryId: 2, subCategoryId: undefined });
    expect(isBlank(fromDraft(undefined, options))).toBe(true);
  });

  it('records the assistant only when the text came from it', () => {
    expect(toNewTicket(fromDraft(draft, options), [])).toMatchObject({ channel: 'Assistant', aiAnswerShown: true, aiAnswerText: 'Restart it', aiSessionId: 's1' });
    expect(toNewTicket(fromDraft({ ...draft, aiAnswerText: undefined }, options), [])).toMatchObject({ channel: 'Assistant', aiAnswerShown: false });
    expect(toNewTicket({ ...fromDraft(draft, options), origin: 'user' }, [])).toMatchObject({ channel: 'Portal', aiAnswerShown: false, aiSessionId: undefined });
  });
});

describe('notices on the own ticket', () => {
  const ticket = (fields: Partial<ITicket>): ITicket => ({ status: 'New', ...fields }) as ITicket;

  it('follow the status', () => {
    expect(noticesFor(ticket({}), false)).toEqual([]);
    expect(noticesFor(ticket({ status: 'Pending' }), false)).toEqual(['pending']);
    expect(noticesFor(ticket({ status: 'Resolved' }), true)).toEqual(['resolved']);
    expect(noticesFor(ticket({ status: 'Resolved' }), false)).toEqual(['reopenOver']);
    expect(noticesFor(ticket({ status: 'Escalated' }), false)).toEqual(['escalated']);
    expect(noticesFor(ticket({ status: 'Merged', mergedIntoId: 3 }), false)).toEqual(['merged']);
  });

  it('explain linked tickets and confirmations', () => {
    expect(noticesFor(ticket({ mergedIntoId: 3 }), false)).toEqual(['linked']);
    expect(noticesFor(ticket({ sourceTicketNumber: 'HD-3' }), false)).toEqual(['confirmation']);
    expect(noticesFor(ticket({ sourceTicketNumber: 'HD-3', mergedIntoId: 3 }), false)).toEqual([]);
  });

  it('end the waiting for a confirmation that was refused', () => {
    const refused = { sourceTicketNumber: 'HD-3', dueAt: '2026-12-16T10:00:00.000Z' };
    expect(noticesFor(ticket(refused), false)).toEqual(['confirmationRefused']);
    expect(noticesFor(ticket({ ...refused, status: 'Assigned' }), false)).toEqual(['confirmationRefused']);
    // Escalating sets a due date before staff have checked the confirmation.
    expect(noticesFor(ticket({ ...refused, status: 'Escalated' }), false)).toEqual(['escalated']);
    expect(noticesFor(ticket({ ...refused, status: 'Closed' }), false)).toEqual(['closed']);
    expect(noticesFor(ticket({ dueAt: refused.dueAt }), false)).toEqual([]);
  });
});

describe('category from the subject', () => {
  const options = {
    categories: [{ id: 1, name: 'Network' }, { id: 2, name: 'Printing' }] as ITicketFormOptions['categories'],
    subCategories: [{ id: 11, name: 'VPN', categoryId: 1 }, { id: 12, name: 'Wi-Fi network', categoryId: 1 }, { id: 21, name: 'Printer fault', categoryId: 2 }] as ITicketFormOptions['subCategories']
  };

  it('finds a sub-category by its name, also inside a longer word', () => {
    expect(guessCategory('My VPN does not connect', options)).toEqual({ categoryId: 1, subCategoryId: 11 });
    expect(guessCategory('Printers on floor 2 are silent', options)).toEqual({ categoryId: 2, subCategoryId: 21 });
  });

  it('says nothing when no name fits, or when two fit equally well', () => {
    expect(guessCategory('Need a chair', options)).toBeUndefined();
    expect(guessCategory('VPN on the printer', options)).toBeUndefined();
  });
});
