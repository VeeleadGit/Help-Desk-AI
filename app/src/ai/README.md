# AI area

Client and rules for the optional AI backend in the customer's own Azure subscription. Owner: ai. API: `../../../design/02-api-contract.yaml`.

**Status, 30 December 2026 (2.0.0).** Complete against contract 2.0 and tested with a simulated backend and a simulated Azure. **Version 2.0.0 has never called a real backend, a real Azure or run in SharePoint.**

| Part | Content |
|---|---|
| `contract/api.ts` | Generated: `npm run generate:api` after each contract change. Never edited by hand |
| `AiClient.ts` | One method per operation. One request per call, never repeated; time limits; every failure is an `AiError` |
| `codes.ts` | The two internal texts that carry IDs to the template and back, their checks, and `buildApiResource`. Nobody sees or pastes them |
| `AiConnection.ts` | The stored connection. Checked again at every page load, because a site owner can edit the row |
| `articles/` | `ArticleFinder` searches the helpdesk library and the knowledge sources as the signed-in person; `passages` turns a document into the text that a reader can see |
| `assistant/` | The conversation, without React: who may use AI, notice, questions, fallback, outcome, sign-in page |
| `admin/AzureApi.ts`, `AzureInstaller.ts`, `AzureReader.ts` | Calls to Azure Resource Manager, start of the template, reading of its result |
| `admin/AiAdminService.ts`, `release.ts` | Setup, test, state, limits, signed release check |
| `housekeeping.ts` | Daily removal of old question texts by a supervisor's browser |
| `fake/`, `testing/` | Backend, Azure and release in memory. Tests and demo only; no product file imports them |

A question: `POST /api/prepare` (search words, text of attached files) -> search in the browser -> `POST /api/ask` with the passages. Nothing found: the second call is not made.

Screens: `src/features/assistant` (panel) and `src/features/aiAdmin` (`/ai`).

**New version of the app.** The store has no check of its own. The signed `release.json` can name the newest version that the store offers (`appVersion`, option `--app-version` of `package-release.mjs`; set it only when the store has that version). An older app then shows it to site owners on `/ai` and on the supervisor's dashboard (`AppUpdateNotice`), also without AI.

**Panel.** It is modal at every width and closes when a link inside the app is followed (`PanelLink`). `panelFocus.tsx` decides where the focus goes when a button disappears: every new button that removes itself needs a rule there.

## Rules that must stay

- No token and no backend call before the user acts, before the notice is confirmed, or while AI is off, paused or not connected.
- The token is asked for the application ID in `product.json`. It is never read from a list.
- Azure is called only after a click of a site owner in the setup window, or while a started installation is followed there.
- An answer needs at least one source. Links, images and HTML in an answer stay plain text.
- A failure is never logged as solved and never handed to a ticket as an AI answer.
- The publisher's download server is asked only after a click, or once a week after a site owner has switched that on. The request holds no data of the helpdesk.
- No install or update link before signature, order number and hashes of the release are checked.

## Rows of `HD_AIConnection`

| Row | Type | Written when |
|---|---|---|
| `consent` | `IStoredConsent` | The cost and data notice is accepted |
| `setup` | `IStoredSetup` | A step is finished: person, time, the running installation in Azure, newest release number and app version, last check, weekly check on or off |
| `connection` | `IStoredConnection` | `waiting` after checks 1 to 4, `connected` after the test and Save |
| `state` | `IStoredState` | Copy of the backend's state. The backend decides; a wrong copy is repaired when an owner reads the settings |
| `lastTest` | `IStoredTest` | Each connection test. Codes only |

## Limits

- After a change of the state, open pages follow within about a minute; after a pause, within five minutes. A question in between is refused by the backend when AI is off, but not when it is only paused.
- In the state "administrators", the panel uses AI for site owners only, because the app cannot see the role `Helpdesk.Admin` without a token.
- Several questions of one conversation share one row in the log; the last result counts.
- A 401 without a challenge is answered with "Sign in", but SharePoint may then return the same token. The user still has search and ticket.
- The address of the API access page in the SharePoint admin center and the texts of SPFx sign-in errors were not checked in a tenant (L2).
- No cost estimate exists. The notice says so and links to the Azure pricing calculator. As soon as `costEstimateUrl` in `src/product.json` names the dated page, the notice links to it instead; `npm run release-check` refuses a package without it.
