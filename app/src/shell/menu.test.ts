import { currentItem, MENUS, viewOf } from './menu';
import { allRoutes } from './routes';
import { matchRoute } from './routing';

describe('menus', () => {
  it('lead only to pages that exist for the role', () => {
    (Object.keys(MENUS) as (keyof typeof MENUS)[]).forEach(view => {
      const role = view === 'admin' ? 'supervisor' : view;
      MENUS[view].forEach(({ items }) => items.forEach(({ path }) => {
        expect({ view, path, isFound: !!matchRoute(allRoutes, role, path) }).toEqual({ view, path, isFound: true });
      }));
    });
  });

  it('mark one entry, also for a page inside a list and for a filtered list', () => {
    const allTickets = currentItem('agent', '/tickets', { queue: 'mine' });
    expect(allTickets?.path).toBe('/tickets');
    expect(allTickets?.query).toBeUndefined();
    expect(currentItem('agent', '/tickets', { queue: 'unassigned' })).toBe(allTickets);
    expect(currentItem('agent', '/tickets/12', {})).toBe(allTickets);
    expect(currentItem('requester', '/search', {})).toBeUndefined();
    expect(currentItem('admin', '/configuration', { tab: 'time' })?.path).toBe('/configuration');
  });

  it('open the view for admins by its pages, keep it on shared pages, and never give it to others', () => {
    expect(viewOf('supervisor', true, '/errors', 'supervisor')).toBe('admin');
    expect(viewOf('supervisor', true, '/tickets', 'admin')).toBe('admin');
    expect(viewOf('supervisor', true, '/analytics', 'admin')).toBe('admin');
    expect(viewOf('supervisor', true, '/tickets', 'supervisor')).toBe('supervisor');
    expect(viewOf('supervisor', true, '/dashboard', 'admin')).toBe('supervisor');
    expect(viewOf('supervisor', true, '/audit', 'supervisor')).toBe('supervisor');
    expect(viewOf('supervisor', true, '/configuration', 'admin')).toBe('admin');
    expect(viewOf('supervisor', true, '/configuration', 'supervisor')).toBe('supervisor');
    expect(viewOf('supervisor', true, '/search', 'admin')).toBe('admin');
    expect(viewOf('supervisor', false, '/audit', 'supervisor')).toBe('supervisor');
    expect(viewOf('agent', true, '/reports', 'admin')).toBe('agent');
  });
});
