import * as React from 'react';
import { sharedStrings } from '../loc';
import { product } from '../product';
import styles from './components.module.scss';
import { Logo } from './Logo';

const Bar: React.FC<{ width: string; isTall?: boolean }> = ({ width, isTall }) => <span className={`${styles.bone} ${isTall ? styles.boneTall : ''}`} style={{ width }} />;

/** One grey line for a cell of a table that is still being read. The first cell of a row is a name with a line below it. */
export const CellSkeleton: React.FC<{ isName?: boolean; row: number }> = ({ isName, row }) => isName
  ? <span className={styles.boneStack}><Bar width="72px" /><Bar width={['78%', '62%', '86%'][row % 3]} isTall /><Bar width="44%" /></span>
  : <Bar width={['70%', '56%', '64%'][row % 3]} />;

const SHAPES = {
  lines: <><Bar width="38%" isTall /><Bar width="82%" /><Bar width="66%" /></>,
  page: (
    <>
      <span className={styles.boneCards}>{[0, 1, 2, 3].map(key => <span key={key}><Bar width="40%" isTall /><Bar width="70%" /></span>)}</span>
      <span className={styles.bonePanel}>
        <Bar width="24%" isTall />
        <span className={styles.boneChart}>{[46, 72, 58, 88, 64, 78, 40, 92, 60, 74].map((height, key) => <i key={key} style={{ height: `${height}%` }} />)}</span>
      </span>
      <span className={styles.bonePanel}><Bar width="30%" isTall /><Bar width="92%" /><Bar width="84%" /><Bar width="88%" /></span>
    </>
  )
};

/**
 * Waiting. With a label it says what is being done and shows a moving line. `start` is the empty frame of the app, the same as `openingCover.ts`. Without one, or with `shape`, it shows the outline
 * of what is coming, so that the page does not jump. A screen reader hears the words in both cases.
 */
export const Loading: React.FC<{ label?: string; shape?: keyof typeof SHAPES | 'start' }> = ({ label, shape }) => {
  if (shape === 'start') {
    return (
      <div className={styles.loadingStart} role="status">
        <span className={styles.loadingHeader} aria-hidden="true"><Logo />{product.name}</span>
        <span className={styles.visuallyHidden}>{label ?? sharedStrings.loading}</span>
      </div>
    );
  }
  if (label && !shape) {
    return <div className={styles.loadingNote} role="status"><span>{label}</span><span className={styles.loadingLine} aria-hidden="true" /></div>;
  }
  return (
    <div className={styles.skeleton} role="status">
      <span className={styles.visuallyHidden}>{label ?? sharedStrings.loading}</span>
      <span className={styles.skeletonShape} aria-hidden="true">{SHAPES[shape ?? 'lines']}</span>
    </div>
  );
};
