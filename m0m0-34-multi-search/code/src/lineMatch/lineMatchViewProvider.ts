import * as vscode from 'vscode';
import { isSearchScope, SearchScope } from '../searchScope';
import { loadWebviewHtml } from '../webviewHtml';
import { WorkspaceTextIndex } from '../workspaceFiles';
import { KeywordQuery, parseKeywords, renderMarkedHtml } from './lineMatchCore';
import { LineMatchSession, LineMatchSnapshot } from './lineMatchSession';

const WINDOW_SIZE = 300;
const WINDOW_BEFORE = 40;

type SearchMessage = {
    type: 'search';
    keywordsText: string;
    isCaseSensitive: boolean;
    isWholeWord: boolean;
    matchMode: 'all' | 'any';
    keepOrder: boolean;
    scope: SearchScope;
};

type ToExtensionMessage =
    | SearchMessage
    | { type: 'move'; isNext: boolean }
    | { type: 'jump'; index: number }
    | { type: 'webviewReady' };

interface ResultItem {
    index: number;
    line: number;
    path: string;
    html: string;
}

export class LineMatchViewProvider implements vscode.WebviewViewProvider, vscode.Disposable {
    static readonly viewType = 'm0m0-34.lineMatch';

    private readonly session: LineMatchSession;
    private view: vscode.WebviewView | undefined;
    private messageSubscription: vscode.Disposable | undefined;
    private ready = false;
    private pendingFocus = false;
    private tail: Promise<void> = Promise.resolve();

    constructor(private readonly extensionUri: vscode.Uri, index: WorkspaceTextIndex) {
        this.session = new LineMatchSession(index);
    }

    resolveWebviewView(webviewView: vscode.WebviewView): void {
        this.view = webviewView;
        this.ready = false;
        this.session.reset();
        webviewView.webview.options = {
            enableScripts: true,
            localResourceRoots: [this.extensionUri],
        };
        this.messageSubscription?.dispose();
        this.messageSubscription = webviewView.webview.onDidReceiveMessage(message => {
            if (!isToExtensionMessage(message)) {
                return;
            }
            this.enqueue(() => this.dispatch(message));
        });
        webviewView.webview.html = loadWebviewHtml(webviewView.webview, this.extensionUri, 'line.html', {
            styleResetUri: 'reset.css',
            styleVSCodeUri: 'vscode.css',
            styleMainUri: 'main.css',
            styleLineUri: 'line.css',
            codiconsUri: 'codicon.css',
            scriptUri: 'line.js',
        });
    }

    onEditorChanged(editor: vscode.TextEditor): void {
        this.enqueue(async () => {
            const snapshot = this.session.onEditorChanged(editor);
            if (snapshot) {
                this.postSnapshot(snapshot);
            }
        });
    }

    onDocumentChanged(document: vscode.TextDocument): void {
        this.enqueue(async () => {
            const snapshot = this.session.onDocumentChanged(document);
            if (snapshot) {
                this.postSnapshot(snapshot);
            }
        });
    }

    onWorkspaceChanged(): void {
        this.enqueue(async () => {
            const snapshot = await this.session.onWorkspaceChanged(vscode.window.activeTextEditor);
            if (snapshot) {
                this.postSnapshot(snapshot);
            }
        });
    }

    focusSearchInput(): void {
        if (this.ready) {
            this.post({ type: 'focusSearchInput' });
            return;
        }
        this.pendingFocus = true;
    }

    dispose(): void {
        this.messageSubscription?.dispose();
        this.session.dispose();
    }

    private enqueue(task: () => Promise<void>): void {
        this.tail = this.tail.then(task, task);
    }

    private async dispatch(message: ToExtensionMessage): Promise<void> {
        if (message.type === 'webviewReady') {
            this.ready = true;
            if (this.pendingFocus) {
                this.pendingFocus = false;
                this.post({ type: 'focusSearchInput' });
            }
            return;
        }
        if (message.type === 'search') {
            const snapshot = await this.session.search(vscode.window.activeTextEditor, toQuery(message), message.scope);
            if (snapshot) {
                this.postSnapshot(snapshot);
            }
            return;
        }
        if (message.type === 'move') {
            const snapshot = await this.session.move(message.isNext);
            if (snapshot) {
                this.postSnapshot(snapshot);
            }
            return;
        }
        const snapshot = await this.session.jump(message.index);
        if (snapshot) {
            this.postSnapshot(snapshot);
        }
    }

    private postSnapshot(snapshot: LineMatchSnapshot): void {
        const visible = windowHits(snapshot.hits, snapshot.currentIndex);
        const items: ResultItem[] = visible.map(entry => ({
            index: entry.index,
            line: entry.hit.line + 1,
            path: snapshot.scope === 'workspace' ? entry.hit.path : '',
            html: renderMarkedHtml(entry.hit.text, entry.hit.spans),
        }));
        this.post({
            type: 'lineMatchResult',
            total: snapshot.total,
            position: snapshot.position,
            note: snapshot.note,
            truncated: snapshot.total > visible.length,
            items,
        });
    }

    private post(message: unknown): void {
        this.view?.webview.postMessage(message);
    }
}

function toQuery(message: SearchMessage): KeywordQuery {
    return {
        keywords: parseKeywords(message.keywordsText),
        isCaseSensitive: message.isCaseSensitive,
        isWholeWord: message.isWholeWord,
        matchMode: message.matchMode,
        keepOrder: message.keepOrder,
    };
}

function windowHits<T>(hits: readonly T[], currentIndex: number): Array<{ hit: T; index: number }> {
    if (hits.length <= WINDOW_SIZE) {
        return hits.map((hit, index) => ({ hit, index }));
    }
    let start = 0;
    if (currentIndex >= 0) {
        start = Math.max(0, Math.min(currentIndex - WINDOW_BEFORE, hits.length - WINDOW_SIZE));
    }
    return hits.slice(start, start + WINDOW_SIZE).map((hit, offset) => ({
        hit,
        index: start + offset,
    }));
}

function isToExtensionMessage(value: unknown): value is ToExtensionMessage {
    if (!isRecord(value) || typeof value.type !== 'string') {
        return false;
    }
    switch (value.type) {
        case 'search':
            return typeof value.keywordsText === 'string'
                && typeof value.isCaseSensitive === 'boolean'
                && typeof value.isWholeWord === 'boolean'
                && (value.matchMode === 'all' || value.matchMode === 'any')
                && typeof value.keepOrder === 'boolean'
                && isSearchScope(value.scope);
        case 'move':
            return typeof value.isNext === 'boolean';
        case 'jump':
            return typeof value.index === 'number' && Number.isInteger(value.index);
        case 'webviewReady':
            return true;
        default:
            return false;
    }
}

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null;
}
