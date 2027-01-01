/** Draws the signed power of attorney as one A4 page. */
import { PDFDocument, StandardFonts, rgb, type PDFFont } from "pdf-lib";
import { POWER_OF_ATTORNEY } from "@/shared/powerOfAttorney";

export type PowerOfAttorneyData = {
  company: string;
  site: string;
  address: string;
  /** Meters at the site: "Strom, Zähler DE000…". */
  meters: string[];
  signerName: string;
  signerRole: string;
  /** "29.12.2026, 10:15" */
  signedAt: string;
  /** PNG drawn on the screen. */
  signature: Uint8Array;
};

const PAGE = { width: 595, height: 842, margin: 64 };
const INK = rgb(0.06, 0.11, 0.16);
const MAX_METERS = 24;

/** Returns the signed power of attorney as PDF. */
export async function drawPowerOfAttorney(data: PowerOfAttorneyData): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.setTitle(`Vollmacht ${data.site}`);
  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const signature = await pdf.embedPng(data.signature);
  const page = pdf.addPage([PAGE.width, PAGE.height]);
  let y = PAGE.height - PAGE.margin;

  /** Writes one paragraph and moves down. */
  const write = (text: string, font: PDFFont = regular, size = 11, gap = 6) => {
    for (const line of wrap(printable(text, font), font, size, PAGE.width - 2 * PAGE.margin)) {
      y -= size * 1.35;
      page.drawText(line, { x: PAGE.margin, y, size, font, color: INK });
    }
    y -= gap;
  };

  write("Vollmacht", bold, 24, 14);
  write(data.company, bold, 12);
  write(POWER_OF_ATTORNEY.intro, regular, 11, 12);
  write(data.site, bold, 12, 2);
  if (data.address && data.address !== data.site) write(data.address);
  const shown = data.meters.slice(0, MAX_METERS);
  for (const meter of shown) write(meter, regular, 10, 1);
  if (data.meters.length > shown.length) write(`und ${data.meters.length - shown.length} weitere Zählpunkte an diesem Objekt`, regular, 10, 1);
  y -= 12;
  write(POWER_OF_ATTORNEY.scopeTitle, bold);
  for (const right of POWER_OF_ATTORNEY.scope) write(`-  ${right}`, regular, 11, 2);
  y -= 8;
  write(POWER_OF_ATTORNEY.limits);
  y -= 12;

  const size = signature.scaleToFit(220, 80);
  y -= size.height;
  page.drawImage(signature, { x: PAGE.margin, y, ...size });
  y -= 6;
  page.drawLine({ start: { x: PAGE.margin, y }, end: { x: PAGE.margin + 240, y }, thickness: 0.8, color: INK });
  write(`${data.signerName}, ${data.signerRole}`, bold, 11, 2);
  write(`Digital unterschrieben im LORE Energieportal am ${data.signedAt} Uhr`, regular, 9);
  return pdf.save();
}

/** The built-in PDF font knows only Western European letters; others become "?". */
function printable(text: string, font: PDFFont): string {
  const known = new Set(font.getCharacterSet());
  return [...text.normalize("NFC").replace(/\s+/g, " ")].map((char) => (known.has(char.codePointAt(0)!) ? char : "?")).join("");
}

/** Breaks a text into lines that fit the width. */
function wrap(text: string, font: PDFFont, size: number, width: number): string[] {
  const lines: string[] = [];
  let line = "";
  for (const word of text.split(" ")) {
    const longer = line ? `${line} ${word}` : word;
    if (line && font.widthOfTextAtSize(longer, size) > width) {
      lines.push(line);
      line = word;
    } else line = longer;
  }
  return [...lines, line];
}
