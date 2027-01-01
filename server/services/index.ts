/**
 * Composition root: wires every service with its dependencies. Route handlers
 * and tests obtain services only through `createServices`, so swapping an
 * implementation (e.g. a real mailer or a mock analyzer) happens in one place.
 */
import type { DocumentAnalyzer } from "@/server/ai/DocumentAnalyzer";
import { AttemptLimiter } from "@/server/auth/AttemptLimiter";
import { AuthService } from "@/server/auth/AuthService";
import type { AppConfig } from "@/server/config/env";
import type { Database } from "@/server/db/client";
import type { Mailer } from "@/server/mail/Mailer";
import type { WhatsAppGateway } from "@/server/whatsapp/WhatsAppGateway";
import { FileCompressor } from "@/server/storage/FileCompressor";
import { AiDocumentService } from "./AiDocumentService";
import { ChangeRequestService } from "./ChangeRequestService";
import { CompanyService } from "./CompanyService";
import { ContractService } from "./ContractService";
import { DemoService } from "./DemoService";
import { DispatchService } from "./DispatchService";
import { EmployeeService } from "./EmployeeService";
import { InvitationService } from "./InvitationService";
import { InvoiceService } from "./InvoiceService";
import { LocationService } from "./LocationService";
import { MeterReadingService } from "./MeterReadingService";
import { PasswordResetService } from "./PasswordResetService";
import { PortalQueryService } from "./PortalQueryService";
import { PowerOfAttorneyService } from "./PowerOfAttorneyService";
import { QuotaRequestService } from "./QuotaRequestService";
import { SetupService } from "./SetupService";
import { WhatsAppService } from "./WhatsAppService";

export type ServiceDependencies = {
  db: Database;
  config: AppConfig;
  mailer: Mailer;
  analyzer: DocumentAnalyzer;
  whatsapp: WhatsAppGateway;
};

/** Documents one customer may have read by the (paid) AI within 15 minutes. */
const MAX_AI_DOCUMENTS = 200;

/** Builds the full set of application services. */
export function createServices({ db, config, mailer, analyzer, whatsapp: gateway }: ServiceDependencies) {
  const compressor = new FileCompressor(config.ghostscriptPath);
  const changeRequests = new ChangeRequestService(db, compressor);
  const contractsService = new ContractService(db, changeRequests);
  const invitations = new InvitationService(db, mailer, config);
  const quota = new QuotaRequestService(db);
  const aiLimiter = new AttemptLimiter(db, "ai", MAX_AI_DOCUMENTS, "Es wurden gerade sehr viele Dokumente gelesen. Bitte in 15 Minuten erneut versuchen.");
  const readings = new MeterReadingService(db, analyzer, compressor, changeRequests, aiLimiter);
  const invoices = new InvoiceService(db, mailer, config.demoMode);
  const whatsapp = new WhatsAppService(db, gateway, readings, compressor, config.demoMode);
  const dispatches = new DispatchService(db, mailer, invoices, config.demoMode);
  const powersOfAttorney = new PowerOfAttorneyService(db, compressor);
  return {
    auth: new AuthService(db, config),
    portal: new PortalQueryService(db, { quota, whatsapp, dispatches, powersOfAttorney }, config.contact),
    company: new CompanyService(db),
    locations: new LocationService(db),
    contracts: contractsService,
    invoices,
    changeRequests,
    employees: new EmployeeService(db, invitations),
    invitations,
    passwordReset: new PasswordResetService(db, mailer, invitations),
    ai: new AiDocumentService(db, analyzer, compressor, aiLimiter),
    readings,
    whatsapp,
    dispatches,
    powersOfAttorney,
    quota,
    demo: new DemoService(db),
    setup: new SetupService(db, config),
  };
}

export type Services = ReturnType<typeof createServices>;
