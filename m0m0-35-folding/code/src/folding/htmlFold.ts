import { CSS_BRACKET_OPTIONS, JS_BRACKET_OPTIONS, foldBrackets } from "./bracketFold";
import { cLikeExtraFolds } from "./cLikeFold";
import { LineFold, dedupeFolds, offsetFolds } from "./lineFold";

const VOID_ELEMENT_NAMES = new Set([
  "area",
  "base",
  "br",
  "col",
  "embed",
  "hr",
  "img",
  "input",
  "link",
  "meta",
  "param",
  "source",
  "track",
  "wbr",
]);

const RAW_TEXT_ELEMENT_NAMES = new Set(["script", "style", "textarea", "title"]);

interface OpenTagEntry {
  readonly line: number;
  readonly name: string;
}

interface ActiveTag {
  readonly startLine: number;
  readonly buffer: string[];
  quote: '"' | "'" | undefined;
}

interface RawRegion {
  readonly name: "script" | "style";
  readonly openLine: number;
  readonly closeLine: number;
}

type TagInfo =
  | { readonly kind: "open"; readonly name: string; readonly selfClosing: boolean }
  | { readonly kind: "close"; readonly name: string };

export function htmlFolds(lines: readonly string[], baseLine = 0, languageId = "html"): LineFold[] {
  return offsetFolds(dedupeFolds(collectHtml(lines, languageId)), baseLine);
}

function collectHtml(lines: readonly string[], languageId: string): LineFold[] {
  const ranges: LineFold[] = [];
  const openTags: OpenTagEntry[] = [];
  const rawRegions: RawRegion[] = [];
  let activeTag: ActiveTag | undefined;
  let activeMarkupBlockEndToken: string | undefined;
  let activeRawTextTagName: string | undefined;
  let rawTextStartLine = -1;

  for (let lineIndex = 0; lineIndex < lines.length; lineIndex += 1) {
    const line = lines[lineIndex];
    const lowerLine = line.toLowerCase();

    for (let column = 0; column < line.length; column += 1) {
      if (activeMarkupBlockEndToken) {
        const blockEndIndex = line.indexOf(activeMarkupBlockEndToken, column);
        if (blockEndIndex === -1) break;
        column = blockEndIndex + activeMarkupBlockEndToken.length - 1;
        activeMarkupBlockEndToken = undefined;
        continue;
      }

      if (activeTag) {
        const character = line[column];
        activeTag.buffer.push(character);

        if (activeTag.quote) {
          if (character === activeTag.quote) activeTag.quote = undefined;
          continue;
        }

        if (character === '"' || character === "'") {
          activeTag.quote = character;
          continue;
        }

        if (character !== ">") continue;

        const tagInfo = parseTag(activeTag.buffer.join(""));
        if (tagInfo?.kind === "open") {
          if (!tagInfo.selfClosing) {
            openTags.push({ line: activeTag.startLine, name: tagInfo.name });
            if (RAW_TEXT_ELEMENT_NAMES.has(tagInfo.name)) {
              activeRawTextTagName = tagInfo.name;
              rawTextStartLine = lineIndex;
            }
          }
        } else if (tagInfo?.kind === "close") {
          closeOpenTag(openTags, tagInfo.name, lineIndex, ranges);
          if (
            (tagInfo.name === "script" || tagInfo.name === "style") &&
            rawTextStartLine >= 0 &&
            lineIndex > rawTextStartLine
          ) {
            rawRegions.push({
              name: tagInfo.name,
              openLine: rawTextStartLine,
              closeLine: lineIndex,
            });
            rawTextStartLine = -1;
          }
        }

        activeTag = undefined;
        continue;
      }

      if (activeRawTextTagName) {
        const closeTagIndex = lowerLine.indexOf(`</${activeRawTextTagName}`, column);
        if (closeTagIndex === -1) break;
        activeRawTextTagName = undefined;
        column = closeTagIndex - 1;
        continue;
      }

      if (line.startsWith("<!--", column)) {
        const commentEndIndex = line.indexOf("-->", column + 4);
        if (commentEndIndex === -1) {
          activeMarkupBlockEndToken = "-->";
          break;
        }
        column = commentEndIndex + 2;
        continue;
      }

      if (line.startsWith("<![CDATA[", column)) {
        const cdataEndIndex = line.indexOf("]]>", column + 9);
        if (cdataEndIndex === -1) {
          activeMarkupBlockEndToken = "]]>";
          break;
        }
        column = cdataEndIndex + 2;
        continue;
      }

      if (line[column] !== "<") continue;
      activeTag = { startLine: lineIndex, buffer: ["<"], quote: undefined };
    }
  }

  ranges.push(...foldRawRegions(lines, rawRegions));
  if (languageId === "svelte") ranges.push(...foldSvelteBlocks(lines));
  return ranges;
}

function foldRawRegions(lines: readonly string[], regions: readonly RawRegion[]): LineFold[] {
  const folds: LineFold[] = [];
  for (const region of regions) {
    const innerStart = region.openLine + 1;
    const innerEnd = region.closeLine - 1;
    if (innerEnd < innerStart) continue;
    const innerLines = lines.slice(innerStart, innerEnd + 1);
    const options = region.name === "style" ? CSS_BRACKET_OPTIONS : JS_BRACKET_OPTIONS;
    const nested =
      region.name === "style"
        ? foldBrackets(innerLines, 0, options)
        : [...foldBrackets(innerLines, 0, options), ...cLikeExtraFolds(innerLines, 0)];
    for (const fold of nested) {
      folds.push({ ...fold, start: fold.start + innerStart, end: fold.end + innerStart });
    }
  }
  return folds;
}

function foldSvelteBlocks(lines: readonly string[]): LineFold[] {
  const folds: LineFold[] = [];
  const stack: { kind: string; line: number }[] = [];

  for (let lineIndex = 0; lineIndex < lines.length; lineIndex += 1) {
    const line = lines[lineIndex];
    const tokens = [...line.matchAll(/\{#([a-z]+)|\{:([a-z]+)|\{\/([a-z]+)\}/g)];
    for (const token of tokens) {
      const openKind = token[1];
      const branchKind = token[2];
      const closeKind = token[3];
      if (openKind && ["if", "each", "await", "key"].includes(openKind)) {
        stack.push({ kind: openKind, line: lineIndex });
        continue;
      }
      if (branchKind && ["else", "then", "catch"].includes(branchKind)) {
        stack.push({ kind: branchKind, line: lineIndex });
        continue;
      }
      if (!closeKind) continue;
      while (stack.length > 0) {
        const frame = stack.pop();
        if (!frame) break;
        if (lineIndex > frame.line) folds.push({ start: frame.line, end: lineIndex });
        if (frame.kind === closeKind) break;
      }
    }
  }

  return folds;
}

function parseTag(value: string): TagInfo | undefined {
  const trimmedValue = value.trim();
  if (trimmedValue.startsWith("<!") || trimmedValue.startsWith("<?") || trimmedValue.startsWith("<!--")) {
    return undefined;
  }

  const closingTagMatch = trimmedValue.match(/^<\/\s*([A-Za-z][\w:-]*)\s*>$/u);
  if (closingTagMatch) return { kind: "close", name: closingTagMatch[1].toLowerCase() };

  const openingTagMatch = trimmedValue.match(/^<\s*([A-Za-z][\w:-]*)(?=\s|\/?>)/u);
  if (!openingTagMatch) return undefined;

  const name = openingTagMatch[1].toLowerCase();
  return {
    kind: "open",
    name,
    selfClosing: /\/\s*>$/u.test(trimmedValue) || VOID_ELEMENT_NAMES.has(name),
  };
}

function closeOpenTag(openTags: OpenTagEntry[], closingTagName: string, endLine: number, ranges: LineFold[]): void {
  for (let index = openTags.length - 1; index >= 0; index -= 1) {
    if (openTags[index].name !== closingTagName) continue;
    const [matchingTag] = openTags.splice(index, openTags.length - index);
    if (matchingTag && endLine > matchingTag.line) {
      ranges.push({ start: matchingTag.line, end: endLine });
    }
    return;
  }
}
