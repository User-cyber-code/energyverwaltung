ALTER TABLE "audit_entries" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "change_requests" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "contracts" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "invitations" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "invoices" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "legal_entities" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "locations" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "plans" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "platform_invoices" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "tenants" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "users" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "plans" ALTER COLUMN "max_users" DROP DEFAULT;--> statement-breakpoint
ALTER TABLE "locations" DROP COLUMN "meters";--> statement-breakpoint
ALTER TABLE "locations" DROP COLUMN "contracts";--> statement-breakpoint
ALTER TABLE "locations" DROP COLUMN "cost";--> statement-breakpoint
ALTER TABLE "locations" DROP COLUMN "deadline";--> statement-breakpoint
ALTER TABLE "locations" DROP COLUMN "risk";--> statement-breakpoint
ALTER TABLE "plans" DROP COLUMN "max_employees";