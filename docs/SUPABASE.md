# Connecting the portal to Supabase

The portal uses Supabase **only as a PostgreSQL database**. Login, invitations and permissions stay in the portal's own server code (`server/auth`, `server/services`), so no Supabase keys (anon/service role) are needed and none get into the browser.

## 1. Create the project

1. On supabase.com → **New project**. Region: **Frankfurt (eu-central-1)**, because of GDPR and short distances to German customers.
2. Write down the database password (you need it in step 2).

## 2. Set the connection

Supabase → **Connect** → tab **"Session pooler"** → copy the URI and put the password into it. Put the address into `.env.local`, or into the hosting provider's secrets:

```
DATABASE_URL=postgresql://postgres.<project-id>:<password>@aws-0-eu-central-1.pooler.supabase.com:5432/postgres
DEMO_MODE=false
SESSION_SECRET=<at least 32 random characters>
PUBLIC_APP_URL=https://portal.<your-domain>.de
```

- Leave out `?sslmode=…` at the end. The portal encrypts every non-local connection itself (`createPgPool` in `server/db/client.ts`).
- Recommended: **Database Settings → SSL → Download certificate**, save the file next to the project, and set `DATABASE_SSL_CA=./supabase-ca.crt`. The server certificate is then checked as well.
- On serverless hosting (e.g. Vercel), use the **"Transaction pooler"** (port `6543`) instead. It works with the portal unchanged.

## 3. Create the tables and the plans

```powershell
npm run db:migrate     # creates all tables (server/db/migrations/*.sql)
npm run db:seed        # writes the 5 plans from shared/plans.ts into "plans"
```

Run `npm run db:seed` again whenever you change prices or limits in `shared/plans.ts`. Customers already on a plan get the new values immediately.

## 4. Create your own LORE account

```powershell
npm run account:create -- --staff --email du@lore-energy.de --first Vorname --last Nachname --password "<at least 12 characters>"
```

Then sign in at `/login`. You land on the **customer overview**, which is still empty. Use **"Neuen Kunden einladen"** there to create the first customer: company name, plan, and the admin's name and e-mail.

## 5. Security: why every table has "RLS enabled"

Supabase automatically publishes every table in the `public` schema through its REST API. Anyone holding the project's anon key can call that API. Migration `0003` therefore switches on **Row Level Security** on every table, with no policy. That means the REST API returns **no rows**.

The portal itself connects as the database owner (`postgres`), whom RLS does not restrict, so nothing changes for the app. In the Supabase dashboard, every table shows "RLS enabled". The warning "RLS disabled" must not appear.

### Storage of photos and bills

Meter photos and bills are stored compressed in the table `stored_files` (WebP photos of about 30–60 KB, packed PDFs). On the free Supabase plan (500 MB database) that is room for roughly 10,000 photos. If more is needed later, only `stored_files.data` has to move to Supabase Storage; the services stay the same.

## 6. E-mail for the invitations

Supabase does **not** send the invitation e-mails; the portal does, through a mailbox (or Resend):

```
SMTP_HOST=smtp.gmail.com      # or another mailbox; alternatively RESEND_API_KEY
SMTP_USER=<mailbox>
SMTP_PASSWORD=<app password>
```

Without these values nothing is sent; the portal shows the link to copy.

## Checklist

| Check | Expected |
|---|---|
| `npm run db:migrate` | "PostgreSQL migriert." |
| Supabase → Table Editor | 14 tables, all "RLS enabled" |
| Table `plans` | 5 rows (meters-20, -40, -100, -200, -500) |
| `/login` with the LORE account | empty customer overview |
| Invite a customer → open the link from the e-mail/log → set a password | the customer's dashboard opens |
