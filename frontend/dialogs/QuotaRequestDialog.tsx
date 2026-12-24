/** "Mehr Zählpunkte anfragen": the customer asks LORE for additional (paid) meters. */
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { MeterQuotaDTO, QuotaRequestDTO } from "@/shared/domain";
import { QuotaRequestForm } from "../components/MeterQuota";

export function QuotaRequestDialog({
  quota,
  pending,
  onRequest,
  onClose,
}: {
  quota: MeterQuotaDTO;
  pending: QuotaRequestDTO | undefined;
  onRequest: (extraMeters: number, message: string) => Promise<boolean>;
  onClose: () => void;
}) {
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="ai-invoice-dialog reading-dialog">
        <DialogHeader>
          <div className="dialog-kicker">IHR PAKET · ZÄHLPUNKTE</div>
          <DialogTitle>Mehr Zählpunkte anfragen</DialogTitle>
          <DialogDescription>LORE prüft Ihre Anfrage und gibt die zusätzlichen Zählpunkte frei. Sie werden hier im Portal benachrichtigt.</DialogDescription>
        </DialogHeader>
        <QuotaRequestForm quota={quota} pending={pending} onRequest={onRequest} />
        <div className="editor-footer">
          <span />
          <div><button className="cancel-action" onClick={onClose}>Schließen</button></div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
