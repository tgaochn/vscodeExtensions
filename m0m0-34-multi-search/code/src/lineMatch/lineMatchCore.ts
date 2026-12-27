export interface TextSpan {
    start: number;
    end: number;
}

export interface KeywordQuery {
    keywords: string[];
    isCaseSensitive: boolean;
    isWholeWord: boolean;
    matchMode: 'all' | 'any';
    keepOrder: boolean;
}

export interface LineHit {
    line: number;
    spans: TextSpan[];
}

const PREVIEW_LIMIT = 240;

export function parseKeywords(text: string): string[] {
    const trimmed = text.trim();
    if (trimmed === '') {
        return [];
    }
    return trimmed.split(/\s+/);
}

export function matchLines(lines: readonly string[], query: KeywordQuery): LineHit[] {
    const keywords = query.keywords.filter(keyword => keyword.length > 0);
    if (keywords.length === 0) {
        return [];
    }
    const patterns = keywords.map(keyword => keywordPattern(keyword, query));
    const testFlags = regexFlags(query, false);
    const globalFlags = regexFlags(query, true);
    const hits: LineHit[] = [];
    for (let line = 0; line < lines.length; line++) {
        const text = lines[line];
        if (!lineMatches(text, patterns, query, testFlags, globalFlags)) {
            continue;
        }
        hits.push({
            line,
            spans: collectSpans(text, patterns, globalFlags),
        });
    }
    return hits;
}

export function renderMarkedHtml(text: string, spans: readonly TextSpan[]): string {
    const clipped = clipPreview(text, spans, PREVIEW_LIMIT);
    const merged = mergeSpans(clipped.spans);
    let html = '';
    let cursor = 0;
    for (const span of merged) {
        const start = Math.max(cursor, span.start);
        const end = Math.min(clipped.text.length, span.end);
        if (end <= start) {
            continue;
        }
        if (start > cursor) {
            html += escapeHtml(clipped.text.slice(cursor, start));
        }
        html += `<mark>${escapeHtml(clipped.text.slice(start, end))}</mark>`;
        cursor = end;
    }
    html += escapeHtml(clipped.text.slice(cursor));
    return html;
}

export function mergeSpans(spans: readonly TextSpan[]): TextSpan[] {
    const sorted = spans
        .filter(span => span.end > span.start)
        .map(span => ({ start: span.start, end: span.end }))
        .sort((left, right) => left.start - right.start || left.end - right.end);
    if (sorted.length === 0) {
        return [];
    }
    const merged: TextSpan[] = [sorted[0]];
    for (let index = 1; index < sorted.length; index++) {
        const last = merged[merged.length - 1];
        const span = sorted[index];
        if (span.start <= last.end) {
            last.end = Math.max(last.end, span.end);
        } else {
            merged.push(span);
        }
    }
    return merged;
}

function lineMatches(
    line: string,
    patterns: readonly string[],
    query: KeywordQuery,
    testFlags: string,
    globalFlags: string,
): boolean {
    if (query.matchMode === 'any') {
        return patterns.some(pattern => occurs(line, pattern, testFlags));
    }
    if (query.keepOrder) {
        return containsInOrder(line, patterns, globalFlags);
    }
    return patterns.every(pattern => occurs(line, pattern, testFlags));
}

// Walk left to right so each later keyword has to occur after the previous match.
// lastIndex keeps lookbehind context; slicing the line would hide the character before the cut.
function containsInOrder(line: string, patterns: readonly string[], flags: string): boolean {
    let from = 0;
    for (const pattern of patterns) {
        const match = firstMatchAtOrAfter(line, pattern, flags, from);
        if (!match) {
            return false;
        }
        from = match.index + match[0].length;
    }
    return true;
}

function firstMatchAtOrAfter(line: string, pattern: string, flags: string, from: number): RegExpExecArray | null {
    const expression = new RegExp(pattern, flags);
    expression.lastIndex = from;
    const match = expression.exec(line);
    if (!match || match.index < from || match[0].length === 0) {
        return null;
    }
    return match;
}

function occurs(line: string, pattern: string, flags: string): boolean {
    return new RegExp(pattern, flags).test(line);
}

function collectSpans(line: string, patterns: readonly string[], flags: string): TextSpan[] {
    const spans: TextSpan[] = [];
    const seen = new Set<string>();
    for (const pattern of patterns) {
        if (seen.has(pattern)) {
            continue;
        }
        seen.add(pattern);
        const expression = new RegExp(pattern, flags);
        for (const match of line.matchAll(expression)) {
            if (match[0].length === 0 || match.index === undefined) {
                continue;
            }
            spans.push({ start: match.index, end: match.index + match[0].length });
        }
    }
    return mergeSpans(spans);
}

function keywordPattern(keyword: string, query: KeywordQuery): string {
    const escaped = escapeRegex(keyword);
    if (!query.isWholeWord) {
        return escaped;
    }
    return `(?<![\\p{L}\\p{N}_])(?:${escaped})(?![\\p{L}\\p{N}_])`;
}

function regexFlags(query: KeywordQuery, global: boolean): string {
    let flags = global ? 'g' : '';
    if (!query.isCaseSensitive) {
        flags += 'i';
    }
    flags += 'u';
    return flags;
}

function escapeRegex(value: string): string {
    return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function clipPreview(text: string, spans: readonly TextSpan[], limit: number): { text: string; spans: TextSpan[] } {
    if (text.length <= limit) {
        return { text, spans: spans.map(span => ({ start: span.start, end: span.end })) };
    }
    const anchor = spans.find(span => span.end > span.start)?.start ?? 0;
    let start = Math.max(0, Math.min(anchor - 40, text.length - limit));
    let end = Math.min(text.length, start + limit);
    start = Math.max(0, end - limit);
    const body = text.slice(start, end);
    const prefix = start > 0;
    const suffix = end < text.length;
    const offset = prefix ? 3 : 0;
    const clippedSpans = spans
        .filter(span => span.end > start && span.start < end && span.end > span.start)
        .map(span => ({
            start: offset + Math.max(0, span.start - start),
            end: offset + Math.min(body.length, span.end - start),
        }));
    return {
        text: `${prefix ? '...' : ''}${body}${suffix ? '...' : ''}`,
        spans: clippedSpans,
    };
}

function escapeHtml(value: string): string {
    return value
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}
