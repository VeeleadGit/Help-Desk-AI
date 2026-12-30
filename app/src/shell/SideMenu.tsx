import { DirectionalHint, Icon, TooltipHost } from '@fluentui/react';
import * as React from 'react';
import { format, shellStrings } from '../loc';
import type { CountName, IMenuItem, IMenuSection } from './menu';
import { RouteLink } from './router';
import styles from './Shell.module.scss';

const MANY = 99;

export interface ISideMenuProps {
  sections: readonly IMenuSection[];
  current: IMenuItem | undefined;
  counts: Partial<Record<CountName, number>>;
  hasAi: boolean;
  /** `panel`: under the header of a narrow app, opened by the menu button. */
  mode: 'full' | 'icons' | 'panel';
  /** Not for the panel. */
  onToggle?: () => void;
  onOpened: () => void;
}

/** The entries of the main menu, in sections. */
export const SideMenu: React.FC<ISideMenuProps> = ({ sections, current, counts, hasAi, mode, onToggle, onOpened }) => {
  const id = React.useId().replace(/:/g, '');
  const isIcons = mode === 'icons';

  // Only the menu itself moves: `scrollIntoView` would also move the page around the app.
  const list = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    const entry = list.current?.querySelector<HTMLElement>('[aria-current=page]');
    if (list.current && entry) {
      const box = list.current.getBoundingClientRect();
      const { top, bottom } = entry.getBoundingClientRect();
      list.current.scrollTop += top < box.top ? top - box.top : Math.max(0, bottom - box.bottom);
    }
  }, [current, mode]);

  return (
    <>
      <div ref={list} className={styles.navScroll}>
        {sections.map(({ key, title, items }) => (
          <div key={key} className={styles.navGroup}>
            <div id={`${id}-${key}`} className={isIcons ? styles.hiddenText : styles.navHeading}>{title()}</div>
            <ul aria-labelledby={`${id}-${key}`}>
              {items.map(item => {
                const count = item.count && counts[item.count];
                const isCurrent = item === current;
                const { icon, title: titleOf } = !hasAi && item.withoutAi ? item.withoutAi : item;
                const name = titleOf();
                return (
                  <li key={name}>
                    <Hint text={isIcons ? (count ? format(shellStrings.count, name, count) : name) : ''}>
                      <RouteLink to={item.path} query={item.query} className={`${styles.navLink} ${isCurrent ? styles.navCurrent : ''}`}
                        aria-current={isCurrent ? 'page' : undefined} onClick={onOpened}>
                        <Icon iconName={icon} aria-hidden className={styles.navIcon} />
                        <span className={isIcons ? styles.hiddenText : styles.navText}>{name}</span>
                        {!!count && <span className={isIcons ? styles.hiddenText : styles.navCount}> {count > MANY ? `${MANY}+` : count}</span>}
                      </RouteLink>
                    </Hint>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </div>
      {onToggle && (
        <button type="button" className={styles.navEdge} aria-expanded={!isIcons} aria-controls="hd-nav" onClick={onToggle}
          title={isIcons ? shellStrings.expandMenu : shellStrings.collapseMenu} aria-label={isIcons ? shellStrings.expandMenu : shellStrings.collapseMenu}>
          <Icon iconName={isIcons ? 'ChevronRight' : 'ChevronLeft'} aria-hidden />
        </button>
      )}
    </>
  );
};

/** Shows the name beside an icon, for the mouse and for the keyboard. The name itself is in the link, so it is not read twice. */
const Hint: React.FC<{ text: string; children: React.ReactElement }> = ({ text, children }) => (
  <TooltipHost content={text} directionalHint={DirectionalHint.rightCenter} setAriaDescribedBy={false} calloutProps={{ gapSpace: 4 }} styles={HINT_STYLES}>
    {children}
  </TooltipHost>
);
const HINT_STYLES = { root: { display: 'block' } };

// Version 2: the menu starts closed on every width.
const STORED = 'hd-menu-2';
/** The choice of this browser. Without one, or without storage, the menu shows icons until somebody opens it. */
export function readMenuChoice(size: 'medium' | 'wide'): 'full' | 'icons' {
  try {
    const value = window.localStorage.getItem(`${STORED}-${size}`);
    if (value === 'full' || value === 'icons') {
      return value;
    }
  } catch {
    // Storage is blocked: the choice lasts until the page is left.
  }
  return 'icons';
}
export function storeMenuChoice(size: 'medium' | 'wide', value: 'full' | 'icons'): void {
  try {
    window.localStorage.setItem(`${STORED}-${size}`, value);
  } catch {
    // See above.
  }
}
