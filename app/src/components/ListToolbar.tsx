import * as React from 'react';
import { format, sharedStrings } from '../loc';
import { DefaultButton } from './Buttons';
import styles from './components.module.scss';
import { PillFields } from './Forms';

export interface IListToolbarProps {
  label: string;
  /** The search box. Its label is read by screen readers; the placeholder shows what can be searched. */
  search?: React.ReactNode;
  /** Choices that always stay in view, for example the period or the order. */
  extra?: React.ReactNode;
  /** How many filters are set. Shown on the button, so that a closed panel hides nothing. */
  count?: number;
  /** Shown while something is searched or filtered. */
  onClear?: () => void;
  /** Buttons for the whole list, at the end of the line. */
  actions?: React.ReactNode;
  /** The filters. They open in the line, each as a small pill with its name and value. */
  children?: React.ReactNode;
}

/** One line above a list: search, filters on request, and the buttons of the list. */
export const ListToolbar: React.FC<IListToolbarProps> = ({ label, search, extra, count = 0, onClear, actions, children }) => {
  const [isOpen, setIsOpen] = React.useState(false);
  const id = React.useId();
  return (
    <div role="group" aria-label={label} className={styles.listToolbar}>
      <div className={styles.toolbarLine}>
        {search && <div className={styles.toolbarSearch}>{search}</div>}
        {extra}
        {children && (
          <DefaultButton iconProps={{ iconName: 'Filter' }} text={count > 0 ? format(sharedStrings.filtersSet, count) : sharedStrings.filters}
            aria-expanded={isOpen} aria-controls={id} checked={isOpen} onClick={() => setIsOpen(!isOpen)} />
        )}
        {children && isOpen && <PillFields.Provider value={true}><div id={id} className={styles.filterPills}>{children}</div></PillFields.Provider>}
        {onClear && <button type="button" className={styles.linkButton} onClick={onClear}>{sharedStrings.clearFilters}</button>}
        {actions && <div className={styles.toolbarActions}>{actions}</div>}
      </div>
    </div>
  );
};
