# Permission justifications

Basis: architecture sections 5 to 10, security review SEC-1, SEC-9 and SEC-10. The design has not been tested in a tenant. Policies 1170.2 (justify high permissions) and 1100.5 (no unreasonably high permission) apply [POL].

## 1. Requested by the package

| Permission | Type | Why | Without it | What else it opens | Who approves [API] |
|---|---|---|---|---|---|
| **{API_NAME} / `Helpdesk.Use`** | Delegated, to an API in the customer's own tenant and subscription | Lets the browser send the signed-in user's question to the customer's AI service, which needs to know who is asking so that it uses only articles this person may open | No AI. The assistant offers knowledge search and tickets | Any SharePoint Framework code in the tenant could ask questions as the current user, within that person's rights and limits. No access to tickets | Application Administrator |

**Paste text for `Helpdesk.Use`:**
> The solution calls an API that the customer installs in its own Azure subscription. The scope is delegated and is the only one the API exposes to users. The API identifies the user from the token and answers only from the article text that the app sends with the question; the app reads this text with the user's own SharePoint rights. The API has no permission on SharePoint and cannot read tickets. The registration belongs to the publisher and is added to the customer's tenant with the approval. Until then it stays pending and the solution works without AI.

**To be decided before a submission.** The package has two more requests, both valid for the whole organization:

| Permission | Why | Without it | Risk in a review |
|---|---|---|---|
| Microsoft Graph / `Mail.Send` (D12) | E-mail as the person who acts | Messages in the app only | Broad |
| Azure Resource Manager / `user_impersonation` (D39) | Creates and updates the customer's own AI resources from the setup window, as the signed-in administrator. Only site owners see the window; the approval can be withdrawn after the setup | The AI cannot be installed or updated from the app; the helpdesk works | High: Microsoft offers no narrower version, and every SharePoint Framework app of the tenant could use it as the person who has the page open. The first Azure assessment advised against it for the marketplace |

**Paste text for `Mail.Send`:**
> Sends e-mail about a ticket (received, assigned, answered, resolved, closed) from the mailbox of the person whose action caused it. The permission is delegated; the app cannot read mail. Recipients are only the people of the ticket. If the request is not approved or an administrator switches e-mail off, messages appear in the app only.

**Paste text for Azure Resource Manager:**
> Used only in the setup window for administrators, after a click, to create or update the optional AI service in the customer's own subscription. The permission is delegated: Azure allows only what the signed-in administrator may do. The template is compared with a signed release list before it is sent. The approval can be withdrawn after the setup; the helpdesk and the AI continue to work

**No other request.** No directory, site or file permission. Roles come from the user's own SharePoint rights.

## 2. Used outside the package, only for optional AI

| Permission | Where | Why | Limit |
|---|---|---|---|
| Azure roles for the managed identity | Resource group | The service uses its model, storage and logs without keys | Only these resources |
| Azure rights of the person who installs | Customer's subscription | Creates the listed resources | Used by the app only after a click on "Create in Azure" or "Install the update" |

Since 2.0.0 the AI service has no permission on SharePoint or Microsoft Graph. The browser sends the text of articles that the person can open.

## 3. Rights in SharePoint

The app works with the rights of the signed-in user. Setup runs only for a site owner, after a list of planned changes and a click. It creates lists, libraries, three groups and own permission levels on that site only. 

## 4. Cryptography (policy 1100.6)

"You must provide details on the offer submission form if your app calls, supports, contains, or uses cryptography" [POL].

> The solution contains no cryptographic algorithm of its own. It uses HTTPS (TLS) of the browser and of Microsoft services, tokens issued by Microsoft Entra ID, and the browser's Web Crypto functions to compare SHA-256 values and check the digital signature of our release information. The optional service in the customer's Azure subscription checks the signatures of Entra tokens with a maintained library and uses the encryption of the Azure services. The solution offers no encryption function to users.

*To confirm before submission:* tl for the browser part, sr for the backend part. Whether an export classification is needed is a legal question (Unverified).
