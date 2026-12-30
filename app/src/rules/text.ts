import type { IRulePerson } from './types';

export function refNumber(ticketId: number): string {
  return `HD-${ticketId}`;
}

/** Ticket ID from text such as "HD-12", "#hd-0012" or "12"; undefined when there is none. */
export function parseRefNumber(text: string): number | undefined {
  const match = /^\s*#?\s*(?:HD-)?0*(\d+)\s*$/i.exec(text || '');
  const id = match ? parseInt(match[1], 10) : 0;
  return id > 0 ? id : undefined;
}

export function sameEmail(a: string | undefined, b: string | undefined): boolean {
  return !!a && !!b && a.trim().toLowerCase() === b.trim().toLowerCase();
}

/** Compares the user IDs of the data site; the e-mail address decides only when an ID is missing. */
export function samePerson(a: IRulePerson | undefined, b: IRulePerson | undefined): boolean {
  if (!a || !b) {
    return false;
  }
  return a.id > 0 && b.id > 0 ? a.id === b.id : sameEmail(a.email, b.email);
}

export function personKey(person: IRulePerson): string {
  return person.email ? person.email.trim().toLowerCase() : `#${person.id}`;
}

const ENTITIES: { [name: string]: string } = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

/** Readable text of an HTML fragment. For checks, previews and exports only; it is not a sanitiser. */
export function plainText(html: string | undefined): string {
  return (html || '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|tr|h[1-6])\s*>/gi, '\n')
    .replace(/<[^>]*>/g, '')
    .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole: string, name: string) => {
      if (name.charAt(0) !== '#') {
        return ENTITIES[name.toLowerCase()] || whole;
      }
      const code = /^#x/i.test(name) ? parseInt(name.slice(2), 16) : parseInt(name.slice(1), 10);
      return code > 0 && code <= 0xffff ? String.fromCharCode(code) : whole;
    })
    .replace(/\u00a0/g, ' ')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function escapeHtml(text: string): string {
  return (text || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** Shortens text to `max` characters, the last one being an ellipsis when something was cut. */
export function shorten(text: string, max: number): string {
  const trimmed = (text || '').trim();
  return trimmed.length <= max ? trimmed : `${trimmed.slice(0, max - 1)}\u2026`;
}
