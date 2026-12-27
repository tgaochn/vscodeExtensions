import * as vscode from 'vscode';
import { HighlightViewProvider } from './highlight/highlightViewProvider';
import { LineMatchViewProvider } from './lineMatch/lineMatchViewProvider';
import { WorkspaceTextIndex } from './workspaceFiles';

export function activate(context: vscode.ExtensionContext): void {
    const index = new WorkspaceTextIndex();
    const highlight = new HighlightViewProvider(context.extensionUri, index);
    const lineMatch = new LineMatchViewProvider(context.extensionUri, index);

    const refreshWorkspace = (): void => {
        index.invalidate();
        highlight.onWorkspaceChanged();
        lineMatch.onWorkspaceChanged();
    };

    context.subscriptions.push(
        index,
        highlight,
        lineMatch,
        vscode.window.registerWebviewViewProvider(HighlightViewProvider.viewType, highlight, {
            webviewOptions: { retainContextWhenHidden: true },
        }),
        vscode.window.registerWebviewViewProvider(LineMatchViewProvider.viewType, lineMatch, {
            webviewOptions: { retainContextWhenHidden: true },
        }),
        vscode.commands.registerCommand('m0m0-34.focusHighlight', async () => {
            await vscode.commands.executeCommand(`${HighlightViewProvider.viewType}.focus`);
            highlight.focusSearchInput();
        }),
        vscode.commands.registerCommand('m0m0-34.focusLineMatch', async () => {
            await vscode.commands.executeCommand(`${LineMatchViewProvider.viewType}.focus`);
            lineMatch.focusSearchInput();
        }),
        vscode.window.onDidChangeActiveTextEditor(editor => {
            if (!editor) {
                return;
            }
            highlight.onEditorChanged(editor);
            lineMatch.onEditorChanged(editor);
        }),
        vscode.workspace.onDidChangeTextDocument(event => {
            highlight.onDocumentChanged(event.document);
            lineMatch.onDocumentChanged(event.document);
        }),
        vscode.workspace.onDidCreateFiles(refreshWorkspace),
        vscode.workspace.onDidDeleteFiles(refreshWorkspace),
        vscode.workspace.onDidRenameFiles(refreshWorkspace),
    );
}

export function deactivate(): void {
}
