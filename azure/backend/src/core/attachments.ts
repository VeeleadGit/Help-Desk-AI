import { docxToHtml, UnsafeDocumentError } from "./text/docx";
import { htmlToBlocks } from "./text/html";
import { removeInvisible } from "./text/plainText";

/** Files that a person adds to a question. They are kept in memory for this one question and never stored or logged. */
export const ATTACHMENT_LIMITS = { files: 3, name: 200, fileBytes: 2 * 1024 * 1024, allBytes: 4 * 1024 * 1024 };

const WORD = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
export const ATTACHMENT_TYPES = ["image/png", "image/jpeg", "image/webp", "text/plain", WORD] as const;
export type AttachmentType = (typeof ATTACHMENT_TYPES)[number];

export interface Attachment {
  name: string;
  type: AttachmentType;
  content: Buffer;
}

export function isAttachmentType(value: unknown): value is AttachmentType {
  return ATTACHMENT_TYPES.includes(value as AttachmentType);
}

/** The content decides, not the name or the type that the caller claims. */
export function hasClaimedType({ type, content }: Attachment): boolean {
  switch (type) {
    case "image/png":
      return content.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
    case "image/jpeg":
      return content.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]));
    case "image/webp":
      return content.toString("latin1", 0, 4) === "RIFF" && content.toString("latin1", 8, 12) === "WEBP";
    case WORD:
      return content.subarray(0, 4).equals(Buffer.from([0x50, 0x4b, 0x03, 0x04]));
    case "text/plain":
      return !content.includes(0) && decodeText(content) !== undefined;
  }
}

export function isImage(attachment: Attachment): boolean {
  return attachment.type.startsWith("image/");
}

const MAX_TEXT = 20_000;
const MAX_START = 5_000;

/** Text of a file that is not a picture. Empty when it cannot be read. */
export async function textOf(attachment: Attachment): Promise<string> {
  if (attachment.type === WORD) {
    try {
      return shorten(htmlToBlocks(await docxToHtml(attachment.content)).map((block) => block.text).join("\n"));
    } catch (error) {
      if (error instanceof UnsafeDocumentError) return "";
      throw error;
    }
  }
  return shorten(decodeText(attachment.content) ?? "");
}

/** Long logs keep their beginning and, above all, their end: the newest entries stand there. */
function shorten(source: string): string {
  const text = removeInvisible(source).trim();
  if (text.length <= MAX_TEXT) return text;
  return `${text.slice(0, MAX_START)}\n[...]\n${text.slice(text.length - (MAX_TEXT - MAX_START))}`;
}

function decodeText(content: Buffer): string | undefined {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(content);
  } catch {
    return undefined;
  }
}
