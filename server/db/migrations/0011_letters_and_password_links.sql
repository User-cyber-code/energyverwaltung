ALTER TABLE "invitations" ADD COLUMN "purpose" text DEFAULT 'invitation' NOT NULL;--> statement-breakpoint
ALTER TABLE "stored_files" ADD COLUMN "note" text DEFAULT '' NOT NULL;