# Money Tracker

A private, English-language personal finance tracker built with React, TypeScript, and Vite. Its interface follows a modern paper-ledger design and includes monthly balances, weekly/monthly spending charts, category budgets, searchable transaction history, and edit/delete actions.

Income transactions keep category, income source, and destination account separate. Supported income sources include Salary, Freelance, Business, Investment, Gift, Refund, Sales, and Other. Destination accounts include cash, Vietnamese banks, and wallets such as MoMo, ZaloPay, VNPay, and ShopeePay.

Live demo: https://wenxuedi.github.io/money-tracker/

## Features

- Track income and expenses in a clean monthly dashboard.
- Add, edit, search, filter, and delete transactions.
- Choose a month directly from the calendar picker.
- View spending by day or week with responsive charts.
- Set monthly category budgets and track remaining or exceeded amounts.
- Record gold purchases (type, quantity in chỉ or lượng, price paid) and compare them with live buy-back prices from vang.today and PNJ, refreshed every 5 minutes. Gold from local shops (e.g. vàng nhẫn địa phương, or a named shop and type such as "Nguyễn Đầy Chín · Vàng nữ trang 99") has no public price feed, so each local type either follows a similar live price plus a fixed difference per chỉ (e.g. PNJ 99% jewelry − 100,000), updating automatically, or uses a price you enter by hand, with a reminder when that price is more than 3 days old.
- Format VND amounts with comma thousand separators (e.g. ₫1,250,000).
- Preserve legacy income categories and source information, and display entries saved with older Vietnamese labels in English.
- Save data locally in `localStorage`.
- Optionally sync private data to Google Drive `appDataFolder` after OAuth sign-in.
- Reuse short-lived OAuth sessions in `sessionStorage` for reload support.
- Display the authenticated Google profile name and picture.

## Run locally

```bash
npm install
npm run dev
```

Open the local URL printed by Vite. Verify a production build with:

```bash
npm run build
npm run lint
```

## Data storage

The app starts with an empty ledger. When Google Drive is not connected, transactions and budgets are stored in the browser's `localStorage` under:

- `giay-bac-transactions-v1`
- `money-tracker-budget-limits-v1`
- `money-tracker-gold-v1` (gold purchases; the last fetched prices are cached in `money-tracker-gold-prices-v1`; local shop gold types and their prices in `money-tracker-gold-local-v1`)

Local browser data is not automatically shared across devices or browsers.

## Google Drive sync and privacy

After the user explicitly signs in, each change is debounced briefly and synced to a private JSON file in Google Drive's hidden `appDataFolder`. The app only requests `drive.appdata`, `openid`, `email`, and `profile` scopes.

OAuth access tokens are not stored in `localStorage` or committed to source control. Short-lived tokens are cached in tab `sessionStorage` and removed when the session expires or the user disconnects. On every reload, the app verifies the Google account email against the configured allowlist before opening the dashboard.

1. Create a Google Cloud project and enable the Google Drive API.
2. Configure the OAuth consent screen.
3. Add the allowed Google account as a Testing user when the consent screen is in Testing mode.
4. Create an OAuth 2.0 **Web application** client.
5. Add local origins such as `http://localhost:5173` and `http://127.0.0.1:5173`.
6. Add the production origin `https://wenxuedi.github.io`.
7. Copy `.env.example` to `.env.local` and set:

```env
VITE_GOOGLE_CLIENT_ID=your-web-oauth-client-id.apps.googleusercontent.com
VITE_GOOGLE_ALLOWED_EMAIL=your-google-account@example.com
```

Restart Vite after changing environment variables.

## GitHub Pages deployment

The included workflow `.github/workflows/deploy-pages.yml` builds and deploys the app whenever changes are pushed to `main`.

Configure these repository variables under **Settings → Secrets and variables → Actions → Variables**:

- `VITE_GOOGLE_CLIENT_ID`
- `VITE_GOOGLE_ALLOWED_EMAIL`

The workflow will fail rather than publish an unrestricted dashboard if either variable is missing.

In **Settings → Pages**, configure Pages to use **GitHub Actions** as the build source.

Vite environment variables are compiled into the public frontend bundle. Do not add OAuth client secrets or access tokens to repository variables or source files.

## Project structure

- `src/App.tsx` — dashboard, transaction state, forms, filters, budgets, and OAuth gate.
- `src/gold.tsx` / `src/goldData.ts` — gold holdings section, live price fetching, and stored gold data.
- `src/googleDrive.ts` — Google Identity Services, Drive access, backup, and session token handling.
- `src/App.css` — paper-ledger visual system and responsive layout.
- `src/index.css` — global styles and design tokens.
- `public/logos/` — official app icons of each bank and e-wallet (128 px, from the App Store listing of each app).

- `.github/workflows/deploy-pages.yml` — GitHub Pages build and deployment workflow.