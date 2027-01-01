/**
 * Typed HTTP client for the portal API. Components never call `fetch`
 * directly; they use these functions, so every endpoint is listed once.
 */
import type { LetterChanges } from "@/shared/letterChanges";
import type {
  AccessMode,
  BillReadingOutcome,
  CompanyProfileDTO,
  ContractDTO,
  CustomerRole,
  EmployeeRights,
  ExtractedInvoice,
  ExtractedLetter,
  LetterType,
  InvoiceDTO,
  InvoiceScenario,
  LocationFieldsDTO,
  PhotoReadingOutcome,
  ReadingKind,
  PortalSnapshot,
  ReadingFigures,
  SupplyPointFields,
  AdminAccountDTO,
  RequestUrgency,
  WhatsAppContactDTO,
} from "@/shared/domain";
import type { RequestableField } from "@/shared/recordFields";

/** Error returned by the API; `message` is the German text for the user. */
export class ApiError extends Error {
  /** Keeps the HTTP status next to the server's message, e.g. to react to 401. */
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

/** Response of every mutating endpoint. */
export type SnapshotResponse = { snapshot: PortalSnapshot };
/** `invitationLink` is set only while the server cannot send e-mails. */
export type InvitationResponse = SnapshotResponse & { invitationLink?: string };

type ContractPayload = Omit<ContractDTO, "id">;
type LocationPayload = Omit<LocationFieldsDTO, "id">;
type InvoicePayload = Omit<InvoiceDTO, "id">;

export type EmployeePayload = {
  /** Set when editing an existing employee. */
  id?: number;
  firstName: string;
  lastName: string;
  email: string;
  password: string;
  active: boolean;
  rights: EmployeeRights;
};

/** A further admin account; `id` is set when changing an existing one. */
export type AdminAccountPayload = Omit<AdminAccountDTO, "id" | "isOwner"> & { id?: number };
/** A person released for the WhatsApp number. */
export type WhatsAppContactPayload = Omit<WhatsAppContactDTO, "id"> & { id?: number };
/** "Änderung bei LORE anfragen". */
export type ContractChangePayload = { contractId: number; field: RequestableField; newValue: string; reason: string; urgency: RequestUrgency };

/** Sends a request and returns the parsed JSON, or throws ApiError. */
async function request<T>(method: string, url: string, body?: unknown): Promise<T> {
  const isForm = body instanceof FormData;
  const response = await fetch(url, {
    method,
    credentials: "same-origin",
    headers: body && !isForm ? { "Content-Type": "application/json" } : undefined,
    body: body === undefined ? undefined : isForm ? body : JSON.stringify(body),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new ApiError((data as { error?: string }).error ?? "Unerwarteter Fehler.", response.status);
  }
  return data as T;
}

/** Builds the multipart body for AI uploads (file is optional in demo mode). */
function uploadForm(file: File | null, fields: Record<string, string>): FormData {
  const form = new FormData();
  if (file) form.set("file", file);
  for (const [key, value] of Object.entries(fields)) form.set(key, value);
  return form;
}

/** Form data with one optional document (see parseBodyWithFile on the server). */
function withFile(data: unknown, file: File | null): unknown {
  return file ? uploadForm(file, { data: JSON.stringify(data) }) : data;
}

/** Optional fields of a meter photo / bill upload (see server/http/uploads.ts). */
export type ReadingUploadOptions = {
  contractId?: number;
  /** The user keeps the chosen meter although the file shows another number. */
  confirmed?: boolean;
  readOn?: string;
  /** Set when the user confirmed "Ja, neuer Zähler". */
  newMeterAddress?: string;
  newMeterType?: string;
  newMeterProvider?: string;
};

/** Changed fields of a photo reading; undefined = unchanged. */
export type ReadingCorrectionFields = { readOn?: string; value?: number };

/** Result after comparing a billed reading with the bill. */
export type ReadingCheckFields = { kind: ReadingKind; value: number; billCorrect: boolean };

/** Multipart body for meter photos/bills: the files plus the optional fields that are set. */
function readingForm(files: File[], fields: ReadingUploadOptions): FormData {
  const form = new FormData();
  for (const file of files) form.append("file", file);
  for (const [key, value] of Object.entries(fields)) if (value) form.set(key, String(value));
  return form;
}

/** A reviewed bill; contractId only if the user chose another contract than suggested. */
export type InvoiceUpload = { fileName: string; data: ExtractedInvoice; file: File | null; contractId?: number };

/** A reviewed supplier letter; empty changes = the contract keeps its value. */
export type LetterUpload = { type: LetterType; effectiveFrom: string; contractId: number; changes: LetterChanges; file: File | null };

export const portalApi = {
  /** Loads the full portal state. */
  load: () => request<SnapshotResponse>("GET", "/api/portal"),

  // ── WhatsApp ──
  saveWhatsAppNumber: (number: string, phoneId: string) => request<SnapshotResponse>("PUT", "/api/whatsapp/number", { number, phoneId }),
  saveWhatsAppContact: (contact: WhatsAppContactPayload) => request<SnapshotResponse>("PUT", "/api/whatsapp/contacts", contact),
  removeWhatsAppContact: (id: number) => request<SnapshotResponse>("DELETE", `/api/whatsapp/contacts/${id}`),
  /** Books a waiting photo or PDF with the confirmed meter (and value). */
  answerWhatsApp: (messageId: number, contractId: number, value?: number) =>
    request<SnapshotResponse>("POST", `/api/whatsapp/messages/${messageId}`, { contractId, value }),
  dismissWhatsApp: (messageId: number) => request<SnapshotResponse>("DELETE", `/api/whatsapp/messages/${messageId}`),
  /** Demo: lets a sample photo arrive. */
  receiveWhatsAppSample: (contactId: number, isClear: boolean) => request<SnapshotResponse>("POST", "/api/whatsapp/sample", { contactId, isClear }),

  // ── One-click mails ──
  saveGridOperator: (contractId: number, gridOperator: string, gridEmail: string) =>
    request<SnapshotResponse>("PUT", `/api/contracts/${contractId}/grid-operator`, { gridOperator, gridEmail }),
  /** Latest reading → grid operator. */
  sendReading: (contractId: number) => request<SnapshotResponse>("POST", `/api/contracts/${contractId}/send-reading`),
  /** Bill as PDF → bookkeeping. */
  sendBill: (invoiceId: number) => request<SnapshotResponse>("POST", `/api/invoices/${invoiceId}/send-bill`),
  remindDispatch: (id: number) => request<SnapshotResponse>("POST", `/api/dispatches/${id}`, { action: "erinnern" }),
  confirmDispatch: (id: number) => request<SnapshotResponse>("POST", `/api/dispatches/${id}`, { action: "bestaetigen" }),

  // ── Requests to LORE and powers of attorney ──
  requestContractChange: (change: ContractChangePayload, file: File | null) =>
    request<SnapshotResponse>("POST", "/api/change-requests", withFile(change, file)),
  requestOffers: (contractIds: number[]) => request<SnapshotResponse>("POST", "/api/change-requests/offers", { contractIds }),
  signPowerOfAttorney: (data: { locationId: number; signerName: string; signerRole: string; signature: string }) =>
    request<SnapshotResponse>("POST", "/api/powers-of-attorney", data),
  revokePowerOfAttorney: (id: number) => request<SnapshotResponse>("DELETE", `/api/powers-of-attorney/${id}`),
  /** Owner and LORE: creates or changes a further admin. */
  saveAdminAccount: (admin: AdminAccountPayload) => request<InvitationResponse>("PUT", "/api/employees/admins", admin),

  // ── Session ──
  /** LORE staff: shows the portal of the chosen (or open) customer in another view. */
  switchView: (accessMode: AccessMode, customerRole?: CustomerRole, tenantId?: number) =>
    request<SnapshotResponse>("POST", "/api/session/view", { accessMode, customerRole, tenantId }),
  /** Demo access switch (top bar / settings / access portal). */
  switchDemoAccess: (accessMode: AccessMode, customerRole?: CustomerRole) =>
    request<SnapshotResponse>("POST", "/api/session/demo", { accessMode, customerRole }),
  /** LORE: opens another customer's area. */
  switchCustomer: (tenantId: number) => request<SnapshotResponse>("POST", "/api/session/tenant", { tenantId }),
  /** Separate admin login. */
  adminLogin: (email: string, password: string) =>
    request<SnapshotResponse>("POST", "/api/session/admin-login", { email, password }),
  /** First start: creates the first LORE account and signs it in. */
  createFirstAdmin: (data: { firstName: string; lastName: string; email: string; password: string }) =>
    request<{ ok: true }>("POST", "/api/setup", data),
  /** E-mail/password login of the /login page. */
  login: (email: string, password: string) => request<{ ok: true }>("POST", "/api/session/login", { email, password }),
  /** "Passwort vergessen": e-mails a link; the answer is the same for unknown addresses. */
  requestPasswordReset: (email: string) => request<{ ok: true }>("POST", "/api/password-reset", { email }),
  /** LORE: password link for the admin of the open customer; `link` only while no e-mail can be sent. */
  createCustomerPasswordLink: () => request<{ name: string; email: string; link?: string }>("POST", "/api/password-reset/customer-link"),
  logout: () => request<{ ok: true }>("POST", "/api/session/logout"),
  resetDemo: () => request<SnapshotResponse>("POST", "/api/demo/reset"),

  // ── Company ──
  saveCompany: (profile: CompanyProfileDTO) => request<SnapshotResponse>("PUT", "/api/company", profile),

  // ── Contracts & meters ──
  createContract: (data: ContractPayload) => request<SnapshotResponse>("POST", "/api/contracts", data),
  updateContract: (id: number, data: ContractPayload) => request<SnapshotResponse>("PUT", `/api/contracts/${id}`, data),
  deleteContract: (id: number) => request<SnapshotResponse>("DELETE", `/api/contracts/${id}`),
  /** Removes a document attached to a contract. */
  deleteContractFile: (id: number) => request<SnapshotResponse>("DELETE", `/api/files/${id}`),
  addSupplyPoint: (data: SupplyPointFields, file: File | null) =>
    request<SnapshotResponse & { outcome: "created" | "requested" }>("POST", "/api/supply-points", withFile(data, file)),

  // ── Locations ──
  createLocation: (data: LocationPayload) => request<SnapshotResponse>("POST", "/api/locations", data),
  updateLocation: (id: number, data: LocationPayload) => request<SnapshotResponse>("PUT", `/api/locations/${id}`, data),
  deleteLocation: (id: number) => request<SnapshotResponse>("DELETE", `/api/locations/${id}`),

  // ── Documents ──
  createInvoice: (data: InvoicePayload) => request<SnapshotResponse>("POST", "/api/invoices", data),
  updateInvoice: (id: number, data: InvoicePayload) => request<SnapshotResponse>("PUT", `/api/invoices/${id}`, data),
  deleteInvoice: (id: number) => request<SnapshotResponse>("DELETE", `/api/invoices/${id}`),
  sendInvoice: (id: number) => request<SnapshotResponse & { recipient: string }>("POST", `/api/invoices/${id}/send`),

  // ── Change requests ──
  /** Corrections and withdrawal are possible until LORE has approved the request. */
  reviseSupplyPoint: (id: number, data: SupplyPointFields, file: File | null) =>
    request<SnapshotResponse>("PUT", `/api/change-requests/${id}/supply-point`, withFile(data, file)),
  withdrawChangeRequest: (id: number) => request<SnapshotResponse>("DELETE", `/api/change-requests/${id}`),
  /** LORE: asks the customer something about the request. */
  askAboutRequest: (id: number, question: string) => request<SnapshotResponse>("POST", `/api/change-requests/${id}/question`, { question }),
  advanceChangeRequest: (id: number) => request<SnapshotResponse>("POST", `/api/change-requests/${id}/advance`),

  // ── Invitations ──
  /** LORE: invites a new customer company; the admin receives the e-mail. */
  inviteCustomer: (data: { company: string; firstName: string; lastName: string; email: string }) =>
    request<InvitationResponse>("POST", "/api/invitations/customers", data),
  /** The person behind a one-time link sets the password; afterwards the session cookie is set. */
  acceptInvitation: (token: string, password: string) =>
    request<{ ok: true }>("POST", `/api/invitations/${encodeURIComponent(token)}/accept`, { password }),

  // ── Employees ──
  saveEmployee: (data: EmployeePayload) => request<InvitationResponse>("PUT", "/api/employees", data),

  // ── AI ──
  analyzeInvoice: (file: File | null, scenario: InvoiceScenario) =>
    request<{ fileName: string; data: ExtractedInvoice }>("POST", "/api/ai/invoices/analyze", uploadForm(file, { scenario })),
  importInvoice: (upload: InvoiceUpload) =>
    request<SnapshotResponse>("POST", "/api/ai/invoices/import", withFile({ fileName: upload.fileName, data: upload.data, contractId: upload.contractId }, upload.file)),
  analyzeLetter: (file: File | null, type: string) =>
    request<{ fileName: string; result: ExtractedLetter }>("POST", "/api/ai/letters/analyze", uploadForm(file, { type })),
  importLetter: ({ file, ...data }: LetterUpload) => request<SnapshotResponse>("POST", "/api/ai/letters/import", withFile(data, file)),

  // ── Meter readings ──
  /** Meter photo → AI reads it, stores photo + reading with the matching meter. */
  uploadMeterPhoto: (photo: File, options: ReadingUploadOptions) =>
    request<SnapshotResponse & { outcome: PhotoReadingOutcome }>("POST", "/api/meter-readings/photo", readingForm([photo], options)),
  /** Corrects the day and/or value of a photo reading. */
  correctReading: (id: number, fields: ReadingCorrectionFields) =>
    request<SnapshotResponse & { figures: ReadingFigures }>("PUT", `/api/meter-readings/${id}`, fields),
  checkReading: (id: number, fields: ReadingCheckFields) => request<SnapshotResponse>("POST", `/api/meter-readings/${id}/check`, fields),
  deleteReading: (id: number) => request<SnapshotResponse>("DELETE", `/api/meter-readings/${id}`),
  /** Bill (PDF or page photos) → AI checks real vs. estimated readings. */
  uploadBill: (pages: File[], options: ReadingUploadOptions) =>
    request<SnapshotResponse & { outcome: BillReadingOutcome }>("POST", "/api/meter-readings/bill", readingForm(pages, options)),

  // ── Meter quota ──
  /** Customer asks LORE for additional (paid) meters. */
  requestMeters: (extraMeters: number, message: string) =>
    request<SnapshotResponse>("POST", "/api/meter-quota/requests", { extraMeters, message }),
  /** LORE approves or declines. */
  decideMeterRequest: (id: number, approve: boolean) =>
    request<SnapshotResponse>("POST", `/api/meter-quota/requests/${id}/decide`, { approve }),
  /** Customer hides LORE's answer. */
  dismissMeterRequest: (id: number) => request<SnapshotResponse>("POST", `/api/meter-quota/requests/${id}/dismiss`),
};
