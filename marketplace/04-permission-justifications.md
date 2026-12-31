# Permission justifications

Basis: architecture sections 5 to 10, security review SEC-1, SEC-9 and SEC-10. Policies 1170.2 (justify high permissions) and 1100.5 (no unreasonably high permission) apply [POL].

## 1. Requested by the package

| Permission | Type | Why | Without it | What else it opens | Who approves [API] |
|---|---|---|---|---|---|
| **Microsoft Graph / `Mail.Send`** | Delegated | E-mail about tickets, sent as the person who acts | Messages in the app only | Any SharePoint Framework code in the tenant could send mail as the current user | Global Administrator |

**Paste text for `Mail.Send`:**
> Sends e-mail about a ticket (received, assigned, answered, resolved, closed) from the mailbox of the person whose action caused it. The permission is delegated; the app cannot read mail. Recipients are only the people of the ticket. If the request is not approved or an administrator switches e-mail off, messages appear in the app only.

**No other request.** No directory, site or file permission. Roles come from the user's own SharePoint rights.

## 3. Rights in SharePoint

The app works with the rights of the signed-in user. Setup runs only for a site owner, after a list of planned changes and a click. It creates lists, libraries, three groups and own permission levels on that site only. 

## 4. Cryptography (policy 1100.6)

"You must provide details on the offer submission form if your app calls, supports, contains, or uses cryptography" [POL].

> The solution contains no cryptographic algorithm of its own. It uses HTTPS (TLS) of the browser and of Microsoft services, and tokens issued by Microsoft Entra ID. The solution offers no encryption function to users.

*To confirm before submission.* Whether an export classification is needed is a legal question (Unverified).
