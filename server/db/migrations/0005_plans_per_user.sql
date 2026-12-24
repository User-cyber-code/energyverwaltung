-- Plans are now sold per user: every user brings 20 Zählpunkte (see shared/plans.ts).
-- Existing customers move to the plan with the SAME number of users, so nobody
-- loses an account and everybody gets at least as many meters as before:
--   managed-10  (2 users,  10 meters) → users-2  (40 meters)
--   managed-50  (5 users,  50 meters) → users-5  (100 meters)
--   managed-150 (10 users, 150 meters) → users-10 (200 meters)
--   managed-500 (25 users, 500 meters) → users-25 (500 meters)
-- Prices are not decided yet (0). seedPlans() keeps the rows in step with shared/plans.ts afterwards.
INSERT INTO "plans" ("id", "name", "monthly_price_cents", "max_meters", "max_users") VALUES
  ('users-1', 'Managed Service · 1 Benutzer', 0, 20, 1),
  ('users-2', 'Managed Service · 2 Benutzer', 0, 40, 2),
  ('users-5', 'Managed Service · 5 Benutzer', 0, 100, 5),
  ('users-10', 'Managed Service · 10 Benutzer', 0, 200, 10),
  ('users-25', 'Managed Service · 25 Benutzer', 0, 500, 25)
ON CONFLICT ("id") DO NOTHING;
--> statement-breakpoint
UPDATE "tenants" SET "plan_id" = CASE "plan_id"
  WHEN 'managed-10' THEN 'users-2'
  WHEN 'managed-50' THEN 'users-5'
  WHEN 'managed-150' THEN 'users-10'
  WHEN 'managed-500' THEN 'users-25'
  ELSE "plan_id" END;
--> statement-breakpoint
DELETE FROM "plans" WHERE "id" IN ('managed-10', 'managed-50', 'managed-150', 'managed-500');
