import * as vscode from 'vscode';
import { normalizeNewlines } from './textPosition';

const MAX_FILES = 2500;
const MAX_FILE_BYTES = 512 * 1024;
const MAX_TOTAL_BYTES = 32 * 1024 * 1024;
const READ_CONCURRENCY = 8;

const BINARY_EXTENSIONS = new Set([
    'png', 'jpg', 'jpeg', 'gif', 'webp', 'ico', 'bmp', 'pdf', 'zip', 'gz', 'tgz', '7z', 'rar',
    'exe', 'dll', 'so', 'dylib', 'woff', 'woff2', 'ttf', 'eot', 'mp3', 'mp4', 'mov', 'avi',
    'wasm', 'bin', 'obj', 'class', 'jar', 'pyc', 'vsix',
]);

export interface WorkspaceFile {
    uri: vscode.Uri;
    text: string;
}

export interface WorkspaceLoad {
    files: WorkspaceFile[];
    truncated: boolean;
}

export class WorkspaceTextIndex implements vscode.Disposable {
    private cached: WorkspaceFile[] | null = null;
    private truncated = false;
    private generation = 0;
    private disposed = false;

    async files(): Promise<WorkspaceLoad> {
        while (!this.disposed) {
            if (this.cached) {
                return { files: this.cached, truncated: this.truncated };
            }
            const loaded = await this.load(this.generation);
            if (loaded) {
                return loaded;
            }
        }
        return { files: [], truncated: false };
    }

    updateOpenDocument(document: vscode.TextDocument): void {
        if (!this.cached || document.uri.scheme !== 'file') {
            return;
        }
        const key = document.uri.toString();
        const next = { uri: document.uri, text: document.getText() };
        const index = this.cached.findIndex(file => file.uri.toString() === key);
        if (index >= 0) {
            this.cached[index] = next;
            return;
        }
        this.cached.push(next);
    }

    invalidate(): void {
        this.generation++;
        this.cached = null;
        this.truncated = false;
    }

    dispose(): void {
        this.disposed = true;
        this.invalidate();
    }

    private async load(generation: number): Promise<WorkspaceLoad | null> {
        if (!vscode.workspace.workspaceFolders?.length) {
            return this.commit(generation, openFileDocuments(), false);
        }
        const uris = await vscode.workspace.findFiles('**/*', excludeGlob(), MAX_FILES);
        if (this.generation !== generation) {
            return null;
        }
        const files: WorkspaceFile[] = [];
        let totalBytes = 0;
        let truncated = uris.length >= MAX_FILES;
        let cursor = 0;

        const worker = async (): Promise<void> => {
            while (cursor < uris.length && totalBytes < MAX_TOTAL_BYTES && this.generation === generation) {
                const uri = uris[cursor];
                cursor++;
                const file = await readTextFile(uri);
                if (!file || this.generation !== generation) {
                    continue;
                }
                if (totalBytes + file.text.length > MAX_TOTAL_BYTES) {
                    truncated = true;
                    cursor = uris.length;
                    return;
                }
                totalBytes += file.text.length;
                files.push(file);
            }
        };

        await Promise.all(Array.from({ length: READ_CONCURRENCY }, () => worker()));
        if (this.generation !== generation) {
            return null;
        }
        const merged = overlayOpenDocuments(files);
        merged.sort((left, right) => left.uri.fsPath.localeCompare(right.uri.fsPath));
        return this.commit(generation, merged, truncated);
    }

    private commit(generation: number, files: WorkspaceFile[], truncated: boolean): WorkspaceLoad | null {
        if (this.generation !== generation || this.disposed) {
            return null;
        }
        this.cached = files;
        this.truncated = truncated;
        return { files, truncated };
    }
}

async function readTextFile(uri: vscode.Uri): Promise<WorkspaceFile | null> {
    if (isSkippedPath(uri)) {
        return null;
    }
    try {
        const stat = await vscode.workspace.fs.stat(uri);
        if ((stat.type & vscode.FileType.File) === 0 || stat.size > MAX_FILE_BYTES || stat.size === 0) {
            return null;
        }
        const bytes = await vscode.workspace.fs.readFile(uri);
        if (bytes.includes(0)) {
            return null;
        }
        return { uri, text: normalizeNewlines(new TextDecoder('utf-8', { fatal: false }).decode(bytes)) };
    } catch {
        return null;
    }
}

function overlayOpenDocuments(files: WorkspaceFile[]): WorkspaceFile[] {
    const merged = new Map(files.map(file => [file.uri.toString(), file]));
    for (const document of vscode.workspace.textDocuments) {
        if (document.uri.scheme !== 'file') {
            continue;
        }
        merged.set(document.uri.toString(), { uri: document.uri, text: document.getText() });
    }
    return [...merged.values()];
}

function openFileDocuments(): WorkspaceFile[] {
    return vscode.workspace.textDocuments
        .filter(document => document.uri.scheme === 'file')
        .map(document => ({ uri: document.uri, text: document.getText() }));
}

function excludeGlob(): string {
    const patterns = new Set<string>(['**/.git/**', '**/.svn/**', '**/.hg/**']);
    for (const section of ['files', 'search']) {
        const exclude = vscode.workspace.getConfiguration(section).get<Record<string, unknown>>('exclude') ?? {};
        for (const [pattern, enabled] of Object.entries(exclude)) {
            if (enabled !== true || /[,{}]/.test(pattern)) {
                continue;
            }
            patterns.add(pattern);
            if (!pattern.endsWith('/**')) {
                patterns.add(`${pattern}/**`);
            }
        }
    }
    return `{${[...patterns].join(',')}}`;
}

function isSkippedPath(uri: vscode.Uri): boolean {
    const path = uri.path.replace(/\\/g, '/').toLowerCase();
    if (path.includes('/node_modules/') || path.includes('/.git/')) {
        return true;
    }
    const slash = path.lastIndexOf('/');
    const name = slash >= 0 ? path.slice(slash + 1) : path;
    const dot = name.lastIndexOf('.');
    if (dot < 0) {
        return false;
    }
    return BINARY_EXTENSIONS.has(name.slice(dot + 1));
}
