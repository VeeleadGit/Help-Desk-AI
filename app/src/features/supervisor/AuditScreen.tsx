import { Icon } from '@fluentui/react';
import * as React from 'react';
import {
  ActivityList, AsyncView, CardGrid, DefaultButton, EmptyState, formatNumber, type IActivity, Initials, ListToolbar, Page, Paging, PeoplePicker, Section, SelectInput, StatCard,
  statusText, Surface, TextInput, useAsync, useDebounced, usePagedList
} from '../../components';
import { type AuditAction, type IAuditEntry, type IAuditQuery, type IPerson, MAX_PAGE_SIZE } from '../../domain';
import { configurationStrings, format, sharedStrings, supervisorStrings as text } from '../../loc';
import { isStoredSetting, refNumber, settingChanges } from '../../rules';
import { useServices } from '../../shell/context';
import { FROM_AUDIT, ViewContext } from '../../shell/menu';
import { RouteLink } from '../../shell/router';
import { WayBack } from '../../shell/wayBack';
import { auditValueText, iconOf, rememberAudit } from '../ticketDetail';
import { PeriodFilter, RefreshButton } from './PeriodFilter';
import type { PeriodKey } from './periods';
import styles from './Supervisor.module.scss';
import { auditActionsOf, auditActionText, type AuditSource } from './texts';
import { useExport } from './useExport';
import { usePeriod, useQueryFilters } from './useFilters';

const PERIODS: readonly PeriodKey[] = ['today', 'last7Days', 'thisMonth', 'lastMonth', 'last30Days', 'last12Months', 'all', 'custom'];
const SOURCES: readonly { key: AuditSource; text: () => string }[] = [
  { key: 'tickets', text: () => text.auditTickets },
  { key: 'knowledge', text: () => text.auditKnowledge },
  { key: 'configuration', text: () => text.auditConfiguration }
];

/** "HD-12" or "12" as 12; `null` for a text that is not a ticket number. */
export function parseTicketNumber(value: string): number | null | undefined {
  const entered = value.trim();
  if (!entered) {
    return undefined;
  }
  const match = /^(?:HD-?|#)?\s*(\d{1,9})$/i.exec(entered);
  return match ? Number(match[1]) : null;
}

const AuditScreen: React.FC = () => {
  const { audit, configuration, users } = useServices();
  const isAdminView = React.useContext(ViewContext) === 'admin';
  const [query, setQuery] = useQueryFilters();
  const period = usePeriod(PERIODS, query.ticket ? 'all' : 'last30Days');
  const exporting = useExport();
  const [person, setPerson] = React.useState<IPerson | undefined>();
  const [search, setSearch] = React.useState('');
  const settledSearch = useDebounced(search.trim());
  const [number, setNumber] = React.useState(query.ticket ?? '');
  const settledNumber = useDebounced(number);
  const ticketId = parseTicketNumber(settledNumber);

  const source = SOURCES.find(({ key }) => key === query.source)?.key;
  const possible = auditActionsOf(source, audit.configActions);
  const action = possible.find(item => item === query.action);

  const buildQuery = async (): Promise<IAuditQuery> => ({
    range: await period.resolve(),
    actions: action ? [action] : source ? possible : undefined,
    ticketId: ticketId ?? undefined,
    byEmail: person?.email,
    text: settledSearch || undefined
  });
  const list = usePagedList(async request => audit.query({ ...(await buildQuery()), ...request }),
    [audit, period.id, source, action, ticketId, person?.email, settledSearch]);
  const figures = useAsync(async () => (await audit.query({ ...(await buildQuery()), pageSize: MAX_PAGE_SIZE })).items,
    [audit, period.id, source, action, ticketId, person?.email, settledSearch]);
  React.useEffect(() => rememberAudit(query as Record<string, string>), [query]);
  const agents = useAsync(() => configuration.listAgents(true), [configuration]);
  const isFiltered = !!(source || action || ticketId || person || settledSearch);

  return (
    <Page icon={isAdminView ? 'History' : undefined} title={text.auditTitle} subtitle={text.auditHint}
      back={isAdminView ? undefined : <WayBack usual={{ to: '/configuration' }} />} commands={
      <>
        <RefreshButton onClick={list.reload} disabled={list.isLoading} />
        <DefaultButton iconProps={{ iconName: 'Download' }} text={sharedStrings.exportCsv} disabled={exporting.isBusy || list.items.length === 0}
          onClick={() => exporting.run('audit-log.csv', async () => audit.exportCsv(await buildQuery()))} />
      </>
    }>
      {!!figures.data?.length && <Figures entries={figures.data} configActions={audit.configActions} />}
      <div className={styles.log}>
      <Surface>
      <ListToolbar label={text.filters} count={[source, action, person, number.trim()].filter(Boolean).length} extra={<PeriodFilter period={period} />}
        onClear={isFiltered ? () => {
          setPerson(undefined);
          setSearch('');
          setNumber('');
          setQuery({ source: undefined, action: undefined, ticket: undefined });
        } : undefined}
        search={<TextInput type="search" label={text.auditSearch} placeholder={text.auditSearch} value={search} onChange={setSearch} />}>
        <SelectInput<AuditSource | ''> label={text.auditSource} value={source ?? ''} onChange={key => setQuery({ source: key || undefined, action: undefined })}
          options={[{ key: '', text: text.auditAll }, ...SOURCES.map(item => ({ key: item.key, text: item.text() }))]} />
        <SelectInput<AuditAction | ''> label={text.auditAction} value={action ?? ''} onChange={key => setQuery({ action: key || undefined })}
          options={[{ key: '', text: text.auditAllActions }, ...possible.map(key => ({ key, text: auditActionText(key) }))]} />
        <PeoplePicker label={text.auditPerson} value={person ? [person] : []} onChange={people => setPerson(people[0])} onSearch={value => users.searchPeople(value)}
          suggestions={agents.data?.map(agent => agent.person)} />
        <TextInput label={text.auditTicket} value={number} onChange={setNumber} error={ticketId === null ? text.auditTicketInvalid : undefined} />
      </ListToolbar>
      <AsyncView state={list} isEmpty={() => list.items.length === 0} empty={isFiltered
        ? <EmptyState icon="Search" title={text.noMatch} text={text.noMatchHint} />
        : <EmptyState icon="History" title={text.auditNone} />}>
        {() => <ActivityList isByDay label={text.auditTitle} items={list.items.map(toActivity)} />}
      </AsyncView>
      <Paging label={text.auditTitle} count={list.items.length} isLoading={list.isLoading} paging={list} />
      </Surface>
      {!!figures.data?.length && (
        <div role="group" aria-label={text.auditSummary} className={styles.logSide}>
          <Section icon="People" title={text.auditByPerson}>
            <ul className={styles.top}>
              {countBy(figures.data, entry => entry.by.email || entry.by.name).slice(0, TOP).map(({ key, count, first }) => (
                <li key={key}>
                  <button type="button" aria-pressed={person?.email === first.by.email} onClick={() => setPerson(person?.email === first.by.email ? undefined : first.by)}>
                    <Initials name={first.by.name} /><span>{first.by.name}</span><b>{formatNumber(count)}</b>
                  </button>
                </li>
              ))}
            </ul>
          </Section>
          <Section icon="BarChartVertical" tone="info" title={text.auditByAction}>
            <ul className={styles.top}>
              {countBy(figures.data, entry => entry.action).slice(0, TOP).map(({ key, count, first }) => (
                <li key={key}>
                  <button type="button" aria-pressed={action === first.action} onClick={() => setQuery({ action: action === first.action ? undefined : first.action })}>
                    <Icon iconName={iconOf(first.action)} aria-hidden /><span>{auditActionText(first.action)}</span><b>{formatNumber(count)}</b>
                  </button>
                </li>
              ))}
            </ul>
          </Section>
        </div>
      )}
      </div>
    </Page>
  );
};
export default AuditScreen;

/** People and actions shown beside the log. */
const TOP = 6;
/** Most frequent first. */
function countBy(entries: readonly IAuditEntry[], keyOf: (entry: IAuditEntry) => string): { key: string; count: number; first: IAuditEntry }[] {
  const groups = new Map<string, { key: string; count: number; first: IAuditEntry }>();
  entries.forEach(entry => {
    const key = keyOf(entry);
    const group = groups.get(key);
    if (group) {
      group.count++;
    } else {
      groups.set(key, { key, count: 1, first: entry });
    }
  });
  return [...groups.values()].sort((a, b) => b.count - a.count);
}

/** The chosen entries in numbers. Only the newest are read, and the line below the numbers says so. */
const Figures: React.FC<{ entries: readonly IAuditEntry[]; configActions: readonly AuditAction[] }> = ({ entries, configActions }) => {
  const isCut = entries.length >= MAX_PAGE_SIZE;
  const tickets = new Set(entries.filter(({ ticketId }) => ticketId).map(({ ticketId }) => ticketId)).size;
  return (
    <CardGrid isCompact>
      <StatCard icon="History" label={text.auditEntries} value={isCut ? `${formatNumber(entries.length)}+` : entries.length} hint={isCut ? format(text.auditNewest, entries.length) : text.auditInPeriod} />
      <StatCard icon="People" tone="info" label={text.auditUsers} value={countBy(entries, ({ by }) => by.email || by.name).length} hint={text.auditUsersHint} />
      <StatCard icon="Ticket" tone="success" label={text.auditTicketsChanged} value={tickets} hint={text.auditTicketsHint} />
      <StatCard icon="Settings" tone="warning" label={text.auditSettings} value={entries.filter(entry => configActions.indexOf(entry.action) >= 0).length} hint={text.auditSettingsHint} />
    </CardGrid>
  );
};

/** The stored title starts with the action, which is shown before it. */
const subjectOf = ({ action, title }: IAuditEntry): string => title.replace(`${action}: `, '').replace(/^(.*: )?([a-zA-Z_]+)$/, (whole, area: string | undefined, key: string) => {
  // Settings are stored under short keys, such as "sla_config".
  const name = action === 'Config Updated' ? configurationStrings[`setting_${key}` as keyof typeof configurationStrings] as string | undefined : undefined;
  return name ? `${area ?? ''}${name}` : whole;
});

const DAY = 24 * 60 * 60 * 1000;
/** A part of a setting in words. */
function settingText(name: string, value: unknown): string {
  if (value === undefined || value === null || value === '' || (Array.isArray(value) && value.length === 0)) {
    return sharedStrings.none;
  }
  if (typeof value === 'boolean') {
    return value ? sharedStrings.yes : sharedStrings.no;
  }
  if (Array.isArray(value)) {
    // January 4, 1970 was a Sunday, the day with the number 0.
    const weekday = (day: number): string => new Date((3 + day) * DAY).toLocaleDateString('en-US', { weekday: 'short', timeZone: 'UTC' });
    return value.map(item => name === 'Working days' ? weekday(Number(item)) : typeof item === 'object' ? String((item as { name?: string }).name ?? '') : String(item)).filter(Boolean).join(', ');
  }
  return String(value);
}

/** The old and the new value in words. A setting shows only what is different, and nothing when it was stored too long to be read. */
function valuesOf({ oldValue, newValue, details }: Pick<IAuditEntry, 'oldValue' | 'newValue'> & { details?: string }): { from?: string; to?: string } {
  if (!isStoredSetting(oldValue) && !isStoredSetting(newValue)) {
    return { from: oldValue ? auditValueText(oldValue) : undefined, to: newValue ? auditValueText(newValue) : undefined };
  }
  // Long values are kept in full in the details, one on each line.
  const stored = (details ?? '').split('\n').filter(isStoredSetting);
  const changes = settingChanges(oldValue, newValue) ?? (stored.length === 2 ? settingChanges(stored[0], stored[1]) : undefined);
  const textOf = (side: 'from' | 'to'): string | undefined =>
    changes?.map(change => `${change.name}: ${settingText(change.name, change[side])}`).join('; ') || undefined;
  return { from: textOf('from'), to: textOf('to') };
}

/** One entry for the timeline. The details are left out where they only repeat the change. */
function toActivity(entry: IAuditEntry): IActivity {
  const { from, to } = valuesOf(entry);
  const details = entry.details ? detailsText(entry.details.split('\n').filter(line => !isStoredSetting(line)).join('\n')) : '';
  const isRepeated = !!to && details.indexOf(to) >= 0 && (!from || details.indexOf(from) >= 0);
  return {
    key: entry.id, icon: iconOf(entry.action), tone: /delete|spam|escalat|reject/i.test(entry.action) ? 'danger' : /resolv|clos|approv/i.test(entry.action) ? 'success' : 'marker',
    title: auditActionText(entry.action), subject: <Item entry={entry} />, from, to: to ?? (from ? text.auditRemovedShort : undefined), text: isRepeated || details === auditActionText(entry.action) || details === subjectOf(entry) ? undefined : details || undefined, who: entry.by.name, at: entry.at
  };
}

const Item: React.FC<{ entry: IAuditEntry }> = ({ entry }) => {
  const name = entry.ticketId ? refNumber(entry.ticketId) : subjectOf(entry);
  return entry.ticketId
    ? <RouteLink to={`/tickets/${entry.ticketId}`} query={{ from: FROM_AUDIT }} className={styles.link}>{name}</RouteLink> : <>{name}</>;
};

/** Stored sentences contain the codes of the states, for example "Status changed from Assigned to InProgress. New toner". */
const detailsText = (details: string): string => details
  // The change itself is shown with the names of the states; only what was written about it is left.
  .replace(/^Status changed from \w+ to \w+\.\s*/, '')
  .replace(/\bInProgress\b/g, statusText('InProgress'));

export function changeText(entry: Pick<IAuditEntry, 'oldValue' | 'newValue'> & { details?: string }): string {
  const { from, to } = valuesOf(entry);
  if (from && to) {
    return format(text.auditFromTo, from, to);
  }
  return to ? format(text.auditNew, to) : from ? format(text.auditRemoved, from) : '-';
}
