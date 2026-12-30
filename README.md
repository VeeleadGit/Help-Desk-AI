# Helpdesk Hub

An IT helpdesk for SharePoint, with an optional AI assistant that runs in your own Azure subscription.

## Set up the AI assistant in Azure

[![Deploy to Azure](https://aka.ms/deploytoazurebutton)](https://portal.azure.com/#create/Microsoft.Template/uri/https%3A%2F%2Fraw.githubusercontent.com%2FVeeleadGit%2FHelp-Desk-AI%2Fmain%2Fazure%2Finfra%2Fgenerated%2Fazuredeploy.direct.json)

The button opens the Azure portal with the Bicep template already loaded.

1. Sign in with an account that has the role **Owner** in the subscription.
2. Select **Create new** for the resource group and enter a name, for example `rg-helpdesk-ai`.
3. Fill in the form:

   | Field | Enter |
   |---|---|
   | Region | Region of the resource group only |
   | Share Point Address | Address of your SharePoint, for example `https://contoso.sharepoint.com` |
   | Ai Services Region | Where the services run. Questions are processed only inside the zone of this region (Asia Pacific, EU or US) |
   | Questions Per Month | Limit for the use of the AI model |
   | Alert Email, Monthly Budget | Optional. The budget sends an e-mail; it does not stop spending |
   | Protect From Deletion | `true` adds a lock against accidental deletion |

4. Select **Review + create**, then **Create**. Microsoft charges for the services from then on.
5. In the helpdesk (version 2.2.3 or later), open **Admin > AI assistant**, start the setup and select **Use the existing installation** in step 3. The app reads the addresses from Azure and saves them by itself.

Step 5 needs the approvals for `Helpdesk.Use` and Azure Resource Manager in the SharePoint admin center (**Advanced > API access**). The application registration behind `Helpdesk.Use` accepts only its own organization at present, so other organizations cannot use the assistant yet.

The app can also create the same services itself: **Admin > AI assistant > Create in Azure**.

## Folders

| Folder | Content |
|---|---|
| `app` | The SharePoint app |
| `azure` | The AI backend and the Bicep templates |
| `demo` | The local demo |
| `deployment` | Current package and installation guide |
| `docs` | User manual, technical design, security review |
| `design`, `handover`, `marketplace` | Design notes, project status, Marketplace texts |
