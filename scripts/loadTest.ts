/**
 * Load test: many users of many companies work with a running portal at once.
 *
 *   npm run test:load -- --servers http://localhost:10000 --name "1 server"
 *
 * Fills the database with thousands of companies, so it only runs against a
 * PostgreSQL on the same computer and refuses every other address. GitHub runs
 * it with each upload (.github/workflows/check.yml); results: docs/PERFORMANCE.md.
 */
import { parseArgs } from "node:util";
import { eq, like, sql } from "drizzle-orm";
import { passwordFingerprint } from "../server/auth/password";
import { signSession } from "../server/auth/sessionToken";
import { getConfig } from "../server/config/env";
import { getDb, type Database } from "../server/db/client";
import { contracts, plans, tenants, users } from "../server/db/schema";

const { values: options } = parseArgs({
  options: {
    /** Addresses of the portal, separated by commas; the users are spread over them. */
    servers: { type: "string", default: "http://localhost:10000" },
    name: { type: "string", default: "Load test" },
    companies: { type: "string", default: "10000" },
    /** Numbers of requests running at the same time, one measurement each. */
    parallel: { type: "string", default: "10,50,200" },
    seconds: { type: "string", default: "8" },
  },
});

const METERS_PER_COMPANY = 20;
const READINGS_PER_METER = 4;
/** One of this many requests saves something, the others read. */
const WRITE_EVERY = 10;
const COMPANY_NAME = "Lasttest";

/** One person who is signed in, with a contract of their company to change. */
type Person = { cookie: string; contractId: number };
type Measurement = { parallel: number; perSecond: number; median: number; slowest5Percent: number; errors: number };

/** Stops unless the database is on this computer: the test data must never reach a real one. */
function ensureLocalDatabase(): void {
  const host = new URL(getConfig().databaseUrl ?? "postgresql://missing").hostname;
  if (!["localhost", "127.0.0.1"].includes(host)) throw new Error("The load test only runs against a local PostgreSQL.");
}

/** Creates the companies with users, sites, meters and readings, unless an earlier run did. */
async function fillDatabase(db: Database, companies: number): Promise<void> {
  const [existing] = await db.select({ id: tenants.id }).from(tenants).where(eq(tenants.name, `${COMPANY_NAME} 1`)).limit(1);
  if (existing) return;
  const [plan] = await db.select({ id: plans.id }).from(plans).limit(1);
  const added = sql`(select id, name from tenants where name like ${`${COMPANY_NAME} %`})`;
  await db.execute(sql`insert into tenants (name, plan_id) select ${COMPANY_NAME} || ' ' || i, ${plan.id} from generate_series(1, ${companies}::int) i`);
  await db.execute(sql`insert into users (tenant_id, email, first_name, last_name, account_type) select t.id, 'last' || t.id || '@example.com', 'Last', 'Test', 'customer_admin' from ${added} t`);
  await db.execute(sql`insert into locations (tenant_id, name, address, area_m2) select t.id, 'Haus ' || i, 'Testweg ' || i || ', Kassel', 1000 from ${added} t, generate_series(1, 5) i`);
  await db.execute(sql`insert into contracts (tenant_id, number, site, address, type, meter, provider, price, base, consumption, cost, start, "end", cancellation)
    select t.id, 'L-' || i, 'Haus ' || (i % 5 + 1), 'Testweg ' || (i % 5 + 1) || ', Kassel', 'Strom', 'L' || t.id || 'M' || i, 'EVD', '28,5 ct/kWh', '12 €/Monat', '45.000 kWh', '1.100 €', '01.01.2026', '31.12.2027', '30.09.2027'
    from ${added} t, generate_series(1, ${METERS_PER_COMPANY}::int) i`);
  await db.execute(sql`insert into meter_readings (tenant_id, contract_id, read_on, value, unit, register, source, kind)
    select c.tenant_id, c.id, date '2026-01-01' + i * 60, 10000 + i * 500, 'kWh', '', 'foto', 'foto' from contracts c, generate_series(1, ${READINGS_PER_METER}::int) i where c.number like 'L-%'`);
  await db.execute(sql`analyze`);
}

/** Signs in one person per company. */
async function signInPeople(db: Database): Promise<Person[]> {
  const rows = await db
    .select({ uid: users.id, tid: users.tenantId, contractId: sql<number>`min(${contracts.id})::int` })
    .from(users)
    .innerJoin(contracts, eq(contracts.tenantId, users.tenantId))
    .where(sql`${users.email} like 'last%@example.com'`)
    .groupBy(users.id, users.tenantId);
  const pwd = passwordFingerprint(null);
  return rows.map(({ uid, tid, contractId }) => ({ contractId, cookie: `lore_session=${signSession({ uid, tid: tid!, pwd }, getConfig().sessionSecret)}` }));
}

/** Signs in somebody from LORE, whose portal also lists all customers. */
async function signInLore(db: Database): Promise<Person> {
  await db.insert(users).values({ email: "last-lore@example.org", firstName: "Last", lastName: "LORE", accountType: "lore_staff" }).onConflictDoNothing();
  const [{ id }] = await db.select({ id: users.id }).from(users).where(eq(users.email, "last-lore@example.org"));
  const [contract] = await db.select({ id: contracts.id, tenantId: contracts.tenantId }).from(contracts).where(like(contracts.number, "L-%")).limit(1);
  return { contractId: contract.id, cookie: `lore_session=${signSession({ uid: id, tid: contract.tenantId, pwd: passwordFingerprint(null) }, getConfig().sessionSecret)}` };
}

/** One action of a person: opens the portal or saves a change. Returns false on any error. */
async function act(server: string, person: Person, isWrite: boolean): Promise<boolean> {
  try {
    const answer = isWrite
      ? await fetch(`${server}/api/contracts/${person.contractId}/grid-operator`, {
          method: "PUT",
          headers: { cookie: person.cookie, "content-type": "application/json" },
          body: JSON.stringify({ gridOperator: "Netz Beispiel", gridEmail: "netz@example.com" }),
        })
      : await fetch(`${server}/api/portal`, { headers: { cookie: person.cookie } });
    await answer.arrayBuffer();
    return answer.ok;
  } catch {
    return false;
  }
}

/** Keeps `parallel` requests running for the given time and measures how long each one takes. */
async function measure(servers: string[], people: Person[], parallel: number, seconds: number): Promise<Measurement> {
  const times: number[] = [];
  let errors = 0;
  let started = 0;
  const begin = performance.now();
  /** One simulated user: the next request starts as soon as the last one is answered. */
  const work = async () => {
    while (performance.now() - begin < seconds * 1000) {
      const number = started++;
      const from = performance.now();
      const isOk = await act(servers[number % servers.length], people[Math.floor(Math.random() * people.length)], number % WRITE_EVERY === 0);
      times.push(performance.now() - from);
      if (!isOk) errors++;
    }
  };
  await Promise.all(Array.from({ length: parallel }, work));
  const duration = (performance.now() - begin) / 1000;
  times.sort((a, b) => a - b);
  /** Time within which the given share of the requests was answered. */
  const within = (share: number) => Math.round(times[Math.min(times.length - 1, Math.floor(times.length * share))]);
  return { parallel, perSecond: Math.round(times.length / duration), median: within(0.5), slowest5Percent: within(0.95), errors };
}

/** Runs all measurements and prints them; on GitHub also as a notice of the check. */
async function main(): Promise<void> {
  /** Prints one result. */
  const report = (text: string) => console.log(process.env.GITHUB_ACTIONS ? `::notice title=Load test::${options.name}, ${text}` : `${options.name}, ${text}`);
  ensureLocalDatabase();
  const db = await getDb();
  await fillDatabase(db, Number(options.companies));
  const people = await signInPeople(db);
  const servers = options.servers.split(",");
  await measure(servers, people, 10, 3); // warm-up, not counted
  let failed = 0;
  for (const parallel of options.parallel.split(",").map(Number)) {
    const result = await measure(servers, people, parallel, Number(options.seconds));
    failed += result.errors;
    report(`${people.length} companies: ${result.parallel} at once → ${result.perSecond} requests/s, median ${result.median} ms, 95 % within ${result.slowest5Percent} ms, ${result.errors} errors`);
  }
  const lore = await measure(servers, [await signInLore(db)], 1, 3);
  failed += lore.errors;
  report(`LORE with a list of ${people.length} customers: median ${lore.median} ms, ${lore.errors} errors`);
  process.exit(failed ? 1 : 0);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
