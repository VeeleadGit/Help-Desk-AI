# Notes and test instructions for Microsoft's reviewers

Status: prepared from the design. **Before submission qa2 must walk through every step with the submitted package, without help, and correct each label that differs.** Section 1 is pasted into "Notes for certification". Sections 3 to 6 become the PDF for "Additional certification info", with images. A PDF is kept for later submissions [GUI].

**Why this matters.** Without clear instructions the submission fails automatically, and reviewers cannot contact us for sign-in details [GUI]. Microsoft says SPFx solutions are tested on `/appsmod`, a non-root site (policy 1170.3). I read this as Microsoft's own tenant, so the app must be testable there without our Azure services (Inferred).

## 1. Text for "Notes for certification"

> **{PRODUCT}, version {VERSION}. SharePoint Framework solution: one web part, one library component.**
>
> **Target.** This app targets larger organizations and enterprises; an administrator installs it. The title therefore contains our brand (policy 1100.7). A support link is in the app (policy 1100.5).
>
> **Two test paths.**
> PATH 1, in your own tenant, no Azure and no account from us. Deploy the package, add the web part to a page on a non-root site, select "Start setup", then follow PDF part A. It covers all helpdesk functions.
> PATH 2, in our review tenant, for the AI functions. Site: {REVIEW_SITE}. Accounts: see below. Follow PDF part B. AI is already installed and connected. No action from us is needed.
>
> **Accounts for path 2** (entered here only): Employee: ____ Agent: ____ Supervisor: ____ Site owner: ____ Password: ____
>
> **Permission requests.** The package requests three delegated permissions, all optional: "{API_NAME}" / Helpdesk.Use, Microsoft Graph / Mail.Send, and Azure Resource Manager / user_impersonation. In your tenant, please leave them pending. The app detects this and works without AI and without e-mail. Justifications: PDF part C.
>
> **Additional purchase.** AI needs the customer's own Azure subscription. Microsoft bills the customer. We receive no payment. The listing says this. The Azure step needs multifactor authentication, so it is shown in the PDF and in this video: {VIDEO_URL}. Its result can be tested in path 2.
>
> **Sign-in.** The user is already signed in to SharePoint. The app never asks for a password. If a token cannot be obtained, the assistant offers knowledge search and a ticket instead.
>
> **Data notice.** Before the first question, each user sees what is sent and where it is processed.
>
> **Sample data.** The app adds none. The review site in path 2 holds invented people and articles.
>
> **Cryptography.** See PDF part D.

Remove the target paragraph if the final name contains no brand. If the launch is without AI, remove path 2, permission request 1 and the additional purchase paragraph.

## 2. The review environment

| Item | Requirement |
|---|---|
| Owner | rdy; the budget is a sponsor decision |
| Lifetime | Permanent. Microsoft continues health checks after publication, and expired test access can lead to removal from the store [AFT] |
| Sites | `{REVIEW_SITE}` with AI connected and demo data; `{REVIEW_PLAIN_SITE}` empty, for a fresh setup |
| Accounts | One per role, invented names, no administrator role in the tenant. The site owner account has Full Control on the two review sites only |
| Sign-in | Reviewers cannot receive our codes. The accounts must be able to open SharePoint without a second factor that only we hold. **Decision for sec:** a Conditional Access exception limited to these accounts and to SharePoint and `{API_NAME}` |
| Azure portal | Not possible for reviewers: Microsoft requires multifactor authentication for every account, and exclusions no longer apply there [MFA] |
| AI limits | Raise the limits per person and month, so that several reviewers can test on one day. Budget alert on |
| Reset | A reset of the demo data before each submission; tickets created by reviewers may stay |
| Watch | A daily check that sign-in, page and one AI answer work. Password changes are entered in Partner Center on the same day |
| Before each submission | Install the candidate package **here** first, then run sections 3 and 4 |

## 3. PDF part A: path 1, without Azure

| # | Do | Expected |
|---|---|---|
| 1 | Upload the package to the tenant app catalog. Choose "make available to all sites" | No error. Three permission requests appear in the SharePoint admin center. Leave them pending |
| 2 | On a non-root team site, as site owner, create a page and add the "{PRODUCT}" web part. Publish | The app says that it is not set up, explains what setup creates and shows "Start setup" |
| 3 | Open "What setup does" and read it. For "Who may create tickets?" choose "Only people and groups that I add". Select "Start setup" | Progress per step, then "The helpdesk is ready.". Lists, three groups and permissions exist. You belong to the supervisors |
| 4 | Upload a Word file or web page to the library `HD_KnowledgeDocuments` and publish it. A new site has five categories and no article | The article search finds it after some minutes |
| 5 | Choose the role "Employee" at the top. Search for the article and open it | Article with author, date and status |
| 6 | Create a ticket: category, sub-category, priority, description, one PDF file | Ticket number `HD-<number>`, confirmation, ticket in "My tickets" |
| 7 | Choose the role "Supervisor". Open the ticket, assign it, reply, add an internal note | Status and due date change. The reply shows in the requester view within 60 seconds; the internal note does not |
| 8 | Resolve the ticket. In the requester view, reopen it, then give a score after it is resolved again | Reopening is offered for 48 hours |
| 9 | Merge two open tickets | One main ticket; the other one shows "Merged" |
| 10 | Role "Admin", "Knowledge sources": add a library of another site, then remove it | The library appears in the list and disappears again |
| 11 | Configuration: change a working day, save, open the audit log | The change is listed. Leaving without saving shows a warning |
| 12 | "Tickets": export CSV | File with the visible rows |
| 13 | Open the assistant | No error. It searches articles and offers a ticket. "AI is not set up" is visible to administrators only |
| 14 | Open the page as a user outside the three groups | A clear "no access" page with the next step, no data |
| 15 | App catalog: "Add to Teams" (formerly "Sync to Teams"); add the tab to a team; enter the helpdesk site in "Site that holds the helpdesk data" | The app opens with the data of the helpdesk site. Without this setting it looks at the site of the team |
| 16 | Repeat steps 5 to 7 in Microsoft Edge, Google Chrome and Mozilla Firefox | Same result |

## 4. PDF part B: path 2, with AI

| # | Sign in as | Do | Expected |
|---|---|---|---|
| 1 | Employee | Open {REVIEW_SITE}, open the assistant | Notice: what is sent, where it is processed, "check the answer", no passwords |
| 2 | Employee | Ask question A (from the PDF) | Answer with at least one numbered source; the source link opens the article |
| 3 | Employee | Ask question B, which no article answers | "No answer found", tip, button for a ticket. No invented answer |
| 4 | Employee | Ask question C about a restricted article | "No answer found"; no hint that the article exists |
| 5 | Site owner | Ask question C | Answer with the restricted article as source |
| 6 | Employee | Select "No, it did not help", then "Create ticket" | Form filled with subject, text and category; nothing is sent before you confirm |
| 7 | Employee | Select "Report this answer" | Confirmation. The supervisor account sees the report |
| 8 | Supervisor | "Pause for everyone", then ask as employee | Article search and ticket form instead of AI. Then "End the pause" |
| 9 | Site owner | Open "AI and Azure" | Connection state, resources, usage and limit. **Please do not select Disconnect** |
| 10 | Site owner | "AI and Azure" on the plain site, up to "Create in Azure" | The list of resources, cost and data notice come first. Without the Azure permission the window says what is missing. The rest is in the video |

Questions A, B and C and their expected answers are chosen by `ai` from the final demo articles and tested in the review tenant.

## 5. PDF part C and D

- **Part C:** the table from `04-permission-justifications.md`, section 1 and 2.
- **Part D:** the cryptography answer from `04-permission-justifications.md`, section 4.

## 6. Functional document

Policy 1170.5 asks for an end-to-end functional document or a demonstration video [POL]. The PDF contains: purpose and roles (half a page); a picture of the components from architecture section 4; the ticket and article life cycles; what Setup creates; the Azure resources and data flow; the limits; how to remove everything. Source: the documentation written by `doc`. Remove internal names, review comments and test IDs.

## 7. Reviewer rules our build must meet

| Rule | Check before submission |
|---|---|
| Stay inside the web part container; do not change the SharePoint page [CHK] | Build with `HELPDESK_FILLS_WINDOW=false` (`npm run release-check` demands it). Compare the page header, navigation and footer with and without the app |
| Loading message after three seconds (1170.3); loads within ten seconds [CHK] | Measure on a slow connection, first load |
| No pop-ups or sign-in windows without a click [CHK] | Open the page with all permissions pending |
| Every property pane setting has a visible effect [CHK] | Change each one |
| All links work, also for people without an account [PRE] | Link check in a private window |
| No unfinished or placeholder text [CHK] | Search the built package for `{` blanks and default SPFx texts and images |
| Works on root and non-root sites, with different users [CHK] | Both, with all roles |
| No known vulnerable package [CHK] | Dependency audit of the release build |
