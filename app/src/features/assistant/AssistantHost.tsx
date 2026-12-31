import { ActionButton, Panel, PanelType } from '@fluentui/react';
import * as React from 'react';
import { Badge, DefaultButton, InlineMessage, Loading, RobotMark, useConfirm } from '../../components';
import { assistantStrings as strings, format } from '../../loc';
import { useAi, useApp } from '../../shell/context';
import styles from './Assistant.module.scss';
import { NoticeCard } from './NoticeCard';
import { PanelFocus, PanelFocusProvider, PanelLink, usePanelFocus } from './panelFocus';
import { PauseCommand } from './PauseCommand';
import { QuestionBox } from './QuestionBox';
import { TurnView } from './TurnView';
import { useAssistant, useCreateTicket } from './useAssistant';
import { Welcome } from './Welcome';
import { Working } from './Working';

/** The title of the panel stays above the scrolled text. */
const TITLE_HEIGHT = 68;
/** The notice, or else the question box. Not the "Close" button, which Enter would press. */
const FIRST_FOCUS = '[data-first-focus]';
/** Fluent UI would also close the panel after a click in one of its own dialogs. The covered page closes it, see `isLightDismiss`. */
const ignore = (): void => undefined;
const announcements = {
  none: () => '', working: () => strings.announceWorking, ready: () => strings.announceReady, failed: () => strings.announceFailed, cancelled: () => strings.announceCancelled
};

const PANEL_STYLES = {
  content: { padding: '12px 16px', overflowWrap: 'anywhere' }, footer: { background: 'var(--hd-bg)', borderTop: '1px solid var(--hd-border)' },
  footerInner: { padding: '8px 16px 12px' }, commands: { padding: 0 }
} as const;

/** The name of the assistant with its picture. */
const ChatHead: React.FC<{ id?: string; name: string; isSearch: boolean }> = ({ id, name, isSearch }) => (
  <div className={styles.chatHead}>
    {!isSearch && <span><RobotMark size={36} /></span>}
    <div>
      <h1 id={id}>{name}</h1>
      <p>{strings.panelHint}</p>
    </div>
  </div>
);

/** The panel, and on request a button that opens it. The conversation lives in the controller, so closing the panel loses nothing.
 * The panel is modal at every width: it covers the page or a part of it, so mouse and keyboard must both stay inside. */
export const AssistantHost: React.FC<{ hasButton?: boolean }> = ({ hasButton = true }) => {
  const ai = useAi();
  const { branding, role } = useApp();
  const { assistant, state } = useAssistant();
  const name = branding.assistantName || strings.defaultName;
  const [focus] = React.useState(() => new PanelFocus());

  React.useEffect(() => {
    assistant.start().catch(() => undefined);
  }, [assistant]);
  React.useEffect(() => {
    if (role === 'supervisor') {
      ai.runHousekeeping().catch(() => undefined);
    }
  }, [ai, role]);

  return (
    <>
      {hasButton && (
        <DefaultButton iconProps={{ iconName: 'ChatBot' }} text={name} ariaLabel={format(strings.open, name)}
          aria-haspopup="dialog" aria-expanded={state.isOpen} onClick={() => assistant.open()} />
      )}
      <Panel isOpen={state.isOpen} onDismiss={() => assistant.close()} isBlocking isLightDismiss onOuterClick={ignore} type={PanelType.custom} customWidth="min(460px, 100vw)"
        headerText={name} closeButtonAriaLabel={strings.close} isFooterAtBottom
        className={styles.chat} onRenderHeader={(_props?: unknown, _render?: unknown, titleId?: string) => <ChatHead id={titleId} name={name} isSearch={state.access.mode === 'search'} />}
        styles={PANEL_STYLES}
        // While it closes, the title of the next screen can already take the focus. Without a next screen the button gets it back.
        focusTrapZoneProps={{ forceFocusInsideTrap: state.isOpen, disableRestoreFocus: true, firstFocusableTarget: FIRST_FOCUS }}
        onRenderFooterContent={() => <PanelFocusProvider value={focus}><PanelFooter /></PanelFocusProvider>}>
        <PanelFocusProvider value={focus}><Conversation /></PanelFocusProvider>
      </Panel>
    </>
  );
};

const Conversation: React.FC = () => {
  const { user, role } = useApp();
  const { assistant, state } = useAssistant();
  const { access, turns, working, notice } = state;
  const [isNoticeOpen, setIsNoticeOpen] = React.useState(false);
  const focus = usePanelFocus();
  const confirm = useConfirm();
  const newest = React.useRef<HTMLLIElement>(null);
  const count = turns.length;
  const isWorking = !!working;
  React.useEffect(() => {
    // To the newest question, so that a long answer is read from its beginning. `scrollIntoView` would also move the frame of the panel.
    const item = newest.current;
    const frame = item?.closest('[data-is-scrollable="true"]');
    if (item && frame) {
      frame.scrollTop += item.getBoundingClientRect().top - frame.getBoundingClientRect().top - TITLE_HEIGHT;
    }
  }, [count, isWorking]);
  React.useEffect(() => focus.settle(newest.current?.firstElementChild as HTMLElement | null ?? null));
  const startAgain = async (): Promise<void> => {
    if (await confirm({ title: strings.newTitle, text: strings.newText, confirmText: strings.newConversation, cancelText: strings.newKeep })) {
      assistant.newConversation();
      focus.toBox();
    }
  };

  const isAi = access.mode === 'ai';
  const canSetUp = role === 'supervisor' && user.isSiteOwner;
  return (
    <div className={styles.conversation}>
      <div className={styles.toolbar}>
        <Badge tone={isAi ? 'info' : 'neutral'}>{isAi ? strings.subtitleAi : strings.subtitleSearch}</Badge>
        {isAi && !state.isNoticeNeeded && notice && (
          <button type="button" className={styles.link} aria-expanded={isNoticeOpen} onClick={() => setIsNoticeOpen(!isNoticeOpen)}>{strings.noticeShow}</button>
        )}
        {canSetUp && <PanelLink to="/ai" className={styles.link}>{access.mode === 'search' && access.reason === 'none' ? strings.setUpAi : strings.manageAi}</PanelLink>}
        <span className={styles.spacer} />
        {(count > 0 || working) && (
          <ActionButton iconProps={{ iconName: 'Add' }} text={strings.newConversation} onClick={startAgain} />
        )}
      </div>
      <div role="status" className={styles.visuallyHidden}>{announcements[state.announcement]()}</div>
      {isNoticeOpen && isAi && notice && <NoticeCard notice={notice} />}
      {access.mode === 'loading' && <Loading label={strings.loadingAccess} />}
      {access.mode === 'search' && <SearchHint />}
      {state.isRestored && <InlineMessage kind="info">{strings.restored} {state.hasLostFiles && strings.filesLost}</InlineMessage>}
      {isAi && state.isNoticeNeeded && notice ? (
        <NoticeCard notice={notice}
          onConfirm={() => { assistant.confirmNotice().catch(() => undefined); focus.toBox(); }}
          onDecline={() => { assistant.declineAi(); focus.toBox(); }} />
      ) : count === 0 && !working && access.mode !== 'loading' && <Welcome />}
      <ol className={styles.turns}>
        {turns.map((turn, index) => (
          <li key={turn.id} ref={index === count - 1 && !working ? newest : undefined}><TurnView turn={turn} isNewest={index === count - 1 && !working} /></li>
        ))}
        {working && <li ref={newest}><Working working={working} onCancel={() => { assistant.cancel(); focus.toBox(); }} /></li>}
      </ol>
      <PauseCommand />
    </div>
  );
};

/** Only a pause and the user's own choice are explained. "Not set up" and "off" look like a normal search. */
const SearchHint: React.FC = () => {
  const { state: { access } } = useAssistant();
  if (access.mode !== 'search' || (access.reason !== 'paused' && access.reason !== 'declined')) {
    return null;
  }
  return <InlineMessage kind="info">{access.reason === 'paused' ? strings.searchPaused : strings.searchDeclined}</InlineMessage>;
};

/** Always there: the question field and the way to a person. */
const PanelFooter: React.FC = () => {
  const { assistant, state } = useAssistant();
  const createTicket = useCreateTicket(assistant);
  const ticket = (
    <DefaultButton iconProps={{ iconName: 'Ticket' }} text={strings.createTicket} onClick={createTicket}
      ariaDescription={state.turns.length > 0 ? strings.createTicketLong : undefined} />
  );
  return (
    <div className={styles.footer}>
      {state.access.mode === 'ai' && state.isNoticeNeeded ? ticket : <QuestionBox>{ticket}</QuestionBox>}
    </div>
  );
};
