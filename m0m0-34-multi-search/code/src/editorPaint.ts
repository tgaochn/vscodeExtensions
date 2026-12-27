import * as vscode from 'vscode';

export interface PaintSet {
    decoration: vscode.TextEditorDecorationType;
    rangesByUri: ReadonlyMap<string, readonly vscode.Range[]>;
}

// Paints each decoration onto every visible editor, using only the ranges for that editor's file.
export class EditorPainter {
    private painted: vscode.TextEditor[] = [];

    paintAll(sets: readonly PaintSet[]): void {
        const next = vscode.window.visibleTextEditors.slice();
        const keep = new Set(next);
        for (const editor of this.painted) {
            if (keep.has(editor)) {
                continue;
            }
            this.clearEditor(editor, sets);
        }
        for (const editor of next) {
            const key = editor.document.uri.toString();
            for (const set of sets) {
                safeSet(editor, set.decoration, set.rangesByUri.get(key) ?? []);
            }
        }
        this.painted = next;
    }

    clear(sets: readonly PaintSet[]): void {
        for (const editor of this.painted) {
            this.clearEditor(editor, sets);
        }
        this.painted = [];
    }

    private clearEditor(editor: vscode.TextEditor, sets: readonly PaintSet[]): void {
        for (const set of sets) {
            safeSet(editor, set.decoration, []);
        }
    }
}

export function groupRanges(locations: readonly { uri: vscode.Uri; range: vscode.Range }[]): Map<string, vscode.Range[]> {
    const grouped = new Map<string, vscode.Range[]>();
    for (const location of locations) {
        const key = location.uri.toString();
        const ranges = grouped.get(key);
        if (ranges) {
            ranges.push(location.range);
        } else {
            grouped.set(key, [location.range]);
        }
    }
    return grouped;
}

function safeSet(
    editor: vscode.TextEditor,
    decoration: vscode.TextEditorDecorationType,
    ranges: readonly vscode.Range[],
): void {
    try {
        editor.setDecorations(decoration, ranges);
    } catch {
        // The editor can close between lookup and paint.
    }
}
