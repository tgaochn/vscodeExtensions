(function () {
    'use strict';

    const vscode = acquireVsCodeApi();
    const DEBOUNCE_MS = 500;
    const saved = vscode.getState() || {};
    const state = {
        keywordsText: typeof saved.keywordsText === 'string' ? saved.keywordsText : '',
        isCaseSensitive: Boolean(saved.isCaseSensitive),
        isWholeWord: Boolean(saved.isWholeWord),
        matchMode: saved.matchMode === 'any' ? 'any' : 'all',
        keepOrder: Boolean(saved.keepOrder),
        scope: saved.scope === 'file' ? 'file' : 'workspace',
    };

    function post(message) {
        vscode.postMessage(message);
    }

    function saveState() {
        vscode.setState(state);
    }

    function requiredElement(id) {
        const element = document.getElementById(id);
        if (!element) {
            throw new Error('Missing element: ' + id);
        }
        return element;
    }

    function setPressed(button, pressed) {
        button.classList.toggle('pressed', pressed);
        button.setAttribute('aria-pressed', pressed ? 'true' : 'false');
    }

    function init() {
        const input = requiredElement('search-input');
        const caseButton = requiredElement('is-case-sensitive');
        const wordButton = requiredElement('is-whole-word');
        const modeButton = requiredElement('match-mode');
        const orderButton = requiredElement('keep-order');
        const scopeButton = requiredElement('search-scope');
        const positionEl = requiredElement('current-result-move');
        const totalEl = requiredElement('current-result-count');
        const list = requiredElement('match-list');
        let timer = null;

        input.value = state.keywordsText;

        function syncControls() {
            setPressed(caseButton, state.isCaseSensitive);
            setPressed(wordButton, state.isWholeWord);
            orderButton.textContent = state.keepOrder ? 'ORD' : 'OFF';
            modeButton.textContent = state.matchMode === 'all' ? 'ALL' : 'ANY';
            modeButton.title = state.matchMode === 'all'
                ? 'All keywords must appear on the line. Click to match any keyword.'
                : 'Any keyword may appear on the line. Click to require all keywords.';
            orderButton.disabled = state.matchMode !== 'all';
            orderButton.title = state.matchMode === 'all'
                ? (state.keepOrder
                    ? 'Order is required. Click to allow any keyword order.'
                    : 'Any keyword order. Click to require the typed order.')
                : 'Keyword order applies only when matching all keywords. The button still shows ORD or OFF.';
            scopeButton.textContent = state.scope === 'workspace' ? 'WS' : 'FILE';
            scopeButton.title = state.scope === 'workspace'
                ? 'Searching the whole workspace. Click to search the current file.'
                : 'Searching the current file. Click to search the whole workspace.';
        }

        function publishSearch() {
            state.keywordsText = input.value;
            saveState();
            post({
                type: 'search',
                keywordsText: state.keywordsText,
                isCaseSensitive: state.isCaseSensitive,
                isWholeWord: state.isWholeWord,
                matchMode: state.matchMode,
                keepOrder: state.keepOrder,
                scope: state.scope,
            });
        }

        function searchNow() {
            if (timer !== null) {
                clearTimeout(timer);
                timer = null;
            }
            publishSearch();
        }

        function scheduleSearch() {
            if (timer !== null) {
                clearTimeout(timer);
            }
            timer = setTimeout(function () {
                timer = null;
                publishSearch();
            }, DEBOUNCE_MS);
        }

        function statusItem(text) {
            const item = document.createElement('li');
            item.className = 'status-text';
            item.textContent = text;
            return item;
        }

        function renderResult(message) {
            positionEl.textContent = String(message.position || 0);
            totalEl.textContent = String(message.total || 0);
            list.replaceChildren();
            if (message.note) {
                list.appendChild(statusItem(message.note));
            }
            if (input.value.trim() === '') {
                return;
            }
            if (!message.total) {
                if (!message.note) {
                    list.appendChild(statusItem('No matching lines.'));
                }
                return;
            }
            if (message.truncated) {
                list.appendChild(statusItem('Showing ' + message.items.length + ' of ' + message.total + ' matching lines.'));
            }
            const activeIndex = message.position > 0 ? message.position - 1 : -1;
            for (const item of message.items) {
                const row = document.createElement('li');
                row.className = 'match-entry' + (item.index === activeIndex ? ' active' : '');
                row.addEventListener('click', function () {
                    post({ type: 'jump', index: item.index });
                });
                if (item.path) {
                    const filePath = document.createElement('span');
                    filePath.className = 'file-path';
                    filePath.textContent = item.path;
                    filePath.title = item.path;
                    row.appendChild(filePath);
                }
                const lineNumber = document.createElement('span');
                lineNumber.className = 'line-number';
                lineNumber.textContent = String(item.line);
                const lineText = document.createElement('span');
                lineText.className = 'line-text';
                lineText.innerHTML = item.html;
                row.append(lineNumber, lineText);
                list.appendChild(row);
            }
            const active = list.querySelector('.match-entry.active');
            if (active) {
                active.scrollIntoView({ block: 'nearest' });
            }
        }

        caseButton.addEventListener('click', function () {
            state.isCaseSensitive = !state.isCaseSensitive;
            syncControls();
            searchNow();
        });
        wordButton.addEventListener('click', function () {
            state.isWholeWord = !state.isWholeWord;
            syncControls();
            searchNow();
        });
        modeButton.addEventListener('click', function () {
            state.matchMode = state.matchMode === 'all' ? 'any' : 'all';
            syncControls();
            searchNow();
        });
        orderButton.addEventListener('click', function () {
            if (state.matchMode !== 'all') {
                return;
            }
            state.keepOrder = !state.keepOrder;
            syncControls();
            searchNow();
        });
        scopeButton.addEventListener('click', function () {
            state.scope = state.scope === 'workspace' ? 'file' : 'workspace';
            syncControls();
            searchNow();
        });
        input.addEventListener('input', function () {
            state.keywordsText = input.value;
            saveState();
            scheduleSearch();
        });
        input.addEventListener('keydown', function (event) {
            if (event.key === 'Enter') {
                event.preventDefault();
                searchNow();
            }
        });
        document.querySelector('.executeSearch').addEventListener('click', searchNow);
        document.querySelector('.clearHist').addEventListener('click', function () {
            input.value = '';
            searchNow();
        });
        requiredElement('current-next-result').addEventListener('click', function () {
            post({ type: 'move', isNext: true });
        });
        requiredElement('current-prev-result').addEventListener('click', function () {
            post({ type: 'move', isNext: false });
        });

        window.addEventListener('message', function (event) {
            const message = event.data;
            if (!message || typeof message.type !== 'string') {
                return;
            }
            if (message.type === 'lineMatchResult') {
                renderResult(message);
            } else if (message.type === 'focusSearchInput') {
                input.focus();
            }
        });

        syncControls();
        post({ type: 'webviewReady' });
        searchNow();
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }
})();
