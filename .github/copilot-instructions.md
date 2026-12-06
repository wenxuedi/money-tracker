# Project Notes

- Giấy Bạc is a Vietnamese personal money tracker built with React, TypeScript, and Vite.
- Keep transaction data private. Use browser localStorage by default and the user's private Google Drive appDataFolder only after explicit OAuth sign-in; do not add a custom remote service or public data store.
- Enforce the configured Google email allowlist before showing the dashboard. Never persist OAuth access tokens in localStorage or source control.
- Reuse the paper-ledger visual language in `src/App.css` and existing dashboard patterns in `src/App.tsx`.
- Run `npm run build` after changes to verify TypeScript and the production bundle.