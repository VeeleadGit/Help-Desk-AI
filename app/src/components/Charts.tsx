import * as React from 'react';
import { sharedStrings } from '../loc';
import { RouteLink } from '../shell/router';
import styles from './components.module.scss';
import { formatNumber, formatPercent } from './format';

/** What a colour stands for. It is the same in every chart. */
export type ChartTone = 'new' | 'done' | 'late';
const toneClass: Record<ChartTone, string> = { new: styles.chartNew, done: styles.chartDone, late: styles.chartLate };

export interface IChartSeries {
  key: string;
  name: string;
  tone: ChartTone;
}

export interface IChartPoint {
  key: string;
  /** Full name, for the tooltip. */
  label: string;
  /** Short name under the axis. */
  short: string;
  /** One value for each series. */
  values: readonly (number | undefined)[];
}

interface IPlotProps {
  points: readonly IChartPoint[];
  series: readonly IChartSeries[];
  ticks: readonly number[];
  show: (value: number) => string;
  children: React.ReactNode;
}

const MAX_LABELS = 7;

/** Whole steps of 1, 2 or 5, about four of them, from zero to at least `most`. */
export function chartTicks(most: number): number[] {
  const rough = Math.max(1, most) / 4;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = Math.max(1, [1, 2, 5, 10].map(factor => factor * power).find(value => value >= rough) ?? 10 * power);
  const count = Math.max(1, Math.ceil(most / step));
  return Array.from({ length: count + 1 }, (_, index) => index * step);
}

/** Axis, lines, labels and tooltip. The marks are the children. */
const Plot: React.FC<IPlotProps> = ({ points, series, ticks, show, children }) => {
  const [active, setActive] = React.useState<number | undefined>();
  const top = ticks[ticks.length - 1];
  const every = Math.ceil(points.length / MAX_LABELS);
  const point = active === undefined ? undefined : points[active];
  const place = active === undefined ? 0 : (active + 0.5) / points.length;
  return (
    <div className={styles.chartPlotArea} onMouseLeave={() => setActive(undefined)}>
      <div className={styles.chartScale}>
        {ticks.map(tick => <span key={tick} style={{ bottom: `${(tick / top) * 100}%` }}>{show(tick)}</span>)}
      </div>
      <div className={styles.chartPlot}>
        {ticks.map(tick => <i key={tick} className={styles.chartLine} style={{ bottom: `${(tick / top) * 100}%` }} />)}
        {children}
        <div className={styles.chartHits}>
          {points.map((item, index) => (
            <span key={item.key} className={index === active ? styles.chartHitOn : undefined} onMouseEnter={() => setActive(index)} onClick={() => setActive(index)} />
          ))}
        </div>
        {point && (
          <div className={styles.chartTip} style={{ left: `${place * 100}%`, transform: `translateX(${place < 0.25 ? '0' : place > 0.75 ? '-100%' : '-50%'})` }}>
            <strong>{point.label}</strong>
            {series.map((one, index) => (
              <span key={one.key}>
                <i className={`${styles.chartKey} ${toneClass[one.tone]}`} />{one.name}
                <b>{point.values[index] === undefined ? '-' : show(point.values[index] as number)}</b>
              </span>
            ))}
          </div>
        )}
      </div>
      <div className={styles.chartLabels}>
        {points.map((item, index) => index % every === 0 && (
          <span key={item.key} style={{ left: `${((index + 0.5) / points.length) * 100}%` }}>{item.short}</span>
        ))}
      </div>
    </div>
  );
};

const Legend: React.FC<{ series: readonly IChartSeries[]; points: readonly IChartPoint[] }> = ({ series, points }) => (
  <div className={styles.chartLegend}>
    {series.map((one, index) => (
      <span key={one.key}>
        <i className={`${styles.chartKey} ${toneClass[one.tone]}`} />{one.name}
        <b>{formatNumber(points.reduce((sum, point) => sum + (point.values[index] ?? 0), 0))}</b>
      </span>
    ))}
  </div>
);

/** Columns side by side or, with `isStacked`, as parts of a total. Hidden from screen readers: they read the table in <ChartData>. */
export const ColumnChart: React.FC<{ points: readonly IChartPoint[]; series: readonly IChartSeries[]; isStacked?: boolean }> = ({ points, series, isStacked }) => {
  const heights = points.map(({ values }) => isStacked ? values.reduce<number>((sum, value) => sum + (value ?? 0), 0) : Math.max(0, ...values.map(value => value ?? 0)));
  const ticks = chartTicks(Math.max(1, ...heights));
  const top = ticks[ticks.length - 1];
  return (
    <div className={styles.chart} aria-hidden="true">
      <Legend series={series} points={points} />
      <Plot points={points} series={series} ticks={ticks} show={formatNumber}>
        <div className={styles.chartColumns}>
          {points.map(point => (
            <div key={point.key} className={isStacked ? styles.chartStack : styles.chartGroup}>
              {point.values.map((value, index) => !!value && (
                <span key={series[index].key} className={toneClass[series[index].tone]} style={{ height: `${(value / top) * 100}%` }} />
              ))}
            </div>
          ))}
        </div>
      </Plot>
    </div>
  );
};

const PERCENT_TICKS = [0, 25, 50, 75, 100];

/** A percentage over time. A month without a value leaves a gap, because "no data" is not zero. */
export const PercentChart: React.FC<{ points: readonly IChartPoint[]; series: IChartSeries }> = ({ points, series }) => {
  const x = (index: number): number => ((index + 0.5) / points.length) * 100;
  const runs: { index: number; value: number }[][] = [];
  points.forEach(({ values: [value] }, index) => {
    if (value === undefined) {
      return;
    }
    const last = runs[runs.length - 1];
    if (last && last[last.length - 1].index === index - 1) {
      last.push({ index, value });
    } else {
      runs.push([{ index, value }]);
    }
  });
  const line = (run: { index: number; value: number }[]): string => run.map(({ index, value }, place) => `${place ? 'L' : 'M'}${x(index)} ${100 - value}`).join(' ');
  return (
    <div className={styles.chart} aria-hidden="true">
      <Plot points={points} series={[series]} ticks={PERCENT_TICKS} show={formatPercent}>
        <svg className={`${styles.chartSvg} ${toneClass[series.tone]}`} viewBox="0 0 100 100" preserveAspectRatio="none">
          {runs.map(run => (
            <React.Fragment key={run[0].index}>
              <path className={styles.chartArea} d={`${line(run)} L${x(run[run.length - 1].index)} 100 L${x(run[0].index)} 100 Z`} />
              <path className={styles.chartCurve} d={line(run)} />
            </React.Fragment>
          ))}
        </svg>
        {runs.map(run => run.map(({ index, value }) => (
          <i key={index} className={`${styles.chartDot} ${toneClass[series.tone]}`} style={{ left: `${x(index)}%`, bottom: `${value}%` }} />
        )))}
      </Plot>
    </div>
  );
};

/** At least 95% is good and below 85% needs attention, as in the case management app. */
export function slaClass(percent: number | undefined): string {
  return percent === undefined ? '' : percent >= 95 ? styles.slaGood : percent >= 85 ? styles.slaFair : styles.slaPoor;
}

/** One percentage as a ring, with the figures behind it at its side. */
export const Ring: React.FC<{ value: number | undefined; label: string; children?: React.ReactNode }> = ({ value, label, children }) => (
  <div className={styles.ringBlock}>
    <div className={`${styles.ring} ${slaClass(value)}`}>
      {/* A radius of 15.9155 makes the circle 100 long. */}
      <svg viewBox="0 0 36 36" aria-hidden="true">
        <circle className={styles.ringTrack} cx="18" cy="18" r="15.9155" />
        {!!value && <circle className={styles.ringValue} cx="18" cy="18" r="15.9155" strokeDasharray={`${Math.min(100, value)} 100`} />}
      </svg>
      <span className={styles.ringText}><strong>{formatPercent(value)}</strong><span>{label}</span></span>
    </div>
    {children && <div className={styles.ringSide}>{children}</div>}
  </div>
);

/** The figures behind a chart, closed until somebody asks for them. */
export const ChartData: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <details className={styles.chartData}>
    <summary>{sharedStrings.showData}</summary>
    {children}
  </details>
);

export interface IDonutPart {
  key: string;
  label: string;
  value: number;
  /** The list behind the number. */
  to?: string;
  query?: Record<string, string | undefined>;
}

const partClass = [styles.part1, styles.part2, styles.part3, styles.part4, styles.part5];
const GAP = 1.2;

/** At most five parts: the smallest ones are put together. */
export function donutParts(items: readonly IDonutPart[]): IDonutPart[] {
  if (items.length <= partClass.length) {
    return [...items];
  }
  const most = partClass.length - 1;
  return [...items.slice(0, most), { key: '\u0000other', label: sharedStrings.chartOther, value: items.slice(most).reduce((sum, { value }) => sum + value, 0) }];
}

/** Parts of a total. The names and figures beside the ring are a table, so nothing is said by colour alone. */
export const Donut: React.FC<{ label: string; unit: string; items: readonly IDonutPart[] }> = ({ label, unit, items }) => {
  const [active, setActive] = React.useState<string | undefined>();
  const parts = donutParts(items);
  const total = parts.reduce((sum, { value }) => sum + value, 0);
  const shown = parts.find(({ key }) => key === active);
  const filled = parts.filter(({ value }) => value > 0).length;
  let start = 0;
  return (
    <div className={styles.donut} onMouseLeave={() => setActive(undefined)}>
      <div className={styles.ring} aria-hidden="true">
        <svg viewBox="0 0 36 36">
          <circle className={styles.ringTrack} cx="18" cy="18" r="15.9155" />
          {parts.map(({ key, value }, index) => {
            if (value <= 0) {
              return null;
            }
            const length = (value / total) * 100;
            const mark = filled > 1 ? Math.max(0.8, length - GAP) : 100;
            const offset = -start;
            start += length;
            return (
              <circle key={key} className={`${styles.donutPart} ${partClass[index]} ${shown && shown.key !== key ? styles.donutDim : ''}`} cx="18" cy="18" r="15.9155"
                strokeDasharray={`${mark} ${100 - mark}`} strokeDashoffset={offset} onMouseEnter={() => setActive(key)} />
            );
          })}
        </svg>
        <span className={styles.ringText}><strong>{formatNumber(shown ? shown.value : total)}</strong><span>{shown ? shown.label : unit}</span></span>
      </div>
      <table className={styles.donutList}>
        <caption className={styles.visuallyHidden}>{label}</caption>
        <tbody>
          {parts.map(({ key, label: name, value, to, query }, index) => (
            <tr key={key} className={key === active ? styles.donutOn : undefined} onMouseEnter={() => setActive(key)}>
              <th scope="row"><span><i className={`${styles.chartKey} ${partClass[index]}`} aria-hidden="true" />{to ? <RouteLink to={to} query={query}>{name}</RouteLink> : name}</span></th>
              <td>{formatNumber(value)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};
