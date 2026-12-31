# 4. Status and next steps (3.2.1)

**3.2.1, 2026-12-31, installed on Helpdesk Hub Live (3.2.0 without the arrow on links beside the way back):** the details of a ticket stand in a strip above the conversation (`Facts.tsx`); the card beside it holds SLA and timeline only. Every page except the start page of a role has a way back: `usualWayBack` in `shell/wayBack.tsx` for the menu pages, `WayBack` for pages that are opened from several places. It follows `trail` in the router, so it returns to the page the user came from, with its filters. The links Support, Privacy and Third-party licenses are gone, also the page with the license texts; `npm run notices` now writes them to `deployment/THIRD-PARTY-NOTICES.txt`.

**3.1.1, new dashboards for employee, agent and supervisor, 2026-12-31, installed on Helpdesk Hub Live:** all three have the same order: welcome band, four figures, charts, lists. Shared parts are in `features/dashboard`, the ring chart is `Donut` in `components/Charts.tsx`. Only the three dashboards and their texts changed; no list, permission or rule changed. 3.1.0 was on the site for a short time: the SharePoint build replaces the style name `columns` with `column-count`, so the side column was below the list. The name is now `sideBySide`, and `src/styleNames.test.ts` guards it. Checked: app tests, demo tests, type check, lint, every dashboard link in the local demo, laptop, tablet, phone, dark theme, and the three pages once on the site. The user manual and the technical design describe 3.2.1. The security review describes 3.0.0; the video and brochure still show old screens.

**3.0.0, helpdesk without AI, 2026-12-31:** installed on Helpdesk Hub Live. Removed: assistant and chat, knowledge sources, AI settings, AI figures in Insights, Azure setup, backend, Bicep template, and the permissions `Helpdesk.Use` and Azure Resource Manager (D42). Everything else stays, including the article search. The setup creates 15 lists and libraries instead of 18; existing AI lists on a site stay untouched and unused. Checks: 641 of 641 app tests, type check, lint, 24 demo tests, all roles in the local demo (desktop) and the dashboards at phone and tablet width, every page of the four roles once on the live site. Not repeated: a full ticket from creation to closing, and e-mails. Old audit entries and old tickets on the site still mention the assistant. Open: (the live Azure services, the app registration and the approval `Helpdesk.Use` were deleted on 2026-12-31; the approval for Azure Resource Manager stays, another app requests it); the video and brochure in `marketplace/promo` still show the assistant.

Everything below describes older versions. Their parts about AI and Azure no longer apply to the source.

**2.3.0, new start page for employees, 2026-12-31, installed on Helpdesk Hub Live:** dashboard with own figures, recent tickets and activity, and a robot button that opens the assistant in a chat window (D41). Only `features/requester`, `features/assistant`, the employee menu and texts changed; no list, permission or Azure change. Checked in the local demo and once on the site: every link of the page and the way back, chat, phone, tablet, desktop, dark theme, without AI. The promotional video and brochure still show the old start page.

**2.2.3 and the direct Azure link, 2026-12-30, installed on Helpdesk Hub Live:** `azure/infra/direct.bicep` is a short portal form that calls `main.bicep`; the button is in the root `README.md`. It names the SharePoint host and zeros instead of a site and a library, and `forThisSite` in `app/src/ai/codes.ts` accepts that for every helpdesk site on the same host, so "Use the existing installation" finds it. Values of the link: `azure/infra/direct.json` (change `filesUrl` with each backend version). The portal validated the form; no installation was created with it yet, and "Use the existing installation" was checked only with the simulated Azure. The link reads the template from GitHub, so it stops working when the repository becomes private; then publish `azuredeploy.direct.json` in the storage account `helpdeskhubsetup` and change the link. Checked: 18 template tests, the tests in `src/ai` and `features/aiAdmin`, type check, lint of `src/ai`.

**2.2.2, 2026-12-30, installed on Helpdesk Hub Live:** short follow-ups such as "I already did step 1. What is next?" sometimes ended with "No answer found". The article was found, but the model saw a question without a topic. From the second question on, the app adds the search words of the first call to the question of the second call (`withTopic` in `app/src/ai/askRequest.ts`) and removes that line from ticket drafts (`withoutTopic`). The backend is unchanged (2.0.0). Checked: 277 tests in `src/ai` and `features/assistant`, type check, lint of `src/ai`, three short follow-ups on the live site. The other app tests were not repeated.

**AI running on Helpdesk Hub Live, 2026-12-30:** created from the pop-up in `rg-helpdesk-ai`, South India (list: `deployment/AZURE-RESOURCES.md`); on for administrators only. Four sample documents restored without "test" in their names: `vpn-error-809.html`, `printer-error-0x00000709.html` (HD_KnowledgeDocuments), `reset-password.txt`, `docking-station-ds-40.docx` (Documents). Checked: password and docking station questions, a VPN screenshot.

**2.2.1, 2026-12-30, installed on Helpdesk Hub Live:** same code as 2.2.0 with new AI values. The signed setup files (backend 2.0.0, list number 6) are published for permanent use: storage account `helpdeskhubsetup`, resource group `rg-helpdesk-hub-setup-files`, Azure Learning, Central India, public read. Signed with the live key `HelpDeskAI/helpdesk-signing-key/release-signing-key.pem` (outside the project, never copy it into it; no second copy exists unless the owner made one). Publish again with `azure/pipeline/publish-setup-files.sh`; the next list needs number 7 or higher. The row `ReleaseBaseUrl` in HD_AppSettings kept the old address, because setup fills only missing rows; it was corrected by hand on Helpdesk Hub Live. 

**2.2.0, 2026-12-30, installed on Helpdesk Hub Live:** no "test" wording on the screens ("Verify connection", "Send sample e-mail"); the outline of the app covers the loading page of SharePoint (`webparts/helpdesk/openingCover.ts`), the app file is requested earlier and the start calls run at once; the live page uses the layout `SingleWebPartAppPage`. Folders renamed: `02-design` to `design`, `05-plan/marketplace` to `marketplace`, `tenant-test` to `deployment`; unused files are in the archive folder. The file in the app catalog is now `HelpdeskHub.sppkg`. Type check, lint of the changed folders and build passed; the unit tests were NOT run again, at the user's request. Still placeholders in the package: publisher name, website, privacy, terms and support addresses. The AI values pointed to the deleted storage; corrected in 2.2.1.

**Azure test services deleted, 2026-12-30** (log: archive folder, `tenant-test/AZURE-TEST-LOG.md`). The setup pop-up of the installed 2.1.2 cannot create AI again until signed setup files are published: the package points to the deleted test storage `hdtestcb16439ceb6c`. Small fault, open: after Disconnect, an open tab shows the assistant on the Employee page until it is refreshed.

**Documents for 2.1.2, 2026-12-30** (folder `docs`): user manual (41 pages, new pictures from the local demo), technical design (19), AI and Azure functions (16), installation step by step (40, pictures show the real tenant and names), security and Marketplace review (9). Final checks: 1,034 app tests and 253 backend tests passed, no known vulnerability in the product packages.

**2.1.1 and 2.1.2, 2026-12-30:** corrections of the second live test: answers to greetings and more questions about the app (`rules/appHelp.ts`; greetings are answered without AI, questions about the app after the AI found no article), article search without filler words, report cards in low windows, open questions close when the page changes, the AI page shows "paused". Documents in `docs/`: technical design, AI and Azure Functions, user manual, review, installation step by step.

**2.1.0, 2026-12-30:** review of the whole code for the Marketplace (D40), corrections of the full test of 2.0.0, chat layout of the assistant. Report: `docs/Helpdesk-Hub-Security-and-Marketplace-Review.docx`. State of the installation: `tenant-test/AZURE-TEST-LOG.md`.

**2.0.0, 2026-12-30, installed on the site Helpdesk Hub Live:** the AI setup without codes and without a script (D39) ran in the user's Azure subscription without errors. All four roles, e-mail, AI answers with pictures and documents were tested there with one administrator account.

Before a release for customers:
1. Values of the publisher in `app/.env` (list: `app/.env.example`); `npm run release-check` names what is missing.
2. One multi-tenant app registration of the publisher, a permanent address and a production key for the release files.
3. Decisions: final name, whether the first Marketplace version has AI (Azure Resource Manager permission), see `marketplace/SUBMISSION-STEPS.md`.

Known limits: any signed-in person of the tenant who gets a token can send own text to the backend, within the question limits. The article search is a word search. SharePoint can need some minutes until a new document is found. PDF files are not read. Not tested: a colleague with only one role, many users at once, Teams.

`azure/identity/connect.ps1` belongs to 1.x only; it stays because an old registration can be removed with it. The browser journeys `04-quality/e2e` and other old folders are in the archive beside the project (`helpdesk-archive-2026-12-30`); older text below still names them.

**1.5.0, 2026-12-29, not installed anywhere:** the app reads the result of the Bicep template from Azure and fills `HD_AppSettings` (D38, `ai/admin/AzureReader.ts`, tests in `azureReturn.test.ts`, simulated Azure in `ai/fake/FakeAzure.ts`). Tested with a simulated Azure only. Open: approval of the Azure request in the tenant, new release files, one real run. The Azure test services were deleted; see `tenant-test/AZURE-TEST-LOG.md`.

**Update of 2026-12-29:** 1.4.1 is installed on IT Helpdesk Hub and Helpdesk Hub Test. New since 1.3.2: the app fills the SharePoint window (button beside the bell, switch in the web part settings), staff only read articles and cannot delete tickets (data structure 6), built-in answers about the helpdesk, sources open in the app. The Azure AI services were created and tested; their state is in `tenant-test/AZURE-TEST-LOG.md`. Next version: distance above the update notice (already in the code).

## Tested in a real tenant (December 29, 2026)
Two test sites on the user's company tenant, one signed-in account that is site owner and holds all roles.

| Area | Result |
|---|---|
| Setup, roles, list permissions, own-items-only on tickets, comments, logs | Works; read from SharePoint |
| Employee, Agent, Supervisor, Admin: every menu page and action | Works, faults found are fixed up to 1.4.1 |
| Navigation (role is kept, back, forward, refresh, e-mail link) | Works |
| E-mail through Microsoft Graph, with a link on the ticket number | Arrives; `Mail.Send` answers on this tenant |
| Error log with screenshot | Works; typed text is left out |

## Not verified
- What a colleague with only one role sees (needs a second signed-in person).
- Azure setup, AI answers, analysis of images: only simulated in the local demo. The templates and the backend 1.1.0 are compiled, signed with the test key (release number 4) and published to the test storage account on 2026-12-29; a copy is in `tenant-test/azure-test-files-1.1.0-backend.zip`. Nothing has been deployed from them yet.
- The new site has no published article, and articles are no longer written in the app. Until item 2 is built, the assistant can answer only from documents in the helpdesk's own library.
- Knowledge sources can be added, but the backend does not read them yet (item 2 below).
- `demo/checks/` and `04-quality/e2e` were not updated for the redesign.
- The older text below describes 1.1.0.

## Version 1.1.0: verified in the cloud session
| Check | Result | When |
|---|---|---|
| App unit tests | 902 passed | After the last app logic change |
| Browser journeys (`04-quality/e2e`, demo data) | 96 passed | After the screen changes |
| Built `.sppkg` on a simulated SharePoint (`npm run check-package`) | Passed | 1.1.0 build |
| Guided demo tour | Ran without errors | 1.1.0 |
| Clean unzip of the handover package: `npm ci`, type check, lint, 902 app tests, 343 backend tests, demo build, package build | Passed | When this package was made |
| Script (`connect.ps1`), infrastructure and packaging tests | Passed before the redesign; that code has not changed since | Older |

## Version 1.1.0: not verified
- `demo/checks/` (accessibility and text checks of every screen) were **not** updated or rerun for the new supervisor, admin, setup and AI screens. Expect failures at renamed screens.
- `app/docs/*.md` and `app/README.md` describe the old screens in parts ("Configuration", "AI and Azure", "Setup and health", 48 hours). `SCHEMA.md` lacks `FirstReplyDue` and `FirstReplyDate`.
- `release/` is the older 1.0.0 build.
- A first reply is recorded when staff answer or resolve from the app; replies typed directly into SharePoint lists are not counted.

## Next items, in this order
### 1. Test with colleagues who have one role each (user)
Follow `deployment/INSTALLATION-GUIDE.md`.

### 2. Points of the release for customers
See the top of this file.

### 3. Optional Power Automate reminder template (R12)
### 4. Refresh the guides and `demo/checks`
### 5. Marketplace: publisher details, final name, listing, submission (`marketplace/`)
