/** AI recognition of supplier letters (price change, cancellation, meter swap …). */
import { useState } from "react";
import { CheckCircle2, FileText, LockKeyhole, Sparkles } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { showMessage } from "../components/Messages";
import { LETTER_TYPES, type ExtractedLetter } from "@/shared/domain";
import { portalApi } from "../api/portalApi";
import { Detail } from "../components/Detail";

/** Uploads a supplier letter, shows the recognised values and stores them. */
export function AiLetterDialog({
  onClose,
  onComplete,
}: {
  onClose: () => void;
  onComplete: (result: ExtractedLetter) => void;
}) {
  const [file, setFile] = useState<File | null>(null);
  const [type, setType] = useState<string>(LETTER_TYPES[0]);
  const [analysis, setAnalysis] = useState<{ fileName: string; result: ExtractedLetter } | null>(null);

  /** Sends the letter to the analyzer and shows the recognised values. */
  const analyze = async () => {
    try {
      setAnalysis(await portalApi.analyzeLetter(file, type));
    } catch (error) {
      showMessage(error instanceof Error ? error.message : "Analyse fehlgeschlagen.");
    }
  };

  const result = analysis?.result;
  return (
    <Dialog open onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="ai-letter-dialog">
        <DialogHeader><div className="dialog-kicker">KI-SCHREIBENERKENNUNG</div><DialogTitle>Versorgerschreiben automatisch hinterlegen</DialogTitle><DialogDescription>Preisanpassungen, Kündigungen, Vertragsbestätigungen und Zählerwechsel werden erkannt und dem richtigen Vertrag zugeordnet.</DialogDescription></DialogHeader>
        {!analysis || !result ? <>
          <label className="ai-dropzone"><FileText /><strong>{file?.name || "Schreiben auswählen"}</strong><span>PDF, JPG oder PNG · Dokumenttyp wird automatisch erkannt</span><input type="file" accept=".pdf,.jpg,.jpeg,.png" onChange={(event) => setFile(event.target.files?.[0] ?? null)} /></label>
          <label className="letter-type-select"><span>Dokumenttyp</span><select value={type} onChange={(event) => setType(event.target.value)}>{LETTER_TYPES.map((letterType) => <option key={letterType}>{letterType}</option>)}</select></label>
          <div className="editor-footer"><span>Die KI sucht automatisch nach Gesellschaft, Vertrag und Zählpunkt.</span><div><button className="cancel-action" onClick={onClose}>Abbrechen</button><button className="primary" onClick={analyze}><Sparkles size={16} /> Schreiben analysieren</button></div></div>
        </> : <>
          <div className="entity-match matched"><div><CheckCircle2 /></div><span><small>DOKUMENTTYP · {result.confidence} % SICHERHEIT</small><strong>{result.type} erkannt</strong><p>{analysis.fileName}</p></span><b>ERKANNT</b></div>
          <div className="letter-result-grid"><Detail label="Gesellschaft" value={result.company} /><Detail label="Objekt" value={result.site} /><Detail label="Zählpunkt" value={result.meter} /><Detail label="Versorger" value={result.provider} /><Detail label="Wirksam ab" value={result.effectiveFrom} /><Detail label="Neuer Arbeitspreis" value={result.newWorkPrice} /><Detail label="Neuer Grundpreis" value={result.newBasePrice} /><Detail label="KI-Aktion" value={result.action} /></div>
          <div className="request-notice"><LockKeyhole /><span><strong>Kontrollierte Übernahme</strong>Die erkannten Werte werden nicht still überschrieben, sondern als nachvollziehbare Änderung hinterlegt und zur Prüfung markiert.</span></div>
          <div className="editor-footer"><span>Originaldokument und erkannte Werte bleiben gemeinsam gespeichert.</span><div><button className="cancel-action" onClick={() => setAnalysis(null)}>Zurück</button><button className="primary" onClick={() => onComplete(result)}><CheckCircle2 size={16} /> Automatisch hinterlegen</button></div></div>
        </>}
      </DialogContent>
    </Dialog>
  );
}
