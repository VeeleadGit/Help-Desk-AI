import * as React from 'react';
import { availabilityText, ErrorMessage, InlineMessage, Loading, SelectInput } from '../../components';
import type { IAgent, IPerson } from '../../domain';
import { format, ticketDetailStrings as strings } from '../../loc';
import { sameEmail } from '../../rules';
import { useAgents, useOpenTicketCount } from './useAgents';

/** Choice of an agent, with a warning for absent people and full workloads. The maximum never stops the assignment. */
export const AgentSelect: React.FC<{
  value: IPerson | undefined;
  onChange: (agent: IPerson) => void;
  /** Left out, for example the present agent. */
  exclude?: IPerson;
  disabled?: boolean;
}> = ({ value, onChange, exclude, disabled }) => {
  const agents = useAgents();
  const choices = (agents.data ?? []).filter(agent => !sameEmail(agent.person.email, exclude?.email));
  const chosen = choices.find(agent => sameEmail(agent.person.email, value?.email));
  if (!agents.data) {
    return agents.error ? <ErrorMessage error={agents.error} onRetry={agents.reload} /> : <Loading />;
  }
  if (choices.length === 0) {
    return <InlineMessage kind="info">{strings.assignNobody}</InlineMessage>;
  }
  return (
    <>
      <SelectInput<string> label={strings.assignAgent} isRequired placeholder={strings.assignPlaceholder} value={chosen?.person.email} disabled={disabled}
        options={choices.map(agent => ({ key: agent.person.email, text: format(strings.assignOption, agent.person.name, availabilityText(agent.availability)) }))}
        onChange={email => {
          const agent = choices.find(item => item.person.email === email);
          if (agent) {
            onChange(agent.person);
          }
        }} />
      <div aria-live="polite">{chosen && <Workload agent={chosen} />}</div>
    </>
  );
};

const Workload: React.FC<{ agent: IAgent }> = ({ agent }) => {
  const open = useOpenTicketCount(agent.person.email);
  return (
    <>
      {agent.availability !== 'Available' && (
        <InlineMessage kind="warning">{format(strings.assignUnavailable, agent.person.name, availabilityText(agent.availability))}</InlineMessage>
      )}
      {open !== undefined && (open >= agent.maxOpenTickets && agent.maxOpenTickets > 0
        ? <InlineMessage kind="warning">{format(strings.assignFull, agent.person.name, open, agent.maxOpenTickets)}</InlineMessage>
        : <p>{format(strings.assignLoad, open, agent.maxOpenTickets)}</p>)}
    </>
  );
};
