/**
 * AI invoice recognition: upload → server-side analysis → review/edit →
 * import. The matching hints (company known? meter known?) are computed here
 * for display; the server repeats the matching when importing.
 */
import { useState } from "react";
import { CheckCircle2, LockKeyhole, Plus, Sparkles, Upload, Zap } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { showMessage } from "../components/Messages";
import { germanDay, isoDay, todayIso } from "../components/ReadingFields";
import type { ContractDTO, ExtractedInvoice, InvoiceScenario, LegalEntityDTO } from "@/shared/domain";
import { contractOfBill } from "@/shared/billMatch";
import { normalizeKey } from "@/shared/text";
import { portalApi } from "../api/portalApi";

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
  ["period", "Abrechnungszeitraum"],
] as const satisfies readonly (readonly [keyof ExtractedInvoice, string])[];

type Phase = "upload" | "analyzing" | "review";

/** Three-step wizard: upload, AI analysis, review and import. */
export function AiInvoiceDialog({
  entities,
  contracts,
  isService,
  demoMode,
  onClose,
  onImport,
}: {
  entities: LegalEntityDTO[];
  contracts: ContractDTO[];
  isService: boolean;
  /** Offers the sample scenarios. */
  demoMode: boolean;
  onClose: () => void;
  /** Imports the reviewed data; resolves true when the server accepted it. */
  onImport: (fileName: string, data: ExtractedInvoice, file: File | null) => Promise<boolean>;
}) {
  const [phase, setPhase] = useState<Phase>("upload");
  const [file, setFile] = useState<File | null>(null);
  const [fileName, setFileName] = useState("");
  const [scenario, setScenario] = useState<InvoiceScenario>("existing");
  const [data, setData] = useState<ExtractedInvoice | null>(null);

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
      setPhase("review");
    } catch (error) {
      showMessage(error instanceof Error ? error.message : "Analyse fehlgeschlagen.");
      setPhase("upload");
    }
  };

  /** Hands the (possibly corrected) data to the import. */
  const complete = async () => {
    if (data && (await onImport(fileName, data, file))) {
      setPhase("upload");
      setFile(null);
      setFileName("");
    }
  };

  const matchedEntity = data && entities.find((entity) => normalizeKey(entity.name) === normalizeKey(data.companyName));
  const contract = data && contractOfBill(data, contracts, entities);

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
            <div className={`entity-match ${matchedEntity ? "matched" : "new"}`}>
              <div>{matchedEntity ? <CheckCircle2 /> : <Plus />}</div>
              <span><small>GESELLSCHAFTS-ABGLEICH</small><strong>{matchedEntity ? "Bestehende Gesellschaft erkannt" : "Neue Gesellschaft erkannt"}</strong><p>{matchedEntity ? `${matchedEntity.name} · ${matchedEntity.email}` : data.companyName ? `${data.companyName} wird${data.email ? ` mit der E-Mail ${data.email}` : ""} neu angelegt.` : "Bitte unten den Namen der Gesellschaft eintragen."}</p></span>
              <b>{matchedEntity ? "ZUORDNEN" : "ERSTELLEN"}</b>
            </div>
            <div className={`entity-match ${contract ? "matched" : "new"}`}>
              <div><Zap /></div>
              <span><small>VERTRAGS-ABGLEICH</small><strong>{contract ? "Passender Vertrag gefunden" : "Neuer Zählpunkt erkannt"}</strong><p>{contract ? `Die Rechnung wird bei Vertrag ${contract.number} gespeichert: ${contract.site} · Zähler ${contract.meter}` : `${data.meter || "Zählernummer fehlt"} · ${data.address}. Es wird ein neuer Vertrag angelegt.`}</p></span>
              <b>{contract ? "VERKNÜPFEN" : "+1 ZÄHLPUNKT"}</b>
            </div>
            <div className="ai-extracted-grid">
              {EXTRACTED_FIELDS.map(([key, label]) => (
                <label key={key}><span>{label}</span>{key === "readingDate" ? (
                  <input type="date" max={todayIso()} value={isoDay(data.readingDate)} onChange={(event) => setData({ ...data, readingDate: germanDay(event.target.value) })} />
                ) : (
                  <input value={data[key]} onChange={(event) => setData({ ...data, [key]: event.target.value })} />
                )}</label>
              ))}
            </div>
            {!isService && <div className="request-notice"><LockKeyhole /><span><strong>Kundenzugang</strong>Die KI legt Gesellschaft und Dokument an. Der neue Zählpunkt erhält bis zur LORE-Prüfung den Status „Klärfall“.</span></div>}
            <div className="editor-footer"><span>Alle KI-Aktionen werden in der Historie protokolliert.</span><div><button className="cancel-action" onClick={() => setPhase("upload")}>Zurück</button><button className="primary" onClick={complete}><CheckCircle2 size={16} /> {isService ? "Daten übernehmen" : "Zur Prüfung übernehmen"}</button></div></div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
