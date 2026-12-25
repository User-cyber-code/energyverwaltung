/**
 * Composition root: wires every service with its dependencies. Route handlers
 * and tests obtain services only through `createServices`, so swapping an
 * implementation (e.g. a real mailer or a mock analyzer) happens in one place.
 */
import type { DocumentAnalyzer } from "@/server/ai/DocumentAnalyzer";
import { AuthService } from "@/server/auth/AuthService";
import type { AppConfig } from "@/server/config/env";
import type { Database } from "@/server/db/client";
import type { Mailer } from "@/server/mail/Mailer";
import { FileCompressor } from "@/server/storage/FileCompressor";
import { AiDocumentService } from "./AiDocumentService";
import { ChangeRequestService } from "./ChangeRequestService";
import { CompanyService } from "./CompanyService";
import { ContractService } from "./ContractService";
import { DemoService } from "./DemoService";
import { EmployeeService } from "./EmployeeService";
import { InvitationService } from "./InvitationService";
import { InvoiceService } from "./InvoiceService";
import { LocationService } from "./LocationService";
import { MeterReadingService } from "./MeterReadingService";
import { PasswordResetService } from "./PasswordResetService";
import { PortalQueryService } from "./PortalQueryService";
import { QuotaRequestService } from "./QuotaRequestService";
import { SetupService } from "./SetupService";

export type ServiceDependencies = {
  db: Database;
  config: AppConfig;
  mailer: Mailer;
  analyzer: DocumentAnalyzer;
};

/** Builds the full set of application services. */
export function createServices({ db, config, mailer, analyzer }: ServiceDependencies) {
  const compressor = new FileCompressor(config.ghostscriptPath);
  const changeRequests = new ChangeRequestService(db, compressor);
  const contractsService = new ContractService(db, changeRequests);
  const invitations = new InvitationService(db, mailer, config);
  const quota = new QuotaRequestService(db);
  return {
    auth: new AuthService(db, config),
    portal: new PortalQueryService(db, quota, config.contact),
    company: new CompanyService(db),
    locations: new LocationService(db),
    contracts: contractsService,
    invoices: new InvoiceService(db, mailer, config.demoMode),
    changeRequests,
    employees: new EmployeeService(db, invitations),
    invitations,
    passwordReset: new PasswordResetService(db, mailer, invitations),
    ai: new AiDocumentService(db, analyzer, compressor),
    readings: new MeterReadingService(db, analyzer, compressor, changeRequests),
    quota,
    demo: new DemoService(db),
    setup: new SetupService(db, config),
  };
}

export type Services = ReturnType<typeof createServices>;
