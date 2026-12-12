# Money Tracker

A private, English-language personal finance tracker built with React, TypeScript, and Vite. Its interface follows a modern paper-ledger design and includes monthly balances, weekly/monthly spending charts, category budgets, searchable transaction history, and edit/delete actions.

Income transactions keep category, income source, and destination account separate. Supported income sources include Salary, Freelance, Business, Investment, Gift, Refund, Sales, and Other. Destination accounts include cash, Vietnamese banks, and wallets such as MoMo, ZaloPay, VNPay, and ShopeePay.

Live demo: https://wenxuedi.github.io/money-tracker/

## Features

The app is split into four tabs (Overview, Transactions, Spending, Gold). On phones they move to a bottom tab bar.

- **Overview**: net worth (account balances plus the current value of your gold), the month's income, expenses and savings, a "Needs attention" list of monthly entries that are due and budgets running ahead of the month, balances for each account, and recent transactions.
- **Quick add**: type one line such as `cafe 35k momo`, `lương 15tr vcb`, `grab 50k hôm qua` or `rút 2tr vcb`. The app reads the amount, category, account, date and type, shows a preview, and saves on Enter. "Edit details" opens the full form instead. A line that starts with an account and an amount is money coming in: `momo 40k` adds 40,000 to MoMo, and `vcb 200k tiền lời` adds 200,000 to Vietcombank with "Tiền lời" as its category and source. With nothing after the amount, both are Other.
- **Adjust balance**: when an account in the app no longer matches the real one, open the slider button on its card (or "Adjust balance" above the accounts) and enter the balance you actually have. The difference is saved as a "Balance adjustment" entry. It changes the account's balance but is not counted as income, spending or budget use. Editing that entry opens the same form and recalculates the difference.
- **Categories**: type any category name, or pick one you have used before. A new name is kept for later and can get a budget limit.
- **Transactions**: add, edit, search and filter income, expenses and transfers, grouped by day. A transfer moves money between two accounts, such as withdrawing cash or topping up MoMo, and is not counted as income or spending.
- **Monthly repeats**: mark any entry "Repeat every month" to create a rule (rent, internet, salary). Each rule either adds itself automatically on its day or waits on the Overview for you to add or skip it.
- **Spending**: daily or 7-day spending chart (click a day to see what you spent), spending by category (click a category to see its expenses), and category budgets. Each budget shows a pace marker and a month-end projection, and warns when you are on track to go over. A six-month income and expense comparison is also included; click a month to open it.
- **Gold**: record gold purchases (type, quantity in chỉ or lượng, price paid) and compare them with live buy-back prices from vang.today and PNJ, refreshed every 5 minutes. A purchase can optionally record its payment from an account. It is stored as a transfer into "Gold", so it lowers that account's balance without counting as spending.
  - Local shop gold (e.g. "Nguyễn Đầy Chín · Vàng nữ trang 99") has no public price feed. Each local type either follows a similar live price plus a fixed difference per chỉ, or uses a price you enter by hand.
  - **Value over time**: a 1M/3M/1Y chart of what your holdings are worth against what you paid, updated every day. It uses a year of daily prices from vang.today. PNJ and local shop prices are recorded daily from the day you start using the app. Before that day they are estimated from the SJC ring price trend.
- **Installable (PWA)**: add the app to your home screen. A service worker caches the app shell so it opens offline.
- Amounts in VND with comma thousand separators. Entries saved with older Vietnamese labels are shown in English.
- Data is saved in `localStorage` and, optionally, synced to Google Drive `appDataFolder` after OAuth sign-in. The Google profile picture is used as the app logo and favicon.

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

The app starts with an empty ledger. Transactions, budgets, gold and monthly repeats are stored in the browser's `localStorage` under:

- `giay-bac-transactions-v1`
- `money-tracker-budget-limits-v1`
- `money-tracker-gold-v1`: gold purchases. The last fetched prices are cached in `money-tracker-gold-prices-v1`, local shop gold types in `money-tracker-gold-local-v1`, a year of daily price history (fetched once a day) in `money-tracker-gold-history-v1`, and daily PNJ and local price snapshots in `money-tracker-gold-snapshots-v1`.
- `money-tracker-recurring-v1`: monthly repeat rules.
- `money-tracker-profile-picture-v1`: the cached Google profile picture used as logo and favicon.

Local browser data is not shared across devices unless Google Drive sync is connected. The Drive backup holds transactions, budgets, gold, local gold types, monthly repeats and price snapshots. When you connect, both sides are merged by id.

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

In **Settings → Pages**, configure Pages to use **GitHub Actions** as the build source. On a free GitHub plan, Pages only serves public repositories; a private repository needs GitHub Pro or higher.

Vite environment variables are compiled into the public frontend bundle. Do not add OAuth client secrets or access tokens to repository variables or source files.

## Project structure

- `src/App.tsx`: app state, persistence, Drive sync, tabs and the OAuth gate.
- `src/Overview.tsx`, `src/spending.tsx`, `src/gold.tsx`, `src/TransactionList.tsx`: the tab contents.
- `src/TransactionModal.tsx`, `src/AdjustBalanceModal.tsx`, `src/BudgetLimitsModal.tsx`, `src/RecurringModal.tsx`, `src/MonthPicker.tsx`, `src/QuickAdd.tsx`: forms and pickers.
- `src/ledger.ts`: transaction types, storage, formatting, dates and totals.
- `src/recurring.ts`, `src/budget.ts`, `src/quickParse.ts`: monthly repeat rules, budget pace, and the quick add parser.
- `src/goldData.ts`, `src/goldPrices.ts`, `src/GoldValueChart.tsx`: stored gold data, live prices and history, and the value chart.
- `src/accountData.ts`, `src/accounts.tsx`, `src/categoryIcons.ts`: account names, logos and the account picker, plus category icons.
- `src/googleDrive.ts`: Google Identity Services, Drive access, backup, and session token handling.
- `src/favicon.ts`, `src/BrandMark.tsx`: the profile picture as logo and favicon.
- `src/App.css`, `src/index.css`: visual system, design tokens, responsive layout.
- `public/manifest.webmanifest`, `public/sw.js`, `public/icons/`: PWA manifest, service worker and install icons.
- `public/logos/`: official app icons of each bank and e-wallet (128 px, from the App Store listing of each app).
- `.github/workflows/deploy-pages.yml`: GitHub Pages build and deployment workflow.
