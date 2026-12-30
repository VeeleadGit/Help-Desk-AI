/** Questions about the helpdesk app itself. No article covers them, so the app answers them from its own fixed texts, without AI. */
export type AppHelpTopic =
  | 'files' | 'reopen' | 'escalate' | 'close' | 'due' | 'updates' | 'reply' | 'status' | 'create' | 'person' | 'assistant'
  | 'tat' | 'statuses' | 'privacy' | 'limits' | 'roles' | 'sources' | 'chatFiles' | 'greeting' | 'thanks';

const TICKET = /\b(tickets?|service requests?)\b/i;
/** The first match counts, so the special topics stand before the general ones. */
const ABOUT_TICKETS: readonly [AppHelpTopic, RegExp][] = [
  ['files', /\b(attach\w*|upload\w*|files?|screenshots?|images?|documents?)\b/i],
  ['reopen', /\b(re-?open\w*|again)\b/i],
  ['escalate', /\b(escalat\w*|urgent\w*|faster|speed up|priorit\w*)\b/i],
  ['close', /\b(clos\w*|cancel\w*|delet\w*|withdraw\w*|confirm\w*|rat(e|ing)|feedback)\b/i],
  ['due', /\b(how long|how soon|when will|due|deadline|sla|tat|turnaround)\b/i],
  ['updates', /\b(notif\w*|e-?mails?|updates?|informed|alerts?)\b/i],
  ['reply', /\b(repl(y|ies)|respond|comment|message|add (more )?(information|details))\b/i],
  ['status', /\b(status\w*|track\w*|check|see|view|find|where|progress|assigned|who)\b/i],
  ['create', /\b(creat\w*|rais\w*|open|submit\w*|log|new|report)\b/i]
];
/** Clear by themselves, also without the word "ticket". */
const ABOUT_APP: readonly [AppHelpTopic, RegExp][] = [
  ['tat', /\bwhat\b.*\b(tat|sla|turnaround time)\b|\b\d+ ?(min|h)\b.* of \d+ ?(min|h)\b/i],
  ['statuses', /\bwhat (does|do|is)\b.*\b(awaiting response|in progress|escalated|merged|ticket status(es)?)\b|\bwhat are the (ticket )?status(es)?\b|\bdifference between (resolved and closed|closed and resolved)\b/i],
  ['privacy', /\bwho (can|could|will) (see|read)\b.*\b(my (questions?|chat|conversations?|screenshots?|tickets?|messages?)|this (chat|conversation))\b|\b(is|are) (my|this) (questions?|chat|conversations?|messages?)\b.*\b(private|safe|secure|stored|saved|confidential)\b|\bdo you (store|save|keep|record) (my|this)\b|\b(is|are) (my|this|the) (screenshots?|pictures?|images?|attachments?|uploaded files?)\b.*\b(private|safe|secure|stored|saved|kept|confidential)\b|\b(is|are) (my|this) (questions?|chat|conversations?)\b.*\b(recorded|kept|monitored)\b|\bcan (my|the|an?|other) (manager|supervisor|agents?|admin|colleagues?|employees?)\b.*\b(see|read)\b.*\b(my|this) (questions?|chat|conversations?|tickets?)\b/i],
  ['limits', /\bhow many questions\b|\bquestion limit\b/i],
  ['roles', /\b(agent|supervisor) (role|view)\b|\bswitch (my |the )?roles?\b|\bbecome an? (agent|supervisor)\b|\bwhat (does|can) (an?|the) (agent|supervisor|admin|administrator) do\b/i],
  ['sources', /\bwhere (do you get|do|does) (your|the|these) (answers?|information)\b|\b(is|are) (your|this|these) answers? (correct|right|reliable|true)\b|\bcan i trust (you|your answers?|these answers?|this answer)\b/i],
  ['chatFiles', /^(how (do|can) i |can i )?(attach|add|upload|send) (a |an |my )?(files?|images?|pictures?|screenshots?|photos?)( here| to (you|this chat|the question))?\s*\??$|\b(what|which) (kind of |type of |types of )?(files?|images?|documents?) can i (attach|add|upload|send)\b(?!.*\btickets?\b)|\b(what|which) (file|image|picture|document) (types?|formats?) (can i|are|do you)\b(?!.*\btickets?\b)|^(can|do) you (read|see|open|understand) (pdfs?|images?|pictures?|screenshots?|word|text|documents?|files?)( files?| documents?)?\s*\??$/i]
];
const GREETING = /^(hi+|hey|hello|good (morning|afternoon|evening|day)|greetings|namaste|vanakkam)([\s,]+(there|team|all|help ?desk|assistant|bot|sir|madam))?[\s!.,]*$/i;
const THANKS = /^(ok(ay)?[\s,]+)?(thanks?|thank you|thx|many thanks|bye|goodbye|ok(ay)?|great|perfect)([\s,]+(you|a lot|very much|so much|for (your|the) help|bye))?[\s!.,]*$/i;
const PERSON = /\b(talk|speak|chat|contact|reach|call|reply|write)\b.*\b(agent|person|human|someone|somebody|help ?desk|support|it team)\b/i;
const ASSISTANT = /\b(what can you do|who are you|how do you work|how can you help|(what|how) (is|does|do i use|to use|can i use) (this|the) (assistant|app|application|help ?desk|bot|chat ?bot)|are you (an? )?(ai|robot|bot|human|person|real))\b/i;

/** A message that is only a greeting or thanks. The app replies by itself, so it costs no question of the person. */
export function findSmallTalk(text: string): 'greeting' | 'thanks' | undefined {
  const message = text.trim();
  return GREETING.test(message) ? 'greeting' : THANKS.test(message) ? 'thanks' : undefined;
}

/** `undefined` = the question is not clearly about this app. A guess would be worse than "no answer found". */
export function findAppHelp(question: string): AppHelpTopic | undefined {
  if (ASSISTANT.test(question)) {
    return 'assistant';
  }
  const about = ABOUT_APP.find(([, words]) => words.test(question));
  if (about) {
    return about[0];
  }
  if (TICKET.test(question)) {
    const found = ABOUT_TICKETS.find(([, words]) => words.test(question));
    if (found) {
      return found[0];
    }
  }
  return PERSON.test(question) ? 'person' : undefined;
}
