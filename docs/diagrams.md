# LORE Energieportal – UML

All diagrams are Mermaid and render on GitHub, GitLab, in VS Code (Markdown preview) and on mermaid.live.

1. [Use cases](#1-use-cases)
2. [Components / layers](#2-components--layers)
3. [Class diagram – backend](#3-class-diagram--backend)
4. [Class diagram – frontend](#4-class-diagram--frontend)
5. [Data model (ER)](#5-data-model-er)
6. [Sequence: an action in the portal](#6-sequence-an-action-in-the-portal)
7. [Sequence: AI invoice recognition](#7-sequence-ai-invoice-recognition)
8. [Sequence: sign-in and access for a new user](#8-sequence-sign-in-and-access-for-a-new-user)
9. [State: change request](#9-state-change-request)

---

## 1. Use cases

```mermaid
flowchart LR
  K([Kunde<br/>Administrator / Bearbeiter])
  L([Kunde<br/>Leser])
  B([Kunde<br/>Buchhaltung / Prüfer])
  A([Kunden-Admin])
  M([Mitarbeiter<br/>mit Einzelrechten])
  S([LORE Service-Team])

  subgraph Portal[LORE Energieportal]
    UC1[Portfolio, Verträge, Zählpunkte,<br/>Standorte, Rechnungen ansehen]
    UC2[Kontakt-/Objektdaten direkt ändern]
    UC3[Verträge ändern & löschen]
    UC4[Neuen Zählpunkt anlegen<br/>(über dem Paket: Antrag)]
    UC5[Dokument hochladen / KI-Erkennung]
    UC6[Rechnung per One-Click versenden]
    UC7[Konzernprofil: Name & Logo]
    UC8[Mitarbeiterzugang & Rechte verwalten]
    UC9[Verträge / Standorte / Dokumente<br/>anlegen, ändern, löschen]
    UC10[Anträge prüfen & übernehmen]
  end

  L --> UC1
  B --> UC1 & UC5 & UC6
  K --> UC1 & UC2 & UC3 & UC4 & UC5 & UC6 & UC7
  M --> UC1 & UC3 & UC5
  A --> UC7 & UC8
  S --> UC1 & UC5 & UC6 & UC7 & UC8 & UC9 & UC10
```

## 2. Components / layers

```mermaid
flowchart TB
  subgraph Browser
    PA[PortalApp<br/>views + dialogs]
    API[portalApi<br/>typed HTTP client]
    PA --> API
  end

  subgraph NextServer[Next.js server]
    PAGE[app/page.tsx<br/>server component]
    ROUTES[app/api/**/route.ts<br/>22 thin route handlers]
    HTTP[server/http<br/>apiRoute · parseBody · cookies]
    AUTH[server/auth<br/>AuthService · sessionToken · password]
    SVC[server/services<br/>domain services]
    AI[server/ai<br/>DocumentAnalyzer]
    MAIL[server/mail<br/>Mailer]
    BILL[server/billing<br/>PlanLimits · shared/plans]
    DB[server/db<br/>Drizzle schema · client · seed]
    CFG[server/config/env.ts<br/>the only place that reads .env]
  end

  SHARED[shared/<br/>domain types · permissions · field lists]

  API -- JSON / multipart --> ROUTES
  PAGE --> AUTH & SVC
  ROUTES --> HTTP --> AUTH & SVC
  SVC --> DB & AI & MAIL & BILL
  AUTH --> DB
  AI -- ANTHROPIC_API_KEY --> CLAUDE[(Claude API)]
  AI -- GEMINI_API_KEY --> GEMINI[(Gemini API)]
  DB --> PG[(PostgreSQL<br/>or PGlite locally)]
  CFG -.-> AUTH & AI & DB
  SHARED -.-> PA & SVC
```

## 3. Class diagram – backend

```mermaid
classDiagram
  direction LR

  class Principal {
    <<type>>
    +userId: number
    +tenantId: number
    +accessMode: AccessMode
    +customerRole: CustomerRole
    +employeeRights: EmployeeRights | null
    +displayName: string
    +demoMode: boolean
  }
  class principalHelpers {
    <<server/core/principal.ts>>
    +capabilities(principal) Capabilities
    +toSessionDTO(principal) SessionDTO
    +actorLabel(principal, viaAi) string
  }
  principalHelpers ..> Principal

  class AuthService {
    +resolvePrincipal(token) Principal
    +loginWithPassword(email, password) token
    +adminLogin(email, password) token
    +demoSwitch(mode, role, tenantId) token
    +switchView(principal, mode, role) token
    -issueToken(user, tenantId, role) string
    -tenantFor(user) number
    -toPrincipal(user, tenantId, role) Principal
    -findUser(id)
    -findUserByEmail(email)
    -requireUserByEmail(email)
  }

  class PortalQueryService {
    +snapshot(principal) PortalSnapshot
    +customers() CustomerSummaryDTO[]
    -emptyPlatform(principal) PortalSnapshot
  }
  class PortfolioFigures {
    <<module>>
    +dashboardFigures(contracts, today) DashboardDTO
    +locationFigures(site, contracts, today) LocationFigures
    +parseGermanNumber(text)
    +parseGermanDate(text)
    +todayInGermany()
  }
  class MeterReadingService {
    +recordPhoto(principal, photo, options) PhotoReadingOutcome
    +correct(principal, readingId, input) ReadingFigures
    +importBill(principal, pages, options) BillReadingOutcome
    +file(principal, id) FileDownload
  }
  class MeterReadings {
    <<module>>
    +findMeter(numbers, meters)
    +kindFromBillCode(code) ReadingKind
    +consumptionBetween(previous, current)
    +actualValueOn(day, photos)
  }
  class FileCompressor {
    +compress(upload) CompressedFile
    +restore(encoding, bytes)$
  }
  class ContractService {
    +create(principal, input)
    +update(principal, id, input)
    +remove(principal, id)
    +addSupplyPoint(principal, input) SupplyPointResult
    +nextNumber(db, tenantId, prefix) string
    +assertMeterFree(db, tenantId, meter)$
    -requireOwned(db, principal, id)
  }
  class LocationService {
    +create(principal, input)
    +update(principal, id, input)
    +remove(principal, id)
    +pickCustomerFields(input)$
    -requireOwned(db, principal, id)
  }
  class InvoiceService {
    +create(principal, input)
    +update(principal, id, input)
    +remove(principal, id)
    +send(principal, id) recipient
    -requireOwned(db, principal, id)
  }
  class ChangeRequestService {
    +reviseSupplyPoint(principal, requestId, input, file)
    +withdraw(principal, requestId)
    +ask(principal, requestId, question)
    +file(db, principal, request) number
    +advance(principal, requestId)
    -nextNumber(db, tenantId) string
  }
  class CompanyService {
    +updateProfile(principal, input)
  }
  class EmployeeService {
    +save(principal, input)
    -assertEmailFree(db, email, exceptUserId)
  }
  class InvitationService {
    +inviteCustomer(principal, input) string
    +inviteUser(db, invitedBy, user) string
    +describe(token) InvitationDetails
    +accept(token, password) number
    +createPasswordLink(db, userId, purpose, createdBy) string
    +assertEmailFree(db, email)$
    -requireOpen(db, token)
  }
  class PasswordResetService {
    +ensureCanRequest(email)
    +sendResetLink(email)
    +createLinkForCustomerAdmin(principal) CustomerResetLink
  }
  class AiDocumentService {
    +analyzeInvoice(principal, file, scenario) InvoiceAnalysis
    +analyzeLetter(principal, file, type) LetterAnalysis
    +importInvoice(principal, input)
    +importLetter(principal, input, file)
  }
  class DemoService {
    +reset(principal)
  }
  class AuditLog {
    +record(db, principal, title, detail, options)$
  }
  class PlanLimits {
    +planOf(db, tenantId)$
    +assertMeterCapacity(db, tenantId, additional)$
    +assertUserCapacity(db, tenantId)$
  }

  class DocumentAnalyzer {
    <<interface>>
    +analyzeInvoice(request) ExtractedInvoice
    +analyzeLetter(request) ExtractedLetter
  }
  class ClaudeDocumentAnalyzer {
    +analyzeInvoice(request)
    +analyzeLetter(request)
    -toContentBlock(file)$
  }
  class DemoDocumentAnalyzer {
    +analyzeInvoice(request)
    +analyzeLetter(request)
  }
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

  class DomainError {
    +status: number
  }
  DomainError <|-- ValidationError : 400
  DomainError <|-- UnauthorizedError : 401
  DomainError <|-- ForbiddenError : 403
  DomainError <|-- NotFoundError : 404
  DomainError <|-- ConflictError : 409

  DocumentAnalyzer <|.. ModelDocumentAnalyzer
  ModelDocumentAnalyzer <|-- ClaudeDocumentAnalyzer
  ModelDocumentAnalyzer <|-- GeminiDocumentAnalyzer
  DocumentAnalyzer <|.. DemoDocumentAnalyzer
  ModelDocumentAnalyzer ..> DemoDocumentAnalyzer : no file → demo result
  Mailer <|.. LogMailer
  Mailer <|.. ResendMailer

  AuthService ..> Principal : creates
  ContractService --> ChangeRequestService : request beyond the package
  PortalQueryService ..> PortfolioFigures
  MeterReadingService ..> MeterReadings
  MeterReadingService --> FileCompressor
  MeterReadingService --> DocumentAnalyzer : read photo / bill
  MeterReadingService --> ChangeRequestService : correction for LORE
  ContractService ..> PlanLimits
  EmployeeService ..> PlanLimits
  EmployeeService --> InvitationService : empty password
  PasswordResetService --> InvitationService : one-time link
  PasswordResetService --> Mailer
  InvitationService --> Mailer
  InvoiceService --> Mailer
  AiDocumentService --> DocumentAnalyzer
  AiDocumentService --> ContractService
  ContractService ..> AuditLog
  LocationService ..> AuditLog
  InvoiceService ..> AuditLog
  ChangeRequestService ..> AuditLog
  CompanyService ..> AuditLog
  EmployeeService ..> AuditLog
  AiDocumentService ..> AuditLog
```

`createServices()` in `server/services/index.ts` wires all services with one database, the config, a `Mailer` and a `DocumentAnalyzer` (composition root). Every route handler gets them through `apiRoute()`.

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
  class Topbar
  class Views {
    <<8 pages>>
    DashboardView
    ContractsView
    MetersView
    LocationsView
    InvoicesView
    AiCenterView
    ChangesView
    SettingsView
  }
  class Dialogs {
    <<10 dialogs>>
    ContractDetailDialog
    RecordEditorDialog
    RequestQuestionDialog
    NewSupplyDialog
    AiInvoiceDialog
    AiLetterDialog
    AccessPortalDialog
    AdminLoginDialog
    EmployeeAccessDialog
    CompanyProfileDialog
  }
  class capabilitiesOf {
    <<shared/permissions>>
  }

  PortalApp --> usePortal
  PortalApp --> portalApi
  PortalApp *-- Sidebar
  PortalApp *-- Topbar
  PortalApp *-- Views
  PortalApp *-- Dialogs
  usePortal ..> capabilitiesOf
  Dialogs ..> portalApi : AI analysis only
```

## 5. Data model (ER)

```mermaid
erDiagram
  plans ||--o{ tenants : "subscribed to"
  tenants ||--o{ users : "has"
  tenants ||--o{ legal_entities : "owns"
  tenants ||--o{ locations : "owns"
  tenants ||--o{ contracts : "owns"
  tenants ||--o{ invoices : "owns"
  tenants ||--o{ change_requests : "owns"
  tenants ||--o{ audit_entries : "logs"
  tenants ||--o{ platform_invoices : "billed by LORE"
  contracts ||--o{ change_requests : "about (contract_number)"
  contracts ||--o{ meter_readings : "readings"
  contracts ||--o{ stored_files : "photos & bills"
  stored_files ||--o{ meter_readings : "proof"
  users ||--o{ change_requests : "created by"
  users ||--o{ audit_entries : "actor"
  users ||--o{ invitations : "invited"

  plans { text id PK  text name  int monthly_price_cents  int max_meters  int max_users }
  tenants { serial id PK  text name  text logo  text plan_id FK  bool is_demo }
  users { serial id PK  int tenant_id FK "NULL = LORE staff"  text email UK  text password_hash  enum account_type  text customer_role  jsonb rights  bool active }
  legal_entities { serial id PK  int tenant_id FK  text code  text name  text email  text_array sites  int meters }
  locations { serial id PK  int tenant_id FK  text name  text address  text cost_center  text contact }
  contracts { serial id PK  int tenant_id FK  text number  text site  text meter "UNIQUE per tenant"  text malo  text provider  text status }
  invoices { serial id PK  int tenant_id FK  text file  text site  text amount  text state }
  change_requests { serial id PK  int tenant_id FK  text contract_number  text field_key  text old_value  text new_value  json supply_point  int evidence_file_id FK  text question  text status  int created_by FK }
  audit_entries { serial id PK  int tenant_id FK  int actor_user_id FK  text title  text detail  text actor  timestamptz created_at }
  invitations { serial id PK  int user_id FK  text token_hash UK "SHA-256 only"  timestamptz expires_at  timestamptz accepted_at  int created_by FK }
  platform_invoices { serial id PK  int tenant_id FK  text number UK  date issued_on  int amount_cents  text state }
  meter_readings { serial id PK  int tenant_id FK  int contract_id FK  date read_on  float value  text register  text source "foto | rechnung"  text kind "foto, kunde, netzbetreiber, vorjahr, berechnet, geschaetzt"  bool used_for_billing  int file_id FK }
  stored_files { serial id PK  int tenant_id FK  int contract_id FK  text kind  text media_type  text encoding "identity | br"  int original_bytes  int stored_bytes  bytea data }
```

`account_type`: `customer` · `customer_admin` · `employee` · `lore_staff`.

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

## 9. State: change request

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
