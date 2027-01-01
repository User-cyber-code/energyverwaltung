/** Reads the project's own source code for the checks in tests/codeQuality.test.ts. */
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import ts from "typescript";

const SOURCE_FOLDERS = ["app", "frontend", "server", "shared"];
/** Shorter repetitions are normal, e.g. closing brackets. */
const REPEATED_LINES = 6;

export type SourceFile = { path: string; text: string };
/** One function or method: where it stands and whether a comment stands directly above it. */
export type SourceFunction = { name: string; file: string; line: number; start: number; hasComment: boolean };

/** All TypeScript files of a folder, including its sub-folders. */
function filesIn(folder: string): string[] {
  return readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
    const name = path.posix.join(folder, entry.name);
    if (entry.isDirectory()) return filesIn(name);
    return /\.tsx?$/.test(name) ? [name] : [];
  });
}

/** Every source file written for this project. */
export function sourceFiles(): SourceFile[] {
  return SOURCE_FOLDERS.flatMap(filesIn).map((file) => ({ path: file, text: readFileSync(file, "utf8").replaceAll("\r\n", "\n") }));
}

/** True for `() => …`, `function …` and for wrapped handlers such as `apiRoute(async () => …)`. */
function isFunctionValue(value: ts.Expression | undefined): boolean {
  if (!value) return false;
  if (ts.isArrowFunction(value) || ts.isFunctionExpression(value)) return true;
  return ts.isCallExpression(value) && ts.isIdentifier(value.expression) && /^(apiRoute|publicApiRoute|useCallback)$/.test(value.expression.text);
}

/** All functions and methods of a file. Empty constructors only store their parameters and are left out. */
export function functionsOf({ path: file, text }: SourceFile): SourceFunction[] {
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, file.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const found: SourceFunction[] = [];

  /** Adds a function; `owner` is the statement the comment has to stand above. */
  const add = (name: string, owner: ts.Node) => {
    const start = owner.getStart(source);
    const above = ts.getLeadingCommentRanges(text, owner.getFullStart()) ?? [];
    // A comment followed by an empty line belongs to the file or section, not to the function.
    const hasComment = above.some((comment) => !/\n\s*\n/.test(text.slice(comment.end, start)));
    found.push({ name, file, line: source.getLineAndCharacterOfPosition(start).line + 1, start, hasComment });
  };
  /** Looks at a node and everything inside it. */
  const visit = (node: ts.Node): void => {
    if ((ts.isFunctionDeclaration(node) || ts.isMethodDeclaration(node) || ts.isGetAccessor(node)) && node.body) add(node.name?.getText(source) ?? "default", node);
    else if (ts.isConstructorDeclaration(node) && node.body?.statements.length) add("constructor", node);
    else if (ts.isVariableDeclaration(node) && isFunctionValue(node.initializer)) add(node.name.getText(source), node.parent.parent);
    else if (ts.isPropertyDeclaration(node) && isFunctionValue(node.initializer)) add(node.name.getText(source), node);
    ts.forEachChild(node, visit);
  };
  visit(source);
  return found;
}

/** Blocks of code that occur more than once, as "file:line = file:line". */
export function repeatedBlocks(files: SourceFile[]): string[] {
  const places = new Map<string, string[]>();
  for (const { path: file, text } of files) {
    const lines = text
      .split("\n")
      .map((line, index) => ({ code: line.trim(), number: index + 1 }))
      // Comments, imports, brackets and plain name lists say nothing about repeated logic.
      .filter(({ code }) => code.length > 3 && !/^(\/\/|\*|\/\*|\{\/\*|import |\} from |[\w ]+,$)/.test(code));
    for (let i = 0; i + REPEATED_LINES <= lines.length; i++) {
      const block = lines.slice(i, i + REPEATED_LINES).map(({ code }) => code).join("\n");
      places.set(block, [...(places.get(block) ?? []), `${file}:${lines[i].number}`]);
    }
  }
  return [...places.values()].filter((found) => found.length > 1).map((found) => found.join(" = "));
}
