import * as React from 'react';

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex="0"]';
/** Others set the focus on purpose, for example a new screen or a dialog that closes. They go first. */
const WAIT_MS = 60;

interface IPlace {
  element: HTMLElement;
  /** From the parent outwards. */
  parents: HTMLElement[];
  /** What the Tab key would have reached next. */
  following: HTMLElement[];
}

/**
 * When the element with the focus disappears, for example "Mark as read" after the click, browsers put the focus on the
 * page body. This hook puts it on the next element that is still there, or on the heading of the same part (WCAG 2.4.3).
 */
export function useFocusKeeper(root: React.RefObject<HTMLElement>): void {
  React.useEffect(() => {
    const container = root.current;
    if (!container || typeof MutationObserver === 'undefined') {
      return undefined;
    }
    let place: IPlace | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const remember = (event: FocusEvent): void => {
      const element = event.target as HTMLElement;
      const parents: HTMLElement[] = [];
      for (let parent = element.parentElement; parent && parent !== container.parentElement; parent = parent.parentElement) {
        parents.push(parent);
      }
      const part = element.closest('section, form, nav, header') ?? container;
      const all = Array.from(part.querySelectorAll<HTMLElement>(FOCUSABLE));
      place = { element, parents, following: all.slice(all.indexOf(element) + 1) };
    };
    const forget = (): void => {
      const left = place;
      // An element that is removed can report the loss of its focus too: look a moment later.
      setTimeout(() => {
        if (left && left === place && left.element.isConnected) {
          place = undefined;
        }
      }, 0);
    };
    const restore = (): void => {
      timer = undefined;
      const lost = place;
      const { activeElement } = document;
      if (!lost || lost.element.isConnected || (activeElement && activeElement !== document.body)) {
        return;
      }
      place = undefined;
      const next = lost.following.find(element => element.isConnected && element.matches(FOCUSABLE) && isVisible(element));
      const target = next ?? headingNear(lost.parents);
      target?.focus();
    };
    const observer = new MutationObserver(() => {
      if (place && !place.element.isConnected && timer === undefined) {
        timer = setTimeout(restore, WAIT_MS);
      }
    });
    container.addEventListener('focusin', remember);
    container.addEventListener('focusout', forget);
    observer.observe(container, { childList: true, subtree: true });
    return () => {
      container.removeEventListener('focusin', remember);
      container.removeEventListener('focusout', forget);
      observer.disconnect();
      if (timer !== undefined) {
        clearTimeout(timer);
      }
    };
  }, [root]);
}

function isVisible(element: HTMLElement): boolean {
  return element.getClientRects().length > 0 || typeof element.checkVisibility !== 'function' || element.checkVisibility();
}

function headingNear(parents: HTMLElement[]): HTMLElement | undefined {
  for (const parent of parents) {
    if (parent.isConnected) {
      const heading = parent.querySelector<HTMLElement>('h1, h2');
      if (heading) {
        heading.setAttribute('tabindex', '-1');
        return heading;
      }
    }
  }
  return undefined;
}
