/**
 * Requests to LORE ("Anträge"): a new meter beyond the customer's package, or
 * a corrected reading found in a bill. The LORE service team advances them
 * through the workflow; on "Übernommen" the new meter is created (or the new
 * value is written into the contract). Until LORE has approved a request, the
 * customer can correct or withdraw it.
 */
import { and, eq, like } from "drizzle-orm";
import type { UploadedDocument } from "@/server/ai/DocumentAnalyzer";
import { PlanLimits } from "@/server/billing/PlanLimits";
import { ConflictError, ensureAllowed, NotFoundError, ValidationError } from "@/server/core/errors";
import { capabilities, type Principal } from "@/server/core/principal";
import { ensureSiteVisible } from "@/server/core/visibility";
import type { Database } from "@/server/db/client";
import { changeRequests, contracts, storedFiles } from "@/server/db/schema";
import type { FileCompressor } from "@/server/storage/FileCompressor";
import { storeFile } from "@/server/storage/storeFile";
import { CANCELLATION_STATES, isRequestOpen, nextRequestStatus, type RequestStatus, type RequestUrgency } from "@/shared/domain";
import { DENIED } from "@/shared/permissions";
import { formatReading, parseGermanNumber } from "@/shared/numbers";
import { contractFieldLabel, type ChangeableContractField } from "@/shared/recordFields";
import { AuditLog } from "./AuditLog";
import { ContractService } from "./ContractService";
import type { ContractChangeInput, SupplyPointInput } from "./inputs";

/** Data needed to file a request. */
export type NewRequest = {
  contractNumber: string;
  site: string;
  fieldKey: ChangeableContractField | null;
  field: string;
  oldValue: string;
  newValue: string;
  reason: string;
  urgency: RequestUrgency;
  evidence: string;
  evidenceFileId?: number | null;
  /** "New meter" requests: everything entered, so the approval can create it. */
  supplyPoint?: SupplyPointInput;
};

const DEFAULT_ASSIGNEE = "LORE Service-Team";
/** Shown as site of a request that covers several contracts. */
const OFFER_SITE = "Mehrere Objekte";

/** File columns of a request. */
type EvidenceFields = { evidence: string; evidenceFileId: number | null };
/** A compressed upload that is saved once the transaction runs; `store` returns {} without a file. */
export type PreparedEvidence = { store: (db: Database, principal: Principal, contractId?: number) => Promise<EvidenceFields | { evidence: "" }> };

type RequestRow = typeof changeRequests.$inferSelect;

export class ChangeRequestService {
  constructor(
    private readonly db: Database,
    private readonly compressor: FileCompressor,
  ) {}

  /** Compresses the attached document before the transaction starts (this can take a moment). */
  async prepareEvidence(file: UploadedDocument | null): Promise<PreparedEvidence> {
    const compressed = file && (await this.compressor.compress(file));
    return {
      store: async (db, principal, contractId) =>
        compressed ? { evidence: compressed.fileName, evidenceFileId: await storeFile(db, principal, contractId ?? null, "evidence", compressed) } : { evidence: "" },
    };
  }

  /** The customer asks LORE to change one value of a contract; "Übernommen" writes it into the contract. */
  async requestChange(principal: Principal, input: ContractChangeInput, file: UploadedDocument | null = null): Promise<string> {
    ensureAllowed(capabilities(principal).canRequestChanges, DENIED.noRequests);
    if (input.field === "cancellationState" && !CANCELLATION_STATES.some((state) => state === input.newValue)) {
      throw new ValidationError("Bitte einen Kündigungsstatus aus der Liste wählen.");
    }
    const evidence = await this.prepareEvidence(file);
    return this.db.transaction(async (tx) => {
      const db = tx as unknown as Database;
      const contract = await ContractService.requireOwned(db, principal, input.contractId);
      const oldValue = contract[input.field] || "leer";
      if (oldValue === input.newValue) throw new ValidationError("Dieser Wert steht bereits im Vertrag.");
      if (input.field === "meter") await ContractService.assertMeterFree(db, principal.tenantId, input.newValue, contract.id);
      const field = contractFieldLabel(input.field);
      const number = await this.file(db, principal, {
        contractNumber: contract.number,
        site: contract.site,
        fieldKey: input.field,
        field,
        oldValue,
        newValue: input.newValue,
        reason: input.reason,
        urgency: input.urgency,
        ...(await evidence.store(db, principal, contract.id)),
      });
      await AuditLog.record(db, principal, "Änderung bei LORE angefragt", `${number} · ${contract.number} · ${field}: ${oldValue} → ${input.newValue}`);
      return number;
    });
  }

  /** The customer asks LORE for comparable offers for several contracts at once. */
  async requestOffers(principal: Principal, contractIds: number[]): Promise<string> {
    ensureAllowed(capabilities(principal).canRequestChanges, DENIED.noRequests);
    return this.db.transaction(async (tx) => {
      const db = tx as unknown as Database;
      const chosen = [];
      for (const id of new Set(contractIds)) chosen.push(await ContractService.requireOwned(db, principal, id));
      const kwh = chosen.reduce((sum, contract) => sum + (parseGermanNumber(contract.consumption) ?? 0), 0);
      const number = await this.file(db, principal, {
        contractNumber: chosen.length === 1 ? chosen[0].number : `${chosen.length} Verträge`,
        site: chosen.length === 1 ? chosen[0].site : OFFER_SITE,
        fieldKey: null,
        field: "Angebote einholen",
        oldValue: [...new Set(chosen.map((contract) => contract.provider).filter(Boolean))].join(", ") || "leer",
        newValue: `${chosen.length} ${chosen.length === 1 ? "Vertrag" : "Verträge"}, zusammen ${formatReading(kwh, 0)} kWh pro Jahr`,
        reason: chosen.map((contract) => `${contract.number}: ${contract.site}, ${contract.type}, Zähler ${contract.meter}, Vertragsende ${contract.end || "offen"}`).join("\n"),
        urgency: "Normal",
        evidence: "",
      });
      await AuditLog.record(db, principal, "Angebote bei LORE angefragt", `${number} · ${chosen.length} Verträge`);
      return number;
    });
  }

  /** Corrects a "new meter" request. */
  async reviseSupplyPoint(principal: Principal, requestId: number, input: SupplyPointInput, file: UploadedDocument | null = null): Promise<void> {
    const caps = capabilities(principal);
    ensureAllowed(caps.canDirectEdit, DENIED.readOnly);
    const evidence = await this.prepareEvidence(file);
    await this.db.transaction(async (tx) => {
      const db = tx as unknown as Database;
      const request = await this.requireOpen(db, principal, requestId);
      if (!request.supplyPoint) throw new ValidationError("Dieser Antrag kann so nicht bearbeitet werden.");
      await ContractService.assertMeterFree(db, principal.tenantId, input.meter);
      const at = await ContractService.supplyAddress(db, principal.tenantId, input);
      await db
        .update(changeRequests)
        .set({
          ...ContractService.requestFields(at, input),
          ...(file ? await evidence.store(db, principal) : {}),
          // A customer's correction goes back to the start of the review.
          ...(caps.isService ? {} : { status: "Eingereicht", question: "" }),
        })
        .where(eq(changeRequests.id, request.id));
      if (file) await ChangeRequestService.dropEvidence(db, request);
      await AuditLog.record(db, principal, "Änderungsantrag bearbeitet", `${request.number} · ${request.field} · ${at.site}`);
    });
  }

  /** Takes a request back; it disappears from the list, the history keeps the entry. */
  async withdraw(principal: Principal, requestId: number): Promise<void> {
    ensureAllowed(capabilities(principal).canRequestChanges, DENIED.noRequests);
    await this.db.transaction(async (tx) => {
      const db = tx as unknown as Database;
      const request = await this.requireOpen(db, principal, requestId);
      await db.delete(changeRequests).where(eq(changeRequests.id, request.id));
      await ChangeRequestService.dropEvidence(db, request);
      await AuditLog.record(db, principal, "Änderungsantrag zurückgezogen", `${request.number} · ${request.field} · ${request.newValue}`);
    });
  }

  /** Service team only: asks the customer something; the customer answers by correcting the request. */
  async ask(principal: Principal, requestId: number, question: string): Promise<void> {
    ensureAllowed(capabilities(principal).isService, DENIED.serviceOnly);
    await this.db.transaction(async (tx) => {
      const db = tx as unknown as Database;
      const request = await this.requireOpen(db, principal, requestId);
      await db.update(changeRequests).set({ status: "Rückfrage", question }).where(eq(changeRequests.id, request.id));
      await AuditLog.record(db, principal, "Änderungsantrag: Rückfrage", `${request.number} · ${question}`);
    });
  }

  /**
   * Inserts a request with the next free number (AN-<year>-<nnn>) and returns
   * that number. Must be called inside the caller's transaction.
   */
  async file(db: Database, principal: Principal, request: NewRequest): Promise<string> {
    const number = await this.nextNumber(db, principal.tenantId);
    await db.insert(changeRequests).values({
      ...request,
      tenantId: principal.tenantId,
      number,
      assignee: DEFAULT_ASSIGNEE,
      status: "Eingereicht",
      createdBy: principal.userId,
    });
    return number;
  }

  /**
   * Service team only: moves a request to the next workflow status. When it
   * reaches "Übernommen", the requested value is applied to the contract, or
   * the requested new meter is created with all its data.
   */
  async advance(principal: Principal, requestId: number): Promise<void> {
    ensureAllowed(capabilities(principal).isService, DENIED.serviceOnly);
    await this.db.transaction(async (tx) => {
      const db = tx as unknown as Database;
      const request = await this.requireOwned(db, principal, requestId);
      const next = nextRequestStatus(request.status as RequestStatus);
      if (next === request.status) return;

      await db.update(changeRequests).set({ status: next }).where(eq(changeRequests.id, request.id));
      if (next === "Übernommen" && request.fieldKey) {
        await db
          .update(contracts)
          .set({ [request.fieldKey]: request.newValue })
          .where(and(eq(contracts.tenantId, principal.tenantId), eq(contracts.number, request.contractNumber)));
      }
      if (next === "Übernommen" && request.supplyPoint) {
        const input = request.supplyPoint;
        const at = await ContractService.supplyAddress(db, principal.tenantId, input);
        if (await PlanLimits.makeRoomForOne(db, principal.tenantId)) {
          await AuditLog.record(db, principal, "Zusätzlicher Zählpunkt freigegeben", `${request.number} · kostenpflichtig`);
        }
        const contract = await ContractService.createSupplyPoint(db, principal, at, input);
        if (request.evidenceFileId) await db.update(storedFiles).set({ contractId: contract.id }).where(eq(storedFiles.id, request.evidenceFileId));
      }
      await AuditLog.record(db, principal, `Änderungsantrag: ${next}`, `${request.number} · ${request.field} · ${request.site}`);
    });
  }

  // ── Helpers ───────────────────────────────────────────────────────────

  /** Loads a request of the principal's tenant (locked until the transaction ends) or throws NotFoundError. */
  private async requireOwned(db: Database, principal: Principal, requestId: number): Promise<RequestRow> {
    const [request] = await db
      .select()
      .from(changeRequests)
      .where(and(eq(changeRequests.id, requestId), eq(changeRequests.tenantId, principal.tenantId)))
      .for("update");
    if (!request) throw new NotFoundError("Antrag nicht gefunden.");
    // A bundled offer request names no single site; it belongs to the whole company.
    if (request.site !== OFFER_SITE) await ensureSiteVisible(db, principal, request.site, "Antrag nicht gefunden.");
    return request;
  }

  /** Like requireOwned, but only while the request may still be changed. */
  private async requireOpen(db: Database, principal: Principal, requestId: number): Promise<RequestRow> {
    const request = await this.requireOwned(db, principal, requestId);
    if (!isRequestOpen(request.status as RequestStatus)) {
      throw new ConflictError("Dieser Antrag ist bereits freigegeben und kann nicht mehr geändert werden.");
    }
    return request;
  }

  /** Deletes the file of a request, but never a bill or photo that belongs to a reading. */
  private static async dropEvidence(db: Database, request: RequestRow): Promise<void> {
    if (!request.evidenceFileId) return;
    await db.delete(storedFiles).where(and(eq(storedFiles.id, request.evidenceFileId), eq(storedFiles.kind, "evidence")));
  }

  /** Computes the next request number of the current year for the tenant. */
  private async nextNumber(db: Database, tenantId: number): Promise<string> {
    const prefix = `AN-${new Date().getFullYear()}-`;
    const rows = await db
      .select({ number: changeRequests.number })
      .from(changeRequests)
      .where(and(eq(changeRequests.tenantId, tenantId), like(changeRequests.number, `${prefix}%`)));
    const highest = rows.reduce((max, row) => Math.max(max, Number(row.number.slice(prefix.length)) || 0), 0);
    return `${prefix}${String(highest + 1).padStart(3, "0")}`;
  }
}
