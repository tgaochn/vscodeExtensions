export interface SearchParams {
    searchText: string;
    isCaseSensitive: boolean;
    isWholeWord: boolean;
    isRegex: boolean;
}

export interface TextMatch {
    startIndex: number;
    endIndex: number;
    text: string;
}

// Same match rules as mayonnaize.multiple-search: literal text unless regex is on,
// optional case sensitivity, and optional ASCII word boundaries.
export function findMatches(text: string, params: SearchParams): TextMatch[] {
    if (params.searchText === '') {
        return [];
    }
    let expression: RegExp;
    try {
        expression = createSearchPattern(params);
    } catch (error) {
        if (error instanceof SyntaxError) {
            return [];
        }
        throw error;
    }
    const matches: TextMatch[] = [];
    let match: RegExpExecArray | null;
    while ((match = expression.exec(text)) !== null) {
        matches.push({
            startIndex: match.index,
            endIndex: match.index + match[0].length,
            text: match[0],
        });
        if (match[0].length === 0) {
            expression.lastIndex++;
        }
    }
    return matches;
}

function createSearchPattern(params: SearchParams): RegExp {
    const flags = params.isCaseSensitive ? 'g' : 'gi';
    const boundary = params.isWholeWord ? '\\b' : '';
    const pattern = params.isRegex ? params.searchText : escapeRegex(params.searchText);
    return new RegExp(`${boundary}${pattern}${boundary}`, flags);
}

function escapeRegex(value: string): string {
    return value.replace(/[-\\^$*+?.()|[\]{}]/g, '\\$&');
}
