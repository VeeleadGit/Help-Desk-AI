import * as React from 'react';
import {
  AsyncView, availabilityText, Badge, DataTable, EmptyState, IconButton, Initials, InlineMessage, ItemCard, ItemCards, PrimaryButton, RowMenu, Section, useAction, useAsync, useConfirm
} from '../../components';
import type { IAgent, ICategory, IPerson, ISubCategory } from '../../domain';
import { configurationStrings as strings, format, sharedStrings } from '../../loc';
import { isAvailable, sameEmail } from '../../rules';
import { useServices } from '../../shell/context';
import { AgentDialog } from './AgentDialog';
import styles from './Configuration.module.scss';
import { MappingDialog } from './MappingDialog';
import { ActiveBadge } from './parts';

interface IData {
  agents: IAgent[];
  categories: ICategory[];
  subCategories: ISubCategory[];
  /** Direct members of HD-Agents; undefined when the group may not be read. */
  members: IPerson[] | undefined;
  usualMaximum: number;
}

/** The people who receive tickets, and who receives which. */
export const AgentsTab: React.FC = () => {
  const { configuration, users } = useServices();
  const confirm = useConfirm();
  const { run, isBusy } = useAction();
  const state = useAsync<IData>(async () => {
    const [agents, categories, subCategories, members, settings] = await Promise.all([
      configuration.listAgents(true), configuration.listCategories(true), configuration.listSubCategories(undefined, true),
      // A supervisor may be unable to read the group. The screen then leaves the hint out.
      users.listRoleMembers('agent').catch(() => undefined), configuration.get('auto_assignment')
    ]);
    return { agents, categories, subCategories, members, usualMaximum: settings.maxTicketsPerAgent };
  }, [configuration, users]);
  const [edited, setEdited] = React.useState<IAgent | 'new' | undefined>();
  const [mapped, setMapped] = React.useState<ICategory | undefined>();

  const remove = async (agent: IAgent): Promise<void> => {
    const isSure = await confirm({
      title: format(strings.agentDeleteTitle, agent.person.name), text: strings.agentDeleteText, confirmText: sharedStrings.delete, isDanger: true
    });
    if (isSure) {
      await run(() => configuration.deleteAgent(agent.id), {
        success: strings.agentDeleted, onSuccess: state.reload, ruleTexts: { inUse: strings.agentInUse }
      });
    }
  };
  /** Closes a dialog and reads the lists again when they changed, also when somebody else changed them. */
  const finish = (isChanged: boolean): void => {
    setEdited(undefined);
    setMapped(undefined);
    if (isChanged) {
      state.reload();
    }
  };

  return (
    <AsyncView state={state}>
      {({ agents, categories, subCategories, members, usualMaximum }) => {
        const isMissing = (agent: IAgent): boolean => agent.isActive && !!members && !members.some(person => sameEmail(person.email, agent.person.email));
        const rosterEntry = (person: IPerson): IAgent | undefined => agents.find(agent => sameEmail(agent.person.email, person.email));
        return (
          <>
            <Section title={strings.people} commands={(
              <PrimaryButton iconProps={{ iconName: 'AddFriend' }} text={strings.addAgent} onClick={() => setEdited('new')} />
            )}>
              <p className={styles.hint}>{strings.peopleHint}</p>
              {agents.some(isMissing) && <InlineMessage kind="warning">{strings.notInGroupText}</InlineMessage>}
              {agents.length === 0 ? <EmptyState text={strings.peopleEmpty} icon="People" /> : (
                <ItemCards label={strings.people}>
                  {agents.map(item => (
                    <ItemCard key={item.id} title={item.person.name} picture={<Initials name={item.person.name} />} tags={item.specializations}
                      state={
                        <>
                          {item.isActive ? <Badge tone={item.availability === 'Available' ? 'success' : 'warning'}>{availabilityText(item.availability)}</Badge> : <ActiveBadge isActive={false} />}
                          {isMissing(item) && <> <Badge tone="warning">{strings.notInGroup}</Badge></>}
                        </>
                      }
                      menu={<RowMenu name={item.person.name} disabled={isBusy} items={[
                        { key: 'edit', text: strings.edit, iconProps: { iconName: 'Edit' }, onClick: () => setEdited(item) },
                        { key: 'delete', text: sharedStrings.delete, iconProps: { iconName: 'Delete' }, onClick: () => {
                          remove(item).catch(() => undefined);
                        } }
                      ]} />}
                      text={item.specializations.length === 0 ? strings.specializationsNone : undefined}
                      foot={<><span>{strings.maxTickets}</span><strong>{item.maxOpenTickets || format(strings.maxTicketsUsual, usualMaximum)}</strong></>} />
                  ))}
                </ItemCards>
              )}
            </Section>
            <Section title={strings.mapping}>
              <p className={styles.hint}>{strings.mappingHint}</p>
              <DataTable<ICategory>
                label={strings.mapping}
                items={categories.filter(item => item.isActive || item.agents.length > 0)}
                getKey={item => item.id}
                empty={<EmptyState text={strings.categoriesEmpty} icon="Tag" />}
                columns={[
                  {
                    key: 'category', header: strings.categoryName,
                    render: item => <div className={styles.name}>{item.name} {!item.isActive && <ActiveBadge isActive={false} />}</div>
                  },
                  {
                    key: 'agents', header: strings.mappingAgents, render: item => (item.agents.length === 0
                      ? <Badge tone="warning">{strings.mappingNone}</Badge>
                      : (
                        <ol className={styles.plainList}>
                          {item.agents.map(entry => (
                            <li key={`${entry.rowId}-${entry.agent.email}`}>
                              {entry.agent.name}
                              {describeState(rosterEntry(entry.agent))}
                              <span className={styles.subtle}>{describeAreas(entry.subCategoryIds, subCategories)}</span>
                            </li>
                          ))}
                        </ol>
                      ))
                  },
                  {
                    key: 'actions', header: strings.actions, render: item => (
                      <div className={styles.rowActions}>
                        <IconButton iconProps={{ iconName: 'Edit' }} ariaLabel={format(strings.mappingEdit, item.name)} onClick={() => setMapped(item)} />
                      </div>
                    )
                  }
                ]}
              />
            </Section>
            {edited && <AgentDialog agent={edited === 'new' ? undefined : edited} usualMaximum={usualMaximum} suggestions={members} onClose={finish} />}
            {mapped && (
              <MappingDialog category={mapped} agents={agents.filter(agent => agent.isActive)} subCategories={subCategories.filter(item => item.categoryId === mapped.id)}
                onClose={finish} />
            )}
          </>
        );
      }}
    </AsyncView>
  );
};

/** Why this person receives no new tickets at the moment. Nothing for somebody who does. */
function describeState(agent: IAgent | undefined): React.ReactNode {
  if (!agent || isAvailable(agent)) {
    return null;
  }
  return <> <Badge tone="warning">{agent.isActive ? availabilityText(agent.availability) : strings.inactive}</Badge></>;
}

export function describeAreas(ids: number[], subCategories: ISubCategory[]): string {
  return ids.length === 0 ? strings.mappingAll : ids.map(id => subCategories.find(item => item.id === id)?.name ?? `#${id}`).join(', ');
}
