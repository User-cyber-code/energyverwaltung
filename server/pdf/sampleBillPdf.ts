/** Draws the sample bill of the demo, clearly marked as such, so sending a bill can be tried without a real one. */
import { PDFDocument, StandardFonts } from "pdf-lib";

/** Returns the sample bill as PDF. */
export async function drawSampleBill(bill: { title: string; site: string; meter: string; consumption: string; amount: string; date: string }): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  const [regular, bold] = [await pdf.embedFont(StandardFonts.Helvetica), await pdf.embedFont(StandardFonts.HelveticaBold)];
  const page = pdf.addPage([595, 842]);
  page.drawText(bill.title, { x: 64, y: 750, size: 22, font: bold });
  page.drawText("Beispieldokument der Demo, keine echte Rechnung", { x: 64, y: 726, size: 11, font: regular });
  const rows = [["Objekt", bill.site], ["Zähler", bill.meter], ["Verbrauch", bill.consumption], ["Rechnungsdatum", bill.date], ["Betrag", bill.amount]];
  rows.forEach(([label, value], index) => {
    const y = 670 - index * 26;
    page.drawText(label, { x: 64, y, size: 11, font: regular });
    page.drawText(value, { x: 220, y, size: 11, font: bold });
  });
  return pdf.save();
}
