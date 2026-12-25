/**
 * AI recognition of supplier letters (price change, cancellation, meter swap …):
 * upload → review of the new contract values → the contract is updated and the
 * original is stored with it.
 */
import { useState } from "react";
import { CheckCircle2, FileText, Sparkles } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { contractOfBill } from "@/shared/billMatch";
import { LETTER_TYPES, type ContractDTO, type ExtractedLetter, type LegalEntityDTO, type LetterType } from "@/shared/domain";
import { LETTER_FIELDS, suggestLetterChanges, type LetterChanges } from "@/shared/letterChanges";
import { portalApi, type LetterUpload } from "../api/portalApi";
import { ContractMatch } from "../components/ContractMatch";
import { showMessage } from "../components/Messages";

/** The recognised letter and the values the user may still correct. */
type Review = { fileName: string; letter: ExtractedLetter; type: LetterType; effectiveFrom: string; changes: LetterChanges };

/** Document types as options; used before (demo) and after the recognition. */
const TYPE_OPTIONS = LETTER_TYPES.map((type) => <option key={type}>{type}</option>);

/** Two steps: choose the letter, then check and take over the values. */
export function AiLetterDialog({
  contracts,
  entities,
  canDirectEdit,
  demoMode,
  onClose,
  onImport,
}: {
  contracts: ContractDTO[];
  entities: LegalEntityDTO[];
  /** Without this right only the letter is stored; the contract stays unchanged. */
  canDirectEdit: boolean;
  /** The demo cannot read the letter, so the user chooses its type. */
  demoMode: boolean;
  onClose: () => void;
  onImport: (letter: LetterUpload) => Promise<void>;
}) {
  const [file, setFile] = useState<File | null>(null);
  const [demoType, setDemoType] = useState<LetterType>(LETTER_TYPES[0]);
  const [busy, setBusy] = useState(false);
  const [review, setReview] = useState<Review | null>(null);
  /** Contract chosen by hand; null = the suggested one. */
  const [chosenId, setChosenId] = useState<number | null>(null);

  /** Sends the letter to the analyzer and prepares the new contract values. */
  const analyzeLetter = async () => {
    setBusy(true);
    try {
      const { fileName, result: letter } = await portalApi.analyzeLetter(file, demoType);
      setChosenId(null);
      setReview({ fileName, letter, type: letter.type as LetterType, effectiveFrom: letter.effectiveFrom, changes: suggestLetterChanges(letter) });
    } catch (error) {
      showMessage(error instanceof Error ? error.message : "Analyse fehlgeschlagen.");
    }
    setBusy(false);
  };

  const suggested = review
    ? contractOfBill({ ...review.letter, type: review.letter.energy, companyName: review.letter.company }, contracts, entities)
    : undefined;
  const contract = contracts.find((c) => c.id === chosenId) ?? suggested;
  const changedFields = review && contract ? LETTER_FIELDS.filter(({ key }) => review.changes[key].trim() && review.changes[key].trim() !== contract[key]) : [];
  const writesContract = canDirectEdit && changedFields.length > 0;

  /** The letter may be about another type than recognised: the suggestions follow the type. */
  const changeType = (type: LetterType) => review && setReview({ ...review, type, changes: suggestLetterChanges({ ...review.letter, type }) });

  /** Hands the reviewed values to the import. */
  const saveLetter = async () => {
    if (!review || !contract) return;
    setBusy(true);
    const unchanged = Object.fromEntries(LETTER_FIELDS.map(({ key }) => [key, ""])) as LetterChanges;
    await onImport({ type: review.type, effectiveFrom: review.effectiveFrom, contractId: contract.id, changes: canDirectEdit ? review.changes : unchanged, file });
    setBusy(false);
  };

  return (
    <Dialog open onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="ai-letter-dialog">
        <DialogHeader>
          <div className="dialog-kicker">KI-SCHREIBENERKENNUNG</div>
          <DialogTitle>Versorgerschreiben in den Vertrag übernehmen</DialogTitle>
          <DialogDescription>Preisanpassungen, Kündigungen, Vertragsbestätigungen und Zählerwechsel werden erkannt und dem richtigen Vertrag zugeordnet.</DialogDescription>
        </DialogHeader>
        {!review ? (
          <>
            <label className="ai-dropzone">
              <FileText />
              <strong>{file?.name || "Schreiben auswählen"}</strong>
              <span>PDF, JPG oder PNG · Dokumenttyp wird automatisch erkannt</span>
              <input type="file" accept=".pdf,.jpg,.jpeg,.png" onChange={(event) => setFile(event.target.files?.[0] ?? null)} />
            </label>
            {demoMode && (
              <label className="letter-type-select"><span>Demo-Dokumenttyp</span><select value={demoType} onChange={(event) => setDemoType(event.target.value as LetterType)}>{TYPE_OPTIONS}</select></label>
            )}
            <div className="editor-footer">
              <span>Vor dem Speichern prüfen Sie die erkannten Werte.</span>
              <div>
                <button className="cancel-action" onClick={onClose}>Abbrechen</button>
                <button className="primary" disabled={busy} onClick={analyzeLetter}><Sparkles size={16} /> {busy ? "Wird analysiert …" : "Schreiben analysieren"}</button>
              </div>
            </div>
          </>
        ) : (
          <>
            <div className="entity-match matched">
              <div><CheckCircle2 /></div>
              <span><small>DOKUMENTTYP · {review.letter.confidence} % SICHERHEIT</small><strong>{review.letter.type} erkannt</strong><p>{[review.letter.provider, review.fileName].filter(Boolean).join(" · ")}</p></span>
            </div>
            <ContractMatch
              contracts={contracts}
              contract={contract}
              chosenId={chosenId}
              onChoose={setChosenId}
              missingTitle="Kein passender Vertrag gefunden"
              text={
                contract
                  ? `Das Schreiben wird bei Vertrag ${contract.number} gespeichert: ${contract.site} · Zähler ${contract.meter}`
                  : "Zählernummer und Lieferadresse passen zu keinem Vertrag eindeutig. Bitte den Vertrag selbst wählen."
              }
            />
            <div className="ai-extracted-grid letter-changes">
              <label><span>Dokumenttyp</span><select value={review.type} onChange={(event) => changeType(event.target.value as LetterType)}>{TYPE_OPTIONS}</select></label>
              <label><span>Gültig ab</span><input value={review.effectiveFrom} onChange={(event) => setReview({ ...review, effectiveFrom: event.target.value })} /></label>
              {canDirectEdit && LETTER_FIELDS.map(({ key, label }) => (
                <label key={key} className={changedFields.some((field) => field.key === key) ? "changed" : ""}>
                  <span>{label}</span>
                  <input value={review.changes[key]} placeholder="Bleibt unverändert" onChange={(event) => setReview({ ...review, changes: { ...review.changes, [key]: event.target.value } })} />
                  {contract && <small>Bisher: {contract[key] || "leer"}</small>}
                </label>
              ))}
            </div>
            {!canDirectEdit && <p className="reading-note">Ihre Rolle darf Verträge nicht ändern. Das Schreiben wird beim Vertrag gespeichert, die Vertragswerte bleiben gleich.</p>}
            <div className="editor-footer">
              <span>{writesContract ? "Die orange markierten Werte ersetzen die bisherigen im Vertrag." : "Der Vertrag bleibt unverändert, nur das Schreiben wird gespeichert."}</span>
              <div>
                <button className="cancel-action" onClick={() => setReview(null)}>Zurück</button>
                <button className="primary" disabled={!contract || busy} onClick={saveLetter}><CheckCircle2 size={16} /> {writesContract ? "In Vertrag übernehmen" : "Schreiben speichern"}</button>
              </div>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
