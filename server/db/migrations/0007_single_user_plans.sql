ALTER TABLE "change_requests" ADD COLUMN "supply_point" jsonb;--> statement-breakpoint
-- Every customer has exactly one user; plans differ only in the number of
-- Zählpunkte (see shared/plans.ts). Customers keep their number of meters.
INSERT INTO "plans" ("id", "name", "monthly_price_cents", "max_meters", "max_users") VALUES
  ('meters-20', 'Managed Service · 20 Zählpunkte', 0, 20, 1),
  ('meters-40', 'Managed Service · 40 Zählpunkte', 0, 40, 1),
  ('meters-100', 'Managed Service · 100 Zählpunkte', 0, 100, 1),
  ('meters-200', 'Managed Service · 200 Zählpunkte', 0, 200, 1),
  ('meters-500', 'Managed Service · 500 Zählpunkte', 0, 500, 1)
ON CONFLICT ("id") DO NOTHING;
--> statement-breakpoint
UPDATE "tenants" SET "plan_id" = CASE "plan_id"
  WHEN 'users-1' THEN 'meters-20'
  WHEN 'users-2' THEN 'meters-40'
  WHEN 'users-5' THEN 'meters-100'
  WHEN 'users-10' THEN 'meters-200'
  WHEN 'users-25' THEN 'meters-500'
  ELSE "plan_id" END;
--> statement-breakpoint
DELETE FROM "plans" WHERE "id" IN ('users-1', 'users-2', 'users-5', 'users-10', 'users-25');
