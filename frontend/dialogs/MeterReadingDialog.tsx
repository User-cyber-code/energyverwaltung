/**
 * Upload a meter photo or a bill:
 *   upload → AI reads it → result.
 * Photo: shows the meter found, the reading and the consumption since the last reading.
          and lets the user correct its day and value.
 * Bill:  shows every reading of the bill as real or estimated and the corrections filed for LORE.
 * If a meter was chosen but the file shows another number, the user decides (Mismatch).
 * If the AI cannot match the meter, the portal asks "Ist das ein neuer Zähler?":
 *   - Ja   → the user picks the supply address; the meter is created and the
 *            file saved – or, when the package is full, the customer is told
 *            that more meters cost extra and can ask LORE for them.
 *   - Nein → the user picks the existing meter; the same file is sent again.
 */
import { useState } from "react";
import { AlertTriangle, Camera, CheckCircle2, FileText, Gauge, HardDrive, PlusCircle, Sparkles, Upload } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { showMessage } from "../components/Messages";
import {
  ENERGY_TYPES,
  READING_KIND_LABELS,
  type BillReadingOutcome,
  type ContractDTO,
  type MatchedMeter,
  type MeterQuotaDTO,
  type PhotoReadingOutcome,
  type QuotaRequestDTO,
  type ReadingFigures,
  type StorageInfo,
} from "@/shared/domain";
import { formatReading } from "@/shared/numbers";
import type { ReadingCorrectionFields, ReadingUploadOptions } from "../api/portalApi";
import { QuotaRequestForm, quotaText } from "../components/MeterQuota";
import { ReadingFields, todayIso, type SaveReading } from "../components/ReadingFields";

export type ReadingMode = "photo" | "bill";
export type ReadingOutcome = PhotoReadingOutcome | BillReadingOutcome;
export type { ReadingUploadOptions };

/** Minimum time the "analysing" animation is shown (same as the invoice wizard). */
const MIN_ANALYSIS_MS = 1200;

/** "140 KB → 31 KB · 78 % kleiner gespeichert" */
function storageNote({ originalBytes, storedBytes }: StorageInfo): string {
  const kb = (bytes: number) => `${Math.max(1, Math.round(bytes / 1024))} KB`;
  const saved = Math.round((1 - storedBytes / originalBytes) * 100);
  return `${kb(originalBytes)} → ${kb(storedBytes)} · ${saved} % kleiner gespeichert`;
}

type Phase = "upload" | "analyzing" | "result";

export function MeterReadingDialog({
  mode,
  contracts,
  presetContractId,
  quota,
  pendingQuotaRequest,
  onUpload,
  onCorrect,
  onRequestQuota,
  onClose,
}: {
  mode: ReadingMode;
  contracts: ContractDTO[];
  /** Opened from a meter card/contract: that meter is chosen already. */
  presetContractId?: number;
  /** Sends the files; resolves with the server's result, or null after an error. */
  onUpload: (mode: ReadingMode, files: File[], options: ReadingUploadOptions) => Promise<ReadingOutcome | null>;
  /** Saves another day/value for a photo reading; resolves with the new figures, or null after an error. */
  onCorrect: (readingId: number, fields: ReadingCorrectionFields) => Promise<ReadingFigures | null>;
  /** Meters used / allowed – shown when a new meter is added. */
  quota: MeterQuotaDTO;
  pendingQuotaRequest: QuotaRequestDTO | undefined;
  onRequestQuota: (extraMeters: number, message: string) => Promise<boolean>;
  onClose: () => void;
}) {
  const [phase, setPhase] = useState<Phase>("upload");
  const [files, setFiles] = useState<File[]>([]);
  const [readOn, setReadOn] = useState(todayIso());
  const [contractId, setContractId] = useState<number | undefined>(presetContractId);
  const [outcome, setOutcome] = useState<ReadingOutcome | null>(null);
  const isPhoto = mode === "photo";

  /** Uploads the chosen files (for a chosen or a new meter, if given) and shows the result. */
  const send = async (target: Pick<ReadingUploadOptions, "contractId" | "confirmed" | "newMeterAddress" | "newMeterType" | "newMeterProvider"> = { contractId }) => {
    if (files.length === 0) return showMessage(isPhoto ? "Bitte ein Foto des Zählers auswählen." : "Bitte die Abrechnung auswählen.");
    setPhase("analyzing");
    const [result] = await Promise.all([
      onUpload(mode, files, { ...target, readOn: isPhoto ? readOn : undefined }),
      new Promise((resolve) => window.setTimeout(resolve, MIN_ANALYSIS_MS)),
    ]);
    setOutcome(result);
    setPhase(result ? "result" : "upload");
  };

  /** Starts over with a new file. */
  const reset = () => {
    setFiles([]);
    setOutcome(null);
    setPhase("upload");
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="ai-invoice-dialog reading-dialog">
        <DialogHeader>
          <div className="dialog-kicker">LORE AI · {isPhoto ? "ZÄHLERSTAND PER FOTO" : "ABRECHNUNG PRÜFEN"}</div>
          <DialogTitle>{isPhoto ? "Zählerfoto hochladen" : "Abrechnung hochladen"}</DialogTitle>
          <DialogDescription>
            {isPhoto
              ? "Fotografieren Sie einen beliebigen Zähler. Die KI erkennt Zählernummer und Stand und ordnet das Foto dem richtigen Objekt zu."
              : "Laden Sie die Jahres- oder Schlussrechnung hoch (PDF oder Fotos der Seiten). Die KI prüft, ob echte oder geschätzte Zählerstände abgerechnet wurden."}
          </DialogDescription>
        </DialogHeader>

        {phase === "upload" && (
          <>
            <label className="ai-dropzone">
              {isPhoto ? <Camera /> : <Upload />}
              <strong>{files.length ? files.map((f) => f.name).join(", ") : isPhoto ? "Foto aufnehmen oder auswählen" : "PDF oder Fotos der Seiten auswählen"}</strong>
              <span>{isPhoto ? "JPG, PNG oder WebP · wird automatisch verkleinert gespeichert" : "PDF, JPG oder PNG · mehrere Seiten möglich · wird komprimiert gespeichert"}</span>
              <input
                type="file"
                accept={isPhoto ? "image/*" : ".pdf,image/*"}
                capture={isPhoto ? "environment" : undefined}
                multiple={!isPhoto}
                onChange={(event) => setFiles(Array.from(event.target.files ?? []))}
              />
            </label>
            <div className="reading-options">
              {isPhoto && (
                <label>
                  <span>Ablesedatum</span>
                  <input type="date" value={readOn} max={todayIso()} onChange={(event) => setReadOn(event.target.value)} />
                </label>
              )}
              <label>
                <span>Zählpunkt</span>
                <MeterSelect contracts={contracts} value={contractId} onChange={setContractId} emptyLabel="Automatisch erkennen (empfohlen)" />
              </label>
            </div>
            <div className="editor-footer">
              <span>Fotos und Rechnungen werden komprimiert und beim Zähler gespeichert.</span>
              <div>
                <button className="cancel-action" onClick={onClose}>Abbrechen</button>
                <button className="primary" onClick={() => send()}><Sparkles size={16} /> Mit KI auswerten</button>
              </div>
            </div>
          </>
        )}

        {phase === "analyzing" && (
          <div className="ai-processing">
            <div className="ai-processing-orb"><Sparkles /></div>
            <strong>{isPhoto ? "Zählerfoto wird gelesen …" : "Abrechnung wird geprüft …"}</strong>
            <span>Zählernummer erkennen und Ihrem Objekt zuordnen</span>
            <span>{isPhoto ? "Zählerstand ablesen und Verbrauch berechnen" : "Zählerstände und Ableseart (echt / geschätzt) auslesen"}</span>
            <span>Datei komprimieren und speichern</span>
            <div className="processing-bar"><i /></div>
          </div>
        )}

        {phase === "result" && outcome?.status === "mismatch" && (
          <Mismatch
            number={numberText(outcome)}
            meter={outcome.meter}
            other={outcome.other}
            onSave={(id) => {
              setContractId(id);
              void send({ contractId: id, confirmed: true });
            }}
            onNew={() => {
              setContractId(undefined);
              void send({});
            }}
            onRetry={reset}
          />
        )}
        {phase === "result" && outcome?.status === "unmatched" && (
          <Unmatched
            number={numberText(outcome)}
            energy={"energy" in outcome.extracted ? outcome.extracted.energy : "Strom"}
            provider={"provider" in outcome.extracted ? outcome.extracted.provider : ""}
            addresses={outcome.addresses}
            contracts={contracts}
            quota={quota}
            onAssign={(id) => {
              setContractId(id);
              void send({ contractId: id, confirmed: true });
            }}
            onCreate={(meter) => void send(meter)}
            onRetry={reset}
          />
        )}
        {phase === "result" && outcome?.status === "quota_full" && (
          <>
            <div className="reading-warning">
              <AlertTriangle size={18} />
              <span>
                <strong>Ihr Paket ist voll – der neue Zähler wurde noch nicht gespeichert</strong>
                Ihr Paket deckt nur {outcome.quota.max} Zählpunkte ab und alle sind belegt. Ein zusätzlicher Zählpunkt ist mit zusätzlichen Kosten verbunden.
              </span>
            </div>
            <QuotaRequestForm quota={outcome.quota} pending={pendingQuotaRequest} onRequest={onRequestQuota} />
            <div className="editor-footer">
              <span>Nach der Freigabe durch LORE laden Sie das Foto einfach erneut hoch.</span>
              <div><button className="cancel-action" onClick={onClose}>Schließen</button></div>
            </div>
          </>
        )}
        {phase === "result" && outcome?.status === "saved" && "reading" in outcome && (
          <PhotoResult
            outcome={outcome}
            onSave={async (fields) => {
              const figures = await onCorrect(outcome.reading.id, fields);
              if (figures) setOutcome({ ...outcome, ...figures });
              return figures !== null;
            }}
          />
        )}
        {phase === "result" && outcome?.status === "saved" && "checks" in outcome && <BillResult outcome={outcome} />}
        {phase === "result" && outcome?.status === "saved" && (
          <div className="editor-footer">
            <span><HardDrive size={14} /> {storageNote(outcome.storage)}</span>
            <div>
              <button className="cancel-action" onClick={reset}>{isPhoto ? "Weiteres Foto" : "Weitere Abrechnung"}</button>
              <button className="primary" onClick={onClose}><CheckCircle2 size={16} /> Fertig</button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

/** The number(s) read from the file, for display. */
function numberText({ extracted }: ReadingOutcome): string {
  const numbers = "meterNumbers" in extracted ? extracted.meterNumbers : [extracted.meterNumber];
  return numbers.filter(Boolean).join(" / ") || "nicht lesbar";
}

/** Select box of all meters: "1LGZ0012345678 · Wohnpark Wesertor (Strom)". */
function MeterSelect({
  contracts,
  value,
  onChange,
  emptyLabel,
}: {
  contracts: ContractDTO[];
  value: number | undefined;
  onChange: (id: number | undefined) => void;
  emptyLabel: string;
}) {
  return (
    <select value={value ?? ""} onChange={(event) => onChange(event.target.value ? Number(event.target.value) : undefined)}>
      <option value="">{emptyLabel}</option>
      {contracts.map((c) => (
        <option key={c.id} value={c.id}>{`${c.meter} · ${c.site} (${c.type})`}</option>
      ))}
    </select>
  );
}

/** Green box: which meter and building the file was assigned to. */
function MeterMatch({ meter, label }: { meter: MatchedMeter; label: string }) {
  return (
    <div className="entity-match matched">
      <div><Gauge /></div>
      <span>
        <small>{label}</small>
        <strong>{meter.site}</strong>
        <p>{meter.meter} · {meter.type} · {meter.address}</p>
      </span>
      <b>GESPEICHERT</b>
    </div>
  );
}

/** Result of a photo: reading, day and value (editable), the meter check and the consumption. */
function PhotoResult({ outcome, onSave }: { outcome: Extract<PhotoReadingOutcome, { status: "saved" }>; onSave: SaveReading }) {
  const { reading, previous, extracted, meter } = outcome;
  return (
    <>
      <MeterMatch
        meter={outcome.meter}
        label={outcome.createdMeter ? "NEUER ZÄHLER HINZUGEFÜGT" : `ZÄHLER ERKANNT · ${extracted.confidence} % SICHER`}
      />
      <div className="reading-hero">
        <div>
          <ReadingFields key={`${reading.readOn}-${reading.value}`} reading={reading} onSave={onSave} />
          <p className="reading-hint">Bitte mit dem Foto vergleichen. Falsch gelesen? Einfach korrigieren.</p>
          <div className={`reading-check ${outcome.numberMatches ? "" : "manual"}`}>
            {outcome.numberMatches ? <CheckCircle2 size={16} /> : <AlertTriangle size={16} />}
            <span>
              <b>{outcome.createdMeter ? "Neuer Zähler gespeichert" : outcome.numberMatches ? "Foto passt zum gespeicherten Zähler" : "Zähler von Ihnen bestätigt"}</b>
              Zählernummer {meter.meter}<br />
              {meter.address}
              {!outcome.numberMatches && <><br />Nummer auf dem Foto: {numberText(outcome)}</>}
            </span>
          </div>
        </div>
        {previous && outcome.consumption !== null ? (
          <div className="reading-consumption">
            <small>VERBRAUCH SEIT {previous.readOn}</small>
            <strong>{formatReading(outcome.consumption)} <em>{reading.unit}</em></strong>
            <span>in {outcome.days} Tagen{outcome.perDay !== null && ` · Ø ${formatReading(outcome.perDay)} ${reading.unit}/Tag`} · vorher {formatReading(previous.value)}</span>
          </div>
        ) : (
          <div className="reading-consumption start">
            <small>STARTWERT</small>
            <strong>Erster Zählerstand</strong>
            <span>Ab dem nächsten Foto oder der nächsten Abrechnung berechnet LORE Ihren Verbrauch.</span>
          </div>
        )}
      </div>
      {outcome.warning && <div className="reading-warning"><AlertTriangle size={18} /> {outcome.warning}</div>}
    </>
  );
}

/** Result of a bill: every reading with its verdict, and the corrections filed. */
function BillResult({ outcome }: { outcome: Extract<BillReadingOutcome, { status: "saved" }> }) {
  const { extracted, checks, corrections } = outcome;
  return (
    <>
      <MeterMatch meter={outcome.meter} label={outcome.createdMeter ? "NEUER ZÄHLER HINZUGEFÜGT" : "ABRECHNUNG ZUGEORDNET"} />
      <div className="bill-summary">
        <span><small>Versorger</small>{extracted.provider}</span>
        <span><small>Zeitraum</small>{extracted.period}</span>
        <span><small>Verbrauch</small>{extracted.consumption}</span>
        <span><small>Betrag</small>{extracted.amount}</span>
      </div>
      <div className="reading-table">
        <div className="reading-row head"><span>Datum</span><span>Zählerstand</span><span>Ableseart</span><span>Abgerechnet</span><span>Prüfung</span></div>
        {checks.map(({ reading, verdict, note }) => (
          <div className="reading-row" key={reading.id}>
            <span>{reading.readOn}</span>
            <span><strong>{formatReading(reading.value)} {reading.unit}</strong></span>
            <span>{READING_KIND_LABELS[reading.kind]}</span>
            <span>{reading.usedForBilling ? "Ja" : "Nein"}</span>
            <span><b className={`verdict ${verdict}`}>{verdict === "echt" ? "Echt" : verdict === "korrektur" ? "Korrektur" : "Schätzung"}</b><small>{note}</small></span>
          </div>
        ))}
      </div>
      {corrections.length > 0 ? (
        corrections.map((c) => (
          <div className="reading-warning" key={c.requestNumber}>
            <AlertTriangle size={18} />
            <span>
              <strong>Korrektur beantragt · {c.requestNumber}</strong>
              Am {c.readOn} wurden {formatReading(c.billedValue)} kWh geschätzt abgerechnet, echt waren {formatReading(c.actualValue)} kWh ({formatReading(Math.abs(c.difference))} kWh {c.difference > 0 ? "zu viel" : "zu wenig"}). {c.basis}. LORE fordert die Korrektur beim Versorger an.
            </span>
          </div>
        ))
      ) : (
        <div className="reading-ok"><CheckCircle2 size={18} /> Alle abgerechneten Zählerstände sind echte Ablesungen – keine Korrektur nötig.</div>
      )}
    </>
  );
}

/** The chosen meter and the number on the file differ: nothing is saved until the user decides. */
function Mismatch({
  number,
  meter,
  other,
  onSave,
  onNew,
  onRetry,
}: {
  number: string;
  meter: MatchedMeter;
  /** Meter of the customer that has the number on the file. */
  other: MatchedMeter | null;
  onSave: (contractId: number) => void;
  onNew: () => void;
  onRetry: () => void;
}) {
  return (
    <>
      <div className="reading-warning">
        <AlertTriangle size={18} />
        <span><strong>Das ist nicht der gewählte Zähler</strong>Die Zählernummern stimmen nicht überein. Es wurde noch nichts gespeichert.</span>
      </div>
      <div className="mismatch-pair">
        <span><small>Auf der Datei</small><strong>{number}</strong>{other ? `Gehört zu: ${other.address}` : "In Ihren Zählpunkten nicht vorhanden"}</span>
        <span><small>Gewählter Zähler</small><strong>{meter.meter}</strong>{meter.address}</span>
      </div>
      <div className="editor-footer mismatch-actions">
        <button className="cancel-action" onClick={onRetry}>Andere Datei</button>
        <div>
          <button className="secondary-action" onClick={() => onSave(meter.contractId)}>Trotzdem bei {meter.meter} speichern</button>
          {other ? (
            <button className="primary" onClick={() => onSave(other.contractId)}><CheckCircle2 size={16} /> Bei {other.meter} speichern</button>
          ) : (
            <button className="primary" onClick={onNew}><PlusCircle size={16} /> Neuer Zähler</button>
          )}
        </div>
      </div>
    </>
  );
}

/**
 * No meter matched. First question: "Ist das ein neuer Zähler?"
 *  - Ja:   choose the supply address (energy type and supplier prefilled) → create & save.
 *  - Nein: choose the existing meter → save there.
 */
function Unmatched({
  number,
  energy,
  provider,
  addresses,
  contracts,
  quota,
  onAssign,
  onCreate,
  onRetry,
}: {
  number: string;
  energy: string;
  provider: string;
  addresses: string[];
  contracts: ContractDTO[];
  quota: MeterQuotaDTO;
  onAssign: (contractId: number) => void;
  onCreate: (meter: Required<Pick<ReadingUploadOptions, "newMeterAddress" | "newMeterType" | "newMeterProvider">>) => void;
  onRetry: () => void;
}) {
  const [answer, setAnswer] = useState<"ask" | "new" | "existing">("ask");
  const [choice, setChoice] = useState<number | undefined>();
  const [address, setAddress] = useState(addresses[0] ?? "");
  const [type, setType] = useState(/gas/i.test(energy) ? "Gas" : "Strom");
  const [supplier, setSupplier] = useState(provider);
  const full = quota.used >= quota.max;

  return (
    <>
      <div className="entity-match new">
        <div><FileText /></div>
        <span>
          <small>ZÄHLER NICHT IN IHREN ZÄHLPUNKTEN</small>
          <strong>Zählernummer {number}</strong>
          <p>Dieser Zähler ist in Ihren Zählpunkten nicht vorhanden. Es wurde noch nichts gespeichert.</p>
        </span>
        <b>{answer === "new" ? "NEU" : "PRÜFEN"}</b>
      </div>

      {answer === "ask" && (
        <div className="new-meter-question">
          <strong>Ist das ein neuer Zähler von Ihnen?</strong>
          <div>
            <button className="primary" onClick={() => setAnswer("new")}><PlusCircle size={16} /> Ja, neuer Zähler</button>
            <button className="secondary-action" onClick={() => setAnswer("existing")}>Nein, vorhandenen Zähler wählen</button>
          </div>
        </div>
      )}

      {answer === "new" && (
        <>
          <div className="reading-options three">
            <label>
              <span>Lieferadresse</span>
              <select value={address} onChange={(e) => setAddress(e.target.value)}>
                {addresses.length === 0 && <option value="">Noch keine Lieferadresse vorhanden</option>}
                {addresses.map((a) => <option key={a} value={a}>{a}</option>)}
              </select>
            </label>
            <label>
              <span>Energieart</span>
              <select value={type} onChange={(e) => setType(e.target.value)}>
                {ENERGY_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
              </select>
            </label>
            <label>
              <span>Versorger</span>
              <input value={supplier} placeholder="falls bekannt" onChange={(e) => setSupplier(e.target.value)} />
            </label>
          </div>
          <div className={`quota-line ${full ? "full" : ""}`}>
            {full
              ? `Ihr Paket ist voll (${quotaText(quota)}). Ein weiterer Zählpunkt ist kostenpflichtig – Sie können ihn im nächsten Schritt bei LORE anfragen.`
              : `Ihr Paket: ${quotaText(quota)} – der neue Zähler ist ohne Zusatzkosten enthalten.`}
          </div>
        </>
      )}

      {answer === "existing" && (
        <div className="reading-options">
          <label>
            <span>Zu welchem Zählpunkt gehört die Datei?</span>
            <MeterSelect contracts={contracts} value={choice} onChange={setChoice} emptyLabel="Bitte wählen …" />
          </label>
        </div>
      )}

      <div className="editor-footer">
        <span>{answer === "ask" ? "Neue Zähler werden direkt bei der gewählten Adresse angelegt." : answer === "new" && !address ? "Bitte die erste Adresse unter „Verträge“ über „Neuen Vertrag melden“ anlegen." : ""}</span>
        <div>
          <button className="cancel-action" onClick={answer === "ask" ? onRetry : () => setAnswer("ask")}>
            {answer === "ask" ? "Andere Datei" : "Zurück"}
          </button>
          {answer === "new" && (
            <button
              className="primary"
              disabled={!address}
              onClick={() => onCreate({ newMeterAddress: address, newMeterType: type, newMeterProvider: supplier })}
            >
              <CheckCircle2 size={16} /> Zähler hinzufügen & speichern
            </button>
          )}
          {answer === "existing" && (
            <button className="primary" disabled={!choice} onClick={() => choice && onAssign(choice)}>
              <CheckCircle2 size={16} /> Zuordnen & speichern
            </button>
          )}
        </div>
      </div>
    </>
  );
}
