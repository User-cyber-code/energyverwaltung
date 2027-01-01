# LORE Energieportal (SaaS)

Customer portal for energy contracts, meters, locations and bills, with AI document recognition.
The interface is identical to the live demo. Behind it are now a real backend, a database and multi-tenancy.

- **Diagrams (UML, classes, ER, sequences):** [docs/diagrams.md](docs/diagrams.md)
- **User access, onboarding, roadmap:** [docs/ACCESS.md](docs/ACCESS.md)
- **How to use the portal (Arabic):** [docs/ANLEITUNG-AR.md](docs/ANLEITUNG-AR.md)
- **Many users, measured speed:** [docs/PERFORMANCE.md](docs/PERFORMANCE.md)

## Put the portal online (real operation)

[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/User-cyber-code/energyverwaltung)

Creates the portal from [`render.yaml`](render.yaml) with login and the real database. Render asks for `DATABASE_URL` and `GEMINI_API_KEY`; both stay in Render and never in this repository. On the free plan the portal sleeps after 15 idle minutes and needs about a minute to wake up; the data is kept in the database.

## Try it in the browser (demo data)

[![Open in GitHub Codespaces](https://github.com/codespaces/badge.svg)](https://codespaces.new/User-cyber-code/energyverwaltung)

Click the button, then **Create codespace**. The first start takes a few minutes; then the portal opens in a new tab. It runs with demo data only and without any key.

![View switch in the settings](docs/screenshots/49-ansicht-auswahl.png)

## Quick start

```bash
npm install
cp .env.example .env.local      # then set SESSION_SECRET
npm run dev                     # http://localhost:3000
```

Without `DATABASE_URL`, an embedded PostgreSQL (PGlite) under `.data/pglite` is used, migrated automatically and filled with the demo data. You don't need to install anything else.

| Command | Purpose |
|---|---|
| `npm run dev` / `build` / `start` | Develop / build / run in production |
| `npm test` | All rules and services, every address of the API (without login, from foreign websites, with the ids of another customer) and the code itself (comments, copied blocks, secrets, diagrams) on an in-memory database |
| `npm run docs:diagrams` | Draws the class and database diagrams in `docs/diagrams.md` from the code |
| `npm run test:load` | Load test against a **local** PostgreSQL, see [docs/PERFORMANCE.md](docs/PERFORMANCE.md) |
| `npm run typecheck` · `npm run lint` | TypeScript and ESLint |
| `npm run db:generate` | Create a new SQL migration after changing `server/db/schema.ts` |
| `npm run db:migrate` · `npm run db:seed` | Migrate the production database, write the plans (+ demo data when `DEMO_MODE=true`) |
| `npm run account:create -- …` | Create a new customer (tenant + admin) or a LORE staff member, see [docs/ACCESS.md](docs/ACCESS.md) |

Node.js ≥ 22.13 is required. On Windows, keep the project in a **short path** (e.g. `C:\dev\lore`), because Next.js/Turbopack otherwise hits the Windows 260-character path limit during `next build`.

## Where do the keys go?

**Only in `.env.local`** (locally) or in your hosting provider's secret store (production). **Only one file reads them:** [`server/config/env.ts`](server/config/env.ts). It validates the values on startup (production refuses to start without a strong `SESSION_SECRET`).

| Variable | Meaning |
|---|---|
| `ANTHROPIC_API_KEY` | Claude key for the real AI recognition. Empty = sample results in demo mode; in real operation the portal says that the recognition is not set up. |
| `ANTHROPIC_MODEL` | Default `claude-haiku-5-5` |
| `GEMINI_API_KEY` | Google Gemini instead of Claude; used only when `ANTHROPIC_API_KEY` is empty. The free quota is for own tests only; portals for customers in the EU need Google's paid service. |
| `GEMINI_MODEL` | Default `gemini-3.5-flash-lite` |
| `CONTACT_NAME`, `CONTACT_ROLE`, `CONTACT_PHONE`, `CONTACT_EMAIL` | Contact person shown to customers; empty name = hidden |
| `GHOSTSCRIPT_PATH` | Optional: Ghostscript program; shrinks scanned PDF bills further. Photos are always shrunk (WebP), PDFs always too (scans inside are scaled down, the rest is packed with Brotli) |
| `DATABASE_URL` | PostgreSQL, e.g. Supabase (guide: [docs/SUPABASE.md](docs/SUPABASE.md)). Empty = local PGlite |
| `DATABASE_SSL_CA` | Optional: database CA certificate, so the server certificate is verified too |
| `DATABASE_POOL_SIZE` | Database connections per portal server, default 10. Servers × this number must stay below the limit of the database |
| `SESSION_SECRET` | ≥ 32 random characters, signs the login cookie |
| `DEMO_MODE` | `true` = demo access switch and demo reset. `false` = login only via `/login` |
| `PUBLIC_APP_URL` | Public address of the portal; used in invitation links |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD` | E-mail delivery through a normal mailbox (TLS, port 465), e.g. Gmail with an app password |
| `RESEND_API_KEY` | Alternative to SMTP: Resend.com. Both empty = nothing is sent, the portal shows the invitation link and the e-mail is printed in the server log |
| `MAIL_FROM` | Sender; empty = `LORE Energy <SMTP_USER>` |
| `PLAY_STORE_URL`, `APP_STORE_URL`, `ANDROID_APK_URL` | Download links on `/app` once the app is published |
| `ANDROID_CERT_SHA256`, `IOS_APP_ID` | Let invitation links open the store app directly |

The browser never sees a key. The AI call runs only on the server ([`server/ai/ClaudeDocumentAnalyzer.ts`](server/ai/ClaudeDocumentAnalyzer.ts)).

**Impressum and Datenschutz:** both pages show sample values (`Musterfirma GmbH`, zeros; address and e-mail blank). Replace them in [`shared/legal.ts`](shared/legal.ts) before customers use the portal and have both texts checked by a lawyer.

## Meter readings from photos and bills

1. **Photo of any meter** (Zählpunkte → "Zählerfoto hochladen", works with the phone camera): the AI reads the meter number and the reading, finds the meter among all buildings of the customer, stores the compressed photo with that meter and saves the reading with the date. The first reading is the start value; every later one shows the consumption since the previous real reading.
2. **Bill** ("Abrechnung hochladen", PDF or photos of the pages): the AI reads meter, period, amount and every reading with its *Ableseart* (customer, network operator, calculated, previous bill, estimated – translated with the bill's own legend). The bill is stored with the meter's contract and listed there and under "Rechnungen". Without a meter number, MaLo-ID or address decide, but only if the match is clear. Whoever may upload can also delete bills and photos; the file and the readings taken from it go with them. Estimated or unclear readings keep the bill "In Prüfung" until the customer's admin or LORE confirms them in the contract ("Prüfen").
3. **Check**: if the supplier billed an **estimated** reading (C/E) and the customer's photos prove the real value, a change request "Zählerstand (Schätzung in Abrechnung)" is filed for LORE automatically, so LORE can claim the correction.
4. **Storage**: every file is compressed before it is stored (`stored_files`), and is unpacked again on download (`/api/files/:id`).

Code: [`server/services/MeterReadingService.ts`](server/services/MeterReadingService.ts), rules in [`server/portfolio/MeterReadings.ts`](server/portfolio/MeterReadings.ts), tests in [`tests/meterReadings.test.ts`](tests/meterReadings.test.ts) and [`tests/compression.test.ts`](tests/compression.test.ts).

## Supplier letters, downloads, forgotten passwords

- **Supplier letters** (KI-Center → "Schreiben analysieren"): the AI recognises the type (price change, cancellation, confirmation, meter swap), the portal suggests the contract and the new values. After the user has checked them, they are written into the contract at once and the original is stored with it; the note at the file keeps old → new values and the effective date. Rules: [`shared/letterChanges.ts`](shared/letterChanges.ts).
- **Bill downloads** (Rechnungen): every bill as one PDF (photographed pages are put together), or all bills of a year as ZIP. The year comes from the date printed on the bill.
- **"Passwort vergessen"** (login page): e-mails a one-time link, valid for 24 hours. This needs SMTP or Resend. Without it, LORE creates the link in the customer overview and passes it on. A new password signs out all other devices.

![Letter check](docs/screenshots/86-schreiben-pruefen.png)

Plan prices are hidden in the portal for now; switch `SHOW_PLAN_PRICES` in [`shared/plans.ts`](shared/plans.ts) to show them again.

## WhatsApp, one-click mails, rights, intelligence

- **WhatsApp inbox** (Dokumente → "WhatsApp-Eingang"): every customer has an own number. Only released phone numbers may send. A clear meter photo is booked at once, an unclear one waits as a question ("Rückfrage") and nothing is booked before somebody confirms it. In the demo, "Zählerfoto senden" plays a message without WhatsApp.
  Set-up in Meta for Developers: create the app, add WhatsApp and the numbers, subscribe the webhook `<PUBLIC_APP_URL>/api/whatsapp/webhook` to the field `messages`, enter the `WHATSAPP_*` values (`.env.example`), then assign number and Phone Number ID to the customer in the portal (as LORE).
- **Autopilot**: prepared mails for the grid operator (last reading) and the bookkeeping (bill as attachment), sent with one click. The status shows sent, confirmed and overdue. Needs SMTP or Resend. Texts: [`shared/dispatchText.ts`](shared/dispatchText.ts).
- **Accounts**: the owner invites up to two further admins, every admin creates employees with a role (`ROLE_RIGHTS` in [`shared/domain.ts`](shared/domain.ts)) and, if wanted, only some sites. The number of accounts per customer is `USERS_PER_CUSTOMER` in [`shared/plans.ts`](shared/plans.ts).
- **LORE Intelligence** (Kosten): compares the customer's own sites with the same use per m², lists things to check and bundles contracts with a near deadline. Rules and limits: [`server/portfolio/Intelligence.ts`](server/portfolio/Intelligence.ts). It never shows market prices or promises savings, because the portal has no source for them.
- **Power of attorney** (Anfragen → Vollmachten): one per site, signed on the screen, stored as PDF. The text is in [`shared/powerOfAttorney.ts`](shared/powerOfAttorney.ts); have a lawyer check it.

## Security

| Protection | Where |
|---|---|
| Customers are separated in every query; a test tries every address with the ids of another customer | `server/services`, `tests/api.test.ts` |
| Passwords are stored as scrypt hashes; 8 wrong passwords per account and 200 per internet address lock the login for 15 minutes, also with several servers | `server/auth` |
| Login cookie: signed, not readable by scripts, HTTPS only, ends with a password change | `server/auth/sessionToken.ts` |
| Changes started by a foreign website are refused; size limits for every request | `server/http/apiRoute.ts` |
| Content-Security-Policy, HSTS and other headers; nothing is loaded from foreign servers | `next.config.ts` |
| At most 200 documents per customer in 15 minutes for the AI (costs) | `AiDocumentService` |
| Keys only in the server's environment; a test searches the repository for keys | `tests/codeQuality.test.ts` |

Not done yet: a penetration test by an outside company and a second login factor.

## Folder structure

```
app/                 Next.js: page.tsx (portal), login/, invite/[token]/, app/ (download page),
                     .well-known/ (app links), api/** (thin route handlers), forgot-password/
frontend/            UI only: PortalApp, views/, dialogs/, layout/, components/, api/portalApi.ts,
                     pwa/ (install prompt), standalone/ (download + invitation pages)
mobile/              Flutter app for Android and iPhone – see mobile/README.md
public/              manifest.webmanifest, sw.js (service worker), offline.html, icons/
shared/              Used by both sides: domain types (DTOs), permissions.ts, field lists
server/
  config/env.ts      the only place that reads environment variables
  db/                schema.ts (tables), client.ts (connection), seed.ts, migrations/, scripts/
  auth/              AuthService (login, session), sessionToken (HMAC cookie), password (scrypt)
  services/          one service per domain: Contract, Location, Invoice, ChangeRequest,
                     Company, Employee, Invitation, PasswordReset, AiDocument, MeterReading, PortalQuery, WhatsApp,
                     Dispatch (one-click mails), PowerOfAttorney, Demo + AuditLog + inputs (zod)
  ai/                DocumentAnalyzer interface, Claude and Gemini implementations, demo implementation
  billing/           PlanLimits (enforces meters/users per plan; the plans themselves are in shared/plans.ts)
  portfolio/         PortfolioFigures: dashboard numbers, chart, deadlines, location figures – calculated from the contracts
                     MeterReadings: meter matching, real vs. estimated (Ableseart A–E), consumption, corrections
  storage/           FileCompressor: photos → WebP (max. 1600 px), PDFs → smaller scans inside (shrinkPdf) + Brotli
  whatsapp/          WhatsApp Business Platform: receiving files, answers
  pdf/               the signed power of attorney
  mail/              Mailer interface: ResendMailer (production) or LogMailer (development)
  http/              apiRoute(): session → validation → service → snapshot/error
tests/               Vitest
components/ui, vendor   unchanged from the demo
app/globals.css  the whole look in one file: colours, sizes and radii as variables at the top
frontend/components/PortfolioMap.tsx   head of the dashboard: map with one light per city, choice of a country
frontend/components/map/   the map itself; europe.json is written by scripts/build-map.mjs (Natural Earth, public domain)
shared/places.ts   finds city and country from the address text, without an outside service
shared/cities.ts   the known cities; add a line here to know another town exactly
app/fonts/       typeface Figtree with its licence (served by the portal itself, no request to a font service)
```

### Principles

- **One rule, one place.** "Who may do what" lives in `shared/permissions.ts` only. The UI uses it for the familiar messages, and the services use exactly the same function for enforcement.
- **The server is the single source of truth.** Every change returns the new `PortalSnapshot`, and the UI just renders it. There's no `localStorage` and no duplicated logic.
- **Multi-tenant.** Every table has a `tenant_id`. Every service query filters by the signed-in user's tenant. A test proves that nobody can access someone else's data.
- **Everything is logged.** Every change writes an `audit_entries` row in the same transaction.
- **Replaceable dependencies.** AI (`DocumentAnalyzer`) and mail (`Mailer`) are interfaces. Tests and demo use the simple implementations.
