export interface TextPoint {
    line: number;
    character: number;
}

// Offsets are UTF-16 indexes, matching VS Code positions on text that uses `\n` only.
export function positionAtOffset(text: string, offset: number): TextPoint {
    const bounded = Math.max(0, Math.min(offset, text.length));
    let line = 0;
    let lineStart = 0;
    for (let index = 0; index < bounded; index++) {
        if (text.charCodeAt(index) === 10) {
            line++;
            lineStart = index + 1;
        }
    }
    return { line, character: bounded - lineStart };
}

export function normalizeNewlines(text: string): string {
    return text.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
}
