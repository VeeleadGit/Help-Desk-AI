import type { CategoryOption, Priority } from "../../contract";
import { limitLength, removeInvisible } from "../text/plainText";
import { PRIORITIES } from "./prompt";

export interface CheckedAnswer {
  coverage: "full" | "partial" | "none";
  /** Empty when no valid source is named, whatever the model claims. */
  answer: string;
  /** Article numbers of the prompt, in the order of the new marks [1], [2], ... in the answer. */
  citedRefs: number[];
  followUpQuestions: string[];
  subject: string;
  description: string;
  category: string;
  subcategory: string;
  priority: Priority | undefined;
}

export const MAX_SOURCES = 5;
/** Limit of the contract. */
const MAX_ANSWER = 6_000;
/** Longer output is cut before it is cleaned. */
const MAX_RAW = 12_000;

/** Checks and cleans the model's output. The model is treated as an untrusted writer. Undefined = not usable. */
export function checkAnswer(raw: string, knownRefs: ReadonlySet<number>, categories: readonly CategoryOption[]): CheckedAnswer | undefined {
  let output: Record<string, unknown>;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return undefined;
    output = parsed as Record<string, unknown>;
  } catch {
    return undefined;
  }
  const coverage = output["coverage"];
  if (coverage !== "full" && coverage !== "partial" && coverage !== "none") return undefined;

  const cited = renumberSources(cleanAnswer(text(output["answer"])), knownRefs);
  const usable = coverage !== "none" && cited.refs.length > 0 && /[\p{L}\p{N}]/u.test(cited.text.replace(/\[\d+\]/g, ""));
  const { category, subcategory } = matchCategory(text(output["category"]), text(output["subcategory"]), categories);
  const questions = Array.isArray(output["follow_up_questions"]) ? output["follow_up_questions"] : [];

  return {
    coverage: usable ? coverage : "none",
    answer: usable ? cited.text : "",
    citedRefs: usable ? cited.refs : [],
    followUpQuestions: usable
      ? questions.map((question) => limitLength(oneLine(cleanPlain(text(question))), 200)).filter((question) => question !== "").slice(0, 3)
      : [],
    subject: limitLength(oneLine(cleanPlain(text(output["subject"]))), 200),
    description: limitLength(cleanPlain(text(output["description"])), 4_000),
    category,
    subcategory,
    priority: PRIORITIES.find((priority) => priority === output["priority"]),
  };
}

/** Keeps paragraphs, lists, bold and code. Removes HTML, links, images and addresses, also inside code. */
export function cleanAnswer(source: string): string {
  const cleaned = removeAddresses(removeHtml(removeInvisible(limitLength(source, MAX_RAW))))
    .replace(/^ {0,3}#{1,6} +([^\n#]{1,500})#*$/gm, "**$1**")
    .replace(/^ {0,3}(?:-{3,}|\*{3,}|_{3,}|={3,}) *$/gm, "")
    .replace(/\n{3,}/g, "\n\n")
    // [1, 2] and [1][2] mean the same. Done before the cut, because it makes the text longer; no later step does.
    .replace(/\[(\d{1,3}(?:\s*[,;]\s*\d{1,3})+)\]/g, (_match, list: string) => list.split(/[,;]/).map((part) => `[${part.trim()}]`).join(""))
    .trim();
  if (cleaned.length <= MAX_ANSWER) return cleaned;
  // The cut can leave half a source mark at the end.
  return limitLength(cleaned, MAX_ANSWER).replace(/ ?\[\d*$/, "");
}

/** Plain text for ticket fields: additionally without source marks and formatting. */
export function cleanPlain(source: string): string {
  return removeAddresses(removeHtml(removeInvisible(limitLength(source, MAX_RAW))))
    .replace(/\s?\[\d+\]/g, "")
    .replace(/\*\*|`/g, "")
    .trim();
}

const ELEMENT =
  "a|abbr|address|applet|area|article|aside|audio|b|base|bdi|bdo|blockquote|body|br|button|canvas|caption|center|cite|code|col|colgroup|data|datalist|dd|del|details|dfn|dialog|div|dl|dt|em|embed|fieldset|figcaption|figure|font|footer|form|frame|frameset|h[1-6]|head|header|hr|html|i|iframe|img|input|ins|kbd|label|legend|li|link|main|map|mark|marquee|math|menu|meta|meter|nav|noscript|object|ol|optgroup|option|output|p|param|picture|pre|progress|q|rp|rt|ruby|s|samp|script|section|select|slot|small|source|span|strike|strong|style|sub|summary|sup|svg|table|tbody|td|template|textarea|tfoot|th|thead|time|title|tr|track|tt|u|ul|var|video|wbr|xml";
const KNOWN_TAG = new RegExp(`</?(?:${ELEMENT})(?:[\\s/][^<>]*)?>`, "gi");

function removeHtml(source: string): string {
  let current = source;
  // Repeated, because removing one tag can form another: <scr<b>ipt>.
  for (let round = 0; round < 5; round += 1) {
    const next = current
      .replace(/<!--[\s\S]*?(?:-->|$)/g, "")
      .replace(/<(script|style)\b[\s\S]*?(?:<\/\1\s*>|$)/gi, "")
      .replace(KNOWN_TAG, "");
    if (next === current) break;
    current = next;
  }
  // Placeholders such as <user name> are common in instructions. They stay readable, but not as markup.
  return current.replace(/<(\/?[A-Za-z!?][^<>\n]{0,60})>/g, "{$1}").replace(/<(?=[A-Za-z/!?])/g, "< ");
}

/** All repetitions have a limit, so that hostile text cannot make these expressions slow. */
function removeAddresses(source: string): string {
  return source
    .replace(/!\[([^[\]\n]{0,300})\]\([^)\n]{0,2000}\)?/g, "$1")
    .replace(/!\[([^[\]\n]{0,300})\]\[[^[\]\n]{0,300}\]/g, "$1")
    .replace(/\[([^[\]\n]{1,300})\]\((?:[^()\n]|\([^()\n]{0,200}\)){0,2000}\)?/g, (_match, label: string) => (/^\d+$/.test(label) ? `[${label}]` : label))
    .replace(/^ {0,3}\[[^[\]\n]{1,300}\]:[ \t]{0,20}\S.*$/gm, "")
    .replace(/\[([^[\]\n]{1,300})\]\[[^[\]\n]{0,300}\]/g, (match, label: string) => (/^[\d,; ]+$/.test(label) ? match : label))
    .replace(/\b(?:https?|ftps?|file|wss?|ms-[a-z-]{1,30}):\/{0,2}[^\s<>()"'`\]]+/gi, "(see the source article)")
    .replace(/\b(?:javascript|vbscript|data|mailto|tel):[^\s<>()"'`\]]+/gi, "")
    .replace(/(?<![\w@/.])www\.[^\s<>()"'`\]]+/gi, "(see the source article)")
    .replace(/(?:\(see the source article\)[ ,;]{0,5}){2,}/g, "(see the source article) ");
}

function renumberSources(answer: string, known: ReadonlySet<number>): { text: string; refs: number[] } {
  const refs: number[] = [];
  const text = answer.replace(/ ?\[(\d+)\]/g, (match: string, digits: string) => {
    const ref = Number(digits);
    if (!known.has(ref)) return "";
    let position = refs.indexOf(ref);
    if (position < 0) {
      if (refs.length >= MAX_SOURCES) return "";
      position = refs.push(ref) - 1;
    }
    return `${match.startsWith(" ") ? " " : ""}[${position + 1}]`;
  });
  return { text: text.trim(), refs };
}

function matchCategory(category: string, subcategory: string, options: readonly CategoryOption[]): { category: string; subcategory: string } {
  const same = (left: string, right: string): boolean => left.trim().toLowerCase() === right.trim().toLowerCase();
  const found = category.trim() === "" ? undefined : options.find((option) => same(option.name, category));
  const foundSub = subcategory.trim() === "" ? undefined : found?.subcategories.find((name) => same(name, subcategory));
  return { category: found?.name ?? "", subcategory: foundSub ?? "" };
}

function text(value: unknown): string {
  return typeof value === "string" ? value : "";
}

export function oneLine(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}
