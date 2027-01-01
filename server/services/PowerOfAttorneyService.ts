/** Powers of attorney: signed on the screen for one site, stored as PDF, revocable at any time. */
import { and, asc, desc, eq, isNull } from "drizzle-orm";
import { ConflictError, ensureAllowed, NotFoundError, ValidationError } from "@/server/core/errors";
import { formatDate, formatDateTime } from "@/server/core/format";
import { capabilities, type Principal } from "@/server/core/principal";
import { ensureSiteVisible } from "@/server/core/visibility";
import type { Database } from "@/server/db/client";
import { contracts, locations, powersOfAttorney, tenants } from "@/server/db/schema";
import { drawPowerOfAttorney } from "@/server/pdf/powerOfAttorneyPdf";
import type { FileCompressor } from "@/server/storage/FileCompressor";
import { storeFile } from "@/server/storage/storeFile";
import type { PowerOfAttorneyDTO } from "@/shared/domain";
import { DENIED } from "@/shared/permissions";
import { AuditLog } from "./AuditLog";
import type { PowerOfAttorneyInput } from "./inputs";

export class PowerOfAttorneyService {
  constructor(
    private readonly db: Database,
    private readonly compressor: FileCompressor,
  ) {}

  /** Signs for one site. LORE itself can never sign for a customer. */
  async sign(principal: Principal, input: PowerOfAttorneyInput): Promise<void> {
    PowerOfAttorneyService.ensureMaySign(principal);
    const location = await this.requireLocation(principal, input.locationId);
    const [active] = await this.db
      .select({ id: powersOfAttorney.id })
      .from(powersOfAttorney)
      .where(and(eq(powersOfAttorney.locationId, location.id), isNull(powersOfAttorney.revokedAt)));
    if (active) throw new ConflictError("Für dieses Objekt gibt es bereits eine gültige Vollmacht.");
    const [tenant] = await this.db.select({ name: tenants.name }).from(tenants).where(eq(tenants.id, principal.tenantId));
    const meters = await this.db
      .select({ type: contracts.type, meter: contracts.meter })
      .from(contracts)
      .where(and(eq(contracts.tenantId, principal.tenantId), eq(contracts.site, location.name)))
      .orderBy(asc(contracts.id));
    const signedAt = new Date();
    const bytes = await drawPowerOfAttorney({
      company: tenant.name,
      site: location.name,
      address: location.address,
      meters: meters.map(({ type, meter }) => `${type}, Zähler ${meter}`),
      signerName: input.signerName,
      signerRole: input.signerRole,
      signedAt: formatDateTime(signedAt),
      signature: Buffer.from(input.signature.slice(input.signature.indexOf(",") + 1), "base64"),
    }).catch(() => {
      throw new ValidationError("Die Unterschrift konnte nicht gelesen werden. Bitte noch einmal unterschreiben.");
    });
    const compressed = await this.compressor.compress({ name: `Vollmacht ${location.name}.pdf`, mediaType: "application/pdf", bytes });
    await this.db.transaction(async (tx) => {
      const db = tx as unknown as Database;
      const fileId = await storeFile(db, principal, null, "mandate", compressed);
      await db.insert(powersOfAttorney).values({
        tenantId: principal.tenantId,
        locationId: location.id,
        signerName: input.signerName,
        signerRole: input.signerRole,
        signedAt,
        fileId,
        createdBy: principal.userId,
      });
      await AuditLog.record(db, principal, "Vollmacht unterschrieben", `${location.name} · ${input.signerName}, ${input.signerRole}`);
    });
  }

  /** Ends a power of attorney; the document stays as proof. */
  async revoke(principal: Principal, id: number): Promise<void> {
    PowerOfAttorneyService.ensureMaySign(principal);
    const [row] = await this.db.select().from(powersOfAttorney).where(and(eq(powersOfAttorney.id, id), eq(powersOfAttorney.tenantId, principal.tenantId)));
    if (!row) throw new NotFoundError("Vollmacht nicht gefunden.");
    const location = await this.requireLocation(principal, row.locationId);
    if (row.revokedAt) throw new ConflictError("Diese Vollmacht ist bereits widerrufen.");
    await this.db.update(powersOfAttorney).set({ revokedAt: new Date() }).where(eq(powersOfAttorney.id, id));
    await AuditLog.record(this.db, principal, "Vollmacht widerrufen", location.name);
  }

  /** All powers of attorney of the company, newest first; only for people who see the whole company. */
  async list(principal: Principal): Promise<PowerOfAttorneyDTO[]> {
    const { locationIds, seesPortfolio } = capabilities(principal);
    if (locationIds || !seesPortfolio) return [];
    const rows = await this.db.select().from(powersOfAttorney).where(eq(powersOfAttorney.tenantId, principal.tenantId)).orderBy(desc(powersOfAttorney.id));
    return rows.map((row) => ({
      id: row.id,
      locationId: row.locationId,
      signerName: row.signerName,
      signerRole: row.signerRole,
      signedOn: formatDate(row.signedAt),
      revokedOn: row.revokedAt && formatDate(row.revokedAt),
      fileUrl: row.fileId ? `/api/files/${row.fileId}` : null,
    }));
  }

  /** LORE staff looking at the portal "as the customer" cannot sign either. */
  private static ensureMaySign(principal: Principal): void {
    ensureAllowed(capabilities(principal).canSignForCompany && !principal.loreStaff, DENIED.noSignature);
  }

  /** Loads a site of the caller's company or answers "not found". */
  private async requireLocation(principal: Principal, id: number) {
    const [location] = await this.db.select().from(locations).where(and(eq(locations.id, id), eq(locations.tenantId, principal.tenantId)));
    if (!location) throw new NotFoundError("Standort nicht gefunden.");
    await ensureSiteVisible(this.db, principal, location.name, "Standort nicht gefunden.");
    return location;
  }
}
