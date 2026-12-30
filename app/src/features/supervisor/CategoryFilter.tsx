import * as React from 'react';
import { priorityText, SelectInput, useAsync } from '../../components';
import { TICKET_PRIORITIES, type TicketPriority } from '../../domain';
import { supervisorStrings as text } from '../../loc';
import type { IConfigurationService } from '../../services/contracts';
import { useServices } from '../../shell/context';

/** Category ID from the address, as in the ticket list. */
export function toCategoryId(value: string | undefined): number | undefined {
  return /^[1-9]\d*$/.test(value ?? '') ? Number(value) : undefined;
}

/** Reports filter by name. An ID that no longer exists is ignored, like every unknown value in the address. */
export async function categoryNameOf(configuration: IConfigurationService, id: number | undefined): Promise<string | undefined> {
  return id === undefined ? undefined : (await configuration.listCategories(true)).find(category => category.id === id)?.name;
}

/** An empty key means "all"; the lists do not accept `undefined` as a choice. The value goes into the address. */
export const CategoryFilter: React.FC<{ value: string | undefined; onChange: (id: string | undefined) => void }> = ({ value, onChange }) => {
  const { configuration } = useServices();
  const categories = useAsync(() => configuration.listCategories(true), [configuration]);
  const options = (categories.data ?? []).map(category => ({ key: String(category.id), text: category.name }));
  return (
    <SelectInput label={text.category} value={options.some(option => option.key === value) ? value : ''} onChange={id => onChange(id || undefined)}
      options={[{ key: '', text: text.allCategories }, ...options]} />
  );
};

export const PriorityFilter: React.FC<{ value: TicketPriority | undefined; onChange: (priority: TicketPriority | undefined) => void }> = ({ value, onChange }) => (
  <SelectInput<TicketPriority | ''> label={text.priority} value={value ?? ''} onChange={priority => onChange(priority || undefined)}
    options={[{ key: '', text: text.allPriorities }, ...TICKET_PRIORITIES.map(key => ({ key, text: priorityText(key) }))]} />
);

/** A priority from the address, or undefined for anything else. */
export function toPriority(value: string | undefined): TicketPriority | undefined {
  return TICKET_PRIORITIES.find(priority => priority === value);
}
