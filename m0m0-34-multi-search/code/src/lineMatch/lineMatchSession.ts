import * as vscode from 'vscode';
import { EditorPainter, PaintSet } from '../editorPaint';
import { SearchScope } from '../searchScope';
import { WorkspaceFile, WorkspaceTextIndex } from '../workspaceFiles';
import { KeywordQuery, matchLines, TextSpan } from './lineMatchCore';

const KEYWORD_COLOR = 'rgba(255, 165, 0, 0.55)';
const CURRENT_COLOR = 'rgba(80, 170, 255, 0.75)';
const MAX_HITS = 5000;

interface LocatedHit {
    uri: vscode.Uri;
    path: string;
    line: number;
    text: string;
    spans: TextSpan[];
}

export interface LineMatchSnapshot {
    total: number;
    position: number;
    currentIndex: number;
    note: string;
    scope: SearchScope;
    hits: readonly LocatedHit[];
}

export class LineMatchSession implements vscode.Disposable {
    private readonly painter = new EditorPainter();
    private readonly keywordDecoration: vscode.TextEditorDecorationType;
    private readonly currentDecoration: vscode.TextEditorDecorationType;
    private query: KeywordQuery | null = null;
    private scope: SearchScope = 'workspace';
    private hits: LocatedHit[] = [];
    private currentIndex = -1;
    private note = '';
    private requestId = 0;
    private disposed = false;

    constructor(private readonly index: WorkspaceTextIndex) {
        this.keywordDecoration = vscode.window.createTextEditorDecorationType({
            backgroundColor: KEYWORD_COLOR,
            rangeBehavior: vscode.DecorationRangeBehavior.ClosedClosed,
            overviewRulerColor: KEYWORD_COLOR,
            overviewRulerLane: vscode.OverviewRulerLane.Full,
        });
        this.currentDecoration = vscode.window.createTextEditorDecorationType({
            backgroundColor: CURRENT_COLOR,
            fontWeight: 'bold',
            rangeBehavior: vscode.DecorationRangeBehavior.ClosedClosed,
            overviewRulerColor: CURRENT_COLOR,
            overviewRulerLane: vscode.OverviewRulerLane.Full,
        });
    }

    async search(
        editor: vscode.TextEditor | undefined,
        query: KeywordQuery,
        scope: SearchScope,
    ): Promise<LineMatchSnapshot | null> {
        const requestId = ++this.requestId;
        this.query = query;
        this.scope = scope;
        if (query.keywords.length === 0) {
            this.hits = [];
            this.currentIndex = -1;
            this.note = this.emptyNote(editor, scope);
            this.paint();
            return this.snapshot();
        }
        const loaded = await this.collect(editor, scope);
        if (requestId !== this.requestId || this.disposed) {
            return null;
        }
        this.hits = hitsForFiles(loaded.files, query);
        this.currentIndex = -1;
        this.note = this.resultNote(editor, scope, loaded.truncated);
        this.paint();
        return this.snapshot();
    }

    onEditorChanged(editor: vscode.TextEditor): LineMatchSnapshot | null {
        if (!this.query) {
            return null;
        }
        if (this.scope === 'workspace') {
            this.paint();
            return null;
        }
        const keepLine = this.hits.some(hit => hit.uri.toString() === editor.document.uri.toString());
        return this.runFile(editor, keepLine);
    }

    onDocumentChanged(document: vscode.TextDocument): LineMatchSnapshot | null {
        if (!this.query || this.query.keywords.length === 0) {
            return null;
        }
        if (this.scope === 'file') {
            const editor = vscode.window.activeTextEditor;
            if (!editor || editor.document !== document) {
                return null;
            }
            return this.runFile(editor, true);
        }
        if (document.uri.scheme !== 'file') {
            return null;
        }
        this.index.updateOpenDocument(document);
        const previous = this.hits[this.currentIndex];
        const fresh = hitsForFile({ uri: document.uri, text: document.getText() }, this.query);
        this.hits = this.hits
            .filter(hit => hit.uri.toString() !== document.uri.toString())
            .concat(fresh)
            .sort(compareHits);
        this.currentIndex = previous
            ? this.hits.findIndex(hit => hit.uri.toString() === previous.uri.toString() && hit.line === previous.line)
            : -1;
        this.paint();
        return this.snapshot();
    }

    async onWorkspaceChanged(editor: vscode.TextEditor | undefined): Promise<LineMatchSnapshot | null> {
        if (!this.query || this.scope !== 'workspace') {
            return null;
        }
        return this.search(editor, this.query, 'workspace');
    }

    async move(isNext: boolean): Promise<LineMatchSnapshot | null> {
        if (!this.query) {
            return null;
        }
        if (this.hits.length === 0) {
            return this.snapshot();
        }
        this.currentIndex = stepIndex(this.currentIndex, this.hits.length, isNext);
        this.paint();
        await this.reveal();
        return this.snapshot();
    }

    async jump(index: number): Promise<LineMatchSnapshot | null> {
        if (!this.query || index < 0 || index >= this.hits.length) {
            return this.query ? this.snapshot() : null;
        }
        this.currentIndex = index;
        this.paint();
        await this.reveal();
        return this.snapshot();
    }

    reset(): void {
        this.requestId++;
        this.query = null;
        this.hits = [];
        this.currentIndex = -1;
        this.note = '';
        this.painter.clear(this.paintSets());
    }

    snapshot(): LineMatchSnapshot {
        return {
            total: this.hits.length,
            position: this.currentIndex >= 0 ? this.currentIndex + 1 : 0,
            currentIndex: this.currentIndex,
            note: this.note,
            scope: this.scope,
            hits: this.hits,
        };
    }

    dispose(): void {
        if (this.disposed) {
            return;
        }
        this.disposed = true;
        this.requestId++;
        this.painter.clear(this.paintSets());
        this.keywordDecoration.dispose();
        this.currentDecoration.dispose();
    }

    private runFile(editor: vscode.TextEditor, keepLine: boolean): LineMatchSnapshot {
        this.requestId++;
        const previousLine = keepLine ? this.hits[this.currentIndex]?.line : undefined;
        const sameFile = keepLine && this.hits[this.currentIndex]?.uri.toString() === editor.document.uri.toString();
        if (!this.query || this.query.keywords.length === 0) {
            this.hits = [];
            this.currentIndex = -1;
            this.note = '';
            this.paint();
            return this.snapshot();
        }
        this.hits = hitsForFile({ uri: editor.document.uri, text: editor.document.getText() }, this.query);
        this.currentIndex = sameFile && previousLine !== undefined
            ? this.hits.findIndex(hit => hit.line === previousLine)
            : -1;
        this.note = '';
        this.paint();
        return this.snapshot();
    }

    private async collect(editor: vscode.TextEditor | undefined, scope: SearchScope) {
        if (scope === 'file') {
            if (!editor) {
                return { files: [] as WorkspaceFile[], truncated: false };
            }
            return {
                files: [{ uri: editor.document.uri, text: editor.document.getText() }],
                truncated: false,
            };
        }
        return this.index.files();
    }

    private emptyNote(editor: vscode.TextEditor | undefined, scope: SearchScope): string {
        if (scope === 'file' && !editor) {
            return 'Open a file to search the current file.';
        }
        if (scope === 'workspace' && !vscode.workspace.workspaceFolders?.length && !editor) {
            return 'Open a folder to search the workspace.';
        }
        return '';
    }

    private resultNote(editor: vscode.TextEditor | undefined, scope: SearchScope, truncated: boolean): string {
        if (scope === 'file' && !editor) {
            return 'Open a file to search the current file.';
        }
        if (scope === 'workspace' && !vscode.workspace.workspaceFolders?.length && this.hits.length === 0) {
            return 'Open a folder to search the workspace.';
        }
        if (truncated || this.hits.length >= MAX_HITS) {
            return scope === 'workspace'
                ? 'Workspace search was limited to the first set of text files.'
                : 'Showing the first 5000 matching lines.';
        }
        return '';
    }

    private async reveal(): Promise<void> {
        const hit = this.hits[this.currentIndex];
        if (!hit) {
            return;
        }
        const span = hit.spans[0];
        const range = span
            ? spanRange(hit.line, hit.text.length, span)
            : new vscode.Range(hit.line, 0, hit.line, hit.text.length);
        const document = await vscode.workspace.openTextDocument(hit.uri);
        const editor = await vscode.window.showTextDocument(document, {
            preview: true,
            selection: new vscode.Selection(range.start, range.end),
        });
        editor.revealRange(range, vscode.TextEditorRevealType.InCenterIfOutsideViewport);
    }

    private paint(): void {
        this.painter.paintAll(this.paintSets());
    }

    private paintSets(): PaintSet[] {
        const keyword = new Map<string, vscode.Range[]>();
        const current = new Map<string, vscode.Range[]>();
        for (let index = 0; index < this.hits.length; index++) {
            const hit = this.hits[index];
            const ranges = hit.spans
                .map(span => spanRange(hit.line, hit.text.length, span))
                .filter(range => !range.isEmpty);
            const key = hit.uri.toString();
            const bucket = keyword.get(key) ?? [];
            bucket.push(...ranges);
            keyword.set(key, bucket);
            if (index === this.currentIndex) {
                current.set(key, ranges);
            }
        }
        return [
            { decoration: this.keywordDecoration, rangesByUri: keyword },
            { decoration: this.currentDecoration, rangesByUri: current },
        ];
    }
}

function hitsForFiles(files: readonly WorkspaceFile[], query: KeywordQuery): LocatedHit[] {
    const hits: LocatedHit[] = [];
    for (const file of files) {
        hits.push(...hitsForFile(file, query));
        if (hits.length >= MAX_HITS) {
            return hits.slice(0, MAX_HITS);
        }
    }
    return hits;
}

function hitsForFile(file: WorkspaceFile, query: KeywordQuery): LocatedHit[] {
    const lines = file.text.split('\n');
    const path = vscode.workspace.asRelativePath(file.uri, false);
    return matchLines(lines, query).map(hit => ({
        uri: file.uri,
        path,
        line: hit.line,
        text: lines[hit.line] ?? '',
        spans: hit.spans,
    }));
}

function compareHits(left: LocatedHit, right: LocatedHit): number {
    const path = left.path.localeCompare(right.path);
    if (path !== 0) {
        return path;
    }
    return left.line - right.line;
}

function spanRange(line: number, textLength: number, span: TextSpan): vscode.Range {
    const start = clamp(span.start, 0, textLength);
    const end = clamp(span.end, start, textLength);
    return new vscode.Range(line, start, line, end);
}

function clamp(value: number, min: number, max: number): number {
    return Math.max(min, Math.min(max, value));
}

function stepIndex(current: number, length: number, isNext: boolean): number {
    if (length === 0) {
        return -1;
    }
    if (current < 0 || current >= length) {
        return 0;
    }
    const raw = isNext ? current + 1 : current - 1;
    if (raw < 0) {
        return length - 1;
    }
    if (raw >= length) {
        return 0;
    }
    return raw;
}
