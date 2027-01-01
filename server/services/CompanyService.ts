/** Company profile of the tenant (name and logo shown throughout the portal). */
import { eq } from "drizzle-orm";
import sharp from "sharp";
import { ensureAllowed, ValidationError } from "@/server/core/errors";
import { capabilities, type Principal } from "@/server/core/principal";
import type { Database } from "@/server/db/client";
import { tenants } from "@/server/db/schema";
import { DENIED } from "@/shared/permissions";
import { AuditLog } from "./AuditLog";
import type { CompanyProfileInput } from "./inputs";

/** The logo is shown at 48 px; this stays sharp on every screen. */
const LOGO_PIXELS = 256;

/**
 * Makes the logo small (a few KB instead of up to 1 MB), because it is part of
 * every answer of the portal. Also refuses files that only pretend to be a picture.
 */
async function shrinkLogo(logo: string): Promise<string> {
  if (!logo) return "";
  const original = Buffer.from(logo.slice(logo.indexOf(",") + 1), "base64");
  const small = await sharp(original)
    .rotate()
    .resize(LOGO_PIXELS, LOGO_PIXELS, { fit: "inside", withoutEnlargement: true })
    .webp({ quality: 90 })
    .toBuffer()
    .catch(() => {
      throw new ValidationError("Das Logo konnte nicht gelesen werden. Bitte ein anderes Bild wählen.");
    });
  return `data:image/webp;base64,${small.toString("base64")}`;
}

export class CompanyService {
  constructor(private readonly db: Database) {}

  /** Saves name, logo and bookkeeping address of the caller's company. */
  async updateProfile(principal: Principal, input: CompanyProfileInput): Promise<void> {
    ensureAllowed(capabilities(principal).canDirectEdit, DENIED.readOnly);
    const values = { ...input, logo: await shrinkLogo(input.logo) };
    await this.db.transaction(async (tx) => {
      const db = tx as unknown as Database;
      await db.update(tenants).set(values).where(eq(tenants.id, principal.tenantId));
      await AuditLog.record(
        db,
        principal,
        "Unternehmensprofil geändert",
        `${input.name} · ${input.logo ? "Logo hinterlegt" : "Ohne eigenes Logo"}`,
      );
    });
  }
}
