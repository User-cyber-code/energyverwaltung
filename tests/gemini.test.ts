/** Gemini adapter: request format, answer check and error messages (Google itself is replaced). */
import { afterEach, describe, expect, it, vi } from "vitest";
import { ClaudeDocumentAnalyzer } from "@/server/ai/ClaudeDocumentAnalyzer";
import { createDocumentAnalyzer } from "@/server/ai/createDocumentAnalyzer";
import { GeminiDocumentAnalyzer } from "@/server/ai/GeminiDocumentAnalyzer";
import { UnavailableDocumentAnalyzer } from "@/server/ai/UnavailableDocumentAnalyzer";
import { TEST_CONFIG } from "./helpers";

const PHOTO = { name: "z.jpg", mediaType: "image/jpeg", bytes: new Uint8Array([1, 2, 3]) };
const READING = { meterNumbers: ["1ABC"], reading: 67030.7, unit: "kWh", register: "", energy: "Strom", model: "Ferraris", confidence: 97 };
const analyzer = createDocumentAnalyzer({ ...TEST_CONFIG, demoMode: false, geminiApiKey: "test-key" });

/** Answers the next request like Google would. */
function google(body: unknown, status = 200) {
  const mock = vi.fn<(url: string, init: RequestInit) => Promise<Response>>(async () => new Response(JSON.stringify(body), { status }));
  vi.stubGlobal("fetch", mock);
  return mock;
}
const says = (text: string) => ({ candidates: [{ content: { parts: [{ text: "denkt", thought: true }, { text }] } }] });

describe("GeminiDocumentAnalyzer", () => {
  afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

  it("is chosen only without an Anthropic key", () => {
    expect(analyzer).toBeInstanceOf(GeminiDocumentAnalyzer);
    expect(createDocumentAnalyzer({ ...TEST_CONFIG, geminiApiKey: "a", anthropicApiKey: "b" })).toBeInstanceOf(ClaudeDocumentAnalyzer);
    expect(createDocumentAnalyzer({ ...TEST_CONFIG, demoMode: false })).toBeInstanceOf(UnavailableDocumentAnalyzer);
  });

  it("sends the photo with the schema, the key only in the header", async () => {
    const mock = google(says(JSON.stringify(READING)));
    expect(await analyzer.analyzeMeterPhoto(PHOTO)).toEqual(READING);
    const [url, init] = mock.mock.calls[0];
    expect(url).toBe("https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent");
    expect(init.headers).toMatchObject({ "x-goog-api-key": "test-key" });
    const body = JSON.parse(String(init.body));
    expect(body.contents[0].parts[0]).toEqual({ inlineData: { mimeType: "image/jpeg", data: "AQID" } });
    expect(body.generationConfig.responseJsonSchema.required).toContain("reading");
  });

  it("never takes the supplier for the customer of a bill", async () => {
    const bill = { companyName: "Musterstrom GmbH", email: "", site: "", address: "", meter: "1", malo: "", provider: "Musterstrom GmbH", type: "Strom", invoiceDate: "", amount: "", consumption: "", reading: "", readingDate: "", readingKind: "geschaetzt", period: "" };
    google(says(JSON.stringify(bill)));
    expect(await analyzer.analyzeInvoice({ file: PHOTO, scenario: "new" })).toMatchObject({ companyName: "", provider: "Musterstrom GmbH", readingKind: "geschaetzt" });
  });

  it("refuses blocked, cut-off or wrongly shaped answers instead of guessing", async () => {
    for (const answer of [{ promptFeedback: { blockReason: "OTHER" } }, says('{"meterNumbers":["1A'), says('{"reading":"viel"}')]) {
      google(answer);
      await expect(analyzer.analyzeMeterPhoto(PHOTO)).rejects.toThrow("konnte nicht automatisch gelesen werden");
    }
  });

  it("tries again while Google is busy, then says so", async () => {
    vi.useFakeTimers();
    vi.spyOn(console, "error").mockImplementation(() => {});
    const mock = google(says(JSON.stringify(READING)));
    mock.mockResolvedValueOnce(new Response("{}", { status: 503 }));
    const read = analyzer.analyzeMeterPhoto(PHOTO);
    await vi.runAllTimersAsync();
    expect(await read).toEqual(READING);
    expect(mock).toHaveBeenCalledTimes(2);

    const busy = google({}, 503);
    const refused = expect(analyzer.analyzeMeterPhoto(PHOTO)).rejects.toThrow("gerade nicht verfügbar");
    await vi.runAllTimersAsync();
    await refused;
    expect(busy).toHaveBeenCalledTimes(3);
    vi.useRealTimers();
  });

  it("explains a wrong key and a used-up quota", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    google({}, 401);
    await expect(analyzer.analyzeMeterPhoto(PHOTO)).rejects.toThrow("Schlüssel wird nicht akzeptiert");
    google({}, 429);
    await expect(analyzer.analyzeMeterPhoto(PHOTO)).rejects.toThrow("Kontingent");
  });
});
