// Tests for TTS.peek(count): the non-destructive cross-paragraph look-ahead.
// Run with: node --test
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { makeTTS, docFromParagraphs, parseSSML, sameRange } from './harness.js'

const FOUR = docFromParagraphs([
    'Alpha one. Alpha two.',
    'Bravo one. Bravo two.',
    'Charlie one. Charlie two.',
    'Delta one. Delta two.',
])
const THREE = docFromParagraphs([
    'Alpha one. Alpha two.',
    'Bravo one. Bravo two.',
    'Charlie one. Charlie two.',
])

const texts = ssml => parseSSML(ssml).map(c => c.text)

test('peek(n) returns the SSML of the next n blocks, in reading order', () => {
    const { tts } = makeTTS(FOUR)
    tts.start() // block 0
    const [p1, p2] = tts.peek(2)
    // Parsed sentence text is exactly blocks 2 and 3 (1-indexed) of the section.
    assert.deepEqual(texts(p1), ['Bravo one.', 'Bravo two.'])
    assert.deepEqual(texts(p2), ['Charlie one.', 'Charlie two.'])
})

test('text-key parity: peek(n) SSML is byte-identical to what next() yields', () => {
    // The whole feature depends on the prefetched text matching the later
    // spoken text exactly. peek and next both materialize the same range, so
    // the SSML strings — and therefore the parsed .text — must be identical.
    const { tts } = makeTTS(FOUR)
    tts.start() // block 0
    const [p1, p2] = tts.peek(2)
    const n1 = tts.next() // block 1
    const n2 = tts.next() // block 2
    assert.equal(p1, n1)
    assert.equal(p2, n2)
    assert.deepEqual(texts(p1), texts(n1))
    assert.deepEqual(texts(p2), texts(n2))
})

test('non-destructive: peek does not move the cursor', () => {
    // Control walk (no peek) vs. a walk that peeks first — next() must agree.
    const a = makeTTS(FOUR)
    a.tts.start()
    const aNext = a.tts.next() // block 1

    const b = makeTTS(FOUR)
    b.tts.start()
    b.tts.peek(3) // look 3 blocks ahead...
    const bNext = b.tts.next() // ...still returns block 1

    assert.equal(bNext, aNext)
})

test('non-destructive: peek does not disturb setMark on the current block', () => {
    const { tts, highlights } = makeTTS(FOUR)
    tts.start()
    tts.setMark('0')
    const beforePeek = highlights.at(-1)
    tts.peek(3)
    tts.setMark('1')
    const mark1 = highlights.at(-1)
    tts.setMark('0')
    const afterPeek = highlights.at(-1)

    assert.ok(sameRange(beforePeek, afterPeek),
        'setMark("0") highlights the same range before and after peek')
    assert.ok(!sameRange(beforePeek, mark1),
        'sanity: marks "0" and "1" are different ranges')
})

test('non-destructive: peek does not change what resume() returns', () => {
    const { tts } = makeTTS(FOUR)
    tts.start()
    tts.setMark('1')
    const before = tts.resume()
    tts.peek(3)
    const after = tts.resume()
    assert.equal(after, before)
})

test('peek never calls the highlight callback', () => {
    const { tts, highlights } = makeTTS(FOUR)
    tts.start()
    const before = highlights.length
    tts.peek(1)
    tts.peek(3)
    tts.peek(10)
    assert.equal(highlights.length, before)
})

test('peek does not mutate the live section DOM (marks go only into clones)', () => {
    const { tts, window } = makeTTS(FOUR)
    tts.start()
    tts.peek(4)
    assert.equal(window.document.querySelectorAll('foliate-mark').length, 0)
})

test('section-end: peek truncates to the blocks remaining, never throwing', () => {
    const { tts } = makeTTS(THREE)
    tts.start() // block 0 of 3
    assert.equal(tts.peek(10).length, 2, 'only blocks 1 and 2 remain ahead')
    tts.next() // block 1
    tts.next() // block 2 (last)
    assert.deepEqual(tts.peek(3), [], 'no blocks ahead of the last block')
})

test('peek edge cases: count 0 -> [], default count -> 1 block', () => {
    const { tts } = makeTTS(FOUR)
    tts.start()
    assert.deepEqual(tts.peek(0), [])
    const one = tts.peek()
    assert.equal(one.length, 1)
    assert.deepEqual(texts(one[0]), ['Bravo one.', 'Bravo two.'])
})

test('peek from the very start (before start) still reads ahead of block 0', () => {
    // Before start(), the cursor index is -1, so peek(2) should surface blocks
    // 0 and 1 (the first two blocks) without moving the cursor.
    const { tts } = makeTTS(FOUR)
    const [p1, p2] = tts.peek(2)
    assert.deepEqual(texts(p1), ['Alpha one.', 'Alpha two.'])
    assert.deepEqual(texts(p2), ['Bravo one.', 'Bravo two.'])
    // ...and start() still begins at block 0.
    assert.deepEqual(texts(tts.start()), ['Alpha one.', 'Alpha two.'])
})
