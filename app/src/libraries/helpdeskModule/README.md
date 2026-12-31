# Library for other web parts

A SharePoint Framework library component in the same package as the helpdesk. Another web part in the same tenant can create and read the signed-in person's tickets with it.

```ts
import { SPComponentLoader } from '@microsoft/sp-loader';
import type { IHelpdeskModule } from './helpdeskTypes';   // a copy of types.ts

// The ID stands in HelpdeskModule.manifest.json.
const { HelpdeskModule } = await SPComponentLoader.loadComponentById<any>('f2e53c5f-f54f-4363-94fd-fdc6ee8d5218');
const helpdesk: IHelpdeskModule = new HelpdeskModule(this.context, { dataSiteUrl: 'https://contoso.sharepoint.com/sites/helpdesk' });
const { referenceNumber } = await helpdesk.createRequest({ title: 'Screen stays black', department: 'Hardware' });
```

The types with comments are in [types.ts](types.ts).

| Method | Result |
|---|---|
| `createRequest(input)` | A new ticket for the signed-in person. Files as Base64. Files that failed are named in `attachmentWarning` |
| `getMyRequests(filter?)` | The person's own tickets |
| `getRequestDetail(number)` | One own ticket with the public conversation and files |
| `getFieldOptions(field, dependsOn?)` | Choices for `department`, `subCategory`, `ticketType`, `priority` |
| `ownsReference(number)` | Whether the ticket belongs to the person |

## Rules

- Same services and permissions as the helpdesk. Also an agent or supervisor gets **only own tickets** here, and never internal notes or ticket links.
- Failures are thrown as errors with a `code` and a readable `message`. Nothing is stored before all values are checked.
- The helpdesk code loads with the first call, not with the page of the other web part.

Different from the earlier library: a wrong category or priority is refused, not replaced silently, and `resolved` is always missing, because only the person knows.

**Not proven:** loading the library from another solution in a real tenant. A package can hold one library at most.
