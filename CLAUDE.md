# IT Help Desk AI (working product name: Helpdesk Hub)

SharePoint Framework helpdesk for the Microsoft marketplace, free offer. Optional AI assistant: the customer's admin installs Azure resources from Bicep into the customer's own subscription, started from inside the app.

## Read first
- `handover/04-STATUS-AND-NEXT.md`: what is done, open and unverified
- `handover/02-REQUIREMENTS.md`: what the user asked for and approved
- `handover/03-DECISIONS.md`: decisions that must not be reopened without the user

## User and way of working
- Team Lead, Business Analyst and Power Platform Architect. Wants direct, structured, professional English; preferred approach first; short, copy-ready results.
- Act as senior architect, SPFx developer, designer and analyst. Understand the existing solution before changing it. Ask only essential questions; otherwise state assumptions and continue.
- No agent teams or workflows unless the user asks for them (the user removed them).
- Never say that something was built, run or deployed unless it was verified.
- No commits to remotes, publishing or sharing without the user's request. Never ask for passwords or keys in chat.
- Do not put the client or sample brand into app, azure, demo or release.

## Stack
SPFx 1.24.2, React 18, Fluent UI 8, PnPjs 4, strict TypeScript, Heft, Node 22.14+. Azure Functions (TypeScript, vitest), Bicep, Microsoft Foundry.

## Code rules (details: `app/OWNERSHIP.md`, the roles named there were helper agents and no longer exist)
- features (screens) -> services -> data stores (SharePoint or memory); rules are pure functions in `app/src/rules`.
- Screens call `useServices()` / `useApp()`, never a store, SharePoint or `fetch`.
- All texts live in `app/src/loc`. Colours come from the CSS variables in `components/theme.ts`.
- A new column needs `provisioning/schema.ts`, `loc/columns.ts` and a higher `SCHEMA_VERSION`; never rename or remove one.
- The package requests `Helpdesk.Use`, Microsoft Graph `Mail.Send` and Azure Resource Manager `user_impersonation` only (guarded by `permissions.test.ts`). `ai/admin/AzureApi.ts` is the only file that calls Azure Resource Manager (D39). The AI setup has no codes and no script; the browser searches the articles and the backend never reads SharePoint.

## Design
Indigo #4F46E5 on slate (standard) or the site colour (admin setting), page #F3F6FB, a mild colour on number cards and list rows, tabs in one colour with a line, font Segoe UI, own outline icons (`components/icons.tsx`). One main button per screen, status = word plus colour, formal short wording (the only greeting is on the employee's start page), filters closed behind a button (`ListToolbar`), TAT on every ticket list. Shared cells in `components/Cells.tsx`, placeholders in `components/Skeleton.tsx`, charts in `components/Charts.tsx`. The design is not final yet (D15). Four role views (Employee, Agent, Supervisor, Admin). Admin = SharePoint site owner; other roles are the groups HD-Requesters, HD-Agents, HD-Supervisors.

## Checks before you report
```bash
cd app && npm ci && npm run typecheck && npm run lint && npm test
```
Package: see `handover/05-ENVIRONMENT-AND-COMMANDS.md`.
