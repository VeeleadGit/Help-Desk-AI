import { Parser } from "htmlparser2";
import { removeInvisible } from "./plainText";

export interface TextBlock {
  /** Level 1 to 6 for a heading, 0 for other text. */
  level: number;
  text: string;
}

const IGNORED = new Set([
  "script", "style", "noscript", "template", "head", "title", "iframe", "frame", "object", "embed", "applet", "svg", "math", "canvas", "audio", "video",
  "select", "textarea", "button", "input",
]);
const BLOCKS = new Set([
  "address", "article", "aside", "blockquote", "body", "dd", "details", "div", "dl", "dt", "figcaption", "figure", "footer", "form", "h1", "h2", "h3",
  "h4", "h5", "h6", "header", "hr", "html", "li", "main", "nav", "ol", "p", "pre", "section", "summary", "table", "tbody", "tfoot", "thead", "tr", "ul",
]);

/**
 * Extracts the text that a reader can see. Hidden elements, comments, scripts, image descriptions and link addresses are left
 * out, so an author cannot place instructions for the model that nobody else can see.
 */
export function htmlToBlocks(html: string): TextBlock[] {
  const blocks: TextBlock[] = [];
  let buffer = "";
  let level = 0;
  let hiddenDepth = 0;
  let preformatted = 0;
  const open: { hidden: boolean }[] = [];

  const flush = (): void => {
    const text = tidy(buffer);
    if (/[\p{L}\p{N}]/u.test(text)) blocks.push({ level, text });
    buffer = "";
    level = 0;
  };

  const parser = new Parser(
    {
      onopentag(name, attributes) {
        const hidden = IGNORED.has(name) || isHidden(attributes);
        open.push({ hidden });
        if (hidden) hiddenDepth += 1;
        if (hiddenDepth > 0) return;
        if (BLOCKS.has(name)) flush();
        const heading = /^h([1-6])$/.exec(name);
        if (heading) level = Number(heading[1]);
        else if (name === "li") buffer = "- ";
        else if (name === "br") buffer += "\n";
        else if (name === "pre") preformatted += 1;
        else if ((name === "td" || name === "th") && buffer !== "") buffer += " | ";
      },
      ontext(text) {
        if (hiddenDepth === 0) buffer += preformatted > 0 ? text : text.replace(/\s+/g, " ");
      },
      onclosetag(name) {
        const wasHidden = open.pop()?.hidden ?? false;
        if (hiddenDepth === 0) {
          if (name === "pre") preformatted = Math.max(0, preformatted - 1);
          if (BLOCKS.has(name)) flush();
        }
        if (wasHidden) hiddenDepth -= 1;
      },
    },
    { decodeEntities: true, lowerCaseTags: true, lowerCaseAttributeNames: true },
  );
  parser.end(html);
  flush();
  return blocks;
}

function isHidden(attributes: Record<string, string>): boolean {
  if ("hidden" in attributes || attributes["aria-hidden"] === "true") return true;
  const style = (attributes["style"] ?? "").toLowerCase().replace(/\/\*.*?\*\//g, "").replace(/\s+/g, "");
  return /(?:^|;)(?:display:none|visibility:(?:hidden|collapse)|opacity:0(?:\.0+)?(?=$|;|!)|font-size:0(?:\.0+)?(?:px|pt|em|rem|%)?(?=$|;|!)|(?:text-indent|left|top):-\d{3,})/.test(style);
}

function tidy(text: string): string {
  return removeInvisible(text)
    .replace(/[ \t\u00A0]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
