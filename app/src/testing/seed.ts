import type { ISeedPerson, IMemorySeed } from '../data/memory';

export const people: Record<'rita' | 'ravi' | 'ana' | 'ben' | 'sue' | 'nora', ISeedPerson> = {
  rita: { id: 1, name: 'Rita Requester', email: 'rita@contoso.com', roles: ['requester'] },
  ravi: { id: 2, name: 'Ravi Requester', email: 'ravi@contoso.com', roles: ['requester'] },
  ana: { id: 3, name: 'Ana Agent', email: 'ana@contoso.com', roles: ['requester', 'agent'] },
  ben: { id: 4, name: 'Ben Agent', email: 'ben@contoso.com', roles: ['requester', 'agent'] },
  sue: { id: 5, name: 'Sue Supervisor', email: 'sue@contoso.com', roles: ['requester', 'agent', 'supervisor'], isSiteOwner: true },
  nora: { id: 6, name: 'Nora Nobody', email: 'nora@contoso.com', roles: [] }
};

export const NETWORK = 1;
export const HARDWARE = 2;
export const VPN = 11;
export const LAPTOP = 21;

/** Monday 14 December 2026, 10:00 in London. */
export const START = new Date('2026-12-14T10:00:00Z');

const person = ({ id, name, email }: ISeedPerson): { id: number; name: string; email: string } => ({ id, name, email });

/** Small neutral data set. A new object on every call. */
export function basicSeed(): IMemorySeed {
  return {
    people: Object.values(people).map(item => ({ ...item, roles: [...item.roles] })),
    categories: [
      {
        id: NETWORK, name: 'Network', description: 'VPN, Wi-Fi', iconName: 'Globe', sortOrder: 1, isActive: true,
        agents: [
          { rowId: 1, agent: person(people.ana), stage: 1, subCategoryIds: [] },
          { rowId: 2, agent: person(people.ben), stage: 2, subCategoryIds: [] }
        ]
      },
      { id: HARDWARE, name: 'Hardware', description: 'Laptop, printer', iconName: 'PC1', sortOrder: 2, isActive: true, agents: [] }
    ],
    subCategories: [
      { id: VPN, name: 'VPN', categoryId: NETWORK, isActive: true },
      { id: LAPTOP, name: 'Laptop', categoryId: HARDWARE, isActive: true }
    ],
    agents: [
      { id: 1, person: person(people.ana), availability: 'Available', specializations: ['Network'], maxOpenTickets: 10, isActive: true },
      { id: 2, person: person(people.ben), availability: 'Available', specializations: [], maxOpenTickets: 10, isActive: true }
    ]
  };
}
