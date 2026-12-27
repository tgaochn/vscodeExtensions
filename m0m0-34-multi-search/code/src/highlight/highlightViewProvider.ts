import * as vscode from 'vscode';
import { SearchScope, isSearchScope } from '../searchScope';
import { loadWebviewHtml } from '../webviewHtml';
import { WorkspaceTextIndex } from '../workspaceFiles';
import { SearchParams } from './searchCore';
import { ApplySummary, CommitDraft, CURRENT_UUID, DraftTerm, SearchHandler } from './searchHandler';

type ToExtensionMessage =
    | { type: 'currentSearch'; searchParams: SearchParams; terms: DraftTerm[]; scope: SearchScope }
    | { type: 'commitDrafts'; items: CommitDraft[]; scope: SearchScope }
    | { type: 'addSearchHist'; uuid: string; color: string; searchParams: SearchParams; scope: SearchScope }
    | { type: 'changeHist'; uuid: string; color: string; searchParams: SearchParams; scope: SearchScope }
    | { type: 'setScope'; scope: SearchScope }
    | { type: 'deleteOneHist'; uuid: string }
    | { type: 'clearHist' }
    | { type: 'webviewReady' }
    | { type: 'moveResult'; uuid: string; isNext: boolean }
    | { type: 'consoleLog'; log: string };

export class HighlightViewProvider implements vscode.WebviewViewProvider, vscode.Disposable {
    static readonly viewType = 'm0m0-34.highlight';

    private readonly handler: SearchHandler;
    private view: vscode.WebviewView | undefined;
    private messageSubscription: vscode.Disposable | undefined;
    private ready = false;
    private pendingFocus = false;
    private tail: Promise<void> = Promise.resolve();

    constructor(private readonly extensionUri: vscode.Uri, index: WorkspaceTextIndex) {
        this.handler = new SearchHandler(index);
    }

    resolveWebviewView(webviewView: vscode.WebviewView): void {
        this.view = webviewView;
        this.ready = false;
        this.handler.clearHistory();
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
        webviewView.webview.html = loadWebviewHtml(webviewView.webview, this.extensionUri, 'highlight.html', {
            styleResetUri: 'reset.css',
            styleVSCodeUri: 'vscode.css',
            styleMainUri: 'main.css',
            codiconsUri: 'codicon.css',
            scriptUri: 'highlight.js',
        });
    }

    onEditorChanged(editor: vscode.TextEditor): void {
        this.enqueue(async () => {
            const summary = this.handler.onEditorChanged(editor);
            if (summary) {
                this.postSummary(summary, true);
            }
        });
    }

    onDocumentChanged(document: vscode.TextDocument): void {
        this.enqueue(async () => {
            const summary = this.handler.onDocumentChanged(document);
            if (summary) {
                this.postSummary(summary, false);
            }
        });
    }

    onWorkspaceChanged(): void {
        this.enqueue(async () => {
            const summary = await this.handler.onWorkspaceChanged(vscode.window.activeTextEditor);
            if (summary) {
                this.postSummary(summary, true);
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
        this.handler.dispose();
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
        if (message.type === 'consoleLog') {
            return;
        }
        if (message.type === 'deleteOneHist') {
            this.handler.deleteHistory(message.uuid);
            return;
        }
        if (message.type === 'clearHist') {
            this.handler.clearHistory();
            this.post({ type: 'moveResultEvent', uuid: CURRENT_UUID, value: 0 });
            this.postNote();
            return;
        }
        const editor = vscode.window.activeTextEditor;
        switch (message.type) {
            case 'currentSearch': {
                const count = await this.handler.searchCurrent(editor, message.searchParams, message.terms, message.scope);
                if (count === null) {
                    return;
                }
                this.post({ type: 'currentSearchResultEvent', value: count });
                this.post({ type: 'moveResultEvent', uuid: CURRENT_UUID, value: 0 });
                this.postNote();
                return;
            }
            case 'commitDrafts': {
                const counts = await this.handler.commitDrafts(editor, message.items, message.scope);
                if (!counts) {
                    return;
                }
                for (const item of counts) {
                    this.post({ type: 'executeSearchResultEvent', uuid: item.uuid, value: item.count });
                }
                this.post({ type: 'currentSearchResultEvent', value: 0 });
                this.post({ type: 'moveResultEvent', uuid: CURRENT_UUID, value: 0 });
                this.postNote();
                return;
            }
            case 'addSearchHist': {
                const count = await this.handler.addHistory(editor, message.uuid, message.color, message.searchParams, message.scope);
                if (count === null) {
                    return;
                }
                this.post({ type: 'executeSearchResultEvent', uuid: message.uuid, value: count });
                this.postNote();
                return;
            }
            case 'changeHist': {
                const count = await this.handler.updateHistory(editor, message.uuid, message.searchParams, message.scope);
                if (count === null) {
                    return;
                }
                this.post({ type: 'executeSearchResultEvent', uuid: message.uuid, value: count });
                this.post({ type: 'moveResultEvent', uuid: message.uuid, value: 0 });
                this.postNote();
                return;
            }
            case 'setScope': {
                const summary = await this.handler.setScope(editor, message.scope);
                if (summary) {
                    this.postSummary(summary, true);
                } else {
                    this.postNote();
                }
                return;
            }
            case 'moveResult': {
                const targetIndex = await this.handler.move(message.uuid, message.isNext);
                this.post({ type: 'moveResultEvent', uuid: message.uuid, value: targetIndex + 1 });
                return;
            }
            default:
                return;
        }
    }

    private postSummary(summary: ApplySummary, resetMove: boolean): void {
        this.post({ type: 'currentSearchResultEvent', value: summary.currentCount });
        if (resetMove) {
            this.post({ type: 'moveResultEvent', uuid: CURRENT_UUID, value: 0 });
        }
        for (const item of summary.history) {
            this.post({ type: 'executeSearchResultEvent', uuid: item.uuid, value: item.count });
            if (resetMove) {
                this.post({ type: 'moveResultEvent', uuid: item.uuid, value: 0 });
            }
        }
        this.postNote();
    }

    private postNote(): void {
        this.post({ type: 'searchNote', text: this.handler.note() });
    }

    private post(message: unknown): void {
        this.view?.webview.postMessage(message);
    }
}

function isToExtensionMessage(value: unknown): value is ToExtensionMessage {
    if (!isRecord(value) || typeof value.type !== 'string') {
        return false;
    }
    switch (value.type) {
        case 'currentSearch':
            return isSearchParams(value.searchParams) && isSearchScope(value.scope) && isDraftTermList(value.terms);
        case 'commitDrafts':
            return isSearchScope(value.scope) && isCommitList(value.items);
        case 'addSearchHist':
        case 'changeHist':
            return isSearchParams(value.searchParams)
                && typeof value.uuid === 'string'
                && typeof value.color === 'string'
                && isSearchScope(value.scope);
        case 'setScope':
            return isSearchScope(value.scope);
        case 'deleteOneHist':
            return typeof value.uuid === 'string';
        case 'clearHist':
        case 'webviewReady':
            return true;
        case 'moveResult':
            return typeof value.uuid === 'string' && typeof value.isNext === 'boolean';
        case 'consoleLog':
            return typeof value.log === 'string';
        default:
            return false;
    }
}

function isSearchParams(value: unknown): value is SearchParams {
    return isRecord(value)
        && typeof value.searchText === 'string'
        && typeof value.isCaseSensitive === 'boolean'
        && typeof value.isWholeWord === 'boolean'
        && typeof value.isRegex === 'boolean';
}

function isDraftTermList(value: unknown): value is DraftTerm[] {
    return Array.isArray(value) && value.every(term =>
        isRecord(term)
        && typeof term.uuid === 'string'
        && typeof term.color === 'string'
        && typeof term.searchText === 'string');
}

function isCommitList(value: unknown): value is CommitDraft[] {
    return Array.isArray(value) && value.every(item =>
        isRecord(item)
        && typeof item.draftUuid === 'string'
        && typeof item.uuid === 'string'
        && typeof item.color === 'string'
        && isSearchParams(item.searchParams));
}

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null;
}
