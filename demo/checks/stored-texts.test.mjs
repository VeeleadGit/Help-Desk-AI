import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { test } from 'node:test';
import { withoutAuditSentence } from './stored-texts.mjs';

// The app's files import each other without an extension, as TypeScript allows.
registerHooks({ resolve: (specifier, context, next) => next(specifier.startsWith('.') && !/\.\w+$/.test(specifier) ? `${specifier}.ts` : specifier, context) });
const { statusAudit } = await import('../../app/src/rules/audit.ts');
const { TICKET_STATUSES } = await import('../../app/src/domain/ticket.ts');

test('accepts the status sentence that the product stores, for every change', () => {
  for (const status of TICKET_STATUSES) for (const to of TICKET_STATUSES) assert.equal(withoutAuditSentence(statusAudit({ id: 1, status }, to, '').details, 'agent'), '');
});
test('keeps everything else, so that it is still reported', () => {
  assert.equal(withoutAuditSentence(statusAudit({ id: 1, status: 'Spam' }, 'New', 'Hard-coded reason').details, 'supervisor'), 'Hard-coded reason');
  for (const text of ['Status changed', 'Status changed to New.', 'Status changed from Spam to Newer.', 'The Status changed from Spam to New.']) assert.equal(withoutAuditSentence(text, 'agent'), text);
});
test('does not accept an audit sentence on the screen of an employee', () => {
  const text = 'Status changed from Spam to New.';
  assert.equal(withoutAuditSentence(text, 'requester'), text);
});
