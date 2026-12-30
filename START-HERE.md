# IT Help Desk AI (Helpdesk Hub): handover package

Made on 28 December 2026 (session date). It holds the source code, documents, built packages, the chat history and the reference files, so that work can continue in another account.

## 1. How to continue in another Claude account

1. Unzip. Work in the folder `helpdesk-ai`.
2. **Claude Code (recommended):** open a terminal in `helpdesk-ai` and start `claude`. It reads `CLAUDE.md` by itself.
3. **Claude on the web:** push `helpdesk-ai` to a private Git repository and start a session on it. The `.gitignore` leaves out `dist`, so keep this zip for the built demo.
4. Paste this as your first message:

```text
Read CLAUDE.md, handover/04-STATUS-AND-NEXT.md and handover/02-REQUIREMENTS.md in this folder.
Do not change anything yet. Tell me in short: what is built, what is not built, what is not verified,
and your plan for the next item (knowledge libraries by URL). Ask only essential questions.
```

## 2. What is where

| Folder or file | Content |
|---|---|
| `CLAUDE.md` | Project rules and context that Claude Code loads automatically |
| `handover/` | History, requirements, decisions, status, environment and commands |
| `app/` | SPFx 1.24.2 solution (web part and library component), with tests |
| `azure/` | Backend (Azure Functions), Bicep, release pipeline |
| `demo/` | The real app on sample data, for work on this computer: `node demo/dev.mjs` |
| `docs/` | User manual, installation document, security and Marketplace review |
| `design/` | Architecture, data model, API contract (used by the build), security review |
| `marketplace/` | Drafts for the Marketplace listing |
| `deployment/` | Current package `HelpdeskHub-<version>.sppkg` and the installation guide |

Moved on 30 December 2026 to `helpdesk-archive-2026-12-30`, beside this folder, because no build or test uses them: `00-baseline.md`, `01-discovery`, `04-quality`, `chat-history`, `demo-screens`, `history.bundle`, `portal`, `references`, `release`, all older packages, the log of the Azure items (`tenant-test/AZURE-TEST-LOG.md`), sample files, old screen drafts, the guided tour and the identity script of 1.x.

## 3. Left out on purpose

| Item | Why | What to do |
|---|---|---|
| `node_modules` and build caches | 1.7 GB, can be rebuilt | `npm ci` (see handover/05) |
| Test signing key | A private key must not travel in a zip | The existing test package and test files still work together. To sign new files, create a new key and rebuild both (handover/05) |
| Design and demo pages on claude.ai | They belong to the first account | Old screen drafts are in the archive folder; `node demo/dev.mjs` shows the app on sample data |

## 4. Privacy

The archive folder contains your own files and messages and names of your tenant, and the documents in `docs/` can show names too. Leave them out before you give the project to anybody else.
