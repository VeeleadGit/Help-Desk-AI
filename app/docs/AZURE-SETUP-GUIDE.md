# Azure setup guide: the optional AI assistant (version 2.0.0)

The app installs the AI part into **your own** Azure subscription. Nobody copies a code, runs a script or fills in a form in the Azure portal. The helpdesk works fully without the assistant. Installation of the app itself: [ADMIN-GUIDE.md](ADMIN-GUIDE.md).

> **Not proven yet.** The steps were tested with a simulated Azure, not in a real subscription. A test build installs only from the address and with the signing key that it was built with.

## 1. What you get

An assistant that answers from published articles of the helpdesk and from the libraries under **Knowledge sources**, and names its sources. It uses only documents that the person who asks can open.

```text
Helpdesk page --(1) finds the articles as the signed-in person--> SharePoint
Helpdesk page --(2) question and matching text--> function app in your subscription --> AI model
```

| Created in one resource group | Purpose |
|---|---|
| Function app with a managed identity | The backend. It has no password or key and no access to SharePoint |
| Microsoft Foundry resource with one model | Writes the answers |
| Storage account | Program code, state, counters. No articles, no questions |
| Log Analytics and Application Insights | Technical logs without questions, answers or names |
| Budget, alerts, lock | Only if you choose them |

## 2. Before you start

| Need | Who |
|---|---|
| Owner of the helpdesk site | Opens the setup window and starts the installation |
| Owner of the Azure subscription, or Contributor and User Access Administrator, **in the same tenant** | The same person, because the app works with that person's rights |
| Global Administrator, or a person who may approve API access | Step 2, can be somebody else |

**Cost.** Microsoft bills the resources to you. There is no reliable estimate yet; use the [Azure pricing calculator](https://azure.microsoft.com/pricing/calculator/). Only the question limit stops the use of AI. A budget sends an e-mail; it does not stop spending.

**Approvals for the whole organization.** Both approvals count for every SharePoint Framework app of your tenant, always with the rights of the person who has the page open.

| Request | Purpose | After the setup |
|---|---|---|
| Helpdesk Hub AI API, `Helpdesk.Use` | Sends questions to the assistant | Must stay |
| Azure Resource Manager, `user_impersonation` (also shown as "Windows Azure Service Management API") | Creates and updates the resources | Can be withdrawn; needed again for updates |

**Limits.** One helpdesk site per organization. No guests. English only. Public Azure cloud only.

## 3. Install

Admin view > **AI assistant** > **Set up the assistant**. You can close the window at any time and continue later.

1. **Costs and data.** Read the notice, tick **I accept the cost and data notice**, then **Accept and continue**.
2. **Approval.** Follow the link to the SharePoint admin center, approve the two requests, come back and select **Check the approvals**.
3. **Create in Azure.** Fill in the form and select **Create in Azure**. This starts resources that cost money.

   | Field | Advice |
   |---|---|
   | Azure subscription, Resource group | A new group that holds nothing else |
   | Processing area | Where the AI model may process text. A data protection decision, so nothing is chosen in advance |
   | Azure region | Place of the resources |
   | Questions per month, at most | A ceiling. In the app you can choose less |
   | Monthly budget, E-mail address for alerts | Use a mailbox that somebody reads |
   | Protect against accidental deletion | Yes for real use, No for a test |

   The app checks the signature of the files, starts the Bicep template and follows it. After about 5 to 15 minutes it writes the addresses to the list `HD_AppSettings` by itself.
4. **Verify and start.** Select **Verify connection**, **Save connection**, then choose who may use AI and **Apply**. Start with **Administrators** and ask at least ten real questions.

The person who installs is AI administrator. Another site owner selects **Verify connection** and then **Make me AI administrator**.

## 4. Knowledge

Put Word (.docx), HTML or text files into the libraries under **Knowledge sources**. PDF files are not read. There is nothing to load: SharePoint finds a new document by itself, usually after some minutes.

## 5. Operation

| Task | Where |
|---|---|
| Usage and limits | **AI assistant** > **Show usage and limits**. Days and months are counted in UTC |
| Hide the assistant at once | **Pause for all users** |
| Block every question for certain | **Off**, then **Apply** |
| Update | Tab **Azure** > **Check for updates** > **Install version ...**. Settings and limits stay |

## 6. Remove

1. **Disconnect** in the app. The Azure resources stay and keep costing money until step 2.
2. In Azure, delete the lock (if chosen), then the resource group.
3. Withdraw the two approvals in the SharePoint admin center under **API access**.

A deleted AI resource blocks its name for 48 hours. To install again earlier, use another resource group name.

## 7. Problems

**Verify connection** names the part, the meaning and who can help.

| Sign | What to do |
|---|---|
| "The request is not approved" | Step 2: approve it, wait a few minutes, check again |
| No subscription in the list | The signed-in person has no rights in a subscription of this tenant |
| Azure refuses the installation | The window shows Azure's message. Often: the role is missing, or the model has no quota in this region |
| The window was closed | Open it again; the app continues with the running installation |
| "The address does not answer" | A new function app can need some minutes. A company firewall can also block it |
| Existing installation after "Disconnect" | Step 3: **Use the existing installation** |
