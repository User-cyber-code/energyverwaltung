/**
 * Deterministic analyzer used when no ANTHROPIC_API_KEY is configured (and in
 * tests). Returns the same results the original demo showed; meter photos and
 * bills return the values of the invented samples in tests/fixtures/samples/.
 */
import type {
  ExtractedBillReadings,
  ExtractedInvoice,
  ExtractedLetter,
  ExtractedMeterPhoto,
  InvoiceScenario,
} from "@/shared/domain";
import type { DocumentAnalyzer, InvoiceAnalysisRequest, LetterAnalysisRequest, UploadedDocument } from "./DocumentAnalyzer";
import { readSampleMeterPhoto } from "./sampleMeterPhoto";

const INVOICE_FIXTURES: Record<InvoiceScenario, ExtractedInvoice> = {
  existing: {
    companyName: "Muster Immobilien GmbH",
    email: "abrechnung@muster-immobilien.de",
    site: "Wohnpark Elbufer",
    address: "Elbchaussee 16, Hamburg",
    meter: "DE000778245119",
    malo: "DE0007782451190000000000000911427",
    provider: "E.ON",
    type: "Strom",
    invoiceDate: "20.01.2026",
    amount: "18.742,60 €",
    consumption: "62.480 kWh",
    reading: "318.940 kWh",
    readingDate: "31.12.2025",
    readingKind: "netzbetreiber",
    period: "01.01.2025 – 31.12.2025",
  },
  new: {
    companyName: "Nordstern Hotelbetrieb GmbH",
    email: "buchhaltung@nordstern-hotel.de",
    site: "Hotel Nordstern Bremen",
    address: "Contrescarpe 91, Bremen",
    meter: "DE000994410287",
    malo: "DE0009944102870000000000000748210",
    provider: "Vattenfall",
    type: "Strom",
    invoiceDate: "20.01.2026",
    amount: "42.118,35 €",
    consumption: "148.900 kWh",
    reading: "702.615 kWh",
    readingDate: "31.12.2025",
    readingKind: "netzbetreiber",
    period: "01.01.2025 – 31.12.2025",
  },
};

/** Values on the two sample meter photos (tests/fixtures/samples/zaehler-*.jpg). */
export const SAMPLE_METER_PHOTOS = {
  /** Digital Landis+Gyr E320, register 1.8.0 shows 010092 kWh. */
  digital: {
    meterNumbers: ["1LGZ0012345678"],
    reading: 10092,
    unit: "kWh",
    register: "1.8.0",
    energy: "Strom",
    model: "Landis+Gyr E320 (digital, Zweirichtungszähler)",
    confidence: 97,
  },
  /** Analog DZG Ferraris meter from 1984: 06703 0,7 kWh (last digit red = tenths). */
  analog: {
    meterNumbers: ["5912345", "1016800005912345"],
    reading: 67030.7,
    unit: "kWh",
    register: "",
    energy: "Strom",
    model: "DZG DV616U Drehstromzähler (analog)",
    confidence: 93,
  },
} as const satisfies Record<string, ExtractedMeterPhoto>;

/** Values of the sample final bill (tests/fixtures/samples/schlussrechnung-seite-*.jpg). */
export const SAMPLE_BILL: ExtractedBillReadings = {
  meterNumber: "1LGZ0012345678",
  malo: "50012345678",
  provider: "EVD EnergieVersorgung Deutschland GmbH",
  invoiceDate: "",
  period: "06.12.2025 – 21.10.2026",
  amount: "845,20 €",
  consumption: "7.700 kWh",
  readings: [
    { date: "05.12.2025", value: 2434, register: "1.8.0", kind: "vorjahr", usedForBilling: true },
    { date: "20.12.2025", value: 2877, register: "1.8.0", kind: "kunde", usedForBilling: false },
    { date: "31.12.2025", value: 3154, register: "1.8.0", kind: "netzbetreiber", usedForBilling: true },
    { date: "21.10.2026", value: 10116, register: "1.8.0", kind: "netzbetreiber", usedForBilling: true },
  ],
};

export class DemoDocumentAnalyzer implements DocumentAnalyzer {
  /** Returns the fixture of the selected demo scenario. */
  async analyzeInvoice(request: InvoiceAnalysisRequest): Promise<ExtractedInvoice> {
    return { ...INVOICE_FIXTURES[request.scenario] };
  }

  /** Returns the demo price-adjustment result labelled with the declared type. */
  async analyzeLetter(request: LetterAnalysisRequest): Promise<ExtractedLetter> {
    return {
      type: request.declaredType,
      confidence: 97,
      company: "Muster Immobilien GmbH",
      site: "Wohnpark Elbufer",
      address: "Elbchaussee 12, Hamburg",
      meter: "DE000145782933",
      newMeter: "DE000145782999",
      malo: "",
      energy: "Strom",
      provider: "LichtBlick",
      effectiveFrom: "01.01.2027",
      newWorkPrice: "29,84 ct/kWh",
      newBasePrice: "17,90 € / Monat",
      newInstalment: "",
      contractStart: "",
      contractEnd: "",
      noticeDate: "",
    };
  }

  /**
   * Without AI the photo cannot really be read: file names containing
   * "analog"/"ferraris" return the analog sample, everything else the digital one.
   */
  async analyzeMeterPhoto(photo: UploadedDocument): Promise<ExtractedMeterPhoto> {
    const drawn = readSampleMeterPhoto(photo.name);
    if (drawn) return { ...SAMPLE_METER_PHOTOS.digital, meterNumbers: [drawn.meter], reading: drawn.reading };
    const sample = /analog|ferraris/i.test(photo.name) ? SAMPLE_METER_PHOTOS.analog : SAMPLE_METER_PHOTOS.digital;
    return { ...sample, meterNumbers: [...sample.meterNumbers] };
  }

  /** Returns the sample final bill. */
  async analyzeBillReadings(): Promise<ExtractedBillReadings> {
    return { ...SAMPLE_BILL, readings: SAMPLE_BILL.readings.map((reading) => ({ ...reading })) };
  }
}

/** Demo file names used when the user analyses without selecting a file. */
export const DEMO_FILE_NAMES = {
  invoice: {
    existing: "Jahresabrechnung_Wohnpark_2025.pdf",
    new: "Jahresabrechnung_Hotel_Nordstern_2025.pdf",
  } satisfies Record<InvoiceScenario, string>,
  letter: "Preisanpassung_LichtBlick_2027.pdf",
};
