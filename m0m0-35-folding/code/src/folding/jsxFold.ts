import { parse } from "@typescript-eslint/typescript-estree";
import { LineFold, dedupeFolds, offsetFolds } from "./lineFold";

interface JsxElementNode {
  type: "JSXElement";
  loc: { start: { line: number }; end: { line: number } };
}

export function jsxElementFolds(lines: readonly string[], baseLine = 0): LineFold[] {
  let ast: unknown;
  try {
    ast = parse(lines.join("\n"), {
      jsx: true,
      loc: true,
      range: true,
      comment: false,
      tokens: false,
      errorOnUnknownASTType: false,
    });
  } catch {
    return [];
  }

  const folds: LineFold[] = [];
  const seen = new WeakSet<object>();
  walk(ast, seen, (element) => {
    const start = element.loc.start.line - 1;
    const end = element.loc.end.line - 1;
    if (end > start) folds.push({ start, end });
  });
  return offsetFolds(dedupeFolds(folds), baseLine);
}

function walk(node: unknown, seen: WeakSet<object>, visit: (element: JsxElementNode) => void): void {
  if (!node || typeof node !== "object") return;
  if (seen.has(node)) return;
  seen.add(node);

  if (isJsxElement(node)) visit(node);
  if (Array.isArray(node)) {
    for (const child of node) walk(child, seen, visit);
    return;
  }
  for (const value of Object.values(node)) walk(value, seen, visit);
}

function isJsxElement(node: object): node is JsxElementNode {
  const candidate = node as Partial<JsxElementNode>;
  return (
    candidate.type === "JSXElement" &&
    typeof candidate.loc?.start?.line === "number" &&
    typeof candidate.loc?.end?.line === "number"
  );
}
