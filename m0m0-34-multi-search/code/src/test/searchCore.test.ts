import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { findMatches, SearchParams } from '../highlight/searchCore';

function params(overrides: Partial<SearchParams>): SearchParams {
    return {
        searchText: 'cat',
        isCaseSensitive: false,
        isWholeWord: false,
        isRegex: false,
        ...overrides,
    };
}

describe('findMatches', () => {
    it('returns nothing for an empty query', () => {
        assert.deepEqual(findMatches('cat', params({ searchText: '' })), []);
    });

    it('treats regular expression characters as literal text', () => {
        const matches = findMatches('a.b axb', params({ searchText: 'a.b' }));
        assert.deepEqual(matches.map(match => match.text), ['a.b']);
        assert.equal(matches[0].startIndex, 0);
    });

    it('uses the query as a regular expression when asked', () => {
        const matches = findMatches('ab a.c', params({ searchText: 'a.', isRegex: true }));
        assert.deepEqual(matches.map(match => match.text), ['ab', 'a.']);
    });

    it('returns nothing for an invalid regular expression', () => {
        assert.deepEqual(findMatches('abc', params({ searchText: '[', isRegex: true })), []);
    });

    it('honors case sensitivity', () => {
        const matches = findMatches('Cat cat', params({ searchText: 'cat', isCaseSensitive: true }));
        assert.deepEqual(matches.map(match => match.startIndex), [4]);
    });

    it('honors whole words', () => {
        const matches = findMatches('category cat', params({ searchText: 'cat', isWholeWord: true }));
        assert.deepEqual(matches.map(match => match.text), ['cat']);
        assert.equal(matches[0].startIndex, 9);
    });

    it('finds every non-overlapping match', () => {
        const matches = findMatches('ab ab', params({ searchText: 'ab', isCaseSensitive: true }));
        assert.deepEqual(matches.map(match => match.startIndex), [0, 3]);
    });
});
