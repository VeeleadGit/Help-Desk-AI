# Data schema: lists, columns, permissions

Owner: Technical writer (doc); tables and evidence by the Intern developer (int). Date: 26 December 2026. Checked against the product's setup code in `app/src/provisioning`. A test compares every list, column, type and index in section 3 with `schema.ts`, so the two agree. The reasons are in `design/05-data-model.md`. Version of the data structure: 1.

**For:** developers, administrators who check an installation, and testers. The Setup wizard creates all of this; nobody creates a list by hand.

## 1. How to read the evidence

The original source code and a live installation were not available. We read the compiled sample.

| Label | Name of a column | Type of a column |
|---|---|---|
| **Confirmed** | The sample's code reads or writes exactly this name | The code fits only this type: it expands a person or lookup, writes `<name>Id`, checks for a choice column, or creates the column itself |
| **Inferred** | The sample searches for the column under several names, or does not use it | Our reading of how the value is used |
| **New** | Not in the sample; decided in the data model | Same |

`wp:NNN` is a line in the pretty-printed web part of the sample. Choice values are Inferred unless section 4 says otherwise. Which columns the sample had indexed is unknown; the index marks below come from the product's setup.

## 2. Lists and permissions

Setup gives every list its own permissions. No role may delete a list, change a column or read more than this table says.

| List | Purpose | HD-Requesters | HD-Agents | HD-Supervisors |
|---|---|---|---|---|
| `HD_Tickets` | Tickets and their files | View, add, edit **own** | Staff | Staff |
| `HD_TicketComments` | Public replies | View, add **own** | Staff | Staff |
| `HD_TicketNotes` | Internal notes | **None** | Staff | Staff |
| `HD_TicketLinks` | Merged tickets and tickets raised for somebody | **None** | Staff | Staff |
| `HD_Notification` | Notices for staff | View, add **own** | Staff | Staff |
| `HD_AuditLog` | History | View, add **own** | View all, add | View all, add |
| `HD_AIResolutionLog` | Assistant sessions | View, add, edit **own** | View, add, edit **own** | Staff |
| `HD_UserState` | Pins, bell, last view | View, add, edit **own** | Same | Same |
| `HD_KnowledgeDocuments` | Articles | Read approved versions | Read | Read |
| `HD_KnowledgeArchive` | Withdrawn articles | **None** | Read | Read |
| `HD_Categories`, `HD_SubCategories`, `HD_Agents`, `HD_SystemConfig` | Settings | Read | Read | Settings |
| `HD_AIConnection` | Address of the AI backend, never a key | Read | Read | Read |
| `HD_AppSettings` | Function app URL, endpoints, release address | None | None | None |
| `HD_EmailLog` | One row for each e-mail to a requester. Flags: `EmailSent` (yes/no), `EmailSentDate`, `EmailAttempts`, `EmailError`; also `TicketRef`, `EmailEvent`, `RecipientEmail` | Own, add and edit | Own, add and edit | Own, add and edit |
| `HD_ErrorLog` | Errors of the app with a screenshot (attachment); columns `ErrorCode`, `ErrorMessage`, `AppPage`, `Reference`, `AppVersion`, `Browser` | Own, add and edit | Own, add and edit | Own, add and edit |

*Staff* = view, add and edit all items, but delete none. *Settings* = the same with the right to delete. Only site owners change knowledge, because the assistant answers from it. *Own* = items created by the signed-in person. Site owners have full control. The app finds a person's role from these permissions: add on `HD_Tickets` = requester, view on `HD_TicketNotes` = agent, edit on `HD_SystemConfig` = supervisor. Each group also receives SharePoint's level *Read* on the site itself.

**Permission levels that Setup creates.** None contains the right to manage lists.

| Level | Rights | Used for |
|---|---|---|
| Helpdesk Requester | View, add, edit | Requesters on own tickets; own rows of the session log and user state |
| Helpdesk Add Only | View, add | Requesters on replies, notices, history |
| Helpdesk Staff | View, versions, add, edit, items of other people | Agents and supervisors on tickets, replies, notes and notices |
| Helpdesk Settings | As staff, plus delete | Supervisors on categories, agents and settings |
| Helpdesk Log | View, versions, add, items of other people | Staff on the history: no editing, no deleting |

The levels *Helpdesk Knowledge Author* and *Helpdesk Knowledge Approver* of version 1.3 and older are no longer used. Setup takes them off the lists; an administrator can delete them.

**Settings of the lists**

| Setting | Lists |
|---|---|
| People read and change only their own items (staff levels override it) | `HD_Tickets`, `HD_TicketComments`, `HD_Notification`, `HD_AuditLog`, `HD_AIResolutionLog`, `HD_UserState` |
| Version history | All, except `HD_AIResolutionLog` and `HD_UserState`: old versions would keep questions that the app has deleted on purpose |
| Drafts and approval; drafts visible to their author and to approvers | `HD_KnowledgeDocuments` only |
| Appears in SharePoint and Microsoft 365 search | `HD_KnowledgeDocuments` only |
| Mark `[hd-setup]` in the description | All. It tells Setup that the list is its own. Do not remove it |

The simple columns of the two libraries are site columns in the group "Helpdesk", so that they can later serve as search filters.

**Not proven.** Nobody has tested in a tenant that *own items* also protects attachments, search and export (test L6). No real data before that test passes.

## 3. Columns

SharePoint adds `Id`, `Created`, `Created By`, `Modified`, `Modified By`, attachments and versions by itself. They are not listed, but **only `Created By` and `Created` may be trusted** to say who wrote something: requesters can change every column of their own ticket.

**"required"** in the tables means that the app always writes a value. Setup does **not** make the column mandatory in SharePoint. Limits on length, other than 255 characters for a single line of text, are kept by the app and not by the column.

Standard values: `Priority` Medium, `Status` New, `TicketType` Incident, `SourceChannel` Portal, `AvailabilityStatus` Available, `Outcome` open, `CommentType` Reply. Yes/No columns start with No, except `IsActive` and `IsOpen`.

<!-- tables: start (generated, do not edit) -->

**`HD_Tickets`** (wp:128351-128387, 129136-129144, 133034-133058, 133259, 137153)

| Columns | Type | Settings | Name is | Type is |
|---|---|---|---|---|
| `Title` | Single line of text | required | Confirmed | Confirmed |
| `Description`, `ResolutionNotes` | Multiple lines, rich text |  | Confirmed | Inferred |
| `Priority` | Choice: Critical, High, Medium, Low | required | Confirmed | Inferred |
| `Status` | Choice: New, Assigned, InProgress, Pending, Escalated, Resolved, Closed, Merged, Spam | required, indexed | Confirmed | Inferred |
| `TicketType` | Choice: Incident, Request, Problem, Change |  | Confirmed | Inferred |
| `RequesterEmail` | Single line of text | indexed | Confirmed | Inferred |
| `Requester` | Person | required | Confirmed | Confirmed |
| `AssignedAgent` | Person | indexed | Confirmed | Confirmed |
| `Department` | Lookup to `HD_Categories` | indexed | Confirmed | Confirmed |
| `SubCategory` | Lookup to `HD_SubCategories` |  | Confirmed | Confirmed |
| `CreatedDate` | Date and time | required, indexed | Confirmed | Inferred |
| `AssignedDate`, `InProgressDate` | Date and time |  | Confirmed | Inferred |
| `ResolvedDate`, `ClosedDate`, `SLADueDate` | Date and time | indexed | Confirmed | Inferred |
| `FirstReplyDue`, `FirstReplyDate`, `PendingSince` | Date and time |  | New | New |
| `IsEscalated`, `AIResolutionShown` | Yes/No |  | Confirmed | Inferred |
| `ReopenCount`, `MergedTicketCount` | Number |  | Confirmed | Inferred |
| `SatisfactionComment` | Multiple lines, plain |  | Confirmed | Confirmed |
| `SourceChannel` | Choice: Portal, Email, Phone, Assistant |  | Confirmed | Inferred |
| `AIResolutionText` | Multiple lines, plain |  | Confirmed | Inferred |
| `MergedIntoTicketID` | Number | indexed | Confirmed | Inferred |
| `TicketID0` | Single line of text |  | Confirmed | Inferred |
| `ConvertToKB` | Choice: Pending, Yes, No |  | Confirmed | Inferred |
| `PublicThread` | Multiple lines, plain, at most 60,000 characters |  | New | New |
| `SatisfactionScore` | Number |  | New | New |
| `RaisedFor` | Person |  | New | New |
| `RaisedForEmail` | Single line of text |  | New | New |
| `SourceTicketNumber` | Single line of text | indexed | New | New |

**`HD_TicketLinks`** (new list)

| Columns | Type | Settings | Name is | Type is |
|---|---|---|---|---|
| `Title` | Single line of text | required | New | New |
| `PrimaryTicketId` | Number | required, indexed | New | New |
| `LinkedTicketId` | Number | indexed | New | New |
| `Kind` | Choice: merge, raisedFor | required | New | New |
| `ExpectedPerson` | Person |  | New | New |
| `LinkedAt`, `CopiedUntil` | Date and time |  | New | New |
| `MirroredStatus` | Single line of text |  | New | New |
| `IsOpen` | Yes/No | indexed | New | New |

**`HD_TicketComments`** (wp:128388-128402, 134022)

| Columns | Type | Settings | Name is | Type is |
|---|---|---|---|---|
| `Title` | Single line of text | required | Confirmed | Confirmed |
| `TicketLookup` | Lookup to `HD_Tickets` | required | Confirmed | Confirmed |
| `TicketRef` | Number | indexed | New | New |
| `CommentText` | Multiple lines, rich text | required | Confirmed | Inferred |
| `CommentDate` | Date and time |  | Confirmed | Inferred |
| `CommentBy` | Person |  | Confirmed | Confirmed |
| `CommentType` | Choice: Reply |  | Confirmed | Inferred |
| `IsImportant`, `IsUrgent` | Yes/No |  | Confirmed | Inferred |

**`HD_TicketNotes`** (new list)

| Columns | Type | Settings | Name is | Type is |
|---|---|---|---|---|
| `Title` | Single line of text | required | New | New |
| `TicketLookup` | Lookup to `HD_Tickets` | required | New | New |
| `TicketRef` | Number | indexed | New | New |
| `CommentText` | Multiple lines, rich text | required | New | New |
| `IsImportant`, `IsUrgent` | Yes/No |  | New | New |
| `CopiedFrom` | Single line of text |  | New | New |

**`HD_AuditLog`** (wp:128403-128414, 129200-129235, 129456)

| Columns | Type | Settings | Name is | Type is |
|---|---|---|---|---|
| `Title` | Single line of text | required | Confirmed | Confirmed |
| `Action` | Choice (values in section 4) | required | Confirmed | Inferred |
| `OldValue`, `NewValue` | Single line of text |  | Confirmed | Inferred |
| `ActionDetails` | Multiple lines, plain |  | Confirmed | Inferred |
| `ActionDate` | Date and time | required, indexed | Confirmed | Inferred |
| `ActionBy` | Person |  | Confirmed | Confirmed |
| `Ticket` | Lookup to `HD_Tickets` |  | Inferred | Confirmed |
| `TicketRef` | Number | indexed | New | New |
| `KBArticleId` | Number | indexed | Inferred | Inferred |
| `KBArticleKey` | Single line of text | indexed | New | New |

**`HD_Notification`** (wp:138054-138086, 138270-138300)

| Columns | Type | Settings | Name is | Type is |
|---|---|---|---|---|
| `Title` | Single line of text | required | Confirmed | Confirmed |
| `Recipient` | Single line of text |  | Confirmed | Inferred |
| `RecipientEmail` | Single line of text | indexed | Confirmed | Inferred |
| `HD_Role` | Choice: Agent, Supervisor, Requester | indexed | Confirmed | Confirmed |
| `NotificationType` | Choice (values in section 4) |  | Confirmed | Confirmed |
| `Message` | Multiple lines, plain |  | Confirmed | Inferred |
| `IsRead` | Yes/No |  | Confirmed | Inferred |
| `CreatedDate` | Date and time | indexed | Confirmed | Inferred |
| `TicketID` | Lookup to `HD_Tickets` |  | Confirmed | Confirmed |
| `TicketRef` | Number | indexed | New | New |
| `KBArticleKey` | Single line of text |  | New | New |

**`HD_UserState`** (new list)

| Columns | Type | Settings | Name is | Type is |
|---|---|---|---|---|
| `Title` | Single line of text | required, indexed | New | New |
| `UserRef` | Number | indexed | New | New |
| `StateValue` | Multiple lines, plain | required | New | New |

**`HD_Categories`** (wp:132488-132500, 135550-135556, 142496-142510)

| Columns | Type | Settings | Name is | Type is |
|---|---|---|---|---|
| `Title` | Single line of text | required | Confirmed | Confirmed |
| `CategoryName` | Single line of text | required, indexed | Confirmed | Inferred |
| `CategoryDescription` | Multiple lines, plain |  | Confirmed | Inferred |
| `IconName` | Single line of text |  | Confirmed | Inferred |
| `SortOrder`, `Stage` | Number |  | Confirmed | Inferred |
| `IsActive` | Yes/No |  | Confirmed | Inferred |
| `DefaultAgent` | Person |  | Confirmed | Confirmed |
| `SubCategory` | Lookup, several values to `HD_SubCategories` |  | Inferred | Confirmed |

**`HD_SubCategories`** (wp:132280-132307, 135665-135710, 135978)

| Columns | Type | Settings | Name is | Type is |
|---|---|---|---|---|
| `Title` | Single line of text | required | Confirmed | Confirmed |
| `SubCategoryName` | Single line of text | required | Confirmed | Inferred |
| `ParentCategory` | Lookup to `HD_Categories` | required | Inferred | Confirmed |
| `IsActive` | Yes/No |  | Confirmed | Inferred |

**`HD_Agents`** (wp:128416-128425, 132429, 144466, 144497)

| Columns | Type | Settings | Name is | Type is |
|---|---|---|---|---|
| `Title` | Single line of text | required | Inferred | Inferred |
| `Agent` | Person | required | Confirmed | Confirmed |
| `AvailabilityStatus` | Choice: Available, Busy, Unavailable |  | Confirmed | Inferred |
| `Specializations` | Single line of text |  | Confirmed | Inferred |
| `MaxOpenTickets` | Number |  | Confirmed | Inferred |
| `IsActive` | Yes/No |  | Confirmed | Inferred |

**`HD_KnowledgeDocuments` and `HD_KnowledgeArchive` (libraries, same columns)** (wp:128427-128453, 140376-140377, 145118)

| Columns | Type | Settings | Name is | Type is |
|---|---|---|---|---|
| `ArticleTitle`, `Tags`, `AttachmentUrl` | Single line of text |  | Confirmed | Inferred |
| `Summary` | Multiple lines, plain, at most 500 characters |  | Confirmed | Inferred |
| `ArticleStatus` | Choice: Draft, In Review, Published, Withdrawn |  | Confirmed | Confirmed |
| `KBCategory` | Lookup to `HD_Categories` | indexed | Confirmed | Confirmed |
| `KBSubCategory` | Lookup to `HD_SubCategories` |  | Confirmed | Confirmed |
| `PublishDate` | Date and time |  | Confirmed | Inferred |
| `ApprovedBy` | Person |  | Confirmed | Confirmed |
| `SourceTicketID` | Number |  | Confirmed | Inferred |
| `RejectionReason` | Multiple lines, plain |  | Confirmed | Inferred |
| `ArticleKey` | Single line of text | indexed | New | New |

**`HD_AIResolutionLog`** (wp:142030-142088, 142150-142190)

| Columns | Type | Settings | Name is | Type is |
|---|---|---|---|---|
| `Title` | Single line of text | required | Confirmed | Confirmed |
| `QueryText`, `AISummary` | Multiple lines, plain |  | Confirmed | Inferred |
| `Requester` | Person |  | Confirmed | Confirmed |
| `QueryDate` | Date and time | indexed | Confirmed | Confirmed |
| `WasHelpful` | Yes/No |  | Confirmed | Confirmed |
| `SessionId` | Single line of text | indexed | New | New |
| `Outcome` | Choice: open, solved, not_helpful, reported_harmful, ticket_created, not_found, blocked, limit, error |  | New | New |
| `Reason`, `RequestId`, `TicketNumber` | Single line of text |  | New | New |
| `EndedAt` | Date and time |  | New | New |

**`HD_SystemConfig`** (wp:128325-128350, 129889-129925)

| Columns | Type | Settings | Name is | Type is |
|---|---|---|---|---|
| `Title` | Single line of text | required, indexed | Confirmed | Confirmed |
| `ConfigValue` | Multiple lines, plain | required | Confirmed | Confirmed |

**`HD_AIConnection`** (new list)

| Columns | Type | Settings | Name is | Type is |
|---|---|---|---|---|
| `Title` | Single line of text | required | New | New |
| `ConfigValue` | Multiple lines, plain | required | New | New |

**`HD_AppSettings`** (new list)

| Columns | Type | Settings | Name is | Type is |
|---|---|---|---|---|
| `Title` | Single line of text | required, indexed | New | New |
| `SettingValue`, `SettingDescription` | Multiple lines, plain |  | New | New |

**`HD_EmailLog`** (new list)

| Columns | Type | Settings | Name is | Type is |
|---|---|---|---|---|
| `Title` | Single line of text | required | New | New |
| `TicketRef` | Number | indexed | New | New |
| `EmailEvent`, `RecipientEmail` | Single line of text |  | New | New |
| `EmailSent` | Yes/No | indexed | New | New |
| `EmailSentDate` | Date and time |  | New | New |
| `EmailAttempts` | Number |  | New | New |
| `EmailError` | Multiple lines, plain |  | New | New |

**`HD_ErrorLog`** (new list)

| Columns | Type | Settings | Name is | Type is |
|---|---|---|---|---|
| `Title` | Single line of text | required | New | New |
| `ErrorCode` | Single line of text | indexed | New | New |
| `ErrorMessage` | Multiple lines, plain |  | New | New |
| `AppPage`, `Reference`, `AppVersion`, `Browser` | Single line of text |  | New | New |

<!-- tables: end -->

## 4. Longer value lists

| Column | Values | Evidence |
|---|---|---|
| `HD_AuditLog.Action` | Created, Assigned, Unassigned, StatusChanged, Escalated, Resolved, Reopened, Merged, LinkedNotify, UrgentComment, AttachmentUploaded, FieldChanged, Draft Created, Submitted for Approval, Approved / Published, Rejected / Returned, Edited, Version Restored, Article Deleted, Config Added, Config Updated, Config Deleted, Config Enabled, Config Disabled | From the data model |
| | Withdrawn, AI Connected, AI Disconnected, AI State Changed | New |
| `HD_Notification.NotificationType` | New, UnAssigned, Assigned, Reply, Attachment, Internal Note, In Progress, Pending Info, Resolved, Closed, Merged, Reopened, Escalated, SLA Warning, SLA Breached, Draft Created, Submitted for Approval, Resubmitted, Approved / Published, Rejected / Returned | From the data model. That the column is a choice is Confirmed (wp:138285-138300) |
| | Withdrawn, AI answer reported | New |
| `HD_SystemConfig.Title` | `sla_config`, `auto_assignment`, `merge_settings`, `pending_user`, `aibot_settings` | Confirmed (wp:143299-144204) |
| | `sla_days`, `escalation`, `notification_rules`, `ai_pause`, `ai_text_cleanup`, `index_cleanup`, `branding`, `assistant_texts`, `schemaVersion` | New |
| `HD_UserState.Title` | `pins`, `bell`, `view`, `aiNotice` | New |

## 5. Columns with special rules

- **`TicketRef` and `UserRef`** repeat the ID of the ticket or person as a plain number. SharePoint does not use an index on a lookup or person column to stay below its limit of 5,000 rows, so the app filters by the number. The lookup stays for people who open the list itself.
- **Category rows.** One category can have several rows, one per agent. Tickets point to the row with the lowest `SortOrder`. `Stage` is the agent's place in the rotation.
- **`MergedIntoTicketID`** is a display copy. Only a row in `HD_TicketLinks` makes a link valid. A linked ticket copies the status of the main ticket and has no due date.
- **`PublicThread`** holds a JSON list `{ id, at, by, kind, html }` with replies and news from staff. It never holds internal notes or the names of other requesters.
- **`ConfigValue` and `StateValue`** hold JSON in a *plain* text column. In a rich text column SharePoint wraps the text in HTML; the sample had to repair this (wp:128328-128350).
- **`ArticleStatus`** is empty for files attached to an article. Such files are not articles: never list them, search them or send them to the AI.
- **`QueryText` and `AISummary`** stay empty while "store questions" is off, which is the default.

## 6. Names the sample does not settle

The sample looks for these columns at run time under more than one name. The new product uses one name.

| List | Names tried by the sample | We use |
|---|---|---|
| `HD_AuditLog` | Any lookup with "ticket" in its name (wp:129210-129235) | `Ticket` |
| `HD_AuditLog` | KBArticleId, KBArticle, KBDraftId, KBId, HD_KBArticleId (wp:129456) | `KBArticleId` |
| `HD_SubCategories` | ParentCategory, KBCategory, Department, Category (wp:135671) | `ParentCategory` |
| `HD_Categories` | SubCategories, SubCategory (wp:136193) | `SubCategory` |

This matters only for a customer who wants to keep data from an existing installation: that migration must read the real column names first.

## 7. Sample data

`demo/data` holds fictional data for the local demo and for tests. It is never part of the SharePoint package. All names are invented and all addresses use example.com.

| File | Content |
|---|---|
| `site.json`, `users.json`, `groups.json` | One site, 22 people (one with no role, one in a group only through a nested Entra group) |
| `lists/<list>.json` | One file per list. People and lookups are stored by ID (`AssignedAgentId`), as SharePoint returns them |
| `ai/fixtures.json` | 54 requests and responses that follow the API contract: answers, "not found", every error code, prompt injection, no access |
| `ai/test-articles.json` | Two hostile articles for AI tests, kept out of the demo library |
| `ai/conversations.json` | Eight complete assistant sessions |
| `files/` | Ticket files and Word articles |

- **Clock.** The data is written for 23 December 2026, 14:30 UTC. `shift.mjs` moves it to today by whole weeks, so weekdays, holidays and due states stay right.
- **Change it** in `tools/*.mjs`, never in the JSON files. Then run `npm ci`, `npm run build`, `npm run validate` and `npm test` in `demo/data`.
- **Use it in the app** through `to-seed.ts`, which makes the seed of the in-memory data store.

| Not in the sample | Reason |
|---|---|
| Rows in `HD_AIConnection` | The demo starts without a connection; the AI area defines the content |
| More than 5,000 tickets | Paging needs its own generated data in the store tests |
| Daylight saving time | The sample site runs on UTC; the calendar tests in `app/src/rules` cover time zones |
| PDF and picture files | Only small text, CSV, log and Word files exist |

## 8. What is verified

- **Verified by reading:** the permission table, levels, list settings and standard values above agree with `permissions.ts`, `schema.ts` and `SharePointProvisioner.ts`.
- **Verified by running:** the validator finds no problem in the sample; all 18 tests pass (run again on 26 December 2026); many of them break the data on purpose to prove that the validator notices. Due dates, due states and agent rotation of all 66 tickets were compared once with the product's own rules in `app/src/rules`: no difference. The app's in-memory store loaded the data: a requester saw only own tickets and was refused internal notes and ticket links.
- The in-memory store of the app now holds older article versions and the readers of single articles; a test covers the staff-only article.
- **Not verified:** all of this against a real SharePoint site, a real installation of the sample, or a running AI backend. The AI samples are written by hand, not recorded.
