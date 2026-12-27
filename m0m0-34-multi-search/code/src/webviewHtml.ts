import * as crypto from 'crypto';
import * as fs from 'fs';
import * as path from 'path';
import * as vscode from 'vscode';

export function loadWebviewHtml(
    webview: vscode.Webview,
    extensionUri: vscode.Uri,
    htmlFileName: string,
    mediaFiles: Record<string, string>,
): string {
    const mediaDir = path.join(extensionUri.fsPath, 'media');
    const html = fs.readFileSync(path.join(mediaDir, htmlFileName), 'utf8');
    const replacements: Record<string, string> = {
        nonce: createNonce(),
        cspSource: webview.cspSource,
    };
    for (const [key, fileName] of Object.entries(mediaFiles)) {
        const fileUri = vscode.Uri.file(path.join(mediaDir, fileName));
        replacements[key] = webview.asWebviewUri(fileUri).toString();
    }
    return html.replace(/\{\{([a-zA-Z0-9_]+)\}\}/g, (_full, key: string) => {
        return Object.prototype.hasOwnProperty.call(replacements, key) ? replacements[key] : '';
    });
}

function createNonce(): string {
    const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
    const bytes = crypto.randomBytes(32);
    let nonce = '';
    for (const byte of bytes) {
        nonce += alphabet[byte % alphabet.length];
    }
    return nonce;
}
