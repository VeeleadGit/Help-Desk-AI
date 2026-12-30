/** Turns a document into parts that are small enough to send, and picks those that fit the question. No SharePoint and no backend here. */

export interface ITextBlock {
  /** 1 to 6 for a heading, 0 for other text. */
  level: number;
  text: string;
}

export interface IPassage {
  heading: string;
  text: string;
}

const TARGET = 1400;
const MAX = 1800;
const MAX_HEADING = 300;
const MAX_PASSAGES = 300;
const IGNORED = 'script,style,noscript,template,head,title,iframe,frame,object,embed,applet,svg,math,canvas,audio,video,select,textarea,button,input,[hidden],[aria-hidden="true"]';
const BLOCKS = new Set(('address article aside blockquote body dd details div dl dt figcaption figure footer form h1 h2 h3 h4 h5 h6 header hr li main nav ol p pre section '
  + 'summary table tbody tfoot thead tr ul').split(' '));
const HIDDEN = /(?:^|;)(?:display:none|visibility:(?:hidden|collapse)|opacity:0(?:\.0+)?(?=$|;|!)|font-size:0(?:\.0+)?(?:px|pt|em|rem|%)?(?=$|;|!)|(?:text-indent|left|top):-\d{3,})/;
/** Characters without a width can hide words from a reader. As numbers, because nobody could see them in this file. */
const INVISIBLE = [[0x00, 0x08], [0x0b, 0x0c], [0x0e, 0x1f], [0x7f, 0x9f], [0xad, 0xad], [0x200b, 0x200f], [0x202a, 0x202e], [0x2060, 0x206f], [0xfeff, 0xfeff], [0xe0000, 0xe007f]];

/** The text that a reader can see. Hidden parts are left out, so that an author cannot write to the model behind the reader's back. */
export function blocksOfHtml(html: string): ITextBlock[] {
  // A parsed document loads nothing and runs nothing.
  const { body } = new DOMParser().parseFromString(html, 'text/html');
  body.querySelectorAll(IGNORED).forEach(element => element.remove());
  body.querySelectorAll<HTMLElement>('[style]').forEach(element => {
    if (HIDDEN.test((element.getAttribute('style') ?? '').toLowerCase().replace(/\/\*.*?\*\//g, '').replace(/\s+/g, ''))) {
      element.remove();
    }
  });
  const blocks: ITextBlock[] = [];
  let buffer = '';
  let level = 0;
  const flush = (): void => {
    const text = tidy(buffer);
    if (/[\p{L}\p{N}]/u.test(text)) {
      blocks.push({ level, text });
    }
    buffer = '';
    level = 0;
  };
  const visit = (node: Node, isPreformatted: boolean): void => {
    if (node.nodeType === Node.TEXT_NODE) {
      buffer += isPreformatted ? node.textContent ?? '' : (node.textContent ?? '').replace(/\s+/g, ' ');
      return;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) {
      return;
    }
    const name = node.nodeName.toLowerCase();
    const isBlock = BLOCKS.has(name);
    if (isBlock) {
      flush();
    }
    const heading = /^h([1-6])$/.exec(name);
    if (heading) {
      level = Number(heading[1]);
    } else if (name === 'li') {
      buffer = '- ';
    } else if (name === 'br') {
      buffer += '\n';
    } else if ((name === 'td' || name === 'th') && buffer) {
      buffer += ' | ';
    }
    node.childNodes.forEach(child => visit(child, isPreformatted || name === 'pre'));
    if (isBlock) {
      flush();
    }
  };
  visit(body, false);
  flush();
  return blocks;
}

/** Plain text and Markdown: paragraphs, and lines that begin with # as headings. */
export function blocksOfText(text: string): ITextBlock[] {
  return text.replace(/\r\n?/g, '\n').split(/\n\s*\n|\n(?=#{1,6} )|(?<=^#{1,6} .*)\n/m).map(tidy).filter(part => /[\p{L}\p{N}]/u.test(part)).map(part => {
    const heading = /^(#{1,6}) +([^\n]+)$/.exec(part);
    return heading ? { level: heading[1].length, text: heading[2] } : { level: 0, text: part };
  });
}

/** Splits at headings first, then between paragraphs, then between sentences. */
export function splitIntoPassages(blocks: readonly ITextBlock[]): IPassage[] {
  const passages: IPassage[] = [];
  const headings: string[] = [];
  let heading = '';
  let text = '';
  const close = (): void => {
    if (text.trim()) {
      passages.push({ heading, text: text.trim() });
    }
    text = '';
  };
  for (const block of blocks) {
    if (block.level > 0) {
      close();
      headings.length = Math.min(headings.length, block.level - 1);
      headings[block.level - 1] = block.text.replace(/\s+/g, ' ').slice(0, 200);
      heading = headings.filter(Boolean).join(' > ').slice(0, MAX_HEADING);
      continue;
    }
    for (const piece of splitLong(block.text)) {
      if (text && text.length + piece.length + 1 > MAX) {
        close();
      }
      text += (text ? '\n' : '') + piece;
      if (text.length >= TARGET) {
        close();
      }
    }
  }
  close();
  // A document of headings only still says something.
  return (passages.length === 0 && heading ? [{ heading, text: heading }] : passages).slice(0, MAX_PASSAGES);
}

export interface IDocumentText {
  title: string;
  passages: IPassage[];
}

/** Limits below those of the API contract: they keep an answer quick and cheap. */
export const PICK_LIMITS = { documents: 6, perDocument: 5, letters: 24000 };

/** The best passages of the best documents, in the order in which they stand in the document. `index` is the place in the list. */
export function pickPassages(documents: readonly IDocumentText[], words: readonly string[]): { index: number; passages: IPassage[] }[] {
  const stems = Array.from(new Set(words.flatMap(word => normalize(word).split(' ')).filter(word => word.length > 1).map(stemOf)));
  const all = documents.flatMap((document, index) => document.passages.map((passage, position) => ({
    index, position, passage, text: ` ${normalize(passage.text)}`, near: ` ${normalize(`${document.title} ${passage.heading}`)}`
  })));
  const has = (text: string, stem: string): boolean => text.indexOf(` ${stem}`) >= 0;
  // A word that stands everywhere says little.
  const weights = stems.map(stem => Math.log(1 + all.length / (1 + all.filter(({ text, near }) => has(text, stem) || has(near, stem)).length)));
  const scored = all.map(item => ({
    ...item, score: stems.reduce((sum, stem, i) => sum + weights[i] * ((has(item.text, stem) ? 1 : 0) + (has(item.near, stem) ? 0.7 : 0)), 0)
  }));
  const best = documents.map((_document, index) => {
    const own = scored.filter(item => item.index === index);
    return { index, score: Math.max(0, ...own.map(item => item.score)), own };
  }).filter(({ own }) => own.length > 0)
    // The order of SharePoint decides between equals.
    .sort((a, b) => b.score - a.score || a.index - b.index).slice(0, PICK_LIMITS.documents);
  const chosen = new Map<number, typeof scored>();
  let letters = 0;
  // Every document gets its best passage before one gets its second.
  for (let round = 0; round < PICK_LIMITS.perDocument; round++) {
    for (const { index, own } of best) {
      const item = own.slice().sort((a, b) => b.score - a.score || a.position - b.position)[round];
      // SharePoint finds other forms of a word too. Then the beginning of the document is sent.
      if (item && (item.score > 0 || round < 2) && letters + item.passage.text.length <= PICK_LIMITS.letters) {
        letters += item.passage.text.length;
        chosen.set(index, [...(chosen.get(index) ?? []), item]);
      }
    }
  }
  return best.filter(({ index }) => chosen.has(index)).map(({ index }) => ({
    index, passages: (chosen.get(index) ?? []).sort((a, b) => a.position - b.position).map(({ passage }) => passage)
  }));
}

function splitLong(text: string): string[] {
  const pieces: string[] = [];
  let rest = text;
  while (rest.length > MAX) {
    const window = rest.slice(0, TARGET);
    const end = Math.max(window.lastIndexOf('\n'), window.lastIndexOf('. '), window.lastIndexOf('? '), window.lastIndexOf('! '));
    const space = window.lastIndexOf(' ');
    const cut = end > TARGET / 2 ? end + 1 : space > TARGET / 2 ? space : TARGET;
    pieces.push(rest.slice(0, cut).trim());
    rest = rest.slice(cut).trimStart();
  }
  return rest ? [...pieces, rest] : pieces;
}

function withoutInvisible(text: string): string {
  return Array.from(text).filter(letter => {
    const code = letter.codePointAt(0) ?? 0;
    return !INVISIBLE.some(([from, to]) => code >= from && code <= to);
  }).join('');
}

function tidy(text: string): string {
  return withoutInvisible(text).replace(/[ \t\u00a0]+/g, ' ').replace(/ *\n */g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}

const normalize = (text: string): string => text.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

/** "printers" and "printing" both begin with "print". Enough for a comparison, and no word becomes shorter than four letters. */
const stemOf = (word: string): string => {
  const short = word.replace(/(ings?|ers?|ed|es|s)$/, '');
  return short.length >= 4 ? short : word;
};
