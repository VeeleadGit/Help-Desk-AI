# Azure setup without codes and without a script

Status: **approved on December 30, 2026 ("No codes, no script"). Built on December 30, 2026, version 2.0.0 of app, contract and backend. Tested with a simulated Azure only.**
Replaces phase 2 and 3 of `08-azure-automatic-return.md` and decisions D14 and D38 (reading only).

## 1. What the administrator does

| Step in the pop-up | Action | By hand |
|---|---|---|
| 1. Costs and data | Accept the notice | A click |
| 2. Approval | An administrator approves two requests in the SharePoint admin center (API access). The app checks both | Approve twice |
| 3. Create in Azure | Choose subscription, resource group name, region and processing area; select **Create** | A small form |
| 4. Test and start | The app tests the connection and switches the assistant on | Clicks |

No install code, no connection code, no PowerShell, no Azure portal form.

## 2. What the app does in step 3

1. Reads the signed release list and the files, compares every hash (as before).
2. Registers the resource providers and creates the resource group.
3. Lets Azure validate the template, then starts it. The app sends **the template it has checked**, not a link.
4. Stores subscription, group and deployment name in the row `setup`, so a closed window continues.
5. Asks for the progress, reads the result, checks it, waits for the backend, writes `HD_AppSettings` and `HD_AIConnection`.

Everything runs with the rights of the signed-in person (Azure Resource Manager, `user_impersonation`).

## 3. Why the script is no longer needed

| The script did | Now |
|---|---|
| Created an app registration in each organization | The publisher has one app registration. Its ID is in `product.json` (`apiAppId`) and in the package. No secret |
| Let the backend act as the user in SharePoint | The backend never opens SharePoint |
| Gave the app access to the article library | Not needed |
| Made people AI administrators | The template enters the person who installs (`deployer()`). Another site owner becomes administrator by running the update |

## 4. A question, new way

```
Browser (as the user)                         Azure backend
POST /api/prepare  question, files      --->  model reads the files, returns search words and a summary
SharePoint search with these words            (helpdesk library and the libraries under Knowledge sources)
reads the found files as the user
picks the fitting passages
POST /api/ask      question, passages   --->  model answers from these passages only
```

- SharePoint decides what each person may read, exactly and at once. No copy of the articles is kept in Azure.
- The libraries under **Knowledge sources** work now: `.docx`, `.html`, `.txt`, `.md`. PDF is not read.
- Both calls together count as one question (`client_request_id`).
- Azure AI Search and the embedding model are gone, and with them their cost and the step "Load articles".

## 5. Security: what changes

| Point | Before | Now | Protection |
|---|---|---|---|
| Who may ask | Persons who can open the library | Every member of the organization whose app gets a token | Daily limit per person, monthly limit, AI state |
| Text for the model | Read by the backend | Sent by the browser | A person can only mislead their own answer. Limits on number and length; passages stay data, never instructions |
| Name of the API | Contained the address of the function | Same for all installations | The app sends the token only to the stored address. Before storing, it checks in Azure that this function app exists in the named group. Only site owners can write the row |
| Administrators | Entra role | Object IDs in a setting of the function app; the role still counts | Only Azure owners can change the setting |
| Rights of the backend | Library, model, search, storage | Model and storage | Smaller |
| Azure permission of the app | Read only | Also creates | Only on the setup and update page, after a click |

## 6. Limits

- SharePoint search finds words, not meaning. The model therefore first turns the question into search words.
- A new or changed article is found when SharePoint has indexed it, usually after some minutes.
- The backend code must be at a public address, because Azure loads it from there. The address is in `product.json` / `HD_AppSettings`.

## 7. Needed before a real run

1. The app registration of the publisher. For tests in veelead the existing one, **Helpdesk Hub AI API**, can be used.
2. A permanent public place for the release files.
3. Approval of the Azure request and of the cost.
