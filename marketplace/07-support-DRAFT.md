# DRAFT for review: support page for {PRODUCT}

> **Not published.** Rules: a public https page, not an e-mail address [PRE]; no sign-in, no social media page or GitHub repository [FAQ, written for Office add-ins; apply it anyway]. Support that the listing promises must stay available for as long as the app is offered (Publisher Agreement 8.0, section 4(c)). **Promise only what the company can keep.**

---

**{PRODUCT}: support**

**You are an employee and need IT help?** Please use your organization's helpdesk. We cannot see your tickets.

**You are an administrator?**
1. Look at the table below and the documentation: {DOCS_URL}
2. Contact us: {SUPPORT_CONTACT}. Language: English. Hours: {SUPPORT_HOURS}. First answer: {RESPONSE_TARGET}.

**Please send:** app version (bottom of every page), backend version ("AI and Azure", "Status"), browser, the step that failed, the text of the message, and the request reference if one is shown.
**Please never send:** passwords, keys, sign-in tokens, install or connection codes, tickets, or screenshots with personal data.

| Problem | First step |
|---|---|
| "The helpdesk is not ready yet" | A site owner opens the page and selects "Start setup" |
| "You do not have access to this helpdesk yet" | A site owner adds you to one of the three helpdesk groups |
| Three requests wait in the SharePoint admin center | All are optional. The setup window says which one it needs |
| The assistant shows articles but no AI answer | AI is off, paused, over its limit or not reachable. "AI and Azure", then "Test connection", names the reason |
| Questions are refused after the monthly limit | An administrator changes the limit on "AI and Azure" |
| An article does not appear in answers | It must be a published web page, Word (.docx) or text file in a knowledge source. SharePoint needs some minutes to find a new file |
| No e-mail is sent | An administrator has to approve Microsoft Graph / Mail.Send. The list `HD_EmailLog` names the reason |
| No alert about due dates at night | Alerts are sent only while an agent or supervisor has the app open |
| Unexpected Azure cost | Check the resource group in Azure Cost Management. AI "off" stops questions, but resources that are billed over time continue until you delete them |
| Wrong or harmful AI answer | Select "Report this answer". Your supervisors decide. Withdraw the article if it is wrong |
| Remove everything | Documentation, "Remove": disconnect first, then approvals, app registration, resource group, app, lists |

**Security problem?** Write to {SECURITY_CONTACT}. Please do not publish details before we have answered.
**Updates and security notices:** in the app, "AI and Azure", "Check for updates"; and on this page.
**Azure outage or bill:** contact Microsoft; you are Microsoft's customer for Azure.
**Terms:** {TERMS_URL} **Privacy:** {PRIVACY_URL}

---

## Notes for the team (not part of the page)

| Open point | Owner |
|---|---|
| Name a monitored mailbox and phone contact for Microsoft; answer Microsoft's messages. An app can be removed if nobody replies [AFT] | Sponsor |
| A named person and a deputy for security reports. The publisher must notify Microsoft of a vulnerability that affects customers (Publisher Agreement 7(d)) | Sponsor, sec |
| Labels in the table must match the built app | doc, qa2 |
| The page also needs a version list with dates | tl, doc |
