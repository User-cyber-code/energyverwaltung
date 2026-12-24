/**
 * AI invoice recognition: upload → server-side analysis → review/edit →
 * import. The matching hints (company known? meter known?) are computed here
 * for display; the server repeats the matching when importing.
 */
import { useRef, useState } from "react";
import { CheckCircle2, Plus, Sparkles, Upload, Zap } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { showMessage } from "../components/Messages";
import { germanDay, isoDay, todayIso } from "../components/ReadingFields";
import { contractOfBill, entityOfBill } from "@/shared/billMatch";
import { isEstimate, needsCheck, READING_KIND_LABELS, READING_KINDS, type ContractDTO, type ExtractedInvoice, type InvoiceScenario, type LegalEntityDTO, type ReadingKind } from "@/shared/domain";
import { portalApi, type InvoiceUpload } from "../api/portalApi";

/** Minimum time the "analysing" animation is shown, as in the original demo. */
const MIN_ANALYSIS_MS = 1200;

const EXTRACTED_FIELDS = [
  ["companyName", "Gesellschaft"],
  ["site", "Objekt / Standort"],
  ["address", "Lieferadresse"],
  ["meter", "Zählernummer"],
  ["malo", "MaLo-ID"],
  ["provider", "Versorger"],
  ["amount", "Rechnungsbetrag"],
  ["consumption", "Jahresverbrauch"],
  ["reading", "Zählerstand"],
  ["readingDate", "Ablesedatum"],
  ["readingKind", "Ableseart"],
  ["period", "Abrechnungszeitraum"],
] as const satisfies readonly (readonly [keyof ExtractedInvoice, string])[];

type Phase = "upload" | "analyzing" | "review";

/** Three-step wizard: upload, AI analysis, review and import. */
export function AiInvoiceDialog({
  entities,
  contracts,
  companyName,
  demoMode,
  onClose,
  onImport,
}: {
  entities: LegalEntityDTO[];
  contracts: ContractDTO[];
  /** The customer; owner of the first bill if the bill shows no name. */
  companyName: string;
  /** Offers the sample scenarios. */
  demoMode: boolean;
  onClose: () => void;
  /** Imports the reviewed data; resolves true when the server accepted it. */
  onImport: (upload: InvoiceUpload) => Promise<boolean>;
}) {
  const [phase, setPhase] = useState<Phase>("upload");
  const [file, setFile] = useState<File | null>(null);
  const [fileName, setFileName] = useState("");
  const [scenario, setScenario] = useState<InvoiceScenario>("existing");
  const [data, setData] = useState<ExtractedInvoice | null>(null);
  /** Contract chosen by hand; null = the suggested one. */
  const [chosenId, setChosenId] = useState<number | null>(null);
  const [choosing, setChoosing] = useState(false);
  const nameField = useRef<HTMLInputElement>(null);

  /** Sends the document to the analyzer and switches to the review step. */
  const analyze = async () => {
    setPhase("analyzing");
    try {
      const [result] = await Promise.all([
        portalApi.analyzeInvoice(file, scenario),
        new Promise((resolve) => window.setTimeout(resolve, MIN_ANALYSIS_MS)),
      ]);
      setFileName(result.fileName);
      // A photo of the meter carries no date: suggest today, the user can change it.
      const { reading, readingDate } = result.data;
      setData({ ...result.data, readingDate: readingDate || (reading ? germanDay(todayIso()) : "") });
      setChosenId(null);
      setChoosing(false);
      setPhase("review");
    } catch (error) {
      showMessage(error instanceof Error ? error.message : "Analyse fehlgeschlagen.");
      setPhase("upload");
    }
  };

  /** Hands the (possibly corrected) data to the import. */
  const complete = async () => {
    if (data && (await onImport({ fileName, data, file, contractId: chosenId ?? undefined }))) {
      setPhase("upload");
      setFile(null);
      setFileName("");
    }
  };

  const contract = data ? contracts.find((c) => c.id === chosenId) ?? contractOfBill(data, contracts, entities) : undefined;
  const matchedEntity = data ? entityOfBill(data.companyName, contract, entities) : undefined;
  /** Only a new contract of a customer with several companies needs the name. */
  const nameMissing = !!data && !matchedEntity && !data.companyName && !contract && entities.length > 0;
  const isPhoto = data?.readingKind === "foto";

  return (
    <Dialog open onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="ai-invoice-dialog">
        <DialogHeader>
          <div className="dialog-kicker">LORE AI · AUTOMATISCHE RECHNUNGSERKENNUNG</div>
          <DialogTitle>Jahresabrechnung intelligent verarbeiten</DialogTitle>
          <DialogDescription>Die KI liest das Dokument, gleicht Gesellschaft und Zählpunkt ab und schlägt die passende Datenübernahme vor.</DialogDescription>
        </DialogHeader>
        <div className="ai-steps">
          <span className={phase === "upload" ? "active" : "done"}><b>1</b> Upload</span>
          <span className={phase === "analyzing" ? "active" : phase === "review" ? "done" : ""}><b>2</b> KI-Analyse</span>
          <span className={phase === "review" ? "active" : ""}><b>3</b> Prüfen & übernehmen</span>
        </div>
        {phase === "upload" && (
          <>
            <label className="ai-dropzone">
              <Upload />
              <strong>{file?.name || "Jahresabrechnung hier auswählen"}</strong>
              <span>PDF, JPG oder PNG{demoMode && " · Die Demo speichert keine echte Datei"}</span>
              <input type="file" accept=".pdf,.jpg,.jpeg,.png" onChange={(event) => setFile(event.target.files?.[0] ?? null)} />
            </label>
            {demoMode && <div className="demo-scenarios">
              <span>Demo-Szenario</span>
              <button className={scenario === "existing" ? "active" : ""} onClick={() => setScenario("existing")}><CheckCircle2 /> Bestehende Gesellschaft + neuer Zähler</button>
              <button className={scenario === "new" ? "active" : ""} onClick={() => setScenario("new")}><Plus /> Neue Gesellschaft automatisch erstellen</button>
            </div>}
            <div className="editor-footer"><span>KI-Verarbeitung startet nach dem Upload</span><div><button className="cancel-action" onClick={onClose}>Abbrechen</button><button className="primary" onClick={analyze}><Sparkles size={16} /> Mit KI analysieren</button></div></div>
          </>
        )}
        {phase === "analyzing" && (
          <div className="ai-processing">
            <div className="ai-processing-orb"><Sparkles /></div>
            <strong>Dokument wird analysiert …</strong>
            <span>Gesellschaft und Rechnungssteller erkennen</span>
            <span>Zählernummer und MaLo-ID abgleichen</span>
            <span>Zählerstand, Verbrauch, Betrag und Abrechnungszeitraum auslesen</span>
            <div className="processing-bar"><i /></div>
          </div>
        )}
        {phase === "review" && data && (
          <>
            <div className={`entity-match ${nameMissing ? "new" : "matched"}`}>
              <div>{nameMissing ? <Plus /> : <CheckCircle2 />}</div>
              <span>
                <small>GESELLSCHAFTS-ABGLEICH</small>
                <strong>{nameMissing ? "Wem gehört die Rechnung?" : matchedEntity ? matchedEntity.name : data.companyName || companyName}</strong>
                <p>
                  {nameMissing
                    ? "Auf dem Dokument steht kein Rechnungsempfänger. Bitte die Gesellschaft eintragen."
                    : matchedEntity
                      ? "Bestehende Gesellschaft, wird automatisch zugeordnet."
                      : data.companyName
                        ? "Neue Gesellschaft, wird beim Speichern automatisch angelegt."
                        : contract
                          ? "Kein Name auf dem Dokument. Der Vertrag reicht für die Zuordnung."
                          : "Kein Name auf dem Dokument. Ihre Firma wird verwendet."}
                </p>
              </span>
              {nameMissing && <button onClick={() => nameField.current?.focus()}>Namen eintragen</button>}
            </div>
            <div className={`entity-match ${contract ? "matched" : "new"}`}>
              <div><Zap /></div>
              <span>
                <small>VERTRAGS-ABGLEICH</small>
                <strong>{contract ? (chosenId ? "Vertrag ausgewählt" : "Passender Vertrag gefunden") : "Neuer Zählpunkt erkannt"}</strong>
                <p>{contract ? `${isPhoto ? "Der Zählerstand" : "Die Rechnung"} wird bei Vertrag ${contract.number} gespeichert: ${contract.site} · Zähler ${contract.meter}` : `${data.meter || "Zählernummer fehlt"} · ${data.address || "Adresse fehlt"}. Es wird ein neuer Vertrag angelegt.`}</p>
                {choosing && (
                  <select aria-label="Vertrag wählen" value={chosenId ?? ""} onChange={(event) => setChosenId(Number(event.target.value) || null)}>
                    <option value="">Automatisch zuordnen</option>
                    {contracts.map((c) => <option key={c.id} value={c.id}>{c.site} · Zähler {c.meter} · {c.number}</option>)}
                  </select>
                )}
              </span>
              {!choosing && contracts.length > 0 && <button onClick={() => setChoosing(true)}>{contract ? "Anderen Vertrag wählen" : "Vertrag wählen"}</button>}
            </div>
            <div className="ai-extracted-grid">
              {EXTRACTED_FIELDS.map(([key, label]) => (
                <label key={key}><span>{label}</span>{key === "readingDate" ? (
                  <input type="date" max={todayIso()} value={isoDay(data.readingDate)} onChange={(event) => setData({ ...data, readingDate: germanDay(event.target.value) })} />
                ) : key === "readingKind" ? (
                  <select value={data.readingKind} onChange={(event) => setData({ ...data, readingKind: event.target.value as ReadingKind })}>
                    {READING_KINDS.map((kind) => <option key={kind} value={kind}>{READING_KIND_LABELS[kind]}</option>)}
                  </select>
                ) : (
                  <input ref={key === "companyName" ? nameField : undefined} value={data[key]} onChange={(event) => setData({ ...data, [key]: event.target.value })} />
                )}</label>
              ))}
            </div>
            {data.reading && needsCheck(data.readingKind) && (
              <p className="reading-note">
                {isEstimate(data.readingKind)
                  ? `Hinweis: Laut Rechnung ist der Zählerstand ${data.reading} nicht abgelesen, sondern geschätzt. Er wird so gespeichert, und die Rechnung bleibt „In Prüfung“, bis der Administrator oder LORE sie bestätigt.`
                  : "Hinweis: Auf der Rechnung wurde keine Ableseart gefunden. Bitte oben wählen, sonst bleibt die Rechnung „In Prüfung“, bis der Administrator oder LORE sie bestätigt."}
              </p>
            )}
            <div className="editor-footer"><span>Alle KI-Aktionen werden in der Historie protokolliert.</span><div><button className="cancel-action" onClick={() => setPhase("upload")}>Zurück</button><button className="primary" onClick={complete}><CheckCircle2 size={16} /> Speichern</button></div></div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
