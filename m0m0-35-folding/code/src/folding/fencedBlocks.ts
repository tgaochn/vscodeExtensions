const OPEN_FENCE_PATTERN = /^( {0,3})(`{3,}|~{3,})(.*)$/;

export interface FencedCodeBlock {
  readonly fenceStartLine: number;
  readonly fenceEndLine: number;
  readonly contentStartLine: number;
  readonly contentEndLine: number;
  readonly infoString: string;
  readonly languageId: string | undefined;
  readonly lines: readonly string[];
}

interface ActiveFence {
  readonly markerCharacter: "`" | "~";
  readonly markerLength: number;
  readonly fenceStartLine: number;
  readonly infoString: string;
}

export function collectFencedCodeBlocks(lines: readonly string[]): readonly FencedCodeBlock[] {
  const blocks: FencedCodeBlock[] = [];
  let activeFence: ActiveFence | undefined;

  for (let lineNumber = 0; lineNumber < lines.length; lineNumber += 1) {
    const lineText = lines[lineNumber];

    if (!activeFence) {
      activeFence = parseOpeningFence(lineText, lineNumber);
      continue;
    }

    if (!isClosingFence(lineText, activeFence)) continue;

    const contentStartLine = activeFence.fenceStartLine + 1;
    const contentEndLine = lineNumber - 1;
    blocks.push({
      fenceStartLine: activeFence.fenceStartLine,
      fenceEndLine: lineNumber,
      contentStartLine,
      contentEndLine,
      infoString: activeFence.infoString,
      languageId: extractLanguageId(activeFence.infoString),
      lines: contentEndLine < contentStartLine ? [] : lines.slice(contentStartLine, contentEndLine + 1),
    });
    activeFence = undefined;
  }

  return blocks;
}

function parseOpeningFence(lineText: string, lineNumber: number): ActiveFence | undefined {
  const match = OPEN_FENCE_PATTERN.exec(lineText);
  if (!match) return undefined;

  const marker = match[2];
  return {
    markerCharacter: marker[0] as "`" | "~",
    markerLength: marker.length,
    fenceStartLine: lineNumber,
    infoString: match[3].trim(),
  };
}

function isClosingFence(lineText: string, activeFence: ActiveFence): boolean {
  const trimmedLeft = lineText.trimStart();
  const leadingSpaces = lineText.length - trimmedLeft.length;
  if (leadingSpaces > 3) return false;

  const expectedPrefix = activeFence.markerCharacter.repeat(activeFence.markerLength);
  if (!trimmedLeft.startsWith(expectedPrefix)) return false;

  let markerLength = 0;
  while (trimmedLeft[markerLength] === activeFence.markerCharacter) markerLength += 1;
  if (markerLength < activeFence.markerLength) return false;
  return trimmedLeft.slice(markerLength).trim().length === 0;
}

function extractLanguageId(infoString: string): string | undefined {
  const match = infoString.trim().match(/^([^\s{]+)/);
  if (!match) return undefined;
  return match[1].replace(/^\./, "").toLowerCase();
}
