import { Icon } from '@fluentui/react';
import * as React from 'react';
import { Tile, type TileTone } from './Cards';
import styles from './components.module.scss';

export interface IPageProps {
  title: string;
  subtitle?: React.ReactNode;
  /** Buttons on the right of the title. */
  commands?: React.ReactNode;
  /** Way back, when the usual one of `PageBackContext` does not fit. */
  back?: React.ReactNode;
  /** For the start page of a role: a short coloured band instead of the large title. */
  isWelcome?: boolean;
  /** The sign of the page, on a coloured square before the title. The pages for site owners have one. */
  icon?: string;
  /** The page says itself what it is. The title is then for screen readers only. */
  isTitleHidden?: boolean;
  /** Uses the height of the window, so that charts grow and shrink with it instead of making the page scroll. */
  isFill?: boolean;
  children?: React.ReactNode;
}

/** The way back of the open page, for pages that bring none. The shell knows it. */
export const PageBackContext = React.createContext<React.ReactNode>(undefined);

let isFocusWanted = false;
/** Called by the shell when another screen opens: the title of that screen then takes the focus. */
export function requestTitleFocus(): void {
  isFocusWanted = true;
}

/** For the heading of a screen: takes the focus when it was asked for. */
export function useTitleFocus(heading: React.RefObject<HTMLElement>): void {
  React.useEffect(() => {
    if (isFocusWanted && heading.current) {
      isFocusWanted = false;
      heading.current.focus();
    }
  }, []);
}

/** Frame of every screen. The title gets the focus after navigation, so a screen reader reads it. */
export const Page: React.FC<IPageProps> = ({ title, subtitle, commands, back: ownBack, isWelcome, icon, isTitleHidden, isFill, children }) => {
  const heading = React.useRef<HTMLHeadingElement>(null);
  useTitleFocus(heading);
  const usualBack = React.useContext(PageBackContext);
  const back = ownBack ?? usualBack;
  return (
  <section className={`${styles.page} ${isFill ? styles.pageFill : ''}`} aria-labelledby="hd-page-title">
    {back && <div className={styles.back}>{back}{commands && <div className={styles.commands}>{commands}</div>}</div>}
    <header className={isTitleHidden ? styles.visuallyHidden : `${styles.pageHeader} ${isWelcome ? styles.welcome : ''} ${icon ? styles.pageHeaderMarked : ''}`}>
      <div>
        {icon && <span className={styles.pageMark} aria-hidden="true"><Icon iconName={icon} /></span>}
        <h1 ref={heading} id="hd-page-title" className={styles.pageTitle} tabIndex={-1}>{title}</h1>
        {subtitle && <div className={styles.pageSubtitle}>{subtitle}</div>}
      </div>
      {commands && !back && <div className={styles.commands}>{commands}</div>}
    </header>
    {children}
  </section>
  );
};

/** A titled part of a screen. */
export const Section: React.FC<{
  title: string; commands?: React.ReactNode; children?: React.ReactNode;
  /** To give the title the focus. */
  titleRef?: React.Ref<HTMLHeadingElement>;
  subtitle?: React.ReactNode;
  /** A picture before the title, on a small coloured square. */
  icon?: string;
  tone?: TileTone;
}> = ({ title, commands, children, titleRef, subtitle, icon, tone = 'marker' }) => {
  const id = `hd-section-${React.useId().replace(/:/g, '')}`;
  return (
    <section className={styles.section} aria-labelledby={id}>
      <header className={styles.sectionHeader}>
        <div className={icon ? styles.sectionMarked : undefined}>
          {icon && <Tile icon={icon} tone={tone} />}
          <h2 ref={titleRef} id={id} className={styles.sectionTitle} tabIndex={-1}>{title}</h2>
          {subtitle && <span className={styles.caption}>{subtitle}</span>}
        </div>
        {commands && <div className={styles.commands}>{commands}</div>}
      </header>
      {children}
    </section>
  );
};

/** Row of filters above a table. */
export const FilterBar: React.FC<{ label: string; children?: React.ReactNode }> = ({ label, children }) => (
  <div role="group" aria-label={label} className={styles.filterBar}>{children}</div>
);

/** White card, for example around the filters and the table of a list. */
export const Surface: React.FC<{ children?: React.ReactNode }> = ({ children }) => <div className={styles.surface}>{children}</div>;

/** Main column and side column; one under the other when there is little room. */
export const Columns: React.FC<{ main: React.ReactNode; side: React.ReactNode }> = ({ main, side }) => (
  <div className={styles.sideBySide}><div>{main}</div><div>{side}</div></div>
);

/** Charts side by side. In a page with `isFill` they share the height that is left. */
export const ChartGrid: React.FC<{ children?: React.ReactNode }> = ({ children }) => <div className={styles.chartGrid}>{children}</div>;

/** Three charts, or a pair, in one low row above the lists of a dashboard. */
export const ChartRow: React.FC<{ isPair?: boolean; children?: React.ReactNode }> = ({ isPair, children }) => (
  <div className={`${styles.chartRow} ${isPair ? styles.chartRowPair : ''}`}>{children}</div>
);

/** Sections of a page as a line of tabs, the chosen one below. `nav` is a `Pivot` with `headersOnly`, `end` stands on the same line. */
export const SideLayout: React.FC<{ nav: React.ReactNode; end?: React.ReactNode; children?: React.ReactNode }> = ({ nav, end, children }) => (
  <div className={styles.sideLayout}>
    <div className={styles.sideSections}>{nav}{end && <div className={`${styles.toolbarLine} ${styles.sideEnd}`}>{end}</div>}</div>
    <div>{children}</div>
  </div>
);
