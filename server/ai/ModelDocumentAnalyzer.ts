/**
 * Document recognition with a language model, independent of the provider:
 * what is asked (instructions) and which fields must come back (Zod schemas).
 * A subclass only sends the request to its provider (Claude or Gemini).
 */
import { z } from "zod";
import type { ExtractedBillReadings, ExtractedInvoice, ExtractedLetter, ExtractedMeterPhoto } from "@/shared/domain";
import { LETTER_TYPES, READING_KINDS } from "@/shared/domain";
import { normalizeKey } from "@/shared/text";
import type { DocumentAnalyzer, InvoiceAnalysisRequest, LetterAnalysisRequest, UploadedDocument } from "./DocumentAnalyzer";

/** How suppliers print the "Ableseart"; the letters differ, so the bill's own legend decides. */
const readingKind = (which: string, extra = "") =>
  z.enum(READING_KINDS).describe(
    `Ableseart ${which}. Suche im ganzen Dokument: neben oder unter dem Zählerstand, in der Zählertabelle, in Fußnoten und in der Legende. ` +
      "Buchstaben und Zeichen bedeuten bei jedem Versorger etwas anderes: Entscheidend ist die Legende dieses Dokuments. " +
      "Ein Zeichen wie * gilt nur für den Wert, an dem es steht. " +
      "Nur wenn es keine Legende gibt: A = kunde, B = netzbetreiber, C = berechnet, D = vorjahr, E = geschaetzt. " +
      "geschaetzt = geschätzt, Schätzung, Schätzwert, maschinell geschätzt; " +
      "berechnet = rechnerisch ermittelt, berechnet, hochgerechnet, Ersatzwert; " +
      "kunde = Kundenablesung, Selbstablesung, vom Kunden mitgeteilt; " +
      "netzbetreiber = abgelesen durch Netzbetreiber, Messstellenbetreiber, Versorger, Fernauslesung; " +
      `vorjahr = aus der Vorjahresrechnung übernommen; ${extra}` +
      "unbekannt = nur wenn das Dokument dazu wirklich nichts sagt",
  );

const invoiceDate = z.string().describe("Rechnungsdatum (Datum des Schreibens) TT.MM.JJJJ, leer wenn nicht angegeben");

const InvoiceSchema = z.object({
  invoiceDate,
  companyName: z.string().describe("Rechnungsempfänger (Kunde: Person oder Gesellschaft aus dem Adressfeld). NIE der Energieversorger bzw. Rechnungssteller; leer, wenn kein Kunde genannt ist"),
  email: z.string().describe("E-Mail-Adresse des Rechnungsempfängers (Kunde). NIE die Adresse des Versorgers oder seines Kundenservice; im Zweifel leer"),
  site: z.string().describe("Objekt- bzw. Standortbezeichnung"),
  address: z.string().describe("Lieferadresse (Straße Hausnummer, Ort)"),
  meter: z.string().describe("Zählernummer"),
  malo: z.string().describe("Marktlokations-ID (MaLo), leer wenn nicht angegeben"),
  provider: z.string().describe("Energieversorger / Rechnungssteller"),
  type: z.enum(["Strom", "Gas", "Wärmepumpe", "Allgemeinstrom"]),
  amount: z.string().describe('Rechnungsbetrag brutto, deutsches Format, z. B. "18.742,60 €"'),
  consumption: z
    .string()
    .describe('Verbrauch im Abrechnungszeitraum, z. B. "62.480 kWh". NIE der Zählerstand; leer, wenn kein Verbrauch angegeben ist'),
  reading: z
    .string()
    .describe('Abgelesener Zählerstand mit Einheit, z. B. "63.438,1 kWh" (bei mehreren der neueste); leer, wenn keiner angegeben ist'),
  readingDate: z.string().describe("Ablesedatum dieses Zählerstands TT.MM.JJJJ, leer wenn nicht angegeben"),
  readingKind: readingKind("genau dieses Zählerstands", "foto = das Dokument ist nur ein Foto des Zählers, keine Rechnung; "),
  period: z.string().describe('Abrechnungszeitraum, z. B. "01.01.2025 – 31.12.2025"'),
});

const LetterSchema = z.object({
  type: z.enum(LETTER_TYPES),
  confidence: z.number().describe("Sicherheit der Erkennung in Prozent (0–100)"),
  company: z.string().describe("Empfänger des Schreibens (Kunde), NIE der Versorger; leer, wenn nicht genannt"),
  site: z.string().describe("Objekt / Standort"),
  address: z.string().describe("Lieferadresse bzw. Verbrauchsstelle (Straße Hausnummer, Ort). NIE die Adresse des Versorgers"),
  meter: z.string().describe("Zählernummer; bei einem Zählerwechsel die ALTE"),
  newMeter: z.string().describe("Nur bei Zählerwechsel: die NEUE Zählernummer, sonst leer"),
  malo: z.string().describe("Marktlokations-ID (MaLo), leer wenn nicht angegeben"),
  energy: z.string().describe('"Strom", "Gas", "Wärmepumpe" oder "Allgemeinstrom"; leer, wenn nicht erkennbar'),
  provider: z.string().describe("Versorger"),
  effectiveFrom: z.string().describe("Wirksamkeitsdatum TT.MM.JJJJ, leer wenn nicht zutreffend"),
  newWorkPrice: z.string().describe('Neuer Arbeitspreis brutto, z. B. "29,84 ct/kWh". NIE der bisherige; leer wenn nicht zutreffend'),
  newBasePrice: z.string().describe('Neuer Grundpreis brutto mit Zeitraum, z. B. "17,90 € / Monat" oder "214,80 € / Jahr". NIE der bisherige; leer wenn nicht zutreffend'),
  newInstalment: z.string().describe('Neuer Abschlag mit Zeitraum, z. B. "142,00 € / Monat", leer wenn nicht genannt'),
  contractStart: z.string().describe("Vertrags- bzw. Lieferbeginn TT.MM.JJJJ, leer wenn nicht genannt"),
  contractEnd: z.string().describe("Vertrags- bzw. Lieferende TT.MM.JJJJ, leer wenn nicht genannt"),
  noticeDate: z.string().describe("Letzter Tag für die ordentliche Kündigung, TT.MM.JJJJ. NIE die Frist eines Sonderkündigungsrechts; leer, wenn nicht genannt"),
});

const MeterPhotoSchema = z.object({
  meterNumbers: z
    .array(z.string())
    .describe(
      "Alle Nummern, die den Zähler identifizieren, genau wie aufgedruckt: Zählernummer (z. B. 1LGZ0012345678), " +
        "Nr. des Typenschilds, Eigentumsnummer des Netzbetreibers/Messstellenbetreibers (Barcode-Aufkleber). " +
        "Nicht: Baujahr, Spannung, Public Key, Server-ID.",
    ),
  reading: z
    .number()
    .describe(
      "Zählerstand als Zahl. Digitalzähler: Wert des Registers 1.8.0 (Bezug). " +
        "Analoge Walzenzählwerke: die rot umrandete letzte Walze ist die Nachkommastelle (06703 0|7 → 67030.7).",
    ),
  unit: z.enum(["kWh", "m³"]),
  register: z.string().describe('OBIS-Register neben dem Wert, z. B. "1.8.0"; leer bei analogen Zählern'),
  energy: z.enum(["Strom", "Gas"]),
  model: z.string().describe('Hersteller, Typ und Bauart, z. B. "Landis+Gyr E320 (digital)"'),
  confidence: z.number().describe("Sicherheit, dass alle Ziffern des Zählerstands richtig gelesen sind (0–100)"),
});

const BillReadingsSchema = z.object({
  invoiceDate,
  meterNumber: z.string().describe("Zählernummer"),
  malo: z.string().describe("Marktlokations-ID, leer wenn nicht angegeben"),
  provider: z.string().describe("Rechnungssteller / Lieferant"),
  period: z.string().describe('Abrechnungszeitraum, z. B. "06.12.2025 – 21.10.2026"'),
  amount: z.string().describe('Rechnungsbetrag bzw. Zahlbetrag brutto, z. B. "845,20 €"'),
  consumption: z.string().describe('Abgerechneter Verbrauch gesamt, z. B. "7.700 kWh"'),
  readings: z
    .array(
      z.object({
        date: z.string().describe("Datum TT.MM.JJJJ"),
        value: z.number().describe("Zählerstand als Zahl (Tausenderpunkte entfernen: 10.116 → 10116)"),
        register: z.string().describe('Registercode, z. B. "1.8.0", leer wenn nicht angegeben'),
        kind: readingKind("dieses Zählerstands"),
        usedForBilling: z.boolean().describe("Für die Rechnungslegung verwendet (Haken) = true, Strich = false"),
      }),
    )
    .describe(
      "Jeder einzelne Zählerstand der Rechnung, v. a. aus der Tabelle der zugrunde liegenden Zählerstände.",
    ),
});

export const SYSTEM_PROMPT = `Du bist die Dokumentenerkennung eines deutschen Energiemanagement-Portals.
Du liest Energieabrechnungen und Versorgerschreiben (Strom, Gas, Wärmepumpe) und überträgst die Werte exakt so, wie sie im Dokument stehen.
Erfinde keine Werte: Ist ein Feld im Dokument nicht vorhanden, gib einen leeren String zurück.
Verwende deutsche Zahlen- und Datumsformate.`;

/** Shown when the model declines or returns something unusable. */
export const UNREADABLE = "Das Dokument konnte nicht automatisch gelesen werden. Bitte Werte manuell prüfen.";

export abstract class ModelDocumentAnalyzer implements DocumentAnalyzer {
  constructor(private readonly fallback: DocumentAnalyzer) {}

  /** Sends the files (pages) with the instruction and returns the result in the shape of the schema. */
  protected abstract extract<T>(files: UploadedDocument[], instruction: string, schema: z.ZodType<T>): Promise<T>;

  /** Reads an annual bill; without a file the fallback answers. */
  async analyzeInvoice(request: InvoiceAnalysisRequest): Promise<ExtractedInvoice> {
    if (!request.file) return this.fallback.analyzeInvoice(request);
    const data = await this.extract(
      [request.file],
      "Lies diese Jahresabrechnung und extrahiere die Felder. Unterscheide genau: Der Zählerstand ist die Zahl auf dem Zähler, " +
        "der Verbrauch ist die Differenz zweier Zählerstände. Prüfe besonders sorgfältig, ob der Zählerstand abgelesen oder geschätzt wurde. " +
        "Ist das Bild nur ein Foto eines Zählers, gehört die Zahl in den " +
        "Zählerstand und der Verbrauch bleibt leer. Bei Walzenzählwerken ist die rot umrandete letzte Walze die Nachkommastelle.",
      InvoiceSchema,
    );
    // Without a customer on the bill the model sometimes names the supplier instead.
    return normalizeKey(data.companyName) === normalizeKey(data.provider) ? { ...data, companyName: "" } : data;
  }

  /** Classifies a supplier letter; without a file the fallback answers. */
  async analyzeLetter(request: LetterAnalysisRequest): Promise<ExtractedLetter> {
    if (!request.file) return this.fallback.analyzeLetter(request);
    return this.extract(
      [request.file],
      `Bestimme den Dokumenttyp dieses Versorgerschreibens (${LETTER_TYPES.join(", ")}) und extrahiere die Felder.`,
      LetterSchema,
    );
  }

  /** Reads meter number(s) and the current reading from a photo. */
  async analyzeMeterPhoto(photo: UploadedDocument): Promise<ExtractedMeterPhoto> {
    return this.extract(
      [photo],
      "Das ist ein Foto eines Strom- oder Gaszählers. Lies die Zählernummer(n) und den aktuellen Zählerstand ab. " +
        "Ist eine Ziffer nicht sicher lesbar, senke die confidence.",
      MeterPhotoSchema,
    );
  }

  /** Reads the listed readings of a bill (PDF or photos of its pages, in order). */
  async analyzeBillReadings(pages: UploadedDocument[]): Promise<ExtractedBillReadings> {
    return this.extract(
      pages,
      "Das ist eine Energieabrechnung (ggf. mehrere Seiten). Extrahiere Zähler, Zeitraum, Betrag und alle Zählerstände " +
        "mit Ableseart und ob sie für die Rechnung verwendet wurden.",
      BillReadingsSchema,
    );
  }
}
