import * as React from 'react';
import { EmptyState, ValueList } from '../../components';
import { supervisorStrings as text } from '../../loc';
import { withShare } from './texts';

/** Numbers with their share, or the empty state when everything is zero. */
export const Counts: React.FC<{ label: string; items: { key: string; label: string; count: number }[] }> = ({ label, items }) => {
  const total = items.reduce((sum, item) => sum + item.count, 0);
  return total === 0 ? <EmptyState icon="Ticket" title={text.notEnoughData} /> : (
    <ValueList label={label} items={items.map(item => ({ key: item.key, label: item.label, value: item.count, valueText: withShare(item.count, total) }))} />
  );
};
