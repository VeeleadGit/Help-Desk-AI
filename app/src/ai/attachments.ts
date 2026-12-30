import type { PrepareRequest } from './contract';
import { newGuid } from './askRequest';

/** Limits of the API contract, section Attachment. Pictures are made smaller here, so that they practically always fit. */
export const FILE_LIMITS = { maxFiles: 3, nameLength: 200, fileBytes: 2 * 1024 * 1024, allBytes: 4 * 1024 * 1024, textLength: 200 * 1024, maxSide: 2000 };
/** First contract version with files. An older backend would ignore them without a word. */
export const FILES_SINCE_CONTRACT = '1.1';
export const FILE_ACCEPT = '.png,.jpg,.jpeg,.webp,.gif,.bmp,.docx,.txt,.log,.csv';

export type SentAttachment = NonNullable<PrepareRequest['attachments']>[number];
export type FileProblem = 'type' | 'size' | 'unreadable' | 'count';

/** A file that is ready to be sent. Lives in this page only: it is never put into the storage of the browser. */
export interface IAssistantFile {
  id: string;
  name: string;
  mediaType: SentAttachment['media_type'];
  content: Blob;
  /** Address of the picture inside this page. */
  previewUrl?: string;
}

export class FileError extends Error {
  public constructor(public readonly problem: FileProblem, public readonly fileName: string) {
    super(problem);
    Object.setPrototypeOf(this, FileError.prototype);
  }
}

const WORD = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

export async function prepareFile(file: File): Promise<IAssistantFile> {
  const extension = /\.([^.]+)$/.exec(file.name)?.[1].toLowerCase() ?? '';
  // A pasted screenshot has a type, but not always a useful name.
  const isPicture = /^image\/(png|jpeg|webp|gif|bmp)$/.test(file.type) || ['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp'].indexOf(extension) >= 0;
  const base = { id: newGuid(), name: file.name.slice(-FILE_LIMITS.nameLength) };
  if (file.size === 0) {
    throw new FileError('unreadable', file.name);
  }
  if (isPicture) {
    const content = await drawAgain(file);
    const name = `${base.name.replace(/\.[^.]*$/, '') || 'image'}.jpg`;
    return check({ ...base, name, mediaType: 'image/jpeg', content, previewUrl: URL.createObjectURL(content) });
  }
  if (extension === 'docx') {
    return check({ ...base, mediaType: WORD, content: new Blob([file], { type: WORD }) });
  }
  if (['txt', 'log', 'csv'].indexOf(extension) >= 0) {
    // The newest lines of a log stand at its end.
    const text = decode(await read(file, 'buffer')).replace(/\0/g, '').slice(-FILE_LIMITS.textLength);
    if (!text.trim()) {
      throw new FileError('unreadable', file.name);
    }
    return check({ ...base, mediaType: 'text/plain', content: new Blob([text], { type: 'text/plain' }) });
  }
  throw new FileError('type', file.name);
}

export function releaseFiles(files: readonly IAssistantFile[]): void {
  files.forEach(file => file.previewUrl && URL.revokeObjectURL(file.previewUrl));
}

export async function toAttachments(files: readonly IAssistantFile[]): Promise<SentAttachment[]> {
  return Promise.all(files.map(async ({ name, mediaType, content }) => ({
    name, media_type: mediaType, data: (await read(content, 'address')).replace(/^[^,]*,/, '')
  })));
}

function check(file: IAssistantFile): IAssistantFile {
  if (file.content.size > FILE_LIMITS.fileBytes) {
    releaseFiles([file]);
    throw new FileError('size', file.name);
  }
  return file;
}

/** Smaller, and without what a camera adds to a picture, such as the place where it was taken. */
async function drawAgain(file: File): Promise<Blob> {
  try {
    const picture = await createImageBitmap(file);
    const scale = Math.min(1, FILE_LIMITS.maxSide / Math.max(picture.width, picture.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(picture.width * scale));
    canvas.height = Math.max(1, Math.round(picture.height * scale));
    const context = canvas.getContext('2d');
    if (!context) {
      throw new Error('No canvas');
    }
    // JPEG has no transparency; without this, transparent parts become black.
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(picture, 0, 0, canvas.width, canvas.height);
    picture.close();
    const content = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.9));
    if (!content) {
      throw new Error('No picture');
    }
    return content;
  } catch {
    throw new FileError('unreadable', file.name);
  }
}

function read(content: Blob, as: 'buffer'): Promise<ArrayBuffer>;
function read(content: Blob, as: 'address'): Promise<string>;
function read(content: Blob, as: 'buffer' | 'address'): Promise<ArrayBuffer | string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as ArrayBuffer | string);
    reader.onerror = () => reject(reader.error ?? new Error('Not readable'));
    if (as === 'buffer') {
      reader.readAsArrayBuffer(content);
    } else {
      reader.readAsDataURL(content);
    }
  });
}

function decode(buffer: ArrayBuffer): string {
  const [first, second] = Array.from(new Uint8Array(buffer.slice(0, 2)));
  if ((first === 0xff && second === 0xfe) || (first === 0xfe && second === 0xff)) {
    return new TextDecoder(first === 0xff ? 'utf-16le' : 'utf-16be').decode(buffer);
  }
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buffer);
  } catch {
    return new TextDecoder('windows-1252').decode(buffer);
  }
}
