# SharePoint layer

Owner: SPFx expert (spfx). State: 26 December 2026. Covers `src/data/sharepoint` (stores) and `src/provisioning` (Setup).

**Verified by running:** The tests in this folder and in `src/provisioning` run against a simulated SharePoint, five of them with the real business services and several people; a production build. **Not verified:** nothing has run in a real tenant. Points marked L4 or L6 need the lab tests of the architecture, section 18.

## Files

| File | Content |
|---|---|
| `index.ts` | `createSharePointData`: connection, stores, Setup. The only entry for the web part |
| `SharePointSite.ts` | One PnPjs connection to the data site, the visible lists with the user's rights, people by e-mail address |
| `ListReader.ts` | Paging, counting and sorting that work above 5,000 rows |
| `errors.ts` | Every failure becomes an `AppError`; reads SharePoint's own error numbers |
| `*Store.ts`, `jsonStores.ts`, `logStores.ts` | One class per interface in `../contracts.ts` |
| `../../provisioning/schema.ts` | All lists, columns and indexes as data |
| `../../provisioning/permissions.ts` | Levels and the table "who may do what on which list" |
| `../../provisioning/SharePointProvisioner.ts` | State, check, create, repair, upgrade |
| `testing/` | Simulated SharePoint on the level of HTTP requests, for tests only |

## Rules for changes

1. **PnPjs:** use a new object for each request. Two requests at the same time on one `IList` or `IFile` object never finish.
2. **Large lists:** put text, number, choice and date conditions before person and lookup conditions. Microsoft states that an index on a lookup column does not help against the 5,000-row limit ([support article](https://support.microsoft.com/office/add-an-index-to-a-sharepoint-column-f3f00554-b7dc-44d1-a2ed-d477eac463b0), read in a search result). Person columns behave the same. If SharePoint refuses a filter, `ListReader` reads ranges of 4,000 IDs: correct, but one request per range.
3. **Trust:** show `Created By` and `Created`, never the copies `CommentBy`, `ActionBy`, `CreatedDate`. A value in a choice column can be anything, so use `toChoice`.
4. **New filter in a query type:** the store no longer compiles until it handles the filter (`nothingLeft`).
5. **New column:** add it to `schema.ts` and `src/loc/columns.ts` and raise `SCHEMA_VERSION`. Changes to existing content go into `UPGRADES`. Never rename or remove a column.
6. **Notes and other texts with several lines** cannot be part of a REST filter; compare them in the browser with `matches`.

## Setup

| Topic | Behaviour |
|---|---|
| Order | Groups, levels, lists closed for everybody but owners, columns, lookups, indexes, members, site access, content, and **last** the schema version. Until then the app stays closed |
| People | `addPeople` adds members and agents without touching lists. A second `run` in the same window is refused (`setupRunning`) |
| Repeat | Only differences are written. Lists, columns, choices and rows are never deleted |
| Repair | Restores list settings, levels and permissions. Removes access that is not in the table, but keeps site owners and applications, so the grant of the AI backend stays (login name pattern: L4) |
| Lock-out | The direct access of the person who runs Setup is removed only if he or she is an owner anyway |
| Wrong column type | Reported and left alone, because a change could destroy content |
| Lists of an earlier helpdesk | **Refused before any change.** There, internal notes stand between public replies. Conversion is not part of release 1 (architecture, section 2, point 8) |
| Site access | The three groups receive *Read* on the site, because the page of the app is there. **With "everyone" chosen, the whole organisation can read other content of this site.** The setup screen must say so and recommend a site of its own |

## Differences from the data model, with reasons

| Difference | Reason |
|---|---|
| New number column `TicketRef` in replies, notes, notifications and audit log; `UserRef` in `HD_UserState` | Rule 2: otherwise opening one ticket reads the whole list of replies |
| New text column `KBArticleKey` in `HD_Notification`; indexes on `ResolvedDate`, `ClosedDate` and `Created` | Requests of the technical lead and frontend 2 |
| No version history on `HD_AIResolutionLog` and `HD_UserState` | Old versions would keep the questions that the app deletes after N days |
| `NoCrawl` on every list except `HD_KnowledgeDocuments` | Tickets and notes do not enter Microsoft 365 search. An extra barrier, not a replacement for L6 |
| Content approval and drafts only in `HD_KnowledgeDocuments`, not in the archive | Agents may read the archive, but could not see unapproved files |
| `data` uses four pure functions of `src/rules` (roles from rights, time zone names, reading the public thread, plain text), and the starter content uses the default settings | A second copy would be a second truth |
| An article restored from the archive has the supervisor as author | It is a new file on purpose (architecture, section 9) |

## To test in a tenant

| Test | Question |
|---|---|
| L6 | "Own items" with files, search and export; effective rights through Entra groups; `ensureUser` by an agent; ID ranges in a list with 20,000 tickets; does "own items" itself hit the limit for a requester; 60,000 characters in `PublicThread` |
| L4 | Published version for readers through REST; approval after publishing; approval of the folders in `_files`; version number during a checkout, used to notice a colleague's draft; move to the archive with columns; login name of the backend's grant |
| Setup | Time of a first run (about 480 requests, four at a time) and of a repeat; a site below another site; a group-connected team site |
