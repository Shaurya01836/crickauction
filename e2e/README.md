# E2E Testing Guide (Local & Isolated)

## Prerequisites
- Node.js `>= 22.12`
- Java 11+ (required by Firebase Auth Emulator)
- Firebase CLI (`firebase`)
- Playwright Chromium (`npx playwright install chromium`)

## Running tests
1. **Stale-chunk recovery browser tests (no emulators required):**
   ```bash
   npm run build
   npm run test:e2e
   ```
2. **Multiplayer recovery browser tests (Firebase Auth Emulator + local Wrangler DO & D1):**
   ```bash
   npm run test:e2e:multiplayer
   ```

## Data & security isolation
- Uses dedicated demo project ID `demo-crickauction-e2e` and loopback Auth Emulator (`127.0.0.1:9099`).
- `cloudflare/roomAuth.js` only accepts unsigned `alg: "none"` emulator tokens when `FIREBASE_AUTH_EMULATOR_HOST` is explicitly a loopback `host:port` AND `FIREBASE_PROJECT_ID` starts with `demo-`.
- `src/lib/firebase.js` only calls `connectAuthEmulator()` when `import.meta.env.DEV` is true (dead-code eliminated in production builds).
- Local D1/DO state is written to `e2e/.tmp/wrangler-state` and deleted automatically when the runner exits.
- Never touches production Firebase, D1, Durable Objects, or analytics.

## Debugging
- Inspect Playwright traces on failure with `npx playwright show-trace test-results/<dir>/trace.zip`.
- All artifacts (`test-results/`, `playwright-report/`, `e2e/.tmp/`) are gitignored.

