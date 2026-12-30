# Azure part: templates, backend, release build

Owner: DevOps engineer (ops). Date: 25 December 2026. Design: `../design/01-solution-architecture.md`, sections 5 to 8, 15 and 16, and `../design/03-security-review.md`.

**2.0.0, 30 December 2026 (D39).** The app installs the template itself; there is no portal form, no code and no script. Removed from the template: the search service, the embedding model, and every access to SharePoint. `infra/main.bicep` and `../design/09-azure-setup-without-codes.md` are the reference; where the text below says something else (search service, `connect.ps1`, portal form, on-behalf-of), it describes 1.x. 2.0.0 was deployed and checked in a real subscription on 30 December 2026.

**Status.** Compiled, linted and tested on a developer machine. **Nothing has been deployed: no tenant, subscription or signing certificate was available.** Section 8 lists what must be proven first.

| Folder | Content |
|---|---|
| `infra/` | Bicep source, generated ARM JSON and portal form, tests |
| `pipeline/` | Checks (`ci.sh`), release packaging and signing, pipeline definition |
| `backend/` | The function code (owner: senior developer) |

Product name, API name, publisher and release address are set only in `../app/src/product.json`. Technical values are in `infra/backend.json`, regions in `infra/regions.json`.

## 1. What the installation creates

One resource group in the customer's subscription. Nothing is sent to the publisher.

| Resource | Purpose | Important settings |
|---|---|---|
| Function app, Flex Consumption, Node.js 24 | Backend | Platform sign-in for everything except `/api/health`; one allowed browser origin; HTTPS only; no password upload; address with a random part (SEC-1) |
| User-assigned managed identity | The only identity of the backend | Six roles, each on one resource (`modules/access.bicep`) |
| Microsoft Foundry resource | `chat` and `embedding` deployments | Keys disabled, stored completions disabled |
| Search service | Passages of approved articles | Keys disabled; Serverless or Basic |
| Storage account | Code package, state, usage counters | Keys disabled, no public access |
| Log Analytics and Application Insights | Technical logs | Keys disabled, 30 days, daily limit 0.5 GB |
| Budget, action group, activity alert | E-mail on cost and on risky changes (T14) | Only when an address is given |
| Lock | Prevents accidental deletion | Can be switched off |

Two table-level details matter for the privacy promise. Application Insights tables keep data for 90 days unless each table is set, so the template sets each one [1]. The setting that purges data at exactly 30 days is on when 30 days is chosen [1].

**Not in release 1:** private network, customer-managed keys, other clouds than public Azure. Endpoints are public and protected by Entra ID only.

## 2. Install

**Portal (default).** The app opens:

```text
https://portal.azure.com/#create/Microsoft.Template/uri/<encoded azuredeploy.json>/createUIDefinitionUri/<encoded createUiDefinition.json>
```

1. Choose a resource group for this purpose only and paste the **install code** (`HDIN1…`).
2. Choose the processing area, regions, limits and an alert address. No region is preselected, because it is a data protection decision.
3. When the deployment is finished, the app reads the output `connectionCode` (`HDAI1…`) through Azure Resource Manager. Without its Azure approval: open **Outputs**, copy the code and paste it into the app.
4. Tell the Entra administrator directly, not through the app: subscription, resource group and backend address. They are compared in the part `Link`.

A code that is cut, belongs to another tenant or names another address than `*.sharepoint.com` stops the deployment during validation. This was tested with Microsoft's template engine, not in Azure.

**Rights.** Owner of the resource group, or Contributor plus a role that can assign roles. If you are not owner of the subscription, its owner first runs:

```bash
az group create --name <group> --location <region>
for p in CognitiveServices Consumption Insights ManagedIdentity OperationalInsights Search Storage Web; do
  az provider register --namespace Microsoft.$p; done
az role assignment create --assignee <person> --role Owner --scope $(az group show --name <group> --query id -o tsv)
```

**Command line.** Put all files of a release in one folder and run `./connect.ps1 -Part Full` with the values shown in its help. It uses Azure CLI for the Azure step.

## 3. Update, move back, reinstall

| Case | What to do | What stays |
|---|---|---|
| New code only (normal) | Link to `azuredeploy.update.json`; choose the resource group. If a name suffix was used at the installation, enter it again; nothing else is needed | Everything else |
| Change of infrastructure | Full template, "Update of an existing installation", same install code and the same name suffix, if one was used | Regions, models, search service and limits: read from a tag on the managed identity. State and counters are in storage |
| Go back | Link of the earlier version, with the name suffix if one was used | As above |
| Install again in the same group within 48 hours | Enter a name suffix and write it down: every update needs it. The portal form asks for it; `connect.ps1 -Part Full` takes it as `-NameSuffix` | The deleted model resource blocks its old name [2] |

**Do not run "New installation" again on a working system** unless you want to reset the choices in the form. It can put back the model version of the template.

## 4. Identity script

Not needed since 2.0.0. `connect.ps1` of 1.x is in the archive folder beside the project (`azure/identity`).

## 5. Build and test

```bash
bash azure/pipeline/tools.sh .tools                       # Bicep, analyser and Microsoft's template test, fixed versions
node azure/infra/scripts/build.mjs                        # Bicep to JSON, form
bash azure/pipeline/ci.sh infra release          # or: all
```

`infra/generated/` is never edited by hand; the build fails when it is out of date.

| Check | Result on 25 December 2026 |
|---|---|
| Bicep compiler and linter, every rule an error | No finding |
| Microsoft's template test (arm-ttk), both templates and the form | 52 and 32 tests, 0 failed |
| Template and form tests, evaluated with Microsoft's engine (`bicep snapshot`) | 18 of 18 |
| Identity script against a simulated Microsoft Graph | 36 of 36 (26 December) |
| Release packaging, hashes, signature with Web Crypto | 7 of 7 (26 December) |
| Region table against Microsoft Learn | Agrees |

The area `backend` of `ci.sh` passed with the installed packages. The areas `app` and `demo` were not run, because their owners were still working there. A test release was packed with the real backend package, signed with a throw-away key and verified.

The form expressions are tested with a small interpreter of our own. Only the portal's form sandbox can confirm them (L5).

## 6. Release files

```text
<release address>/release.json, release.json.sig      replaceable, never cached
<files address>/<version>/                            write-once container
    azuredeploy.json  azuredeploy.update.json  createUiDefinition.json
    connect.ps1 (signed)  released-package.zip  backend-components.cdx.json
```

`release.json` holds the version, an increasing number, the issue date, SHA-256 and size of each file, the previous version and security notices as plain text. The signature is ECDSA P-256 with SHA-256 in the raw 64-byte form, so the app can check it with the public key in `product.json`. Both containers must allow reading from any origin (GET), because the Azure portal and customers' SharePoint sites load the files.

`package-release.mjs` refuses to build while name, publisher, address or key are placeholders, while the script is unsigned, when the number does not rise, or when an existing version would change. **Today it refuses, correctly: the publisher details and the key do not exist yet.** With `--candidate` it builds a test release.

### Test release without the marketplace

`node azure/pipeline/make-setup-kit.mjs --account <storage account> --key <private key outside the project> --output <folder>` builds an app package that trusts only a test key, and `azure-setup-files.zip` with the signed files and `publish-setup-files.sh` for Azure Cloud Shell. The app's own release check has accepted such a kit from disk; nobody has uploaded one yet. Steps: `../deployment/INSTALLATION-GUIDE.md`. Never give this package to customers.

## 7. Pipeline

`pipeline/azure-pipelines.yml` runs `ci.sh` for app, backend, templates, script, packaging, demo and security on every change, and the region check weekly. Publishing is a separate, manual run: sign, approval by two people, package, upload, check from outside.

**Set up once by the publisher:** the variable group, service connections, environment and signing extension named at the top of the file; a key of type EC P-256 in Key Vault that cannot be exported; a storage account with two containers: `files` with a locked retention policy, and `index`. Only the publishing connection may write. To use GitHub Actions instead, call the same `ci.sh`.

The file is valid YAML. It has never run, and the input names of the signing task must be compared with the installed extension.

## 8. What must be proven before anyone relies on this

| Test | Question for these files |
|---|---|
| L1 | Does the backend get a user token with the managed identity as proof? |
| L2 | Does Entra accept `api://<host>/<app ID>`? Microsoft's page is contradictory [3]. The format is in one function, `Get-ApiName` |
| L3 | Do refused calls still carry the browser headers when platform sign-in is on? |
| L4 | Is read access on one library enough, and which right does the `Library` part really need? Microsoft's pages name different ones [4][5] |
| L5 | Portal link and form; code delivery in a new resource group; the random part of the address on this plan; each region and model; the client ID of SharePoint in `backend.json`, for which I found no Microsoft page that names it |
| L9 | Update and way back. Role assignments can need minutes to work; if the first code delivery fails for this reason, repeat the deployment |
| Cost | No estimate exists. Owner: Azure expert; release gate |

**Known limits.** The budget warns and does not stop spending; the question limit does. The activity alert covers changes through Azure Resource Manager; it does not see an upload directly to the storage container. Between upload of the signature and of `release.json` there are some seconds in which the app refuses the list; it can be read again afterwards.

## 9. Sources

Read 25 December 2026, base `https://learn.microsoft.com/en-us/`:
[1] `azure/azure-monitor/logs/data-retention-configure` | [2] `azure/ai-services/recover-purge-resources` | [3] `entra/identity-platform/identifier-uri-restrictions` | [4] `graph/api/list-post-permissions` | [5] `graph/permissions-selected-overview` | [6] `graph/api/resources/approleassignment`, read 26 December | Code delivery and storage: `azure/azure-functions/functions-infrastructure-as-code` | Settings that this plan does not support: `azure/azure-functions/functions-app-settings` | Regions: addresses in `infra/regions.json` | Marketplace rules for templates: `legal/marketplace/certification-policies`, section 300.4 | Trust in a managed identity: `entra/workload-id/workload-identity-federation-config-app-trust-managed-identity`
