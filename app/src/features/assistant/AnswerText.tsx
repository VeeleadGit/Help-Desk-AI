import * as React from 'react';
import { type Inline, parseAnswer } from '../../ai/answerFormat';
import type { ISourceView } from '../../ai/assistant/types';
import { assistantStrings as strings, format } from '../../loc';
import styles from './Assistant.module.scss';

/** Shows the answer as React elements. Nothing in it is ever handled as HTML or as a link. */
export const AnswerText: React.FC<{ answer: string; sources: ISourceView[]; onSource: (ref: number) => void }> = ({ answer, sources, onSource }) => {
  const blocks = React.useMemo(() => parseAnswer(answer, sources.map(source => source.ref)), [answer, sources]);
  const inline = (content: Inline[]): React.ReactNode => content.map((item, index) => {
    switch (item.kind) {
      case 'bold': return <strong key={index}>{item.text}</strong>;
      case 'code': return <code key={index}>{item.text}</code>;
      case 'source': return (
        <button key={index} type="button" className={styles.mark} onClick={() => onSource(item.ref)}
          aria-label={format(strings.sourceMark, item.ref, sources.find(source => source.ref === item.ref)?.title ?? '')}>[{item.ref}]</button>
      );
      default: return <React.Fragment key={index}>{item.text}</React.Fragment>;
    }
  });
  return (
    <div className={styles.answer}>
      {blocks.map((block, index) => {
        switch (block.kind) {
          case 'code': return <pre key={index} tabIndex={0}>{block.text}</pre>;
          case 'paragraph': return <p key={index}>{inline(block.content)}</p>;
          default: {
            const items = block.items.map((item, i) => <li key={i}>{inline(item)}</li>);
            return block.isOrdered ? <ol key={index} start={block.start}>{items}</ol> : <ul key={index}>{items}</ul>;
          }
        }
      })}
    </div>
  );
};
