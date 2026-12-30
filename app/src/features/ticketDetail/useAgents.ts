import { type IAsyncState, useAsync } from '../../components';
import { type IAgent, OPEN_STATUSES } from '../../domain';
import { useServices } from '../../shell/context';

/**
 * People who can receive tickets: active agents, then members of the agents group without an entry of their own, who count
 * as available. Available people first.
 */
export function useAgents(): IAsyncState<IAgent[]> {
  const services = useServices();
  return useAsync(async () => {
    const [all, members, settings] = await Promise.all([
      services.configuration.listAgents(true),
      // The group can be hidden from members, or hold other groups only. The agent list is then enough.
      services.users.listRoleMembers('agent').catch(() => []),
      services.configuration.get('auto_assignment')
    ]);
    const others = members
      .filter(person => person.email && !all.some(agent => agent.person.email.toLowerCase() === person.email.toLowerCase()))
      .map((person): IAgent => ({
        id: 0, person, availability: 'Available', specializations: [], maxOpenTickets: settings.maxTicketsPerAgent, isActive: true
      }));
    const rank = { Available: 0, Busy: 1, Unavailable: 2 };
    return [...all.filter(agent => agent.isActive).map(agent => ({ ...agent, maxOpenTickets: agent.maxOpenTickets || settings.maxTicketsPerAgent })), ...others]
      .sort((a, b) => rank[a.availability] - rank[b.availability] || a.person.name.localeCompare(b.person.name));
  }, [services]);
}

/** Open tickets of one agent now. Undefined while nobody is chosen. */
export function useOpenTicketCount(email: string | undefined): number | undefined {
  const services = useServices();
  const count = useAsync(async () => ({
    email, value: email ? await services.tickets.count({ assignedTo: email, statuses: [...OPEN_STATUSES], isLinked: false }) : undefined
  }), [services, email]);
  return count.data?.email === email ? count.data?.value : undefined;
}
