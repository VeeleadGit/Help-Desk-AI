import * as React from 'react';
import { Chips } from './Cards';
import styles from './components.module.scss';
import { Surface } from './Page';

/** A card with a few lists as tabs and the way to the whole list. The start page of every role is built from it. */
export function TabbedCard<K extends string>({ label, tabs, value, onChange, link, children }: {
  label: string; tabs: readonly { key: K; text: string; count?: number }[]; value: K; onChange: (key: K) => void; link?: React.ReactNode; children?: React.ReactNode;
}): React.ReactElement {
  return (
    <Surface>
      <div className={styles.tabbedHead}>
        <Chips<K> label={label} value={value} onChange={onChange} options={tabs} />
        {link}
      </div>
      {children}
    </Surface>
  );
}
