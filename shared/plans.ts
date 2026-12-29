/**
 * The plans LORE sells. This is the ONE place to edit them: the database
 * `plans` table is filled from this list on start-up (`seedPlans`), the
 * server enforces the limits (`server/billing/PlanLimits.ts`) and the
 * "Neuen Kunden einladen" dialog offers exactly these plans.
 *
 * Rule (decision 29.12.2026): the owner of a customer company may create up to
 * two more admin accounts, and every admin creates accounts for employees,
 * bookkeepers and so on. The plans differ only in the fixed number of
 * Zählpunkte: 20, 40, 100, 200 or 500.
 * More meters than the plan allows are requested from LORE (extraMeters).
 *
 * Limits per plan:
 *  - maxUsers:  login accounts of the customer company in total (owner, admins, employees).
 *  - maxMeters: Zählpunkte (1 supply contract = 1 meter).
 *
 * Prices are not decided yet: monthlyPriceCents is 0 ("noch offen") and no
 * price is shown anywhere (SHOW_PLAN_PRICES below). Enter the prices here
 * before billing starts.
 *
 * Shared between server and browser, so it must not import server code.
 */
export type PlanDefinition = {
  /** Stable key stored in `tenants.plan_id`; never rename a key that is in use. */
  id: string;
  name: string;
  /** Net price per month in euro cents; 0 = not decided yet. */
  monthlyPriceCents: number;
  maxMeters: number;
  maxUsers: number;
};

/** Admin accounts the owner may create besides their own. */
export const MAX_EXTRA_ADMINS = 2;

/** Login accounts per customer in total: owner, further admins and employees. */
export const USERS_PER_CUSTOMER = 25;

export const PLAN_CATALOG = [
  { id: "meters-20", name: "Managed Service · 20 Zählpunkte", monthlyPriceCents: 0, maxUsers: USERS_PER_CUSTOMER, maxMeters: 20 },
  { id: "meters-40", name: "Managed Service · 40 Zählpunkte", monthlyPriceCents: 0, maxUsers: USERS_PER_CUSTOMER, maxMeters: 40 },
  { id: "meters-100", name: "Managed Service · 100 Zählpunkte", monthlyPriceCents: 0, maxUsers: USERS_PER_CUSTOMER, maxMeters: 100 },
  { id: "meters-200", name: "Managed Service · 200 Zählpunkte", monthlyPriceCents: 0, maxUsers: USERS_PER_CUSTOMER, maxMeters: 200 },
  { id: "meters-500", name: "Managed Service · 500 Zählpunkte", monthlyPriceCents: 0, maxUsers: USERS_PER_CUSTOMER, maxMeters: 500 },
] as const satisfies readonly PlanDefinition[];

/** Plan id type, e.g. "meters-100". */
export type PlanId = (typeof PLAN_CATALOG)[number]["id"];

/** All plan ids, used to validate input such as the invitation form. */
export const PLAN_IDS = PLAN_CATALOG.map((plan) => plan.id) as [PlanId, ...PlanId[]];

/**
 * Prices are not shown anywhere in the portal for now (decision 21.12.2026):
 * the invite dialog, the customer list, the "Monatlicher Umsatz" figure and
 * the LORE invoice list hide every euro amount of the plans. The prices above
 * stay in place and are still stored for billing.
 * Set to `true` to show all prices again – nothing else needs to change.
 */
export const SHOW_PLAN_PRICES = false;

/** Plan given to a new customer when LORE does not choose one: start with 20 meters. */
export const DEFAULT_PLAN_ID: PlanId = "meters-20";
