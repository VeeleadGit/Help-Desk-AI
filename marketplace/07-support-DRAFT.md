# DRAFT for review: support page for {PRODUCT}

> **Not published.** Rules: a public https page, not an e-mail address [PRE]; no sign-in, no social media page or GitHub repository [FAQ, written for Office add-ins; apply it anyway]. Support that the listing promises must stay available for as long as the app is offered (Publisher Agreement 8.0, section 4(c)). **Promise only what the company can keep.**

---

**{PRODUCT}: support**

**You are an employee and need IT help?** Please use your organization's helpdesk. We cannot see your tickets.

**You are an administrator?**
1. Look at the table below and the documentation: {DOCS_URL}
2. Contact us: {SUPPORT_CONTACT}. Language: English. Hours: {SUPPORT_HOURS}. First answer: {RESPONSE_TARGET}.

**Please send:** app version (bottom of every page), browser, the step that failed, the text of the message, and the request reference if one is shown.
**Please never send:** passwords, keys, sign-in tokens, tickets, or screenshots with personal data.

| Problem | First step |
|---|---|
| "The helpdesk is not ready yet" | A site owner opens the page and selects "Start setup" |
| "You do not have access to this helpdesk yet" | A site owner adds you to one of the three helpdesk groups |
| A request waits in the SharePoint admin center | Microsoft Graph / Mail.Send is optional. It is needed for e-mail only |
| An article does not appear in the search | It must be a published web page or Word (.docx) file in the article library. SharePoint needs some minutes to find a new file |
| No e-mail is sent | An administrator has to approve Microsoft Graph / Mail.Send. The list `HD_EmailLog` names the reason |
| No alert about due dates at night | Alerts are sent only while an agent or supervisor has the app open |
| Remove everything | Documentation, "Remove": app, then lists, then the approval |

**Security problem?** Write to {SECURITY_CONTACT}. Please do not publish details before we have answered.
**Updates and security notices:** on this page.
**Terms:** {TERMS_URL} **Privacy:** {PRIVACY_URL}

---

## Notes for the team (not part of the page)

| Open point | Owner |
|---|---|
| Name a monitored mailbox and phone contact for Microsoft; answer Microsoft's messages. An app can be removed if nobody replies [AFT] | Sponsor |
| A named person and a deputy for security reports. The publisher must notify Microsoft of a vulnerability that affects customers (Publisher Agreement 7(d)) | Sponsor, sec |
| Labels in the table must match the built app | doc, qa2 |
| The page also needs a version list with dates | tl, doc |
