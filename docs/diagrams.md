# LORE Energieportal – UML

All diagrams are Mermaid: GitHub and VS Code (Markdown preview) draw them automatically.
Sections 3 and 5 are drawn from the code by `npm run docs:diagrams`; a test fails when they are out of date.

1. [Use cases](#1-use-cases)
2. [Components / layers](#2-components--layers)
3. [Class diagrams – backend](#3-class-diagrams--backend)
4. [Class diagram – frontend](#4-class-diagram--frontend)
5. [Data model (ER)](#5-data-model-er)
6. [Sequence: an action in the portal](#6-sequence-an-action-in-the-portal)
7. [Sequence: AI invoice recognition](#7-sequence-ai-invoice-recognition)
8. [Sequence: inviting a new customer](#8-sequence-inviting-a-new-customer-browser-or-app)
9. [Sequence: meter photo by WhatsApp](#9-sequence-meter-photo-by-whatsapp)
10. [State: change request](#10-state-change-request)
11. [Operation with many users](#11-operation-with-many-users)

---

## 1. Use cases

```mermaid
flowchart LR
  L(["LORE Service-Team"])
  A(["Kunden-Admin<br/>Geschäftsführung"])
  B(["Buchhaltung"])
  T(["Standortleitung"])
  H(["Hausmeister"])

  subgraph Portal["LORE Energieportal"]
    U1["Kunden einladen, wechseln,<br/>Paket erweitern"]
    U2["Anträge prüfen und übernehmen"]
    U3["Mitarbeiter und weitere Admins<br/>mit Rechten anlegen"]
    U4["Verträge, Standorte und<br/>Zählpunkte verwalten"]
    U5["Vollmacht unterschreiben"]
    U6["Kosten vergleichen,<br/>Angebote anfragen"]
    U7["Rechnung hochladen,<br/>KI liest sie"]
    U8["Jahresrechnung per Klick<br/>an die Buchhaltung"]
    U9["Änderung bei LORE anfragen"]
    U10["Zählerstand per Klick<br/>an den Netzbetreiber"]
    U11["Zählerfoto senden<br/>(Portal oder WhatsApp)"]
  end

  L --> U1 & U2 & U4 & U7
  A --> U3 & U4 & U5 & U6 & U7 & U8 & U9 & U10 & U11
  B --> U7
  T --> U9 & U11
  H --> U11
```

## 2. Components / layers

```mermaid
flowchart TB
  subgraph Browser
    PA["PortalApp<br/>views + dialogs"] --> API["portalApi<br/>typed HTTP client"]
  end
  subgraph Server["Next.js server"]
    ROUTES["app/api<br/>thin route handlers"]
    HTTP["server/http<br/>login, size limits, errors"]
    AUTH["server/auth<br/>AuthService, AttemptLimiter"]
    SVC["server/services<br/>business rules"]
    AI["server/ai<br/>DocumentAnalyzer"]
    WA["server/whatsapp<br/>webhook, gateway"]
    MAIL["server/mail<br/>Mailer"]
    DB["server/db<br/>schema, client, migrations"]
    CFG["server/config/env.ts<br/>only place that reads secrets"]
  end
  SHARED["shared/<br/>types, permissions, texts"]

  API -- "JSON / files" --> ROUTES
  ROUTES --> HTTP --> AUTH & SVC
  META["WhatsApp (Meta)"] -- "signed webhook" --> WA --> SVC
  SVC --> AI & MAIL & WA & DB
  AUTH --> DB
  AI --> MODEL[("Gemini or Claude")]
  MAIL --> SMTP[("SMTP or Resend")]
  DB --> PG[("PostgreSQL / Supabase<br/>demo: PGlite")]
  CFG -.-> AUTH & AI & MAIL & WA & DB
  SHARED -.-> PA & SVC
```

## 3. Class diagrams – backend

`+` public, `-` private, `#` for sub-classes. An arrow means "works with"; every service also gets the database.
`createServices()` in `server/services/index.ts` connects them all in one place.

### Portfolio: contracts, sites, bills, meters

<!-- begin:classes-portfolio -->
```mermaid
classDiagram
  direction LR
  class AiDocumentService {
    +analyzeInvoice(principal, file, scenario) InvoiceAnalysis
    +analyzeLetter(principal, file, declaredType) LetterAnalysis
    -ensureMayAnalyze(principal)
    +importInvoice(principal, input, file)
    +importLetter(principal, input, file)
    -siteAt(db, tenantId, address) string
    -readingOf(data)
    -createContractFromInvoice(db, principal, data, entityEmail)
  }
  class ChangeRequestService {
    +prepareEvidence(file) PreparedEvidence
    +requestChange(principal, input, file) string
    +requestOffers(principal, contractIds) string
    +reviseSupplyPoint(principal, requestId, input, file)
    +withdraw(principal, requestId)
    +ask(principal, requestId, question)
    +file(db, principal, request) string
    +advance(principal, requestId)
    -requireOwned(db, principal, requestId) RequestRow
    -requireOpen(db, principal, requestId) RequestRow
    -dropEvidence(db, request)
    -nextNumber(db, tenantId) string
  }
  class ContractService {
    +create(principal, input)
    +update(principal, id, input)
    +remove(principal, id)
    +removeDocument(principal, fileId)
    +addSupplyPoint(principal, input, file) SupplyPointResult
    +requestFields(at, input)
    +supplyAddress(db, tenantId)
    +createSupplyPoint(db, principal, at, input)
    +assertMeterFree(db, tenantId, meter, exceptId)
    +nextNumber(db, tenantId, prefix) string
    +requireOwned(db, principal, id)
  }
  class InvoiceService {
    +create(principal, input)
    +update(principal, id, input)
    +remove(principal, id)
    +send(principal, id) string
    +downloadPdf(principal, id) FileDownload
    +downloadArchive(principal, year) StreamedDownload
    -archiveEntries(rows)
    -loadFiles(invoiceId) FileDownload[]
    -downloadName() string
    -requireOwned(db, principal, id)
  }
  class LocationService {
    +create(principal, input)
    +update(principal, id, input)
    +remove(principal, id)
    +pickCustomerFields(input)
    -renameSite(db, tenantId, from, to)
    -requireOwned(db, principal, id)
  }
  class MeterReadingService {
    +recordPhoto(principal, photo, options) PhotoReadingOutcome
    +readPhoto(principal, photo) ExtractedMeterPhoto
    +doubtAbout(principal, extracted)
    +bookPhoto(principal, photo, extracted, options) PhotoReadingOutcome
    +correct(principal, readingId, input) ReadingFigures
    +check(principal, readingId, input)
    +remove(principal, readingId)
    +importBill(principal, pages, options) BillReadingOutcome
    +file(principal, fileId) FileDownload
    -target(principal, options, numbers) Target
    -meterOf(db, principal, meter, read) ContractRow
    +saveReading(db, principal, reading) ReadingRow
    -figuresOf(db, reading) ReadingFigures
    -readingsOf(db, contractId) ReadingRow[]
    -matched(contract) MatchedMeter
    -storage(files) StorageInfo
    +ensureNotFuture(readOn)
    -today() string
  }
  class PortalQueryService {
    +snapshot(principal) PortalSnapshot
    -emptyPlatform(principal) PortalSnapshot
    +customers() CustomerSummaryDTO[]
  }
  class QuotaRequestService {
    +request(principal, input)
    +decide(principal, id, approve)
    +dismiss(principal, id)
    +list(principal) QuotaRequestDTO[]
  }
  ContractService --> ChangeRequestService
  MeterReadingService --> ChangeRequestService
  PortalQueryService --> QuotaRequestService
```
<!-- end:classes-portfolio -->

### People: login, accounts, invitations

<!-- begin:classes-people -->
```mermaid
classDiagram
  direction LR
  class AttemptLimiter {
    +countAttempt(subject)
    +clearAttempts(subject)
    -removeOldCounters()
    -keyOf(subject) string
  }
  class AuthService {
    +resolvePrincipal(token) Principal
    +loginWithPassword(email, password, ip) string
    -signIn(email, password, ip, allowed) string
    +adminLogin(email, password, ip) string
    +switchTenant(principal, tenantId) string
    -requireTenant(tenantId)
    +switchView(principal, mode, role, tenantId) string
    +sessionForUser(userId) string
    +demoSwitch(mode, role, tenantId) string
    -issueToken(user, tenantId, role, view) string
    -tenantFor(user) number
    -toPrincipal(user, sessionTenantId, chosenRole, view) Principal
    -findUser(id)
    -findUserByEmail(email)
    -requireUserByEmail(email) UserRow
  }
  class CompanyService {
    +updateProfile(principal, input)
  }
  class DemoService {
    +reset(principal)
  }
  class EmployeeService {
    +save(principal, input)
    +saveAdmin(principal, input)
    -requireAccount(db, principal, id, accountType)
    -assertEmailFree(db, email, exceptUserId)
  }
  class InvitationService {
    +createPasswordLink(db, userId, purpose, createdBy) string
    +inviteUser(db, invitedBy, user) string
    +inviteCustomer(principal, input) string
    +linkToShare(link)
    +describe(token) InvitationDetails
    +accept(token, password) number
    +assertEmailFree(db, email)
    -hash(token) string
    -requireOpen(db, token)
    -companyName(db, tenantId) string
  }
  class PasswordResetService {
    +ensureCanRequest(email)
    +sendResetLink(email)
    +createLinkForCustomerAdmin(principal) CustomerResetLink
    -createAndSendLink(db, createdBy, user) string
  }
  class SetupService {
    +isOpen(db) boolean
    +createFirstAdmin(input) number
  }
  EmployeeService --> InvitationService
  PasswordResetService --> InvitationService
```
<!-- end:classes-people -->

### Communication: WhatsApp, e-mail, powers of attorney

<!-- begin:classes-communication -->
```mermaid
classDiagram
  direction LR
  class Mailer {
    <<interface>>
    +send(mail)
  }
  class LogMailer {
    +send(mail)
  }
  class ResendMailer {
    +send(mail)
  }
  class ReportingMailer {
    +send(mail)
  }
  class SmtpMailer {
    +send(mail)
  }
  class DispatchService {
    +saveGridOperator(principal, contractId, input)
    +sendReading(principal, contractId)
    +sendBill(principal, invoiceId)
    +remind(principal, id)
    +confirm(principal, id)
    +list(principal) DispatchDTO[]
    -toDTO(row) DispatchDTO
    -send(principal, about, recipient, mail, attachments)
    -deliver(principal, to, mail, attachments)
    -recipientOfBills(principal, site) string
    -companyName(principal) string
    -requireOpen(principal, id) DispatchRow
  }
  class PowerOfAttorneyService {
    +sign(principal, input)
    +revoke(principal, id)
    +list(principal) PowerOfAttorneyDTO[]
    -ensureMaySign(principal)
    -requireLocation(principal, id)
  }
  class WhatsAppService {
    +receive(message)
    +receiveSample(principal, contactId, isClear)
    -samplePhoto(tenant, contact) UploadedDocument
    -handle(tenant, message, loadFile)
    -outcomeOf(tenant, contact, loadFile, row) Outcome
    -bookMeterPhoto(principal, photo) Outcome
    -bookBill(principal, file) Outcome
    -confirmation(value, unit, at) string
    -keepFile(principal, row, file)
    -answer(tenant, to, text)
    -principalOf(tenant, contact) Principal
    +resolve(principal, messageId, input)
    +dismiss(principal, messageId)
    -close(message, values)
    -waitingFile(message) UploadedDocument
    -dayOf(date) string
    +saveNumber(principal, input)
    +saveContact(principal, input)
    +removeContact(principal, id)
    +overview(principal, tenant) WhatsAppDTO
    -requireContact(principal, id) ContactRow
    -requireOwned(principal, id) MessageRow
    -requireWaiting(principal, id) MessageRow
  }
  class WhatsAppGateway {
    <<interface>>
    +downloadMedia(mediaId, fileName) UploadedDocument
    +sendText(fromPhoneId, to, text)
  }
  class OfflineWhatsAppGateway {
    +downloadMedia() UploadedDocument
    +sendText()
  }
  class MetaWhatsAppGateway {
    +downloadMedia(mediaId, fileName) UploadedDocument
    +sendText(fromPhoneId, to, text)
    -call(url, init) Response
  }
  Mailer <|.. LogMailer
  Mailer <|.. ResendMailer
  Mailer <|.. ReportingMailer
  ReportingMailer --> Mailer
  Mailer <|.. SmtpMailer
  DispatchService --> Mailer
  WhatsAppService --> WhatsAppGateway
  WhatsAppGateway <|.. OfflineWhatsAppGateway
  WhatsAppGateway <|.. MetaWhatsAppGateway
```
<!-- end:classes-communication -->

### Basics: AI, files, errors, history

<!-- begin:classes-basics -->
```mermaid
classDiagram
  direction LR
  class ClaudeDocumentAnalyzer {
    #extract(files, instruction, schema) T
    -toContentBlock(file)
  }
  class DemoDocumentAnalyzer {
    +analyzeInvoice(request) ExtractedInvoice
    +analyzeLetter(request) ExtractedLetter
    +analyzeMeterPhoto(photo) ExtractedMeterPhoto
    +analyzeBillReadings() ExtractedBillReadings
  }
  class DocumentAnalyzer {
    <<interface>>
    +analyzeInvoice(request) ExtractedInvoice
    +analyzeLetter(request) ExtractedLetter
    +analyzeMeterPhoto(photo) ExtractedMeterPhoto
    +analyzeBillReadings(pages) ExtractedBillReadings
  }
  class GeminiDocumentAnalyzer {
    #extract(files, instruction, schema) T
    -post(body) Response
    -reason(status) string
    -parse(text, schema) T
  }
  class ModelDocumentAnalyzer {
    #extract(files, instruction, schema) T
    +analyzeInvoice(request) ExtractedInvoice
    +analyzeLetter(request) ExtractedLetter
    +analyzeMeterPhoto(photo) ExtractedMeterPhoto
    +analyzeBillReadings(pages) ExtractedBillReadings
  }
  class UnavailableDocumentAnalyzer {
    -refuse() never
  }
  class PlanLimits {
    +planOf(db, tenantId)
    +meterQuota(db, tenantId) MeterQuotaDTO
    +hasMeterCapacity(db, tenantId, additional) boolean
    +makeRoomForOne(db, tenantId) boolean
    +assertMeterCapacity(db, tenantId, additional)
    +assertUserCapacity(db, tenantId)
  }
  class DomainError {
  }
  class ValidationError {
  }
  class UnauthorizedError {
  }
  class ForbiddenError {
  }
  class NotFoundError {
  }
  class ConflictError {
  }
  class TooManyRequestsError {
  }
  class AuditLog {
    +record(db, principal, title, detail, options)
  }
  class FileCompressor {
    +compress(file) CompressedFile
    +restore(encoding, bytes) Uint8Array
    -compressImage(file) CompressedFile
    -compressPdf(file) CompressedFile
    -ghostscript(pdf)
    -packed(fileName, mediaType, bytes, originalBytes) CompressedFile
  }
  ModelDocumentAnalyzer <|-- ClaudeDocumentAnalyzer
  ClaudeDocumentAnalyzer --> DocumentAnalyzer
  DocumentAnalyzer <|.. DemoDocumentAnalyzer
  ModelDocumentAnalyzer <|-- GeminiDocumentAnalyzer
  GeminiDocumentAnalyzer --> DocumentAnalyzer
  DocumentAnalyzer <|.. ModelDocumentAnalyzer
  ModelDocumentAnalyzer --> DocumentAnalyzer
  DocumentAnalyzer <|.. UnavailableDocumentAnalyzer
  DomainError <|-- ValidationError
  DomainError <|-- UnauthorizedError
  DomainError <|-- ForbiddenError
  DomainError <|-- NotFoundError
  DomainError <|-- ConflictError
  DomainError <|-- TooManyRequestsError
```
<!-- end:classes-basics -->

## 4. Class diagram – frontend

```mermaid
classDiagram
  direction LR
  class PortalApp {
    -view: View
    -query: string
    -dialog: OpenDialog
    -selectedId: number | null
    +editContract(contract)
    +editLocation(location)
    +editInvoice(invoice)
    +saveRecord(target, draft)
    +deleteRecord(kind, id)
    +updateContract(id, contract)
    +submitSupplyPoint(data)
    +sendInvoice(invoice)
    +importInvoice(fileName, data)
    +importLetter(result)
    +saveCompany(name, logo)
    +saveEmployee(employee)
  }
  class usePortal {
    <<hook>>
    +snapshot: PortalSnapshot
    +capabilities: Capabilities
    +run(call) result | null
  }
  class portalApi {
    <<module>>
    +load()
    +switchDemoAccess(mode, role)
    +adminLogin(email, password)
    +createContract() updateContract() deleteContract()
    +addSupplyPoint()
    +createLocation() updateLocation() deleteLocation()
    +createInvoice() updateInvoice() deleteInvoice() sendInvoice()
    +withdrawChangeRequest() advanceChangeRequest()
    +saveCompany() saveEmployee()
    +analyzeInvoice() importInvoice() analyzeLetter() importLetter()
  }
  class Sidebar
  class TabBar
  class Views {
    <<12 pages>>
    DashboardView
    CustomersView
    ContractsView
    LocationsView
    MetersView
    InvoicesView
    WhatsAppView
    AutopilotView
    ChangesView
    MandatesView
    CostsView
    SettingsView
  }
  class Dialogs {
    <<forms in windows>>
    ContractDetailDialog
    RecordEditorDialog
    NewSupplyDialog
    MeterReadingDialog
    AiInvoiceDialog
    AiLetterDialog
    EmployeeAccessDialog
    AdminAccountDialog
    WhatsAppDialogs
    ServiceDialogs
    FormDialog
  }
  class capabilitiesOf {
    <<shared/permissions>>
  }

  PortalApp --> usePortal
  PortalApp --> portalApi
  PortalApp *-- Sidebar
  PortalApp *-- TabBar
  PortalApp *-- Views
  PortalApp *-- Dialogs
  usePortal ..> capabilitiesOf
  Dialogs ..> portalApi : AI analysis only
```

## 5. Data model (ER)

Every row of a customer carries `tenant_id`; the services filter by it in every query.

<!-- begin:database -->
```mermaid
erDiagram
  tenants ||--o{ audit_entries : "tenant_id"
  users ||--o{ audit_entries : "actor_user_id"
  tenants ||--o{ change_requests : "tenant_id"
  stored_files ||--o{ change_requests : "evidence_file_id"
  users ||--o{ change_requests : "created_by"
  tenants ||--o{ contracts : "tenant_id"
  tenants ||--o{ dispatches : "tenant_id"
  contracts ||--o{ dispatches : "contract_id"
  invoices ||--o{ dispatches : "invoice_id"
  meter_readings ||--o{ dispatches : "reading_id"
  users ||--o{ dispatches : "created_by"
  users ||--o{ invitations : "user_id"
  users ||--o{ invitations : "created_by"
  tenants ||--o{ invoices : "tenant_id"
  contracts ||--o{ invoices : "contract_id"
  tenants ||--o{ legal_entities : "tenant_id"
  tenants ||--o{ locations : "tenant_id"
  tenants ||--o{ meter_quota_requests : "tenant_id"
  users ||--o{ meter_quota_requests : "created_by"
  users ||--o{ meter_quota_requests : "decided_by"
  tenants ||--o{ meter_readings : "tenant_id"
  contracts ||--o{ meter_readings : "contract_id"
  stored_files ||--o{ meter_readings : "file_id"
  users ||--o{ meter_readings : "created_by"
  tenants ||--o{ platform_invoices : "tenant_id"
  tenants ||--o{ powers_of_attorney : "tenant_id"
  locations ||--o{ powers_of_attorney : "location_id"
  stored_files ||--o{ powers_of_attorney : "file_id"
  users ||--o{ powers_of_attorney : "created_by"
  tenants ||--o{ stored_files : "tenant_id"
  contracts ||--o{ stored_files : "contract_id"
  invoices ||--o{ stored_files : "invoice_id"
  users ||--o{ stored_files : "created_by"
  plans ||--o{ tenants : "plan_id"
  tenants ||--o{ users : "tenant_id"
  tenants ||--o{ whatsapp_contacts : "tenant_id"
  tenants ||--o{ whatsapp_messages : "tenant_id"
  whatsapp_contacts ||--o{ whatsapp_messages : "contact_id"
  contracts ||--o{ whatsapp_messages : "contract_id"
  meter_readings ||--o{ whatsapp_messages : "reading_id"
  stored_files ||--o{ whatsapp_messages : "file_id"
  attempt_limits {
    text key PK
    integer count
    timestamp_with_time_zone started_at
  }
  audit_entries {
    serial id PK
    integer tenant_id FK
    integer actor_user_id FK
    text title
    text detail
    text actor
    timestamp_with_time_zone created_at
  }
  change_requests {
    serial id PK
    integer tenant_id FK
    text number
    text contract_number
    text site
    text field_key
    text field
    text old_value
    text new_value
    text reason
    text urgency
    text evidence
    integer evidence_file_id FK
    text question
    jsonb supply_point
    text assignee
    text status
    integer created_by FK
    timestamp_with_time_zone created_at
  }
  contracts {
    serial id PK
    integer tenant_id FK
    text number
    text site
    text address
    text type
    text provider
    text meter
    text malo
    text price
    text base
    text consumption
    text cost
    text start
    text end
    text cancellation
    text status
    text cancellation_state
    text grid_operator
    text grid_email
  }
  dispatches {
    serial id PK
    integer tenant_id FK
    text kind
    integer contract_id FK
    integer invoice_id FK
    integer reading_id FK
    text recipient
    text subject
    text body
    text status
    timestamp_with_time_zone sent_at
    timestamp_with_time_zone reminded_at
    timestamp_with_time_zone confirmed_at
    integer created_by FK
  }
  invitations {
    serial id PK
    integer user_id FK
    text purpose
    text token_hash UK
    timestamp_with_time_zone expires_at
    timestamp_with_time_zone accepted_at
    integer created_by FK
    timestamp_with_time_zone created_at
  }
  invoices {
    serial id PK
    integer tenant_id FK
    text file
    text site
    text date
    text amount
    text state
    integer contract_id FK
  }
  legal_entities {
    serial id PK
    integer tenant_id FK
    text code
    text name
    text email
    text address
    text sites
    integer meters
  }
  locations {
    serial id PK
    integer tenant_id FK
    text name
    text address
    text cost_center
    text notes
    text contact
    text phone
    text email
    double_precision area_m2
    text usage
  }
  meter_quota_requests {
    serial id PK
    integer tenant_id FK
    integer extra_meters
    text message
    text status
    integer created_by FK
    timestamp_with_time_zone created_at
    integer decided_by FK
    timestamp_with_time_zone decided_at
    timestamp_with_time_zone seen_at
  }
  meter_readings {
    serial id PK
    integer tenant_id FK
    integer contract_id FK
    date read_on
    double_precision value
    text unit
    text register
    text source
    text kind
    boolean used_for_billing
    timestamp_with_time_zone checked_at
    integer file_id FK
    integer created_by FK
    timestamp_with_time_zone created_at
  }
  plans {
    text id PK
    text name
    integer monthly_price_cents
    integer max_meters
    integer max_users
  }
  platform_invoices {
    serial id PK
    integer tenant_id FK
    text number UK
    date issued_on
    text period
    text service
    integer amount_cents
    text state
  }
  powers_of_attorney {
    serial id PK
    integer tenant_id FK
    integer location_id FK
    text signer_name
    text signer_role
    integer file_id FK
    timestamp_with_time_zone signed_at
    timestamp_with_time_zone revoked_at
    integer created_by FK
  }
  stored_files {
    serial id PK
    integer tenant_id FK
    integer contract_id FK
    integer invoice_id FK
    text kind
    text note
    text file_name
    text media_type
    text encoding
    integer original_bytes
    integer stored_bytes
    bytea data
    integer created_by FK
    timestamp_with_time_zone created_at
  }
  tenants {
    serial id PK
    text name
    text logo
    text bill_email
    text whatsapp_number
    text whatsapp_phone_id
    text plan_id FK
    integer extra_meters
    boolean is_demo
    timestamp_with_time_zone created_at
  }
  users {
    serial id PK
    integer tenant_id FK
    text email
    text first_name
    text last_name
    text password_hash
    account_type account_type
    text customer_role
    jsonb rights
    boolean active
    timestamp_with_time_zone created_at
  }
  whatsapp_contacts {
    serial id PK
    integer tenant_id FK
    text name
    text role
    text phone
    jsonb location_ids
    boolean active
    timestamp_with_time_zone created_at
  }
  whatsapp_messages {
    serial id PK
    integer tenant_id FK
    text message_id UK
    integer contact_id FK
    text sender
    text phone
    text text
    text status
    text question
    text reply
    jsonb recognised
    integer contract_id FK
    integer reading_id FK
    integer file_id FK
    timestamp_with_time_zone received_at
  }
```
<!-- end:database -->

## 6. Sequence: an action in the portal

Every change follows the same path; the frontend never computes business data itself.

```mermaid
sequenceDiagram
  actor U as User
  participant UI as PortalApp (Browser)
  participant API as portalApi
  participant R as route.ts + apiRoute()
  participant Auth as AuthService
  participant S as ContractService
  participant DB as PostgreSQL

  U->>UI: "Vertrag bearbeiten" → "Änderungen speichern"
  UI->>API: updateContract(id, contract)
  API->>R: PUT /api/contracts/:id (Cookie lore_session)
  R->>Auth: resolvePrincipal(token)
  Auth->>DB: load user (rights fresh from DB)
  Auth-->>R: Principal
  R->>R: parseBody(zod schema)
  R->>S: update(principal, id, input)
  S->>S: ensureAllowed(capabilities.canDirectEdit)
  S->>DB: UPDATE contract + INSERT audit_entry (one transaction)
  R->>DB: PortalQueryService.snapshot(principal)
  R-->>API: 200 { snapshot }
  API-->>UI: setSnapshot(snapshot) → UI re-renders
  Note over R,UI: On errors: { error: "German message" } + 4xx → message window (components/Messages.tsx)
```

## 7. Sequence: AI invoice recognition

```mermaid
sequenceDiagram
  actor U as User
  participant D as AiInvoiceDialog
  participant R as /api/ai/invoices/*
  participant A as AiDocumentService
  participant X as DocumentAnalyzer
  participant C as Claude API
  participant DB as PostgreSQL

  U->>D: Choose PDF/image, "Mit KI analysieren"
  D->>R: POST analyze (multipart: file, scenario)
  R->>A: analyzeInvoice(principal, file, scenario)
  A->>A: ensureAllowed(canUpload)
  A->>X: analyzeInvoice({file, scenario})
  alt ANTHROPIC_API_KEY set and file present
    X->>C: messages.parse(PDF/image + zod schema)
    C-->>X: ExtractedInvoice (structured JSON)
  else demo / no file
    X-->>X: fixture of the chosen scenario
  end
  X-->>D: { fileName, data }
  U->>D: Review / correct values, "Daten übernehmen"
  D->>R: POST import { fileName, data }
  R->>A: importInvoice(principal, input)
  A->>DB: BEGIN
  A->>DB: find/create legal entity (name match)
  A->>DB: new meter? → PlanLimits + contract (LORE: Aktiv, customer: Klärfall) + location
  A->>DB: invoice (LORE: Geprüft, customer: In Prüfung) + audit "KI-Assistent"
  A->>DB: COMMIT
  R-->>D: { snapshot }
```

## 8. Sequence: inviting a new customer (browser or app)

```mermaid
sequenceDiagram
  actor L as LORE staff
  actor KA as Customer admin
  participant P as Portal (Next.js)
  participant IS as InvitationService
  participant DB as PostgreSQL
  participant M as Mailer (Resend)
  participant App as Flutter app (optional)

  L->>P: Einstellungen → Neuen Kunden einladen
  P->>IS: inviteCustomer(company, admin, email)
  IS->>DB: tenant (plan meters-20) + user customer_admin without password
  IS->>DB: invitations(token_hash = SHA-256, expires in 7 days)
  IS->>M: e-mail with /invite/token and /app
  M-->>KA: invitation e-mail
  alt opens in browser
    KA->>P: GET /invite/token
  else app installed
    KA->>App: link opens the app (App Links / Universal Links)
    App->>P: WebView loads /invite/token
  end
  P->>IS: describe(token)
  KA->>P: POST /api/invitations/token/accept (own password)
  IS->>DB: scrypt hash, active, accepted_at (link now used up)
  P-->>KA: httpOnly cookie lore_session → portal
  Note over KA,P: The admin invites the employee the same way (password field left empty).
```

## 9. Sequence: meter photo by WhatsApp

```mermaid
sequenceDiagram
  actor H as Caretaker
  participant M as WhatsApp (Meta)
  participant W as Webhook
  participant S as WhatsAppService
  participant A as DocumentAnalyzer
  participant DB as PostgreSQL
  actor P as Portal user

  H->>M: photo of the meter
  M->>W: POST /api/whatsapp/webhook (signed)
  W->>W: check signature, answer 200 at once
  W->>S: receive(message)
  S->>DB: which customer (number), which contact (sender)?
  S->>A: read meter number and value
  alt clear and plausible
    S->>DB: save reading and photo
    S-->>H: "Gespeichert"
  else unclear
    S->>DB: open question, nothing booked
    S-->>H: "Wird geprüft"
    P->>S: resolve(meter, value) in the portal
    S->>DB: save reading and photo
  end
```

## 10. State: change request

```mermaid
stateDiagram-v2
  state "In Prüfung" as InPruefung
  state "Rückfrage" as Rueckfrage
  state "Übernommen" as Uebernommen
  [*] --> Eingereicht : new meter beyond the package, or correction from a bill
  Eingereicht --> InPruefung : LORE sets the next status
  InPruefung --> Rueckfrage : LORE asks
  InPruefung --> Freigegeben
  Rueckfrage --> Eingereicht : customer corrects
  Rueckfrage --> Freigegeben
  Freigegeben --> Uebernommen : new value is written, or the extra (paid) meter is created
  Uebernommen --> [*]
```

## 11. Operation with many users

The server keeps nothing in its memory that another server would need (login = signed cookie,
limits = database), so further servers can simply be added. Measured figures: [PERFORMANCE.md](PERFORMANCE.md).

```mermaid
flowchart LR
  U(["Users"]) --> LB["Load balancer / CDN"]
  LB --> S1["Portal server 1"] & S2["Portal server 2"] & SN["Portal server n"]
  S1 & S2 & SN --> POOL["Connection pooler"]
  POOL --> DB[("PostgreSQL")]
```
