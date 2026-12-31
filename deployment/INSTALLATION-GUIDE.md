# Install Helpdesk Hub in a Microsoft 365 environment

Package: `HelpdeskHub-3.1.1.sppkg`

## 1. What the environment needs

| Item | Requirement | Needed for |
|---|---|---|
| Microsoft 365 with SharePoint Online | A tenant app catalog (SharePoint admin center > More features > Apps) | Always |
| SharePoint Administrator | Uploads the package | Always |
| Site owner | Runs the setup. Every owner of the site is an administrator of the helpdesk | Always |
| One new, empty communication site | Only for the helpdesk, not the intranet: everybody who uses the helpdesk can read this site | Always |
| Global Administrator | Approves permissions under API access | E-mail only |

Nothing has to be installed on a server or a PC. No password and no API key is needed.

## 2. Install

1. SharePoint admin center > **More features** > **Apps** > **Open** > **Upload** the package.
2. Choose **Only enable this app** > **Enable app**.
3. On the helpdesk site: **Site contents** > **New** > **App** > **Helpdesk Hub**.
4. **New** > **Page** > add the web part **Helpdesk Hub** > **Publish**.
5. Open the page as site owner > **Start setup** > choose supervisors, agents and employees > **Set up application**. Keep the window open until it is finished.

## 3. Settings of the environment

| Setting | Where |
|---|---|
| Time zone | SharePoint: Site settings > Regional settings |
| Categories, agents, business hours, holidays, SLA | App: Supervisor > Configuration |
| Users and roles | App: Admin > Users and roles |
| Name, logo, colours, notifications | App: Admin > Branding |
| Page without the title area of SharePoint (recommended, opens faster) | PowerShell with PnP: `Set-PnPPage -Identity "<page name>" -LayoutType SingleWebPartAppPage`, then publish the page |
| Home page of the site (optional) | SharePoint: Pages > the helpdesk page > Make homepage |
| E-mail (optional) | SharePoint admin center > Advanced > API access: approve **Microsoft Graph, Mail.Send** |

An approval under API access counts for every SharePoint Framework app of the organization. Leave requests that you do not need **pending**.

## 4. What the setup creates (you create nothing by hand)

| Kind | Items |
|---|---|
| Lists | HD_Tickets, HD_TicketLinks, HD_TicketComments, HD_TicketNotes, HD_AuditLog, HD_Notification, HD_UserState, HD_Categories, HD_SubCategories, HD_Agents, HD_SystemConfig, **HD_EmailLog** (one row for each e-mail with the flag "E-mail sent"), **HD_ErrorLog** (errors with a screenshot) |
| Document libraries | HD_KnowledgeDocuments (published articles), HD_KnowledgeArchive (drafts and old) |
| SharePoint groups | HD-Requesters (employees), HD-Agents, HD-Supervisors. Admins are the existing site owners |
| Permission levels | 5, all beginning with "Helpdesk" |

**Update from an older version:** upload the new package with the same file name as the installed one, open the page as site owner, select **Open "System health"** in the notice and run **Repair**. It tightens the permissions; tickets and settings stay.

**Update from 2.3.0 or older, which had an AI assistant:** the assistant disappears. The lists HD_AIConnection, HD_AppSettings and HD_AIResolutionLog stay on the site but are not used; a site owner can delete them. In the SharePoint admin center > Advanced > API access, **Helpdesk.Use** and **Azure Resource Manager** are no longer needed by this app and can be removed if no other app uses them. Services in Azure are not deleted by the update.

**Full window:** the app covers the SharePoint menus. The button beside the bell shows them again, for example to edit the page. To switch it off for everybody: edit the page > settings of the web part > **Fill the whole window**.

## 5. Roles

| Role in the app | Who | Where it is kept |
|---|---|---|
| Employee | SharePoint group **HD-Requesters** | Admin > Users and roles, or the group itself |
| Agent | SharePoint group **HD-Agents**, plus an entry in the list **HD_Agents** | Users and roles, and Configuration > Agents |
| Supervisor | SharePoint group **HD-Supervisors** | Users and roles |
| Admin | Owners of the site | SharePoint: Settings > Site permissions |

The role switch shows a role and every role below it. An owner of the site sees all four.
