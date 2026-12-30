# Azure setup: automatic return to the app

Status: **phase 1 is built in version 1.5.0 (December 29, 2026) and tested with a simulated Azure. It has not read a real Azure subscription yet.** Phases 2 and 3 are proposals. Phase 1 replaces a part of decision D14 (D38).

Goal: after the Bicep template has run, the app reads the result from Azure and writes it to `HD_AppSettings`. Nobody copies a
code. The look of the app does not change.

## 1. How the legal app does it

Read from the backup in `Legal/` (version 1.3.0.41). The Bicep source is not in the backup; the app loads the compiled template
v2.1.0 from a public GitHub address.

| Step | What happens | Where in the code |
|---|---|---|
| 1. Pop-up | The administrator chooses subscription, region, models and a short name | `components/admin/AzureInstall.tsx` |
| 2. Check | The app checks rights, region, model quota and the template. Azure validates the template | `services/AzureInstaller.ts`, `start` |
| 3. Create | The app calls Azure Resource Manager as the signed-in administrator and starts the template | `AzureInstaller.start` |
| 4. Wait | Every 10 seconds the app asks Azure for the progress | `AzureInstaller.state` |
| 5. Return | The app reads the template's **outputs**: function address, application ID, version | `finishedRecord` |
| 6. Test | The app asks the new function `GET /setup/check` until sign-in and model answer | `readSetupCheck` |
| 7. Save | The app writes the addresses to its App Settings list | `ConnectAi.tsx`, `saveSetting` |

Important: **the Azure function does not write to SharePoint.** The app in the administrator's browser reads the result from Azure
and writes the list, with the administrator's own rights. The function only answers "ready" or "not ready".

Three things make this possible:

1. The package asks for the permission **Azure Resource Manager / user_impersonation**.
2. The publisher has one app registration for all customers, without a secret. No customer runs a script.
3. The function never opens SharePoint. The app sends it the document text.

According to its own guide, this passed one live run with template v2.0.0. Version 2.1.0 has not been installed anywhere yet.

## 2. How our app does it today

| Step | Today | By hand |
|---|---|---|
| 1. Notice | Accept cost and data notice | A click |
| 2. Approval | `connect.ps1` creates the app registration and prints the install code `HDIN1…` | Script, **copy and paste** |
| 3. Azure | The app checks the signed release files and opens the portal form. Bicep creates the resources | Form in Azure |
| 4. Return | The template output `connectionCode` (`HDAI1…`) goes into the pop-up | **Copy and paste** |
| 5. Save | `AiAdminService.enterConnectionCode` checks the code, asks the function for its health, writes `HD_AIConnection` and `HD_AppSettings` | Automatic |
| 6. Trust | `connect.ps1 -Part Link`, then approve `Helpdesk.Use` | Script |
| 7. Test | Connection test, load articles, switch on | Clicks |

The saving (step 5) already works. What is missing is step 4: the app cannot see what happens in Azure.

## 3. Proposed design

```
Pop-up (as today)          Azure                          SharePoint
-----------------          -----                          ----------
Open the Azure form  --->  Bicep creates the resources
                           Output: connectionCode
Ask for the result   --->  Azure Resource Manager
Read connectionCode  <---  (as the signed-in admin)
Check it (as today)
Ask GET /api/health  --->  Function app
Write the result     ---------------------------------->  HD_AIConnection (every user reads the address here)
                                                          HD_AppSettings  (admins see all addresses)
```

### New parts

| Part | Task |
|---|---|
| `app/src/ai/admin/AzureReader.ts` | Finds our installation and reads its state and outputs. Read calls only |
| `AiAdminService.collectInstallation()` | Takes `connectionCode` from the outputs and gives it to the existing `enterConnectionCode` |
| Row `setup` in `HD_AIConnection` | Unchanged. The app finds the installation again by its tag and install code each time, so nothing more has to be stored |
| `main.bicep` | New output `processingArea`, so that nobody has to choose it a second time |
| `package-solution.json` | Permission request `797f4846-ba00-4fd7-ba43-dac1f8f63013` / `user_impersonation` (by ID, because Microsoft renamed the API) |

### How the app finds the right installation

1. It lists the active subscriptions of the administrator.
2. In each one it looks for resources with our tag `product = helpdesk-ai-backend`.
3. It reads the deployments of those resource groups and takes the newest finished one with a `connectionCode`.
4. The existing checks compare tenant, site, library and app registration. A code of another site is refused.

### What gets written

`HD_AppSettings` keeps its 15 rows; no new columns. Filled by the return: `FunctionAppUrl`, the six endpoints, `ApiAppId`,
`ApiResource`, `TenantId`, `SubscriptionId`, `ResourceGroup`, `Region`, `BackendVersion`. No key and no secret, because the
template has none.

### When something goes wrong

| Case | Behaviour |
|---|---|
| Azure permission not approved | The code field works as today |
| Pop-up closed | Azure goes on; the pop-up reads the state when it is opened again |
| Deployment failed | The pop-up shows Azure's own message in the existing message area |
| Function still starting | `health` is asked again for some minutes |
| Azure answers "busy" | The same read is repeated with pauses, five times at most |
| List cannot be written | The connection is not shown as finished; "Check" writes it again |

The last case needs a change: today a failed write to `HD_AppSettings` is only logged in the browser.

### The screens

No new page and no new look. The existing code field is filled by the app. Three or four sentences that say "paste the code" need
new wording.

## 4. The price: a wide permission

`user_impersonation` is approved for the **whole organization**. After that, any SharePoint Framework solution in the tenant can
call Azure as the person who has the page open, with that person's rights. Microsoft offers no read-only version.

- Our app calls Azure only on the admin pages, after a click, and only to read (phase 1).
- The running assistant does not need the permission. It can be **withdrawn after the setup**.
- The project's own discovery advised against it (`01-discovery/03-azure-assessment.md`, option F).
- The legal app asks for the same permission. Where it is already approved, no further approval is needed.

## 5. Other ways, and why not

| Way | Result |
|---|---|
| The function writes to SharePoint itself | Rejected. It would need permanent write access to the site, and a fault there could change every setting |
| The app guesses the function address | Not possible. The address has a random part, on purpose, so that nobody can take it over after a removal |
| Fixed address that the app knows in advance | Works without the Azure permission, but gives up that protection |
| Copy and paste, as today | Safest, but it is the step to remove |

## 6. Plan

**Phase 1: automatic return.** Section 3. The Azure form stays in the portal.

1. Template output `processingArea`; build and test the template.
2. `AzureReader` with a simulated Azure: no result, running, failed, finished, wrong site, two installations.
3. Connect it to `AiAdminService`; make a failed list write visible.
4. Permission request (also `permissions.test.ts`, `CLAUDE.md` and D14, which allow two permissions only today), new package, install on the test site.
5. One real run in Azure Learning, then removal as last time.

**Phase 2, optional: start from the pop-up, as in the legal app.** The app starts the template itself, so the portal is not opened.
It needs fields for subscription, resource group, region and processing area in the pop-up, which **is** a small change of the screen.
The app would send the template it has already checked, instead of a link, so that Azure runs exactly the checked version.

**Phase 3, optional: no script.** As in the legal app: one app registration of the publisher and a function that never opens
SharePoint. The app sends the article text.

- Gain: no PowerShell, no codes, and the libraries under **Knowledge sources** become possible.
- Loss: today the function checks on SharePoint whether the person may open the library. That would become a list of permitted people.
- It changes the backend, its interface and its security review, so it is the largest phase.

After phase 1 the script is still needed for the app registration (step 2) and the trust (step 6).

## 7. Needed before a real run

1. **A permanent place for the release files.** The test storage account was deleted on December 29, 2026.
2. The app registration **Helpdesk Hub AI API**. It still exists and can be used again.
3. The administrator's approval of the Azure permission.
4. Approval of the Azure cost, as last time.
