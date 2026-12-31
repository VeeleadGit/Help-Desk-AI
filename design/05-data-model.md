# Data model: lists, columns, settings and rules

> **Version 3.0.0 has no AI and no Azure part** (decision D42, 31 December 2026). Everything below about AI, Azure, the assistant and their lists describes versions up to 2.3.0. The rest still applies.

Owner: Solution architect (arch). Date: 25 December 2026, revised after the second check (R1 to R4, tl-r1 to tl-r7; see `04-review-log.md`). Status: reference for `app/src/provisioning`, `app/src/data` and `app/src/rules`. Read with `01-solution-architecture.md`, sections 10 and 11.

**Source.** Names marked with nothing were read in the sample's queries and writes (Confirmed, `wp.js` 128340 to 145225). **Types, choices without a mark and indexes are my reading of how the code uses them (Inferred)**; the sample contains no schema. **N** = new in this product. All reads must work above 5,000 items: filter first on an indexed column, page by `Id`.

## 1. Rules for the schema

1. Internal names are created exactly as written here, without spaces. Display names come from the localisation file.
2. One name per column. The sample guesses between several spellings at run time; the new code does not.
3. Versioning is on for every list. Upgrades only add columns; they never rename, delete or change a type.
4. Every list the wizard creates has its own permissions (architecture, section 10). Hidden from site navigation.
5. **Requesters can write every column of their own ticket** through SharePoint, and can add a comment row that names any ticket. No rule about who may see or receive something may use such a value. Trusted are only staff-only lists and SharePoint's own *Created By* and *Created*.
6. `HD_KnowledgeDocuments` columns are created as **site columns**, so SharePoint can later offer them as search filters.

## 2. Ticket lists

| List | Columns (type; **i** = index) |
|---|---|
| `HD_Tickets` | `Title` (text) · `Description` (rich note) · `Priority` (choice: Critical, High, Medium, Low; default Medium) · `Status` (choice: New, Assigned, InProgress, Pending, Escalated, Resolved, Closed, Merged, Spam; **i**) · `TicketType` (choice: Incident, Request, Problem, Change) · `RequesterEmail` (text, **i**; copy for search and lists, never used to match a person or address an e-mail) · `Requester` (user) · `AssignedAgent` (user, **i**) · `Department` (lookup to `HD_Categories`.`CategoryName`, **i**) · `SubCategory` (lookup to `HD_SubCategories`.`SubCategoryName`) · `CreatedDate` (date and time, **i**) · `AssignedDate`, `InProgressDate`, `ResolvedDate`, `ClosedDate` (date and time) · `SLADueDate` (date and time, **i**) · `IsEscalated` (yes/no) · `ReopenCount` (number) · `ResolutionNotes` (rich note) · `SatisfactionComment` (note) · `SourceChannel` (choice: Portal, Email, Phone **N**, Assistant **N**) · `AIResolutionShown` (yes/no) · `AIResolutionText` (note) · `MergedIntoTicketID` (number, **i**; **display copy and queue filter only**, section 5.1) · `MergedTicketCount` (number) · `TicketID0` (text, `HD-<Id>`) · `ConvertToKB` (choice: Pending, Yes, No) |
| `HD_Tickets`, new columns **N** | `PublicThread` (plain note, section 5) · `SatisfactionScore` (number 1 to 5) · `PendingSince` (date and time) · `RaisedFor` (user), `RaisedForEmail` (text): display copies · `SourceTicketNumber` (text, **i**): a wish written by the requester, checked before use |
| `HD_TicketLinks` **N, staff only** | `Title` · `PrimaryTicketId` (number, **i**) · `LinkedTicketId` (number, **i**; empty until the person has confirmed) · `Kind` (choice: merge, raisedFor) · `ExpectedPerson` (user; raisedFor only) · `LinkedAt` (date and time) · `CopiedUntil` (date and time; merge only: older comments were copied to the main ticket) · `MirroredStatus` (text: the last status staff wrote to the linked ticket) · `IsOpen` (yes/no, **i**). One row per linked ticket. **The only source for copying, group limits and linked-ticket screens** |
| `HD_TicketComments` | `Title` · `TicketLookup` (lookup to `HD_Tickets`, **i**) · `CommentText` (rich note) · `CommentDate` (date and time) · `CommentBy` (user, kept for reports; screens show *Created By*) · `CommentType` (choice: Reply) · `IsImportant`, `IsUrgent` (yes/no). `IsInternal` is not created: internal notes have their own list |
| `HD_TicketNotes` **N** | `Title` · `TicketLookup` (lookup, **i**) · `CommentText` (rich note) · `IsImportant`, `IsUrgent` (yes/no) · `CopiedFrom` (text, `HD-<ticket>#<comment ID>`, for entries copied by a merge; prevents double copies) |
| `HD_AuditLog` | `Title` · `Action` (choice, section 6) · `OldValue`, `NewValue` (text) · `ActionDetails` (note) · `ActionDate` (date and time, **i**) · `ActionBy` (user) · `Ticket` (lookup, **i**) · `KBArticleId` (number, **i**) · `KBArticleKey` (text, **i**) **N** |
| `HD_Notification` | `Title` · `Recipient` (text) · `RecipientEmail` (text, **i**; empty = addressed to a role) · `HD_Role` (choice: Agent, Supervisor, Requester; **i**) · `NotificationType` (choice, section 6) · `Message` (note) · `IsRead` (yes/no) · `CreatedDate` (date and time, **i**) · `TicketID` (lookup, not required) |
| `HD_UserState` **N** | `Title` (**i**; `pins`, `bell`, `view`) · `StateValue` (plain note, JSON). One user can read and write only own rows. Holds pinned tickets per role, last-read time and read role messages, last dashboard |

Ticket files are **attachments of the ticket item**; files on an internal note are attachments of the note. The sample's library `HD_Attachments` is not created. Limits from the sample: 5 files per ticket, 5 MB each, types pdf, png, jpg, jpeg, gif, doc, docx, xls, xlsx, csv, txt, log.

## 3. Reference and knowledge lists

| List | Columns |
|---|---|
| `HD_Categories` | `Title` · `CategoryName` (text, **i**) · `CategoryDescription` (note; the screen calls it keywords) · `IconName` · `SortOrder` (number) · `IsActive` (yes/no) · `DefaultAgent` (user) · `Stage` (number, order in the rotation) · `SubCategory` (lookup, several values). **A category may have several rows, one per agent and stage**; the first row by `SortOrder` is the one tickets point to |
| `HD_SubCategories` | `Title` · `SubCategoryName` · `ParentCategory` (lookup to `HD_Categories`) · `IsActive` |
| `HD_Agents` | `Title` · `Agent` (user) · `AvailabilityStatus` (choice: Available, Busy, Unavailable) · `Specializations` (text, comma-separated) · `MaxOpenTickets` (number) · `IsActive` (yes/no) |
| `HD_EmailTemplates` | Not created: release 1 sends no e-mail (sponsor decision, 27 December 2026) |
| `HD_KnowledgeDocuments` (library; major and minor versions, content approval, drafts visible to approvers and authors) | `ArticleTitle` · `Summary` (note, filled from the first 500 characters) · `ArticleStatus` (choice: Draft, In Review, Published, Withdrawn **N**) · `KBCategory`, `KBSubCategory` (lookups) · `Tags` (text) · `PublishDate` (date and time) · `ApprovedBy` (user) · `SourceTicketID` (number) · `AttachmentUrl` (text) · `RejectionReason` (note) · `ArticleKey` **N** (text, **i**; GUID set once at creation, used in links and folder names, because the item ID changes when a file moves to another library). Word files attached to an article live in the folder `_files/<ArticleKey>`, with an empty `ArticleStatus`. **Article and attached files are one unit** in publish, withdraw, delete and restore. Attached files are never articles: they are not listed, not synchronised and not used by AI |
| `HD_KnowledgeArchive` **N** (library, staff only) | Same columns and the same `_files/<ArticleKey>` folders. Holds withdrawn articles |
| `HD_AIResolutionLog` | `Title` (no question text) · `QueryText`, `AISummary` (note; filled only when question storage is on) · `Requester` (user) · `QueryDate` (date and time, **i**) · `WasHelpful` (yes/no) · **N:** `SessionId` (text, **i**) · `Outcome` (choice: open, solved, not_helpful, reported_harmful, ticket_created, not_found, blocked, limit, error) · `Reason` · `RequestId` · `TicketNumber` · `EndedAt` |
| `HD_AIConnection` **N** | `Title` (`connection`, `state`, `setup`, `consent`, `lastTest`) · `ConfigValue` (plain note, JSON). Addresses and IDs only, never a key |

`LastIndexedDate`, which the sample reads, is **not** created: writing it after indexing would create a new draft version of every article.

## 4. `HD_SystemConfig`: one row per setting

`Title` = key (**i**), `ConfigValue` = JSON in a plain note. Every reader validates the JSON, falls back to the default and shows staff that it did so. Saving writes one audit entry with old and new value.

| Key | Value and default | Origin |
|---|---|---|
| `sla_config` | `workStart` 09:00, `workEnd` 18:00, `workingDays` Mon to Fri, `holidays` [] (ISO dates). Time zone from the site's regional settings, shown read-only | Sample |
| `sla_days` **N** | Working days per priority. Proposed: Critical 1, High 2, Medium 3, Low 5 | Moved from "Configuration Setting". The sample has no default values |
| `escalation` **N** | `requesterCanEscalate` per priority (proposed: Critical and High), `rescheduleDays` (proposed: 1) | Moved from "Configuration Setting" (`EscalateIsAvailable`, "Escalate Days") |
| `notification_rules` **N** | Per event: `active` and `message` with placeholders | Moved from "Configuration Setting" (`Email`, `Notifications`, `AIUrl` as text) |
| `auto_assignment` | `enabled` true, `maxTicketsPerAgent` 15, `fallback` Unassigned / Round-Robin / Supervisor, **N** `fallbackSupervisors` [] | Sample |
| `merge_settings` | `enabled` true, `maxPerGroup` 10 | Sample |
| `pending_user` | `enabled`, `autoCloseHours` 120, `reminder1Hours` 24, `reminder2Hours` 72 | Sample; had no screen |
| `aibot_settings` | `fileUploadLimit`, `storeQuestions` **N** false, `storeQuestionsDays` **N** 30. The on/off switch and token limit move to the backend | Sample |
| `ai_pause` **N** | `paused`, by, at, reason. Supervisors may pause; it hides the assistant for everyone | New |
| `index_cleanup` **N** | Item IDs whose removal from the AI index failed; the next administrator refresh works through them and empties the list | New |
| `branding` **N** | Product title, logo address on the site, assistant name | New |
| `assistant_texts` **N** | Optional replacements for the loading texts | Replaces list `AI_Search_Master` |
| `schemaVersion` **N** | Number, last run, person | New |

Not carried over: `split_settings` and `email_classification` (no feature in the sample uses them); `agent_mappings` (a second copy of `HD_Categories`; the sample assigns only from `HD_Categories`, wp:132329); `pinned_tickets:<user>` (now `HD_UserState`). The lists "Configuration Setting" and `AI_Search_Master` are not created.

## 5. `PublicThread` format

JSON array, oldest first, written by staff browsers and read only by the requester's screen: `{ id, at, by, kind, html }`, `kind` = reply, status, merged, reopened, file. `id` is the comment item's ID, so a repeated write cannot duplicate an entry. Written with the item's version (ETag); on conflict read, merge by `id` and try again up to three times. At most 60,000 characters; older entries then move to a ticket attachment `earlier-replies.html`. Whether SharePoint accepts that size in a list column through REST is Unverified (test L6). Text is sanitised when written and again when shown.

The staff member's own browser writes the copy together with the reply. If it closes too early, the same person's next session completes it. No browser copies a comment written by somebody else, because a requester could add a comment row to a stranger's ticket. Staff screens mark a comment as "not part of this ticket" if its *Created By* is neither the creator of the ticket or of a linked ticket, nor known staff (`HD_Agents`, HD-Agents, HD-Supervisors).

### 5.1 Linked tickets

Two cases use the same mechanism: **merge** (several people, same problem) and **raisedFor** (an agent creates a ticket for a person who cannot see it). The *main ticket* is the one agents work on. The *linked ticket* belongs to the other person and is a **mirror** of the main ticket.

**Creating the link.** Only a staff browser writes `HD_TicketLinks`.

| Kind | Steps |
|---|---|
| merge | Checks (section 6), row in `HD_TicketLinks`, then copies of comments, notes and files, then `CopiedUntil`. **All copies go to `HD_TicketNotes`, files as attachments of the note**, never to the main ticket itself: its requester can open every attachment there and would see another person's files. If the merged ticket already had linked tickets, their rows now point to the new main ticket |
| raisedFor | The agent's browser creates the ticket and a row with `ExpectedPerson` and no `LinkedTicketId`. The confirmation link holds only the ticket number, because addresses are stored in browsers and logs. The person opens it and confirms; this creates a ticket with the title "Confirmation of HD-12" and `SourceTicketNumber`. The app does not assign it and sends no new-ticket notice. A staff browser completes the row **only if SharePoint's *Created By* of that ticket is the same user as `ExpectedPerson`**. Neither an address nor `RequesterEmail` is compared. It then copies title, description, priority and category once from the main ticket. No match: it becomes an ordinary ticket, is assigned normally, and staff see why. A second confirmation by the same person opens the first ticket |

**What the linked ticket is**

| Topic | Rule |
|---|---|
| Status | Copy of the main ticket: `Status`, `AssignedAgent`, `ResolvedDate`, `ResolutionNotes`. When the main ticket is closed, the linked one becomes Merged and the row is no longer open |
| Assignment, due date, escalation | None of its own. SLA state None. Not counted in an agent's open tickets |
| Queues, dashboards, reports, exports | Left out through `MergedIntoTicketID`, except in the "Linked" filter. Only the satisfaction score counts, because it was given by that person |
| Replies to the requester | Public replies by staff go to `PublicThread` of the main ticket and of every linked ticket. *merge:* only from `LinkedAt` on. *raisedFor:* all since creation. Replies by other requesters are never copied. Files that staff add to such a reply are copied to the linked ticket's attachments |
| Warning before sending | "This reply goes to 3 people", with names, for staff only |

**What the person does on the linked ticket, and how it reaches the agent**

| Action | Effect |
|---|---|
| Reply, file | Stays on the linked ticket. Staff read it inside the main conversation, with ticket number and name. Nothing is copied. For a merge, comments before `CopiedUntil` are not shown twice |
| Close (when Resolved) | *raisedFor:* closes the main ticket. *merge:* ends only this person's ticket (Merged) |
| Reopen (48 hours) | Reopens the main ticket. If that is already closed: refused, with "create a new ticket" |
| Escalate | Escalates the main ticket, if allowed for its priority |
| Score, comment | Stays here; shown in the main ticket |

A staff browser applies these actions when the linked ticket's `Status` differs from `MirroredStatus`: allowed action of the table, then it is applied to the main ticket; anything else is overwritten. It runs when a notice for a linked ticket arrives, when the main ticket is opened, and once an hour for all open rows. It first updates the row in `HD_TicketLinks` with its version (ETag); only the browser that succeeds writes audit entries and notices.

**Tampering.** If a requester writes `MergedIntoTicketID` or `SourceTicketNumber` on an own ticket, no row exists in `HD_TicketLinks`, so nothing is copied. The hourly run removes a `MergedIntoTicketID` without a row, restores a missing one, and writes an audit entry, so such a ticket cannot hide from the queue. Changing *Created By* would not help either: the person would lose access to that ticket (Inferred, test L6).

## 6. Fixed values and rules taken from the sample

| Rule | Value |
|---|---|
| Ticket number | `HD-<list item ID>` |
| Allowed status changes | See the table below. The sample limits requesters and agents by a narrower table and lets supervisors choose any of six statuses (wp:117011 to 117049); this one covers both |
| Dates | Set with the status: `AssignedDate`, `InProgressDate`, `ResolvedDate`, `ClosedDate` (also for Merged) |
| Closing a linked ticket | A Resolved ticket with a row in `HD_TicketLinks` becomes Merged, not Closed. The requester's browser cannot read that list and uses `MergedIntoTicketID`; the staff browser corrects a wrong value |
| Due date | Creation time plus the priority's working days on the working calendar. Changing the priority recalculates from the creation time, except for escalated tickets |
| SLA state | None (Resolved, Closed, Merged, Spam); Paused (Pending); Unconfigured (no due date); Breached (past due); AtRisk (75% of working time used); otherwise OnTrack |
| Pause **N** | On leaving Pending the due date moves by the working time spent in Pending. The sample only hides the clock, so a ticket could be breached the moment it resumed |
| Escalation | Sets Escalated, `IsEscalated`, and a due date `rescheduleDays` working days from now; tells the agent and supervisors, and the requester unless he or she escalated |
| Requester may escalate | If allowed for the priority, and not Resolved, Closed, Escalated, Merged or Spam |
| Reopen | Requester: within 48 hours of `ResolvedDate`. Staff: no time limit. Status New, `ReopenCount` + 1, the agent stays, `ResolvedDate` is emptied. **N** The due date moves by the working time spent in Resolved, as for Pending; without this, a reopened ticket can be breached at once. A ticket that was late when it was resolved stays late. *(The sample keeps the old date; its button sets InProgress, its reply route New)* |
| Unassign | Status New; `AssignedAgent` and `AssignedDate` emptied (wp:132063). The same happens when an agent moves an assigned ticket to another category. No new rotation: a staff browser completes a missing *automatic* assignment only if the audit log has no Assigned or Unassigned entry for the ticket |
| Merge | All participants are open (New, Assigned, InProgress, Pending, Escalated) and not linked to another ticket; group size, main ticket included, within `maxPerGroup`, counted in `HD_TicketLinks`. The merged ticket takes over the main ticket's status (section 5.1), not Merged at once: in the sample, too, its requester keeps progress, closing, score and reopening. Resolved tickets must be reopened first (wp:86850). A main ticket with linked tickets cannot be marked as Spam |
| Rotation | Rows of the active category that name the sub-category, otherwise rows without one; each agent once; no `HD_Agents` row or empty availability counts as Available; order by `Stage`, then row ID; position = ticket ID modulo number of agents (qa1, wp:132470 to 132700) |
| Close selected **N** | Supervisor, long-waiting Pending tickets: Pending → Resolved → Closed in one action, both dates, two audit entries |
| Self-assign | First reply by an agent on an unassigned ticket assigns it to that agent; category and sub-category are required |
| Article age | "May be outdated" from 180 days after `PublishDate`; highlighted for supervisors from 90 days |
| Article files | `.docx` and HTML. `.doc` can be attached, but not displayed or used by AI. Limit 10 MB |

**Allowed status changes** (code: `app/src/rules/status.ts`)

| From | To | Condition |
|---|---|---|
| New | Assigned, InProgress, Pending, Escalated, Resolved, Spam | Assigned needs an agent |
| Assigned, InProgress, Pending, Escalated | each other, Resolved, Spam | |
| Assigned, InProgress, Pending, Escalated | **New** | **Only through Unassign** |
| Resolved | New | Only through Reopen |
| Resolved | Closed | Own requester or supervisor, as in the sample; not for a linked ticket |
| Resolved | Merged | Only for a ticket that is already linked, when it or its main ticket is closed |
| Spam | New | Staff |
| Closed, Merged | - | Final for everybody |

Mirror writes (section 5.1) copy the main ticket's status and do not use this table. Escalated is set only by Escalate.

**Notification events** (also the keys in `notification_rules`): New, **UnAssigned** (a ticket has no agent; to supervisors and available agents), Assigned, Reply, Attachment, Internal Note, In Progress, Pending Info, Resolved, Closed, Merged, Reopened, Escalated, SLA Warning, SLA Breached, **Draft Created** (to the author, wp:140757), Submitted for Approval, Resubmitted, Approved / Published, Rejected / Returned; **N** Withdrawn, AI answer reported.

**Placeholders:** `[Ticket ID]`, `[Display Name]`, `[Old Status]`, `[New Status]`, `[Agent Name]`, `[KB ID]`, `[KB Article Title]`, `[Author Name]`, `[Approver Name]`. Values are inserted as text, never as HTML.

**Audit actions:** Created, Assigned, Unassigned, StatusChanged, Escalated, Resolved, Reopened, Merged, LinkedNotify, UrgentComment, AttachmentUploaded, FieldChanged, Draft Created, Submitted for Approval, Approved / Published, Rejected / Returned, Edited, Version Restored, Withdrawn **N**, Article Deleted, Config Added, Config Updated, Config Deleted, Config Enabled, Config Disabled, AI Connected **N**, AI Disconnected **N**, AI State Changed **N**. Completing or correcting a link (section 5.1) is written as FieldChanged.

## 7. Not verified

Column types and choice values against a real installation of the sample; the size limit of `PublicThread`; indexes on user and lookup columns above 20,000 items; whether an agent without extra rights can store a person in `ExpectedPerson` who has never opened the site. All belong to test L6. Item IDs and versions after a move between libraries belong to L4.
