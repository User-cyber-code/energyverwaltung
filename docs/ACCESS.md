# Access for new users

## Roles (as in the UI)

| Account (`users.account_type`) | Who | Can |
|---|---|---|
| `lore_staff` (`tenant_id = NULL`) | LORE service team | Everything, across all customers. Can switch the view (top bar / *Einstellungen → Ansicht*) to see the open customer's portal as its admin or customer; the server then applies those smaller rights, and the history still names LORE. Customers never have this switch. |
| `customer_admin` | The customer's owner and up to two further admins | Everything inside the company: contracts, bills, company profile, accounts and rights |
| `customer` + `customer_role` | Customer users | Administrator/Bearbeiter: add, edit and delete contracts, edit location data · Buchhaltung/Prüfer: upload · Leser: read only |
| `employee` + `rights` (JSON) | Employee | Exactly the checkboxes set in "Mitarbeiter & Rechte" |

Rights are **re-read from the database on every request**: deactivate someone or remove a right, and it takes effect on that person's next click, not only at their next sign-in.

## Plans (`shared/plans.ts` – the only place to change them)

| Plan | Accounts | Meters (Zählpunkte) |
|---|---|---|
| `meters-20` (default) | 25 | 20 |
| `meters-40` | 25 | 40 |
| `meters-100` | 25 | 100 |
| `meters-200` | 25 | 200 |
| `meters-500` | 25 | 500 |

Prices are not set yet and hidden in the portal (`SHOW_PLAN_PRICES`).

Every customer may have up to 25 accounts (`USERS_PER_CUSTOMER`). The plans differ only in the fixed number of meters. Every supply contract counts as one meter. Within the package a customer adds meters without approval. When it is full, a new meter becomes a request; LORE's approval adds one extra (paid) meter. The customer can also request several extra meters at once. After changing the table, run `npm run db:seed` once in production.

## How a new customer gets access (implemented)

Nobody but the person themselves ever knows their password. Every step works in the browser **and** in the mobile app.

1. **LORE onboards the paying customer**: in the portal, either *Kunden → Neuen Kunden einladen* or *Einstellungen → Neuen Kunden einladen* (visible only to LORE staff).
   Company name + **plan** + admin name + e-mail → the server creates a separate tenant on that plan
   and the customer admin **without a password**, then e-mails a one-time link.
2. **The e-mail** (`InvitationService.inviteUser`) contains
   - `https://<portal>/invite/<token>` – choose your own password (valid 7 days, usable once),
   - `https://<portal>/app` – optional: install the app on Android / iPhone / PC.
3. **The customer admin** opens the link → sets the password → is signed in. If the store app is installed, the same link opens directly in the app (App Links / Universal Links).
4. **The customer admin invites employees**: *Einstellungen → Mitarbeiter & Rechte → Mitarbeiter hinzufügen*, password field **left empty** → invitation e-mail. (Typing a password still works, as before.) As many accounts as the plan allows; the server enforces the limit.
5. **Afterwards** everybody signs in at `/login` (or simply opens the app – the session lasts 12 hours).

Security: the token is 32 random bytes; the database only stores its SHA-256 hash. Accepted or expired links are rejected. Passwords are stored as scrypt hashes. The session is an httpOnly cookie signed with `SESSION_SECRET`.

E-mail delivery: enter `SMTP_HOST`, `SMTP_USER` and `SMTP_PASSWORD` of a mailbox in `.env.local` (Gmail: `smtp.gmail.com` and an app password, which needs 2-step verification), or `RESEND_API_KEY` with an own domain. Then restart the portal. Without either, nothing is sent and the portal shows the invitation link to copy.

Until then the portal also shows the link to the inviting person, who passes it on themselves.

**The very first LORE account:** on a local installation (`PUBLIC_APP_URL` = localhost) open the portal; while no LORE account exists it shows `/setup`, where you create it. On a public address this page stays closed (a stranger could claim the platform first), so use the command line:

```bash
npm run account:create -- --staff --email … --first … --last … --password "<≥ 12 characters>"
npm run account:create -- --company "Nordstern GmbH" --email admin@nordstern.de --first Anna --last Weber --password "<≥ 12 characters>"
```

## Selling it: browser or app – the customer decides

| The customer wants … | What they do | What you do |
|---|---|---|
| Browser only | Click the link in the e-mail | Nothing |
| App without a store | 📱 button in the top bar or `/app` → "Installieren" (Android/PC) or Share → "Zum Home-Bildschirm" (iPhone) | Nothing |
| Store app | Google Play / App Store | Publish once (`mobile/README.md`), set `PLAY_STORE_URL` / `APP_STORE_URL` |

## Alternative: managed login provider

If you don't want to run login yourself: **Clerk**, **Auth0**, **Kinde**, **Microsoft Entra ID**, or **Keycloak** (self-hosted, EU, GDPR-friendly). Then:

- The provider handles sign-in, 2FA, password reset, SSO with the customer's Microsoft/Google account.
- In our code, **only `AuthService.resolvePrincipal`** changes: instead of reading our cookie, it verifies the provider's token and looks up the user via `email` / `external_id` in `users`. Roles, rights, plans and tenants stay in our own database, and all services keep working unchanged.

Recommendation: the invite link is implemented and enough for now. Once enterprise customers want SSO, switch to Keycloak/Entra ID.

## Other suggestions (roadmap)

1. **Payment:** the four plans are in `shared/plans.ts` (meters and users per plan, enforced by `PlanLimits`). Still to do: Stripe Billing (subscription per tenant, webhook updates `tenants.plan_id`), and LORE changing a customer's plan in the UI.
2. **Store documents for real:** PDFs/logos in S3/R2 (EU region), with only the reference in the database. Today bills and photos are stored compressed in the database (`stored_files`), the logo as a data URL.
3. **"An Team-Support"** (Rechnungen): enter the real address in `shared/support.ts`; until then nothing is sent (attachment still to do).
4. ~~Tenant picker for LORE staff~~ – done: customer overview ("Kunden") plus a switcher in the sidebar.
5. ~~Letter import~~ – done: checked values go straight into the contract, the original is stored with it.
6. **Enforce view rights for employees** (`dashboard`, `invoicesView` … currently stored, but only edit/upload rights are enforced).
7. **Dashboard figures from the data** (chart, deadlines and fixed costs are static texts, as in the demo).
8. **Numeric columns** for prices/consumption (today text, because the UI allows "Offen").
9. **Postgres row-level security** as a second safety net for multi-tenancy, plus rate limiting on `/api/session/*`.
10. ~~Password reset~~ – done: `PasswordResetService`, same one-time links as invitations.
11. **Push notifications** in the app for contract deadlines (also strengthens the App Store review).
12. **"Konto löschen"** in Settings – required by Apple for apps with accounts.
