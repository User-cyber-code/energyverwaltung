/**
 * KI-Center use cases: analyse an uploaded document, then – after the user
 * reviewed the extracted values – import them into the portfolio.
 *
 * Import rules (unchanged from the original portal):
 * - Legal entity matched by name, otherwise created.
 * - Unknown meter → new contract (+ location if needed). Customers' AI
 *   contracts start as "Klärfall" until LORE has checked them.
 * - The document itself is stored as invoice; everything is audited.
 */
import { and, eq } from "drizzle-orm";
import type { DocumentAnalyzer, UploadedDocument } from "@/server/ai/DocumentAnalyzer";
import { DEMO_FILE_NAMES } from "@/server/ai/DemoDocumentAnalyzer";
import { PlanLimits } from "@/server/billing/PlanLimits";
import { formatDate } from "@/server/core/format";
import { ensureAllowed } from "@/server/core/errors";
import { capabilities, type Principal } from "@/server/core/principal";
import type { Database } from "@/server/db/client";
import { contracts, invoices, legalEntities, locations } from "@/server/db/schema";
import type { ExtractedInvoice, ExtractedLetter, InvoiceScenario, LetterType } from "@/shared/domain";
import { DENIED } from "@/shared/permissions";
import { normalizeKey } from "@/shared/text";
import { AuditLog } from "./AuditLog";
import { ContractService } from "./ContractService";
import type { InvoiceImportInput, LetterImportInput } from "./inputs";

export type InvoiceAnalysis = { fileName: string; data: ExtractedInvoice };
export type LetterAnalysis = { fileName: string; result: ExtractedLetter };

export class AiDocumentService {
  constructor(
    private readonly db: Database,
    private readonly analyzer: DocumentAnalyzer,
  ) {}

  /** Step 2 of the invoice wizard: let the AI read the bill. */
  async analyzeInvoice(principal: Principal, file: UploadedDocument | null, scenario: InvoiceScenario): Promise<InvoiceAnalysis> {
    ensureAllowed(capabilities(principal).canUpload, DENIED.noUpload);
    const data = await this.analyzer.analyzeInvoice({ file, scenario });
    return { fileName: file?.name ?? DEMO_FILE_NAMES.invoice[scenario], data };
  }

  /** Recognise a supplier letter. */
  async analyzeLetter(principal: Principal, file: UploadedDocument | null, declaredType: LetterType): Promise<LetterAnalysis> {
    ensureAllowed(capabilities(principal).canUpload, DENIED.noUpload);
    const result = await this.analyzer.analyzeLetter({ file, declaredType });
    return { fileName: file?.name ?? DEMO_FILE_NAMES.letter, result };
  }

  /** Step 3 of the invoice wizard: store the reviewed values in one transaction. */
  async importInvoice(principal: Principal, input: InvoiceImportInput): Promise<void> {
    const caps = capabilities(principal);
    ensureAllowed(caps.canUpload, DENIED.noUpload);
    const { data } = input;

    await this.db.transaction(async (tx) => {
      const db = tx as unknown as Database;
      const tenantId = principal.tenantId;

      const entities = await db.select().from(legalEntities).where(eq(legalEntities.tenantId, tenantId));
      const matchedEntity = entities.find((entity) => normalizeKey(entity.name) === normalizeKey(data.companyName));
      const tenantContracts = await db.select({ meter: contracts.meter }).from(contracts).where(eq(contracts.tenantId, tenantId));
      const meterExists = tenantContracts.some((contract) => normalizeKey(contract.meter) === normalizeKey(data.meter));

      let contractNumber: string | null = null;
      if (!meterExists) {
        contractNumber = await this.createContractFromInvoice(db, principal, data, matchedEntity?.email ?? data.email);
      }

      if (matchedEntity) {
        await db
          .update(legalEntities)
          .set({
            meters: matchedEntity.meters + (contractNumber ? 1 : 0),
            sites: matchedEntity.sites.includes(data.site) ? matchedEntity.sites : [...matchedEntity.sites, data.site],
          })
          .where(eq(legalEntities.id, matchedEntity.id));
      } else {
        await db.insert(legalEntities).values({
          tenantId,
          code: `GE-${String(entities.length + 1).padStart(3, "0")}`,
          name: data.companyName,
          email: data.email,
          address: data.address,
          sites: [data.site],
          meters: 1,
        });
      }

      const fileName = input.fileName || `Jahresabrechnung ${data.type} 2025`;
      await db.insert(invoices).values({
        tenantId,
        file: fileName,
        site: data.site,
        date: formatDate(new Date()),
        amount: data.amount,
        state: caps.isService ? "Geprüft" : "In Prüfung",
      });

      const entityName = matchedEntity?.name ?? data.companyName;
      await AuditLog.record(
        db,
        principal,
        matchedEntity ? "Rechnung durch KI zugeordnet" : "Gesellschaft durch KI angelegt",
        `${entityName} · ${fileName}${contractNumber ? ` · Zählpunkt ${data.meter} ergänzt` : ""}`,
        { viaAi: true },
      );
    });
  }

  /** Stores the outcome of a recognised supplier letter in the history. */
  async importLetter(principal: Principal, input: LetterImportInput): Promise<void> {
    ensureAllowed(capabilities(principal).canUpload, DENIED.noUpload);
    await AuditLog.record(this.db, principal, `${input.type} durch KI erkannt`, `${input.site} · ${input.summary}`, { viaAi: true });
  }

  /** Creates the contract for an unknown meter and its location (or bumps the location counters). */
  private async createContractFromInvoice(
    db: Database,
    principal: Principal,
    data: ExtractedInvoice,
    entityEmail: string,
  ): Promise<string> {
    const tenantId = principal.tenantId;
    await PlanLimits.assertMeterCapacity(db, tenantId);
    const number = await ContractService.nextNumber(db, tenantId, "KI");

    await db.insert(contracts).values({
      tenantId,
      number,
      site: data.site,
      address: data.address,
      type: data.type,
      provider: data.provider,
      meter: data.meter,
      malo: data.malo,
      price: "Aus Rechnung prüfen",
      base: "Aus Rechnung prüfen",
      consumption: data.consumption,
      cost: "Neu berechnen",
      start: "01.01.2025",
      end: "31.12.2025",
      cancellation: "Prüfung erforderlich",
      status: capabilities(principal).isService ? "Aktiv" : "Klärfall",
    });

    // A new location is created only when the bill names an unknown one; its
    // meters, cost and deadline are calculated from the contract just added.
    const [location] = await db
      .select({ id: locations.id })
      .from(locations)
      .where(and(eq(locations.tenantId, tenantId), eq(locations.name, data.site)));
    if (!location) {
      await db.insert(locations).values({
        tenantId,
        name: data.site,
        address: data.address,
        costCenter: "KI-NEU",
        notes: "Automatisch aus Jahresabrechnung erkannt",
        contact: "Noch nicht hinterlegt",
        phone: "",
        email: entityEmail,
      });
    }
    return number;
  }
}
