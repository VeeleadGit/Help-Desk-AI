# App frame: full page, header and side menu

26 December 2026. Built in `app/src/shell` (`Shell.tsx`, `SideMenu.tsx`, `useAppLayout.ts`, `Shell.module.scss`). Reviewed in Chromium on a stand-in for a single part app page, not in a real tenant.

## 1. Decision

```text
| Microsoft 365 bar (Microsoft's own, never touched)          |
| Name          | Search                  View as  Assistant  Bell |  stays, 56 px
| Work          |                                                  |
|  Dashboard    |  Content                                         |
|  Tickets      |  (the only part that scrolls)                    |
| Knowledge ... |                                                  |
| << Collapse   |  Footer, at the end of the content               |
```

| Where the app stands | Behaviour |
|---|---|
| Whole page: single part app page, Teams tab, full-width page | The app is exactly as high as the free room. Header and menu stay, the content scrolls |
| Section between other web parts | Part of the page: it has its natural height and scrolls with the page |
| Narrow (up to 760 px) | One header row and the search box stay; the menu opens under the header |
| Low window (below 480 px free, for example 400% zoom) | Everything scrolls, nothing covers the content |

"Whole page" means: at least 80% of the window's width, and the app starts at most 200 px below the top. SharePoint does not tell a web part how much room it has, so the app reads the position of its own element, every two seconds too, because SharePoint can show a notice above it at any time. It never changes or styles the page around it.

**Full window (version 1.4.0, asked for by the owner of the product).** While the page is read, the app lies over the menus of SharePoint. It still changes nothing in the page. The button beside the bell shows the SharePoint menus again for this browser tab; the page editor and Teams are never covered; an owner can switch it off in the settings of the web part (**Fill the whole window**). Before a marketplace release: ask Microsoft whether covering the page passes the check "stay within the provided container", or switch it off by default.

## 2. Side menu

| Group | Supervisor (site owner) | Agent | Requester (no headings, three entries) |
|---|---|---|---|
| Work | Dashboard, Tickets, Due dates | Dashboard, Tickets | Home, My tickets |
| Knowledge | Knowledge base, Manage articles | the same | Knowledge base |
| Reports | Analytics, Agent performance, Agent reports, Audit log | My reports | |
| Administration | Configuration (AI and Azure, Setup and health) | | |

- 232 px with names, 56 px with icons and tooltips for mouse and keyboard. Up to 1,100 px width it starts with icons.
- "Collapse menu" is always visible at the bottom. The choice is remembered per browser (`hd-menu-wide`, `hd-menu-medium`).
- The open page has a bar, a darker ground, bold text and `aria-current`. If the menu itself must scroll, the open page is brought into view.

## 3. Checked

| # | Check | How | Result |
|---|---|---|---|
| 1 | Header and menu stay on a long page; the page does not scroll | `layout.spec.ts` | Pass |
| 2 | Every entry of the longest menu fits at 1280 x 720 | Picture | Pass |
| 3 | Collapse, tooltips, remembered choice | `layout.spec.ts`, `HelpdeskApp.test.tsx` | Pass |
| 4 | Tablet starts with icons; the first dashboard table is not cut off | `layout.spec.ts` | Pass |
| 5 | Phone: menu opens in the middle of a long page, Escape closes it, focus returns | `layout.spec.ts` | Pass |
| 6 | 320 x 256 px: no fixed part, no sideways scrolling | `layout.spec.ts` | Pass |
| 7 | Normal section, dark colours, high contrast | Pictures | Pass |
| 8 | Real single part app page, Teams tab, Edge and Firefox | Needs the tenant | **Open** |
