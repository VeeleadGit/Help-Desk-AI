/** Kept for the browser tab only: a new visit starts with the full window again. */
export const FULL_WINDOW_KEY = 'hd-show-page';

/** False after the user brought the menus of SharePoint back in this browser tab. */
export function isFullWindowWanted(): boolean {
  try {
    return window.sessionStorage.getItem(FULL_WINDOW_KEY) !== '1';
  } catch {
    return true;
  }
}
