import * as vscode from 'vscode';
import { EditorPainter, groupRanges, PaintSet } from '../editorPaint';
import { SearchScope } from '../searchScope';
import { positionAtOffset } from '../textPosition';
import { WorkspaceFile, WorkspaceTextIndex } from '../workspaceFiles';
import { findMatches, SearchParams } from './searchCore';

const CURRENT_SEARCH_COLOR = 'rgba(255, 140, 0, 0.45)';
const MOVE_TARGET_COLOR = 'rgba(80, 170, 255, 0.8)';
const MAX_MATCHES = 5000;
export const CURRENT_UUID = 'current';

const EMPTY_PARAMS: SearchParams = {
    searchText: '',
    isCaseSensitive: false,
    isWholeWord: false,
    isRegex: false,
};

export interface DraftTerm {
    uuid: string;
    color: string;
    searchText: string;
}

export interface CommitDraft {
    draftUuid: string;
    uuid: string;
    color: string;
    searchParams: SearchParams;
}

export interface HistoryCount {
    uuid: string;
    count: number;
}

export interface ApplySummary {
    currentCount: number;
    history: HistoryCount[];
    limited: boolean;
}

interface MatchLocation {
    uri: vscode.Uri;
    range: vscode.Range;
}

interface HistoryItem {
    uuid: string;
    params: SearchParams;
    decoration: vscode.TextEditorDecorationType;
    locations: MatchLocation[];
    currentIndex: number | null;
    generation: number;
}

interface LocatedMatches {
    locations: MatchLocation[];
    currentIndex: number | null;
    setIndex: (index: number) => void;
}

export class SearchHandler implements vscode.Disposable {
    private readonly painter = new EditorPainter();
    private readonly currentDecoration: vscode.TextEditorDecorationType;
    private readonly moveDecoration: vscode.TextEditorDecorationType;
    private currentParams: SearchParams = { ...EMPTY_PARAMS };
    private currentLocations: MatchLocation[] = [];
    private drafts: HistoryItem[] = [];
    private draftLocations: MatchLocation[] = [];
    private currentIndex: number | null = null;
    private currentGeneration = 0;
    private moveLocation: MatchLocation | undefined;
    private moveOwner = '';
    private items: HistoryItem[] = [];
    private scope: SearchScope = 'workspace';
    private limited = false;
    private used = false;
    private disposed = false;

    constructor(private readonly index: WorkspaceTextIndex) {
        this.currentDecoration = vscode.window.createTextEditorDecorationType(highlightOptions(CURRENT_SEARCH_COLOR));
        this.moveDecoration = vscode.window.createTextEditorDecorationType({
            ...highlightOptions(MOVE_TARGET_COLOR),
            fontWeight: 'bold',
        });
    }

    async searchCurrent(
        editor: vscode.TextEditor | undefined,
        params: SearchParams,
        terms: readonly DraftTerm[],
        scope: SearchScope,
    ): Promise<number | null> {
        const generation = ++this.currentGeneration;
        this.scope = scope;
        this.used = true;
        this.currentParams = cloneParams(params);
        this.currentIndex = null;
        this.clearMove();
        const activeTerms = terms.filter(term => term.searchText !== '');
        if (activeTerms.length === 0) {
            this.clearDrafts();
            this.currentLocations = [];
            if (this.items.length === 0) {
                this.limited = false;
            }
            this.paint();
            return 0;
        }
        // One term keeps the single unsaved highlight. Several terms each get their own color.
        if (activeTerms.length === 1) {
            this.clearDrafts();
            this.currentParams = { ...cloneParams(params), searchText: activeTerms[0].searchText };
            const loaded = await this.sources(editor);
            if (generation !== this.currentGeneration || this.disposed) {
                return null;
            }
            const matched = this.matchAll(loaded.files, this.currentParams);
            this.currentLocations = matched.locations;
            this.limited = loaded.truncated || matched.limited || this.historyLimited();
            this.paint();
            return this.currentLocations.length;
        }
        this.currentLocations = [];
        const loaded = await this.sources(editor);
        if (generation !== this.currentGeneration || this.disposed) {
            return null;
        }
        this.replaceDrafts(activeTerms, params, loaded.files);
        this.limited = loaded.truncated || this.draftsLimited(loaded.files, params) || this.historyLimited();
        this.paint();
        return this.draftLocations.length;
    }

    async commitDrafts(
        editor: vscode.TextEditor | undefined,
        entries: readonly CommitDraft[],
        scope: SearchScope,
    ): Promise<HistoryCount[] | null> {
        const generation = ++this.currentGeneration;
        this.scope = scope;
        this.used = true;
        const counts: HistoryCount[] = [];
        const pending: HistoryItem[] = [];
        for (const entry of entries) {
            const draftIndex = this.drafts.findIndex(draft =>
                draft.uuid === entry.draftUuid && draft.params.searchText === entry.searchParams.searchText);
            if (draftIndex >= 0) {
                const draft = this.drafts.splice(draftIndex, 1)[0];
                draft.uuid = entry.uuid;
                draft.params = cloneParams(entry.searchParams);
                this.items.push(draft);
                counts.push({ uuid: entry.uuid, count: draft.locations.length });
                continue;
            }
            const item = this.createItem(entry.uuid, entry.color, entry.searchParams);
            this.items.push(item);
            pending.push(item);
        }
        this.clearDrafts();
        this.currentParams = { ...EMPTY_PARAMS };
        this.currentLocations = [];
        this.currentIndex = null;
        this.clearMove();
        if (pending.length > 0) {
            const loaded = await this.sources(editor);
            if (generation !== this.currentGeneration || this.disposed) {
                return null;
            }
            for (const item of pending) {
                if (!this.items.includes(item)) {
                    continue;
                }
                const matched = this.matchAll(loaded.files, item.params);
                item.locations = matched.locations;
                this.limited = this.limited || loaded.truncated || matched.limited;
                counts.push({ uuid: item.uuid, count: item.locations.length });
            }
        }
        this.paint();
        return counts;
    }

    async addHistory(
        editor: vscode.TextEditor | undefined,
        uuid: string,
        color: string,
        params: SearchParams,
        scope: SearchScope,
    ): Promise<number | null> {
        this.scope = scope;
        this.used = true;
        this.clearDrafts();
        const item: HistoryItem = {
            uuid,
            params: cloneParams(params),
            decoration: vscode.window.createTextEditorDecorationType(highlightOptions(color)),
            locations: [],
            currentIndex: null,
            generation: 0,
        };
        this.items.push(item);
        this.currentParams = { ...EMPTY_PARAMS };
        this.currentLocations = [];
        this.currentIndex = null;
        this.clearMove();
        const generation = ++item.generation;
        const loaded = await this.sources(editor);
        if (item.generation !== generation || this.disposed || !this.items.includes(item)) {
            return null;
        }
        const matched = this.matchAll(loaded.files, item.params);
        item.locations = matched.locations;
        this.limited = loaded.truncated || matched.limited;
        this.paint();
        return item.locations.length;
    }

    async updateHistory(
        editor: vscode.TextEditor | undefined,
        uuid: string,
        params: SearchParams,
        scope: SearchScope,
    ): Promise<number | null> {
        const item = this.items.find(entry => entry.uuid === uuid);
        if (!item) {
            return null;
        }
        this.scope = scope;
        this.used = true;
        item.params = cloneParams(params);
        item.currentIndex = null;
        if (this.moveOwner === uuid) {
            this.clearMove();
        }
        const generation = ++item.generation;
        const loaded = await this.sources(editor);
        if (item.generation !== generation || this.disposed || !this.items.includes(item)) {
            return null;
        }
        const matched = this.matchAll(loaded.files, item.params);
        item.locations = matched.locations;
        this.limited = loaded.truncated || matched.limited;
        this.paint();
        return item.locations.length;
    }

    async setScope(editor: vscode.TextEditor | undefined, scope: SearchScope): Promise<ApplySummary | null> {
        this.scope = scope;
        this.used = true;
        if (!this.hasWork()) {
            this.limited = false;
            this.currentLocations = [];
            this.paint();
            return { currentCount: 0, history: [], limited: false };
        }
        return this.recompute(editor);
    }

    deleteHistory(uuid: string): void {
        const index = this.items.findIndex(entry => entry.uuid === uuid);
        if (index < 0) {
            return;
        }
        const removed = this.items.splice(index, 1)[0];
        removed.generation++;
        removed.decoration.dispose();
        if (this.moveOwner === uuid) {
            this.clearMove();
        }
        this.paint();
    }

    clearHistory(): void {
        for (const item of this.items) {
            item.generation++;
            item.decoration.dispose();
        }
        this.items = [];
        this.clearDrafts();
        this.currentParams = { ...EMPTY_PARAMS };
        this.currentLocations = [];
        this.currentIndex = null;
        this.currentGeneration++;
        this.clearMove();
        this.limited = false;
        this.paint();
    }

    async move(uuid: string, isNext: boolean): Promise<number> {
        const located = this.locate(uuid);
        if (!located || located.locations.length === 0) {
            return -1;
        }
        const nextIndex = stepIndex(located.currentIndex, located.locations.length, isNext);
        located.setIndex(nextIndex);
        const location = located.locations[nextIndex];
        this.moveOwner = uuid;
        this.moveLocation = location;
        await revealLocation(location);
        this.paint();
        return nextIndex;
    }

    onEditorChanged(editor: vscode.TextEditor): ApplySummary | null {
        if (!this.used || !this.hasWork()) {
            return null;
        }
        if (this.scope === 'workspace') {
            this.paint();
            return null;
        }
        return this.applyFile(editor);
    }

    onDocumentChanged(document: vscode.TextDocument): ApplySummary | null {
        if (!this.used || !this.hasWork()) {
            return null;
        }
        if (this.scope === 'file') {
            const editor = vscode.window.activeTextEditor;
            if (!editor || editor.document !== document) {
                return null;
            }
            return this.applyFile(editor);
        }
        if (document.uri.scheme !== 'file') {
            return null;
        }
        this.index.updateOpenDocument(document);
        const previousCurrent = this.locationAt(this.navigationLocations(), this.currentIndex);
        if (this.drafts.length > 0) {
            for (const draft of this.drafts) {
                draft.locations = replaceFileMatches(
                    draft.locations,
                    document.uri,
                    locationsForText(document.uri, document.getText(), draft.params),
                );
            }
            this.draftLocations = this.drafts.flatMap(draft => draft.locations);
            this.currentLocations = [];
        } else {
            this.currentLocations = replaceFileMatches(
                this.currentLocations,
                document.uri,
                locationsForText(document.uri, document.getText(), this.currentParams),
            );
        }
        this.currentIndex = restoreIndex(this.navigationLocations(), previousCurrent);
        const history: HistoryCount[] = [];
        for (const item of this.items) {
            const previous = this.locationAt(item.locations, item.currentIndex);
            item.locations = replaceFileMatches(
                item.locations,
                document.uri,
                locationsForText(document.uri, document.getText(), item.params),
            );
            item.currentIndex = restoreIndex(item.locations, previous);
            history.push({ uuid: item.uuid, count: item.locations.length });
        }
        this.moveLocation = this.locationAt(this.locationsForOwner(), this.indexForOwner()) ?? undefined;
        this.paint();
        return {
            currentCount: this.currentCount(),
            history,
            limited: this.limited,
        };
    }

    async onWorkspaceChanged(editor: vscode.TextEditor | undefined): Promise<ApplySummary | null> {
        if (!this.used || !this.hasWork() || this.scope !== 'workspace') {
            return null;
        }
        return this.recompute(editor);
    }

    note(): string {
        if (this.scope === 'file' && this.hasWork() && !vscode.window.activeTextEditor) {
            return 'Open a file to search the current file.';
        }
        const hasOpenFile = vscode.workspace.textDocuments.some(document => document.uri.scheme === 'file');
        if (this.scope === 'workspace' && this.hasWork() && !vscode.workspace.workspaceFolders?.length && !hasOpenFile) {
            return 'Open a folder to search the workspace.';
        }
        if (!this.limited) {
            return '';
        }
        return this.scope === 'workspace'
            ? 'Workspace search was limited to the first set of text files.'
            : 'Showing the first 5000 matches.';
    }

    dispose(): void {
        if (this.disposed) {
            return;
        }
        this.disposed = true;
        this.currentGeneration++;
        this.painter.clear(this.paintSets());
        this.currentDecoration.dispose();
        this.moveDecoration.dispose();
        this.clearDrafts();
        for (const item of this.items) {
            item.generation++;
            item.decoration.dispose();
        }
        this.items = [];
    }

    private async recompute(editor: vscode.TextEditor | undefined): Promise<ApplySummary | null> {
        const generation = ++this.currentGeneration;
        const loaded = await this.sources(editor);
        if (generation !== this.currentGeneration || this.disposed) {
            return null;
        }
        this.currentIndex = null;
        this.clearMove();
        let limited = loaded.truncated;
        if (this.drafts.length > 0) {
            this.currentLocations = [];
            this.draftLocations = [];
            for (const draft of this.drafts) {
                const matched = this.matchAll(loaded.files, draft.params);
                draft.locations = matched.locations;
                this.draftLocations.push(...draft.locations);
                limited = limited || matched.limited;
            }
        } else {
            const current = this.matchAll(loaded.files, this.currentParams);
            this.currentLocations = current.locations;
            limited = limited || current.limited;
        }
        const history: HistoryCount[] = [];
        for (const item of this.items) {
            item.generation++;
            const matched = this.matchAll(loaded.files, item.params);
            item.locations = matched.locations;
            item.currentIndex = null;
            limited = limited || matched.limited;
            history.push({ uuid: item.uuid, count: item.locations.length });
        }
        this.limited = limited;
        this.paint();
        return { currentCount: this.currentCount(), history, limited };
    }

    private applyFile(editor: vscode.TextEditor): ApplySummary {
        this.currentGeneration++;
        const file = { uri: editor.document.uri, text: editor.document.getText() };
        this.currentIndex = null;
        this.clearMove();
        let limited = false;
        if (this.drafts.length > 0) {
            this.currentLocations = [];
            this.draftLocations = [];
            for (const draft of this.drafts) {
                const matched = this.matchAll([file], draft.params);
                draft.locations = matched.locations;
                this.draftLocations.push(...draft.locations);
                limited = limited || matched.limited;
            }
        } else {
            const current = this.matchAll([file], this.currentParams);
            this.currentLocations = current.locations;
            limited = current.limited;
        }
        const history: HistoryCount[] = [];
        for (const item of this.items) {
            item.generation++;
            const matched = this.matchAll([file], item.params);
            item.locations = matched.locations;
            item.currentIndex = null;
            limited = limited || matched.limited;
            history.push({ uuid: item.uuid, count: item.locations.length });
        }
        this.limited = limited;
        this.paint();
        return { currentCount: this.currentCount(), history, limited: this.limited };
    }

    private async sources(editor: vscode.TextEditor | undefined): Promise<{ files: WorkspaceFile[]; truncated: boolean }> {
        if (this.scope === 'file') {
            if (!editor) {
                return { files: [], truncated: false };
            }
            return { files: [{ uri: editor.document.uri, text: editor.document.getText() }], truncated: false };
        }
        return this.index.files();
    }

    private matchAll(files: readonly WorkspaceFile[], params: SearchParams): { locations: MatchLocation[]; limited: boolean } {
        if (params.searchText === '') {
            return { locations: [], limited: false };
        }
        const locations: MatchLocation[] = [];
        for (const file of files) {
            for (const location of locationsForText(file.uri, file.text, params)) {
                locations.push(location);
                if (locations.length >= MAX_MATCHES) {
                    return { locations, limited: true };
                }
            }
        }
        return { locations, limited: false };
    }

    private hasWork(): boolean {
        return this.currentParams.searchText !== '' || this.items.length > 0 || this.drafts.length > 0;
    }

    private currentCount(): number {
        return this.navigationLocations().length;
    }

    private navigationLocations(): MatchLocation[] {
        return this.drafts.length > 0 ? this.draftLocations : this.currentLocations;
    }

    private clearDrafts(): void {
        for (const draft of this.drafts) {
            draft.generation++;
            draft.decoration.dispose();
        }
        this.drafts = [];
        this.draftLocations = [];
    }

    private replaceDrafts(terms: readonly DraftTerm[], flags: SearchParams, files: readonly WorkspaceFile[]): void {
        const next: HistoryItem[] = [];
        for (const term of terms) {
            const params = { ...cloneParams(flags), searchText: term.searchText };
            let draft = this.drafts.find(item => item.uuid === term.uuid);
            if (!draft) {
                draft = this.createItem(term.uuid, term.color, params);
            } else {
                draft.params = params;
            }
            const matched = this.matchAll(files, params);
            draft.locations = matched.locations;
            next.push(draft);
        }
        for (const draft of this.drafts) {
            if (!next.includes(draft)) {
                draft.generation++;
                draft.decoration.dispose();
            }
        }
        this.drafts = next;
        this.draftLocations = next.flatMap(draft => draft.locations);
    }

    private draftsLimited(_files: readonly WorkspaceFile[], _flags: SearchParams): boolean {
        return this.draftLocations.length >= MAX_MATCHES;
    }

    private historyLimited(): boolean {
        return this.items.some(item => item.locations.length >= MAX_MATCHES);
    }

    private createItem(uuid: string, color: string, params: SearchParams): HistoryItem {
        return {
            uuid,
            params: cloneParams(params),
            decoration: vscode.window.createTextEditorDecorationType(highlightOptions(color || CURRENT_SEARCH_COLOR)),
            locations: [],
            currentIndex: null,
            generation: 0,
        };
    }

    private clearMove(): void {
        this.moveLocation = undefined;
        this.moveOwner = '';
    }

    private locate(uuid: string): LocatedMatches | null {
        if (uuid === CURRENT_UUID) {
            return {
                locations: this.navigationLocations(),
                currentIndex: this.currentIndex,
                setIndex: index => {
                    this.currentIndex = index;
                },
            };
        }
        const item = this.items.find(entry => entry.uuid === uuid);
        if (!item) {
            return null;
        }
        return {
            locations: item.locations,
            currentIndex: item.currentIndex,
            setIndex: index => {
                item.currentIndex = index;
            },
        };
    }

    private locationAt(locations: readonly MatchLocation[], index: number | null): MatchLocation | undefined {
        if (index === null || index < 0 || index >= locations.length) {
            return undefined;
        }
        return locations[index];
    }

    private locationsForOwner(): MatchLocation[] {
        if (this.moveOwner === CURRENT_UUID) {
            return this.navigationLocations();
        }
        return this.items.find(item => item.uuid === this.moveOwner)?.locations ?? [];
    }

    private indexForOwner(): number | null {
        if (this.moveOwner === CURRENT_UUID) {
            return this.currentIndex;
        }
        return this.items.find(item => item.uuid === this.moveOwner)?.currentIndex ?? null;
    }

    private paint(): void {
        this.painter.paintAll(this.paintSets());
    }

    private paintSets(): PaintSet[] {
        const moveLocations = this.moveLocation ? [this.moveLocation] : [];
        return [
            { decoration: this.moveDecoration, rangesByUri: groupRanges(moveLocations) },
            { decoration: this.currentDecoration, rangesByUri: groupRanges(this.currentLocations) },
            ...this.drafts.map(item => ({ decoration: item.decoration, rangesByUri: groupRanges(item.locations) })),
            ...this.items.map(item => ({ decoration: item.decoration, rangesByUri: groupRanges(item.locations) })),
        ];
    }
}

function locationsForText(uri: vscode.Uri, text: string, params: SearchParams): MatchLocation[] {
    return findMatches(text, params).map(match => {
        const start = positionAtOffset(text, match.startIndex);
        const end = positionAtOffset(text, match.endIndex);
        return {
            uri,
            range: new vscode.Range(start.line, start.character, end.line, end.character),
        };
    });
}

function replaceFileMatches(existing: readonly MatchLocation[], uri: vscode.Uri, fresh: readonly MatchLocation[]): MatchLocation[] {
    const key = uri.toString();
    return existing
        .filter(location => location.uri.toString() !== key)
        .concat(fresh)
        .sort(compareLocations);
}

function restoreIndex(locations: readonly MatchLocation[], previous: MatchLocation | undefined): number | null {
    if (!previous) {
        return null;
    }
    const index = locations.findIndex(location => sameLocation(location, previous));
    return index >= 0 ? index : null;
}

function sameLocation(left: MatchLocation, right: MatchLocation): boolean {
    return left.uri.toString() === right.uri.toString() && left.range.start.isEqual(right.range.start);
}

function compareLocations(left: MatchLocation, right: MatchLocation): number {
    const path = left.uri.toString().localeCompare(right.uri.toString());
    if (path !== 0) {
        return path;
    }
    if (left.range.start.line !== right.range.start.line) {
        return left.range.start.line - right.range.start.line;
    }
    return left.range.start.character - right.range.start.character;
}

async function revealLocation(location: MatchLocation): Promise<void> {
    const document = await vscode.workspace.openTextDocument(location.uri);
    const editor = await vscode.window.showTextDocument(document, {
        preview: true,
        selection: new vscode.Selection(location.range.start, location.range.end),
    });
    editor.revealRange(location.range, vscode.TextEditorRevealType.InCenterIfOutsideViewport);
}

function cloneParams(params: SearchParams): SearchParams {
    return {
        searchText: params.searchText,
        isCaseSensitive: params.isCaseSensitive,
        isWholeWord: params.isWholeWord,
        isRegex: params.isRegex,
    };
}

function highlightOptions(color: string): vscode.DecorationRenderOptions {
    return {
        backgroundColor: color,
        rangeBehavior: vscode.DecorationRangeBehavior.ClosedClosed,
        overviewRulerColor: color,
        overviewRulerLane: vscode.OverviewRulerLane.Full,
    };
}

function stepIndex(current: number | null, length: number, isNext: boolean): number {
    if (length === 0) {
        return -1;
    }
    if (current === null || current < 0 || current >= length) {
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
