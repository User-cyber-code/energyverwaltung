ALTER TABLE "invoices" ADD COLUMN "contract_id" integer;--> statement-breakpoint
ALTER TABLE "stored_files" ADD COLUMN "invoice_id" integer;--> statement-breakpoint
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_contract_id_contracts_id_fk" FOREIGN KEY ("contract_id") REFERENCES "public"."contracts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stored_files" ADD CONSTRAINT "stored_files_invoice_id_invoices_id_fk" FOREIGN KEY ("invoice_id") REFERENCES "public"."invoices"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
-- Bills saved before: link them where the building has exactly one contract.
UPDATE "invoices" SET "contract_id" = "c"."id" FROM "contracts" "c"
WHERE "c"."tenant_id" = "invoices"."tenant_id" AND "c"."site" = "invoices"."site"
AND (SELECT count(*) FROM "contracts" "o" WHERE "o"."tenant_id" = "c"."tenant_id" AND "o"."site" = "c"."site") = 1;
