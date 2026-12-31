# Plan: first setup, knowledge sources, people, AI setup

> **Version 3.0.0 has no AI and no Azure part** (decision D42, 31 December 2026). Everything below about AI, Azure, the assistant and their lists describes versions up to 2.3.0. The rest still applies.

27 December 2026. **Approved by the sponsor on 27 December 2026** (structure; Azure portal in a new tab; admins change people). Building has not started yet. Screens: design canvas "Helpdesk setup and settings design". Draft of the API change: `drafts/knowledge-sources-contract.yaml`.

## 1. What changes

| # | Sponsor's request | Today | After |
|---|---|---|---|
| 1 | Beginner setup with lists and libraries | One long page | Five steps: overview, people, create, knowledge, assistant |
| 2 | Libraries of other sites as knowledge, from the settings | One library, fixed at the installation | Settings > Knowledge sources: up to 10 more libraries by address |
| 3 | Azure follows this list | Not possible | Added: loaded for the assistant. Removed: no longer used, text deleted from the index |
| 4 | People from the settings into the SharePoint groups | Adding only, under Setup and health | Settings > People and access: see, add and remove in the three groups |
| 5 | Pop-up for the first AI setup with the Bicep template | Six sections on a page | Pop-up with five steps |

## 2. Rules for knowledge sources

1. The list in the settings is the only list. While AI is connected, a change is first made in Azure and only then saved. If Azure cannot be reached, nothing is changed and the page says so.
2. Remove = the backend refuses the library from the next question on, and deletes its text from the index.
3. Every document is still opened with the rights of the person who asks. The list gives nobody more rights.
4. The app registration gets read access to each library on its own (`connect.ps1 -Part Library`). Until then the source shows "Needs approval": the helpdesk can search it, the assistant cannot use it.
5. The helpdesk searches all file types and opens them in SharePoint. The assistant reads Word (.docx) and HTML. PDF is a later step.
6. A changed document is not used until it has been loaded again: by "Load changes now", or once a day while a site owner has the helpdesk open. Reason: no background service with own rights to SharePoint.
7. Only site owners with the role Helpdesk.Admin can change the list while AI is connected. Before that, supervisors can.

## 3. Rules for people

Owners of the site change the groups; supervisors see them. The last supervisor cannot be removed. Agents are also added to the list of agents, and an agent with open tickets is named before removal. Every change goes to the audit log.

## 4. Building steps

| Step | Content | Checked by |
|---|---|---|
| 1 | Backend: list of libraries, number per library, deletion on removal, limits | Contract and leak tests: a removed source is never used again, also when its number is used again |
| 2 | `connect.ps1`: access per further library, and its removal | Simulated Microsoft Graph |
| 3 | App: check an address, search several libraries, settings page | Simulated SharePoint, two people with different rights |
| 4 | App: people and access | Simulated SharePoint |
| 5 | App: setup in five steps; AI pop-up with the choices for Azure | Browser tests, keyboard, 320 px |
| 6 | Bicep and portal form: take the choices from the install code | Bicep tests; the real form needs an Azure subscription |
| 7 | Demo, guides, package, full test run | All suites |

## 5. Not proven until the tenant test

Search across sites with real rights; read access per library (L4); choices carried by the install code in the real Azure form (L5).

## 6. Simple structure (sponsor's reviews, 27 December 2026)

The menu had 12 entries, one per function. Rules now: one entry per question that a person has; similar sections together; nothing twice; rare things in Settings; no technical words on everyday pages.

**Menu: Tickets, Knowledge, Reports, Settings.**

| Old section | Decision |
|---|---|
| Dashboard | Removed: it repeated the tickets. Its warnings are the buttons "Needs attention" in Tickets |
| Due dates | Removed as a page: button "Late" and column "Due" in Tickets |
| Button "Assistant" and search | One box: "Search or ask a question". Without AI it only searches |
| Knowledge base, Manage articles | One page, two tabs: Published, Not published yet |
| Analytics, Agent performance, Agent reports | One page: Reports |
| Settings (seven tabs), AI and Azure, Setup and health, Audit log | Five groups: People; Knowledge and assistant; Ticket rules; Look and messages; System |
| First setup | Three steps: People; Create; Knowledge and assistant |
| AI setup | Four steps: Options; Approval; Create in Azure; Test and start |
| Ticket page | One conversation with one answer box; details at the side; rare actions under "More" |

Who sees what: employees have no menu, only one question box and "My tickets". Agents see Tickets, Knowledge and Reports (their own figures). Supervisors also see Settings.

Words: requester = employee, category = topic, SLA = due, audit log = history of changes, health = check and repair. SharePoint list and group names do not change. Old addresses must lead to the new places. Functions that move keep their tests.

## 7. Roles and SharePoint groups (read from `app/src/provisioning/permissions.ts`)

| Role in the app | SharePoint group | How it is created | Right on the site |
|---|---|---|---|
| Admin | The Owners group of the site | Exists already | Full Control |
| Supervisor | HD-Supervisors | By setup | Read |
| Agent | HD-Agents | By setup | Read |
| Employee | HD-Requesters | By setup | Read |

Rights on the lists come from six permission levels that setup creates ("Helpdesk Requester", "Helpdesk Add Only", "Helpdesk Staff", "Helpdesk Log", "Helpdesk Knowledge Author", "Helpdesk Knowledge Approver"). The app reads the role from the rights, so members of an Entra group inside a SharePoint group count too.

An admin has every role, because Full Control includes all rights. Setup adds the person who runs it to HD-Supervisors. AI administration needs a second right in Microsoft Entra ID, the app role Helpdesk.Admin; Full Control alone is not enough to change Azure settings.

New on the page People: Admins are shown, but added in SharePoint only, because Full Control covers the whole site and not only the helpdesk.

## 8. Visual design (sponsor's reference, 27 December 2026)

Taken from the reference: thin-line panels, large figures with small bars, one filter strip, soft search field, person and role at the bottom of the menu. Not taken: its brand, its purple, its texts and its menu. Screens: `screens/`.

- White surface; panels with a 1 px line (#e4e6ea) and 10 px corners, no shadows except for pop-ups.
- One accent colour. In the app it comes from the theme of the SharePoint site (`--hd-accent`), so #2b59d9 in the screens is only an example.
- Red, amber and green only for a state, always with words.
- Text #16181d, secondary text #5b616e; figures 28 to 30 px, titles 16 to 17 px, text 14 to 15 px.
- Page title, search, messages and the one main button of the page are in the top bar.
- The strip with figures is also the filter: Tickets (Open, Late, Nobody yet, Waiting) and People (four roles).
- Reports is one panel page: tickets per day, open now, solved on time, rating, team, topics, assistant.

## 9. A view for each role (sponsor's request, 27 December 2026; replaces the single menu of section 6)

| Role | Sections and entries | Opens with |
|---|---|---|
| Employee | Help: Ask a question, My tickets, Articles | Ask a question |
| Agent | My work: My tickets, Nobody yet, My results. Knowledge: Articles | My tickets |
| Supervisor | My work: Today, To approve. Team: All tickets, Reports, Ticket rules. Knowledge: Articles | Today |
| Admin | Set up: Overview, People, AI assistant, Look and messages. System: Check and repair, History | Overview |

- The settings page is gone: supervisors have "Ticket rules", admins have the rest.
- Somebody with several roles changes the view with the button beside the name. Only own roles are offered. An admin has all.
- "Admin" becomes a view of its own. In SharePoint it is still a person with Full Control; no new group is needed.
- Look: tinted frame, white work area, one accent colour from the site theme, tinted tiles only for what needs attention. Colours in the screens are an example. Chart pair #00806a / #c2571a passes the colour-blindness check.
- Not drawn yet: My results, Ticket rules, Look and messages, Check and repair, History. They keep their present content in the new look.

## 10. The sponsor's UX and design rules (27 December 2026), compared with the app

The rules replace the colours and sizes of sections 8 and 9: primary #0F6CBD, canvas #F5F5F5, text #242424 and #616161, success #0E700E, warning #8A4B00, danger #B10E1C; titles 24, sections 18, text 14, captions 12; corners 4 (controls) and 8 (cards). In the app the primary colour still comes from the theme of the site. Words: assignee, priority, status, category, time left.

| Rule | App today | To do |
|---|---|---|
| Queue by time left | Newest first; only the overdue list starts with the due date | Change the default order; tickets without a date and paused tickets last |
| Table with 25 rows | 50 rows | Change to 25 |
| Short form for a new ticket | Also asks for priority and type | Derive both: priority from the category, type "Incident"; agents can correct them |
| Articles while the subject is typed | Only through the assistant | New, with the search of SharePoint |
| Requester, assignee, history beside the conversation | Panels and tabs | New layout |
| Reply and internal note, kept apart by permissions | Done (separate list) | Clearer look |
| Filters kept after a ticket | Done (in the address) | - |
| Pending stops the clock | Done | - |
| Reopening | 48 hours for employees | **Decision:** 5 days, as a setting |
| Targets per priority | One due date per priority: 1, 2, 3, 5 working days | **Decision:** first reply and resolution in hours; new settings and columns |
| Status "Reopened" | Goes back to New with a counter | Stays; the counter is shown |
| 5,000 items | Filter columns are indexed, queries are paged | - |
| Rights per ticket | "Own items only" of the list, no rights per item | - |
| Reminders in Power Automate | Run while somebody of the team has the app open | **Decision:** optional flow, because a marketplace package cannot contain one |
| Role "Manager" | Supervisor, group HD-Supervisors | Name stays unless the sponsor wants another |

## 11. Company design system (27 December 2026; replaces the look of sections 8 to 10)

Source: the sponsor's document "SharePoint app UI design system". Its tokens, sizes and component rules apply; the page patterns are adapted, not copied. Features and the four role views stay.

- Tokens: brand #323F7C, accent #F47C20 (never text or button), ink #1B2140, page #F5F6FA, line #E3E6EE, five status pairs. Font Segoe UI: 28, 20, 16, 14, 13, 12 px. Corners 4, 8, 12 px and round badges.
- Shell: side menu 248 px (72 collapsed), header 64 px, search up to 440 px, account at the right with "Change view".
- Patterns: overview (My tickets, Today, Admin), list (All tickets, Articles), library (My tickets of employees), reports, dialog with numbered steps (AI setup, first setup).
- Reports: the graphs are removed. Four figures and three small tables.
- Every list: loading, empty, error, ready. One main button per screen.
- Still open: the document fixes navy for every app, while the app today takes the colour of the SharePoint site. Proposal: navy as the default; "Look and messages" lets an admin choose the site colour. Dark theme: use the dark tokens of the document.
