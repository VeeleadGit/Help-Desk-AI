# 5. Environment and commands

## Needs
Node.js 22.14 or later (built with 22.24.0). Playwright with Chromium (global install) for the browser checks.

## Install
```bash
cd app && npm ci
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

## Values of the publisher
They come from `app/.env` (pattern: `app/.env.example`); `npm run sync-product` writes them into `src/product.json`. Only public values.
