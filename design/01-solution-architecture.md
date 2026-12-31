# Solution architecture: SharePoint helpdesk with AI in the customer's own Azure

> **Version 3.0.0 has no AI and no Azure part** (decision D42, 31 December 2026). Everything below about AI, Azure, the assistant and their lists describes versions up to 2.3.0. The rest still applies.

Owner: Solution architect (arch). Date: 25 December 2026. Status: **for build; revised after the second check by security and technical lead** (`04-review-log.md`, part 2). Companions: `02-api-contract.yaml` (backend API), `05-data-model.md` (lists, columns, rules), `03-security-review.md`, `04-review-log.md` (what changed and why).

**Labels.** **Confirmed** = I or a named colleague read the source. **Inferred** = reasoning from a source. **Unverified** = needs a lab test (section 18). No tenant or Azure subscription was available, so nothing here has been run. "D1" to "D6" are the discovery documents; `wp:NNN` is a line in the compiled sample. `{Product}` stands for the neutral product name, set in one file (section 13).

## 1. Decisions in one page

| # | Decision | Main reason |
|---|---|---|
| A1 | **Rebuild the sample as new, readable source with all its features**, except those named in section 12 | Sponsor direction; no source code will come |
| A2 | The helpdesk is complete without Azure. AI is an optional addition in the same package | Certification, FR-03 |
| A3 | Install by a portal link (Bicep compiled to JSON), a short identity script, and two pasted, **non-secret** codes: one into the Azure form, one back into the app | SharePoint never receives rights over Azure |
| A4 | One single-tenant app registration **in each customer's tenant** | Lets the backend check each article as the signed-in user |
| A5 | **The backend has no standing access to SharePoint.** It reads as the signed-in user, limited to one library | A misused backend can never reach tickets |
| A6 | Articles are indexed on publish and by "Load knowledge". No timer | Follows from A5 |
| A7 | Answers come from a small index of approved articles, then a live permission check, then one model call | Correct permissions |
| A8 | Entra refuses a token for a wrong backend address, because the address is part of the API's name | A site owner is not a trusted role (SEC-1) |
| A9 | SharePoint permissions, not screens, protect tickets and notes; roles follow from effective permissions. **Nothing is sent or copied because of a value that a requester can write** | Works with Entra groups, no directory permission |
| A10 | Backend: Azure Functions (Flex Consumption), TypeScript, Node.js 24 | Same language and generated types as the app |
| A11 | One marketplace offer (free SPFx). An Azure offer *may* follow, subject to Microsoft's confirmation | Policy 300.1 describes that type around VMs and infrastructure |

## 2. Scope of release 1

**In:** every sample feature marked Kept, Improved or Changed in section 12; setup wizard; Entra groups; AI answers with sources, ticket prefill, fallback, quality log and administrator control; the AI and Azure section; HTML and Word (.docx) articles, including "Publish selected" for files uploaded with SharePoint; satisfaction score; neutral branding.

**Build order.** (a) helpdesk without Azure: setup, permissions, tickets, knowledge, reports; (b) Azure section and AI, built at the same time against a fake backend. This is a build order, not two launches (section 3).

**What release 1 does not do.** To be used word for word in the listing, the setup screen and the reviewer notes:
1. Alerts about due dates are sent only while an agent or supervisor has the app open.
2. New replies appear within 60 seconds, not instantly.
3. The AI uses HTML and Word (.docx) articles from the helpdesk's own library. It does not read PDF files, attachments, tickets or other sites.
4. One helpdesk site per organisation can be connected to AI.
5. The interface and the AI instructions are in English. Only the public Azure cloud is supported.
6. Guests can use the helpdesk if invited, but not the AI.
7. The model may process text outside the chosen Azure region, within the selected zone, or anywhere if "Global" is selected. Processing in one single country is not supported.
8. Installations of earlier versions are not converted automatically.

**Principles.** A person is always one step away. The backend trusts the token, never the request, for identity. No secrets. Never invent an answer. Every failure names the fix and who can do it. The app does not send tickets, articles, questions or answers to the publisher (exact text: section 17).

## 3. Decisions the sponsor must make

| Question | Recommendation | Effect; what waits |
|---|---|---|
| **Rights.** Can you confirm in writing that we may sell a product rebuilt from this sample? | Obtain written confirmation from the owner of the sample | New code reduces, but does not remove, the risk: screens, behaviour and names come from the sample. **No submission without it.** The build continues |
| **Publisher.** Which company publishes? | Your own company | Offers cannot be moved later. Waits: offer, package metadata, final name |
| **E-mail permission** | **Decided on 27 December 2026: removed from release 1** (SEC-10) | Approval would let every SharePoint add-on in the tenant send mail as the current user. People are told in the app only. A later release can add it |
| **Free and paid** | Everything in release 1 stays free; later additions, such as AI for agents, may be paid | Policy 1100.8: existing users keep what they had. Decide before submission |
| **Test environment** | Two test tenants and an Azure subscription with a spending limit | Waits: tests L1 to L9, cost estimate, submission |
| **Launch with or without AI** | Launch together, as the sponsor asked for both in parallel | If the AI tests fail, (a) can launch alone, and the listing must not mention AI |

**The sponsor should know:** the connection is **two pastes, not automatic**. An automatic hand-back would need rights over Azure for every SharePoint add-on. Existing installations are not upgraded in release 1 (FR-20 is *not covered*); if a customer needs it, it is a separate migration project.

## 4. Components

```mermaid
flowchart LR
  MP["Microsoft Marketplace<br/>free SPFx offer"]
  REL["Publisher's release files<br/>signed list, template, form, script, code"]
  subgraph CT["Customer Microsoft 365 tenant"]
    APP["Helpdesk web part<br/>and helper library"]
    SP[("Helpdesk site<br/>tickets, notes, knowledge")]
    ENT["Entra ID<br/>customer's app registration"]
  end
  subgraph AZ["One resource group in the customer's subscription"]
    FN["Function app<br/>platform sign-in, CORS"]
    ID["Managed identity"]
    MODEL["Microsoft Foundry<br/>chat and embedding"]
    IDX[("Search index<br/>approved articles")]
    ST[("Storage<br/>code, state, counters")]
    LOG["Application Insights<br/>no text, no person"]
  end
  MP --> APP
  REL -->|"on an administrator's click"| APP
  REL -->|"during install"| FN
  APP -->|"as the user"| SP
  APP -->|"token for this address"| ENT
  APP -->|"token"| FN
  FN -->|"as the user, one library"| SP
  FN --- ID
  ID --> MODEL & IDX & ST
  FN --> LOG
```

- **Hosting:** Flex Consumption, 2,048 MB, scales to zero. The host name uses `autoGeneratedDomainNameLabelScope`, so nobody outside the tenant can register it later (Confirmed for Function Apps [M13]; on Flex Consumption Unverified).
- **Models:** chat `gpt-6-luna`, embedding `text-embedding-3-small`, called with `store: false`. **Model region and search region are separate parameters**, because the model is missing in several regions, such as North Europe (az-2). The form offers only combinations from a tested table; low quota: `gpt-5-mini` or Global.
- **Search:** Serverless where offered, otherwise Basic, behind one interface. **Secrets:** none; key access is disabled. The identity has *Search Index Data Contributor* and *Search Service Contributor*, because the first cannot create the index (Confirmed, az-9).
- **Budget** with e-mail alert. It does not stop spending; the question limit does. **The managed identity must be used by this function app only.**

## 5. Install mechanism

**Chosen.** `https://portal.azure.com/#create/Microsoft.Template/uri/<template>/createUIDefinitionUri/<form>`, opened in a new tab. The link accepts JSON, not Bicep (Confirmed, D3). Bicep is the only source; the build produces `azuredeploy.json`, `createUiDefinition.json`, `azuredeploy.update.json`, `connect.ps1` and `released-package.zip`.

**Rejected for release 1:** calling Azure management from the web part (tenant-wide approval, so any add-on could manage Azure); solution template or managed application offer; template spec. **Kept as an option:** `connect.ps1 -Full` for command-line teams. **Worth one test (L10):** the Microsoft Graph extension for Bicep, which might replace the script.

**Release files (rdy-2, SEC-9).** One immutable folder per version, plus one small `release.json`: current version, addresses, SHA-256 hashes, security notices. It is **signed** and carries an issue date and an increasing number; the app verifies the signature with a public key inside the certified package, refuses a lower number than it has already seen, shows the date, and treats the content as data (R7). It is read only when an administrator clicks "Install" or "Check for updates". Before it shows the install link, the app downloads the files and compares their hashes. *Limit:* Azure loads the files itself a moment later, so storage that cannot be overwritten remains essential. The Azure administrator gets an optional, read-only command that compares the deployed package with the published hash. Publishing rights and signing rules: `03-security-review.md`, section 6.

## 6. Administrator journey

| # | Step | Who | You need | You hand over |
|---|---|---|---|---|
| 1 | Add the free app for all sites. **Leave the API request pending** | App catalog administrator | - | - |
| 2 | (Left out: no e-mail in release 1) | - | - | - |
| 3 | **Setup** on a site: lists, groups, permissions, defaults. The person running it joins HD-Supervisors. Requesters: everyone in the organisation, or named groups | Site owner | Full Control | **Helpdesk is usable** |
| 4 | **AI and Azure:** knowledge check (warning below 10 published articles, a proposed number), cost, data and tenant notice; accept | Site owner | Published articles | Command for step 5, filled in |
| 5a | `connect.ps1 -Part App`: app registration, scope, role, consent to one delegated permission | Application Administrator | Command from 4 | **Install code** |
| 5b | `connect.ps1 -Part Library`: read access on the knowledge library only | A person with Full Control on the site | Temporary approval of the admin tool **for this one person**, given and later removed by the Application Administrator | - |
| 6 | **Install in Azure:** paste the install code, choose regions and limits | Azure Owner (cases below) | Install code, SharePoint address | **Connection code** (deployment output) |
| 7 | Paste the connection code into the app | Site owner | Connection code | Command for step 8, filled in |
| 8 | `connect.ps1 -Part Link`: trust the managed identity, add the address to the API name. Then **approve the API request** in SharePoint admin center | Application Administrator | Command from 7; host, subscription and resource group **directly from the Azure administrator** | - |
| 9 | **Test connection**, Save, **Load knowledge** (works while AI is still off) | Site owner with `Helpdesk.Admin` | - | Counts of indexed, skipped and failed articles |
| 10 | Try it, then switch on: off, administrators, everyone | Same | - | AI visible |

- **Default route:** one person with all roles runs `-Part App,Library`, then `-Part Link`. Otherwise every step has "Copy instructions for a colleague", and the wizard stores progress, person and time.
- **Correction to the review call.** I said that the Entra administrator is needed once, before Azure. That is wrong: the trust needs the managed identity's ID, which exists only after step 6. The same person has to return for the API approval anyway, so step 8 adds no person. The Azure administrator comes once.
- **Where the script runs:** PowerShell 7 on any computer, one Microsoft Graph module; no Azure subscription needed. Azure Cloud Shell also works for people who have one.
- **Step 6, two cases (az-3).** Owner of the subscription: does everything. Owner of a resource group only: a subscription administrator first runs a short, copyable command that creates the group and registers the resource providers.
- **Same tenant (az-5).** The template compares the tenant in the install code with its own and stops before it creates anything.
- **Running again (po-7).** The script marks its app with a product tag and the site ID, and the app stores the application ID. Match on both: continue or repair, under the conditions below. No match: stop and explain. `-Part Move` changes the library after a test site; `-Part Remove` cleans up.

**The script trusts nothing that comes from the site (sec-R4).** The commands are filled in from data that a site owner can edit, and a site owner is not a trusted role. By default, every member may register apps (Confirmed [M16]), so a prepared app with the right tag and IDs is possible. Rules for app and script; every "no" stops before any change:

| # | Rule |
|---|---|
| 1 | App and script each check every value by strict format (GUID, host name ending in `.azurewebsites.net`). No other value from a list enters a command |
| 2 | The script shows site address, library name, backend host and application name, read by itself from Microsoft 365, and asks for confirmation |
| 3 | An existing app is reused only if it has no secret or certificate, no unknown trust, no unknown redirect address, no unknown pre-authorised client, and only owners whom the administrator confirms |
| 4 | `-Part Link` reads the managed identity from Entra, checks that its type is *ManagedIdentity*, and shows the subscription and resource group recorded in `alternativeNames` (Confirmed [M17]). The administrator compares them with the message from the Azure administrator, not with the app |
| 5 | If another app has the same display name, the script stops, because the package names the API by display name (Confirmed [M18]) |

`-WhatIf` shows all planned changes. An unattended run is not offered, because rules 2 to 4 need a person. Tests: ST-9, TPL-6.

**Rejected or early approval (spfx-8).** Recovery: remove and add the package again in the app catalog, or grant by command line. Test L2 must prove one route before the guide names it.

## 7. The two codes

Both are `<prefix>.<base64 of JSON>.<number of characters in the middle part>`. The number catches an incomplete copy; it is not a security control. (The earlier SHA-256 ending is dropped: a template can produce this code, but not a hash.)

```json
HDIN1: { "v":1, "tenantId":"", "appId":"", "siteId":"", "libraryId":"", "origin":"https://<tenant>.sharepoint.com" }
HDAI1: { "v":1, "endpoint":"https://<host>", "tenantId":"", "appId":"", "siteId":"", "libraryId":"",
         "identityId":"<object ID of the managed identity>", "subscriptionId":"", "resourceGroup":"", "region":"", "backend":"1.0.0", "contract":"1.0" }
```

| # | Check in the app; the first failure stops | Who fixes |
|---|---|---|
| 1 | Prefix, length, JSON, fields, ID formats | Site owner |
| 2 | Tenant equals this tenant; site and library equal the **resolved data site**, not the page's site | Site owner |
| 3 | `https`, no path, port or user name; host ends in `.azurewebsites.net` | Azure admin |
| 4 | `GET /api/health` answers without redirect; versions fit | Azure admin |
| 5 | Token for `api://<host>/<appId>`. Four separate messages: API not found, request not approved, user not allowed, sign-in needed | Entra admin |
| 6 | `GET /api/connection-test`: Save is allowed when `overall` is `ok` or `warning`. The rule per part is in the contract only | Named in the result |

Step 7 of the journey runs checks 1 to 4 and stores the code as "waiting"; users are not affected. Checks 1 to 3 run at **every** page load. After a change of address, SharePoint's version history on `HD_AIConnection` is the record.

## 8. Identity and tokens

| Item | Value |
|---|---|
| App registration | Single tenant, name `{Product} AI API`, access tokens version 2, no secret. The name is independent of the marketing title and can never change after submission |
| API name (identifier URI) | `api://<host>/<appId>`. The app **builds** it from the address it is about to call. For a foreign address, Entra has no such name on *our* app, so no token for the real backend leaves the browser. *Remaining risk (R5):* an employee who may register apps could create an own API for an own address and collect questions typed there, but no token for the real backend. Customers can restrict app registration, or use the tenant property below |
| Scope and role | Delegated `Helpdesk.Use`; app role `Helpdesk.Admin` for named administrators |
| Trust | Federated credential for the user-assigned managed identity, same tenant (Confirmed [M7]) |
| Graph permission | Delegated `Lists.SelectedOperations.Selected`, role `read` on one library (Confirmed [M2]) |
| In the package | `{ "resource": "{Product} AI API", "scope": "Helpdesk.Use" }` only |

**Name format.** Microsoft lists `api://<string>/<appId>` as a supported pattern, but also says that a string needs a verified domain; its error text accepts a name that contains the app ID (Confirmed, contradictory [M14]). **Test L2 decides.** Fallback: `api://<tenantId>/<appId>`, with host and app ID in a tenant property that only app catalog owners can write. One function, `buildApiResource`, holds this choice.

**Token rules in the app.** `AadTokenProvider.getToken`, then `HttpClient` with `redirect: 'error'`. `AadHttpClient` is not used, because it sends every call that returns 403 twice (Confirmed, spfx-1). A token is requested only after a user action. Ticket draft, conversation and setup state are saved in session storage first and restored after a sign-in redirect. A `claims` value from the backend is passed to `getToken` after the user clicks "Sign in to use the assistant".

**Checks in the backend.** Our code must be sufficient without the platform: signature (RS256), lifetime, issuer and `tid`, `aud`, `scp`, `azp` in the allowed list, `oid`. `/api/health` is the only path excluded from platform sign-in. Then, **for a question only**, AI state and question limits; then "can this user open the library?"; all before anything costs money. Loading and withdrawing knowledge, status, settings and the connection test work in every AI state. The table per operation is at the top of the contract. The "smaller rules" in section 5 of the security review are binding for backend and template.

**What remains exposed.** The approval is tenant-wide: any SPFx script can ask questions as the person viewing the page, within that person's rights and limits. It cannot reach tickets. "Assignment required" in Entra is offered as extra protection, not as the default: group assignment needs a paid Entra licence and ignores nested groups (Confirmed [M15]).

**Evidence.** A public Microsoft sample uses the same key-free exchange on the same hosting plan (`Azure-Samples/mcp-sdk-functions-hosting-node`, read by az, not run). Our full chain, with an SPFx token and one library, is Unverified (L1, L4).

## 9. AI request flow and knowledge

**Question.** (1) Browser sends the question, up to five turns and the category names; it stops at 30 seconds. (2) Backend checks token, AI state, question limits, library access. (3) Embedding, then keyword plus meaning search: at most 20 passages from 8 articles. (4) Live check as the user. (5) Nothing left: `not_found`, no model call. (6) One model call with fixed JSON output; article and user text is marked as data; no tools. (7) Unknown citations are removed; no valid citation means `not_found`. Links, images and HTML are removed. (8) Sources are built from the Graph result. A denied article is never mentioned.

**Live check (az-7).** One batch reads each candidate item with its fields as the user. *Requester:* sees the last approved major version; its number must equal the indexed one and the status must be `Published`. *Editor:* may see a newer draft; the backend then lists the versions and takes the highest number ending in `.0`. That is at most 16 calls for 8 articles, within the batch limit of 20 (Confirmed [M10]). Whether the list-level permission covers versions is Unverified (L4); if not, articles with a draft are dropped for editors only. An empty status counts as not published; in the sample it counts as published (wp:128689).

**Article states**

| Action | Who | SharePoint | AI index |
|---|---|---|---|
| Save draft, submit | Agent (own drafts), supervisor | Minor version; `Draft`, `In Review` | - |
| Reject | Supervisor | `Draft` plus reason | - |
| **Approve and publish** | Supervisor | `Published`, publish major version, approve | Sync: `indexed` |
| Publish selected (files uploaded in SharePoint) | Supervisor | As above, several files | Sync in groups of five |
| Edit a published article | Agent, supervisor | New draft; published version stays | Unchanged |
| **Withdraw** | Supervisor | Status `Withdrawn`; then **always** move article and attached files to `HD_KnowledgeArchive` (staff only) | Sync **before** the move: `removed`. If it fails, the move still happens |
| Delete | Supervisor | As withdraw, then recycle article and attached files | `removed` |
| Restore | Supervisor | **New** file in the library as `Draft` 0.1 with the last text, and new copies of the attached files; the archived item is recycled. Must be approved again | On publish |
| Restore an older version | Supervisor | Draft from the old version, then approve | On publish |

**When a step fails (sec-R3).** The steps run in the order status, index, article, attached files, and each can be repeated.

| What failed | State | Screen |
|---|---|---|
| Index removal (or the backend cannot be reached) | File is in the archive, so the live check drops it from every answer | "Withdrawn. Index clean-up pending". The item ID is kept in `index_cleanup`; the next administrator refresh removes the entry |
| Move of the article | **Requesters can still read it** | Red: "Still visible to requesters", with Retry. It stays at the top of the knowledge list for every supervisor |
| Move of attached files | Article is gone; these files are still readable | The same, naming the files |

Without AI, the index step is left out. This settles SEC-3 against spfx-6: a "Withdrawn" version alone stays readable in SharePoint, and *unpublish* may bring back an older version (Unverified). Content approval is on, so an agent cannot publish alone.

**Attached Word files (tl-r5)** belong to the article: one folder `_files/<ArticleKey>`, same action, same moment. They are not articles: never in the index, lists or search results. The folder uses a stable key, because the item ID may change when a file moves to another library (Inferred, L4).

**Why restore creates a new file.** Microsoft's guidance says that a move takes the version history along (read in a search result only), so an old approved version could become visible before the new approval. A new file has no approved version. The history of the withdrawn file goes to the recycle bin with it; the audit log keeps the events.

**Loading.** The app compares item versions with `/api/knowledge/status` and sends only differences. A new embedding model or index schema sets `reindex_required`; the new index is filled beside the old one. *Accepted limit:* edits made directly in SharePoint enter the index at the next refresh, but old text is never used, because of the live check.

## 10. Permissions

> Changed in version 1.4.0: agents and supervisors can only read both knowledge libraries, and the level *Helpdesk Staff* has no right to delete. Supervisors have the new level *Helpdesk Settings* on the settings lists. `app/docs/SCHEMA.md` is up to date.

**Levels created by Setup.** *Helpdesk Requester:* view, add, edit; **no** delete, **no** delete versions. *Helpdesk Add Only:* view, add. *Helpdesk Staff:* requester rights plus delete items and Override List Behaviors. *Helpdesk Log:* view, add, Override List Behaviors, but no edit. *Helpdesk Knowledge Author:* view, add, edit, without approval. *Helpdesk Knowledge Approver:* author plus delete and approve. No role receives SharePoint's Edit level, which includes Manage Lists (Confirmed [M11]). Setup breaks inheritance on every list, removes all other groups, never removes the backend's grant, and shows a warning if somebody changes this.

| List | HD-Requesters | HD-Agents | HD-Supervisors | Owner |
|---|---|---|---|---|
| `HD_Tickets` | Requester, **own items** | Staff | Staff | Full |
| `HD_TicketComments` | Add Only, **own items** | Staff | Staff | Full |
| `HD_TicketNotes`, `HD_TicketLinks` | **none** | Staff | Staff | Full |
| `HD_Notification` | Add Only, own items | Staff | Staff | Full |
| `HD_AuditLog` | Add Only, own items | Log | Log | Full |
| `HD_AIResolutionLog` | Requester, own items | Requester, **own items** | Staff | Full |
| `HD_UserState` | Requester, own items | Same | Same | Full |
| `HD_KnowledgeDocuments` | Read (approved versions) | Knowledge Author | Knowledge Approver | Full |
| `HD_KnowledgeArchive` | none | Read | Knowledge Approver | Full |
| `HD_Categories`, `HD_SubCategories`, `HD_Agents`, `HD_SystemConfig` | Read | Read | Staff | Full |
| `HD_AIConnection` | Read | Read | Read | Full |

**Roles without a directory permission (po-2).** The app asks SharePoint for the user's effective permissions: add on `HD_Tickets` = requester; view on `HD_TicketNotes` = agent; edit on `HD_SystemConfig` = supervisor. This includes people who are members through Entra groups (Inferred, L6). People with several roles can switch, as in the sample.

**What the requester's browser did with other people's data, and the replacement (tl-01)**

| Sample behaviour | Replacement |
|---|---|
| Reads everybody's recent tickets to find the next agent (wp:132700) | The ticket number chooses: available agents of the category, ordered by `Stage`; position = ID modulo number of agents. If the browser closes too early, the next staff browser assigns the ticket |
| Fallback "Supervisor" reads group members | Names in `auto_assignment.fallbackSupervisors` |
| Reads agents' replies | Staff copy each public reply to `PublicThread`; staff screens never read that copy |
| Reads the conversation of a merged primary ticket, including other people's names | Staff replies are copied to each ticket linked in `HD_TicketLinks`; other requesters stay invisible |
| Writes notifications for agents and all supervisors | One row per agent, or one row for the role |
| Reads own notifications | Worked out from `PublicThread` and `HD_UserState` |
| Pins stored in `HD_SystemConfig` | `HD_UserState` |
| Loads all tickets at start (wp:46922) | Own tickets, by index |

**Linked tickets: one mechanism for merges and for tickets raised for someone else (sec-R1, tl-r1, tl-r2).** The first version of this design copied replies to every ticket that named a main ticket in `MergedIntoTicketID`. A requester may edit that field, so he or she could have received a stranger's replies. Now:

- Links are rows in the staff-only list **`HD_TicketLinks`**. Copying, group limits and linked-ticket screens read nothing else. `MergedIntoTicketID` is a display copy and queue filter.
- **Ticket for someone else:** the agent creates the ticket at once, and work can start. The app offers a confirmation link (to copy). The link holds only the ticket number, no text. The person confirms with one click, which creates an own ticket, and a staff browser links it only if SharePoint's *Created By* is the person the agent named in `HD_TicketLinks`. No address and no `RequesterEmail` is compared.
- **The linked ticket is a mirror:** it shows the main ticket's status and agent; it has no due date and no assignment, and it is not in queues or reports. Replies, files, closing, reopening and escalation by the person reach the main ticket.
- **E-mail:** none in release 1.

All rules, including the return path and what happens after tampering: `05-data-model.md`, section 5.1.

**Requester changes to own tickets.** A requester can still change service fields through SharePoint. Staff see "changed by requester" from version history. `HD_AuditLog` is written by browsers and is never described as tamper-proof.

**Files.** Attached to the ticket item, so they follow its permission. No Microsoft statement was found that search and attachment links respect "own items": **L6 blocks any real data.**

## 11. Settings, content safety and session log

- **Settings** live in `HD_SystemConfig`; SLA days, escalation and notification rules have their own rows (tl-02). Full list, defaults and rules: `05-data-model.md`.
- **Rich text.** One allow-list sanitiser for articles, comments, notes, descriptions and `PublicThread`, on write and on display. Remote images in tickets are off by default. AI answers allow paragraphs, lists, bold and code only. Source links open only if they are `https` on the current SharePoint host.
- **User notice.** Before the first question each user sees: what is sent, that AI in the organisation's Azure processes it, where it may be processed, "check the answer", "no passwords or health data", and whether questions are stored.
- **Session log.** One row per session, `open` at the first question, then updated. "Abandoned" = open for more than 24 hours, calculated in the report. Deflection rate = solved sessions without a ticket ÷ all AI sessions. "Report this answer" sets `reported_harmful`, notifies supervisors and offers a support link that sends nothing by itself.
- **Usage** (used, limit, 80% warning) comes from `GET /api/settings`. The administrator can lower or raise the limit up to the ceiling chosen in Azure.

## 12. Feature coverage

Kept = same behaviour, new code. Improved = same purpose, better. Changed = done differently for a reason. Numbers in brackets are review issues.

| Area | Sample feature | Release 1 | Reason or difference |
|---|---|---|---|
| Access | Three roles, dashboard switch, Access Denied page | Improved | Entra groups work; clear text without internal names |
| | SharePoint page, full page, Teams tab | Kept | Full page uses Microsoft's supported layout |
| | Teams personal app | **Deferred** | No settings pane there, so it could not find its site (rdy-1) |
| | Data on another site | Changed | Setting kept; the `?hdDataSite=` link is removed (token safety) |
| | Global search for tickets and articles | Kept | Own tickets only for requesters |
| | App launcher, profile, sign-out, site settings and Microsoft 365 help menus | **Removed** | Microsoft's own bar stays visible and offers them. Hiding it fails certification |
| Requester | Home, summary cards, recent ticket, quick links | Kept | |
| | My tickets: filters, status, pin, due state | Improved | Paged, keyboard use |
| | Create ticket: category, sub-category, priority, files | Improved | Draft survives errors and sign-in |
| | Prefill from the assistant | Improved | Adds suggested priority; categories must exist |
| | Reply, files, close, feedback comment | Improved | Adds a 1 to 5 score |
| | Reopen within 48 hours | Improved | A Reopen button; the sample's phrase recognition stays as a suggestion. Always sets New; the due date moves by the time spent in Resolved |
| | Escalate own ticket | Kept | Per-priority switch keeps its meaning |
| Tickets | Queues, filters, date ranges, pinned, unassigned, spam | Kept | Indexed and paged above 5,000 items |
| | Bulk status, priority and assignment | Kept | Shows each failure |
| | Self-assign, assign, reassign, unassign, delegate my tickets | Kept | Unassign sets the status New, as in the sample |
| | Supervisor chooses any status | Changed | Closed and Merged are final for everybody; other steps follow one table (`05-data-model.md`, section 6) |
| | Reply, internal note, urgent, important, formatting | Improved | Notes in their own protected list |
| | Status, priority, classification | Improved | Allowed changes enforced; time in Pending no longer counts |
| | Merge, group limit, linked tickets, notify linked requesters | Changed | Copies comments, notes and files as before, but into internal notes only; other requesters' identity and files are protected. The merged ticket now follows the main ticket's status and leaves the queues; in the sample it stays open on its own |
| | Undo a merge | **Not included** | The sample has no such function |
| | Ticket for someone else | Changed | Section 10 |
| | Audit tab per ticket | Kept | |
| | Live comments through a third-party service | Changed | Refresh every 60 seconds; no third party (Q4) |
| Assignment | Category, stage, availability, three fallbacks | Changed | Section 10; long-term distribution is even, exact order differs |
| | Maximum open tickets per agent | Kept | A warning for staff; the sample does not enforce it either |
| SLA | Working hours, days, holidays, time zone, 75% warning, breach queue | Kept | |
| | Warnings to agent and supervisors | Improved | Any staff browser sends them once, not only a supervisor's. Without open app: no alert |
| | Automatic closing of pending tickets, reminders (in code, switched off) | Changed | Supervisors get a list with "Remind" and "Close selected"; no background service exists |
| Knowledge | Browse, filter, read, sources, "outdated" note | Kept | `.docx` shown as text |
| | Drafts, submit, approve, reject with reason, resubmit | Improved | Content approval enforced by SharePoint |
| | Upload `.docx`, attach `.doc` or `.docx` | Improved | Plus "Publish selected" for many files |
| | Version history and restore; delete | Improved | Plus withdraw and archive |
| | Knowledge draft from a resolved ticket | Kept | Flags names and addresses for review |
| Reports | Agent dashboard, my reports, queue, weekly activity | Kept | |
| | Supervisor dashboard, agent performance, SLA breach, analytics | Kept | |
| | AI deflection rate | Changed | Correct definition (section 11) |
| | Audit log with filters; CSV export | Kept | Protection against formulas in CSV cells |
| Notifications | Bell, mark read, per-event switches and texts | Kept | |
| | E-mail through Graph | **Not in release 1** | Sponsor decision, 27 December 2026 (SEC-10) |
| Configuration | Six tabs, unsaved-change warning | Kept | New: Setup, AI and Azure, Branding |
| Assistant | Questions, follow-ups, sources, five turns, history while open | Improved | Honest states, cancel, "did not help", ticket always one click away |
| | Knowledge search when AI is off or fails | Improved | Also after errors and limits |
| | Editable loading texts | Kept | Now one setting |
| | "Teams toggles" text | **Removed** | The sample has no such function |
| Helper library | Six methods for a separate chatbot | Kept | Thin layer over the same services and permissions; still at most one library per package |
| Unused code | Ticket split, e-mail to ticket, AI ticket record, data-repair functions on `window` | **Not carried over** | No screen uses them; repair moves into Setup |
| Client content | Brand, logo, sample people, mailbox, web fonts | **Removed** | Neutral product. Optional demo data uses `contoso.com` |

## 13. Module structure

One folder tree, three deliverables. **`app/OWNERSHIP.md` (tl) decides who owns which folder and wins over this section if they differ.**

```text
app/                          SPFx 1.24.x, React 18, Heft, PnPjs 4, Fluent UI v8
  config/                     package-solution.json: IDs, permissions, publisher data (placeholders)
  src/product.ts              THE place for name, API name, publisher links, signing key, release address
  src/webparts/helpdesk/      web part host only: context, theme, property pane, error boundary
  src/libraries/helpdeskModule/   the six library methods, a thin layer over services
  src/domain/                 shared types and fixed value lists; no logic
  src/rules/                  pure business rules: calendar, sla, assignment, status, merge, mirror, escalation,
                              reopen, article states, notifications, reports, csv
  src/shell/                  frame, routing, menu, role switch; one address scheme for all areas
  src/services/               shared actions that combine several lists: create + assign + notify + audit, reply + copy,
                              merge and links, withdraw. contracts.ts is what screens may call
  src/data/                   contracts.ts (one interface per list), sharepoint/ and memory/ behind it; ALL run-time
                              SharePoint access, including HD_AIConnection and HD_AIResolutionLog; mail
  src/provisioning/           schema as data, levels, groups, defaults, check and repair, schema upgrades
  src/ai/                     AiClient, codes, knowledge sync, release check, fake backend
  src/features/<area>/        requester, agent, supervisor, ticketDetail, knowledgeReader, knowledgeManagement,
                              notifications, configuration, setup, aiAdmin, assistant. Each: screens, hooks, tests
  src/loc/<area>.ts           one text file per area, same owner as the area
  src/components/             shared controls over Fluent UI; safe rich text
azure/
  infra/                      main.bicep, modules, update.bicep, createUiDefinition.json, generated JSON
  identity/                   connect.ps1 and tests
  backend/                    functions (health, connection-test, ask, knowledge-sync, knowledge-status, settings),
                              one timer (deletes counters after 40 days), core (tokens, graph, search, model, limits)
  pipeline/                   build, hashes, signing, release.json
demo/                         the same screens with data/memory and the fake backend
```

**Who may import what (tl-r6)**

| Folder | May use | Never |
|---|---|---|
| `domain` | - | anything else |
| `rules` | `domain` types | SharePoint, React, clock (time is a parameter) |
| `data` | `domain` | `rules`, `services`, `features` |
| `services` | `domain`, `rules`, `data/contracts` | `data/sharepoint` directly, React |
| `ai` | `domain`, `services/contracts`, `data/contracts`, `components` | SharePoint directly |
| `provisioning` | `domain` | `features`. **The one named exception:** it calls SharePoint directly, because it creates what `data` later reads |
| `features` | services through `useServices()`, `rules`, `domain`, `components`, `shell`, `loc`; `ai` only for `assistant` and `aiAdmin` | `data`, SharePoint, `fetch`, other features |
| `libraries` | `services/contracts`, `domain` | `features`, `data` |
| `webparts`, `shell` | everything, to connect the parts | business rules |

A lint rule enforces this table. Shared actions exist **once**, in `services`; a second copy in a feature or in the library is a defect. Types for the API are generated from `02-api-contract.yaml` for app and backend. The backend shares no code with the app except these types.

**Tests (tl-07).** Unit tests for all of `rules` (time zones, holidays, 48 hours, status table, rotation, mirror). Data tests against an in-memory SharePoint that enforces paging and "own items". Contract tests: every example and error against `AiClient`, the fake backend and the real functions; one 403 means one request; every cell of the contract's table of checks. **Release test:** a requester writes a stranger's number into `MergedIntoTicketID` and `SourceTicketNumber`, and a stranger's address into `RequesterEmail`, and receives nothing. Permission tests with three roles directly against SharePoint (needs a tenant). Security set ST-1 to ST-10. AI question set (at least 50). Accessibility: automated check plus keyboard.

## 14. Failures

| Situation | User sees | Administrator sees |
|---|---|---|
| Never connected, off, paused, or not allowed | Search and ticket form; no error | "Set up AI" or the state |
| Time-out, 5xx, network | "The assistant is not available. Here are matching articles", retry, ticket | Request reference |
| 401 or 403 | Search, ticket, "Sign in to use the assistant" where that helps | Missing approval |
| 429 | Search, ticket, when to try again (`retry_after_seconds`) | Which limit |
| `not_found`, blocked | Honest message, rewording tip, ticket | Counted by outcome |
| SharePoint throttling or lost permission | Data stays on screen, retry, clear reason | Reference |

**Search fallback (spfx-10):** SharePoint Search limited to the library path, then each hit is checked in the library for `Published`. Until the first crawl, a title and summary filter on the library is used.

**Pause (po-9).** Supervisors can pause AI in the app; it hides the assistant for everyone, but a script could still call the backend. The real switch is `PUT /api/settings` (`off`), for `Helpdesk.Admin`. The screen explains both and recommends the role for at least one supervisor.

## 15. Versions and updates

- `/api/health` returns `backend_version`, `contract_version`, `min_client_version`; the package holds its minimum and recommended backend. An unsupported pair switches AI off with a clear message; the helpdesk continues. The backend's minimum app version is never raised before that package is live in the Marketplace.
- **App:** same solution ID, new certification. New code works with the previous schema until the owner clicks "Update data structure".
- **Backend, normal update:** `azuredeploy.update.json` replaces only the code. Settings, model version and state are untouched (az-6).
- **Backend, infrastructure change:** full template with **the same install code**, so no setting is lost. State, limits and counters are in storage, not in app settings. The model deployment keeps its current version unless the form says otherwise. Rollback: the previous version's link. L9 is a release gate.
- **Model retirement:** automatic upgrade on; version and date are read from the running service, with a warning 90 days before.

## 16. Pause, disconnect, move, remove

**Disconnect** sets the backend to `off`, deletes the connection row and keeps the log; the dialog names subscription and resource group. **Remove**, in this order: Disconnect; API approval; `connect.ps1 -Part Remove` (app registration, library grant, tool approval); delete the resource group. Reinstalling in the same group: a deleted AI resource blocks its name for 48 hours (az-9), so the form has a name suffix. Uninstalling the app leaves lists, approvals and Azure resources in place; the guide says so.

## 17. Monitoring, privacy, cost, marketplace

**Logs.** Application Insights in the customer's subscription, 30 days by default: request reference, times, token counts, sources found and dropped, outcome. No question, answer, title, address, token **or user value**; automatic dependency logging is filtered. Usage counters use the user's object ID; a daily timer in the backend deletes them after 40 days. Stored question text (off by default) can only be deleted by the app, because the backend cannot write to SharePoint: a supervisor's browser empties text older than `storeQuestionsDays` and shows the last run. The user notice therefore says "deleted after about N days" only while question storage is on (R6).

**Privacy statement (replaces NFR-04).** "The app does not send tickets, articles, questions or answers to the publisher. When an administrator installs or checks for updates, the publisher's download server receives a normal web request (IP address, time, version). Data at rest stays in the Azure geography the customer selects. The model may process text elsewhere in the selected zone, and Microsoft may review content flagged for abuse."

**Cost.** No figure exists. A dated estimate for three example sizes is a **release gate, owner az**, shown in step 4 and in the Azure form. Default ceiling: 1,000 questions a month, 30 per user a day (proposals).

**Marketplace.** One free offer with "additional purchases" ticked; cost, resources, permissions and section 2's limits disclosed; locale `en-US` declared (field: spfx to confirm). The templates already follow policy section 300 (`_artifactsLocation` parameters, API versions under 24 months, Microsoft's template test). **Review environment** (owner rdy, budget sponsor): a permanent publisher tenant with an AI backend, one account per role, higher limits, monitoring, and the candidate package installed before each submission; plus a step-by-step path without Azure for `/appsmod`. Whether requesting an API that the customer creates later satisfies policy 1170.2 must be asked at Microsoft partner support.

**Requirements.** In release 1: FR-01 to 19, 26, 28; NFR-01 to 15, 17, 18; NFR-16 by `storeQuestionsDays`. **Later:** FR-20 (existing sites, sponsor), FR-21 to 25 and 29 (AI for agents, Teams messages), FR-27 (alerts from Azure: they need standing access to tickets, which A5 excludes; a separate, optional identity is the likely route).

## 18. Tests, assumptions, risks

| Test | Question | If it fails |
|---|---|---|
| **L1** | Managed identity as proof in the on-behalf-of exchange; start from the Microsoft sample | Certificate in Key Vault |
| **L2** | API name with host; approve before, after, reject and recover; real token; own API of an employee for a foreign address (R5) | Tenant property (section 8) |
| **L3** | Preflight, 401 and 403 with CORS headers under platform sign-in | Our code alone checks tokens |
| **L4** | Library grant: which permission; items, content, versions, batch; content approval; withdraw and move **with attached files**, item ID and versions after the move; index step switched off during a withdrawal; a restored article is **not visible to requesters before new approval**; Setup repair keeps the grant | `Sites.Selected`, new security review |
| L5 | Portal link, form, code delivery, region table, tenant check, new resource group | Command-line install |
| **L6** | "Own items", staff level, effective permissions through Entra groups; REST, Graph, Search, export, attachment links; rotation with several requesters; 20,000 tickets; **link attack:** requester writes a stranger's ticket number and address into the own ticket, tries to change *Created By*, and adds a comment row to a stranger's ticket | Separate requester copy. **No real data before it passes** |
| L7 | Time per stage, warm and cold | Fewer candidates, one ready instance |
| L8 | Conditional Access with `claims`; third-party cookies blocked; expired session | Stated limits |
| L9 | Update and roll back without entering anything again | No release |
| L10 | Graph extension for Bicep through the portal | Keep the script |

**Assumptions.** Written rights are confirmed before submission. The schema read from the sample is complete enough for the features in section 12. The product is new; nobody expects an update in place.

| Risk | Level | Response |
|---|---|---|
| L1, L2, L4 or L6 fails after the code is written | High | Each has a fallback behind one interface; test as soon as a tenant exists |
| Rights to the sample are not confirmed | High | Sponsor decision; no submission |
| Setup needs up to four people | High | Default one-person route, filled-in commands, measured time in the lab |
| Small behaviour differences from the sample | Medium | Section 12 and `05-data-model.md` are the acceptance list for QA |
| Hidden instructions in an *approved* article | Medium | No tools, fixed output, sources shown, question set |
| Anyone who can deploy code to the function app can act for users who sign in | Medium | Dedicated resource group, install guide, alert |

## 19. Sources

Read 25 December 2026. "ms" = `https://learn.microsoft.com/en-us/`.
[M2] ms`graph/permissions-selected-overview` | [M7] ms`entra/workload-id/workload-identity-federation-config-app-trust-managed-identity` | [M10] ms`graph/json-batching` | [M11] ms`sharepoint/sites/user-permissions-and-permission-levels` | [M13] ms`azure/app-service/reference-dangling-subdomain-prevention` | [M14] ms`entra/identity-platform/identifier-uri-restrictions` | [M15] ms`entra/identity/enterprise-apps/assign-user-or-group-access-portal` | [M16] ms`entra/fundamentals/users-default-permissions` | [M17] ms`graph/api/resources/serviceprincipal` | [M18] ms`sharepoint/dev/spfx/use-aadhttpclient` | Policies 300, 1100.8, 1170: ms`legal/marketplace/certification-policies` (D5) | File-based platform sign-in with `excludedPaths`: ms`azure/app-service/configure-authentication-file-based` | Update rules: ms`azure/azure-functions/functions-infrastructure-as-code`. Other external facts come from D2, D3, D5 and the review issues, which hold their own links.
