# Business rules

Pure TypeScript functions: no SharePoint, no React, no `fetch`, no reading of the clock (`now` is always passed in). The folder imports nothing from outside. Its types have the same names and shapes as `src/domain`; `contractFit.test.ts` fails to compile when the two drift apart.

Owner: spfx. Source of the behaviour: `design/05-data-model.md` (sections 4 to 6) and the sample. Import everything from `src/rules`.

## How a service uses a rule

```ts
const plan = planStatusChange(ticket, 'Resolved', actor, calendar, now, resolutionHtml);
if (!plan.allowed) {
  throw new AppError('rule', plan.reason, { rule: plan.reason });
}
await tickets.update(ticket.id, plan.change, ticket.etag); // null empties a column
await Promise.all(plan.audit.map(row => audit.add(row)));
const { rows, mails } = planNotifications({ kind: 'status', ticket, from, to, linked }, context);
```

- Build one `WorkingCalendar(slaConfig, siteTimeZone)` per page load and reuse it: it remembers working days.
- `reason` is a code from `RuleReason`. Screens translate it; never show the code.
- Take `ticket.requester` from a user column, never from the text column `RequesterEmail`, and `mergedCount` from `HD_TicketLinks`.
- For an action that a staff browser applies later (linked tickets), pass the time of the person's action as `now`.

| File | Content |
|---|---|
| `calendar` `timeZones` `sla` | Working time with time zone, clock changes and holidays; due date, state, pause |
| `status` `reopen` `escalation` `satisfaction` `spam` `pendingFollowUp` | One `check…` and one `plan…` per action |
| `actions` | All permitted actions of one ticket, for commands on screens |
| `assignment` | Rotation, fallbacks, assign, hand over, unassign |
| `links` `provenance` `merge` `publicThread` | Linked tickets, who wrote what they copy, group limit, reply targets, the requester's thread and bell |
| `articles` | Article states, age |
| `audit` `notifications` `notificationTexts` | Audit rows; which staff are told; standard texts; due-date alerts |
| `settings` | Defaults, completion of damaged values, checks before saving |
| `queues` `measures` `csv` `access` `text` | Queues and search; report figures; export; roles; small helpers |

## Where this differs from the sample on purpose

| Topic | Sample | Here |
|---|---|---|
| Pause, reopening | Due date stays; a ticket can be late at once | Moves by the working time in Pending or Resolved |
| Escalation date | Midnight at the start of the working day | Same time of day, counted in working time, like every due date |
| Merge | The merged ticket keeps or loses its status depending on the screen; the count holds the last merge only | Mirror of the main ticket; the count holds the whole group; tickets linked to a merged ticket move along |
| Rotation | Reads other people's tickets | The ticket number chooses |
| Switch "automatic assignment" | Stored, not used | Used |
| "Resolved this week" (agent) | Counts all finished tickets ever | Counts this week |
| "My reports" by priority | Leaves out Critical | All four priorities |
| Average times | Clock hours, some without weekends | Working minutes everywhere |
| SLA percentage | Tickets finished late count as good | `slaMetPercent` = finished tickets that met their due date |
| Spam, linked tickets | Included in several totals | Left out, except spam in the overview by status and scores of linked tickets |
| Due-date warning text | "Less than 2 hours remaining", which is not what is measured | No number |
| Audit | Two rows for "Resolved" and "Escalated" | One row with the most specific action |

## Known limits

- A new priority counts from creation, as designed, so earlier pauses are lost for that ticket.
- Due-date alerts are sent once per ticket and type, also when the due date moves later.
- Standard notification and audit texts are English. `planNotifications` accepts other texts.
- Tested as plain functions. Nothing here was run in a SharePoint tenant.

Run the tests in the `app` folder: `npx jest src/rules`
