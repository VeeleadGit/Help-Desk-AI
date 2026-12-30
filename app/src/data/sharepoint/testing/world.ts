import type { IDataContext } from '../../contracts';
import { PermissionKind } from '@pnp/sp/security';
import { LEVELS, toMask } from '../../../provisioning/permissions';
import type { ISetupOptions, ISetupResult } from '../../../provisioning/contracts';
import { type IProvisionerOptions, SharePointProvisioner } from '../../../provisioning/SharePointProvisioner';
import { createServices, type IServices } from '../../../services';
import type { Role } from '../../../domain';
import { createStores } from '../index';
import { LIST } from '../listNames';
import { SharePointSite } from '../SharePointSite';
import { FakeSharePoint, SITE } from './FakeSharePoint';

export const OWNER = 'olga.owner@example.com';
export const SUPERVISOR = 'sam.supervisor@example.com';
export const AGENT = 'alex.agent@example.com';
export const AGENT2 = 'bea.agent@example.com';
export const REQUESTER = 'rita.requester@example.com';
export const STRANGER = 'steve.stranger@example.com';
export const TENANT = '11111111-2222-4333-8444-555555555555';

export interface ISession {
  site: SharePointSite;
  data: IDataContext;
  provisioner: SharePointProvisioner;
  services: (role: Role) => IServices;
}

/** A tenant with a site, before setup. Every session is another browser with its own connection. */
export class World {
  public readonly server: FakeSharePoint = new FakeSharePoint();

  public constructor() {
    this.server.addUser('Olga Owner', OWNER, { isSiteAdmin: true });
    this.server.directory.push(
      { name: 'Sam Supervisor', email: SUPERVISOR }, { name: 'Alex Agent', email: AGENT }, { name: 'Bea Agent', email: AGENT2 },
      { name: 'Rita Requester', email: REQUESTER }, { name: 'Steve Stranger', email: STRANGER }
    );
  }

  public as(email: string, options: Partial<IProvisionerOptions> = {}): ISession {
    if (!this.server.users.some(user => user.email === email)) {
      const entry = this.server.directory.find(item => item.email === email);
      this.server.addUser(entry?.name ?? email, email);
    }
    const site = new SharePointSite(SITE, ...this.server.as(email));
    const data = createStores(site, `${SITE}/SitePages/Helpdesk.aspx`);
    return {
      site,
      data,
      provisioner: new SharePointProvisioner(site, { tenantId: TENANT, now: () => new Date(this.server.time), ...options }),
      services: role => {
        const services = createServices(data, { now: () => new Date(this.server.time) });
        services.users.setActiveRole(role);
        return services;
      }
    };
  }

  public setUp(options: Partial<ISetupOptions> = {}, onProgress: (percent: number) => void = () => undefined): Promise<ISetupResult> {
    const person = (name: string, email: string): { id: number; name: string; email: string } => ({ id: 0, name, email });
    return this.as(OWNER).provisioner.run({
      requesters: 'everyone', supervisors: [person('Sam Supervisor', SUPERVISOR)], agents: [person('Alex Agent', AGENT), person('Bea Agent', AGENT2)],
      addStarterSettings: true, ...options
    }, progress => onProgress(progress.percent));
  }

  /**
   * An owner lets agents write and supervisors approve articles. Setup gives nobody these rights since version 1.4;
   * the tests of drafts, approval and withdrawal need people with different ones.
   */
  public letStaffWriteKnowledge(): void {
    const write = [PermissionKind.ViewListItems, ...LEVELS['Helpdesk Staff'].filter(kind => kind !== PermissionKind.CancelCheckout)];
    const grant = (group: string, id: number, kinds: PermissionKind[], lists: string[]): void => {
      const mask = toMask(kinds);
      this.server.levels.push({ id, name: `Test ${group}`, kind: 0, low: mask.Low, high: mask.High });
      lists.forEach(name => this.server.list(name).assignments.push({ principal: this.server.group(group).id, level: id }));
    };
    grant('HD-Agents', 1901, write, [LIST.knowledge]);
    grant('HD-Supervisors', 1902, [...write, PermissionKind.DeleteListItems, PermissionKind.ApproveItems], [LIST.knowledge, LIST.archive]);
  }
}
