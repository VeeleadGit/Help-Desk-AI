# Helpdesk AI backend

Azure Functions app (TypeScript, Node.js 24, Flex Consumption) that runs in the customer's own Azure subscription. It answers questions from the article text that the app sends with a question.

**2.0.0, 30 December 2026 (D39).** `POST /api/prepare` returns search words, `POST /api/ask` answers from the sent passages. No Microsoft Graph, no search index, no embedding model, no on-behalf-of exchange. Where the text below names them, it describes 1.x. The settings are listed in `../infra/backend.json` and `src/config.ts`.

- API: `../../design/02-api-contract.yaml`. `npm run generate` creates `src/generated/contract.ts` from it.
- Reasons behind the rules: `../../design/01-solution-architecture.md` and `03-security-review.md`.

**Status, 26 December 2026.** Complete against the contract, type-checked and tested on this machine. **It has never run on the Functions host, in Azure or with a real tenant**, because none was available. See "Not proven yet".

## Commands

| Command | Result |
|---|---|
| `npm ci` | Install exactly the locked versions |
| `npm run typecheck`, `npm run lint`, `npm test`, `npm run test:coverage` | Checks. Tests need no Azure account and no internet. Lint is type-aware, allows no warning, and also refuses the system time outside `core/clock.ts` and Azure SDKs in the services |
| `npm run generate` | Types from the contract. Run after each contract change |
| `npm run package` | All checks, then `out/released-package.zip` and its SHA-256. Same source, same bytes |

Local run: copy `local.settings.sample.json` to `local.settings.json` and start Azure Functions Core Tools. Only `/api/health` and refusals work locally, because the backend signs in with a managed identity, which exists only in Azure. The app's developers use the fake backend in `app/src/ai`.

## Operations

| Operation | Function | Who |
|---|---|---|
| `GET /api/health` | `health` | Anonymous, rate limited, fixed text |
| `GET /api/connection-test` | `connection-test` | Everybody with the scope, 10 per hour. While AI is off, only administrators cause model calls |
| `POST /api/ask` | `ask` | Everybody with the scope, if AI state, limits and library access allow it |
| `POST /api/knowledge/sync` | `knowledge-sync` | Everybody with library access. Only an administrator can remove an article that is not visible |
| `GET /api/knowledge/status` | `knowledge-status` | `Helpdesk.Admin` |
| `GET`, `PUT /api/settings` | `settings-read`, `settings-update` | `Helpdesk.Admin` |
| Daily timer, 03:17 UTC | `usage-cleanup` | No caller. Deletes personal counters after 40 days |

## Structure

| Folder | Content |
|---|---|
| `src/functions` | One small file per operation |
| `src/http` | Frame of each call: request ID, time limit, errors, log entry, input checks |
| `src/services` | The operations' rules. No Azure SDK here |
| `src/core` | Token checks, on-behalf-of exchange, Microsoft Graph, index, model, text extraction, prompt, counters |
| `src/services/container.ts` | The only place that creates Azure clients. Tests replace exactly these |
| `test` | `unit`, `contract` (whole operations), `adapters` (real SDKs with a replaced network, and Microsoft's table emulator) |

## Settings

Written by the Bicep template. **None is a secret.** A missing or wrong value makes `/api/health` answer `not_configured`; the log then names the setting, never its value.

| Setting | Meaning |
|---|---|
| `HELPDESK_TENANT_ID`, `HELPDESK_API_APP_ID` | Customer tenant; application ID of the API |
| `HELPDESK_SITE_ID`, `HELPDESK_LIBRARY_ID` | Graph site ID (`host,guid,guid`) and list ID of the knowledge library |
| `HELPDESK_SHAREPOINT_ORIGIN` | `https://<tenant>.sharepoint.com`. The only host for source links and downloads |
| `HELPDESK_IDENTITY_CLIENT_ID` | Client ID of the user-assigned managed identity |
| `HELPDESK_ALLOWED_CLIENT_IDS` | Allowed `azp` values, separated by commas. Default: Microsoft's client for SharePoint Framework, `08e18876-6177-487e-b8b5-cf950c1e598c` |
| `HELPDESK_OPENAI_ENDPOINT`, `HELPDESK_OPENAI_RESOURCE_ID` | Model resource. The resource ID is optional; it is used to show the model's retirement date |
| `HELPDESK_CHAT_DEPLOYMENT`, `HELPDESK_EMBEDDING_DEPLOYMENT` | Deployment names |
| `HELPDESK_EMBEDDING_MODEL`, `HELPDESK_EMBEDDING_DIMENSIONS` | Model name and vector size. A change starts a rebuild of the index beside the old one |
| `HELPDESK_SEARCH_ENDPOINT`, `HELPDESK_TABLE_ENDPOINT` | Search and table addresses |
| `HELPDESK_MONTHLY_QUESTION_CEILING` | Highest monthly limit an app administrator can set |
| `HELPDESK_DAILY_QUESTIONS_PER_USER` | Starting value, 1 to 200, default 30 |

**Roles of the managed identity:** Storage Blob Data Owner (Functions host), Storage Table Data Contributor, Cognitive Services OpenAI User, Search Index Data Contributor, Search Service Contributor. **Tables:** `helpdeskstate`, `helpdeskusage`. **Delegated Graph permission:** `Lists.SelectedOperations.Selected`, role `read` on one library.

## How each control works

| Control | Where | Behaviour |
|---|---|---|
| Token | `core/auth/tokenValidator.ts` | Signature (RS256 only), lifetime, audience, tenant, issuer, client, scope, person. Does not rely on the platform sign-in |
| Rights of the asker | `core/graph`, `services/ask.ts` | Each candidate is opened with the person's own token. Only the indexed version, approved and `Published`, passes. A failed check, also a missing approval state, drops the article. If every check failed, the answer is 503, not "nothing found" |
| Order of checks | `services/ask.ts` | State, limits, library access, count the question, and only then calls that cost money |
| Limits | `core/state/tableStores.ts` | Counted in Table storage with ETags, so parallel calls cannot pass the limit. UTC days and months |
| Hidden instructions | `core/prompt`, `core/text/html.ts` | Fixed instructions; all outside text is JSON data; no tools; hidden article text is not indexed; output is checked by code |
| Output | `core/prompt/answer.ts` | No valid source, no answer. HTML, links, images and web addresses are removed. Categories only from the list sent |
| Hidden text in Word files | `core/text/wordHidden.ts` | Text with the effect "hidden" (direct or through a style), hidden table rows, and replacement content for old programs that differs from what Word shows are not indexed |
| Files | `core/text/docx.ts`, `core/graph/graphClient.ts` | Limits on size, unpacked size and number of parts; XML with a document type is refused; downloads only from the customer's SharePoint host, without the user's token |
| Model data | `core/model/openAiModel.ts` | `store: false` on every call; signs in with the managed identity |
| Log | `core/telemetry.ts` | One entry per call with codes and numbers. There is no field for text, title, address or person. Automatic tracking is off in `host.json` |

## Behaviour worth knowing

- A `no_match` answer can carry a ticket draft (`subject`, `description`, `category`) if the model was asked.
- A repeated `client_request_id` is free twice within 10 minutes; then it counts. Without this rule, one ID would open uncounted questions.
- A question is given back when model, search or SharePoint fail, at most 10 times per person and day. A time-out counts, because the model may already have worked.
- After a change of the embedding model, the old index answers by keywords until the new one is complete.
- `client_version` is checked for length and otherwise ignored.
- Error codes `storage_unavailable` and `unexpected_error` (both 503) and `token_missing`, `token_invalid`, `token_expired` (401) are used here but not named in the contract yet: the architect has to agree (TR-8). `test/unit/problem.test.ts` lists them as open and fails for any other gap, and when the contract names one of these.
- An invalid `cursor` starts at the first page, because the contract has no 400 for this operation.

**Limits.** English text analysis in the index; other languages still work through the meaning search. White text on a white background, and tiny text in Word files, cannot be recognised as hidden. If a Word table style hides some cells, the whole table is left out. A wrong statement in an *approved* article stays wrong in the answer. The rate limit of the health check is per running instance.

## Reading the log

```kusto
traces
| extend e = parse_json(message)
| where e.event == "request"
| project timestamp, e.operation, e.status, e.code, e.outcome, e.duration_ms, e.model_ms, e.articles_dropped, e.request_id
```

The host may put its own text around the line. If `parse_json` returns nothing, look at one `message` first. To be confirmed in lab test L7.

## Not proven yet

| Question | Test | If it fails |
|---|---|---|
| Managed identity as proof in the on-behalf-of exchange | L1 | Certificate behind `GraphTokenProvider` |
| Client ID (`azp`) and audience of a real SharePoint token | L2 | Change the setting |
| `Lists.SelectedOperations.Selected` for items, `_UIVersionString`, `_ModerationStatus`, version history, old content and batch. Microsoft's pages for version history and version content name only wider permissions | L4 | Articles with a newer draft are dropped for editors only; publishing by an editor would need another route |
| Times per stage. Eight articles with drafts need two Graph batches | L7 | Fewer candidates |
| Quality of answers with real questions and the real model | AI question set | Adjust prompt and passage size |

If `_UIVersionString` or `_ModerationStatus` is not returned, every check fails closed: the backend answers 503 `sharepoint_unavailable`, loads no article and shows nothing. For the approval state, the log entry then has `approval_unknown` above 0. The connection test does not show it, because it opens no article.

## Sources

Read 25 December 2026, under `https://learn.microsoft.com/en-us/`: `azure/foundry/openai/how-to/responses` (v1 address, token scope, `store`, content filter), `azure/foundry/openai/how-to/reasoning`, `entra/identity-platform/v2-oauth2-on-behalf-of-flow`, `entra/workload-id/workload-identity-federation-config-app-trust-managed-identity`, `graph/api/listitem-list-versions`, `graph/api/driveitemversion-get-contents`, `graph/permissions-selected-overview`, `graph/json-batching`, `azure/role-based-access-control/built-in-roles/ai-machine-learning`, `rest/api/aiservices/accountmanagement/accounts/list-models`, `azure/azure-functions/functions-reference-node`, `azure/azure-functions/functions-host-json`.
