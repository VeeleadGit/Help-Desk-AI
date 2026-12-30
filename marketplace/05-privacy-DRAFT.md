# DRAFT for legal review: privacy statement for {PRODUCT}

> **Not published. Not legal advice.** Prepared from the design, not from a tested product. A lawyer or data protection specialist must review it. The page must be public, separate from the terms, name the app and never return an error [PRE].
>
> **To check by the team before it goes live:** sec and sr confirm sections 2 to 5 against the built product. Do not publish a retention time that no code enforces.

---

**{PRODUCT}: privacy statement**
Publisher: {PUBLISHER_LEGAL_NAME}, {PUBLISHER_ADDRESS}. Effective: {EFFECTIVE_DATE}. Contact: {PRIVACY_CONTACT}. Data protection officer: {DPO_OR_NONE}.

## 1. Scope

This statement covers the app {PRODUCT} for Microsoft SharePoint, its optional AI service, and our support. Your organization installs the app in its own Microsoft 365 tenant. If it uses AI, it also installs the AI service in its own Azure subscription. We do not operate either of them.

**Your organization decides how the app is used and is responsible for the data in it.** If you are an employee and have a question about your data, please ask your organization first.

## 2. Data in the app

| Data | Purpose | Where it is stored | Kept until |
|---|---|---|---|
| Tickets: requester, description, category, status, dates, replies, internal notes, attachments, satisfaction score | Handle support requests | SharePoint site of your organization | Your organization deletes it |
| Knowledge articles, authors, approvers | Give answers | Same | Same |
| Names, e-mail addresses and roles of agents and supervisors | Assign tickets | Same | Same |
| Audit entries and notices | Show who did what | Same | Same |
| Personal settings such as pinned tickets | Convenience | Same | Same |
| AI session record: user, time, result, reference number. **Question text only if your organization switches this on** | Quality reports | Same | Your organization deletes it *(sec, R6: name a number of days only when automatic deletion exists)* |
| E-mail record: ticket, recipient, time, result | Show whether a message was sent, and try again | Same | Your organization deletes it |
| Error record: message, page, app version, browser, user, picture of the app. Text typed into forms is left out; tickets on the screen can be visible | Find faults | Same; you see your own entries, site owners see all | 90 days: deleted when a site owner opens the administration page |
| Temporary drafts | Protect your input during sign-in | Your browser, until the browser tab is closed | - |

The app does not send tickets, articles, questions or answers to {PUBLISHER}. It contains no advertising and no tracking for {PUBLISHER}.

## 3. Optional AI answers

This part applies only if your organization has installed and switched on AI.

- **What is processed:** your question, up to five earlier questions and answers of the same conversation, the category names, your sign-in token, files that you attach to the question, and passages from articles that you are allowed to open.
- **Where:** Azure services in your organization's subscription: Azure Functions, Azure Storage, a Microsoft Foundry model, Application Insights.
- **What is stored in Azure:** no articles, questions, answers or files; usage counters with your user ID, deleted after 40 days; technical logs without question, answer, name or user ID, for 30 days unless your organization changes this.
- **Location of processing:** stored data stays in the Azure geography your organization selects. The model may process text elsewhere in the selected zone, or in any country where the model runs if your organization selects "Global".
- **Microsoft's checks:** Microsoft uses automated checks for abuse. Authorized Microsoft staff may review flagged questions and answers, unless your organization has a different arrangement with Microsoft. Microsoft states that it does not use this data to train its models. See Microsoft's page "Data, privacy, and security for Foundry Models sold by Azure".
- **No automated decision:** the AI suggests text. A person decides whether to use it. Answers can be wrong.
- **Please do not enter** passwords, health data or other sensitive information.

## 4. E-mail

If your organization approves it, the app sends e-mail about tickets through Microsoft Graph, from the mailbox of the person who acts, for example the agent who replies. The message holds the ticket number, title, status, priority and names, not the description or the replies. A copy is in the "Sent Items" of that person. The app cannot read mailboxes.

## 5. What {PUBLISHER} receives

| Situation | Data | Purpose | Kept |
|---|---|---|---|
| An administrator selects "Install" or "Check for updates", or Azure loads the installation files | Normal web request: IP address, time, file and version requested, browser type | Deliver files, protect the server | {HOST_LOG_DAYS} days, at {HOST_PROVIDER} |
| Somebody gets the app through Microsoft Marketplace | Microsoft may give us contact details. We use them only for the transaction or to answer you, unless you agree to more | Support for the app | {SUPPORT_RETENTION} |
| You contact support | What you send us | Answer you | {SUPPORT_RETENTION} |

Legal basis: {LEGAL_BASIS}. International transfers: {TRANSFER_TEXT}. We do not sell this data.

## 6. Your rights

For data in the app, contact your organization. For data in section 5, contact {PRIVACY_CONTACT}. Depending on your law, you may ask for access, correction, deletion or a copy, object to processing, and complain to your data protection authority.

## 7. Removal

Removing the app does **not** delete the SharePoint lists, the approvals in Microsoft Entra ID or the Azure resources. Your organization deletes them as described in the documentation: {DOCS_URL}.

## 8. Changes

We publish changes here with a new date. Earlier versions are available on request.

---

## Notes for the reviewer (not part of the page)

| Statement | Basis |
|---|---|
| Processing zones, human review, no training | [PRV], read 25 December 2026. The rules for modified monitoring change for models first available from 15 January 2027; recheck the sentence before publication |
| Data flows and retention | Code of version 2.1.0, read on 30 December 2026: `HD_EmailLog`, `HD_ErrorLog`, `azure/backend/src/core/telemetry.ts`, `usageCleanup.ts` |
| Contact data from Microsoft only for the transaction or an inquiry | Publisher Agreement 8.0, section 7(b)(iii): `https://learn.microsoft.com/en-us/legal/marketplace/msft-publisher-agreement` |
| Privacy policy must name the app and the handling of personal data | [PRE] |
| Customer = controller for app data; publisher receives none of it | Legal assessment open. Is a data processing agreement needed for support cases? |
