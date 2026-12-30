# User guide

For employees who create tickets, for agents who work on them, and for supervisors. Setup and configuration: [ADMIN-GUIDE.md](ADMIN-GUIDE.md). Azure and AI: [AZURE-SETUP-GUIDE.md](AZURE-SETUP-GUIDE.md).

**How to read it.** Names of buttons, pages and messages are in bold, as they appear on the screen. "Helpdesk Hub" is a working name; your organization can show another one. The interface is in English. This guide was written from the finished screens' code on 26 December 2026. The app has not yet run in a real Microsoft 365 organization.

## 1. Open the helpdesk

Open the SharePoint page or the Teams tab that your organization gave you. Your role decides what you see:

| Role | Can do | Menu |
|---|---|---|
| **Requester** | Create and follow own tickets, read articles, ask the assistant | **Home**, **My tickets**, **Knowledge base** |
| **Agent** | Work on tickets, write articles | **Dashboard**, **Tickets**, **Knowledge base**, **Manage articles**, **My reports** |
| **Supervisor** | Manage the team, articles and settings | **Dashboard**, **Tickets**, **Knowledge base**, **Manage articles**, **Agent performance**, **Due dates**, **Analytics**, **Agent reports**, **Audit log**, **Configuration** |

If you have more than one role, choose it at the top with **View as**. Next time the app opens in the role you used last. Supervisors who also own the site see two more entries: **AI and Azure** and **Setup and health**.

| Message | What to do |
|---|---|
| **You do not have access to this helpdesk yet** | Ask the person who runs the helpdesk, or the owner of the site, to add you. Then select **Check again** |
| **The helpdesk is not ready yet** | An owner of the site has to run the setup first |
| **Leave without saving?** | You typed something that is not saved. **Stay** keeps it |

**In the header of every page:** search for tickets and articles, the **Assistant** and the bell for notifications. Search finds a ticket by its number (such as HD-12) or by words. Requesters find only their own tickets.

**Keyboard:** all functions are built for use without a mouse. Press Tab at the start of the page and select **Skip to content** to pass the menu. On a narrow screen, **Open menu** shows the menu.

## 2. For requesters

### 2.1 Create a ticket

1. Select **New ticket**.
2. Fill in **What do you need?**, **Subject**, **Description**, **Category**, **Sub-category** (if the category has any) and **Priority**. Never write passwords.
3. Choose the priority by its effect on your work:

   | Priority | Meaning |
   |---|---|
   | **Critical** | Many people cannot work. |
   | **High** | I cannot work. |
   | **Medium** | I can work, but with difficulty. |
   | **Low** | A small problem or a question. |

4. Add files if they help: up to 5, at most 5 MB each (pdf, png, jpg, jpeg, gif, doc, docx, xls, xlsx, csv, txt, log).
5. Select **Send ticket**. You receive a number such as HD-12.

If sending fails, your text stays in the form. If only a file fails, the ticket exists already: use **Upload the missing files again** and do not create a second ticket. Text that you did not send is offered again when you come back; files must be added again.

### 2.2 Follow your tickets

**My tickets** lists everything you sent. Filter by **Status**, **Priority**, **Created**, **Created with** or **Only pinned**. The pin keeps a ticket at the top.

| Status | Meaning |
|---|---|
| **New** | Received, or opened again |
| **Assigned**, **In progress** | An agent has it |
| **Waiting for reply** | We need your answer. The clock is stopped until you reply |
| **Escalated** | Treated as urgent |
| **Resolved** | There is a solution. Please check it |
| **Closed** | Finished |
| **Merged** | Finished together with another ticket about the same problem |

Open a ticket to read the solution, reply under **Write** with **Send reply**, or open **Files**. New replies appear within about 60 seconds.

### 2.3 When the ticket is resolved

- **It works:** select **Yes, it is solved**, give a rating if you like, then **Close ticket**.
- **It does not work:** select **Reopen** within 48 hours and say what is wrong. After that, create a new ticket.
- You can rate later with **Rate our help** or **Change my rating**.

**Escalate** tells the agent and the supervisors at once that a problem is urgent. You see the button only for priorities that your organization allows.

### 2.4 Tickets that somebody else created for you

If you called the helpdesk, an agent may create the ticket and send you a link. Open it and select **Confirm**. The ticket then appears under **My tickets** as soon as the helpdesk has processed your confirmation. Until you confirm, you cannot see the replies.

If several people report the same problem, the helpdesk may link the tickets. You keep your own ticket and see every new answer there. You do not see who else is affected.

### 2.5 Read articles

**Knowledge base** shows approved articles. Search, or filter by **Category** and **Sub-category**. **May be outdated** marks articles published more than 6 months ago. If an article does not help, select **Create a ticket** at its end.

## 3. The assistant

Select **Assistant** at the top (your organization may have chosen another name). What you see depends on the settings:

| Line in the panel | Meaning |
|---|---|
| **AI assistant** | AI answers from approved articles that you may open |
| **Article search** | No AI. You see matching articles |

**Before the first question** a notice says what is sent, where Microsoft may process it, and whether questions are stored under your name. Choose **I understand** or **Search articles without AI**. You can read it again with **About this assistant**.

**Ask.** Describe the problem in your own words and select **Ask**. A question needs at least 3 characters. Do not enter passwords or health data.

**Check.** Every answer is marked **Written by AI** and lists its **Sources**. AI can be wrong: open the source before you act.

| After an answer | Effect |
|---|---|
| **Yes, solved** | Counts as solved without a ticket |
| **No, it did not help** | You may choose a reason. This shows which articles need work |
| **Report this answer** | For harmful, offensive or dangerous content. The supervisors of your helpdesk get a message |
| **Create ticket** | Always available. The conversation fills in the ticket form; check it before you send it |

| Message | Meaning |
|---|---|
| **No answer in the articles** | No approved article fits. Use other words or create a ticket |
| **I cannot answer this question** | A safety filter stopped it |
| **You have used all your AI questions for today.** | Your daily limit. Article search and tickets still work |
| **Sign in to use the assistant** | Your organization asks for another sign-in. Your question is kept |

The assistant reads only published HTML and Word (.docx) articles of this helpdesk. It does not read tickets, PDF files or other sites. Guests cannot use the AI.

## 4. For agents

### 4.1 Start of the day

**Dashboard** shows **My open tickets**, **Finished this week**, **Overdue** and **Without an agent in my categories**. Below, **Overdue or due soon** lists what needs you first.

**Tickets** has these lists: **My tickets**, **Without an agent**, **Other agents**, **My finished tickets**, **Linked** and **Spam**. Use **Filters**, **Export to CSV** or **Print or save as PDF**. An export holds at most 20,000 tickets, a print-out 1,000.

| Due mark | Meaning |
|---|---|
| **On time** | Less than 75% of the working time is used |
| **Due soon** | 75% or more is used |
| **Overdue** | The due date has passed |
| **Clock paused** | The ticket waits for the requester. The due date moves by that time |
| **No due date** | No due date is stored for this ticket |

### 4.2 Work on a ticket

| Task | How |
|---|---|
| Take a ticket | **Take** in the list or **Take this ticket**. Category and sub-category must be set. A reply to a ticket without an agent takes it over too |
| Answer | Under **Write**, choose **Reply to the requester**. **Status after sending** changes the status in the same step |
| Write to colleagues | Choose **Internal note**, then **Save internal note**. Requesters never see notes or files on them |
| Ask the requester something | Reply with the status **Waiting for reply**. The clock stops |
| Finish | **Resolve** and describe the solution; the requester reads it. **Create an article draft from this solution** saves work for the next time |
| Give it to a colleague | **Reassign**, for your own tickets. A warning appears if the person is busy or has reached the maximum. An escalated ticket stays escalated, and a ticket that waits for an answer keeps waiting |
| Put it back | **More actions**, **Unassign**. It is not assigned automatically again |
| Change category or priority | **More actions**, **Edit priority and category**. A new priority gives a new due date. With another category the ticket goes back to the queue |
| Make it urgent | **More actions**, **Escalate**. The agent and all supervisors are told, and there is a new due date |
| Remove spam | **More actions**, **Mark as spam**. In the list **Spam**, **Not spam** brings it back |

Read the names above the button before you send: a reply on a main ticket goes to every linked requester. A file under **Files** is visible to the requester; for internal files use an internal note. The mark **Not part of this ticket** means that a stranger wrote this entry: do not act on it without checking.

If somebody else changed the ticket meanwhile, your step is refused and the page shows the new values. Two replies written at the same time are both kept.

### 4.3 Several tickets at once

Select rows in a list. The bar offers **Change status**, **Change priority**, **Resolve**, **Assign** and **Merge**, depending on the list. Tickets that could not be changed are named with the reason and stay selected.

**Hand over my tickets** gives all your open tickets to one colleague, for example before a holiday.

### 4.4 Merge tickets about the same problem

1. Open a ticket and select **More actions**, **Merge**, or select several tickets in the list.
2. Add tickets under **Find tickets to add**.
3. Choose the **Main ticket** and give a reason of at least 10 characters.
4. Select **Merge**. **A merge cannot be undone.**

From then on you work on the main ticket only. The other tickets follow its status. Earlier replies, notes and files are copied into internal notes. Resolved tickets must be reopened first.

### 4.5 Ticket for somebody else

1. Select **New ticket** and choose **For whom is this ticket?** and **How did the request reach you?**.
2. After sending, select **Copy the link** and send it to the person, for example in Teams.

You can start at once. The person sees the ticket and your replies only after confirming. **Linked tickets** shows **Not confirmed yet** until then.

### 4.6 Write articles

1. **Manage articles**, **New article**.
2. **Write the text here**, or **Use a Word document (.docx)**. You can attach up to 5 Word files of 10 MB each for download.
3. Remove names, e-mail addresses and phone numbers. The app lists what it finds, but it does not find everything.
4. **Save draft** or **Save and submit for approval**. A supervisor publishes.

An article that comes back carries the mark **Returned** and the reason. To correct a colleague's article, use **Propose a change**; the published version stays online until a supervisor approves the new one.

**My reports** shows your numbers and the latest feedback.

## 5. For supervisors

You can do everything an agent can, and also assign any open ticket to any agent and close resolved tickets.

| Page | Use |
|---|---|
| **Dashboard** | Open, overdue and escalated tickets, workload of the team, articles to approve. Choose a period and a category |
| **Tickets** | Lists **Assigned**, **Without an agent**, **Overdue**, **All open**, **Finished**, **Linked**, **Spam** |
| **Due dates** | What is overdue or due soon, and tickets that wait for the requester |
| **Agent performance**, **Agent reports** | Load, share that met the due date, times and feedback. After a handover, earlier work counts for the new agent |
| **Analytics** | Trends, satisfaction, articles, and results of the assistant |
| **Audit log** | Who did what. Entries are written by the app. They are not proof against changes made directly in SharePoint |

Figures cover at most 20,000 tickets at a time. The page says so when there are more; choose a shorter period then.

### 5.1 Tickets that wait too long

Nothing is sent or closed by itself. On **Due dates**, open **Waiting for reply**, select tickets, then **Remind** or **Close selected**. Only tickets with the step **Close** can be closed. Closed tickets cannot be opened again.

### 5.2 Approve articles

**Manage articles** opens with the articles that wait for approval, the oldest first.

| Step | Effect |
|---|---|
| **Publish** | Requesters, and the assistant if it is connected, can use the article. The app shows names, addresses and numbers found in the text first |
| **Publish selected** | The same for several articles, for example Word files that were uploaded in SharePoint |
| **Return to the author** | Back to draft, with your reason |
| **Withdraw** | Requesters and the assistant can no longer use it. **Restore as draft** brings it back as a new draft |
| **Restore this version** | An older text becomes a new draft |
| **Delete** | Moves the article and its files to the recycle bin of the site |

A red message **Still visible to requesters** means that a file could not be moved to the archive. Close it in Word and select **Try again**. Do not leave this open: requesters can still read the file.

### 5.3 The assistant

- **Pause for everyone**, in the assistant panel, hides the AI at once. It does not switch off the service in Azure; see [AZURE-SETUP-GUIDE.md](AZURE-SETUP-GUIDE.md), section 9.
- **Analytics**, tab **AI assistant**, shows how conversations ended. Check **Reported answers** first. If an article is wrong, correct or withdraw it.
- **Solved without a ticket** shows what users clicked. It does not prove that an answer was correct.

## 6. Notifications

The bell counts unread messages and is read again every 60 seconds. It covers the last 30 days. Each role has its own messages, so look at both views if you have two roles. The app sends no e-mail. Alerts about due dates are written only while an agent or supervisor has the app open.

## 7. Known limits of this version

1. New replies appear within 60 seconds, not instantly.
2. There is no personal app in Teams, only a tab: the personal app offers no settings, so it could not find its site.
3. The article list for agents cannot show that a colleague's article already has a newer draft. A second proposal can replace the first; the first stays in the version history.
4. The assistant works best with English articles; its instructions and the interface are in English.
