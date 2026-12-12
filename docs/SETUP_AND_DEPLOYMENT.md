# RestaurantOS — Setup, Deployment & Architecture Guide

## 1. Architecture Overview
RestaurantOS is a multi-tenant, offline-first Food Business Operating System built as a modular monolith:
- **Frontend**: React 19, TypeScript, Tailwind CSS v4, Vite, PWA (`vite-plugin-pwa`), IndexedDB offline sync engine (`src/lib/offlineDb.ts`).
- **Backend**: Node.js + Express (`server.ts`, `src/server/*`) serving REST endpoints on port `3000`, verifying Firebase Auth ID tokens, and enforcing 9-role RBAC server-side (`src/middleware/auth.ts`).
- **Database**: PostgreSQL (Google Cloud SQL in `asia-southeast1`) managed with Drizzle ORM (`src/db/schema.ts`), with multi-tenant RLS migration SQL in `database/migrations/0001_rls_policies.sql`.
- **AI**: Server-side `@google/genai` integration (`src/server/gemini.ts`) grounded strictly in organization SQL snapshots.

## 2. Environment Variables
Configure secrets on the server (never in client code or Git):
- `SQL_HOST`, `SQL_USER`, `SQL_PASSWORD`, `SQL_DB_NAME` — Cloud SQL PostgreSQL connection settings
- `GEMINI_API_KEY` — Gemini API key for Restaurant Intelligence AI
- `LICENSE_SIGNING_SECRET` — Server HMAC-SHA256 secret for signing perpetual offline license tokens
- Optional integrations: `FCM_SERVER_KEY`, `PAYMENT_GATEWAY_SECRET`, `TAX_AUTHORITY_API_KEY`

## 3. Running Locally & Verifying
```bash
npm install
npm run lint    # TypeScript verification
npm test        # Vitest automated business-logic & security test suite
npm run build   # Production Vite + PWA bundle
npm run dev     # Starts Express + Vite dev server on port 3000
```

## 4. Android APK Packaging (Capacitor)
1. Install Android Studio / JDK 21 and Android SDK.
2. Add Capacitor native dependencies and sync:
   ```bash
   npm install @capacitor/core @capacitor/cli @capacitor/android @capacitor-community/sqlite
   cp infrastructure/capacitor.config.ts capacitor.config.ts
   npx cap add android
   npm run build
   npx cap sync android
   ```
3. Build Debug APK: `cd android && ./gradlew assembleDebug` (or run `.github/workflows/ci-cd.yml`).
4. For Release APK, provide `ANDROID_KEYSTORE_BASE64` and signing secrets in GitHub Actions Secrets.

## 5. Google Cloud Run Deployment
Build and deploy using `infrastructure/Dockerfile`:
```bash
gcloud builds submit --tag gcr.io/<PROJECT_ID>/restaurantos -f infrastructure/Dockerfile .
gcloud run deploy restaurantos --image gcr.io/<PROJECT_ID>/restaurantos --region asia-southeast1 --port 3000
```

## 6. Known Limitations & Unconfigured External Integrations
- **Web vs Native Storage**: Browser & PWA terminals persist offline data in IndexedDB (`restaurantos_offline_v1`). Native Android SQLite (`infrastructure/android-sqlite-adapter.ts`) requires building the Capacitor Android wrapper with `@capacitor-community/sqlite` in an Android SDK environment.
- **Physical Hardware & Gateways**: Thermal ESC/POS receipt printers, kitchen printers, RJ11 cash drawers, JazzCash/EasyPaisa payment terminals, FBR/PRA fiscal reporting, and Firebase Cloud Messaging push alerts ship as modular adapters (`src/server/adapters.ts`). They report **Unconfigured** status until local hardware relays or official merchant/server API keys are supplied.
- **Thermal Printing Fallback**: When no LAN/USB ESC/POS relay is configured, RestaurantOS provides an ESC/POS byte/layout preview and standard browser print output.
