/**
 * Draws the class and database diagrams of docs/diagrams.md from the code
 * itself, so they can never be out of date (a test compares them).
 * Update the file with `npm run docs:diagrams`.
 */
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { getTableConfig, PgTable } from "drizzle-orm/pg-core";
import ts from "typescript";
import * as schema from "../server/db/schema";

export const DIAGRAMS_FILE = "docs/diagrams.md";

/** One readable diagram per area; a class belongs to the first area whose folder fits. */
const AREAS: { id: string; folders: string[]; only?: RegExp }[] = [
  { id: "portfolio", folders: ["server/services"], only: /^(Contract|Location|Invoice|MeterReading|ChangeRequest|QuotaRequest|AiDocument|PortalQuery)Service$/ },
  { id: "people", folders: ["server/services", "server/auth"], only: /^(Auth|Employee|Invitation|PasswordReset|Setup|Company|Demo)Service$|^AttemptLimiter$/ },
  { id: "communication", folders: ["server/services", "server/mail", "server/whatsapp"], only: /^(WhatsApp|Dispatch|PowerOfAttorney)Service$|Mailer$|Gateway$/ },
  { id: "basics", folders: ["server/ai", "server/core", "server/storage", "server/billing", "server/services"], only: /Analyzer$|Error$|^FileCompressor$|^PlanLimits$|^AuditLog$/ },
];

type Member = { name: string; text: string };
type ClassInfo = { name: string; folder: string; isInterface: boolean; parents: { name: string; isInterface: boolean }[]; members: Member[]; uses: string[] };

/** All TypeScript files below a folder in a fixed order. */
function filesBelow(folder: string): string[] {
  return readdirSync(folder, { withFileTypes: true })
    .sort((a, b) => (a.name < b.name ? -1 : 1))
    .flatMap((entry) => {
      const name = path.posix.join(folder, entry.name);
      if (entry.isDirectory()) return filesBelow(name);
      return name.endsWith(".ts") ? [name] : [];
    });
}

/** "Promise<LocationRow[]>" → "LocationRow[]"; types too long for a diagram are left out. */
function shortType(type: ts.TypeNode | undefined): string {
  const text = type?.getText().replace(/^Promise<(.*)>$/s, "$1") ?? "";
  return /^\w+(\[\])?$/.test(text) && text !== "void" ? ` ${text}` : "";
}

/** Sign used by UML: + for everybody, - for the class itself, # for sub-classes. */
function visibilityOf(node: ts.Node): string {
  const flags = ts.canHaveModifiers(node) ? (ts.getModifiers(node) ?? []).map((modifier) => modifier.kind) : [];
  if (flags.includes(ts.SyntaxKind.PrivateKeyword)) return "-";
  return flags.includes(ts.SyntaxKind.ProtectedKeyword) ? "#" : "+";
}

/** Names of all types mentioned in a constructor, i.e. the objects a class works with. */
function usedTypes(constructor: ts.ConstructorDeclaration | undefined): string[] {
  return constructor?.parameters.flatMap((parameter) => parameter.type?.getText().match(/\b[A-Z]\w+/g) ?? []) ?? [];
}

/** Reads the exported classes and interfaces of a file. */
function classesOf(file: string): ClassInfo[] {
  const source = ts.createSourceFile(file, readFileSync(file, "utf8"), ts.ScriptTarget.Latest, true);
  return source.statements.filter((node) => ts.isClassDeclaration(node) || ts.isInterfaceDeclaration(node)).map((node) => ({
    name: node.name!.text,
    folder: path.posix.dirname(file),
    isInterface: ts.isInterfaceDeclaration(node),
    parents: (node.heritageClauses ?? []).flatMap((clause) =>
      clause.types.map((type) => ({ name: type.expression.getText(), isInterface: clause.token === ts.SyntaxKind.ImplementsKeyword })),
    ),
    members: [...node.members].flatMap((member) => {
      if (!(ts.isMethodDeclaration(member) || ts.isMethodSignature(member)) || !ts.isIdentifier(member.name)) return [];
      const parameters = member.parameters.map((parameter) => parameter.name.getText()).filter((name) => /^\w+$/.test(name));
      return [{ name: member.name.text, text: `${visibilityOf(member)}${member.name.text}(${parameters.join(", ")})${shortType(member.type)}` }];
    }),
    uses: ts.isClassDeclaration(node) ? usedTypes(node.members.find(ts.isConstructorDeclaration)) : [],
  }));
}

/** Mermaid class diagram of one area. */
function classDiagram(area: (typeof AREAS)[number], all: ClassInfo[]): string {
  const shown = all.filter(({ name, folder }) => area.folders.includes(folder) && (area.only?.test(name) ?? true));
  const names = new Set(shown.map(({ name }) => name));
  const lines = ["classDiagram", "  direction LR"];
  for (const { name, isInterface, members } of shown) {
    lines.push(`  class ${name} {`, ...(isInterface ? ["    <<interface>>"] : []), ...members.map(({ text }) => `    ${text}`), "  }");
  }
  for (const { name, parents, uses } of shown) {
    for (const parent of parents) if (names.has(parent.name)) lines.push(`  ${parent.name} ${parent.isInterface ? "<|.." : "<|--"} ${name}`);
    for (const used of new Set(uses)) if (names.has(used) && used !== name) lines.push(`  ${name} --> ${used}`);
  }
  return lines.join("\n");
}

/** Mermaid entity-relationship diagram of all tables. */
function databaseDiagram(): string {
  const tables = Object.values(schema)
    .flatMap((value) => (value instanceof PgTable ? [getTableConfig(value)] : []))
    .sort((a, b) => (a.name < b.name ? -1 : 1));
  const relations = new Set<string>();
  const entities = tables.flatMap(({ name, columns, foreignKeys }) => {
    const references = new Map(
      foreignKeys.map((key) => {
        const { columns: own, foreignTable } = key.reference();
        relations.add(`  ${getTableConfig(foreignTable).name} ||--o{ ${name} : "${own[0].name}"`);
        return [own[0].name, true];
      }),
    );
    const fields = columns.map((column) => {
      const mark = column.primary ? " PK" : references.has(column.name) ? " FK" : column.isUnique ? " UK" : "";
      return `    ${column.getSQLType().replace(/\W+/g, "_").replace(/_$/, "")} ${column.name}${mark}`;
    });
    return [`  ${name} {`, ...fields, "  }"];
  });
  return ["erDiagram", ...relations, ...entities].join("\n");
}

/** Returns the text of docs/diagrams.md with freshly drawn diagrams between their marks. */
export function withCurrentDiagrams(text: string): string {
  const classes = filesBelow("server").flatMap(classesOf);
  const diagrams = new Map(AREAS.map((area) => [`classes-${area.id}`, classDiagram(area, classes)]));
  diagrams.set("database", databaseDiagram());
  const missing = classes.filter(({ name, folder }) => !AREAS.some((area) => area.folders.includes(folder) && (area.only?.test(name) ?? true)));
  if (missing.length) throw new Error(`Not in any diagram area: ${missing.map(({ name }) => name).join(", ")}`);
  for (const [id, diagram] of diagrams) {
    const block = new RegExp(`(<!-- begin:${id} -->)[\\s\\S]*?(<!-- end:${id} -->)`);
    if (!block.test(text)) throw new Error(`Mark ${id} is missing in ${DIAGRAMS_FILE}`);
    text = text.replace(block, (_, begin: string, end: string) => `${begin}\n\`\`\`mermaid\n${diagram}\n\`\`\`\n${end}`);
  }
  return text;
}

// Started as a program (not imported by the test): write the file.
if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  writeFileSync(DIAGRAMS_FILE, withCurrentDiagrams(readFileSync(DIAGRAMS_FILE, "utf8").replaceAll("\r\n", "\n")));
  console.log(`${DIAGRAMS_FILE} updated.`);
}
