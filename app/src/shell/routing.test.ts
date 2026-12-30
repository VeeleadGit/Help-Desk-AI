import type { IRoute } from './routing';
import { buildHash, buildLink, matchRoute, parseHash, startHash } from './routing';

const route = (path: string, roles: IRoute['roles']): IRoute => ({ path, roles, title: () => path, load: () => Promise.reject(new Error('not needed')) });

describe('routing', () => {
  it('keeps the screen of a link when a sign-in drops the hash', () => {
    const link = new URL(buildLink('https://contoso.sharepoint.com/sites/it/SitePages/Helpdesk.aspx', 'agent', '/tickets/12'));
    expect(startHash(link)).toBe('#/agent/tickets/12');
    link.hash = '';
    expect(startHash(link)).toBe('#/agent/tickets/12');
    link.hash = '#/requester/home';
    expect(startHash(link)).toBe('#/requester/home');
  });

  it('reads role, path and filters, and ignores page anchors', () => {
    expect(parseHash('#/agent/tickets/12?status=New&q=a%26b')).toEqual({ role: 'agent', path: '/tickets/12', query: { status: 'New', q: 'a&b' } });
    expect(parseHash('#/agent')).toEqual({ role: 'agent', path: '/dashboard', query: {} });
    expect(parseHash('#section-2')).toEqual({});
    expect(parseHash('#/admin/tickets')).toEqual({});
  });

  it('builds an address without empty filters', () => {
    expect(buildHash('agent', '/tickets', { q: 'a b', status: undefined, page: '' })).toBe('#/agent/tickets?q=a+b');
  });

  it('prefers a fixed part to a parameter and respects the role', () => {
    const routes = [route('/tickets/:id', ['agent']), route('/tickets/new', ['agent']), route('/tickets/:id', ['requester'])];
    expect(matchRoute(routes, 'agent', '/tickets/new')?.route).toBe(routes[1]);
    expect(matchRoute(routes, 'requester', '/tickets/7')).toEqual({ route: routes[2], params: { id: '7' } });
    expect(matchRoute(routes, 'supervisor', '/tickets/7')).toBeUndefined();
    expect(matchRoute(routes, 'agent', '/tickets/%E0%A4%A')).toBeUndefined();
  });
});
