import * as React from 'react';
import { Initials } from '../components';
import { shellStrings } from '../loc';
import type { View } from './menu';
import styles from './Shell.module.scss';

export function viewText(view: View): string {
  switch (view) {
    case 'requester': return shellStrings.viewRequester;
    case 'agent': return shellStrings.viewAgent;
    case 'supervisor': return shellStrings.viewSupervisor;
    case 'admin': return shellStrings.viewAdmin;
  }
}

/** The signed-in person and the active view. */
export const Account: React.FC<{ name: string; view: View }> = ({ name, view }) => (
  <div className={styles.account}>
    <Initials name={name} isStrong />
    <span className={styles.accountText}>
      <span className={styles.accountName}>{name}</span>
      <span className={styles.accountView}>{viewText(view)}</span>
    </span>
  </div>
);

/** The roles of the person side by side. Only roles that SharePoint gives to the person; with a single one there is nothing to choose. */
export const RoleSwitch: React.FC<{ view: View; views: readonly View[]; onChange: (view: View) => void }> = ({ view, views, onChange }) => (
  views.length < 2 ? null : (
    <div role="group" aria-label={shellStrings.changeView} className={styles.roles}>
      {views.map(item => (
        <button key={item} type="button" className={styles.roleTab} aria-pressed={item === view} onClick={() => {
          if (item !== view) {
            onChange(item);
          }
        }}>{viewText(item)}</button>
      ))}
    </div>
  )
);
