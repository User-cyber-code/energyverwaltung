/**
 * Draws a meter photo for the demo, so WhatsApp can be tried without a real
 * number. The file name carries what is on the picture; DemoDocumentAnalyzer
 * reads it from there.
 */
import sharp from "sharp";
import type { UploadedDocument } from "./DocumentAnalyzer";

const FILE_NAME = /^Zählerfoto ([A-Z0-9]+) (\d+)\.png$/;

/** Returns the picture of a meter showing `reading` as PNG. */
export async function drawSampleMeterPhoto(meter: string, reading: number): Promise<UploadedDocument> {
  const digits = String(reading).padStart(6, "0");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="900" height="900">
    <rect width="900" height="900" fill="#8d9591"/>
    <rect x="130" y="90" width="640" height="720" rx="36" fill="#f1f2ee"/>
    <rect x="190" y="170" width="520" height="190" rx="12" fill="#b9c4b0"/>
    <text x="450" y="300" font-family="monospace" font-size="104" text-anchor="middle" fill="#20261f">${digits}</text>
    <text x="700" y="345" font-family="sans-serif" font-size="30" text-anchor="end" fill="#20261f">kWh</text>
    <text x="450" y="460" font-family="sans-serif" font-size="34" text-anchor="middle" fill="#30363a">Drehstromzähler</text>
    <text x="450" y="560" font-family="monospace" font-size="42" text-anchor="middle" fill="#30363a">${meter}</text>
    <g fill="#30363a">${[..."1011010011101001011010110"].map((bar, i) => (bar === "1" ? `<rect x="${250 + i * 16}" y="610" width="9" height="90"/>` : "")).join("")}</g>
  </svg>`;
  return { name: `Zählerfoto ${meter} ${reading}.png`, mediaType: "image/png", bytes: await sharp(Buffer.from(svg)).png().toBuffer() };
}

/** Meter number and reading drawn on a sample photo, or null for any other file. */
export function readSampleMeterPhoto(fileName: string): { meter: string; reading: number } | null {
  const match = fileName.normalize("NFC").match(FILE_NAME);
  return match && { meter: match[1], reading: Number(match[2]) };
}
