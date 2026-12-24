/** Company profile of the tenant (name and logo shown throughout the portal). */
import { eq } from "drizzle-orm";
import { ensureAllowed } from "@/server/core/errors";
import { capabilities, type Principal } from "@/server/core/principal";
import type { Database } from "@/server/db/client";
import { tenants } from "@/server/db/schema";
import { DENIED } from "@/shared/permissions";
import { AuditLog } from "./AuditLog";
import type { CompanyProfileInput } from "./inputs";

export class CompanyService {
  constructor(private readonly db: Database) {}

  /** Saves name and logo of the caller's company. */
  async updateProfile(principal: Principal, input: CompanyProfileInput): Promise<void> {
    ensureAllowed(capabilities(principal).canDirectEdit, DENIED.readOnly);
    await this.db.transaction(async (tx) => {
      const db = tx as unknown as Database;
      await db.update(tenants).set({ name: input.name, logo: input.logo }).where(eq(tenants.id, principal.tenantId));
      await AuditLog.record(
        db,
        principal,
        "Unternehmensprofil geändert",
        `${input.name} · ${input.logo ? "Logo hinterlegt" : "Ohne eigenes Logo"}`,
      );
    });
  }
}
