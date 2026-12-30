# Demo

The real app shell and screens on fictional in-memory data. No Microsoft 365 tenant, no Azure and no server are needed. The demo is
never part of the SharePoint package.

## Build and open

```bash
node build.mjs
```

Run it in this folder. It writes static files to `dist`. Open `dist/index.html` directly, or put the folder on any web server.
`dist` shows the app as it was at the last build: build again after every change. Needs Node.js 22.15 or newer and the packages of the app (`npm ci` in `../app`); the demo has no packages of its own.

| Option | Use |
|---|---|
| `node build.mjs /some/folder` | Another target folder. **It is emptied first.** |
| `node build.mjs --partial` | Builds although a screen file is missing. That screen then shows an error |

## Work on the design with a live page

```bash
node dev.mjs
```

It hosts the demo at http://localhost:4599/ for this computer only. Every saved change in `../app/src` is built again and the open page reloads.
A change that cannot be built is shown at the bottom of the page. Sample data starts again with each reload. Another port: `node dev.mjs 4700`.
The yellow bar is hidden here. It opens as the site owner, who can switch between all roles in the top bar. For another person use the address: `?person=12` employee, `31` agent, `41` supervisor.

## What you can switch

The yellow bar at the top belongs to the demo, everything below it is the product.

| Control | Effect |
|---|---|
| Signed in as | 22 fictional people: employees, agents, supervisors, the site owner, and one without access. All work on the same lists: a ticket sent as an employee is in the agent's queue |
| Colours | Light, dark, high contrast |
| Text | English, or a **test language** that marks every translatable text with ⟦ ⟧ and makes it a third longer |
| Connection | Normal, slow (loading states), broken (error states) |
| Site | In use, or before the first setup. Only the site owner, Nadia Kowalczyk, can start the setup |
| Azure AI | Connected or not. "Copy sample codes" gives the two codes that the script and the Azure deployment would print |
| E-mail approved | Whether the app may send mail. Nothing is really sent |
| Demo time | The clock starts on the day of the sample. "+1 hour" and "+1 day" let due dates pass |

People with several roles (for example Imran Qureshi) also have the product's own role switch "View as". Reloading the page starts again.
All choices except the clock are in the address, for example `?person=31&theme=dark#/agent/tickets/54`.

## What is not real

- **SharePoint**: lists are in memory with the same rules for own items, staff-only lists and article permissions. The SharePoint stores of
  the product are not used here, so the demo proves nothing about them.
- **AI**: there is no model. The backend is the fake one of the AI tests (`../app/src/ai/fake`), which follows the API contract. Questions of
  `data/ai/fixtures.json` get the prepared answer; others get the beginning of the best matching article that the person may read. This says
  nothing about the quality of real answers. For AI administration sign in as Nadia Kowalczyk.
- **Azure**: links to the Azure portal are stopped, because no files are published. The release list is signed with a key made for this page view,
  so the app's own check really runs, but the files behind it are placeholders. The real ones are in `../azure`.
- **Links to SharePoint** open the sample file or article, or say that the page does not exist.

The page cannot reach other servers: its content policy forbids it, and fonts and icons are in the folder. The icon font has its own Microsoft
terms (<https://aka.ms/fluentui-assets-license>); read them before you publish the demo on a website.

## Checks

| Command | What it does |
|---|---|
| `npm run typecheck` | Types of the demo together with the app |
| `npm test` | Sample data (also that a suggested ticket says only what the person wrote), its agreement with the lists that the product creates, and the text checks themselves. Installs missing packages first |
| `node checks/texts.mjs [folder] [--unused] [--sentences]` | Reads the app's source: hard-coded text, controls without a name, date formats outside the shared functions. Counts unused texts and sentences that services store in English |
| `node checks/screens.mjs [--role agent] [--path /tickets] [--quick]` | Opens every reachable screen, tab and dialog in Chromium as `requester`, `agent` and `supervisor`, and four states: `without-ai`, `before-setup`, `broken-network`, `no-access`: untranslated text (audit entries are stored in English by decision and do not count), axe-core rules for WCAG 2.2 A and AA (light, dark and high contrast; tabs and dialogs in light only), sideways scrolling at 320 pixels, console errors |
| `node checks/journey.mjs` | Ten steps: from a new ticket to its answer, then the whole Azure setup, a question to the assistant and the ticket it suggests, then the first setup of an empty site |

The last two need a build first, and Playwright with Chromium as a global package. `screens.mjs` takes several minutes; `--quick` skips tabs and
dialogs. An automatic check finds only a part of all accessibility problems: a test with keyboard and screen reader is still needed.

## Files

`src` demo page and controls · `data` sample lists, see `../app/docs/SCHEMA.md` · `tools` loaders for the build · `checks` the checks above
