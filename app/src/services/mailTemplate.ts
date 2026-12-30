import type { ITicket, Role } from '../domain';
import { format, serviceStrings, sharedStrings } from '../loc';
import { buildLink } from '../shell/routing';

/** What an e-mail says. Every text is plain: this file alone writes the HTML, and it encodes everything. */
export interface IMailContent {
  /** Name of the helpdesk, in the header and the footer. */
  helpdesk: string;
  greeting?: string;
  headline: string;
  text?: string;
  /** Number that opens the ticket, and the rows below it. */
  ticket?: { number: string; title: string; facts: readonly (readonly [string, string])[] };
  button?: { text: string; link: string };
}

/** The part of a ticket that an e-mail shows. The description, replies and notes are never sent. */
export type MailedTicket = Pick<ITicket, 'id' | 'number' | 'title' | 'requester'> & Partial<Pick<ITicket, 'status' | 'priority' | 'assignedAgent'>>;

// Mail programs know neither CSS variables nor style sheets, so colours stand in the elements.
const INK = '#0f172a';
const SOFT = '#475569';
const LINE = '#e2e8f0';
const BRAND = '#4f46e5';
const FONT = "font-family:'Segoe UI',Arial,sans-serif";

export function encodeHtml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

/** Only addresses of the web become links. */
function linkHtml(address: string, content: string, style: string): string {
  return /^https:\/\//i.test(address) ? `<a href="${encodeHtml(address)}" target="_blank" style="${style}">${content}</a>` : content;
}

export function ticketLink(pageUrl: string, role: Role, ticketId: number): string {
  return buildLink(pageUrl, role, `/tickets/${ticketId}`);
}

export function ticketCard(ticket: MailedTicket, isForStaff: boolean): NonNullable<IMailContent['ticket']> {
  const facts: (readonly [string, string])[] = [];
  if (ticket.status) {
    facts.push([serviceStrings.mailStatus, sharedStrings[`status${ticket.status}` as const]]);
  }
  if (ticket.priority) {
    facts.push([serviceStrings.mailPriority, sharedStrings[`priority${ticket.priority}` as const]]);
  }
  if (isForStaff) {
    facts.push([serviceStrings.mailRequester, ticket.requester.name]);
  }
  if (ticket.assignedAgent) {
    facts.push([serviceStrings.mailAgent, ticket.assignedAgent.name]);
  }
  return { number: ticket.number, title: ticket.title, facts };
}

export function mailText({ greeting, headline, text, ticket, button, helpdesk }: IMailContent): string {
  return [
    greeting, headline, text,
    ticket && [`${ticket.number}: ${ticket.title}`, ...ticket.facts.map(([name, value]) => `${name}: ${value}`)].join('\n'),
    button && `${button.text}: ${button.link}`,
    format(serviceStrings.mailFooter, helpdesk)
  ].filter(Boolean).join('\n\n');
}

/** One column of 600 pixels made of tables, which Outlook, Outlook on the web and phones show alike. */
export function mailHtml(content: IMailContent): string {
  const { greeting, headline, text, ticket, button, helpdesk } = content;
  const row = (html: string, padding: string): string => `<tr><td style="${FONT};padding:${padding}">${html}</td></tr>`;
  const link = button?.link ?? '';
  const facts = (ticket?.facts ?? []).map(([name, value]) => `<tr><td style="${FONT};font-size:13px;line-height:20px;color:${SOFT};padding:3px 16px 3px 0;white-space:nowrap" valign="top">${encodeHtml(name)}</td>`
    + `<td style="${FONT};font-size:13px;line-height:20px;color:${INK};font-weight:600;padding:3px 0" valign="top">${encodeHtml(value)}</td></tr>`).join('');
  const card = ticket ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border:1px solid ${LINE};border-left:4px solid ${BRAND};background:#f8fafc"><tr><td style="${FONT};padding:16px 20px">`
    + `<div style="font-size:14px;line-height:20px;font-weight:700">${linkHtml(link, encodeHtml(ticket.number), `color:${BRAND};text-decoration:underline`)}</div>`
    + `<div style="font-size:16px;line-height:24px;font-weight:600;color:${INK};padding:2px 0 10px">${encodeHtml(ticket.title)}</div>`
    + `<table role="presentation" cellpadding="0" cellspacing="0">${facts}</table></td></tr></table>` : '';
  const action = button ? `<table role="presentation" cellpadding="0" cellspacing="0"><tr><td bgcolor="${BRAND}" style="border-radius:8px">`
    + `${linkHtml(button.link, encodeHtml(button.text), `${FONT};display:inline-block;padding:11px 22px;font-size:14px;font-weight:600;color:#ffffff;text-decoration:none`)}</td></tr></table>` : '';
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"></head><body style="margin:0;padding:0;background:#f1f5f9">`
    + `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="#f1f5f9"><tr><td align="center" style="padding:24px 12px">`
    + `<table role="presentation" width="600" cellpadding="0" cellspacing="0" bgcolor="#ffffff" style="width:100%;max-width:600px;border:1px solid ${LINE}">`
    + `<tr><td bgcolor="${BRAND}" style="${FONT};padding:16px 28px;font-size:16px;font-weight:700;color:#ffffff">${encodeHtml(helpdesk)}</td></tr>`
    + (greeting ? row(`<span style="font-size:14px;line-height:22px;color:${INK}">${encodeHtml(greeting)}</span>`, '24px 28px 0') : '')
    + row(`<span style="font-size:20px;line-height:28px;font-weight:700;color:${INK}">${encodeHtml(headline)}</span>`, greeting ? '8px 28px 0' : '24px 28px 0')
    + (text ? row(`<span style="font-size:14px;line-height:22px;color:${SOFT}">${encodeHtml(text)}</span>`, '8px 28px 0') : '')
    + (card ? row(card, '20px 28px 0') : '')
    + (action ? row(action, '20px 28px 0') : '')
    + row(`<div style="border-top:1px solid ${LINE};padding-top:14px;font-size:12px;line-height:18px;color:${SOFT}">${encodeHtml(format(serviceStrings.mailFooter, helpdesk))}</div>`, '28px 28px 24px')
    + '</table></td></tr></table></body></html>';
}
