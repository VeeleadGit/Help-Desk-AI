import * as React from 'react';
import { type ILinkProps, RouteLink } from '../../shell/router';
import { useAssistant } from './useAssistant';

/**
 * Where the keyboard focus goes when the pressed button disappears (WCAG 2.4.3):
 * - after the notice, a cancelled question and a new conversation: the question box,
 * - after a question that was sent with a button: the newest entry, first the waiting text, then the answer,
 * - after a verdict: see Feedback.tsx.
 * A question sent with Enter leaves the focus in the box. On a phone, a focused box would open the keyboard above the answer.
 */
export class PanelFocus {
  private _box: HTMLTextAreaElement | null = null;
  private _isBoxWanted = false;
  private _isFollowing = false;
  private _last: Element | null = null;

  /** Reference of the text field. It is not on the screen while the notice waits for an answer. */
  public readonly setBox = (box: HTMLTextAreaElement | null): void => {
    this._box = box;
    if (box && this._isBoxWanted) {
      this.toBox();
    }
  };

  public toBox(): void {
    this._isFollowing = false;
    this._isBoxWanted = !this._box;
    this._box?.focus();
  }

  /** From now on the focus goes along with the newest entry, until the user moves it. */
  public follow(): void {
    this._isBoxWanted = false;
    this._isFollowing = true;
    this._last = document.activeElement;
  }

  /** After each change of the conversation. `newest` is the last question with its answer, or the waiting text. */
  public settle(newest: HTMLElement | null): void {
    if (!this._isFollowing || newest === this._last) {
      return;
    }
    const { activeElement } = document;
    if (activeElement && activeElement !== document.body && activeElement !== this._last) {
      this._isFollowing = false;
      return;
    }
    if (newest) {
      // The panel scrolls by itself: to the question, not to the end of a long answer.
      newest.focus({ preventScroll: true });
      this._last = newest;
    }
  }
}

const PanelFocusContext = React.createContext<PanelFocus>(new PanelFocus());
export const PanelFocusProvider = PanelFocusContext.Provider;
export const usePanelFocus = (): PanelFocus => React.useContext(PanelFocusContext);

/** The panel covers the page, so it closes when the user follows a link in it. The conversation stays. */
export const PanelLink: React.FC<ILinkProps> = props => {
  const { assistant } = useAssistant();
  return (
    <RouteLink {...props} onClick={event => {
      if (event.button === 0 && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey) {
        assistant.close();
      }
    }} />
  );
};
