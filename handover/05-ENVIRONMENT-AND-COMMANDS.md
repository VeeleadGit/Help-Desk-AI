# 5. Environment and commands

## Needs
Node.js 22.14 or later (built with 22.24.0). PowerShell 7.2+ for `connect.ps1`. Bicep for infrastructure work. Playwright with Chromium (global install) for the browser checks.

## Install
```bash
cd app && npm ci
```
```bash
cd azure/backend && npm ci
```
```bash
cd demo/data && npm ci
```

## App
```bash
cd app && npm run typecheck && npm run lint && npm test
```
```bash
cd app && npm run build
```
The package is written to `app/sharepoint/solution/helpdesk-app.sppkg`.

```bash
cd app && npm run check-package -- sharepoint/solution/helpdesk-app.sppkg
```

## Demo
```bash
cd demo && node build.mjs
```

## Backend
```bash
cd azure/backend && npm test
```

## Package with the AI values
Since 2.1.0 the values come from `app/.env` (pattern: `app/.env.example`), and `npm run sync-product` writes them into `src/product.json`. For the package:

| Variable | Value |
|---|---|
| `HELPDESK_RELEASE_BASE_URL` | `https://helpdeskhubsetup.blob.core.windows.net/index` |
| `HELPDESK_RELEASE_PUBLIC_KEY` | Public part of the live key (`HelpDeskAI/helpdesk-signing-key`, outside the project) |
| `HELPDESK_API_APP_ID` | Application ID of the registration Helpdesk Hub AI API |

Restore `src/product.json` and `config/package-solution.json` afterwards. To sign new files, create a new ECDSA P-256 key, keep it outside the repository, see `azure/pipeline/` for signing, and rebuild package and test files together.
