import * as React from 'react';
import {
  availabilityText, DefaultButton, Modal, NumberInput, PeoplePicker, PrimaryButton, SelectInput, Switch, TextInput, useAction
} from '../../components';
import { AGENT_AVAILABILITIES, type AgentAvailability, type AppError, type IAgent, type IPerson } from '../../domain';
import { configurationStrings as strings, format, sharedStrings } from '../../loc';
import { useServices } from '../../shell/context';
import { ItemError } from './parts';

export interface IAgentDialogProps {
  /** Undefined for a new one. */
  agent: IAgent | undefined;
  usualMaximum: number;
  suggestions: IPerson[] | undefined;
  onClose: (isChanged: boolean) => void;
}

export const AgentDialog: React.FC<IAgentDialogProps> = ({ agent, usualMaximum, suggestions, onClose }) => {
  const { configuration, users } = useServices();
  const { run, isBusy } = useAction();
  const [person, setPerson] = React.useState<IPerson | undefined>(agent?.person);
  const [availability, setAvailability] = React.useState<AgentAvailability>(agent?.availability ?? 'Available');
  // 0 means the usual maximum.
  const [maximum, setMaximum] = React.useState<number | undefined>(agent?.maxOpenTickets || undefined);
  const [specializations, setSpecializations] = React.useState((agent?.specializations ?? []).join(', '));
  const [isActive, setIsActive] = React.useState(agent?.isActive ?? true);
  const [isChecked, setIsChecked] = React.useState(false);
  const [error, setError] = React.useState<AppError | undefined>();
  const isMaximumValid = maximum === undefined || maximum >= 1;

  const save = async (): Promise<void> => {
    setIsChecked(true);
    if (!person || !isMaximumValid) {
      return;
    }
    setError(undefined);
    await run(() => configuration.saveAgent({
      id: agent?.id ?? 0, person, availability, isActive, maxOpenTickets: maximum ?? 0,
      specializations: specializations.split(',').map(item => item.trim()).filter(Boolean)
    }, agent), {
      success: strings.agentSaved,
      onSuccess: () => onClose(true),
      onError: failure => {
        setError(failure);
        return true;
      }
    });
  };
  const close = (): void => onClose(error?.code === 'conflict');

  return (
    <Modal title={agent ? strings.editAgent : strings.addAgent} text={agent?.person.name} isOpen onClose={close} isBusy={isBusy} size="small" footer={(
      <>
        <PrimaryButton text={sharedStrings.save} disabled={isBusy} onClick={save} />
        <DefaultButton text={sharedStrings.cancel} disabled={isBusy} onClick={close} />
      </>
    )}>
      <ItemError error={error} ruleTexts={{ duplicate: strings.agentDuplicate }} />
      {!agent && (
        <PeoplePicker label={strings.person} isRequired value={person ? [person] : []} suggestions={suggestions} disabled={isBusy}
          onSearch={text => users.searchPeople(text)} onChange={people => setPerson(people[0])} error={isChecked && !person ? strings.agentPersonRequired : undefined} />
      )}
      <SelectInput<AgentAvailability> label={strings.availability} value={availability} onChange={setAvailability} disabled={isBusy}
        options={AGENT_AVAILABILITIES.map(key => ({ key, text: availabilityText(key) }))} />
      <NumberInput label={strings.maxTickets} hint={format(strings.maxTicketsHint, usualMaximum)} value={maximum} onChange={setMaximum} min={1} disabled={isBusy}
        error={isMaximumValid ? undefined : format(strings.numberFrom, 1)} />
      <TextInput label={strings.specializations} hint={strings.specializationsHint} value={specializations} onChange={setSpecializations} maxLength={250} disabled={isBusy} />
      <Switch label={strings.agentActive} hint={strings.agentActiveHint} checked={isActive} onChange={setIsActive} disabled={isBusy} />
    </Modal>
  );
};
