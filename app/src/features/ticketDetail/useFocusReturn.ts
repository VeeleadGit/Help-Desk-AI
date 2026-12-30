import * as React from 'react';

export interface IFocusReturn {
  /** Goes on the element around the screen. */
  container: React.RefObject<HTMLDivElement>;
  onFocus: (event: React.FocusEvent<HTMLElement>) => void;
  /** Call it when an action of the user is about to change the screen. */
  expectChange: () => void;
}

/**
 * Keeps the keyboard focus on the screen after an action. "Resolve", for example, disappears once the ticket is resolved,
 * and a button that is switched off while it works loses the focus; the browser then moves the focus to the page body.
 * After the next change of `content` (undefined while it is read) the last button takes it back or, if that button is gone, the title of the page.
 * Focus that is somewhere else is never moved, and a refresh that nobody asked for changes nothing.
 */
export function useFocusReturn(content: unknown): IFocusReturn {
  const container = React.useRef<HTMLDivElement>(null);
  const last = React.useRef<HTMLElement | undefined>(undefined);
  const isExpected = React.useRef(false);

  React.useEffect(() => {
    if (!isExpected.current || content === undefined) {
      return;
    }
    isExpected.current = false;
    if (document.activeElement && document.activeElement !== document.body) {
      return;
    }
    const wanted = last.current;
    if (wanted && container.current?.contains(wanted) && !wanted.matches(':disabled')) {
      wanted.focus();
    }
    if (document.activeElement !== wanted || !wanted) {
      container.current?.querySelector('h1')?.focus();
    }
  }, [content]);

  return {
    container,
    onFocus: event => {
      // Events of menus and dialogs arrive here too, although they lie in another part of the page.
      if (container.current?.contains(event.target)) {
        last.current = event.target as HTMLElement;
      }
    },
    expectChange: () => {
      isExpected.current = true;
    }
  };
}
