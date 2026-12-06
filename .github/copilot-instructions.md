# Project Notes

- Money Tracker is an English-language personal money tracker (amounts in VND) built with React, TypeScript, and Vite.
- Keep the legacy storage identifiers (`giay-bac-transactions-v1`, `giay-bac-data.json`, `giay-bac-backup`) unchanged so existing local and Google Drive data still loads.
- Keep transaction data private. Use browser localStorage by default and the user's private Google Drive appDataFolder only after explicit OAuth sign-in; do not add a custom remote service or public data store.
- Enforce the configured Google email allowlist before showing the dashboard. Never persist OAuth access tokens in localStorage or source control.
- Reuse the paper-ledger visual language in `src/App.css` and existing dashboard patterns in `src/App.tsx`.
- Run `npm run build` after changes to verify TypeScript and the production bundle.