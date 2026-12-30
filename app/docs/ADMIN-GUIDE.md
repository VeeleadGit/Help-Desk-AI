# Administrator guide

For SharePoint administrators, owners of the helpdesk site, and supervisors who maintain the settings. Daily work: [USER-GUIDE.md](USER-GUIDE.md). The optional AI: [AZURE-SETUP-GUIDE.md](AZURE-SETUP-GUIDE.md). Lists, columns and permissions: [SCHEMA.md](SCHEMA.md).

**How to read it.** Names of buttons, pages and messages are in bold, as they appear on the screen. "Helpdesk Hub" is a working name. Written from the finished code on 26 December 2026.

> **Not proven yet.** The app has never run in a real Microsoft 365 organization. Whether SharePoint's "own items" setting also protects attached files, search and export is open (test L6). **Use no real data before this test has passed.** Remove this box when the test report exists.

## 1. Who you need

| Task | Role | When |
|---|---|---|
| Add the app | SharePoint Administrator | Once |
| Create site and page, run the setup, repair | Owner of the helpdesk site (Full Control) | Once, then after updates |
| Categories, agents, times, texts | Supervisor of the helpdesk | From time to time |
| Connect AI (optional) | See the Azure guide | Later |

The helpdesk works completely without Azure.

## 2. Add the app

1. In the SharePoint admin center, open **More features**, then **Open** under **Apps** [1].
2. Choose **SharePoint Store**, find the app and select **Add to Apps site**. For a package that you received as a `.sppkg` file, use **Upload** instead.
3. Select **Enable this app and add it to all sites**, so that owners need no extra step on their site.
4. Microsoft then points to a permission request. **Do not approve or reject it now.** These requests wait under **API access**:

| Request | What to do |
|---|---|
| "Helpdesk Hub AI API", `Helpdesk.Use` | Leave it pending. The API exists only after the Azure installation. A rejected request disappears from the page [2] |
| "Microsoft Graph", `Mail.Send` | Approve it to send e-mail; the app then sends as the person who acts. The approval counts for every SharePoint Framework app of the organization. Without it the app works and sends no e-mail |
| "Azure Resource Manager" (SharePoint can also show "Windows Azure Service Management API" or its ID `797f4846-ba00-4fd7-ba43-dac1f8f63013`), `user_impersonation` | Only for the setup of the AI assistant. Leave it pending until then. With it the app reads the result of the Azure installation by itself. The approval counts for every SharePoint Framework app of the organization, with the Azure rights of the person who has the page open; withdraw it after the setup |

**E-mail** can be switched off, and tested, under **Configuration**, section **Notifications**.

**App settings.** The setup creates the list `HD_AppSettings`, which only owners of the site can open. It holds the address of the Azure backend (`FunctionAppUrl`), the endpoints and the address of the release files. After a change of `FunctionAppUrl`, an owner opens the app once so that all users get the new address.

**Error log.** The setup creates the list `HD_ErrorLog`. When the app fails (unexpected error, access denied, not configured), it saves the message, the page, the app version, the browser and a **screenshot of the app** as an attachment. Site owners see all entries under **Admin** > **Error log**; everybody else can open only their own entries. The screenshot shows only the app, not other windows, but **it can contain ticket data**: tell your users, and delete entries in the list when they are no longer needed. Text typed into forms is left out. Repeated errors are saved once in 10 minutes. Browsers such as Safari may save the entry without a picture.

**Teams.** To offer the app as a tab, select it on the **Manage apps** page and choose **Add to Teams** [1]. There is no personal app in Teams, because it offers no settings and could not find its site.

## 3. Prepare the site

1. **Use a site for the helpdesk only.** The setup gives everybody who uses the helpdesk the right to read this site. Pages and files on it that have no permissions of their own become readable too.
2. Prefer a site without a parent site. Permission levels belong to the top site; on a site below another one you may lack the right to create them.
3. Check the time zone in the regional settings of the site. Due dates are calculated in it. If it is not supported, the app uses UTC and says so.
4. Create a page and add the web part "Helpdesk Hub" (group "Advanced"). A full-page layout is supported.
5. Lists of an earlier helpdesk on the site stop the setup before any change. They could show old internal notes to requesters. Use a new site; existing data is not converted.

**Data on another site.** In the settings of the web part, enter the address under **Site that holds the helpdesk data**. Leave it empty to use the site of the page. A Teams tab runs on the site of its team, so a tab nearly always needs this setting. Only sites in your own SharePoint are accepted.

## 4. Run the setup

Open the page as an owner of the site. **Set up the helpdesk** appears by itself. Everybody else reads **The helpdesk is not ready yet**.

1. Read **What setup does**: 18 lists and libraries whose names start with `HD_`, three SharePoint groups, and 6 permission levels whose names start with "Helpdesk".
2. Answer **Who may create tickets?** There is no answer in advance, because it opens the site:

   | Answer | Effect |
   |---|---|
   | **Everybody in the organization, without guests** | All employees can create tickets **and read everything on this site that has no permissions of its own** |
   | **Only people and groups that I add to HD-Requesters in SharePoint** | You add people or Entra groups afterwards |

3. Choose **Supervisors** and **Agents** (up to 50 each). You become a supervisor yourself.
4. Keep **Add first categories and settings** on, unless you want to start empty. It adds five categories, working time from Monday to Friday, 9 to 18, and usual due dates.
5. Select **Start setup** and keep the window open. It can take several minutes. If it is interrupted, start it again: it continues where it stopped. It never deletes lists, columns or entries.
6. When you read **The helpdesk is ready.**, select **Open the helpdesk**.

If steps fail, the page names each step, the advice and SharePoint's own message. What was created stays; select **Try again**. Until the setup is complete, the helpdesk stays closed for everybody.

**The app opens in the view of the highest role**, or in the view you used last. Choose the view at the top with **View as**. Configuration and setup are in the supervisor view.

## 5. People and roles

The app reads roles from the permissions on its lists. Normally these come from three groups:

| SharePoint group | Role |
|---|---|
| `HD-Requesters` | Requester |
| `HD-Agents` | Requester and agent |
| `HD-Supervisors` | Requester, agent and supervisor |

Owners of the site always have all roles, because they have full control.

| Task | How |
|---|---|
| Add an agent | **Setup and health**, section **People**: this adds the person to the group **and** to the list of agents. Then map the person to a category (section 6.2) |
| Add an agent through **Configuration** | This fills the list only. The group membership is missing until an owner adds it; the table shows **Not a direct member** |
| Add an Entra group, or remove somebody | **Open the groups of this site**, then the group in SharePoint. Members of Entra groups should receive their role the same way (to be confirmed, L6). Agents who receive tickets still need a row under **Configuration**, **Agents** |
| Open the helpdesk for everybody later | **Setup and health**, **Let everybody in the organization create tickets** |
| An agent leaves | Hand over the open tickets, remove the person from the categories, set the agent to inactive, then remove the person from the group |

A changed membership takes effect when the person opens the app again. Supervisors who are not owners do not see **AI and Azure** or **Setup and health**.

## 6. Configuration

Supervisor view, **Configuration**. Every change is written to the audit log with the old and the new value. Tabs with **Save** also have **Undo changes**. If somebody else saved meanwhile, your save is refused: **Load the saved values**, then change again. Two saves within the same second can still overwrite each other.

### 6.1 Categories

**Add category**, then **Add sub-category**. The order in the table is the order that people see. **Keywords** is only a note for supervisors. A category that a ticket, article or sub-category uses cannot be deleted; switch off **People can choose this category**. Existing tickets keep it.

### 6.2 Agents

**Agents** lists the people who can receive tickets, with **Availability** and **Maximum of open tickets**. Busy and unavailable people get no new tickets automatically; open tickets stay with them. The maximum only causes a warning when somebody assigns by hand.

**Who receives new tickets** connects agents to categories. New tickets go to the available agents of the category in turn. An agent with chosen sub-categories receives only those, and for these sub-categories only such agents are used.

Remove an agent from all categories before you delete the entry.

### 6.3 Assignment

| Setting | Standard |
|---|---|
| **Assign new tickets automatically** | On. When off, every new ticket waits in the list **Without an agent** |
| **Usual maximum of open tickets for one agent** | 15 |
| **When the category has no available agent** | **Leave the ticket without an agent and tell supervisors and agents**. Other choices: any available agent in turn, or named supervisors in turn |

The number of the ticket decides whose turn it is. The number of open tickets is not compared.

### 6.4 Due dates and working time

| Setting | Standard |
|---|---|
| Working time | Monday to Friday, 9:00 to 18:00, no holidays |
| Due dates in working days | Critical 1, High 2, Medium 3, Low 5 |
| Requesters may escalate | Critical and High |
| **New due date after an escalation, in working days** | 1 |
| **Show tickets that have waited too long** | On: first reminder after 24 hours, second after 72, may be closed after 120. These are clock hours, not working hours |

Enter the public holidays of the year first: **Add several days** takes a list such as 2027-01-01. A change does not move due dates that tickets already have.

### 6.5 Notifications

Switch each event on or off in the column **On**. For events that staff see, you can also change the text: use the placeholders that the window offers; **Preview** shows an example. Events that only requesters see have a fixed text. **Save** stores the whole page.

### 6.6 Merging, name and logo

- **Merging:** on or off, and the largest group (standard 10, the main ticket included).
- **Files in the chat:** employees can attach up to 3 pictures, Word documents or text files to a question (2 MB each, 4 MB together). The files are sent to the AI service in your own Azure subscription and are not stored by the assistant. This needs the Azure part in version 1.1.0 or later; with an older one, the button does not appear.
- **Name and logo:** name of the helpdesk, logo and name of the assistant. The logo must lie in your own SharePoint, where all employees can open it.

## 7. E-mail

The app sends e-mail through Microsoft Graph from the mailbox of the person who acts, once `Mail.Send` is approved (see section 2). Without the approval people are told in the app: by the bell, and on the page of their ticket.

Each e-mail shows the ticket number, title, status, priority, requester and assignee. The ticket number and the button **Open ticket** lead directly to that ticket in the app, in the role the message is meant for. A person without access to the ticket sees "Ticket not available".

## 8. Setup and health

For owners in the supervisor view. The page compares lists, columns, indexes, groups and permissions with the plan.

| Message | Action |
|---|---|
| **All lists, columns and permissions are valid.** | None |
| Differences without the mark **Security** | Select **Repair** |
| Differences with the mark **Security** | People may see or change more than they should. **Repair** today, then find out who changed it |
| **Update required** | After an update of the app: **Update data structure** |
| A column has another type | It is never changed, because its content could be lost. Rename or remove it in SharePoint, then repair again |

A repair adds missing parts and sets list settings and permissions back. **It removes every other permission that somebody gave on these lists.** Tickets, articles, settings and group members stay. The access of the AI backend to the knowledge library stays too.

**Run a check** after the setup, after each update, and once a month. Do not change columns or permissions of `HD_` lists by hand.

## 9. First articles

Requesters and the AI see only published HTML and Word (.docx) articles. To bring in existing Word files:

1. Remove names and other personal data in Word.
2. Upload the `.docx` files to the library `HD_KnowledgeDocuments`. Up to 10 MB each.
3. In the supervisor view, open **Manage articles**, **Drafts**. The files appear there. Open each one and set title and category.
4. Select them, then **Publish selected**. The app names articles in which it found names, e-mail addresses or phone numbers.

PDF files cannot be shown in the app and are not used by the AI.

## 10. Updates, backup, removal

**Update.** An administrator of the app catalog selects the app and chooses **Upgrade Store App** [3]. For a package file, upload the new file. Then an owner opens the helpdesk; if a notice appears, select **Open Setup** and **Update data structure**. The helpdesk keeps working until then.

**Backup.** All helpdesk data is in the SharePoint site, so your normal backup of SharePoint covers it. The app has no backup function. Deleted items go to the recycle bin of the site for a limited time. **Export to CSV** is for evaluation, not for a restore.

**Keep data only as long as you need it.** The app does not delete old tickets. Decide on a retention period and follow it in SharePoint.

**Remove**, in this order:

1. If AI is connected, first follow section 11 of the Azure guide.
2. Remove the app on the **Manage apps** page. Existing pages with the app then stop working [1].
3. Export what you must keep, then delete the site.

Removing the app deletes no lists, no approvals and no Azure resources.

## 11. Problems

| What you see | Cause and solution |
|---|---|
| **The helpdesk is not ready yet** | The setup has not run, or you are not an owner of the site that holds the data |
| **This site already has the lists of another helpdesk** | Use a new site |
| **SharePoint refused this step.** | You need Full Control. If you have it, a policy of your organization may block changes |
| **The helpdesk is not ready yet** or **Set up the helpdesk** in a Teams tab, although the helpdesk works in SharePoint | The tab looks at the site of the team. Set **Site that holds the helpdesk data**. Do not run the setup there |
| **You do not have access to this helpdesk yet** | The person is in none of the three groups |
| New tickets have no agent | Automatic assignment is off, the category has no available agent, or nobody of the staff has opened the app since then |
| No alert about a due date | Alerts are sent only while an agent or supervisor has the app open |
| **Some settings could not be read** | Standard values are in use. Open the tab, check, and select **Save** |
| **SharePoint is busy.** | Microsoft limits the number of requests. Wait a few minutes |

For support, send the version from the bottom of the page and the text after **Reference:**. Never send codes, tickets or pictures with personal data.

## 12. What this release does not do

The setup page shows these points word for word under **Known limitations**.

1. SLA alerts are generated only while an agent or supervisor has the app open.
2. New replies appear within 60 seconds.
3. The AI uses HTML and Word (.docx) articles from the helpdesk's own library. It does not read PDF files, attachments, tickets or other sites.
4. One helpdesk site per organization can be connected to AI.
5. The interface and the AI instructions are in English. Only the public Azure cloud is supported.
6. Guests can use the helpdesk if invited, but not the AI.
7. The model may process text outside the chosen Azure region, within the selected zone, or anywhere if "Global" is selected. Processing in one single country is not supported.
8. Installations of earlier versions are not converted automatically.

Also know: requesters can change fields of their own ticket directly in SharePoint. The ticket page then warns the staff. The audit log is written by browsers and is not proof against changes made directly in SharePoint.

## 13. What is verified

| Statement | Basis |
|---|---|
| Labels, standard values, setup steps, permissions | **Confirmed** in the code on 26 December 2026; menus and the first setup also in the local demo |
| Names in the SharePoint admin center and app catalog; roles for API approval | **Confirmed** in Microsoft's pages [1] to [3] on 26 December 2026; not seen in a live tenant |
| Setup, repair, permissions and update in a real tenant; time needed; Teams tab | **Unverified** |

Sources: [1] <https://learn.microsoft.com/en-us/sharepoint/use-app-catalog> · [2] <https://learn.microsoft.com/en-us/sharepoint/api-access> · [3] <https://learn.microsoft.com/en-us/sharepoint/dev/spfx/publish-to-marketplace-after-publishing>
