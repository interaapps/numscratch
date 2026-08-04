# Numscratch frontend

The frontend is a Vue and Vite application that provides the MathEditor, stores documents locally with RxDB, and optionally replicates account-scoped documents through the Numscratch API.

Run it from the workspace root:

```sh
pnpm --filter frontend dev
pnpm --filter frontend type-check
pnpm --filter frontend lint
pnpm --filter frontend build
```

During development, Vite proxies `/api` to `http://localhost:3000`.

## Progressive Web App

Production builds include an installable web app manifest and a Workbox service worker. The app shell and local fonts are precached so document routes continue to work offline. API responses are intentionally not cached by the service worker.

Numscratch checks for frontend updates when the app starts, returns online, regains focus, becomes visible, and every 30 minutes. When a new build is ready, the UI asks the user to update. The active document is flushed to RxDB before the new service worker is activated and the page reloads.

Test the production PWA locally with:

```sh
pnpm --filter frontend build
pnpm --filter frontend preview
```

See the [workspace README](../../README.md) for setup, OAuth configuration, synchronization behavior, and production deployment.
