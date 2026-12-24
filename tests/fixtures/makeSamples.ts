/**
 * Draws the invented sample pictures in tests/fixtures/samples (meter photos and
 * bill pages) – no real customer data. Run: npx tsx tests/fixtures/makeSamples.ts
 */
import path from "node:path";
import sharp from "sharp";

const DIR = path.join(import.meta.dirname, "samples");
const text = (x: number, y: number, size: number, value: string) => `<text x="${x}" y="${y}" font-size="${size}" font-family="Arial">${value}</text>`;

/** Saves a drawing as a JPEG with the slight noise of a camera picture. */
async function save(name: string, width: number, height: number, drawing: string) {
  const grain = await sharp({ create: { width, height, channels: 3, background: "#808080", noise: { type: "gaussian", mean: 128, sigma: 14 } } }).blur(0.8).png().toBuffer();
  const svg = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">${drawing}</svg>`);
  const picture = await sharp(svg).flatten({ background: "#ffffff" }).png().toBuffer();
  await sharp(picture).composite([{ input: grain, blend: "soft-light" }]).jpeg({ quality: 92 }).toFile(path.join(DIR, name));
}

const meter = (title: string, value: string, number: string, display: string) =>
  `<rect width="900" height="1200" fill="#77736b"/><rect x="110" y="140" width="680" height="900" rx="30" fill="#e4e2da"/>${text(170, 230, 38, title)}<rect x="170" y="300" width="560" height="190" fill="${display}"/>${text(200, 425, 92, value)}${text(640, 540, 36, "kWh")}${text(170, 680, 40, `Nr. ${number}`)}${text(170, 780, 34, "MUSTER – kein echter Zähler")}`;

async function main() {
  await save("zaehler-digital-landisgyr.jpg", 900, 1200, meter("Landis+Gyr E320 · 1.8.0", "010092", "1LGZ0012345678", "#b9c9a8"));
  await save("zaehler-analog-ferraris.jpg", 900, 1200, meter("Drehstromzähler (analog)", "06703 0,7", "5.912.345", "#f7f5ee"));
  const lines = ["Zähler 1LGZ0012345678 · Marktlokation 50012345678", "Zeitraum 06.12.2025 – 21.10.2026 · Betrag 845,20 €", "05.12.2025   2.434 kWh   D", "20.12.2025   2.877 kWh   A (nicht abgerechnet)", "31.12.2025   3.154 kWh   B", "21.10.2026   10.116 kWh   B"];
  for (let page = 1; page <= 5; page++) {
    await save(`schlussrechnung-seite-${page}.jpg`, 900, 1270, `${text(70, 120, 40, "Schlussrechnung (Muster)")}${text(700, 120, 26, `Seite ${page}/5`)}${lines.map((line, i) => text(70, 260 + i * 70, 28, line)).join("")}`);
  }
}
main();
