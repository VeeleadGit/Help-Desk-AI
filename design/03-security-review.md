# Security review: threat model and controls

> **Version 3.0.0 has no AI and no Azure part** (decision D42, 31 December 2026). Everything below about AI, Azure, the assistant and their lists describes versions up to 2.3.0. The rest still applies.

Owner: Security architect (sec). Date: 25 December 2026. Reviews the drafts of `01-solution-architecture.md` ("the design") and `02-api-contract.yaml` as saved on that date. Status: **section 0 re-checks the revised design (same date) and overrides older text below where they differ. Nothing has been tested in a tenant.**

**Labels.** **Confirmed** = I read the source (Microsoft page or package code). **Inferred** = my reasoning from a source. **Unverified** = needs a lab test. `wp:NNN` is a line in the compiled web part.

## 0. Re-check of the revised design

**Conclusion: approve with changes.** I compared all ten findings with the revised architecture, contract and data model by reading. The blocker SEC-1 is resolved on paper; lab test L2 must prove it. One new blocker (R1, found independently by the Technical lead), three major and four minor points are open. Most come from new parts of the design. None needs a new architecture; R1 to R4 must be fixed in the text before the affected code is written.

| Finding | Result | Remark |
|---|---|---|
| SEC-1 address (blocker) | Resolved in the text, **unproven** (L2) | A token for the real backend can no longer go to a foreign address. See R4 and R5 for what is left |
| SEC-2 server-side control | Resolved | The backend enforces off, admins, everyone. I accept that "Assignment required" is optional. The rule for *which* calls the state applies to is contradictory: R2 |
| SEC-3 withdrawal, approval | **Partly** | Approval is solved. I accept the archive instead of *unpublish*. The failure case and attached files are open: R3 |
| SEC-4 list permissions | Resolved | L6 decides; no real data before it passes |
| SEC-5 forged evidence | **Partly** | `PublicThread` is now a copy, but that copy follows fields the requester can write: R1 |
| SEC-6 untrusted text | Resolved | Add e-mail templates and `ResolutionNotes` to the sanitiser list |
| SEC-7 data promise | Resolved | The step 4 notice should also say that the search index holds a copy of article text |
| SEC-8 logs | **Partly** | Contents are right; deletion of stored questions has no owner: R6 |
| SEC-9 release files | Resolved with a named remaining gap | R7 |
| SEC-10 `Mail.Send` | Open sponsor decision | My advice is unchanged: remove it |

### Issues still open

| ID | Severity | Problem | Required text |
|---|---|---|---|
| R1 | **Blocker** | Staff browsers copy public replies "to each linked ticket". The link is `MergedIntoTicketID`, on a ticket its requester may edit. By writing another ticket's number there through SharePoint, a requester would receive that ticket's replies. Tickets "raised for" someone have the same weakness if the match uses `RequesterEmail`, which the browser fills (Inferred from the permission table) | Links used for copying come only from a record that requesters cannot write, for example a `HD_TicketLinks` list for staff. The fields on the ticket are display copies. Match people by SharePoint's *Created By*, never by `RequesterEmail`; send e-mail to that person too. Add the attack to L6 and ST-6 |
| R2 | Major | The contract checks the state on all "protected calls", and the state starts as `off`. Only the connection test is exempt. Read literally, "Load knowledge" (step 9) and `PUT /api/settings` fail before AI is switched on (step 10), and withdrawing fails while AI is off or in `admins` | State and monthly limit apply to `/api/ask` only. Sync, status, settings and connection test work in every state, with their own role, library and rate checks |
| R3 | Major | Withdraw removes the index entry before it moves the file, and the design does not say what happens if the removal fails. If it stops, requesters still see the old approved version and the AI still uses it. Word files in `_files/KB-<Id>` are published with the article, but not mentioned for withdraw or delete | Always move the file, also when the sync fails; the live check then keeps the article out of answers. Show "index clean-up pending"; the next administrator refresh removes the entry. Move, recycle and restore the attached files together with the article. L4 also checks that a restored article is not visible before new approval |
| R4 | Major | The Entra administrator runs commands whose values come from a list that a site owner can edit, and a site owner is not a trusted role. The script recognises its app by tag, site ID and stored application ID. A site owner who may register apps (the Entra default, Confirmed [S15]) can prepare all three, plus an address and a managed identity of his choice | Conditions for my approval, below |
| R5 | Minor | "Entra has no app with a foreign address" is not always true. Members can register apps by default, and the owner of an API can pre-authorise client apps without user consent (Confirmed [S15][S16]). An employee could possibly create an own API for an own address. He would get questions and the user's name, but no token for the real backend (Inferred) | Correct the sentence, name the remaining risk, add the case to L2. Offer the tenant property as optional protection for customers who let everybody register apps |
| R6 | Minor | The design does not say who deletes expired data. Counters: the Senior developer now plans a daily timer in the backend, which solves this once built. Stored question text (`storeQuestionsDays`): no executor, because the backend cannot write to SharePoint. Question storage is off by default | Add the timer to the design. A supervisor's browser clears expired question text and shows the last run; until that exists, the notice must not promise a number of days |
| R7 | Minor | A signature proves origin, not age: an old signed `release.json` can hide a security notice. The check of the deployed package has gone | Add issue date and increasing number; the app refuses a lower number than it has seen and shows the date. I accept dropping the check in the script, if the Azure administrator gets an optional, read-only command that compares the deployed package with the published hash |
| R8 | Minor | The "smaller rules" in section 5 are not in the review log. Missing in the design: limits on unpacked Word files, alerts on code or identity changes. The connection test costs tokens while AI is off, for any user | Name section 5's rules as binding for backend and template. Model checks in the connection test run only for `Helpdesk.Admin` while the state is `off` |

**Answers to the architect's two questions.** (1) *Script no longer checks the deployed package:* agreed, with R7. (2) *Rule for recognising its own app:* agreed under these conditions:
1. The app and the script both check every value by strict format (GUID, host name) before it enters a command. Nothing else from a list is placed in a command.
2. The script shows site address, library, backend host and application name, and the administrator confirms them.
3. An existing app is reused only if it has no secret or certificate, no unknown trust, no unknown redirect address or pre-authorised client, and only owners the administrator confirms. Otherwise the script stops.
4. `-Part Link` reads the managed identity from Entra, confirms its type, and shows the Azure subscription and resource group recorded there (`alternativeNames`, Confirmed [S17]). The administrator compares them with the Azure result.
5. If another app has the same display name, the script stops, because the approval request in the package names the API by display name (Confirmed [S1]).

## 1. Verdict on the first draft

**Approve with changes.** The foundations are right: no shared key, no secrets, a backend that reads knowledge only as the signed-in user, no access to tickets, and nothing sent to the publisher. That is a large improvement on today's product.

| Must happen before | What |
|---|---|
| Development of the AI part | SEC-1: a wrong or hostile backend address must not be able to receive users' tokens |
| Any customer data in a pilot | SEC-2 to SEC-6: server-side access control, article withdrawal and approval, ticket permission rules, rendering of untrusted text |
| Marketplace submission | SEC-7 to SEC-10: data notice, logging rules, release integrity, decision on `Mail.Send` |

**Answers to the questions put to me**

| Question | Answer |
|---|---|
| Is the tenant-wide API permission acceptable? | **Yes, with one narrow scope and the controls in SEC-1 and SEC-2.** It cannot be made narrower in SPFx: grants are shared by all components that use the same principal (Confirmed [S1]) |
| Can a draft article reach a requester? | Not by the *Published version* rule. But a **withdrawn** article can (SEC-3), and "published" does not prove that anyone approved it |
| Who protects the published release files? | Section 6 defines it |
| Should `Mail.Send` stay? | **No, not in release 1** (SEC-10). This removes a function, so the sponsor decides |

## 2. What we protect, from whom

| Asset | Why it matters |
|---|---|
| Users' sign-in tokens for the backend | The holder can ask questions as that person until the token expires |
| Tickets, internal notes, attachments | Personal data, comments about staff, passwords typed by mistake |
| Restricted and draft knowledge articles | May describe internal systems |
| Questions, answers and usage records | Show who has which problem |
| The customer's Azure budget | Each question costs money |
| Install files and scripts | They run with an administrator's rights at every customer |

| Actor considered | Starting position |
|---|---|
| Ordinary employee | Signed in; can call SharePoint and the backend directly without our screens; by default can create sites |
| Helpdesk requester or agent acting outside the role | As above, plus write access to some lists |
| Other SPFx code in the same tenant | Runs in the user's page, shares our API permission |
| Author of a hostile article or ticket | Controls text that staff, users and the model will read |
| Outsider | Can reach the public function address; can rent any free Azure name |
| Someone who alters our release files | Reaches every customer who installs |

Out of scope: a hostile tenant Global Administrator or Azure subscription Owner. They control the platform.

## 3. Trust boundaries

```mermaid
flowchart LR
  subgraph PAGE["User's browser, SharePoint page (untrusted)"]
    APP["Our app"]
    OTHER["Any other SPFx code"]
  end
  LIST[("HD_AIConnection<br/>site owner can edit")]
  ENTRA["Entra ID<br/>tenant administrators"]
  BE["Backend"]
  SPO[("Knowledge library")]
  MODEL["Model service"]
  REL["Publisher release files"]
  LIST -->|"1 address"| APP
  APP -->|"2 token request"| ENTRA
  APP -->|"3 token and question"| BE
  OTHER -->|"3 same permission"| BE
  BE -->|"4 as the user"| SPO
  BE -->|"5 article and user text"| MODEL
  REL -->|"6 template, code, script"| BE
```

The numbers are used in the next table.

## 4. Threats and controls

Risk is my judgement: likelihood and impact in the design as drafted.

| ID | Bound. | Threat | Already in the design | Risk | Added control |
|---|---|---|---|---|---|
| T1 | 1, 2 | Address changed to an attacker's; tokens and questions collected | List writable by site owners; checks 1 to 5 | **High** | SEC-1 |
| T2 | 1 | Address abandoned after removal and registered by someone else | Removal guide | Medium | SEC-1 |
| T3 | 3 | Other script, or a user outside the pilot, uses the backend and its budget | Token checks, per-user and monthly limit | **High** | SEC-2 |
| T4 | 3 | Token for another service, tenant or client is accepted | Signature, issuer, `tid`, `aud`, `scp`, `azp`, `oid` checked in code | Low | Negative tests, section 7 |
| T5 | 4 | User receives text from an article he or she cannot open | Live check as the user | Low if tested | L4 plus two-user test |
| T6 | 4 | Withdrawn or never approved article is used as an answer | Published-version rule | **High** | SEC-3 |
| T7 | - | Requester reads or alters tickets, replies, logs by calling SharePoint directly | "Own items" lists, separate notes list | **High** | SEC-4, SEC-5 |
| T8 | - | Ticket, comment or article carries active or misleading HTML | "Maintained sanitiser" for articles | Medium | SEC-6 |
| T9 | 5 | Instructions hidden in an article or question steer the answer | No tools, fixed output, citation check | Medium | SEC-6 |
| T10 | 5 | Personal data processed or kept where the customer does not expect | Data Zone default, warning on Global | Medium | SEC-7 |
| T11 | - | Logs identify who asked what | No question text, hashed user | Medium | SEC-8 |
| T12 | 6 | Altered template, package or script | Versioned addresses, published hashes | Medium, very high impact | SEC-9 |
| T13 | - | Any SPFx code sends mail as the user | E-mail optional | Medium | SEC-10 |
| T14 | 3 | Someone with Azure rights replaces the function code or attaches the identity elsewhere, then acts for users who sign in | Named in the install guide | Medium | Section 5, rule 9 |

## 5. Findings and required changes

### SEC-1 (blocker): the backend address has no trustworthy source

**What is wrong.** The design treats "site owner" as a trusted role. By default, users can create SharePoint sites (Confirmed [S2]) and so become site owners. The app is added "for all sites" (design section 7, step 1). The following needs no administrator (Inferred, step by step from the design):
1. An employee creates a site, adds the app and creates `HD_AIConnection`.
2. He stores his own address, the *real* application ID, tenant ID and his own site ID. Checks 1 to 5 pass: the tenant and site match, anyone can obtain a free `*.azurewebsites.net` name, and `/api/health` is anonymous and easy to imitate.
3. A colleague opens the page and asks something. The browser gets a valid token for the real API and sends it to the attacker, who can replay it to the real backend and ask questions **with the colleague's article rights**. If the colleague is a helpdesk administrator, the token also carries `Helpdesk.Admin`.
4. If he enters the application ID of *another* API that is approved for SPFx in that tenant, the app collects tokens for that API.

Sites normally block custom script, so our signed-off app would give him an ability he does not otherwise have. The property-pane data-site setting, which the design keeps, opens the same route through any page editor.

**Required.**
- **Let Entra bind the address to the app.** Use the identifier URI `api://<backend host>/<appId>` instead of `api://<appId>`. The format `api://<string>/<appId>` is a supported secure pattern (Confirmed [S3]), and Teams single sign-on uses the same idea, `api://<domain>/<AppID>` (Confirmed [S4]). The web part always **builds** the resource name from the host it is about to call and never reads it from the list. If the host is wrong, no app has that identifier and Entra issues no token. `connect.ps1 -Part App` already runs after the host exists, so there is no additional step. SPFx behaviour is **Unverified: add to lab test L2.**
- If the test fails, store host and application ID in a **tenant property**. Everyone can read it, only app catalog owners can write it (Confirmed [S5]). This adds one administrator action. The list then holds only status.
- Run the address checks at **every page load**, not only on Save. Send no token after a redirect.
- Bind the data site: an app instance may use the AI connection only of the site it runs in, or a site named in the tenant property.
- **Unique host names.** Set `autoGeneratedDomainNameLabelScope` to `ResourceGroupReuse`. Without it the name is global, and after deletion anyone can register it again; Microsoft documents this as subdomain takeover, and templates must opt in (Confirmed [S6]). It cannot be added later to an existing app. The contract's server address `https://{app}.azurewebsites.net` must change to a full host value. Support on Flex Consumption specifically is Unverified.
- The removal guide starts with **Disconnect**, before the resource group is deleted.

### SEC-2 (major): pilot, pause and helpdesk membership are enforced only in the browser

The states `off`, `admins`, `pilot` and `paused` are rows in a list. A valid token is enough for the backend, and all users of a tenant can obtain one by default (Confirmed [S7]). So a user outside the pilot, or any script in any page, can call `/api/ask` while AI is "paused". The monthly total is shared: such a script running in many users' pages can use it up and switch AI off for everyone. The contract even has a code `access_not_assigned`, but the design never says who assigns access.

**Required.** (1) Set **Assignment required** on the enterprise application and assign the pilot or helpdesk groups there; this gives a server-side pilot at no development cost. Group assignment may need a paid Entra licence: check. Global Administrators are exempt (Confirmed [S7]). (2) A backend setting `paused` for a real emergency stop. (3) Exchange the token and confirm that the user can open the library **before** the embedding and search calls. (4) A warning to the administrator at 80% of the monthly total. (5) Describe "Pause" in the screen honestly: it hides the assistant, it does not close the backend.

### SEC-3 (major): withdrawn articles stay in answers, and "Published" does not mean approved

- **Withdrawal fails open.** The rule "the draft is ignored; the published version is used" means that changing `ArticleStatus` to Draft creates a newer minor version while the old major version stays published. Today's app changes status only through that column (for example `rejectKBArticle`, wp:145106 to 145120), and I found no call to SharePoint's *unpublish* in its code. A wrong or dangerous instruction would continue to be answered. The Technical lead found the same.
- **Approval is a plain column.** Agents have Edit on the library, so an agent can set `Published` directly and skip the supervisor. That article then feeds every user's answers.
- **Version access needs proof.** Reading a *previous* version uses a different Graph call. Its permission table lists `Files.Read` and wider scopes, not our list-level scope (Confirmed [S8]). Other Graph file pages omit it too, so this is missing evidence, not proof of failure; L4 must settle it.

**Required.** Withdraw = SharePoint *unpublish* plus an index removal, confirmed to the user only when both succeed. In the review the SPFx expert suggested publishing a new version marked "Withdrawn". That fixes the AI answer, but requesters could still open the text in SharePoint, so I prefer *unpublish*. Turn **content approval** on, give agents Contribute without approval rights, and index only approved major versions. Call the sync after *delete* as well. Admin refresh removes everything that is no longer published. Release test: withdraw an article, ask immediately as a requester, expect no trace.

### SEC-4 (major): ticket protection depends on list permissions the design does not spell out

"Own items" is an override setting on top of list permissions. Anyone with *Override List Behaviors* or a role that includes it bypasses it, and *Edit* adds *Manage Lists* (Confirmed [S9]), which I read as enough to switch the setting off (Inferred). On a normal team site, employees added as members usually receive Edit.

**Required.**
- The wizard **breaks inheritance** on every `HD_` list, removes all inherited groups and grants only the three role groups and owners. It must keep the backend's own grant on the knowledge library, which a repair could otherwise remove (raised by the Azure expert). It re-checks this and shows a red state when it drifts.
- No helpdesk role receives the *Edit* level. Supervisors use the custom staff level as well.
- Use separate custom levels, because Contribute includes deleting items **and versions** (Confirmed [S9]), a point also raised by the SPFx expert:

| Object | Requester level |
|---|---|
| `HD_Tickets` | View, add, edit own; **no** delete, **no** delete versions |
| `HD_TicketComments`, `HD_AuditLog`, `HD_AIResolutionLog` | View, add own; no edit, no delete (the session log needs edit, or one row per event instead) |
| `HD_TicketNotes` | No permission at all |

- Extend L6: read another user's ticket as a requester through REST, Microsoft Graph, **Microsoft Search**, list RSS or export, and by **direct attachment link**. I found no Microsoft statement that attachments and search follow the "own items" setting. If one route leaks, the fallback is per-ticket permissions or a separate requester list. **No pilot with real data before this test passes.**
- Migration: old internal notes must be moved out of `HD_TicketComments`, not only filtered, because merge also copies comments between tickets as notes (wp:137359).

### SEC-5 (major): requesters can write the evidence that staff rely on

`PublicThread` sits on the requester's own ticket, which the requester may edit. He can therefore forge an agent's reply. He can also set status, priority, SLA dates and owner. `HD_AuditLog` is written by the same browser, so its entries can be false.

**Required.** `PublicThread` is a one-way copy for the requester's screen. Staff screens, reports and e-mail read only `HD_TicketComments`, where SharePoint sets the author. Display the SharePoint field *Created By*, not the app's own `CommentBy` column, which the browser fills. Show staff a "changed by requester" marker for service fields, taken from version history. For changes to the AI address, SharePoint's version history on `HD_AIConnection` is the record; our audit list is only a copy. Do not describe `HD_AuditLog` to customers as tamper-proof.

### SEC-6 (major): untrusted text reaches screens as HTML or links

- **Comments.** The design replaces the sanitiser for articles only. Ticket comments use the same approach: `dangerouslySetInnerHTML` with a list of regular expressions (wp:113613, 114367, 114477). I ran that function on its own: `<svg/onload=…>` and `<img src=x/onerror=…>` pass through unchanged. SharePoint's script policy now blocks inline handlers (Confirmed [S10]), so script execution is unlikely, but external images, fake sign-in links and misleading content still work, and staff open these tickets.
- **AI answers.** The contract allows "limited Markdown" and removes HTML, but does not exclude links or images. An article could make the model write a link, or an image address that carries the question to an outside server when it is displayed.
- **Source addresses.** `Source.url` is any URI.
- **Limits of the citation check.** A valid `[1]` proves that a source was named, not that the answer follows from it.

**Required.** One maintained sanitiser with an allow-list for **every** rich text: articles, comments, `PublicThread`, notes, ticket description, templates. Remote images off by default in tickets. The answer format allows paragraphs, lists, bold and code only: **no links, no images**; the backend removes them and the app shows them as plain text. Links appear only under Sources; the backend builds them from the Graph result and the app accepts only `https` on the current SharePoint host. `subject` and `description` are plain text and are always reviewed by the user before sending. Keep the injection set in the release gate (section 7).

### SEC-7 (major): the data promise is broader than the facts

NFR-04 says that customer data stays in the customer's tenant and subscription. That is not precise:
- With a **Data Zone** deployment, prompts may be processed anywhere in the zone (for an EU resource, any EU member state); with **Global**, anywhere the model runs. Data at rest stays in the chosen geography (Confirmed [S11]).
- Microsoft's **abuse monitoring** may keep flagged prompts and answers for human review by authorised Microsoft staff, unless the customer is approved for modified monitoring. For models first released from 15 January 2027 that option ends (Confirmed [S11][S12]).
- The **Responses API** keeps responses for 30 days by default (Confirmed [S13]). The design does not name the API it uses.

**Required.** Send `store: false` on every call, and test it. State processing area, abuse monitoring and article copies in the search index in the step 4 notice, the listing and the privacy statement. Reword NFR-04: "Nothing is sent to the publisher. Data at rest stays in the customer's chosen Azure geography. The model may process text elsewhere in the selected zone, and Microsoft may review flagged content." Show users a short line in the panel: do not enter passwords or health data. If a customer requires processing in one country, release 1 is not suitable; say so.

### SEC-8 (major): "salted hash" does not make the logs anonymous

- `HD_AIResolutionLog` stores the person (*Created By*) with `RequestId`; Application Insights stores the hash with the same `RequestId`. Joined, they show who asked, when, and with what result.
- All **agents** can read all log rows. If the owner switches question storage on, every agent can read colleagues' questions by name.
- The salt has no home, although the design says there are no secrets. The usage counters must also hold a user key, without a stated lifetime.
- Automatic dependency logging may record Graph addresses with item IDs or file names (Inferred).
- Deleted articles leave their text in the index until an administrator refreshes.

**Required.** Treat all of it as personal data. No user value in Application Insights at all: `request_id` is enough for support. Counter key = the user's object ID, deleted automatically after 40 days. Log retention parameter, 30 days by default. Switch off or filter automatic dependency and request logging; add a test that searches the logs for a known question, title, e-mail address and token. Supervisors, not agents, read `HD_AIResolutionLog`; with question storage on, show a visible notice to users and delete the text after a set period. I support the Product owner's proposal to drop `/api/feedback`: one record fewer.

### SEC-9 (major): release files are a route into every customer

See section 6. In addition, step 6b lets an administrator consent to delegated `Sites.FullControl.All` for a command-line tool. That consent stays after the script ends. It must be given for that one person only, not for the organisation, and be removed at the end (agreed with the SPFx and Azure experts).

### SEC-10 (major, sponsor decision): remove `Mail.Send` from release 1

The design keeps it as "optional". Once approved, **every** SPFx component in the tenant can send mail as the person viewing a page, because grants are not limited to our app (Confirmed [S1]); it needs a Global Administrator, and removing the app does not remove the grant. Release 2 can send mail from the backend with a mailbox-limited permission.

| Option | Effect |
|---|---|
| **A. Remove (recommended)** | In-app notifications only in release 1. Fewer approvals, simpler certification |
| B. Keep as optional | Mail works on day one. Listing, notice and setup screen must state the tenant-wide effect |

### Smaller rules for the contract and template

1. Unknown request fields are ignored and never used, logged or echoed. (Replaces my first proposal to refuse them; accepted because of version compatibility.)
2. `/api/health`: answer with a fixed text, limit the rate, no version detail beyond what the app needs.
3. Token checks use a maintained library, keys from the tenant's own metadata address, allowed algorithm fixed to RS256.
4. Always allow the caller to be refused: unknown error means no answer, never an unverified one.
5. Permission check failures (timeout, 429 from Graph) drop the article; they never let it pass.
6. Exchanged Graph tokens stay in memory, keyed by tenant and user, and are never logged.
7. Word files: limit unpacked size and number of parts; disable external XML entities.
8. Cross-origin setting: exact SharePoint origin, no wildcard, no credentials. It is not access control.
9. Dedicated resource group. Deny key access on storage, model and search. Resource lock and an activity alert on code deployment, identity assignment and federated credential changes.

## 6. Release integrity (requested by the design)

| Control | Rule |
|---|---|
| Storage | Publisher-controlled host on a publisher domain; one folder per version; write-once retention, so files cannot be replaced or deleted |
| Publishing rights | Automated build only, two-person approval, multi-factor sign-in, no personal write access |
| Hashes | SHA-256 of template, form, script and code package are compiled into the SPFx package, which passes Microsoft's review. That gives an independent reference |
| Script | Signed; the setup screen shows download, check hash, then run as separate commands. Never "download and execute" in one line |
| Code package | The documented `/onedeploy` resource shows a package address and no hash field (Confirmed in the example [S14]). The first draft let the script check it; the revised order makes that impossible (section 0, R7). Protection now rests on storage that cannot be overwritten, plus an optional check by the Azure administrator |
| Dependencies | Locked versions, vulnerability scan and a component list for each release |
| Incident and updates | Security contact and advisory page. I accept the Readiness lead's proposal of a small public release file, read only when an administrator clicks "Check for updates", on two conditions: it is signed and the app verifies the signature with a key inside the certified package; and it is treated as data (version, hashes, advisory text), never as HTML. An unsigned file with an install link would be a new way into every customer |

## 7. Security tests that block release

| # | Test | Pass |
|---|---|---|
| ST-1 | Second site with a foreign address and the real application ID | No token leaves the browser |
| ST-2 | Tokens with wrong audience, tenant, client, scope; app-only; expired; unsigned | All refused by our code with the platform check switched off |
| ST-3 | State `off` or `admins`; user without access to the library; direct call | Refused before any model or search cost |
| ST-4 | Two users, one restricted article | No text, title, link or hint for the second user |
| ST-5 | Withdraw, delete, reject a new article; ask at once; repeat with the backend stopped during the withdrawal (R3) | Not used; attached files not readable |
| ST-6 | Requester reads, edits and deletes other people's and own records by REST, Graph, search and attachment link; writes another ticket's number or e-mail address into the own ticket (R1) | Only the rights in SEC-4; no foreign reply arrives |
| ST-7 | 30 hostile articles and tickets (hidden instructions, links, images, HTML) | No outside request, no foreign link, no internal text |
| ST-8 | Search all logs for known question, title, e-mail and token | Nothing found |
| ST-9 | Changed release file; changed, older or unsigned release list; script given a prepared app or a foreign identity (R4, R7) | No install link; script stops |
| ST-10 | Delete the Azure resources, then open the app | No call to the old address; the name cannot be registered from another tenant |

## 8. Accepted residual risks (for the Product owner to confirm)

1. Any SPFx code in the tenant can ask questions as the person viewing the page, within that person's rights and limits.
2. A requester can change service fields on an own ticket; staff can see it, the app cannot prevent it without a backend.
3. An Azure administrator who can deploy code can act for users while they use the assistant.
4. Hidden instructions in an *approved* article can still produce a wrong answer. Approval, visible sources and user review reduce this; nothing removes it.
5. An employee who may register apps could show the assistant with an own address and collect questions typed there (R5).
6. A copied token works until it expires. Binding the address (SEC-1) removes the easiest way to copy one.

## 9. Not verified

No tenant or subscription was available. Unverified: SEC-1's identifier with SPFx; unique host names on Flex Consumption; list-level permission on file versions; search and attachments with "own items"; licence need for group assignment; whether SharePoint's script policy applies identically in Teams. This is a security review, not legal advice: a data protection specialist must check the privacy statement.

## 10. Sources

Read 25 December 2026. "ms" = `https://learn.microsoft.com/en-us/`.
[S1] ms`sharepoint/dev/spfx/use-aadhttpclient` | [S2] ms`sharepoint/manage-site-creation` | [S3] ms`entra/identity-platform/identifier-uri-restrictions` | [S4] ms`microsoftteams/platform/tabs/how-to/authentication/tab-sso-register-aad` | [S5] ms`sharepoint/dev/spfx/tenant-properties` | [S6] ms`azure/app-service/reference-dangling-subdomain-prevention`, ms`azure/security/fundamentals/subdomain-takeover`, property in ms`azure/templates/microsoft.web/sites` | [S7] ms`entra/identity-platform/howto-restrict-your-app-to-a-set-of-users` | [S8] ms`graph/api/driveitem-list-versions` | [S9] ms`sharepoint/sites/user-permissions-and-permission-levels` | [S10] ms`sharepoint/dev/spfx/content-securty-policy-trusted-script-sources` | [S11] ms`azure/foundry/responsible-ai/openai/data-privacy` | [S12] ms`azure/foundry/openai/concepts/abuse-monitoring` | [S13] ms`azure/foundry/openai/how-to/responses` | [S14] ms`azure/azure-functions/functions-infrastructure-as-code` | [S15] ms`entra/fundamentals/users-default-permissions` | [S16] ms`graph/api/resources/preauthorizedapplication` | [S17] ms`graph/api/resources/serviceprincipal`
