/**
 * Extra Zählpunkte beyond the plan ("Zusatz-Zählpunkte", paid extra).
 *
 *   1. The customer's meters are full (e.g. 20 of 20) and a new meter turns
 *      up. The portal tells the customer that more meters cost extra and lets
 *      them ask LORE for N additional meters, with a short message.
 *   2. LORE sees the open request in the customer overview (and the bell)
 *      and approves or declines it.
 *   3. An approval raises `tenants.extra_meters`; the customer sees a notice
 *      "LORE hat … freigegeben" and can add the meters right away.
 */
import { and, desc, eq, inArray, isNull, or } from "drizzle-orm";
import { ConflictError, ensureAllowed, NotFoundError } from "@/server/core/errors";
import { capabilities, type Principal } from "@/server/core/principal";
import type { Database } from "@/server/db/client";
import { meterQuotaRequests, tenants, users } from "@/server/db/schema";
import type { QuotaRequestDTO } from "@/shared/domain";
import { DENIED } from "@/shared/permissions";
import { AuditLog } from "./AuditLog";
import type { QuotaRequestInput } from "./inputs";
import { formatDateTime } from "@/server/core/format";

export class QuotaRequestService {
  constructor(private readonly db: Database) {}

  /** Customer: asks LORE for additional meters. Only one open request at a time. */
  async request(principal: Principal, input: QuotaRequestInput): Promise<void> {
    const caps = capabilities(principal);
    ensureAllowed(!caps.isService, DENIED.customerOnly);
    ensureAllowed(caps.canUpload || caps.canDirectEdit, DENIED.readOnly);
    await this.db.transaction(async (tx) => {
      const db = tx as unknown as Database;
      const [open] = await db
        .select({ id: meterQuotaRequests.id })
        .from(meterQuotaRequests)
        .where(and(eq(meterQuotaRequests.tenantId, principal.tenantId), eq(meterQuotaRequests.status, "offen")));
      if (open) throw new ConflictError("Ihre Anfrage liegt LORE bereits vor. Sie werden benachrichtigt, sobald sie freigegeben ist.");
      await db.insert(meterQuotaRequests).values({
        tenantId: principal.tenantId,
        extraMeters: input.extraMeters,
        message: input.message,
        createdBy: principal.userId,
      });
      await AuditLog.record(db, principal, "Zusätzliche Zählpunkte angefragt", `${input.extraMeters} Zählpunkte · kostenpflichtig${input.message ? ` · „${input.message}“` : ""}`);
    });
  }

  /** LORE: approves (raises the customer's meter quota) or declines a request. */
  async decide(principal: Principal, id: number, approve: boolean): Promise<void> {
    ensureAllowed(capabilities(principal).isService, DENIED.serviceOnly);
    await this.db.transaction(async (tx) => {
      const db = tx as unknown as Database;
      const [request] = await db.select().from(meterQuotaRequests).where(eq(meterQuotaRequests.id, id));
      if (!request) throw new NotFoundError("Anfrage nicht gefunden.");
      if (request.status !== "offen") throw new ConflictError("Diese Anfrage wurde bereits entschieden.");
      await db
        .update(meterQuotaRequests)
        .set({ status: approve ? "genehmigt" : "abgelehnt", decidedBy: principal.userId, decidedAt: new Date() })
        .where(eq(meterQuotaRequests.id, id));
      const [tenant] = await db.select().from(tenants).where(eq(tenants.id, request.tenantId));
      if (approve) {
        await db
          .update(tenants)
          .set({ extraMeters: tenant.extraMeters + request.extraMeters })
          .where(eq(tenants.id, request.tenantId));
      }
      // History of the CUSTOMER, not of the customer LORE happens to have open.
      await AuditLog.record(
        db,
        { ...principal, tenantId: request.tenantId },
        approve ? "Zusätzliche Zählpunkte freigegeben" : "Anfrage auf Zählpunkte abgelehnt",
        `${request.extraMeters} Zählpunkte · ${tenant.name}`,
      );
    });
  }

  /** Customer: hides LORE's answer after reading it. */
  async dismiss(principal: Principal, id: number): Promise<void> {
    const dismissed = await this.db
      .update(meterQuotaRequests)
      .set({ seenAt: new Date() })
      .where(and(eq(meterQuotaRequests.id, id), eq(meterQuotaRequests.tenantId, principal.tenantId)))
      .returning({ id: meterQuotaRequests.id });
    if (!dismissed.length) throw new NotFoundError("Anfrage nicht gefunden.");
  }

  /**
   * LORE: every open request of every customer.
   * Customer: its open request and answers it has not dismissed yet.
   */
  async list(principal: Principal): Promise<QuotaRequestDTO[]> {
    const scope = principal.accessMode === "service"
      ? eq(meterQuotaRequests.status, "offen")
      : and(
          eq(meterQuotaRequests.tenantId, principal.tenantId),
          or(eq(meterQuotaRequests.status, "offen"), isNull(meterQuotaRequests.seenAt)),
        );
    const rows = await this.db
      .select({ request: meterQuotaRequests, company: tenants.name })
      .from(meterQuotaRequests)
      .innerJoin(tenants, eq(tenants.id, meterQuotaRequests.tenantId))
      .where(scope)
      .orderBy(desc(meterQuotaRequests.createdAt), desc(meterQuotaRequests.id));
    const authorIds = rows.map((row) => row.request.createdBy).filter((id): id is number => id !== null);
    const authors = authorIds.length
      ? await this.db.select().from(users).where(inArray(users.id, authorIds))
      : [];
    const nameOf = new Map(authors.map((u) => [u.id, `${u.firstName} ${u.lastName}`]));
    return rows.map(({ request, company }) => ({
      id: request.id,
      tenantId: request.tenantId,
      company,
      extraMeters: request.extraMeters,
      message: request.message,
      status: request.status,
      requestedBy: (request.createdBy && nameOf.get(request.createdBy)) || "Unbekannt",
      createdAt: formatDateTime(request.createdAt),
      decidedAt: request.decidedAt ? formatDateTime(request.decidedAt) : null,
      seen: request.seenAt !== null,
    }));
  }
}
