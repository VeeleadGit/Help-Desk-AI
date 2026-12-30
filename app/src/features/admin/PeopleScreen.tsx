import * as React from 'react';
import {
  AsyncView, Badge, Caption, DefaultButton, EmptyState, formatNumber, Initials, InlineMessage, Page, PeoplePicker, PrimaryButton, Section, Tile,
  useAction, useAsync, useConfirm
} from '../../components';
import { type IPerson, OPEN_STATUSES, type Role } from '../../domain';
import { adminStrings as strings, format, sharedStrings } from '../../loc';
import type { AccessGroup, IGroupMember, IMemberCandidate } from '../../provisioning/contracts';
import { useApp } from '../../shell/context';
import { useRouter } from '../../shell/router';
import styles from './Admin.module.scss';
import { GROUP_LOOKS, GROUPS } from './groups';

/** The picker works with people, who are known by their address. A group has none, so its sign-in name stands in. */
const keyOf = ({ email, login }: IMemberCandidate): string => email || login;

/** `/people`: who may do what. Each role is a SharePoint group; admins are the owners of the site. */
const PeopleScreen: React.FC = () => {
  const { provisioner } = useApp();
  const { location, navigate } = useRouter();
  const chosen = GROUPS.find(group => group === location.query.role) ?? 'agent';
  const members = useAsync(() => provisioner.members.list(), [provisioner]);
  const countOf = (group: AccessGroup): string => {
    const list = members.data?.[group];
    return !list ? '-' : list.some(({ kind }) => kind === 'everyone') ? strings.countAll : formatNumber(list.length);
  };
  return (
    <Page icon="People" title={strings.peopleTitle} subtitle={strings.peopleHint}>
      <div role="group" aria-label={strings.roles} className={styles.roles}>
        {GROUPS.map(group => (
            <button key={group} type="button" aria-pressed={group === chosen} onClick={() => navigate('/people', { query: { role: group }, replace: true })}>
              <Tile icon={GROUP_LOOKS[group][0]} tone={GROUP_LOOKS[group][1]} />
              <span className={styles.roleText}><strong>{strings[`role_${group}`]}</strong><Caption>{strings[`roleText_${group}`]}</Caption></span>
              <b>{countOf(group)}</b>
            </button>
        ))}
      </div>
      <AsyncView state={members}>
        {data => <Group key={chosen} group={chosen} members={data[chosen]} onChanged={members.reload} />}
      </AsyncView>
    </Page>
  );
};
export default PeopleScreen;

const Group: React.FC<{ group: AccessGroup; members: readonly IGroupMember[]; onChanged: () => void }> = ({ group, members, onChanged }) => {
  const { provisioner, services, site, user } = useApp();
  const confirm = useConfirm();
  const { run, isBusy } = useAction();
  const [person, setPerson] = React.useState<IPerson | undefined>();
  const found = React.useRef<Record<string, IMemberCandidate>>({});
  const roleName = strings[`role_${group}`];
  const hasEveryone = members.some(({ kind }) => kind === 'everyone');

  const search = async (text: string): Promise<IPerson[]> => {
    const list = await provisioner.members.search(text);
    list.forEach(item => { found.current[keyOf(item)] = item; });
    return list.map(item => ({ id: 0, name: item.name, email: keyOf(item) }));
  };
  const record = (isAdded: boolean, name: string): Promise<void> => services.audit.record({
    action: isAdded ? 'Config Added' : 'Config Deleted', title: format(strings.auditTitle, roleName), ...(isAdded ? { newValue: name } : { oldValue: name })
  });
  const add = (role: Role): void => {
    const candidate = person && found.current[person.email];
    if (candidate) {
      run(async () => {
        await provisioner.members.add(role, candidate);
        await record(true, candidate.name);
      }, {
        success: format(strings.added, candidate.name, roleName), onSuccess: () => {
          setPerson(undefined);
          services.configuration.refresh();
          onChanged();
        }
      }).catch(() => undefined);
    }
  };
  const addEveryone = async (): Promise<void> => {
    // The whole organisation then reads this site, so nobody should do it with a single click.
    if (await confirm({ title: strings.everyoneTitle, text: strings.everyoneText, confirmText: strings.everyoneConfirm })) {
      await run(async () => {
        await provisioner.addPeople({ requesters: 'everyone', supervisors: [], agents: [] });
        await record(true, strings.everyone);
      }, { success: strings.everyoneDone, onSuccess: onChanged });
    }
  };
  const remove = async (role: Role, member: IGroupMember): Promise<void> => {
    const name = member.kind === 'everyone' ? strings.everyone : member.name;
    const open = role === 'agent' && member.email
      ? (await services.tickets.query({ assignedTo: member.email, statuses: [...OPEN_STATUSES], isLinked: false, pageSize: 50 }).catch(() => undefined))?.items.length ?? 0 : 0;
    const isSure = await confirm({
      title: format(strings.removeTitle, name, roleName), confirmText: strings.remove, isDanger: true,
      text: (
        <>
          <p>{member.kind === 'everyone' ? strings.removeEveryone : strings.removeText}</p>
          {open > 0 && <p><strong>{format(open === 1 ? strings.removeOpenOne : strings.removeOpen, name, open)}</strong></p>}
          {member.email && member.email.toLowerCase() === user.person.email.toLowerCase() && <p>{strings.removeSelf}</p>}
        </>
      )
    });
    if (isSure) {
      await run(async () => {
        await provisioner.members.remove(role, member);
        await record(false, name);
      }, {
        success: format(strings.removed, name, roleName), ruleTexts: { lastSupervisor: strings.lastSupervisor }, onSuccess: () => {
          services.configuration.refresh();
          onChanged();
        }
      });
    }
  };

  return (
    <Section icon={GROUP_LOOKS[group][0]} tone={GROUP_LOOKS[group][1]} title={roleName} subtitle={`${strings[`roleText_${group}`]}. ${format(strings.groupName, strings[`group_${group}`])}`} commands={group === 'requester' && !hasEveryone && (
      <DefaultButton text={strings.everyoneButton} disabled={isBusy} onClick={addEveryone} />
    )}>
      {group === 'admin' ? (
        <p className={styles.note}>{strings.adminNote} <a className={styles.link} href={`${site.siteUrl}/_layouts/15/groups.aspx`} target="_blank" rel="noopener noreferrer" data-interception="off">{strings.openGroups} {sharedStrings.opensInNewTab}</a></p>
      ) : (
        <form className={styles.add} onSubmit={event => {
          event.preventDefault();
          add(group);
        }}>
          <PeoplePicker label={strings.find} value={person ? [person] : []} onChange={people => setPerson(people[0])} onSearch={search} disabled={isBusy} />
          <PrimaryButton type="submit" iconProps={{ iconName: 'Add' }} text={sharedStrings.add} disabled={isBusy || !person} />
        </form>
      )}
      {group === 'requester' && hasEveryone && <InlineMessage kind="info">{strings.everyoneNow}</InlineMessage>}
      {members.length === 0 ? <EmptyState icon="People" title={strings.nobody} text={strings.nobodyHint} /> : (
        <ul className={styles.members} aria-label={roleName}>
          {members.map(member => (
            <li key={member.id}>
              {member.kind === 'person' ? <Initials name={member.name} /> : <Tile icon={member.kind === 'everyone' ? 'Globe' : 'People'} tone="info" />}
              <div>
                <strong>{member.kind === 'everyone' ? strings.everyone : member.name}</strong>
                <Caption>{member.email || '-'}</Caption>
                {member.kind !== 'person' && <Badge tone="info">{strings[`kind_${member.kind}`]}</Badge>}
              </div>
              {group !== 'admin' && (
                <button type="button" className={styles.remove} disabled={isBusy} aria-label={format(strings.removeName, member.name)} onClick={() => { remove(group, member).catch(() => undefined); }}>{strings.remove}</button>
              )}
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
};
