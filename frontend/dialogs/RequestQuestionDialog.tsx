/** LORE asks the customer something about a request; the customer sees the text with the request. */
import { useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { ChangeRequestDTO } from "@/shared/domain";

/** LORE writes a question about a request to the customer. */
export function RequestQuestionDialog({ request, onClose, onSubmit }: { request: ChangeRequestDTO; onClose: () => void; onSubmit: (question: string) => void }) {
  const [question, setQuestion] = useState(request.question);
  return (
    <Dialog open onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="request-dialog">
        <DialogHeader>
          <DialogTitle>Rückfrage an den Kunden</DialogTitle>
          <DialogDescription>{request.number} · {request.field}</DialogDescription>
        </DialogHeader>
        <div className="edit-form request-form">
          <label className="form-wide"><span>Was fehlt oder ist unklar?</span><textarea autoFocus value={question} onChange={(event) => setQuestion(event.target.value)} /></label>
        </div>
        <div className="editor-footer"><span /><div><button className="cancel-action" onClick={onClose}>Abbrechen</button><button className="primary" disabled={!question.trim()} onClick={() => onSubmit(question)}>Rückfrage senden</button></div></div>
      </DialogContent>
    </Dialog>
  );
}
