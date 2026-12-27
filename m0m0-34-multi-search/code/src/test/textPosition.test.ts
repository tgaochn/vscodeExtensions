import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { normalizeNewlines, positionAtOffset } from '../textPosition';

describe('positionAtOffset', () => {
    it('maps an offset on the first line', () => {
        assert.deepEqual(positionAtOffset('abc', 0), { line: 0, character: 0 });
        assert.deepEqual(positionAtOffset('abc', 2), { line: 0, character: 2 });
    });

    it('counts newline characters as line breaks', () => {
        assert.deepEqual(positionAtOffset('a\nb', 2), { line: 1, character: 0 });
        assert.deepEqual(positionAtOffset('a\n\nb', 3), { line: 2, character: 0 });
    });

    it('clamps offsets outside the text', () => {
        assert.deepEqual(positionAtOffset('ab', 10), { line: 0, character: 2 });
        assert.deepEqual(positionAtOffset('ab', -1), { line: 0, character: 0 });
    });
});

describe('normalizeNewlines', () => {
    it('turns CRLF and CR into LF', () => {
        assert.equal(normalizeNewlines('a\r\nb\rc'), 'a\nb\nc');
    });
});
