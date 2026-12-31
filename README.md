# Weekly meal planner

Static GitHub Pages frontend with Firebase Authentication (Google) and Cloud Firestore. The checklist, meal planner, customization and appearance are preserved from the original Sites app. Each Google account owns a private plan. No build or npm dependencies are required.

## Finish Firebase setup

1. Open Firebase project `meal-plan-f56c5` and register a Web app in Project settings (or select an existing Web app).
2. Copy its public configuration object into `public/firebase-config.js` as `window.firebaseConfig = { ... };`. This browser configuration is public; never add an Admin SDK/service-account key.
3. Enable Authentication → Google. Add `alessiaatunimi.github.io` to Authentication → Settings → Authorized domains. Add `localhost` for local testing if needed.
4. Create a Cloud Firestore **Standard / Native mode** database, choose its region, and publish the contents of `firestore.rules` in the Rules tab. Alternatively use `firebase deploy --only firestore:rules --project meal-plan-f56c5` with an authenticated Firebase CLI.
5. Test sign-in and save/reload before migrating your data.

Only the authenticated UID can read or write `users/{uid}/plans/current`. Transactions and revision rules prevent silent overwrites from another device. Plans are stored as JSON to preserve the original format, with a 900 KB application limit. Failed writes remain in browser storage scoped to project and UID. After a reload, pending changes require a backup and explicit cloud reload; import that backup to restore them. The current implementation does not automatically merge concurrent edits.

## GitHub Pages

Repository: https://github.com/alessiaatunimi/meal-plan

In repository Settings → Pages → Build and deployment, select **GitHub Actions**. Push the files to `main`; `.github/workflows/pages.yml` checks the JavaScript, runs synchronization tests, and deploys only `public/`. Expected URL after a successful deployment: https://alessiaatunimi.github.io/meal-plan/

All assets and manifest URLs are relative to support the repository subpath. No Firebase Hosting or server runtime is required. GitHub Pages serves the public interface; Firestore rules protect meal data.

## Migrate existing meals

1. Open the original app, wait for its latest cloud data, and click **Download backup**. Keep that file.
2. Open the new app and sign in to your intended Google account.
3. Click **Import backup** and select the JSON. Confirm replacement; the app downloads a backup of the previous plan first.
4. Wait for **Saved to cloud**, reload, and check both the checklist and planner. Verify from a second device using the same account.
5. Keep the old app available until verification succeeds. Its source and database have not been modified by this migration.

Local storage belongs to each origin and cannot transfer automatically. This repository contains no personal meal data.

## Weekly archive

The personal Google Sheets link is excluded from public files. **Export archive** downloads completed-week checked totals in Europe/Rome, compatible with the old archive payload's core fields. It excludes planned meals and the current week.

The old `/api/archive` endpoint and Sites-based Google Sheets automation are NOT deployed on GitHub Pages. Any existing automation continues to read the old app until it is migrated separately. A Firebase-backed scheduled exporter requires a separately configured trusted service or revised automation; do not expose private Firestore documents publicly to recreate that endpoint.

## Local verification

Run `npm run check` and `npm test` (Node 22+). Serve `public/` with `python3 -m http.server 8080 --directory public` and visit http://localhost:8080. Configure Firebase before live testing.

Tests cover backup validation, stale-revision conflicts, successful saves and failed-save recovery flags. Firebase authentication, deployed security rules, and cross-device behavior also require live project verification.

References: [Firebase web setup](https://firebase.google.com/docs/web/setup), [Google sign-in](https://firebase.google.com/docs/auth/web/google-signin), [Firestore transactions](https://firebase.google.com/docs/firestore/manage-data/transactions), [GitHub Pages workflows](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages).
