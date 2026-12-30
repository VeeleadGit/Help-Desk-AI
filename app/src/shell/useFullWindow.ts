import * as React from 'react';
import { FULL_WINDOW_KEY as KEY, isFullWindowWanted } from './fullWindowChoice';

export interface IFullWindow {
  /** The host lets the app cover the page. False in Teams, in the page editor and where an owner switched it off. */
  isAvailable: boolean;
  isFull: boolean;
  toggle: () => void;
}

export const FullWindowContext = React.createContext<IFullWindow>({ isAvailable: false, isFull: false, toggle: () => undefined });

/** The app lies over the SharePoint page and changes nothing in it, so the menus of SharePoint are back with one click. */
export function useFullWindow(isAvailable: boolean): IFullWindow {
  const [isWanted, setIsWanted] = React.useState(isFullWindowWanted);
  const toggle = React.useCallback(() => setIsWanted(value => {
    try {
      window.sessionStorage.setItem(KEY, value ? '1' : '0');
    } catch {
      // Without storage the choice lasts until the page is loaded again.
    }
    return !value;
  }), []);
  return React.useMemo(() => ({ isAvailable, isFull: isAvailable && isWanted, toggle }), [isAvailable, isWanted, toggle]);
}
