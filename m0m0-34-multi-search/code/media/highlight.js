(function () {
    'use strict';

    const vscode = acquireVsCodeApi();
    const COLORS = [
        'rgba(255, 0, 0, 0.5)',
        'rgba(255, 165, 0, 0.5)',
        'rgba(255, 255, 0, 0.5)',
        'rgba(0, 128, 0, 0.5)',
        'rgba(0, 255, 255, 0.5)',
        'rgba(0, 0, 255, 0.5)',
        'rgba(128, 0, 128, 0.5)',
    ];
    const OPTIONS = [
        { key: 'isCaseSensitive', icon: 'case-sensitive', id: 'is-case-sensitive', title: 'Match case' },
        { key: 'isWholeWord', icon: 'whole-word', id: 'is-whole-word', title: 'Match whole word' },
        { key: 'isRegex', icon: 'regex', id: 'is-regex', title: 'Use regular expression' },
    ];
    const DEBOUNCE_MS = 500;

    const state = {
        searchHist: [],
        count: 0,
        isCaseSensitive: false,
        isWholeWord: false,
        isRegex: false,
        scope: 'workspace',
        splitWords: true,
    };

    function post(message) {
        vscode.postMessage(message);
    }

    function debounce(callback, delayMs) {
        let timeoutId = null;
        return function () {
            if (timeoutId !== null) {
                clearTimeout(timeoutId);
            }
            timeoutId = setTimeout(function () {
                timeoutId = null;
                callback();
            }, delayMs);
        };
    }

    function requiredElement(id) {
        const element = document.getElementById(id);
        if (!element) {
            throw new Error('Missing element: ' + id);
        }
        return element;
    }

    function newUuid() {
        return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function (placeholder) {
            const randomNibble = (Math.random() * 16) | 0;
            const hexValue = placeholder === 'x' ? randomNibble : (randomNibble & 0x3) | 0x8;
            return hexValue.toString(16);
        });
    }

    function icon(name) {
        const container = document.createElement('div');
        container.className = 'icon';
        const image = document.createElement('i');
        image.className = 'codicon codicon-' + name;
        container.appendChild(image);
        return container;
    }

    function setPressed(button, pressed) {
        button.classList.toggle('pressed', pressed);
        button.setAttribute('aria-pressed', pressed ? 'true' : 'false');
    }

    function paramsFrom(searchText) {
        return {
            searchText: searchText,
            isCaseSensitive: state.isCaseSensitive,
            isWholeWord: state.isWholeWord,
            isRegex: state.isRegex,
        };
    }

    function syncScope(button) {
        button.textContent = state.scope === 'workspace' ? 'WS' : 'FILE';
        button.title = state.scope === 'workspace'
            ? 'Searching the whole workspace. Click to search the current file.'
            : 'Searching the current file. Click to search the whole workspace.';
    }

    function termsFrom(text) {
        if (!state.splitWords) {
            if (text === '') {
                return [];
            }
            return [{ uuid: 'current', color: '', searchText: text }];
        }
        const parts = text.trim().split(/\s+/).filter(function (part) {
            return part !== '';
        });
        if (parts.length <= 1) {
            if (parts.length === 0) {
                return [];
            }
            return [{ uuid: 'current', color: '', searchText: parts[0] }];
        }
        return parts.map(function (searchText, index) {
            return {
                uuid: 'draft-' + index,
                color: COLORS[(state.count + index) % COLORS.length],
                searchText: searchText,
            };
        });
    }

    function syncSplit(button, input) {
        button.textContent = state.splitWords ? 'EACH' : 'ONE';
        button.title = state.splitWords
            ? 'Each word is a separate highlight. Click to treat the whole text as one keyword.'
            : 'The whole text is one keyword. Click to highlight each word separately.';
        input.placeholder = state.splitWords ? 'word1 word2' : '';
    }

    function postCurrent(searchText) {
        post({
            type: 'currentSearch',
            searchParams: paramsFrom(searchText),
            terms: termsFrom(searchText),
            scope: state.scope,
        });
    }

    function init() {
        const searchInput = requiredElement('search-input');
        const colorList = document.querySelector('.color-list');

        function renderHistory() {
            colorList.replaceChildren();
            for (const searchItem of state.searchHist) {
                colorList.appendChild(createHistoryItem(searchItem));
            }
        }

        function createHistoryItem(searchItem) {
            const listItem = document.createElement('li');
            listItem.className = 'color-entry';

            const colorPreview = document.createElement('div');
            colorPreview.className = 'color-preview';
            colorPreview.style.backgroundColor = searchItem.color;
            listItem.appendChild(colorPreview);

            const input = document.createElement('input');
            input.className = 'color-input';
            input.type = 'text';
            input.spellcheck = false;
            input.value = searchItem.searchParams.searchText;
            input.addEventListener('input', debounce(function () {
                if (!state.searchHist.includes(searchItem)) {
                    return;
                }
                searchItem.searchParams.searchText = input.value;
                post({
                    type: 'changeHist',
                    uuid: searchItem.uuid,
                    color: searchItem.color,
                    searchParams: searchItem.searchParams,
                    scope: state.scope,
                });
            }, DEBOUNCE_MS));
            listItem.appendChild(input);

            for (const option of OPTIONS) {
                const button = document.createElement('button');
                button.type = 'button';
                button.className = 'search-setting';
                button.title = option.title;
                setPressed(button, searchItem.searchParams[option.key]);
                button.addEventListener('click', function () {
                    searchItem.searchParams[option.key] = !searchItem.searchParams[option.key];
                    setPressed(button, searchItem.searchParams[option.key]);
                    post({
                        type: 'changeHist',
                        uuid: searchItem.uuid,
                        color: searchItem.color,
                        searchParams: searchItem.searchParams,
                        scope: state.scope,
                    });
                });
                button.appendChild(icon(option.icon));
                listItem.appendChild(button);
            }

            listItem.appendChild(createResultBox(searchItem));
            return listItem;
        }

        function createResultBox(searchItem) {
            const resultBox = document.createElement('div');
            resultBox.className = 'result-box';

            const resultMove = document.createElement('span');
            resultMove.className = 'result-count';
            resultMove.id = searchItem.uuid + '-result-move';
            resultMove.textContent = String(searchItem.moveResult);
            resultBox.appendChild(resultMove);

            const separator = document.createElement('span');
            separator.textContent = '/';
            resultBox.appendChild(separator);

            const resultCount = document.createElement('span');
            resultCount.className = 'result-count';
            resultCount.id = searchItem.uuid + '-result-count';
            resultCount.textContent = String(searchItem.resultCount);
            resultBox.appendChild(resultCount);

            const moveButtons = document.createElement('div');
            moveButtons.className = 'move-buttons';
            moveButtons.appendChild(moveButton('arrow-down', 'Next match', function () {
                post({ type: 'moveResult', uuid: searchItem.uuid, isNext: true });
            }));
            moveButtons.appendChild(moveButton('arrow-up', 'Previous match', function () {
                post({ type: 'moveResult', uuid: searchItem.uuid, isNext: false });
            }));
            moveButtons.appendChild(moveButton('close', 'Remove highlight', function () {
                state.searchHist = state.searchHist.filter(function (entry) {
                    return entry.uuid !== searchItem.uuid;
                });
                listItemRemove(listItemFor(searchItem.uuid));
                post({ type: 'deleteOneHist', uuid: searchItem.uuid });
            }));
            resultBox.appendChild(moveButtons);
            return resultBox;
        }

        function listItemFor(uuid) {
            const count = document.getElementById(uuid + '-result-count');
            return count ? count.closest('.color-entry') : null;
        }

        function listItemRemove(listItem) {
            if (listItem && listItem.parentNode) {
                listItem.parentNode.removeChild(listItem);
            }
        }

        function moveButton(iconName, title, onClick) {
            const button = document.createElement('button');
            button.type = 'button';
            button.className = 'move-button';
            button.title = title;
            button.addEventListener('click', onClick);
            button.appendChild(icon(iconName));
            return button;
        }

        function setCount(element, value) {
            if (element) {
                element.textContent = String(value);
            }
        }

        function resetLocal() {
            state.searchHist = [];
            state.count = 0;
            searchInput.value = '';
            renderHistory();
        }

        function clearAll() {
            resetLocal();
            post({ type: 'clearHist' });
            postCurrent('');
        }

        function executeSearch() {
            const terms = termsFrom(searchInput.value);
            if (terms.length === 0) {
                return;
            }
            if (terms.length === 1 && terms[0].color === '') {
                const uuid = newUuid();
                const color = COLORS[state.count % COLORS.length];
                state.count += 1;
                state.searchHist.push({
                    uuid: uuid,
                    color: color,
                    resultCount: 0,
                    moveResult: 0,
                    searchParams: paramsFrom(terms[0].searchText),
                });
                post({
                    type: 'addSearchHist',
                    uuid: uuid,
                    color: color,
                    searchParams: paramsFrom(terms[0].searchText),
                    scope: state.scope,
                });
            } else {
                const committed = terms.map(function (term) {
                    const uuid = newUuid();
                    state.searchHist.push({
                        uuid: uuid,
                        color: term.color,
                        resultCount: 0,
                        moveResult: 0,
                        searchParams: paramsFrom(term.searchText),
                    });
                    state.count += 1;
                    return {
                        draftUuid: term.uuid,
                        uuid: uuid,
                        color: term.color,
                        searchParams: paramsFrom(term.searchText),
                    };
                });
                post({
                    type: 'commitDrafts',
                    items: committed,
                    scope: state.scope,
                });
            }
            searchInput.value = '';
            renderHistory();
            postCurrent('');
        }

        for (const option of OPTIONS) {
            const button = requiredElement(option.id);
            setPressed(button, state[option.key]);
            button.addEventListener('click', function () {
                state[option.key] = !state[option.key];
                setPressed(button, state[option.key]);
                postCurrent(searchInput.value);
            });
        }

        const splitButton = requiredElement('split-words');
        syncSplit(splitButton, searchInput);
        splitButton.addEventListener('click', function () {
            state.splitWords = !state.splitWords;
            syncSplit(splitButton, searchInput);
            postCurrent(searchInput.value);
        });

        const scopeButton = requiredElement('search-scope');
        syncScope(scopeButton);
        scopeButton.addEventListener('click', function () {
            state.scope = state.scope === 'workspace' ? 'file' : 'workspace';
            syncScope(scopeButton);
            post({ type: 'setScope', scope: state.scope });
            postCurrent(searchInput.value);
        });

        searchInput.addEventListener('input', debounce(function () {
            postCurrent(searchInput.value);
        }, DEBOUNCE_MS));
        searchInput.addEventListener('keydown', function (event) {
            if (event.key === 'Enter') {
                event.preventDefault();
                executeSearch();
            }
        });
        document.querySelector('.executeSearch').addEventListener('click', executeSearch);
        document.querySelector('.clearHist').addEventListener('click', clearAll);

        window.addEventListener('message', function (event) {
            const message = event.data;
            if (!message || typeof message.type !== 'string') {
                return;
            }
            switch (message.type) {
                case 'executeSearchResultEvent': {
                    const item = state.searchHist.find(function (entry) {
                        return entry.uuid === message.uuid;
                    });
                    if (item) {
                        item.resultCount = message.value;
                    }
                    setCount(document.getElementById(message.uuid + '-result-count'), message.value);
                    break;
                }
                case 'moveResultEvent':
                    if (message.uuid === 'current') {
                        break;
                    }
                    {
                        const item = state.searchHist.find(function (entry) {
                            return entry.uuid === message.uuid;
                        });
                        if (item) {
                            item.moveResult = message.value;
                        }
                        setCount(document.getElementById(message.uuid + '-result-move'), message.value);
                    }
                    break;
                case 'clearHist':
                    resetLocal();
                    break;
                case 'focusSearchInput':
                    searchInput.focus();
                    break;
                case 'searchNote': {
                    const note = document.getElementById('search-note');
                    if (note) {
                        note.textContent = message.text || '';
                    }
                    break;
                }
                default:
                    break;
            }
        });

        post({ type: 'webviewReady' });
        postCurrent('');
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }
})();
