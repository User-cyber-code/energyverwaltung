/** Rules for the code itself: comments, no copied blocks, no secrets, complete diagrams. */
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { getTableConfig, PgTable } from "drizzle-orm/pg-core";
import { describe, expect, it } from "vitest";
import * as schema from "@/server/db/schema";
import { DIAGRAMS_FILE, withCurrentDiagrams } from "@/scripts/diagrams";
import { functionsOf, repeatedBlocks, sourceFiles } from "./support/sourceCode";

const files = sourceFiles();

/** Shapes of real keys: Google, Anthropic, Resend, GitHub, Meta, private keys and database addresses with a password. */
const SECRETS = [
  /AIza[\w-]{30,}/,
  /\bAQ\.[\w-]{30,}/,
  /sk-ant-[\w-]{20,}/,
  /\bre_[A-Za-z0-9]{8,}_[A-Za-z0-9]{16,}/,
  /\bgh[pousr]_[A-Za-z0-9]{30,}/,
  /\bEAA[A-Za-z0-9]{60,}/,
  /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
  /postgres(ql)?:\/\/(?!postgres:check@localhost)[^\s:<"'`]+:[^\s@<"'`]+@/,
];

describe("code quality", () => {
  it("has a comment directly above every function and method", () => {
    const functions = files.flatMap(functionsOf);
    expect(functions.length).toBeGreaterThan(600);
    expect(functions.filter((f) => !f.hasComment).map((f) => `${f.file}:${f.line} ${f.name}`)).toEqual([]);
  });

  it("contains no copied blocks of code", () => {
    expect(repeatedBlocks(files)).toEqual([]);
  });

  it("finds missing comments and copied blocks at all (check of the check)", () => {
    const block = ["const a = one();", "const b = two(a);", "const c = three(b);", "store(a, b, c);", "send(a, b);", "close(c);"].join("\n");
    const bad = { path: "x.ts", text: `/** File. */\n\nfunction first() {\n${block}\n}\n/** Has one. */\nfunction second() {\n${block}\n}\n` };
    expect(functionsOf(bad).map((f) => [f.name, f.hasComment])).toEqual([["first", false], ["second", true]]);
    expect(repeatedBlocks([bad])).toHaveLength(1);
  });

  it("stores no key, password or .env file in the repository", () => {
    const tracked = execFileSync("git", ["ls-files", "-z"], { encoding: "utf8" }).split("\0").filter(Boolean);
    expect(tracked.filter((file) => /(^|\/)\.env/.test(file))).toEqual([".env.example"]);
    // The fixture is a throw-away certificate made for the mail test; it protects nothing.
    const readable = tracked.filter((file) => file !== "tests/fixtures/tls.ts" && /\.(tsx?|m?js|json|ya?ml|md|sql|css|html|example)$/.test(file));
    const found = readable.filter((file) => SECRETS.some((secret) => secret.test(readFileSync(file, "utf8"))));
    expect(found).toEqual([]);
  });

  it("keeps secrets out of everything the browser loads", () => {
    for (const { path, text } of files) {
      if (!/^\s*["']use client["']/m.test(text) && !path.startsWith("frontend/")) continue;
      expect(text, path).not.toMatch(/process\.env|^import (?!type ).*server\/config\/env/m);
    }
  });

  it("has up-to-date class and database diagrams (npm run docs:diagrams)", () => {
    const stored = readFileSync(DIAGRAMS_FILE, "utf8").replaceAll("\r\n", "\n");
    expect(withCurrentDiagrams(stored)).toBe(stored);
    for (const name of ["AuthService", "WhatsAppService", "AttemptLimiter", "GeminiDocumentAnalyzer", "whatsapp_messages"]) expect(stored).toContain(name);
  });

  it("protects every table with row level security", () => {
    for (const table of Object.values(schema)) {
      if (table instanceof PgTable) expect(getTableConfig(table).enableRLS, getTableConfig(table).name).toBe(true);
    }
  });
});
