import * as React from 'react';

/** By the width of the web part, not of the window. The same limit is in Shell.module.scss. */
export type AppSize = 'narrow' | 'medium' | 'wide';
export interface IAppLayout {
  size: AppSize;
  /** Free height from the top of the app to the end of the window, when the app is (nearly) the whole page. */
  height?: number;
  /** The app has exactly that height: header and menu stay, the content scrolls. Otherwise the page scrolls as usual. */
  isFilled: boolean;
}

export const NARROW_WIDTH = 940;
const MEDIUM_WIDTH = 1200;
/** Below this height, for example at a zoom of 400 percent, fixed parts would leave no room for the content. */
const MIN_FILLED_HEIGHT = 480;
/** Microsoft's bar and the header of the site fit into it. Further down stands a web part among others. */
const MAX_TOP = 200;
/** With a scaled display the area of the page ends at a part of a pixel. Without spare room SharePoint shows a second scroll bar. */
const SPARE_HEIGHT = 2;
/** SharePoint's own app bar may stand beside the app. */
const MIN_SHARE_OF_WIDTH = 0.8;

/** `top` is the place of the app while nothing around it is scrolled. */
export function appLayout(box: { top: number; width: number }, view: { width: number; height: number }, isFullWindow: boolean = false): IAppLayout {
  const size: AppSize = box.width === 0 || box.width > MEDIUM_WIDTH ? 'wide' : box.width > NARROW_WIDTH ? 'medium' : 'narrow';
  const isWholePage = box.width > 0 && box.width >= view.width * MIN_SHARE_OF_WIDTH && box.top <= MAX_TOP;
  if (isFullWindow) {
    return { size, height: view.height, isFilled: size !== 'narrow' && view.height >= MIN_FILLED_HEIGHT };
  }
  if (!isWholePage) {
    return { size, isFilled: false };
  }
  const height = Math.floor(view.height - Math.max(0, box.top)) - SPARE_HEIGHT;
  return { size, height, isFilled: size !== 'narrow' && height >= MIN_FILLED_HEIGHT };
}

/** Notices of SharePoint can appear above the app at any time, and no event tells it that it was moved. */
const MEASURE_AGAIN_MS = 2000;

function placeAtRest(element: HTMLElement): { top: number; width: number } {
  const { top, width } = element.getBoundingClientRect();
  let scrolled = 0;
  for (let parent = element.parentElement; parent; parent = parent.parentElement) {
    scrolled += parent.scrollTop;
  }
  return { top: top + scrolled, width };
}

/** SharePoint and Teams do not tell a web part how much room it has, so it reads its own place. It changes nothing around it. */
export function useAppLayout(root: React.RefObject<HTMLElement>, isFullWindow: boolean = false): IAppLayout {
  const [layout, setLayout] = React.useState<IAppLayout>({ size: 'wide', isFilled: false });
  React.useLayoutEffect(() => {
    const element = root.current;
    if (!element) {
      return undefined;
    }
    const measure = (): void => setLayout(previous => {
      const next = appLayout(placeAtRest(element), { width: document.documentElement.clientWidth, height: window.innerHeight }, isFullWindow);
      return next.size === previous.size && next.height === previous.height && next.isFilled === previous.isFilled ? previous : next;
    });
    measure();
    // The page around the app is often still being built when the app starts.
    const timer = setTimeout(measure, 300);
    const interval = setInterval(measure, MEASURE_AGAIN_MS);
    const observer = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(measure);
    observer?.observe(element);
    window.addEventListener('resize', measure);
    return () => {
      clearTimeout(timer);
      clearInterval(interval);
      observer?.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [root, isFullWindow]);
  return layout;
}

export const AppLayoutContext = React.createContext<IAppLayout>({ size: 'wide', isFilled: false });
