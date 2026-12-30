import { Icon } from '@fluentui/react';
import * as React from 'react';
import type { IAssistantFile } from '../../ai/attachments';
import type { IFailure, ISourceView, ITurn, TurnResult } from '../../ai/assistant/types';
import type { AiProblem } from '../../ai/errors';
import { Badge, DefaultButton, formatDate, formatDateTime, InlineMessage, RobotMark } from '../../components';
import type { IArticle } from '../../domain';
import { assistantStrings as strings, format, sharedStrings } from '../../loc';
import type { AppHelpTopic } from '../../rules';
import { AnswerText } from './AnswerText';
import styles from './Assistant.module.scss';
import { Feedback } from './Feedback';
import { FileList } from './FileList';
import { PanelLink, usePanelFocus } from './panelFocus';
import { useAssistant } from './useAssistant';

export const Question: React.FC<{ text: string; files?: IAssistantFile[] }> = ({ text, files }) => (
  <div className={styles.userQuestion}>
    <span className={styles.visuallyHidden}>{strings.you}: </span>{text}
    {files && files.length > 0 && <FileList files={files} />}
  </div>
);

/** The left side of the chat: the picture of the assistant, and beside it what it says. */
export const FromAssistant: React.FC<{ children?: React.ReactNode }> = ({ children }) => (
  <div className={styles.fromAssistant}>
    <span className={styles.avatar}><RobotMark size={32} /></span>
    <div className={styles.said}>{children}</div>
  </div>
);

/** What the assistant read in the files. It is no answer: it shows the person whether the right thing was recognised. */
const FileReading: React.FC<{ text: string | undefined }> = ({ text }) => (text === undefined ? null : (
  <div className={styles.reading}>
    <Icon iconName="Attach" aria-hidden="true" />
    <div>
      <h2 className={styles.smallTitle}>{strings.fileShows}</h2>
      <p>{text || strings.fileUnreadable}</p>
    </div>
  </div>
));

export const TurnView: React.FC<{ turn: ITurn; isNewest: boolean }> = ({ turn, isNewest }) => {
  const entry = React.useRef<HTMLElement>(null);
  return (
    <article ref={entry} tabIndex={-1} className={`${styles.turn} ${styles.entry}`} aria-label={turn.question}>
      <Question text={turn.question} files={turn.files} />
      <FromAssistant><Result turn={turn} isNewest={isNewest} toAnswer={() => entry.current?.focus({ preventScroll: true })} /></FromAssistant>
    </article>
  );
};

const Result: React.FC<{ turn: ITurn; isNewest: boolean; toAnswer: () => void }> = ({ turn, isNewest, toAnswer }) => {
  const { result } = turn;
  switch (result.kind) {
    case 'answer': return <Answer turn={turn} result={result} isNewest={isNewest} toAnswer={toAnswer} />;
    case 'not_found': return result.help ? <AppHelp topic={result.help} /> : <Plain title={strings.notFoundTitle} text={strings.notFoundText}><FileReading text={result.response.attachment_summary} /></Plain>;
    case 'blocked': return <Plain title={strings.blockedTitle} text={strings.blockedText} />;
    case 'failed': return (
      <>
        <Failure turnId={turn.id} failure={result.failure} isNewest={isNewest} />
        <Articles articles={result.articles} />
      </>
    );
    default: return (
      <>
        {result.help && <AppHelp topic={result.help} />}
        {(!result.help || !!result.articles?.length) && <Articles articles={result.articles} />}
      </>
    );
  }
};

const Answer: React.FC<{
  turn: ITurn; result: Extract<TurnResult, { kind: 'answer' }>; isNewest: boolean; toAnswer: () => void;
}> = ({ turn, result, isNewest, toAnswer }) => {
  const focus = usePanelFocus();
  const { assistant, state } = useAssistant();
  const { response, sources, isPartial } = result;
  const sourceId = (ref: number): string => `hd-source-${turn.id}-${ref}`;
  return (
    <div className={styles.reply}>
      <p className={styles.aiLine}><Badge tone="info">{strings.aiLabel}</Badge> <span>{strings.aiHint}</span></p>
      <FileReading text={response.attachment_summary} />
      <AnswerText answer={response.answer} sources={sources} onSource={ref => document.getElementById(sourceId(ref))?.focus()} />
      {isPartial ? <InlineMessage kind="warning">{strings.partlyCovered}</InlineMessage> : <p className={styles.based}>{strings.basedOn}</p>}
      <h2 className={styles.smallTitle}>{strings.sources}</h2>
      <ol className={styles.sources}>
        {sources.map(source => <Source key={source.ref} id={sourceId(source.ref)} source={source} />)}
      </ol>
      <Feedback turnId={turn.id} result={result} isNewest={isNewest} toAnswer={toAnswer} />
      {isNewest && response.follow_up_questions.length > 0 && (
        <>
          <h2 className={styles.smallTitle}>{strings.followUps}</h2>
          <ul className={styles.suggestions}>
            {response.follow_up_questions.map(question => (
              <li key={question}>
                <button type="button" className={styles.suggestion} disabled={!!state.working} onClick={() => { focus.follow(); assistant.ask(question).catch(() => undefined); }}>{question}</button>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
};

const Source: React.FC<{ id: string; source: ISourceView }> = ({ id, source }) => (
  <li value={source.ref} className={styles.source}>
    {source.articleKey ? <PanelLink id={id} to={`/knowledge/${source.articleKey}`}>{source.title}</PanelLink> : source.url ? (
      <a id={id} href={source.url} target="_blank" rel="noopener noreferrer" data-interception="off">
        {source.title}<span className={styles.visuallyHidden}> {sharedStrings.opensInNewTab}</span>
      </a>
    ) : <span id={id} tabIndex={-1}>{source.title} {strings.sourceNoLink}</span>}
    {source.lastModified && <span className={styles.meta}> {format(strings.sourceUpdated, formatDate(source.lastModified))}</span>}
  </li>
);

/** A fixed text of the app, not of the AI: so it carries no AI label and needs no verdict. */
const AppHelp: React.FC<{ topic: AppHelpTopic }> = ({ topic }) => (
  <div className={styles.reply}>
    <h2 className={styles.smallTitle}>{strings[`help_${topic}_title` as const]}</h2>
    <p>{strings[`help_${topic}` as const]}</p>
    {HELP_WITH_LINK.indexOf(topic) >= 0 && <p><PanelLink to="/tickets">{strings.helpOpenTickets}</PanelLink></p>}
  </div>
);
const HELP_WITH_LINK: readonly AppHelpTopic[] = ['files', 'reopen', 'escalate', 'close', 'due', 'reply', 'status', 'statuses', 'tat'];

const Plain: React.FC<{ title: string; text: string; children?: React.ReactNode }> = ({ title, text, children }) => (
  <div className={styles.reply}>
    {children}
    <h2 className={styles.smallTitle}>{title}</h2>
    <p>{text}</p>
  </div>
);

/** What the user can do differs, so each group of failures has its own sentence. Technical causes stay with the administrators. */
export function failureText(problem: AiProblem): string {
  switch (problem) {
    case 'time_out': return strings.fail_time_out;
    case 'offline': return strings.fail_offline;
    case 'unreachable': return strings.fail_unreachable;
    case 'busy': return strings.fail_busy;
    case 'user_limit': return strings.fail_user_limit;
    case 'monthly_limit': return strings.fail_monthly_limit;
    case 'sign_in':
    case 'token_sign_in': return strings.fail_sign_in;
    case 'access_refused':
    case 'token_user_not_allowed': return strings.fail_access;
    case 'articles_unavailable': return strings.fail_library;
    case 'token_not_approved':
    case 'token_api_not_found': return strings.fail_not_approved;
    case 'invalid_request': return strings.fail_invalid;
    default: return strings.fail_unavailable;
  }
}

const SIGN_IN: readonly AiProblem[] = ['sign_in', 'token_sign_in'];
/** Nothing changes by asking again: somebody has to change something first, or a limit has to end. */
const FINAL: readonly AiProblem[] = [
  'access_refused', 'token_user_not_allowed', 'token_not_approved', 'token_api_not_found', 'invalid_request', 'user_limit', 'monthly_limit'
];

const Failure: React.FC<{ turnId: string; failure: IFailure; isNewest: boolean }> = ({ turnId, failure, isNewest }) => {
  const { assistant, state } = useAssistant();
  const focus = usePanelFocus();
  const { problem, reference, retryAt } = failure;
  const isSignIn = SIGN_IN.indexOf(problem) >= 0;
  const canRetry = isNewest && FINAL.indexOf(problem) < 0;
  return (
    <div className={styles.reply}>
      <InlineMessage kind={isSignIn ? 'info' : 'warning'}>
        {failureText(problem)}
        {retryAt && <> {format(strings.tryAgainAt, formatDateTime(retryAt))}</>}
        {reference && <span className={styles.meta}> {format(strings.reference, reference)}</span>}
      </InlineMessage>
      {canRetry && (
        <DefaultButton text={isSignIn ? strings.signIn : strings.retry} disabled={!!state.working}
          onClick={() => { focus.follow(); assistant.retry(turnId).catch(() => undefined); }} />
      )}
    </div>
  );
};

const Articles: React.FC<{ articles: IArticle[] | undefined }> = ({ articles }) => {
  if (!articles) {
    return <InlineMessage kind="warning">{strings.articlesFailed}</InlineMessage>;
  }
  if (articles.length === 0) {
    return <div className={styles.reply}><p><strong>{strings.noArticles}</strong> {strings.noArticlesHint}</p></div>;
  }
  return (
    <div className={styles.reply}>
      <h2 className={styles.smallTitle}>{strings.articlesTitle}</h2>
      <ul className={styles.sources}>
        {articles.map(article => (
          <li key={article.id} className={styles.source}>
            <PanelLink to={`/knowledge/${article.key || article.id}`}>{article.title}</PanelLink>
            {article.summary && <div className={styles.meta}>{article.summary}</div>}
          </li>
        ))}
      </ul>
    </div>
  );
};
