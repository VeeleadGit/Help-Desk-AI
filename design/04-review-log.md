# Design review log

> **Version 3.0.0 has no AI and no Azure part** (decision D42, 31 December 2026). Everything below about AI, Azure, the assistant and their lists describes versions up to 2.3.0. The rest still applies.

Owner: Solution architect (arch). Date: 25 December 2026. Part 1: all 59 issues of the first review. **Part 2: the second check by the security architect and the technical lead, and the approvals.** Where they differ, part 2 wins.

**A** = accepted. **C** = accepted in substance, solved differently. **D** = declined in part, reason given. "S6" = section 6 of `01-solution-architecture.md`; "API" = `02-api-contract.yaml`; "DM" = `05-data-model.md`. "Accepted" means designed, not tested.

## Part 1: first review

| Result | Count |
|---|---|
| Accepted | 49 |
| Changed | 10 |
| Declined completely | 0 |

Partly declined points are marked **(part declined)** in the reason.

## Product owner

| Issue | Result | Reason and change | Where |
|---|---|---|---|
| po-1 Little AI value on day one | A | "Publish selected"; knowledge check before Azure; file types stated in listing and wizard. PDF is the first knowledge addition for release 2 | S2, S6 step 4, S9 |
| po-2 Entra groups | A | Release 1, all three roles. Roles come from effective SharePoint permissions, so no directory permission is needed. The person running Setup joins the supervisors. "Everyone" is a choice | S6 step 3, S10, L6 |
| po-3 Hand-over between people | C | New order: Entra, Azure, link. One install code and one connection code; commands are filled in by the app; the script runs on any computer. The Azure administrator comes once. The Entra administrator comes twice, but was needed twice already for the API approval. Graph extension test added. The sponsor is told: two pastes, not automatic | S3, S5, S6, S7, L10 |
| po-4 Unknown cost, invisible usage | A | Dated estimate is a release gate owned by az; shown in the app and the Azure form. `GET /api/settings` returns used and allowed; `PUT` changes the limit up to a ceiling set by the person who pays | S11, S17, API settings |
| po-5 Upgrade both covered and excluded | A | FR-20 is now "not covered". Release 1 is a new product; existing sites are a sponsor question | S2 item 8, S3, S17 |
| po-6 Release 1 too large | C | Build order (a) and (b); feedback endpoint and pilot stage removed. **(part declined)** No feature cut: the sponsor has since asked for a full build with all sample features | S2, S12 |
| po-7 Script cannot be repeated | A | Recognises its own app by product tag, site ID and stored application ID; parts for move and remove. **Approved by the security architect under five conditions**, see part 2 | S6 |
| po-8 No list of sponsor decisions | A | Table with recommendation and effect. The chatbot library is **kept**, so FR-13 stays valid | S3, S12 |
| po-9 Supervisors cannot pause AI | A | Supervisors pause in the app; the backend switch needs `Helpdesk.Admin`. Reported answers notify supervisors | S11, S14, DM 4 |
| po-10 Limits not customer-facing | A | One list, eight points, for listing, setup and reviewers | S2 |

## Security architect

| Issue | Result | Reason and change | Where |
|---|---|---|---|
| sec-1 Address can be redirected (blocker) | A | API name contains the host and is built by the app; checks 1 to 3 at every load; unique host names; Disconnect first. Microsoft's page contradicts itself about this name format, so L2 decides; fallback is the tenant property | S7, S8, S16, API |
| sec-2 Pilot and pause only in the browser | C | The backend enforces off, administrators or everyone, and checks library access before any cost; 80% warning. **(part declined)** "Assignment required" is not the default: group assignment needs a paid licence and ignores nested groups. It is offered as an option | S8, S11, API |
| sec-3 Withdrawn articles, approval | C | Content approval on; only approved major versions indexed. Withdraw = mark, remove from index, move to a staff-only library (completed in part 2, sec-R3), instead of *unpublish*, whose effect on older versions I could not confirm. Release test ST-5 | S9, S10, L4 |
| sec-4 "Own items" conditions | A | Inheritance broken, inherited groups removed, no Edit level, custom levels, drift warning, backend grant protected. L6 covers all routes and blocks real data | S10, L6 |
| sec-5 Requesters can forge evidence | A | `PublicThread` is a one-way copy; staff see *Created By* and a "changed by requester" mark; audit list never called tamper-proof | S7, S10, DM 5 |
| sec-6 Untrusted text | A | One sanitiser everywhere; answers without links and images; source links restricted. Hostile set is a release gate | S9, S11, S13, API |
| sec-7 Data promise too broad | A | `store: false`; NFR-04 reworded; notice for owner and users; single-country processing not supported | S2 item 7, S4, S11, S17 |
| sec-8 Logs not anonymous | A | No user value in Application Insights, no salt; counters 40 days, logs 30 days; agents see only their own AI log rows. Question storage off by default, with a visible notice | S10, S11, S17 |
| sec-9 Release files and script | C | Immutable storage, two-person approval, signed script and signed release list. The app compares file hashes before it shows the link; the tool approval is for one person and removed. **(part declined)** The script no longer checks the *deployed* package: the Entra administrator has no Azure rights, and a third Azure step would return. The remaining gap is stated. **Agreed by the security architect**, see part 2 | S5, S6 |
| sec-10 `Mail.Send` | C | Kept as optional, because the sponsor asked for all sample features; disclosed. The sponsor decides; removal is one entry in the package file | S3, S12 |

## Technical lead

| Issue | Result | Reason and change | Where |
|---|---|---|---|
| tl-01 Assignment breaks (blocker) | C | Impact table of all requester-side functions. The ticket number chooses the agent. A shared "last agent" list would need write access for every requester, who could then steer tickets | S10, DM 6, L6 |
| tl-02 "Configuration Setting" (blocker) | A | Own rows: `sla_days`, `escalation`, `notification_rules`, with defaults and rights. Checking the other settings also showed that pinned tickets needed a new home | S11, DM 3, 4 |
| tl-03 Tickets for someone else | C | The ticket exists at once for staff. The person confirms through a link and gets an own linked ticket that receives all public replies. This replaces my first proposal in the call and avoids Manage Permissions for agents. **Only half designed; completed in part 2, tl-r2** | S10 |
| tl-04 Withdrawal undefined | A | Full table of article states with SharePoint action and index result; sync before moving or deleting | S9, API sync |
| tl-05 Changed articles, mixed index | A | Status returns versions, schema version, model and `reindex_required`; new index beside the old one | S9, API status |
| tl-06 Update disconnects AI | A | Same install code on every full deployment; separate code-only update; state in storage; subscription, group and region in the connection code. L9 is a release gate | S7, S15, L9 |
| tl-07 No tests or module structure | A | Folder structure, import rules, generated types, fake backend, test levels. Folders and import rules corrected in part 2, tl-r6. Behaviour recordings from the sample are replaced by the rules in DM 6, because the sample cannot be run here | S13, DM 6 |
| tl-08 Too large; source unknown | C | Rebuild from the sample is decided. Build order as proposed; migration removed. Rights stay open | S1, S2, S3 |
| tl-09 Size limits, strict schemas | A | 128 KB body, lower field limits, trimming rule, unknown fields ignored | API |
| tl-10 Different save rules | A | One rule per part, in the contract only | S7, API connection-test |

## SPFx expert

| Issue | Result | Reason and change | Where |
|---|---|---|---|
| spfx-1 403 sent twice | A | `AadTokenProvider` plus `HttpClient`; contract test "one 403, one request" | S8, S13, API |
| spfx-2 Full-page sign-in redirect | A | Work saved first; token only after a user action; no internal option | S8, L8 |
| spfx-3 Conditional Access | A | `claims` in the problem body with status 401 | S8, S14, API |
| spfx-4 Requester level | A | Custom levels without delete rights; staff do not read `PublicThread` | S10 |
| spfx-5 Consent for the library step | A | Approval for one named person, then removed | S6 step 5b, L4 |
| spfx-6 Withdraw | C | "Withdrawn" is used, but as the first of three actions, because the text would stay readable in SharePoint | S9 |
| spfx-7 Data site, Teams personal app | A | Checks use the resolved data site; personal app deferred | S7, S12 |
| spfx-8 Early or rejected approval | A | "Leave pending" at step 1; separate messages; recovery to be proven | S6, S7, L2 |
| spfx-9 `Retry-After` not readable | A | `retry_after_seconds` in the body; L3 checks CORS on 401 and 403 | S14, API |
| spfx-10 Search fallback | A | Library path, check in the library, site columns, direct filter before the first crawl | S14, DM 1 |

## Azure expert

| Issue | Result | Reason and change | Where |
|---|---|---|---|
| az-1 Consent for the library step (blocker) | A | As spfx-5; the smaller permission is tested first | S6 step 5b, L4 |
| az-2 Model regions | A | Separate model and search regions, tested table, no `gpt-5.4-mini` with Data Zone | S4, L5 |
| az-3 Rights on the subscription | A | Two cases, with a preparation command | S6 |
| az-4 Values between script parts | A | "You need / you hand over" table; PowerShell on any computer | S6 |
| az-5 Same tenant | A | Stated in the notice; the template refuses another tenant | S6 |
| az-6 Update undoes settings | A | Code-only update; model details read from the service | S15 |
| az-7 Calls for the draft rule | A | Calls written down: at most 16 per question, within the batch limit; fallback for editors | S9, L4, L7 |
| az-8 Library grant and repair | A | Permissions first, then grant; repair only adds | S10, L4 |
| az-9 Template details | A | Both search roles, health exception, SharePoint origin in the install code, name suffix | S4, S7, S8, S16 |
| az-10 Evidence overstated | A | Sample cited; L1 starts from it | S8, L1 |

## Marketplace readiness lead

| Issue | Result | Reason and change | Where |
|---|---|---|---|
| rdy-1 Teams personal app | A | Deferred | S12 |
| rdy-2 No route for urgent updates | A | Signed release list, read on a click; minimum app version rule | S5, S15 |
| rdy-3 Reviewer's path | A | Setup gives a role; permanent review environment with owner; path without Azure | S6 step 3, S17 |
| rdy-4 API request before the API exists | A | Explained in listing, screen and notes; recovery; question to partner support | S6, S17, L2 |
| rdy-5 Notice for users | A | Shown before the first question; "Report this answer" reaches supervisors | S11 |
| rdy-6 Policy 1100.8 | A | Sponsor decision; recommendation: everything in release 1 stays free | S3 |
| rdy-7 Azure offer "can follow" | A | Reworded; artifact parameters from the start | S1 A11, S17 |
| rdy-8 Supported languages | A | `en-US` declared; package field to be confirmed by spfx | S17 |
| rdy-9 API name tied to the title | A | Independent, fixed before submission | S8, S13 |

## Changes nobody asked for

| Change | Reason |
|---|---|
| Correction of my statement in the call about the order of the Entra step | The managed identity's ID exists only after the Azure step |
| The code ending is a length, not a SHA-256 value | A template cannot calculate SHA-256 |
| Time in Pending moves the due date | In the sample a ticket can be breached the moment it resumes |
| `LastIndexedDate` is not written | It would create a new draft version of every indexed article |
| Pinned tickets move to `HD_UserState` | They were stored in a list that ordinary users may no longer edit |
| One invalid line in the API file corrected (unquoted question mark) | A strict YAML reader refused the file |

## Part 2: second check (after 11:36 on 25 December 2026)

Both reviewers approved with changes. All 11 blocking and major points are accepted and written into the design. **Nothing was run in a tenant; "solved" means solved in the text.**

| Issue | Severity | Result | What changed | Where |
|---|---|---|---|---|
| sec-R1, tl-r1 Reply copies follow a field that requesters can edit | Blocker | A | My mistake in tl-03 and tl-01. Links live in the staff-only list `HD_TicketLinks`; nothing else is used for copying. People are matched by *Created By*, not by address. Also closed: a staff browser copies only its own user's comments, because a requester can add a comment row to a stranger's ticket. Release test added | S10, S13, S18 L6, DM 1, 2, 5, 5.1 |
| tl-r2 Ticket for someone else half designed | Major | A | Linked ticket = mirror: no due date, assignment, queue or report. Return path for reply, file, close, reopen, escalate and score. The same rules apply to merged tickets | S10, DM 5.1 |
| sec-R2, tl-r3 AI state blocks setup and withdrawal | Major | A | Table per operation. State and question limits apply to `/api/ask` only. No type or code changed; 429 is now also listed for `/api/settings` | API, S6 step 9, S8 |
| sec-R3 Withdrawal stops when the index fails | Major | A | The file always moves; "index clean-up pending"; table of failures. Restore creates a new draft file, so that no old approved version returns | S9, S18 L4, DM 4 |
| tl-r5 Attached Word files stay behind | Major | A | Article and attached files are one unit; folder named by `ArticleKey`; attached files are never indexed | S9, DM 3, API sync |
| sec-R4 Script trusts values from a site owner | Major | A | The five conditions are design rules. The Azure administrator sends host, subscription and resource group directly to the Entra administrator, not through the app | S6 |
| tl-r4 Security document differs from the design | Major | A | **Closed by the security architect** in the version of 11:39: ST-3, ST-5, ST-6, ST-9 and smaller rule 1 are rewritten; section 0 overrides older text. I compared them with the design: no contradiction left in the release tests | `03-security-review.md` 0, 5, 7 |
| tl-r6 Module structure | Major | A | `rules`, `services`, `data` and import table as proposed; AI lists move to `data`; `provisioning` is the named exception. `OWNERSHIP.md` was saved by tl at 11:43; section 13 follows it, and it wins if they differ | S13 |
| tl-r7 Status table breaks kept features | Major | A | Unassign to New; on reopening the due date moves by the working time in Resolved; Merged only for linked tickets; events UnAssigned and Draft Created | DM 6 |

**Approvals by the security architect** (`03-security-review.md`, section 0, and the review call)

| Question | Answer |
|---|---|
| The script no longer checks the deployed code package (sec-9) | **Agreed**, if the Azure administrator gets an optional, read-only check (R7). Added in S5 |
| Rule by which the script recognises its own app (po-7) | **Agreed under five conditions** (R4). All five are in S6 |

**Smaller points taken over at the same time**

| Point | Change | Where |
|---|---|---|
| R5 Own API for a foreign address | Sentence corrected, remaining risk named, added to L2 | S8, L2 |
| R6 Who deletes expired data | Daily timer for counters; a supervisor's browser for question text | S17 |
| R7 Old signed release list | Issue date and increasing number | S5 |
| R8 Smaller security rules; cost of the connection test | Rules named as binding; model parts only for `Helpdesk.Admin` while AI is off | S8, API |
| Own finding: files of a merged ticket were to be copied onto the main ticket, where its requester could open them | Copies go to internal notes only | DM 5.1 |
| rdy: "Nothing is sent to the publisher" is not exact | Sentence names what is not sent, and the web request on install and update check | S2, S17 |
| qa1 Q1 Sample has a status table | Corrected; I had written that it has none | DM 6 |
| qa1 Q2 Closing pending tickets | Pending → Resolved → Closed in one action | DM 6 |
| qa1 Q3 Reopen | Always New; the agent stays; due date as in tl-r7, not a completely new one, so that a late ticket stays late | DM 6 |
| qa1 Q4 Rotation details | Sub-category rule, empty availability, order by row ID | DM 6 |
| qa1 Q5 Day of the limits | Calendar day and month in UTC | API |

**Still needs a tenant:** L2 (API name), L4 (move, versions, restored article), L6 ("own items", link attack, person field). L6 still blocks any real customer data.
