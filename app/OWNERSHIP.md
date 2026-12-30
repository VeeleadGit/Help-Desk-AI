# Who owns what in this solution

Owner of this file: Technical lead (tl), who also owns the whole solution since the areas were joined on 26 December 2026. The table names who wrote each area and knows it best. During parallel work: edit only your own folders. Need a change elsewhere? Make the smallest additive change and tell the owner on chat.

## Folders

| Owner | Folders | What |
|---|---|---|
| **tl** | `src/domain` `src/data/contracts.ts` `src/data/memory` `src/services` `src/shell` `src/components` `src/webparts` `src/loc/{define,index,shared,shell}.ts` `src/features/knowledgeManagement` `src/features/notifications` `src/product.*` `config` `test` `src/testing` `scripts`, package and TypeScript settings | Shared types, interfaces, business functions, in-memory data, app frame, shared parts, knowledge management, notification centre |
| **spfx** | `src/rules` `src/data/sharepoint` `src/provisioning` `src/features/configuration` `src/features/setup` `src/libraries` | Pure rules, SharePoint stores, setup, configuration screens, first run, helper library |
| **jr** | `src/features/requester` `src/features/knowledgeReader` | Requester home, my tickets, new ticket, requester's ticket view; article list and reader for all roles |
| **fe1** | `src/features/ticketDetail` `src/features/agent` | Staff ticket detail; agent dashboard, queues (also "all tickets" for supervisors), agent reports |
| **fe2** | `src/features/supervisor` | Supervisor dashboard, agent performance, SLA breach, reports, analytics, audit log |
| **ai** | `src/ai` `src/features/assistant` `src/features/aiAdmin` | AI client, codes, session handling, assistant panel, Azure AI section |
| **int** | `../demo` | Demo host, sample data, localisation check |
| **doc** | `docs`, `README.md` | Guides |

Each area also owns its text file `src/loc/<area>.ts` and its tests next to the code.

## Layers

```text
features (screens)  ->  services (business functions)  ->  data stores  ->  SharePoint or memory
                              |                              ^
                              +-> rules (pure functions)     +-- data/contracts.ts: one interface per list
```

- Screens call `useServices()` only: never a store, SharePoint or `fetch`.
- `src/services` holds the business functions **once**. The product runs them on `data/sharepoint`, tests and demo on `data/memory`. The memory stores enforce "own items" and paging as SharePoint does.
- Stores only read and write. Rules, audit entries and notifications belong to services.
- Every failure is an `AppError` with a `code`; `rule` holds the reason given by `src/rules`.

## Add a screen

1. `src/features/<area>/MyScreen.tsx` with a **default export** and no properties.
2. Add it to `src/features/<area>/routes.ts` (`IRoute` in `src/shell/routing.ts`), with a chunk name: `load: () => import(/* webpackChunkName: 'hd-queue' */ './QueueScreen')`. The shell shows menu, title and access.
3. Address: `#/<role>/<path>`. `useRouter()` gives `params`, `location.query`, `navigate('/tickets/12')`. Links: `<RouteLink to="/tickets/12">`. Both stay in the active role unless you pass one.
4. Texts: `defineStrings('<area>', { ... })` in `src/loc/<area>.ts`. Read them while rendering.
5. Forms with unsaved input: `useUnsavedChanges(isDirty)`.

### Paths that other areas link to

| Path | Role | Owner | Menu order |
|---|---|---|---|
| `/home` | requester | jr | 10 |
| `/tickets` (list), `/tickets/new`, `/tickets/:id` | requester | jr | 20 |
| `/dashboard` | agent | fe1 | 10 |
| `/dashboard` | supervisor | fe2 | 10 |
| `/tickets` | agent, supervisor | fe1 | 20 |
| `/tickets/:id` | agent, supervisor | fe1 | - |
| `/tickets/new` | agent, supervisor (ticket for somebody else) | fe1 | - |
| `/knowledge`, `/knowledge/:id` | all | jr | 30 |
| `/knowledge-management`, `/knowledge-management/new`, `/knowledge-management/:id` | agent (own articles, proposals), supervisor | tl | 40 |
| `/reports` | agent | fe1 | 50 |
| `/performance`, `/due-dates`, `/analytics`, `/reports`, `/audit` | supervisor | fe2 | 55, 25, 50, 60, 70 |
| `/configuration` | supervisor | spfx | 90 |
| `/ai` | supervisor who is also site owner (`isVisible`) | ai | 95 |
| `/setup` | supervisor who is also site owner (`isVisible`) | spfx | 100 |
| `/notifications` | all | tl | - (opened by the bell) |
| `/licences` | all | tl | - (link in the footer) |

The menu has four groups: `nav.group` is `work`, `knowledge`, `reports` or `administration`. Design and behaviour of header, menu and full page: `../design/06-shell-design.md`.

The ticket list of staff reads its rows from the address: `/tickets?queue=...` with `queue` = `mine`, `others` (agent), `assigned`, `open`, `breached` (supervisor), `unassigned`, `resolved`, `linked`, `spam` (both), `waiting` (open tickets in Pending); optional `status`, `priority`, `category` (ID), `agent` (user ID, supervisor), `from`, `to` (`2026-12-01`), `q`, `sort`, `desc=1`. Unknown values are ignored.
The confirmation link of a ticket raised for somebody else is `#/requester/tickets/new?confirm=HD-12`: jr shows it and calls `confirmRaisedTicket`.
Ticket form values from the assistant or a confirmation link travel through `src/services/ticketDraft.ts`, never in the address.

### Connection points

All areas are written and connected. `createSharePointData` has never run against a real SharePoint site. The library for a separate chatbot is described in `src/libraries/helpdeskModule/README.md`.

The demo and tests start the app with `createMemoryData`, `MemoryProvisioner` and `createAppParts`; see `src/testing/harness.ts`.
Articles in the seed can have `versions` and `readableBy`.

## Shared parts (import from `src/components`)

`PrimaryButton`, `DefaultButton`, `IconButton` (never those of Fluent UI: ours keep the keyboard focus while they are switched off; lint checks it) · `Page` (title, commands, loading, empty and error state) · `AsyncView` · `useAsync` · `useAction` · `usePagedList` · `DataTable` · `FormField`, `TextInput`, `NumberInput`, `SelectInput`, `Switch`, `DateInput` · `PeoplePicker` · `FilePicker` · `RichTextEditor`, `RichText` (always sanitised) · `StatusBadge`, `PriorityBadge`, `SlaBadge`, `ArticleStatusBadge` · `Modal`, `ConfirmDialog`, `useConfirm` · `useMessages`, `InlineMessage`, `ErrorMessage` · `StatCard`, `CardGrid`, `BarList` · `ErrorBoundary` · `EmptyState` (`isScreen` when it is the whole page), `Loading` · `formatDate`, `formatDateTime`, `formatDuration`, `downloadText`

A `null` in a store field empties the column; `undefined` leaves it alone. Reasons of refused steps have texts in `rule_*` (`src/loc/shared.ts`).
Focus: a dialog opens at its first field, a dangerous question at "Cancel"; `{...FIRST_FOCUS}` marks another control. When the focused element disappears inside the app, `useFocusKeeper` moves on to the next one or to the heading. In a dialog or panel you do that yourself.
Widths: use `@container`, not `@media`. The web part can sit in a narrow column of a wide page.
Counts in texts: `plural(count, one, many)`.
Colours, spacing and sizes: CSS variables `--hd-*` from `src/components/theme.ts`. No fixed colours.

## Commands (run in this folder)

| Command | Use |
|---|---|
| `npx tsc --noEmit -p .` | Type check |
| `npx jest src/features/<area>` | Your tests |
| `npx eslint src/features/<area>` | Lint |
| `npm run build:isolated -- /some/folder` | Full production build and `.sppkg` in a temporary copy. Safe while others work |
| `npm run check-package` | Runs the finished package in Chromium on a simulated SharePoint |
| `npm run release` | Package, browser check, demo and hash in `../release` |
| `npm run notices` | Writes the licence texts of included libraries for the page "Third-party licenses". Needed after a change of packages; the release stops without it |
| `npm run release-check` | Refuses a package that still has placeholders |
| `npm run generate:api` | Types from the API contract (ai) |

`npm run build` cleans shared output folders: not while others work. Do not run `npm install`; ask tl for a package.

Several people on the same lists, for services: `createWorld()` from `src/testing/harness.ts`.
Click an entry of a list or people picker with `chooseOption(name)` from `src/testing/chooseOption.ts`: a direct click fails now and then, because Fluent UI accepts clicks a moment after it shows the list.
Test a screen with `renderScreen(<MyScreen />, { role: 'agent' })` from `src/testing/renderScreen.tsx`: real services on in-memory data.

## Knowledge management and notifications: how they work

| Topic | Behaviour |
|---|---|
| Addresses | `:id` is the article key (or the item ID). `?edit=1` opens the form. `/new?ticket=12` starts from a ticket. The list keeps `tab`, `q`, `category` and `age` in the address |
| Writing | Text in the app or a `.docx`; up to 5 attached `.doc`/`.docx` files of 10 MB. A file with the same name replaces the old one. Other file pickers keep both |
| Change of a colleague's article | Goes straight to review, in one version: SharePoint shows a draft only to its author and to supervisors |
| Personal data | E-mail addresses, phone numbers and the names on the source ticket are listed before publishing. The supervisor decides |
| Two people save the same article | The second save is refused with `conflict`; the typed text stays |
| Withdrawal that did not finish | `getOpenWork()` lists it in red with "Try again" for every supervisor. Attached files left behind are kept in the setting `index_cleanup.files` |
| File changed in Word or SharePoint after publishing | Marked "Newer draft from SharePoint"; "Make this change a draft" brings it back into the review |
| Removing an attached file | Supervisors only, and at once, also for readers of the published version |
| Pictures from other websites | Become links in every stored and shown text. Nothing is loaded by itself |
| Bell | Reads every 60 seconds while the tab is visible, 30 days back. The unread state is kept per person and per role |

Texts stored in lists (audit entries, sent notifications) stay in the language they were written in. Audit entries are always English: several people read, filter and export the same rows.

Different from the sample, on purpose:
- "Upload and publish" is two steps (save, then publish), so that the check for personal data is seen.
- The tab "Rejected" is part of "Drafts" and "My articles": returned articles carry a mark and the reason.
- File sizes are not shown in the version history.

Known limit, to be checked in a tenant (L4): an agent cannot see that a colleague's article already has a newer draft, so a second proposal can replace the first. The first one stays in the version history.

## Tickets: rules that cross areas

| Topic | Behaviour |
|---|---|
| Answer to a waiting ticket | The requester's browser sets In progress (New without an agent) and the clock runs on. If that write failed, a staff browser repeats it, and "Close selected" refuses |
| "Last change" | Every reply writes the ticket, also a requester's reply |
| Linked tickets | Status, solution and agent are copied only when `tickets.getTrust()` says that staff wrote them, or that the app did it for the requester. It reads version history |
| Work without a click | `notify(occurrence, true)`: shown in the app, never mailed, because a mail leaves from the mailbox of the person whose page is open |
| Messages in the bell | Name their writer. A message that the app never writes for a requester carries a warning |
| Pictures and links | Judged by the resolved address, never by its first characters (`sanitizeHtml.ts`) |

## Configuration and Setup: how they work

| Topic | Behaviour |
|---|---|
| Addresses | `/configuration?tab=` `categories`, `agents`, `assignment`, `time`, `notifications`, `merge`, `branding`. Sub-categories: `tab=categories&category=<ID>` |
| Two people save the same setting | `configuration.set(key, value, basedOn)` and the `save...` methods throw `conflict` when the stored value is no longer `basedOn`. The typed values stay on the screen. Pass `basedOn` in every form. SharePoint offers no lock across the read and the write, so two saves within the same second can still overwrite each other |
| Damaged setting | The standard value is in use and named; "Save" repairs it, also without a change |
| Removing an agent | Refused while a category names the person: somebody without a row counts as available |
| Standard messages | Source in `src/rules/notificationTexts.ts`, translation through `src/loc/standardMessages.ts` |
| First run | `SetupHost`, before roles exist. "Who may create tickets" has no answer in advance, because "everybody" lets the organisation read the site |
| Health | `/setup`: check, repair, facts, more people (`provisioner.addPeople`). A repair changes no members and adds no categories |

Different from the sample, on purpose:
- Categories, sub-categories, agents and mappings are saved one by one in a dialog. The sample collected all changes behind one button, so one wrong row could stop the rest.
- A mapping has no switch "active": remove the row, or set the agent to inactive.
- The icon of a category is stored but not offered, because no screen shows it.
- The Teams switch is gone: the sample had only the text, no function behind it.
- Another agent does not change the status of an escalated or waiting ticket. The sample set every ticket to Assigned.
- No e-mail (sponsor decision, 27 December 2026): `Mail.Send` would let every SPFx component of the tenant send as the current user. `src/permissions.test.ts` guards the list of permissions. People are told in the app.

Trust in rows that everybody may add (`HD_Notification`, `HD_AuditLog`): decisions count only rows of `getKnownStaff()`. `getOwner(ticket)` says whom a ticket really belongs to. Known limit: staff who are members only through an Entra group inside a SharePoint group are not known by name. Then each such colleague's browser can write the same due-date alert once more. Adding the person under "Agents", or directly to the group, prevents it.
