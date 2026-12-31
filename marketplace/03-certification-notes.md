# Notes and test instructions for Microsoft's reviewers

Status: prepared from the design. **Before submission qa2 must walk through every step with the submitted package, without help, and correct each label that differs.** Section 1 is pasted into "Notes for certification". Sections 3 to 6 become the PDF for "Additional certification info", with images. A PDF is kept for later submissions [GUI].

**Why this matters.** Without clear instructions the submission fails automatically, and reviewers cannot contact us for sign-in details [GUI]. Microsoft says SPFx solutions are tested on `/appsmod`, a non-root site (policy 1170.3). I read this as Microsoft's own tenant, so the app must be testable there (Inferred).

## 1. Text for "Notes for certification"

> **{PRODUCT}, version {VERSION}. SharePoint Framework solution: one web part, one library component.**
>
> **Target.** This app targets larger organizations and enterprises; an administrator installs it. The title therefore contains our brand (policy 1100.7). The support, privacy and license links were removed from the app in 3.2.0 on request. Before submission, check policy 1100.5 (support link) and add a link again if it is still required.
>
> **Test path.** In your own tenant, no account from us is needed. Deploy the package, add the web part to a page on a non-root site, select "Start setup", then follow PDF part A. It covers all functions.
>
> **Permission requests.** The package requests one delegated permission, which is optional: Microsoft Graph / Mail.Send. In your tenant, please leave it pending. The app detects this and works without e-mail. Justification: PDF part C.
>
> **Additional purchase.** None.
>
> **Sign-in.** The user is already signed in to SharePoint. The app never asks for a password.
>
> **Sample data.** The app adds none.
>
> **Cryptography.** See PDF part D.

Remove the target paragraph if the final name contains no brand.

## 2. The review environment

The reviewers test in their own tenant. Install the candidate package on an empty site of a test tenant first and run section 3 there.

## 3. PDF part A: test steps

| # | Do | Expected |
|---|---|---|
| 1 | Upload the package to the tenant app catalog. Choose "make available to all sites" | No error. One permission request appears in the SharePoint admin center. Leave it pending |
| 2 | On a non-root team site, as site owner, create a page and add the "{PRODUCT}" web part. Publish | The app says that it is not set up, explains what setup creates and shows "Start setup" |
| 3 | Open "What setup does" and read it. For "Who may create tickets?" choose "Only people and groups that I add". Select "Start setup" | Progress per step, then "The helpdesk is ready.". Lists, three groups and permissions exist. You belong to the supervisors |
| 4 | Upload a Word file or web page to the library `HD_KnowledgeDocuments` and publish it. A new site has five categories and no article | The article search finds it after some minutes |
| 5 | Choose the role "Employee" at the top. Search for the article and open it | Article with author, date and status |
| 6 | Create a ticket: category, sub-category, priority, description, one PDF file | Ticket number `HD-<number>`, confirmation, ticket in "My tickets" |
| 7 | Choose the role "Supervisor". Open the ticket, assign it, reply, add an internal note | Status and due date change. The reply shows in the requester view within 60 seconds; the internal note does not |
| 8 | Resolve the ticket. In the requester view, reopen it, then give a score after it is resolved again | Reopening is offered for 48 hours |
| 9 | Merge two open tickets | One main ticket; the other one shows "Merged" |
| 10 | Role "Admin", "Branding": change the name of the helpdesk, save, change it back | The header shows the new name |
| 11 | Configuration: change a working day, save, open the audit log | The change is listed. Leaving without saving shows a warning |
| 12 | "Tickets": export CSV | File with the visible rows |
| 13 | Role "Employee": search for a word that no article contains | "No results" and the way to a new ticket |
| 14 | Open the page as a user outside the three groups | A clear "no access" page with the next step, no data |
| 15 | App catalog: "Add to Teams" (formerly "Sync to Teams"); add the tab to a team; enter the helpdesk site in "Site that holds the helpdesk data" | The app opens with the data of the helpdesk site. Without this setting it looks at the site of the team |
| 16 | Repeat steps 5 to 7 in Microsoft Edge, Google Chrome and Mozilla Firefox | Same result |

## 5. PDF part C and D

- **Part C:** the table from `04-permission-justifications.md`, section 1.
- **Part D:** the cryptography answer from `04-permission-justifications.md`, section 4.

## 6. Functional document

Policy 1170.5 asks for an end-to-end functional document or a demonstration video [POL]. The PDF contains: purpose and roles (half a page); a picture of the components from architecture section 4; the ticket and article life cycles; what Setup creates; the limits; how to remove everything. Source: the documentation written by `doc`. Remove internal names, review comments and test IDs.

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
