# Helpdesk app (SharePoint Framework)

SPFx 1.24.2, React 18, Fluent UI 8, PnPjs 4, TypeScript 5.8 (strict), built with Heft. Node.js 22, 24 or 26.
Start with [OWNERSHIP.md](OWNERSHIP.md): folders, layers, screen addresses, shared parts and commands.

```bash
npm ci
npm run check            # names in step with src/product.json, type check, tests
npm run build            # check, production build, sharepoint/solution/helpdesk-app.sppkg
npm run build:isolated   # the same package from a temporary copy, without touching this folder
npm run release          # package, check of the package in Chromium, demo and hash in ../release
npm run release-check    # lists the placeholders that stop a submission
```

- **Guides:** [user](docs/USER-GUIDE.md), [administrator](docs/ADMIN-GUIDE.md), [Azure and AI](docs/AZURE-SETUP-GUIDE.md), [lists and permissions](docs/SCHEMA.md). A changed label or step on a screen needs the same change there.
- **Name, publisher and other build values:** copy `.env.example` to `.env`, fill it in and run `npm run sync-product`. Only public values: the app runs in the browser, so a password or key would be readable for everybody, and the build refuses one. The values in `src/product.json` are placeholders until then.
- **Library for a separate chatbot:** [src/libraries/helpdeskModule](src/libraries/helpdeskModule/README.md).
- **Rules:** [src/rules](src/rules). **Design:** `../design`.
- **Tested in a tenant:** see `../handover/04-STATUS-AND-NEXT.md`. Teams was not tested.
