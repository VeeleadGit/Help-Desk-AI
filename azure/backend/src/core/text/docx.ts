import mammoth from "mammoth";
import yauzl from "yauzl";
import { HIDING_MARKS, removeHiddenText } from "./wordHidden";

const MAX_PARTS = 2_000;
const MAX_UNPACKED_BYTES = 60 * 1024 * 1024;
const MAX_XML_BYTES = 25 * 1024 * 1024;

export class UnsafeDocumentError extends Error {
  constructor(readonly reason: "too_large" | "not_readable") {
    super(reason);
    this.name = "UnsafeDocumentError";
  }
}

/** Converts a Word document to HTML after checking that unpacking it is safe. Images and text that Word does not show are left out. */
export async function docxToHtml(file: Buffer): Promise<string> {
  const { canHide } = await inspect(file);
  try {
    const result = await mammoth.convertToHtml(
      { buffer: canHide ? await removeHiddenText(file) : file },
      { externalFileAccess: false, includeEmbeddedStyleMap: false, convertImage: mammoth.images.imgElement(() => Promise.resolve({ src: "" })) },
    );
    return result.value;
  } catch {
    // The message can contain document text, so it is not passed on.
    throw new UnsafeDocumentError("not_readable");
  }
}

/**
 * Unpacks once without keeping anything, and counts the real bytes: sizes written in the file itself can be false.
 * XML with a document type declaration is refused, because such declarations can load outside files or expand without limit.
 */
async function inspect(file: Buffer): Promise<{ canHide: boolean }> {
  const zip = await new Promise<yauzl.ZipFile>((resolve, reject) => {
    yauzl.fromBuffer(file, { lazyEntries: true, validateEntrySizes: true }, (error, opened) => {
      if (error || !opened) reject(new UnsafeDocumentError("not_readable"));
      else resolve(opened);
    });
  });
  if (zip.entryCount > MAX_PARTS) throw new UnsafeDocumentError("too_large");

  let total = 0;
  let hasDocument = false;
  let canHide = false;
  await new Promise<void>((resolve, reject) => {
    const fail = (error: unknown): void => reject(error instanceof UnsafeDocumentError ? error : new UnsafeDocumentError("not_readable"));
    zip.on("error", fail);
    zip.on("end", resolve);
    zip.on("entry", (entry: yauzl.Entry) => {
      if (entry.fileName === "word/document.xml") hasDocument = true;
      const isXml = /\.(xml|rels)$/i.test(entry.fileName);
      zip.openReadStream(entry, (error, stream) => {
        if (error || !stream) {
          fail(error);
          return;
        }
        let size = 0;
        let tail = "";
        stream.on("error", fail);
        stream.on("data", (part: Buffer) => {
          size += part.length;
          total += part.length;
          if (total > MAX_UNPACKED_BYTES || (isXml && size > MAX_XML_BYTES)) {
            fail(new UnsafeDocumentError("too_large"));
            stream.destroy();
            return;
          }
          // Zero bytes are removed so that the checks also work for UTF-16 parts.
          const text = tail + part.toString("latin1").replaceAll("\u0000", "");
          // In every part, because the relations inside the file decide which part holds the text, not its name.
          canHide ||= HIDING_MARKS.test(text);
          tail = text.slice(-24);
          if (isXml && /<!(?:DOCTYPE|ENTITY)/i.test(text)) {
            fail(new UnsafeDocumentError("not_readable"));
            stream.destroy();
          }
        });
        stream.on("end", () => zip.readEntry());
      });
    });
    zip.readEntry();
  });
  if (!hasDocument) throw new UnsafeDocumentError("not_readable");
  return { canHide };
}
