import * as React from 'react';
import styles from './components.module.scss';
import type * as Frames from './robotFrames';
import { ROBOT_FIGURE, ROBOT_HEAD } from './robotPictures';

/** Below this size only the head is shown, because the figure would be too small to recognize. */
const FIGURE_FROM = 48;
/** Directions of the rendered heads, in radians: 9 from left to right, 3 from below to above. */
const TURN = { most: 0.8, step: 0.2 };
const NOD = { most: 0.3, step: 0.3 };
const DEGREES = 180 / Math.PI;
/** Milliseconds: the first greeting, how long one stays, the pause before the next, and when the robot starts to look around by itself. */
const TIMES = { first: 1200, stay: 5000, pause: 30000, idle: 5000, glance: 3500 };
const GLANCES: readonly (readonly [number, number])[] = [[0, 0], [-0.45, 0.05], [0, 0], [0.5, 0.1], [0, -0.2]];

const limit = (value: number, most: number): number => Math.max(-most, Math.min(most, value));

/** No movement for people who switched it off in their system. Browsers without the question get the picture alone. */
const mayMove = (): boolean => typeof window.matchMedia === 'function' && !window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** The head follows the pointer, and looks around when nothing happens. */
function useLook(figure: React.RefObject<HTMLDivElement>, head: React.RefObject<HTMLElement>, isLive: boolean): void {
  React.useEffect(() => {
    if (!isLive) {
      return undefined;
    }
    let target: readonly [number, number] = [0, 0];
    let [turn, nod] = [0.36, -0.1];
    let pointer: { x: number; y: number } | undefined;
    let movedAt = 0;
    let glance = 0;
    let request = 0;
    const draw = (): void => {
      request = 0;
      if (!figure.current || !head.current) {
        return;
      }
      if (pointer) {
        const { left, top, width, height } = figure.current.getBoundingClientRect();
        // As if the pointer were a hand's breadth in front of the screen: near the robot small ways turn the head far.
        const far = Math.max(240, width * 2.5);
        target = [limit(Math.atan2(pointer.x - left - width * 0.47, far), TURN.most), limit(Math.atan2(top + height * 0.35 - pointer.y, far), NOD.most)];
        pointer = undefined;
      }
      turn += (target[0] - turn) * 0.14;
      nod += (target[1] - nod) * 0.14;
      const column = Math.round((turn + TURN.most) / TURN.step);
      const row = Math.round((nod + NOD.most) / NOD.step);
      head.current.style.backgroundPosition = `${column * 12.5}% ${row * 50}%`;
      // Between two pictures the nearest one is turned the rest of the way.
      const rest = [turn + TURN.most - column * TURN.step, nod + NOD.most - row * NOD.step];
      head.current.style.transform = `perspective(400px) rotateY(${(rest[0] * DEGREES).toFixed(2)}deg) rotateX(${(rest[1] * DEGREES).toFixed(2)}deg)`;
      if (Math.abs(target[0] - turn) + Math.abs(target[1] - nod) > 0.004) {
        request = requestAnimationFrame(draw);
      }
    };
    const plan = (): void => {
      request = request || requestAnimationFrame(draw);
    };
    const onPointer = (event: PointerEvent): void => {
      pointer = { x: event.clientX, y: event.clientY };
      movedAt = Date.now();
      plan();
    };
    const timer = window.setInterval(() => {
      if (!document.hidden && Date.now() - movedAt > TIMES.idle) {
        target = GLANCES[glance++ % GLANCES.length];
        plan();
      }
    }, TIMES.glance);
    window.addEventListener('pointermove', onPointer, { passive: true });
    window.addEventListener('pointerdown', onPointer, { passive: true });
    plan();
    return () => {
      window.clearInterval(timer);
      cancelAnimationFrame(request);
      window.removeEventListener('pointermove', onPointer);
      window.removeEventListener('pointerdown', onPointer);
    };
  }, [figure, head, isLive]);
}

/** Greetings one after the other, now and then. `next` says the next one at once. */
function useGreeting(greetings: readonly string[], isLive: boolean): { said?: string; next: () => void } {
  const [said, setSaid] = React.useState<string>();
  const place = React.useRef(0);
  const list = React.useRef(greetings);
  list.current = greetings;
  const next = React.useCallback(() => setSaid(current => current ?? list.current[place.current++ % Math.max(1, list.current.length)]), []);
  const isSilent = greetings.length === 0;
  React.useEffect(() => {
    if (!isLive || isSilent) {
      return undefined;
    }
    const timer = window.setTimeout(() => {
      if (said) {
        setSaid(undefined);
      } else if (!document.hidden) {
        next();
      }
    }, said ? TIMES.stay : place.current === 0 ? TIMES.first : TIMES.pause);
    return () => window.clearTimeout(timer);
  }, [said, isLive, isSilent, next]);
  return { said, next };
}

const Figure: React.FC<{ size: number; greetings: readonly string[]; isAtRightEdge?: boolean }> = ({ size, greetings, isAtRightEdge }) => {
  const [frames, setFrames] = React.useState<typeof Frames>();
  const figure = React.useRef<HTMLDivElement>(null);
  const head = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    let isGone = false;
    if (mayMove()) {
      // Without the layers the picture stays as it is.
      import(/* webpackChunkName: 'hd-robot' */ './robotFrames').then(loaded => !isGone && setFrames(loaded)).catch(() => undefined);
    }
    return () => {
      isGone = true;
    };
  }, []);
  useLook(figure, head, !!frames);
  const { said, next } = useGreeting(greetings, !!frames);
  return (
    <div ref={figure} className={styles.robot} style={{ width: size, height: size }} aria-hidden="true" onPointerEnter={frames && next} onClick={frames && next}>
      {frames ? (
        <>
          <img className={`${styles.robotArm} ${said ? styles.robotWave : ''}`} src={frames.ARM} alt="" draggable={false} />
          <img src={frames.BODY} alt="" draggable={false} />
          <div ref={head} className={styles.robotLook} style={{ backgroundImage: `url("${frames.LOOKS}")` }} />
        </>
      ) : <img src={ROBOT_FIGURE} alt="" draggable={false} />}
      {said && <span className={`${styles.robotSays} ${isAtRightEdge ? styles.robotSaysLeft : ''}`}>{said}</span>}
    </div>
  );
};

const SILENT: readonly string[] = [];

/** The assistant: a 3D robot with the headset of a helpdesk. Decoration, the text beside it says the same. With `greetings` it speaks now and
 * then, on its left side when it stands at the right edge of the window. */
export const RobotMark: React.FC<{ size?: number; greetings?: readonly string[]; isAtRightEdge?: boolean }> = ({ size = 92, greetings = SILENT, isAtRightEdge }) => (size < FIGURE_FROM
  ? <img className={styles.robotHead} src={ROBOT_HEAD} width={size} height={size} alt="" draggable={false} />
  : <Figure size={size} greetings={greetings} isAtRightEdge={isAtRightEdge} />);
