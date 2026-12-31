import DOMPurify from 'dompurify';
import { format, sharedStrings } from '../loc';

/**
 * The only place that decides which HTML may be stored or shown: articles, comments, notes, descriptions, public thread.
 * Services call it before writing and <RichText> calls it again before showing.
 */
const ALLOWED_TAGS = [
  'p', 'br', 'div', 'span', 'strong', 'b', 'em', 'i', 'u', 's', 'sub', 'sup', 'ul', 'ol', 'li', 'a', 'h1', 'h2', 'h3', 'h4',
  'h5', 'h6', 'blockquote', 'pre', 'code', 'hr', 'table', 'thead', 'tbody', 'tfoot', 'tr', 'th', 'td', 'caption', 'img'
];
const ALLOWED_ATTRIBUTES = ['href', 'title', 'src', 'alt', 'width', 'height', 'colspan', 'rowspan', 'scope'];
/** Web, mail, phone and places in the same text. No javascript:, data: or file:. Site addresses: `ownAddress`. */
const ALLOWED_ADDRESS = /^(?:https?:|mailto:|tel:|#)/i;
/** Pictures pasted into a ticket or taken from a Word document. SVG is not in the list because it can hold scripts. */
const INLINE_IMAGE = /^data:image\/(?:png|jpe?g|gif);base64,[a-z0-9+/=\s]+$/i;

export interface ISanitizeOptions {
  /** Pictures from this host are kept; by default the host of the page. Others become links. */
  imageOrigin?: string;
  /** Keep pictures from every https address. */
  allowRemoteImages?: boolean;
  /** Paragraphs, lists, bold and code only: for the entries of the history. */
  basicOnly?: boolean;
}

export interface ISanitizeResult {
  html: string;
  /** Pictures from other websites were removed. */
  removedImages: boolean;
}

const BASIC_TAGS = ['p', 'br', 'strong', 'b', 'ul', 'ol', 'li', 'code', 'pre'];

export function sanitizeWithReport(html: string | undefined, options: ISanitizeOptions = {}): ISanitizeResult {
  if (!html) {
    return { html: '', removedImages: false };
  }
  let removedImages = false;
  const body = DOMPurify.sanitize(html, {
    ALLOWED_TAGS: options.basicOnly ? BASIC_TAGS : ALLOWED_TAGS,
    ALLOWED_ATTR: options.basicOnly ? [] : ALLOWED_ATTRIBUTES,
    ALLOW_DATA_ATTR: false,
    ALLOW_ARIA_ATTR: false,
    RETURN_DOM: true
  }) as HTMLElement;

  body.querySelectorAll('a').forEach(link => {
    const address = (link.getAttribute('href') ?? '').trim();
    if (!ALLOWED_ADDRESS.test(address) && !ownAddress(address)) {
      link.removeAttribute('href');
      return;
    }
    if (address.charAt(0) !== '#') {
      link.setAttribute('target', '_blank');
      link.setAttribute('rel', 'noopener noreferrer');
    }
  });

  body.querySelectorAll('img').forEach(image => {
    const source = (image.getAttribute('src') ?? '').trim();
    if (!isAllowedImage(source, options)) {
      removedImages = true;
      image.replaceWith(pictureLink(image, source, !!options.basicOnly));
    }
  });
  return { html: body.innerHTML, removedImages };
}

/** A picture from another website becomes a link: nothing is loaded by itself, and nothing disappears without a word. */
function pictureLink(image: HTMLImageElement, source: string, isPlain: boolean): Node {
  const { ownerDocument } = image;
  const text = (image.getAttribute('alt') ?? '').trim();
  if (isPlain || !/^https:\/\//i.test(source) || image.closest('a')) {
    return ownerDocument.createTextNode(text);
  }
  const link = ownerDocument.createElement('a');
  link.setAttribute('href', source);
  link.setAttribute('target', '_blank');
  link.setAttribute('rel', 'noopener noreferrer');
  link.textContent = text ? format(sharedStrings.remotePicture, text) : sharedStrings.remotePictureNoText;
  return link;
}

export function sanitizeHtml(html: string | undefined, options: ISanitizeOptions = {}): string {
  return sanitizeWithReport(html, options).html;
}

function isAllowedImage(source: string, options: ISanitizeOptions): boolean {
  if (INLINE_IMAGE.test(source)) {
    return true;
  }
  const own = ownAddress(source, options.imageOrigin);
  if (own) {
    return !isServicePage(own);
  }
  return !!options.allowRemoteImages && /^https:\/\//i.test(source);
}

/**
 * The address as a browser reads it, when it stays on the own host. Never judge by the first characters: browsers read
 * `/\host/x` and `/`, tab, `/host/x` as another website (security test, D2).
 */
function ownAddress(address: string, origin: string = window.location.origin): URL | undefined {
  if (!/^(?:https:\/\/|\/)/i.test(address)) {
    return undefined;
  }
  try {
    const url = new URL(address, origin);
    // A page opened as a file has no origin of its own: every foreign host would look the same.
    return /^https?:$/.test(url.protocol) && url.origin === new URL(origin).origin ? url : undefined;
  } catch {
    return undefined;
  }
}

/** Pages and services of SharePoint, such as `/_layouts/15/SignOut.aspx`: loading one as a picture can do something. */
function isServicePage(url: URL): boolean {
  try {
    return decodeURIComponent(url.pathname).split(/[\\/]+/).some(part => part.charAt(0) === '_');
  } catch {
    return true;
  }
}

/** True when a person would see nothing: no text and no picture. */
export function isEmptyHtml(html: string | undefined): boolean {
  if (!html) {
    return true;
  }
  const body = new DOMParser().parseFromString(html, 'text/html').body;
  return !body.querySelector('img') && !(body.textContent ?? '').replace(/\u00a0/g, ' ').trim();
}

/** Plain text as safe HTML, one paragraph per line. */
export function textToHtml(text: string): string {
  const holder = document.createElement('div');
  return text
    .split(/\r?\n/)
    .map(line => {
      holder.textContent = line;
      return `<p>${holder.innerHTML || '<br>'}</p>`;
    })
    .join('');
}
