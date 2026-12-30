# Azure resources of Helpdesk Hub

Subscription **Azure Learning** (VeeLead). Keep this list current when something is added or removed.

| Resource group | Content | Region | Created | Remove |
|---|---|---|---|---|
| `rg-helpdesk-hub-setup-files` | Storage account `helpdeskhubsetup`: signed setup files, public read | Central India | 2026-12-30 | Only when the app no longer needs the AI setup |
| `rg-helpdesk-ai` | AI services of the site Helpdesk Hub Live, created with "Create in Azure" | South India | 2026-12-30 | See below |

**Settings of `rg-helpdesk-ai`:** processing in the Asia Pacific zone, at most 1,000 questions a month, budget warning 1,000 a month in the currency of the subscription, alerts to the administrator, protection against deletion on.

**Resources in `rg-helpdesk-ai`** (nine, checked in the portal on 2026-12-30; all nine deployments succeeded)

| Name | Type |
|---|---|
| `func-helpdesk-qnrsw7j226yly` | Function app (the AI backend) |
| `plan-helpdesk-qnrsw7j226yly` | App Service plan |
| `ai-helpdesk-qnrsw7j226yly` | Microsoft Foundry account with the AI model |
| `sthelpdeskqnrsw7j226yly` | Storage account: program package, tables `helpdeskstate` and `helpdeskusage` |
| `id-helpdesk-qnrsw7j226yly` | Managed identity |
| `appi-helpdesk-qnrsw7j226yly` | Application Insights |
| `log-helpdesk-qnrsw7j226yly` | Log Analytics workspace |
| `ag-qnrsw7j226yly` | Action group (alert e-mails) |
| `alert-risky-changes-qnrsw7j226yly` | Alert rule |

**To remove the AI services**
1. In the helpdesk: Admin > AI assistant > Data and removal > disconnect.
2. In Azure: open `rg-helpdesk-ai`, remove the lock under **Locks**, then delete the resource group.
3. Purge the deleted AI account (`ai-helpdesk-qnrsw7j226yly`), otherwise it stays in the recycle area of Azure.
