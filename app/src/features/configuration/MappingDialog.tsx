import * as React from 'react';
import { DefaultButton, IconButton, InlineMessage, Modal, MultiSelectInput, PrimaryButton, SelectInput, useAction } from '../../components';
import type { AppError, IAgent, ICategory, ICategoryAgent, ISubCategory } from '../../domain';
import { configurationStrings as strings, format, sharedStrings } from '../../loc';
import { repeatedAgents } from '../../rules';
import { useServices } from '../../shell/context';
import styles from './Configuration.module.scss';
import { moveEntry } from './model';
import { ItemError } from './parts';

export interface IMappingDialogProps {
  category: ICategory;
  /** Active agents, to choose from. */
  agents: IAgent[];
  /** All sub-categories of this category. */
  subCategories: ISubCategory[];
  onClose: (isChanged: boolean) => void;
}

/** Agents of one category: who, in which order, and for which sub-categories. The order in the list is the turn. */
export const MappingDialog: React.FC<IMappingDialogProps> = ({ category, agents, subCategories, onClose }) => {
  const { configuration } = useServices();
  const { run, isBusy } = useAction();
  const [entries, setEntries] = React.useState<ICategoryAgent[]>(category.agents);
  const [error, setError] = React.useState<AppError | undefined>();
  const isRepeated = repeatedAgents(entries).length > 0;
  const change = (index: number, subCategoryIds: number[]): void =>
    setEntries(entries.map((entry, position) => (position === index ? { ...entry, subCategoryIds } : entry)));

  const save = async (): Promise<void> => {
    setError(undefined);
    await run(() => configuration.saveCategory({ ...category, agents: entries.map((entry, index) => ({ ...entry, stage: index + 1 })) }, category), {
      success: strings.mappingSaved,
      onSuccess: () => onClose(true),
      onError: failure => {
        setError(failure);
        return true;
      }
    });
  };
  const close = (): void => onClose(error?.code === 'conflict');

  return (
    <Modal title={format(strings.mappingTitle, category.name)} text={strings.mappingHint} isOpen onClose={close} isBusy={isBusy} footer={(
      <>
        <PrimaryButton text={sharedStrings.save} disabled={isBusy || isRepeated} onClick={save} />
        <DefaultButton text={sharedStrings.cancel} disabled={isBusy} onClick={close} />
      </>
    )}>
      <ItemError error={error} />
      {isRepeated && <InlineMessage kind="error">{sharedStrings.rule_repeatedAgent}</InlineMessage>}
      {entries.length === 0 ? <InlineMessage kind="warning">{strings.mappingEmpty}</InlineMessage> : (
        <ol className={styles.agents}>
          {entries.map((entry, index) => {
            const { name } = entry.agent;
            return (
              <li key={`${entry.rowId}-${entry.agent.email}-${index}`}>
                <span className={styles.name}>{index + 1}. {name}</span>
                <span className={styles.rowActions}>
                  <IconButton iconProps={{ iconName: 'Up' }} ariaLabel={format(strings.moveUp, name)} disabled={isBusy || index === 0}
                    onClick={() => setEntries(moveEntry(entries, index, -1))} />
                  <IconButton iconProps={{ iconName: 'Down' }} ariaLabel={format(strings.moveDown, name)} disabled={isBusy || index === entries.length - 1}
                    onClick={() => setEntries(moveEntry(entries, index, 1))} />
                  <IconButton iconProps={{ iconName: 'Cancel' }} ariaLabel={format(strings.mappingRemove, name)} disabled={isBusy}
                    onClick={() => setEntries(entries.filter((_entry, position) => position !== index))} />
                </span>
                {subCategories.length > 0 && (
                  <MultiSelectInput<number> label={format(strings.mappingAreas, name)} placeholder={strings.mappingAll} values={entry.subCategoryIds} disabled={isBusy}
                    // An inactive one stays visible while it is chosen, so that it can be removed.
                    options={subCategories.filter(item => item.isActive || entry.subCategoryIds.indexOf(item.id) >= 0).map(item => ({ key: item.id, text: item.name }))}
                    onChange={ids => change(index, ids)} />
                )}
              </li>
            );
          })}
        </ol>
      )}
      {agents.length > 0 && (
        // A new key after each choice, so that the field is empty again.
        <SelectInput<string> key={entries.length} label={strings.mappingAdd} placeholder={strings.mappingAddPlaceholder} value={undefined} disabled={isBusy}
          options={agents.map(agent => ({ key: agent.person.email, text: agent.person.name }))}
          onChange={email => {
            const agent = agents.find(item => item.person.email === email);
            if (agent) {
              setEntries([...entries, { rowId: 0, agent: agent.person, stage: entries.length + 1, subCategoryIds: [] }]);
            }
          }} />
      )}
    </Modal>
  );
};
