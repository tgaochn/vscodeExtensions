import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { KeywordQuery, matchLines, parseKeywords, renderMarkedHtml } from '../lineMatch/lineMatchCore';

function query(overrides: Partial<KeywordQuery>): KeywordQuery {
    return {
        keywords: ['cat', 'dog'],
        isCaseSensitive: false,
        isWholeWord: false,
        matchMode: 'all',
        keepOrder: false,
        ...overrides,
    };
}

describe('parseKeywords', () => {
    it('splits on whitespace and drops empty pieces', () => {
        assert.deepEqual(parseKeywords('  foo   bar\tbaz '), ['foo', 'bar', 'baz']);
        assert.deepEqual(parseKeywords(''), []);
        assert.deepEqual(parseKeywords('   '), []);
    });
});

describe('matchLines', () => {
    it('requires every keyword when match mode is all', () => {
        const hits = matchLines(['only cat', 'cat and dog'], query({}));
        assert.deepEqual(hits.map(hit => hit.line), [1]);
    });

    it('accepts a line with any keyword when match mode is any', () => {
        const hits = matchLines(['only cat', 'nothing here'], query({
            matchMode: 'any',
            keepOrder: true,
        }));
        assert.deepEqual(hits.map(hit => hit.line), [0]);
        assert.deepEqual(hits[0].spans, [{ start: 5, end: 8 }]);
    });

    it('requires keyword order only when that option is on', () => {
        const lines = ['dog then cat', 'cat then dog'];
        assert.deepEqual(matchLines(lines, query({ keepOrder: true })).map(hit => hit.line), [1]);
        assert.deepEqual(matchLines(lines, query({ keepOrder: false })).map(hit => hit.line), [0, 1]);
    });

    it('highlights only the keywords on a matching line', () => {
        const hits = matchLines(['xx cat yy dog zz'], query({}));
        assert.deepEqual(hits[0].spans, [
            { start: 3, end: 6 },
            { start: 10, end: 13 },
        ]);
    });

    it('does not highlight a reversed line when order is required', () => {
        const hits = matchLines(['dog then cat', 'cat then dog'], query({ keepOrder: true }));
        assert.equal(hits.some(hit => hit.line === 0), false);
    });

    it('matches keywords as literal text', () => {
        const hits = matchLines(['c++ compiler'], query({ keywords: ['c++'] }));
        assert.deepEqual(hits[0].spans, [{ start: 0, end: 3 }]);
    });

    it('honors case sensitivity', () => {
        const sensitive = matchLines(['Foo foo'], query({
            keywords: ['Foo'],
            isCaseSensitive: true,
        }));
        const insensitive = matchLines(['Foo foo'], query({
            keywords: ['foo'],
            isCaseSensitive: false,
        }));
        assert.deepEqual(sensitive[0].spans, [{ start: 0, end: 3 }]);
        assert.deepEqual(insensitive[0].spans, [
            { start: 0, end: 3 },
            { start: 4, end: 7 },
        ]);
    });

    it('uses unicode word boundaries', () => {
        const lines = ['多个关键字匹配', '关键字'];
        const wholeWord = matchLines(lines, query({
            keywords: ['关键字'],
            isWholeWord: true,
        }));
        const substring = matchLines(lines, query({
            keywords: ['关键字'],
            isWholeWord: false,
        }));
        assert.deepEqual(wholeWord.map(hit => hit.line), [1]);
        assert.deepEqual(substring.map(hit => hit.line), [0, 1]);
    });

    it('keeps lookbehind context for ordered whole-word matches', () => {
        const stuck = matchLines(['a+'], query({
            keywords: ['a', '+'],
            isWholeWord: true,
            keepOrder: true,
        }));
        const separated = matchLines(['a +'], query({
            keywords: ['a', '+'],
            isWholeWord: true,
            keepOrder: true,
        }));
        const literal = matchLines(['a+'], query({
            keywords: ['a', '+'],
            isWholeWord: false,
            keepOrder: true,
        }));
        assert.equal(stuck.length, 0);
        assert.equal(separated.length, 1);
        assert.equal(literal.length, 1);
    });

    it('requires a repeated keyword to occur again when order is on', () => {
        const hits = matchLines(['foo', 'foo foo'], query({
            keywords: ['foo', 'foo'],
            keepOrder: true,
        }));
        assert.deepEqual(hits.map(hit => hit.line), [1]);
    });
});

describe('renderMarkedHtml', () => {
    it('escapes text and marks only the requested span', () => {
        assert.equal(renderMarkedHtml('a<b>&', [{ start: 1, end: 2 }]), 'a<mark>&lt;</mark>b&gt;&amp;');
        assert.equal(renderMarkedHtml('xx cat', [{ start: 3, end: 6 }]), 'xx <mark>cat</mark>');
    });

    it('merges overlapping keyword spans', () => {
        assert.equal(
            renderMarkedHtml('abcd', [{ start: 0, end: 2 }, { start: 1, end: 3 }]),
            '<mark>abc</mark>d',
        );
    });

    it('keeps the keyword visible when the line is clipped', () => {
        const text = `${'a'.repeat(399)}KEY`;
        const html = renderMarkedHtml(text, [{ start: 399, end: 402 }]);
        assert.equal(html.startsWith('...'), true);
        assert.equal(html.includes('<mark>KEY</mark>'), true);
    });
});
