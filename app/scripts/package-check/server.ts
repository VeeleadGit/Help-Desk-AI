/** The simulated SharePoint of the tests, for a real browser. Bundled by check-package.mjs, never part of the product. */
import { World } from '../../src/data/sharepoint/testing/world';

type Send = (email: string, url: URL, init: RequestInit) => Promise<Response>;

const world = new World();
world.server.time = Date.now();
const names = ['olga.owner', 'sam.supervisor', 'alex.agent', 'bea.agent', 'rita.requester', 'steve.stranger'].map(name => `${name}@example.com`);
const send = (world.server as unknown as { _send: Send })._send.bind(world.server);
const check = { user: names[0], refused: [] as string[], world };
(window as unknown as { packageCheck: typeof check }).packageCheck = check;
names.forEach(email => {
  const entry = world.server.directory.find(item => item.email === email);
  if (entry && !world.server.users.some(user => user.email === email)) {
    world.server.addUser(entry.name, email);
  }
});

// Everything that the product sends goes to the simulation. Another address is a fault.
window.fetch = (input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> => {
  const url = new URL(String(input instanceof Request ? input.url : input), window.location.href);
  if (url.origin !== window.location.origin || !/\/_api\//i.test(url.pathname)) {
    check.refused.push(url.toString());
    return Promise.reject(new TypeError('Failed to fetch'));
  }
  const headers: Record<string, string> = {};
  new Headers(init.headers).forEach((value, key) => { headers[key] = value; });
  // The simulation looks for the names as PnPjs writes them.
  const named: Record<string, string> = { ...headers };
  [['x-http-method', 'X-HTTP-Method'], ['content-type', 'Content-Type'], ['if-match', 'IF-Match'], ['accept', 'Accept']].forEach(([low, name]) => {
    if (headers[low] !== undefined) {
      named[name] = headers[low];
    }
  });
  return send(check.user, url, { ...init, headers: named });
};
