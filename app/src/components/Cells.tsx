import type { IContextualMenuItem } from '@fluentui/react';
import * as React from 'react';
import type { IPerson, IsoDate } from '../domain';
import { format, sharedStrings } from '../loc';
import { IconButton } from './Buttons';
import styles from './components.module.scss';
import { formatAgo, formatDate, formatDateTime } from './format';

/** The person who has the ticket. An empty place looks different and says so in words. */
export const PersonCell: React.FC<{ person?: Pick<IPerson, 'name'> }> = ({ person }) => person ? (
  <span className={styles.personCell} title={person.name}>{person.name}</span>
) : (
  <span className={`${styles.personCell} ${styles.personNone}`}>{sharedStrings.unassigned}</span>
);

/** A date, and below it how long ago that is. */
export const When: React.FC<{ value: IsoDate | undefined }> = ({ value }) => value ? (
  <span className={styles.when} title={formatDateTime(value)}>{formatDate(value)}<span className={styles.caption}>{formatAgo(value)}</span></span>
) : <>-</>;

/** Everything that can be done with one row, behind one button. */
export const RowMenu: React.FC<{ name: string; items: IContextualMenuItem[]; disabled?: boolean }> = ({ name, items, disabled }) => {
  const label = format(sharedStrings.moreActions, name);
  return (
    <IconButton iconProps={{ iconName: 'More' }} title={label} ariaLabel={label} disabled={disabled} className={styles.rowMenu}
      menuProps={{ items, directionalHintFixed: false }} onRenderMenuIcon={() => null} />
  );
};
