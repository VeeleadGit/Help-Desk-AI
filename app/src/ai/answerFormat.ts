/**
 * The format of an answer: paragraphs, lists, bold, code and [n] source marks. Nothing else.
 * Links, images and HTML are removed by the backend; whatever is left is shown as the plain text it is, never as HTML.
 */
export type Inline =
  | { kind: 'text' | 'bold' | 'code'; text: string }
  /** Number of a source. */
  | { kind: 'source'; ref: number };

export type Block =
  | { kind: 'paragraph'; content: Inline[] }
  | { kind: 'list'; isOrdered: boolean; start: number; items: Inline[][] }
  | { kind: 'code'; text: string };

const BULLET = /^\s*[-*\u2022]\s+(.*)$/;
const NUMBER = /^\s*(\d{1,3})[.)]\s+(.*)$/;

export function parseAnswer(answer: string, refs: readonly number[]): Block[] {
  const blocks: Block[] = [];
  let paragraph: string[] = [];
  const endParagraph = (): void => {
    if (paragraph.length > 0) {
      blocks.push({ kind: 'paragraph', content: parseInline(paragraph.join('\n'), refs) });
      paragraph = [];
    }
  };
  const lines = answer.replace(/\r\n?/g, '\n').split('\n');
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (/^\s*```/.test(line)) {
      endParagraph();
      const code: string[] = [];
      while (++i < lines.length && !/^\s*```/.test(lines[i])) {
        code.push(lines[i]);
      }
      blocks.push({ kind: 'code', text: code.join('\n') });
      continue;
    }
    const bullet = BULLET.exec(line);
    const numbered = bullet ? null : NUMBER.exec(line);
    if (bullet || numbered) {
      endParagraph();
      const isOrdered = !!numbered;
      const last = blocks[blocks.length - 1];
      const item = parseInline(numbered ? numbered[2] : (bullet as RegExpExecArray)[1], refs);
      if (last?.kind === 'list' && last.isOrdered === isOrdered) {
        last.items.push(item);
      } else {
        blocks.push({ kind: 'list', isOrdered, start: numbered ? Number(numbered[1]) : 1, items: [item] });
      }
    } else if (!line.trim()) {
      endParagraph();
    } else {
      paragraph.push(line.trim());
    }
  }
  endParagraph();
  return blocks;
}

function parseInline(text: string, refs: readonly number[]): Inline[] {
  const result: Inline[] = [];
  const add = (item: Inline): void => {
    const last = result[result.length - 1];
    if (item.kind === 'text' && last?.kind === 'text') {
      last.text += item.text;
    } else if (item.kind === 'source' || item.text) {
      result.push(item);
    }
  };
  const pattern = /\*\*([^*\n]+)\*\*|`([^`\n]+)`|\[(\d{1,2})\]/g;
  let position = 0;
  for (let match = pattern.exec(text); match; match = pattern.exec(text)) {
    add({ kind: 'text', text: text.slice(position, match.index) });
    position = match.index + match[0].length;
    if (match[1] !== undefined) {
      add({ kind: 'bold', text: match[1] });
    } else if (match[2] !== undefined) {
      add({ kind: 'code', text: match[2] });
    } else {
      const ref = Number(match[3]);
      // A mark without a source would look like evidence that does not exist.
      add(refs.indexOf(ref) >= 0 ? { kind: 'source', ref } : { kind: 'text', text: '' });
    }
  }
  add({ kind: 'text', text: text.slice(position) });
  return result;
}

/** The answer as text for the ticket, the clipboard and the log. */
export function answerToText(answer: string): string {
  return answer.replace(/\*\*([^*\n]+)\*\*/g, '$1').replace(/`([^`\n]+)`/g, '$1').trim();
}
