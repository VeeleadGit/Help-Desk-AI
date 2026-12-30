import { DOMParser, XMLSerializer } from "@xmldom/xmldom";
import JSZip from "jszip";

/** Transitional and strict WordprocessingML. */
const WORD = new Set(["http://schemas.openxmlformats.org/wordprocessingml/2006/main", "http://purl.oclc.org/ooxml/wordprocessingml/main"]);
const COMPATIBILITY = new Set(["http://schemas.openxmlformats.org/markup-compatibility/2006"]);

/** Element names that can make Word show something else than the converter reads. Names cannot be written in another way in XML. */
export const HIDING_MARKS = /[<:](?:vanish|hidden|AlternateContent)\b/;

const MAX_DEPTH = 300;

/**
 * Removes the text that Word does not show, so that nobody can approve an article without seeing all of it:
 * - text with the font effect "hidden", set directly or through a style, and hidden table rows,
 * - replacement content for old programs that differs from what Word shows. The converter reads only the replacement.
 * It uses the same zip and XML libraries as the converter, so both see the same document.
 */
export async function removeHiddenText(file: Buffer): Promise<Buffer> {
  const zip = await JSZip.loadAsync(file);
  const parts: { name: string; root: Element; document: Document }[] = [];
  const sheets: StyleSheet[] = [];
  for (const entry of Object.values(zip.files)) {
    if (entry.dir) continue;
    const text = new TextDecoder("utf-8").decode(await entry.async("uint8array")).replace(/^\uFEFF/, "");
    // Every part with text or styles, whatever its name: a mark in the styles can hide text in another part.
    if (!text.trimStart().startsWith("<") || !/[<:](?:styles|r|tr|AlternateContent)\b/.test(text)) continue;
    const document = parse(text);
    const root = document.documentElement;
    checkDepth(root);
    if (isWord(root, "styles")) sheets.push(new StyleSheet(root));
    else parts.push({ name: entry.name, root, document });
  }

  for (const { name, root, document } of parts) {
    for (const row of all(root, WORD, "tr")) {
      if (isOn(child(child(row, "trPr"), "hidden"))) row.parentNode?.removeChild(row);
    }
    const known: StyleIds = new Map();
    for (const run of all(root, WORD, "r")) {
      if (!isHidden(run, sheets, known)) continue;
      // Field marks stay: they carry no text, and the converter needs their beginnings and ends in pairs.
      for (const node of Array.from(run.childNodes)) {
        if (!isWord(node, "rPr") && !isWord(node, "fldChar") && !isWord(node, "instrText")) run.removeChild(node);
      }
    }
    // Last, so that a choice counts only with the text that is still visible.
    for (const alternative of all(root, COMPATIBILITY, "AlternateContent")) dropOtherReplacement(alternative);
    zip.file(name, new XMLSerializer().serializeToString(document));
  }
  return zip.generateAsync({ type: "nodebuffer", compression: "STORE" });
}

type StyleType = "paragraph" | "character" | "table";
interface Style {
  basedOn: string | undefined;
  hidden: boolean | undefined;
}

class StyleSheet {
  private readonly styles = new Map<string, Style>();
  private readonly standard = new Map<string, string>();
  private readonly hiddenByDefault: boolean;

  constructor(root: Element) {
    this.hiddenByDefault = isOn(child(child(child(child(root, "docDefaults"), "rPrDefault"), "rPr"), "vanish"));
    for (const style of all(root, WORD, "style")) {
      const type = attribute(style, "type") ?? "paragraph";
      const id = attribute(style, "styleId") ?? "";
      // The first definition of an ID counts, as in Word and in the converter.
      if (this.styles.has(`${type}:${id}`)) continue;
      const own = switchOf(child(child(style, "rPr"), "vanish"));
      // A table style can hide only some cells. The text of the whole table is then left out.
      const partly = type === "table" && all(style, WORD, "tblStylePr").some((part) => isOn(child(child(part, "rPr"), "vanish")));
      this.styles.set(`${type}:${id}`, { basedOn: attribute(child(style, "basedOn"), "val"), hidden: partly ? true : own });
      if (["1", "true", "on"].includes(attribute(style, "default") ?? "")) this.standard.set(type, id);
    }
  }

  /** Between a paragraph and a character style, "hidden" works like a switch: set in both, the text is visible again. */
  hides(paragraph: string | undefined, character: string | undefined, tables: readonly (string | undefined)[]): boolean {
    if (this.hiddenByDefault || tables.some((table) => this.isHidden("table", table))) return true;
    return this.isHidden("paragraph", paragraph) !== this.isHidden("character", character);
  }

  private isHidden(type: StyleType, id: string | undefined): boolean {
    let current = id !== undefined && this.styles.has(`${type}:${id}`) ? id : this.standard.get(type);
    const seen = new Set<string>();
    while (current !== undefined && !seen.has(current)) {
      seen.add(current);
      const style = this.styles.get(`${type}:${current}`);
      if (style?.hidden !== undefined) return style.hidden;
      current = style?.basedOn;
    }
    return false;
  }
}

/** Style IDs of paragraphs and tables. Kept, because a paragraph can hold thousands of runs. */
type StyleIds = Map<Element, string | undefined>;

function styleOf(element: Element, properties: string, style: string, known: StyleIds): string | undefined {
  if (!known.has(element)) known.set(element, attribute(child(child(element, properties), style), "val"));
  return known.get(element);
}

function isHidden(run: Element, sheets: readonly StyleSheet[], known: StyleIds): boolean {
  const properties = child(run, "rPr");
  const direct = switchOf(child(properties, "vanish"));
  if (direct !== undefined) return direct;
  let paragraph: Element | undefined;
  const tables: (string | undefined)[] = [];
  for (let node: Node | null = run.parentNode; node !== null; node = node.parentNode) {
    if (isWord(node, "p")) paragraph ??= node;
    else if (isWord(node, "tbl")) tables.push(styleOf(node, "tblPr", "tblStyle", known));
  }
  const paragraphStyle = paragraph === undefined ? undefined : styleOf(paragraph, "pPr", "pStyle", known);
  const characterStyle = attribute(child(properties, "rStyle"), "val");
  return sheets.some((sheet) => sheet.hides(paragraphStyle, characterStyle, tables));
}

/** Word shows the choice, the converter reads the replacement. They must hold the same text. */
function dropOtherReplacement(alternative: Element): void {
  const textOf = (node: Element): string => all(node, WORD, "t").map((text) => text.textContent ?? "").join("");
  const parts = Array.from(alternative.childNodes).filter((node): node is Element => node.nodeType === 1);
  const choices = parts.filter((part) => part.localName === "Choice");
  for (const replacement of parts.filter((part) => part.localName === "Fallback")) {
    const text = textOf(replacement);
    if (choices.some((choice) => textOf(choice) !== text)) alternative.removeChild(replacement);
  }
}

function parse(xml: string): Document {
  const fail = (): never => {
    throw new Error("The XML is not readable.");
  };
  const document = new DOMParser({ errorHandler: { warning: fail, error: fail, fatalError: fail } }).parseFromString(xml, "text/xml") as Document | undefined;
  // The type of the library promises an element, but an empty document has none.
  return (document?.documentElement as Element | null | undefined) ? (document as Document) : fail();
}

/** Real documents stay far below the limit. Without it, a file made of nested elements could keep the backend busy for minutes. */
function checkDepth(root: Element): void {
  let depth = 1;
  let node: Node = root;
  for (;;) {
    if (node.firstChild !== null) {
      node = node.firstChild;
      depth += 1;
      if (depth > MAX_DEPTH) throw new Error("The XML is nested too deeply.");
      continue;
    }
    while (node.nextSibling === null) {
      if (node === root || node.parentNode === null || node.parentNode === root) return;
      node = node.parentNode;
      depth -= 1;
    }
    if (node === root) return;
    node = node.nextSibling;
  }
}

/** A fixed list, so that elements can be removed while it is read. */
function all(root: Element, namespaces: ReadonlySet<string>, name: string): Element[] {
  return [...namespaces].flatMap((namespace) => Array.from(root.getElementsByTagNameNS(namespace, name)));
}

function isWord(node: Node, name: string): node is Element {
  const element = node as Element;
  return node.nodeType === 1 && element.localName === name && WORD.has(element.namespaceURI ?? "");
}

function child(parent: Element | undefined, name: string): Element | undefined {
  for (let node = parent?.firstChild ?? null; node !== null; node = node.nextSibling) {
    if (isWord(node, name)) return node;
  }
  return undefined;
}

function attribute(element: Element | undefined, name: string): string | undefined {
  if (element === undefined) return undefined;
  return Array.from(element.attributes).find((entry) => entry.localName === name && WORD.has(entry.namespaceURI ?? ""))?.value;
}

/** Undefined = nothing is said here. An element without a value means "on". */
function switchOf(element: Element | undefined): boolean | undefined {
  if (element === undefined) return undefined;
  return !["0", "false", "off"].includes(attribute(element, "val") ?? "");
}

function isOn(element: Element | undefined): boolean {
  return switchOf(element) === true;
}
