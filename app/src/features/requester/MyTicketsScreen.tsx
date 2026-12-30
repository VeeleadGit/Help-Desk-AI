import * as React from 'react';
import { SOURCE_CHANNELS, TICKET_PRIORITIES } from '../../domain';
import {
  channelText, Chips, EmptyState, type IOption, ListToolbar, Page, PrimaryButton, priorityText, SelectInput, statusText, Surface, Switch,
  TextInput, useDebounced, usePagedList
} from '../../components';
import { format, requesterStrings, sharedStrings } from '../../loc';
import { useApp } from '../../shell/context';
import { useRouter } from '../../shell/router';
import { loadTickets } from './loadTickets';
import { SINGLE_STATUSES, CREATED_FILTERS, type CreatedFilter, hasFilters, type ITicketFilters, readFilters, type StatusFilter, writeFilters } from './ticketFilters';
import { TicketTable } from './TicketTable';
import { usePins } from './usePins';

const ALL = 'all';
/** The parts of the list that most people need. Single statuses are among the other filters. */
type Part = typeof ALL | 'open' | 'finished' | 'other';
const withAll = <K extends string>(options: IOption<K>[]): IOption<K | typeof ALL>[] => [{ key: ALL, text: sharedStrings.all }, ...options];
const orAll = <K extends string>(value: K | typeof ALL): K | undefined => (value === ALL ? undefined : value);

/** All tickets of the requester with filters, sorting, pins and paging. */
const MyTicketsScreen: React.FC = () => {
  const { services } = useApp();
  const { location, navigate } = useRouter();
  const filters = readFilters(location.query);
  const change = (next: Partial<ITicketFilters>): void =>
    navigate('/tickets', { query: writeFilters({ ...filters, ...next }), replace: true });

  const [text, setText] = useSearchText(filters.text, value => change({ text: value }));
  const pins = usePins();
  const filterKey = JSON.stringify(writeFilters(filters));
  const list = usePagedList(
    request => (pins.ids ? loadTickets(services, filters, pins.ids, request) : new Promise<never>(() => undefined)),
    [services, filterKey, pins.ids?.join()]
  );
  const isFiltered = hasFilters(filters);
  const clear = (): void => {
    setText('');
    navigate('/tickets', { replace: true });
  };
  const extra = [filters.status && filters.status !== 'open' && filters.status !== 'finished', filters.priority, filters.created, filters.channel, filters.onlyPinned].filter(Boolean).length;
  const part: Part = !filters.status ? ALL : filters.status === 'open' || filters.status === 'finished' ? filters.status : 'other';
  const newTicket = <PrimaryButton iconProps={{ iconName: 'Add' }} text={requesterStrings.newTicket} onClick={() => navigate('/tickets/new')} />;

  const statusOptions: IOption<StatusFilter>[] = [
    { key: 'open', text: requesterStrings.statusOpen },
    { key: 'finished', text: requesterStrings.statusFinished },
    { key: 'resolvedThisMonth', text: requesterStrings.statusResolvedThisMonth },
    ...SINGLE_STATUSES.map(status => ({ key: status, text: statusText(status) }))
  ];

  return (
    <Page title={requesterStrings.myTickets} subtitle={requesterStrings.listSubtitle} commands={newTicket}>
      <Surface>
        <Chips<Part> label={requesterStrings.filterStatus} value={part} onChange={key => change({ status: key === 'open' || key === 'finished' ? key : undefined })} options={[
          { key: ALL, text: sharedStrings.all }, { key: 'open', text: requesterStrings.statusOpen },
          { key: 'finished', text: requesterStrings.statusFinished }
        ]} />
        <ListToolbar label={requesterStrings.filters} count={extra} onClear={isFiltered ? clear : undefined}
          search={<TextInput label={requesterStrings.filterSearch} type="search" placeholder={requesterStrings.filterSearchHint} value={text} onChange={setText} maxLength={200} />}>
            <SelectInput label={requesterStrings.filterStatus} value={filters.status ?? ALL} options={withAll(statusOptions)}
              onChange={value => change({ status: orAll(value) })} />
            <SelectInput label={requesterStrings.filterPriority} value={filters.priority ?? ALL}
              options={withAll(TICKET_PRIORITIES.map(key => ({ key, text: priorityText(key) })))} onChange={value => change({ priority: orAll(value) })} />
            <SelectInput label={requesterStrings.filterCreated} value={filters.created ?? ALL}
              options={withAll(CREATED_FILTERS.map(key => ({ key, text: createdText(key) })))} onChange={value => change({ created: orAll(value) })} />
            <SelectInput label={requesterStrings.filterChannel} value={filters.channel ?? ALL}
              options={withAll(SOURCE_CHANNELS.map(key => ({ key, text: channelText(key) })))} onChange={value => change({ channel: orAll(value) })} />
            <Switch label={requesterStrings.filterPinned} checked={filters.onlyPinned} onChange={onlyPinned => change({ onlyPinned })} />
        </ListToolbar>
        <TicketTable label={requesterStrings.listMine} rows={list.items} pins={pins} isLoading={list.isLoading} error={list.error} onRetry={list.reload}
          paging={list} sort={{ key: filters.sortBy, descending: filters.sortDescending }}
          onSort={(sortBy, sortDescending) => change({ sortBy, sortDescending })}
          empty={isFiltered
            ? <EmptyState icon="Search" title={requesterStrings.noMatches} text={requesterStrings.noMatchesHint} />
            : <EmptyState icon="Ticket" title={requesterStrings.noTickets} text={requesterStrings.noTicketsHint} />} />
      </Surface>
    </Page>
  );
};
export default MyTicketsScreen;

function createdText(filter: CreatedFilter): string {
  return filter === 'today' ? requesterStrings.createdToday : format(requesterStrings.createdDays, filter);
}

/** Text of the search box. It goes into the address after a short pause, and follows the address when that changes elsewhere. */
function useSearchText(current: string, write: (text: string) => void): [string, (text: string) => void] {
  const [text, setText] = React.useState(current);
  const written = React.useRef(current);
  const settled = useDebounced(text);
  React.useEffect(() => {
    if (settled.trim() !== written.current.trim()) {
      written.current = settled;
      write(settled);
    }
    // Only a pause in typing writes.
  }, [settled]);
  React.useEffect(() => {
    if (current.trim() !== written.current.trim()) {
      written.current = current;
      setText(current);
    }
  }, [current]);
  return [text, setText];
}
