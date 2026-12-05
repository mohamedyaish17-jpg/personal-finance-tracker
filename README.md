# My Money Manager: Personal Finance Tracker (Web)

A complete, responsive personal finance web app built with **HTML5, CSS3 and vanilla JavaScript (ES modules)**, using **Supabase** for authentication and the database, **Chart.js** for charts and **Lucide** for icons. No build step and no framework: upload the folder to any static host and it works.

It uses your **existing `transactions` table and its RLS policies unchanged**, and adds three new tables (settings, savings goals, budgets) through a separate migration.

---

## 1. Features

| Area | What you get |
|---|---|
| **Auth** | Register, login, logout, forgot password, password reset page, persistent sessions, protected pages, expired-session handling, "log out of all devices" |
| **Dashboard** | Total Balance / Income / Expenses / Savings (all time), current month vs previous month, income vs expenses chart (6 months), savings progress chart (12 months) + goals, recent transactions, monthly spending summary (budget used, average per day, projection), spending by category |
| **Transactions** | Add / edit / delete (with confirmation) / view details, search, filter by type, category and date range, sort (newest, oldest, amount), monthly grouping with month totals, pagination, table on desktop and cards on mobile, CSV export of the filtered list |
| **Analytics** | Monthly income, monthly expenses, savings growth, expense category breakdown, income vs expense comparison, daily spending, 12-month trends, month and year picker |
| **Reports** | Monthly report with income, expenses, savings, balance, highest spending category, largest transaction, average daily expenses and transaction count, plus breakdowns and the full transaction list. **Export PDF** (jsPDF + AutoTable), **export CSV**, print |
| **Savings goals** | Create, edit and delete goals (name, target, saved, target date, description, colour), progress bars, percentage, days left, monthly amount needed, add or withdraw money, and optionally record the deposit as a saving transaction |
| **Budgets** | Total monthly budget and per-category budgets, progress ring and bars, warnings at **80%** and **100%**, remaining per day, unbudgeted spending, copy last month's budgets |
| **Settings** | Profile and display name, email change, currency (default **MVR**, display only, no conversion), theme (light, dark or system), password change (checks your current password first), export all data, logout |
| **UX** | Light and dark mode, sidebar on desktop, collapsed icon sidebar on tablet, bottom navigation with an Add button on phones, modals become bottom sheets on phones, toasts, loaders, skeletons, empty states, inline validation, smooth transitions, instant updates (no page reloads, and other open tabs stay in sync), keyboard shortcut **N** to add a transaction |

---

## 2. Project structure

```
personal-finance-tracker/
├── index.html               Landing page
├── login.html               Sign in
├── register.html            Create account
├── forgot-password.html     Request a reset link
├── reset-password.html      Choose a new password (target of the email link)
├── dashboard.html
├── transactions.html
├── analytics.html
├── reports.html
├── savings.html
├── budgets.html
├── settings.html
├── serve.json               Local dev server config (keeps .html URLs)
├── assets/favicon.svg
├── css/
│   ├── style.css            Design tokens, light/dark themes, app shell, auth + landing
│   ├── components.css       Buttons, forms, modals, toasts, tables, badges, progress…
│   ├── dashboard.css        Page layouts (dashboard, analytics, reports, goals, budgets, settings)
│   └── responsive.css       Tablet/phone layouts, bottom nav, print stylesheet
├── js/
│   ├── config.js            ← YOUR Supabase URL + anon key go here
│   ├── supabase.js          Shared Supabase client (+ service-role key guard)
│   ├── auth.js              Route protection, session/expiry handling, auth pages
│   ├── data.js              All database reads/writes + validation + change events
│   ├── layout.js            Sidebar, top bar, bottom nav, theme, auth bootstrap
│   ├── transaction-form.js  Add/Edit modal, details view, delete confirmation
│   ├── charts.js            Chart.js theme + helpers
│   ├── utils.js             Formatting (currency/dates), toasts, modals, CSV, validation
│   ├── theme-init.js        Applies the saved theme before first paint
│   ├── auth-redirect.js     Forwards recovery links that land on index.html
│   ├── landing.js
│   ├── dashboard.js
│   ├── transactions.js
│   ├── analytics.js
│   ├── reports.js
│   ├── savings.js
│   ├── budgets.js
│   └── settings.js
└── database/
    ├── additional_schema.sql      ← RUN THIS (new tables + RLS)
    └── transactions_reference.sql  Reference only (existing table); do NOT run on your project
```

---

## 3. Connect Supabase

### 3.1 Run the migration
1. Open **Supabase Dashboard → SQL Editor → New query**.
2. Paste the contents of `database/additional_schema.sql` and click **Run**.
   * It creates `user_settings`, `savings_goals` and `budgets`, each with a UUID primary key, `user_id → auth.users` (on delete cascade), `created_at`, constraints, **Row Level Security enabled** and owner-only SELECT/INSERT/UPDATE/DELETE policies.
   * It does **not** change the `transactions` table or its policies. It only adds an index on `(user_id, occurred_at)` if one is missing.
   * You can run it again safely.
3. Check it worked:
   ```sql
   select tablename, rowsecurity from pg_tables where schemaname = 'public';
   select tablename, policyname, cmd from pg_policies where schemaname = 'public' order by 1, 2;
   ```

> Setting up a **brand-new** Supabase project with no `transactions` table yet? Run `database/transactions_reference.sql` first, then `additional_schema.sql`. Never run the reference file on a project that already has the table.

### 3.2 Add your keys
1. **Project Settings → API** (or **API Keys**): copy the **Project URL** and the **anon / publishable** key.
2. Open `js/config.js` and replace the two placeholder values:
   ```js
   export const SUPABASE_URL = 'https://abcd1234.supabase.co';
   export const SUPABASE_ANON_KEY = 'eyJhbGciOi...';   // or sb_publishable_...
   ```
3. **Never** use the `service_role` / `sb_secret_…` key. The app refuses to start and shows a warning if it sees one.

Until the keys are filled in, every page shows a "Connect your Supabase project" screen instead of failing silently.

### 3.3 Auth settings (required for email links)
In **Authentication → URL Configuration**:

| Setting | Value |
|---|---|
| **Site URL** | Your deployed URL, e.g. `https://my-money.onrender.com` (use `http://localhost:3000` while developing) |
| **Redirect URLs** | Add every origin you use, with a wildcard: `http://localhost:3000/**`, `https://my-money.onrender.com/**` |

The app sends these redirect targets:
* Sign-up confirmation → `login.html?confirmed=1`
* Password reset → `reset-password.html`
* Email change → `settings.html`

If an address is not in the Redirect URLs list, Supabase falls back to the Site URL. If a recovery link lands on `index.html`, the app forwards it to `reset-password.html` automatically.

Optional, in **Authentication → Providers → Email**:
* **Confirm email** ON (recommended): new users must click the link before signing in. OFF: they go straight to the dashboard.
* Supabase's built-in email sender is rate-limited. For real use, set up custom SMTP under **Authentication → SMTP Settings**.

---

## 4. Run locally

ES modules do not load from `file://`, so serve the folder over HTTP:

```bash
cd personal-finance-tracker
npx serve .                 # → http://localhost:3000  (serve.json keeps .html URLs)
# or
python3 -m http.server 3000
```

Open `http://localhost:3000`, create an account, and start adding transactions.

---

## 5. Deploy (static hosting, no build step)

The app is plain static files. Make sure your deployed URL is added to Supabase **Redirect URLs** (section 3.3).

### Render (Static Site)
1. Push the folder to a GitHub or GitLab repo.
2. Render Dashboard → **New → Static Site**, then pick the repo.
3. **Build command:** leave empty (or `echo "no build"`). **Publish directory:** `.` (or the subfolder path if the app is not at the repo root).
4. Deploy, then add `https://<name>.onrender.com/**` to the Supabase Redirect URLs and set it as the Site URL.

### Netlify
* Drag and drop the folder onto **app.netlify.com/drop**, or connect the repo with an empty build command and publish directory `.`.

### Vercel
* `npx vercel` inside the folder, or import the repo. Framework preset **Other**, no build command, output directory `.`.

### GitHub Pages
* Push to a repo → **Settings → Pages → Deploy from branch** (`main`, root). The URL is `https://<user>.github.io/<repo>/`. Add `https://<user>.github.io/<repo>/**` to the Redirect URLs. Relative paths are used everywhere, so subfolder hosting works.

The anon key in `config.js` is public by design. Row Level Security is what keeps each user's data private, so keep RLS enabled on every table.

---

## 6. Testing checklist

**Setup**
- [ ] With placeholder keys, any page shows the "Connect your Supabase project" screen.
- [ ] With real keys, `/dashboard.html` redirects to `login.html?next=dashboard.html` when signed out.

**Authentication**
- [ ] Register with a weak password: an inline error appears. A strong one creates the account (plus a confirmation email if enabled).
- [ ] Login with a wrong password shows "Incorrect email or password". Correct credentials open the dashboard.
- [ ] Reload the page or close and reopen the browser: you are still signed in.
- [ ] Forgot password: the email arrives, the link opens `reset-password.html`, you set a new password, and you're sent back to login with a success message.
- [ ] Settings → Change password with a wrong current password shows an error. With the right one, it succeeds.
- [ ] Log out sends you to login, and the Back button can't reopen protected pages.

**Data and security (use two accounts, A and B)**
- [ ] A's transactions, goals and budgets never appear for B.
- [ ] Supabase Dashboard → Authentication → Policies shows RLS **enabled** on `transactions`, `user_settings`, `savings_goals` and `budgets`.

**Transactions**
- [ ] Add an expense, an income and a saving. Dashboard cards, charts and recent list update immediately without a reload.
- [ ] Rows store `id` (UUID text), `user_id` (your auth id), a positive `amount`, `kind`, `occurred_at` and `month` (YYYY-MM), plus `note`.
- [ ] Edit changes the type, category, amount and date. The month moves if the date changes month.
- [ ] Delete asks for confirmation and then removes the row.
- [ ] Search, type, category and date filters, sorting, pagination and CSV export all work. Mobile shows cards.

**Analytics, reports, goals, budgets, settings**
- [ ] Changing the month or year updates every chart.
- [ ] The report shows all 8 metrics, and the PDF and CSV downloads open correctly.
- [ ] Create a goal, add money (optionally recorded as a saving transaction), withdraw, edit and delete it.
- [ ] Set a total budget and a category budget, then spend past 80% (amber) and 100% (red) to see the warnings. Copy last month works.
- [ ] Switching the currency to USD shows `$` everywhere with no conversion. Switching to dark or system theme persists after reload.

**Devices**
- [ ] Phone (iOS Safari, Android Chrome): bottom nav, the center + button, the More sheet, bottom-sheet modals, and no sideways scrolling.
- [ ] Tablet: icon-only sidebar. Desktop: full sidebar.

---

## 7. How the data is written

```js
// js/data.js → createTransaction()
const userId = (await supabase.auth.getSession()).data.session.user.id; // never from the form
{
  id: crypto.randomUUID(),          // text primary key
  user_id: userId,
  category: 'Food',                 // must belong to the chosen type
  amount: 125.5,                    // positive, max 2 decimals, ≤ numeric(14,2)
  note: 'Lunch' | null,             // ≤ 500 chars
  kind: 'expense' | 'income' | 'saving',
  occurred_at: '2026-12-05T08:30:00.000Z',
  month: '2026-12'                  // YYYY-MM in the user's local time
}
```

Totals follow the spec: **Balance = Income − Expenses − Savings**.

Budgets: one row per `(user, month, category)`. The special category `__total__` is the overall monthly budget.

---

## 8. Known limitations
* **Currency** is display-only. Switching from MVR to USD changes the symbol, not the numbers.
* **PDF export** uses jsPDF's built-in Helvetica font, which can't draw non-Latin characters (e.g. Thaana). Those characters show as `?` in the PDF. Print → "Save as PDF" keeps them.
* **Account deletion** needs a server-side function with the service role key, so it isn't offered in the browser.
* The app loads Supabase, Chart.js, Lucide, jsPDF and the Inter font from public CDNs, so it needs an internet connection.
* Settings, goals and budgets need `additional_schema.sql`. Without it, the dashboard and transactions still work, and you see a reminder.
