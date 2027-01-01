"use client";

/**
 * Root client component of the portal. It owns only UI state (current view,
 * search, which dialog is open); all business data lives in the snapshot that
 * the server returns after every action (see usePortal).
 */
import { useMemo, useState } from "react";
import type {
  AccessMode,
  AdminAccountDTO,
  ChangeRequestDTO,
  ContractDTO,
  ContractFileDTO,
  EmployeeDTO,
  CustomerRole,
  CustomerSummaryDTO,
  InvoiceDTO,
  LocationDTO,
  LocationFieldsDTO,
  MeterReadingDTO,
  PortalSnapshot,
  PowerOfAttorneyDTO,
  PurchaseBundleDTO,
  SupplyPointFields,
  WhatsAppContactDTO,
  WhatsAppMessageDTO,
} from "@/shared/domain";
import { DENIED } from "@/shared/permissions";
import { TEAM_SUPPORT } from "@/shared/support";
import { portalApi, type AdminAccountPayload, type EmployeePayload, type SnapshotResponse, type InvoiceUpload, type LetterUpload, type ReadingCorrectionFields } from "./api/portalApi";
import { AccessPortalDialog } from "./dialogs/AccessPortalDialog";
import { AdminAccountDialog } from "./dialogs/AdminAccountDialog";
import { AdminLoginDialog } from "./dialogs/AdminLoginDialog";
import { AiInvoiceDialog } from "./dialogs/AiInvoiceDialog";
import { AiLetterDialog } from "./dialogs/AiLetterDialog";
import { contractMatches, locationMatches, searchPortal, type SearchHit } from "./search";
import { CustomerViewDialog } from "./dialogs/CustomerViewDialog";
import { CompanyProfileDialog } from "./dialogs/CompanyProfileDialog";
import { ContractDetailDialog } from "./dialogs/ContractDetailDialog";
import { CustomersView } from "./views/CustomersView";
import { AccountLinkDialog } from "./dialogs/AccountLinkDialog";
import { InviteCustomerDialog, type InviteCustomerPayload } from "./dialogs/InviteCustomerDialog";
import { EmployeeAccessDialog } from "./dialogs/EmployeeAccessDialog";
import { MeterReadingDialog, type ReadingMode, type ReadingOutcome, type ReadingUploadOptions } from "./dialogs/MeterReadingDialog";
import { QuotaRequestDialog } from "./dialogs/QuotaRequestDialog";
import { askConfirm, showMessage } from "./components/Messages";
import { QuotaNotice, QuotaRequestsPanel } from "./components/MeterQuota";
import { NewSupplyDialog } from "./dialogs/NewSupplyDialog";
import { RequestQuestionDialog } from "./dialogs/RequestQuestionDialog";
import { RecordEditorDialog, type Draft, type EditorTarget } from "./dialogs/RecordEditorDialog";
import { ContractChangeDialog, GridOperatorDialog, PowerOfAttorneyDialog } from "./dialogs/ServiceDialogs";
import { WhatsAppAnswerDialog, WhatsAppContactDialog, WhatsAppNumberDialog } from "./dialogs/WhatsAppDialogs";
import { usePortal } from "./hooks/usePortal";
import { Sidebar } from "./layout/Sidebar";
import { TabBar } from "./layout/TabBar";
import { Topbar } from "./layout/Topbar";
import { ALL_YEARS } from "@/shared/invoiceYears";
import { placesOfSites } from "@/shared/places";
import { LOCATION_FIELDS } from "@/shared/recordFields";
import { visibleAreas, type View } from "./navigation";
import { AiCenterView } from "./views/AiCenterView";
import { AutopilotView } from "./views/AutopilotView";
import { ChangesView } from "./views/ChangesView";
import { ContractsView } from "./views/ContractsView";
import { CostsView } from "./views/CostsView";
import { DashboardView, greetingFor } from "./views/DashboardView";
import { InvoicesView } from "./views/InvoicesView";
import { LocationsView } from "./views/LocationsView";
import { MandatesView } from "./views/MandatesView";
import { MetersView } from "./views/MetersView";
import { SettingsView } from "./views/SettingsView";
import { WhatsAppView } from "./views/WhatsAppView";

/** At most one dialog is open at a time (besides the contract detail popup). */
type OpenDialog =
  | { kind: "none" }
  | { kind: "company" }
  | { kind: "aiInvoice" }
  | { kind: "aiLetter" }
  /** employee = null: create a new employee account. */
  | { kind: "employee"; employee: EmployeeDTO | null }
  /** Separate admin login; afterwards the editor for `employee` opens. */
  | { kind: "adminLogin"; employee: EmployeeDTO | null }
  | { kind: "accessPortal" }
  /** LORE: which customer should be shown in the customer/admin view? */
  | { kind: "customerView"; mode: "customer" | "admin" }
  | { kind: "inviteCustomer" }
  /** One-time link to pass on while no e-mail can be sent. */
  | { kind: "accountLink"; purpose: "invitation" | "password_reset"; name: string; link: string }
  /** request = correct this request instead of filing a new one. */
  | { kind: "newSupply"; presetAddress: string; request?: ChangeRequestDTO }
  | { kind: "requestQuestion"; request: ChangeRequestDTO }
  /** Meter photo or bill upload; contractId preselects the meter. */
  | { kind: "meterReading"; mode: ReadingMode; contractId?: number }
  | { kind: "quotaRequest" }
  | { kind: "admin"; admin: AdminAccountDTO | null }
  | { kind: "whatsappNumber" }
  | { kind: "whatsappContact"; contact: WhatsAppContactDTO | null }
  | { kind: "whatsappAnswer"; message: WhatsAppMessageDTO }
  | { kind: "gridOperator"; contract: ContractDTO }
  | { kind: "contractChange"; contract: ContractDTO }
  | { kind: "powerOfAttorney"; location: LocationDTO }
  | { kind: "editor"; target: EditorTarget };

const NO_DIALOG: OpenDialog = { kind: "none" };

/** Keeps only the editable location fields (the calculated figures are not sent). */
function pickLocationFields(draft: Draft): Omit<LocationFieldsDTO, "id"> {
  const texts = Object.fromEntries(LOCATION_FIELDS.map(([key]) => [key, String(draft[key] ?? "")]));
  return { ...texts, areaM2: draft.areaM2 ? Number(draft.areaM2) : null } as Omit<LocationFieldsDTO, "id">;
}

/** Removes the database id so a DTO can be sent as an update payload. */
function withoutId<T extends { id: number }>(record: T): Draft {
  const rest: Record<string, unknown> = { ...record };
  delete rest.id;
  return rest as Draft;
}

/** Empty form for "Standort hinzufügen"; its figures come from the contracts later. */
function newLocationDraft(): Draft {
  return {
    name: "Neuer Standort",
    address: "",
    usage: "",
    areaM2: null,
    costCenter: "",
    notes: "",
    contact: "",
    phone: "",
    email: "",
  };
}

/** Empty form for a new document upload. */
function newInvoiceDraft(): Draft {
  return { file: "Neue Jahresabrechnung", site: "", date: new Date().toLocaleDateString("de-DE"), amount: "0,00 €", state: "Neu" };
}

/** Portal shell: sidebar, top bar, the active view and all dialogs. */
export function PortalApp({ initialSnapshot }: { initialSnapshot: PortalSnapshot }) {
  const { snapshot, capabilities, run } = usePortal(initialSnapshot);
  const { session, contracts, locations } = snapshot;
  const { isService, isAdmin, canDirectEdit, canUpload, canReadMeters, canRequestChanges } = capabilities;

  const [view, setView] = useState<View>(isService ? "Kunden" : "Dashboard");
  const areas = useMemo(() => visibleAreas(capabilities), [capabilities]);
  /** A page the person may not see falls back to the first one of the menu. */
  const activeArea = areas.find((area) => area.pages.some((page) => page.view === view)) ?? areas[0];
  const activeView: View | undefined = activeArea?.pages.some((page) => page.view === view) ? view : activeArea?.pages[0].view;
  const [query, setQuery] = useState("");
  const [mobileMenu, setMobileMenu] = useState(false);
  const [year, setYear] = useState(ALL_YEARS);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [dialog, setDialog] = useState<OpenDialog>(NO_DIALOG);
  /** Closes whichever dialog is open. */
  const closeDialog = () => setDialog(NO_DIALOG);

  const selected = contracts.find((c) => c.id === selectedId) ?? null;
  const places = useMemo(() => placesOfSites(locations, contracts), [locations, contracts]);
  const filteredLocations = useMemo(
    () => locations.filter((l) => locationMatches(query, l)),
    [query, locations],
  );
  const filteredContracts = useMemo(
    () => contracts.filter((c) => contractMatches(query, c)),
    [query, contracts],
  );
  const hits = useMemo(() => searchPortal(snapshot, query), [query, snapshot]);

  // ── Navigation ─────────────────────────────────────────────────────────

  /** Switches the main view and closes the mobile menu. */
  const switchView = (next: View) => {
    setView(next);
    setMobileMenu(false);
    window.scrollTo(0, 0); // every page starts at its top
  };

  /** Opens the contract detail popup. */
  const openContract = (contract: ContractDTO) => setSelectedId(contract.id);

  // ── Access ──────────────────────────────────────────────────────

  /** Shows the portal in another view: LORE staff keep their account, the demo signs in as the matching demo user. */
  const switchAccess = async (mode: AccessMode, role?: CustomerRole, customer?: CustomerSummaryDTO) => {
    // Coming from the LORE view, the customer is chosen and confirmed first.
    if (!session.demoMode && isService && mode !== "service" && !customer) return setDialog({ kind: "customerView", mode });
    if (!(await run(() => (session.demoMode ? portalApi.switchDemoAccess(mode, role) : portalApi.switchView(mode, role, customer?.id))))) return;
    if (customer) closeDialog();
    // LORE lands on its customer overview; leaving LORE access leaves that page.
    setView((current) => (mode === "service" ? "Kunden" : current === "Kunden" ? "Dashboard" : current));
  };

  /** LORE: opens the chosen customer's area and shows its dashboard. */
  const openCustomer = async (customer: CustomerSummaryDTO) => {
    if (await run(() => portalApi.switchCustomer(customer.id))) switchView("Dashboard");
  };

  /** Search result: opens the record itself or the page that shows it. */
  const openHit = (hit: SearchHit) => {
    // A location stays in the search field, so its page shows just this one.
    setQuery(hit.kind === "location" ? hit.record.name : "");
    if (hit.kind === "contract") openContract(hit.record);
    else if (hit.kind === "customer") void openCustomer(hit.record);
    else switchView(hit.kind === "location" ? "Standorte" : "Rechnungen");
  };

  /** Ends the session and returns to the sign-in page. */
  const logout = async () => {
    if (await run(() => portalApi.logout())) window.location.assign("/login");
  };

  /** Top bar: in the demo "Adminzugang" needs the separate admin login. */
  const onTopbarAccess = (mode: AccessMode) => (mode === "admin" && session.demoMode ? setDialog({ kind: "adminLogin", employee: null }) : switchAccess(mode));

  /** Access portal tiles. */
  const onAccessPortalSelect = async (mode: AccessMode) => {
    if (mode === "admin") return setDialog({ kind: "adminLogin", employee: null });
    closeDialog();
    await switchAccess(mode);
  };

  /** Separate admin login; on success opens the employee editor that was requested. */
  const adminLogin = async (email: string, password: string, employee: EmployeeDTO | null) => {
    if (await run(() => portalApi.adminLogin(email, password))) setDialog({ kind: "employee", employee });
  };

  /** Restores the demo data after confirmation. */
  const resetDemo = async () => {
    if (!(await askConfirm("Demodaten zurücksetzen?", "Alle manuellen Änderungen werden verworfen.", "Zurücksetzen"))) return;
    await run(() => portalApi.resetDemo());
  };

  // ── Opening editors (same rules and messages as before) ────────────────

  /** Contract: null = "Vertrag hinzufügen" (opens the supply-point form). */
  const editContract = (contract: ContractDTO | null) => {
    if (!contract) {
      if (!canDirectEdit) return showMessage(DENIED.readOnly, { title: "Nicht möglich" });
      return setDialog({ kind: "newSupply", presetAddress: "" });
    }
    if (!canDirectEdit) return showMessage(DENIED.readOnly, { title: "Nicht möglich" });
    setDialog({ kind: "editor", target: { kind: "contract", id: contract.id, initial: withoutId(contract) } });
  };

  /** Location: null = add a new location (LORE only). */
  const editLocation = (location: LocationDTO | null) => {
    if (!canDirectEdit) return showMessage(DENIED.readOnly, { title: "Nicht möglich" });
    if (!isService && !location) return showMessage(DENIED.newLocationByService, { title: "Nicht möglich" });
    setDialog({
      kind: "editor",
      target: location
        ? { kind: "location", id: location.id, initial: withoutId(location) }
        : { kind: "location", id: null, initial: newLocationDraft() },
    });
  };

  /** Document: null = upload a new document. */
  const editInvoice = (invoice: InvoiceDTO | null) => {
    if (!isService) {
      if (invoice) return showMessage(DENIED.invoiceReadOnly, { title: "Nicht möglich" });
      if (!canUpload) return showMessage(DENIED.noUpload, { title: "Nicht möglich" });
    }
    setDialog({
      kind: "editor",
      target: invoice
        ? { kind: "invoice", id: invoice.id, initial: withoutId(invoice) }
        : { kind: "invoice", id: null, initial: newInvoiceDraft() },
    });
  };

  // ── Saving ─────────────────────────────────────────────────────────────

  /** Sends the editor draft to the matching create/update endpoint. */
  const saveRecord = async ({ kind, id }: EditorTarget, draft: Draft) => {
    const saved = await run(() => {
      if (kind === "contract") {
        const data = draft as unknown as Omit<ContractDTO, "id">;
        return id === null ? portalApi.createContract(data) : portalApi.updateContract(id, data);
      }
      if (kind === "location") {
        const data = pickLocationFields(draft);
        return id === null ? portalApi.createLocation(data) : portalApi.updateLocation(id, data);
      }
      const data = draft as unknown as Omit<InvoiceDTO, "id">;
      return id === null ? portalApi.createInvoice(data) : portalApi.updateInvoice(id, data);
    });
    if (saved) closeDialog();
  };

  /** Deletes a record after confirmation (customers: contracts only). */
  const deleteRecord = async (kind: EditorTarget["kind"], id: number) => {
    if (!(await askConfirm("Diesen Datensatz löschen?", kind === "contract" ? "Der Vertrag, seine Zählerstände und Dokumente werden gelöscht. Das kann nicht rückgängig gemacht werden." : "Das kann nicht rückgängig gemacht werden.", "Löschen"))) return;
    const deleted = await run(() =>
      kind === "contract" ? portalApi.deleteContract(id) : kind === "location" ? portalApi.deleteLocation(id) : portalApi.deleteInvoice(id),
    );
    if (deleted) {
      closeDialog();
      setSelectedId(null);
    }
  };

  /** Adds a meter; the server files a request instead when the package is full. Also corrects such a request. */
  const submitSupplyPoint = async (data: SupplyPointFields, file: File | null, existing?: ChangeRequestDTO) => {
    if (existing) {
      if (await run(() => portalApi.reviseSupplyPoint(existing.id, data, file))) showRequests(existing);
      return;
    }
    const result = await run(() => portalApi.addSupplyPoint(data, file));
    if (!result) return;
    if (result.outcome === "requested") return showRequests();
    closeDialog();
    setView("Verträge");
    showMessage(`Zähler ${data.meter} steht jetzt unter „Verträge“.`, { title: "Vertrag angelegt", tone: "success" });
  };

  /** After sending or correcting a request: shows the list and says what happens next. */
  const showRequests = (existing?: ChangeRequestDTO) => {
    closeDialog();
    setView("Anträge");
    if (isService) return;
    showMessage("LORE prüft den Antrag. Bis zur Freigabe können Sie ihn hier bearbeiten oder zurückziehen.", {
      title: existing ? "Änderungen gespeichert" : "Antrag gesendet",
      tone: "success",
    });
  };

  /** Opens the form a request was made with, filled in. */
  const editRequest = (request: ChangeRequestDTO) => setDialog({ kind: "newSupply", presetAddress: "", request });

  /** Asks first, then deletes a request LORE has not decided yet. */
  const withdrawRequest = async (request: ChangeRequestDTO) => {
    if (await askConfirm("Antrag zurückziehen?", `${request.number} wird gelöscht und von LORE nicht mehr bearbeitet.`, "Zurückziehen")) {
      await run(() => portalApi.withdrawChangeRequest(request.id));
    }
  };

  /** Asks first, then deletes one uploaded document. */
  const deleteUpload = async (title: string, text: string, remove: () => ReturnType<typeof portalApi.deleteInvoice>) => {
    if (await askConfirm(title, `${text} Das kann nicht rückgängig gemacht werden.`, "Löschen")) await run(remove);
  };
  /** Deletes a bill together with the readings taken from it. */
  const deleteInvoice = (invoice: InvoiceDTO) =>
    deleteUpload("Rechnung löschen?", `„${invoice.file}“ wird mit den daraus gelesenen Zählerständen gelöscht. Der Vertrag bleibt bestehen.`, () => portalApi.deleteInvoice(invoice.id));
  /** Deletes one meter reading and its photo. */
  const deleteReading = (reading: MeterReadingDTO) =>
    deleteUpload("Zählerstand löschen?", `Der Zählerstand vom ${reading.readOn} wird${reading.fileUrl ? " mit seinem Foto" : ""} gelöscht.`, () => portalApi.deleteReading(reading.id));
  /** Deletes a document that was filed with a contract. */
  const deleteContractFile = (file: ContractFileDTO) =>
    deleteUpload("Dokument löschen?", `„${file.fileName}“ wird gelöscht.`, () => portalApi.deleteContractFile(file.id));

  /** Tells the LORE team support about a document. */
  const sendInvoice = async (invoice: InvoiceDTO) => {
    if (TEAM_SUPPORT.placeholder && !session.demoMode) {
      return showMessage("Die Support-Adresse ist ein Platzhalter und wird später eingetragen. Es wurde nichts gesendet.", { title: "Noch nicht verfügbar", tone: "info" });
    }
    const result = await run(() => portalApi.sendInvoice(invoice.id));
    if (result) showMessage(`${invoice.file} wurde an ${result.recipient} gesendet.`, { title: "Versand erfolgreich", tone: "success" });
  };

  /** Imports AI-recognised invoice data; returns whether it succeeded. */
  const importInvoice = async (upload: InvoiceUpload) => {
    const imported = await run(() => portalApi.importInvoice(upload));
    if (imported) closeDialog();
    return imported !== null;
  };

  /** Takes a reviewed supplier letter into its contract and opens that contract. */
  const importLetter = async (letter: LetterUpload) => {
    if (await run(() => portalApi.importLetter(letter))) {
      closeDialog();
      setSelectedId(letter.contractId);
    }
  };

  /** Uploads a meter photo or bill; the snapshot (readings, invoices, requests) is refreshed by `run`. */
  const uploadReading = async (mode: ReadingMode, files: File[], options: ReadingUploadOptions): Promise<ReadingOutcome | null> => {
    const result = await run<{ outcome: ReadingOutcome }>(() =>
      mode === "photo" ? portalApi.uploadMeterPhoto(files[0], options) : portalApi.uploadBill(files, options),
    );
    return result?.outcome ?? null;
  };

  /** Corrects day and/or value of a photo reading; null after an error. */
  const correctReading = async (id: number, fields: ReadingCorrectionFields) => (await run(() => portalApi.correctReading(id, fields)))?.figures ?? null;

  // ── Meter quota (package + paid extra meters) ──────────────────────────

  /** The customer's open request, if any (only one at a time). */
  const pendingQuotaRequest = isService ? undefined : snapshot.quotaRequests.find((r) => r.status === "offen");

  /** Customer asks LORE for more meters; true when the request was saved. */
  const requestMeters = async (extraMeters: number, message: string) =>
    (await run(() => portalApi.requestMeters(extraMeters, message))) !== null;

  /** LORE approves or declines a request. */
  const decideMeterRequest = async (id: number, approve: boolean) => {
    const request = snapshot.quotaRequests.find((r) => r.id === id);
    const confirmed = approve
      ? await askConfirm("Zählpunkte freigeben?", `${request?.extraMeters} zusätzliche Zählpunkte für ${request?.company}. Sie werden zusätzlich berechnet.`, "Freigeben")
      : await askConfirm("Anfrage ablehnen?", `Anfrage von ${request?.company} über ${request?.extraMeters} Zählpunkte.`, "Ablehnen");
    if (confirmed) await run(() => portalApi.decideMeterRequest(id, approve));
  };

  /** Texts for the bell: open requests (LORE) or LORE's answers (customer). */
  const openQuestions = snapshot.whatsapp.messages.filter((message) => message.status === "rueckfrage").length;
  const overdueMails = snapshot.dispatches.filter((dispatch) => dispatch.overdue).length;
  /** Shown on the dashboard and behind the bell. */
  const tasks: { text: string; action: string; view: View }[] = [
    ...(openQuestions ? [{ text: openQuestions === 1 ? "1 Foto oder Dokument aus WhatsApp wartet auf Ihre Bestätigung." : `${openQuestions} Fotos oder Dokumente aus WhatsApp warten auf Ihre Bestätigung.`, action: "Zuordnen", view: "WhatsApp" as const }] : []),
    ...(overdueMails ? [{ text: overdueMails === 1 ? "1 versendeter Zählerstand oder Beleg ist noch nicht bestätigt." : `${overdueMails} versendete Zählerstände oder Belege sind noch nicht bestätigt.`, action: "Erinnern", view: "Autopilot" as const }] : []),
  ];
  const quotaAlerts = snapshot.quotaRequests.map((r) =>
    isService
      ? `${r.company} fragt ${r.extraMeters} zusätzliche Zählpunkte an.`
      : r.status === "offen"
        ? `Ihre Anfrage über ${r.extraMeters} Zählpunkte wird von LORE geprüft.`
        : `LORE hat Ihre Anfrage über ${r.extraMeters} Zählpunkte ${r.status}.`,
  );
  const alerts = [
    ...quotaAlerts,
    ...tasks.map((task) => task.text),
  ];

  /** Opens the meter photo upload, optionally for one meter (closes the contract popup). */
  const recordReading = (contract?: ContractDTO) => {
    setSelectedId(null);
    setDialog({ kind: "meterReading", mode: "photo", contractId: contract?.id });
  };

  /** Runs a call and closes the open dialog when it succeeded. */
  const runAndClose = async (call: () => Promise<unknown>) => {
    if (await run(call)) closeDialog();
  };

  // ── One-click mails, requests to LORE, WhatsApp ────────────────────────

  /** Sends a prepared mail and says where it went; in the demo nothing leaves the server. */
  const sendPrepared = async (what: string, call: () => Promise<SnapshotResponse>) => {
    const result = await run(call);
    if (!result) return;
    const [latest] = result.snapshot.dispatches;
    showMessage(session.demoMode ? `In der Demo wird nichts wirklich verschickt. Empfänger wäre ${latest.recipient}.` : `Gesendet an ${latest.recipient}. Antworten kommen direkt zu Ihnen.`, { title: `${what} versendet`, tone: "success" });
  };

  /** LORE collects offers for the contracts of one bundle. */
  const requestOffers = async ({ type, contractIds }: PurchaseBundleDTO) => {
    if (!(await askConfirm("Angebote anfragen?", `LORE holt vergleichbare Angebote für ${contractIds.length} ${contractIds.length === 1 ? "Vertrag" : "Verträge"} (${type}) ein. Das ist unverbindlich.`, "Anfragen"))) return;
    if (await run(() => portalApi.requestOffers(contractIds))) showRequests();
  };

  /** Asks first, then discards a WhatsApp message with its file. */
  const dismissWhatsApp = async (message: WhatsAppMessageDTO) => {
    if (await askConfirm("Nachricht verwerfen?", "Die Datei wird gelöscht und nichts gebucht.", "Verwerfen")) await run(() => portalApi.dismissWhatsApp(message.id));
  };

  /** Asks first, then removes a person from the customer's WhatsApp number. */
  const removeWhatsAppContact = async (contact: WhatsAppContactDTO) => {
    if (await askConfirm("Kontakt entfernen?", `${contact.name} kann danach nichts mehr an die Nummer schicken.`, "Entfernen")) await runAndClose(() => portalApi.removeWhatsAppContact(contact.id));
  };

  /** Asks first, then revokes the power of attorney of one site. */
  const revokePowerOfAttorney = async ({ id, locationId }: PowerOfAttorneyDTO) => {
    const site = locations.find((location) => location.id === locationId)?.name;
    if (await askConfirm("Vollmacht widerrufen?", `LORE darf dann nicht mehr für ${site} handeln. Das Dokument bleibt als Nachweis gespeichert.`, "Widerrufen")) await run(() => portalApi.revokePowerOfAttorney(id));
  };

  /** After an invitation: shows the link to pass on, or confirms the sent e-mail. */
  const invitationDone = (person: { firstName: string; lastName: string; email: string }, link: string | undefined) => {
    if (link) return setDialog({ kind: "accountLink", purpose: "invitation", name: `${person.firstName} ${person.lastName}`, link });
    closeDialog();
    showMessage(`${person.email} erhält einen Link, um das eigene Passwort festzulegen.`, { title: "Einladung gesendet", tone: "success" });
  };

  /** Creates (no id) or updates (with id) an employee account. */
  const saveEmployee = async (employee: EmployeePayload) => {
    const isNew = employee.id === undefined;
    const result = await run(() => portalApi.saveEmployee(employee));
    if (!result) return;
    if (isNew && !employee.password) invitationDone(employee, result.invitationLink);
    else closeDialog();
  };

  /** Owner or LORE: a further admin of the company. */
  const saveAdmin = async (admin: AdminAccountPayload) => {
    const result = await run(() => portalApi.saveAdminAccount(admin));
    if (!result) return;
    if (admin.id === undefined) invitationDone(admin, result.invitationLink);
    else closeDialog();
  };

  /** LORE: creates the new customer and e-mails the admin an invitation link. */
  const inviteCustomer = async (customer: InviteCustomerPayload) => {
    const result = await run(() => portalApi.inviteCustomer(customer));
    if (result) invitationDone(customer, result.invitationLink);
  };

  /** LORE: password link for the admin of the open customer – by e-mail, or shown to pass on. */
  const createCustomerPasswordLink = async () => {
    const company = snapshot.company.name;
    if (!(await askConfirm("Passwort-Link erstellen?", `Der Administrator von ${company} kann damit ein neues Passwort festlegen. Das bisherige gilt, bis er es ändert.`, "Erstellen"))) return;
    const result = await run(() => portalApi.createCustomerPasswordLink());
    if (!result) return;
    if (result.link) return setDialog({ kind: "accountLink", purpose: "password_reset", name: result.name, link: result.link });
    showMessage(`${result.email} erhält einen Link, um ein neues Passwort festzulegen.`, { title: "Link gesendet", tone: "success" });
  };

  // ── Render ─────────────────────────────────────────────────────────────

  return (
    <main className="app-shell">
      <Sidebar
        open={mobileMenu}
        areas={areas}
        view={activeView}
        session={session}
        company={snapshot.company}
        contact={snapshot.contact}
        counts={{ Dokumente: openQuestions, Autopilot: overdueMails, Anfragen: snapshot.changeRequests.filter((r) => r.status !== "Übernommen").length }}
        onNavigate={switchView}
        onOpenCompany={() => (isService ? switchView("Kunden") : isAdmin ? setDialog({ kind: "company" }) : undefined)}
        onLogout={session.demoMode ? undefined : logout}
      />
      <section className="workspace">
        <Topbar
          query={query}
          onQueryChange={setQuery}
          hits={hits}
          onSelectHit={openHit}
          accessMode={session.accessMode}
          showAccessSwitch={session.canSwitchView}
          onAccessChange={onTopbarAccess}
          alerts={alerts}
          onPhoto={activeView === "Dashboard" && canReadMeters ? () => recordReading() : undefined}
          onBill={activeView === "Dashboard" && canUpload ? () => setDialog({ kind: "aiInvoice" }) : undefined}
        />
        <div className="content">
          {!isService && !session.demoMode && session.canSwitchView && (
            <div className="view-notice">
              <span>
                <strong>{session.accessMode === "admin" ? "Adminzugang" : "Kundenzugang"} · {snapshot.company.name}</strong>
                Sie sehen das Portal wie Ihr Kunde. Änderungen werden wirklich gespeichert.
              </span>
              <button onClick={() => void switchAccess("service")}>Zurück zu LORE</button>
            </div>
          )}
          {!isService && (
            <QuotaNotice
              requests={snapshot.quotaRequests}
              quota={snapshot.meterQuota}
              onDismiss={(id) => void run(() => portalApi.dismissMeterRequest(id))}
            />
          )}
          {activeArea?.pages.length > 1 && (
            <div className="segments page-tabs" role="group" aria-label={activeArea.label}>
              {activeArea.pages.map((page) => <button key={page.view} aria-pressed={page.view === activeView} onClick={() => switchView(page.view)}>{page.label}</button>)}
            </div>
          )}
          {!activeArea && <p className="empty-state">Für Ihren Zugang ist noch kein Bereich freigegeben. Bitte wenden Sie sich an Ihren Administrator.</p>}
          {activeView === "Kunden" && (
            <CustomersView
              customers={snapshot.customers}
              activeCustomer={snapshot.company.name}
              onOpenCustomer={openCustomer}
              onInviteCustomer={() => setDialog({ kind: "inviteCustomer" })}
              onCreatePasswordLink={() => void createCustomerPasswordLink()}
              quotaRequests={<QuotaRequestsPanel requests={snapshot.quotaRequests} onDecide={decideMeterRequest} />}
            />
          )}
          {activeView === "Dashboard" && (
            <DashboardView
              title={isService ? `${snapshot.company.name}.` : greetingFor(session.displayName)}
              figures={snapshot.dashboard}
              tasks={tasks}
              onOpen={openContract}
              go={switchView}
              rows={filteredLocations}
              contracts={contracts}
              places={places}
            />
          )}
          {activeView === "Verträge" && (
            <ContractsView rows={filteredContracts} allRows={contracts} places={places} onOpen={openContract} onEdit={editContract} />
          )}
          {activeView === "Zählpunkte" && (
            <MetersView
              rows={contracts}
              readings={snapshot.readings}
              onOpen={openContract}
              onEdit={editContract}
              canUpload={canUpload}
              canReadMeters={canReadMeters}
              onPhoto={recordReading}
              onBill={() => setDialog({ kind: "meterReading", mode: "bill" })}
              quota={snapshot.meterQuota}
              onRequestMeters={isService ? undefined : () => setDialog({ kind: "quotaRequest" })}
            />
          )}
          {activeView === "Standorte" && (
            <LocationsView
              rows={filteredLocations}
              contracts={contracts}
              onOpen={openContract}
              onEdit={editLocation}
              isService={isService}
              canDirectEdit={canDirectEdit}
            />
          )}
          {activeView === "Rechnungen" && (
            <InvoicesView
              invoices={snapshot.invoices}
              year={year}
              setYear={setYear}
              onEdit={editInvoice}
              isService={isService}
              canUpload={canUpload}
              contracts={snapshot.contracts}
              readings={snapshot.readings}
              canCheckReadings={capabilities.canCheckReadings}
              onOpenContract={openContract}
              onAiUpload={() => setDialog({ kind: "aiInvoice" })}
              onSend={sendInvoice}
              onDelete={deleteInvoice}
            />
          )}
          {activeView === "WhatsApp" && (
            <WhatsAppView
              whatsapp={snapshot.whatsapp}
              contracts={contracts}
              isService={isService}
              canManage={capabilities.canManageEmployees}
              demoMode={session.demoMode}
              actions={{
                onOpenContract: openContract,
                onAnswer: (message) => setDialog({ kind: "whatsappAnswer", message }),
                onDismiss: (message) => void dismissWhatsApp(message),
                onEditNumber: () => setDialog({ kind: "whatsappNumber" }),
                onEditContact: (contact) => setDialog({ kind: "whatsappContact", contact }),
                onSample: (contactId, isClear) => void run(() => portalApi.receiveWhatsAppSample(contactId, isClear)),
              }}
            />
          )}
          {activeView === "Autopilot" && (
            <AutopilotView
              company={snapshot.company}
              contracts={contracts}
              readings={snapshot.readings}
              invoices={snapshot.invoices}
              entities={snapshot.entities}
              dispatches={snapshot.dispatches}
              canSendReadings={canRequestChanges}
              canSendBills={capabilities.canSendBills}
              actions={{
                onSendReading: (contract) => void sendPrepared("Zählerstand", () => portalApi.sendReading(contract.id)),
                onSendBill: (invoice) => void sendPrepared("Rechnung", () => portalApi.sendBill(invoice.id)),
                onEditGridOperator: (contract) => setDialog({ kind: "gridOperator", contract }),
                onEditBillEmail: () => (isAdmin || isService ? setDialog({ kind: "company" }) : showMessage("Die Adresse der Buchhaltung trägt ein Administrator in den Einstellungen ein.", { tone: "info" })),
                onRemind: (dispatch) => void sendPrepared("Erinnerung", () => portalApi.remindDispatch(dispatch.id)),
                onConfirm: (dispatch) => void run(() => portalApi.confirmDispatch(dispatch.id)),
              }}
            />
          )}
          {activeView === "Kosten" && (
            <CostsView
              figures={snapshot.dashboard}
              locations={locations}
              contracts={contracts}
              intelligence={snapshot.intelligence}
              canRequest={canRequestChanges && !isService}
              onOpenContract={openContract}
              onEditLocation={editLocation}
              onRequestOffers={(bundle) => void requestOffers(bundle)}
            />
          )}
          {activeView === "Vollmachten" && (
            <MandatesView
              locations={locations}
              powersOfAttorney={snapshot.powersOfAttorney}
              canSign={capabilities.canSignForCompany && (session.demoMode || !session.canSwitchView)}
              onSign={(location) => setDialog({ kind: "powerOfAttorney", location })}
              onRevoke={(powerOfAttorney) => void revokePowerOfAttorney(powerOfAttorney)}
            />
          )}
          {activeView === "KI-Center" && (
            <AiCenterView
              onInvoice={() => setDialog({ kind: "aiInvoice" })}
              onLetter={() => setDialog({ kind: "aiLetter" })}
              isService={isService}
              audit={snapshot.audit}
            />
          )}
          {activeView === "Anträge" && (
            <ChangesView
              requests={snapshot.changeRequests}
              audit={snapshot.audit}
              isService={isService}
              overQuota={snapshot.meterQuota.used >= snapshot.meterQuota.max}
              canEdit={canDirectEdit}
              actions={{
                onAdvance: (request) => void run(() => portalApi.advanceChangeRequest(request.id)),
                onAsk: (request) => setDialog({ kind: "requestQuestion", request }),
                onEdit: editRequest,
                onWithdraw: (request) => void withdrawRequest(request),
              }}
            />
          )}
          {activeView === "Einstellungen" && (
            <SettingsView
              session={session}
              capabilities={capabilities}
              company={snapshot.company}
              admins={snapshot.admins}
              employees={snapshot.employees}
              userUsage={{ used: snapshot.usersInUse, max: snapshot.plan.maxUsers }}
              platformInvoices={snapshot.platformInvoices}
              actions={{
                onEditCompany: () => setDialog({ kind: "company" }),
                onEditEmployee: (employee) => setDialog({ kind: "employee", employee }),
                onEditAdmin: (admin) => setDialog({ kind: "admin", admin }),
                onSwitchAccess: (mode) => void switchAccess(mode),
                onChangeRole: (role) => void switchAccess("customer", role),
                onOpenAccess: () => setDialog({ kind: "accessPortal" }),
                onInviteCustomer: () => setDialog({ kind: "inviteCustomer" }),
                onResetData: () => void resetDemo(),
              }}
            />
          )}
        </div>
      </section>
      <TabBar
        areas={areas}
        view={activeView}
        onNavigate={switchView}
        onPhoto={canReadMeters ? () => recordReading() : undefined}
        onToggleMenu={() => setMobileMenu(!mobileMenu)}
      />

      <ContractDetailDialog
        contract={selected}
        readings={snapshot.readings}
        files={snapshot.contractFiles}
        contact={snapshot.contact}
        canDirectEdit={canDirectEdit}
        canUpload={canUpload || canReadMeters}
        deadline={snapshot.dashboard.deadlines.find((candidate) => candidate.contractId === selected?.id)}
        canRequestChanges={canRequestChanges && !isService}
        onRequestChange={(contract) => {
          setSelectedId(null);
          setDialog({ kind: "contractChange", contract });
        }}
        onRecordReading={recordReading}
        invoices={snapshot.invoices}
        onDeleteInvoice={deleteInvoice}
        onDeleteReading={deleteReading}
        onDeleteFile={deleteContractFile}
        canCheckReadings={capabilities.canCheckReadings}
        onCheckReading={async (id, fields) => (await run(() => portalApi.checkReading(id, fields))) !== null}
        onCorrectReading={async (id, fields) => (await correctReading(id, fields)) !== null}
        onClose={() => setSelectedId(null)}
        onEdit={(contract) => {
          setSelectedId(null);
          editContract(contract);
        }}
        onDelete={(contract) => deleteRecord("contract", contract.id)}
        onAddSupplyPoint={(address) => {
          setSelectedId(null);
          setDialog({ kind: "newSupply", presetAddress: address });
        }}
      />

      {dialog.kind === "editor" && (
        <RecordEditorDialog
          key={`${dialog.target.kind}-${dialog.target.id ?? "new"}`}
          target={dialog.target}
          isService={isService}
          onClose={closeDialog}
          onSave={saveRecord}
          onDelete={(target) => target.id !== null && deleteRecord(target.kind, target.id)}
        />
      )}
      {dialog.kind === "requestQuestion" && (
        <RequestQuestionDialog
          request={dialog.request}
          onClose={closeDialog}
          onSubmit={async (question) => {
            if (await run(() => portalApi.askAboutRequest(dialog.request.id, question))) closeDialog();
          }}
        />
      )}
      {dialog.kind === "newSupply" && (
        <NewSupplyDialog
          contracts={contracts}
          locations={locations}
          presetAddress={dialog.presetAddress}
          isService={isService}
          onClose={closeDialog}
          quota={snapshot.meterQuota}
          request={dialog.request}
          onSubmit={(data, file) => submitSupplyPoint(data, file, dialog.request)}
        />
      )}
      {dialog.kind === "aiInvoice" && (
        <AiInvoiceDialog
          entities={snapshot.entities}
          contracts={contracts}
          companyName={snapshot.company.name}
          demoMode={session.demoMode}
          onClose={closeDialog}
          onImport={importInvoice}
        />
      )}
      {dialog.kind === "meterReading" && (
        <MeterReadingDialog
          key={`${dialog.mode}-${dialog.contractId ?? "auto"}`}
          mode={dialog.mode}
          contracts={contracts}
          presetContractId={dialog.contractId}
          quota={snapshot.meterQuota}
          pendingQuotaRequest={pendingQuotaRequest}
          onUpload={uploadReading}
          onCorrect={correctReading}
          onRequestQuota={requestMeters}
          onClose={closeDialog}
        />
      )}
      {dialog.kind === "quotaRequest" && (
        <QuotaRequestDialog quota={snapshot.meterQuota} pending={pendingQuotaRequest} onRequest={requestMeters} onClose={closeDialog} />
      )}
      {dialog.kind === "aiLetter" && (
        <AiLetterDialog contracts={contracts} entities={snapshot.entities} canDirectEdit={canDirectEdit} demoMode={session.demoMode} onClose={closeDialog} onImport={importLetter} />
      )}
      {dialog.kind === "accessPortal" && <AccessPortalDialog onClose={closeDialog} onSelect={onAccessPortalSelect} />}
      {dialog.kind === "customerView" && (
        <CustomerViewDialog
          mode={dialog.mode}
          customers={snapshot.customers}
          onConfirm={(customer) => switchAccess(dialog.mode, undefined, customer)}
          onInvite={() => setDialog({ kind: "inviteCustomer" })}
          onClose={closeDialog}
        />
      )}
      {dialog.kind === "adminLogin" && (
        <AdminLoginDialog onClose={closeDialog} onLogin={(email, password) => adminLogin(email, password, dialog.employee)} />
      )}
      {dialog.kind === "employee" && (
        <EmployeeAccessDialog
          employee={dialog.employee}
          locations={locations}
          userUsage={{ used: snapshot.usersInUse, max: snapshot.plan.maxUsers }}
          onClose={closeDialog}
          onSave={saveEmployee}
        />
      )}
      {dialog.kind === "accountLink" && <AccountLinkDialog purpose={dialog.purpose} name={dialog.name} link={dialog.link} onClose={closeDialog} />}
      {dialog.kind === "inviteCustomer" && <InviteCustomerDialog onClose={closeDialog} onInvite={inviteCustomer} />}
      {dialog.kind === "company" && (
        <CompanyProfileDialog
          open
          profile={snapshot.company}
          onClose={closeDialog}
          onSave={(profile) => runAndClose(() => portalApi.saveCompany(profile))}
        />
      )}
      {dialog.kind === "admin" && <AdminAccountDialog admin={dialog.admin} onClose={closeDialog} onSave={saveAdmin} />}
      {dialog.kind === "whatsappNumber" && (
        <WhatsAppNumberDialog whatsapp={snapshot.whatsapp} company={snapshot.company.name} onClose={closeDialog} onSave={(number, phoneId) => runAndClose(() => portalApi.saveWhatsAppNumber(number, phoneId))} />
      )}
      {dialog.kind === "whatsappContact" && (
        <WhatsAppContactDialog contact={dialog.contact} locations={locations} onClose={closeDialog} onSave={(contact) => runAndClose(() => portalApi.saveWhatsAppContact(contact))} onRemove={(contact) => void removeWhatsAppContact(contact)} />
      )}
      {dialog.kind === "whatsappAnswer" && (
        <WhatsAppAnswerDialog message={dialog.message} contracts={contracts} onClose={closeDialog} onAnswer={(contractId, value) => runAndClose(() => portalApi.answerWhatsApp(dialog.message.id, contractId, value))} />
      )}
      {dialog.kind === "gridOperator" && (
        <GridOperatorDialog contract={dialog.contract} onClose={closeDialog} onSave={(name, email) => runAndClose(() => portalApi.saveGridOperator(dialog.contract.id, name, email))} />
      )}
      {dialog.kind === "contractChange" && (
        <ContractChangeDialog
          contract={dialog.contract}
          onClose={closeDialog}
          onSend={async (change, file) => {
            if (await run(() => portalApi.requestContractChange(change, file))) showRequests();
          }}
        />
      )}
      {dialog.kind === "powerOfAttorney" && (
        <PowerOfAttorneyDialog location={dialog.location} company={snapshot.company.name} onClose={closeDialog} onSign={(data) => runAndClose(() => portalApi.signPowerOfAttorney({ ...data, locationId: dialog.location.id }))} />
      )}
    </main>
  );
}
