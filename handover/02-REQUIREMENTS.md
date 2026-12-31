# 2. Requirements from the user

**Changed on 31 December 2026:** the product has no AI and no Azure part any more (D42). R02, R05 and R06 no longer apply.

| ID | Requirement | State in 1.1.0 |
|---|---|---|
| R01 | IT help desk with AI for the Microsoft marketplace: free SPFx offer | Built; not submitted |
| R02 | Customer installs Azure AI from Bicep into their own subscription, started from SPFx; connection code returns into the app | Built; tested with a simulated Azure only |
| R03 | Beginner setup that creates the needed lists and libraries | Built: welcome card and setup window |
| R04 | Add people in the app into the SharePoint groups; remove them | Built: People page (site owners only) |
| R05 | Knowledge sources: add other SharePoint library addresses in settings; the assistant uses them; removed ones are no longer answered from | **Not built** |
| R06 | First AI setup as pop-up steps with the Azure Bicep template | Built: window with four steps |
| R07 | Simple, sorted navigation; similar sections together; nothing misleading | Built |
| R08 | Own view for employee, agent, supervisor and admin | Built |
| R09 | Company design principles (navy, orange, white); not the exact formatting; no graphs | Built |
| R10 | Response targets in hours (first response and resolution), editable by admins; Critical around the clock | Built |
| R11 | Employees may reopen for 5 days (setting) | Built |
| R12 | Power Automate reminders as an optional extra | **Not built** |
| R13 | `.sppkg` and a clear list of what SharePoint needs | Built: `tenant-test/` |
| R14 | Install and test on the Veelead tenant | **Not done** (no access to the browser from the cloud session) |

Response target values: Critical 30 min / 4 h; High 1 h / 8 h; Medium 4 h / 2 business days; Low 1 business day / 5 business days.

Also shared by the user: "Helpdesk UX principles and UI design rules" (in the chat) and the PDF in `references/`.
