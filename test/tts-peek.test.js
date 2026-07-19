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

test('peek honors the instance granularity (not a hardcoded "sentence")', () => {
    // Cache-key parity depends on peek using this.#granularity. With 'word',
    // peek's per-word marks must match next()'s per-word marks byte-for-byte;
    // a hardcoded 'sentence' in peek would diverge and every cache key would miss.
    const { tts } = makeTTS(FOUR, 'word')
    tts.start()
    const [p1] = tts.peek(1)
    assert.equal(p1, tts.next())
})

test('non-destructive from a MID-SECTION cursor (base > 0), single instance', () => {
    // Pallas drives peek from mid-chapter, not just block 0. Prove resume(),
    // setMark, and the next paragraph advance are all unchanged by a peek taken
    // with the cursor parked on block 2. Single instance -> no cross-document
    // range comparison.
    const { tts, highlights } = makeTTS(FOUR)
    tts.start() // block 0
    tts.next()  // block 1
    tts.next()  // block 2 (Charlie)

    // (1) resume() unchanged by peek. Hold #lastMark fixed at '1' across both
    // snapshots — setMark mutates #lastMark, so it must not run between them.
    tts.setMark('1')
    const resumeBefore = tts.resume()
    tts.peek(3) // look ahead from mid-section (only block 3 actually remains)
    const resumeAfter = tts.resume()
    assert.equal(resumeAfter, resumeBefore, 'resume() unchanged from a mid-section peek')

    // (2) setMark range unchanged by peek (checked after the resume snapshots,
    // since setMark legitimately moves #lastMark).
    tts.setMark('0')
    const markBefore = highlights.at(-1)
    tts.peek(3)
    tts.setMark('1')
    tts.setMark('0')
    const markAfter = highlights.at(-1)
    assert.ok(sameRange(markBefore, markAfter), 'setMark range unchanged from a mid-section peek')

    // (3) the spoken cursor still advances to block 3 next.
    assert.deepEqual(texts(tts.next()), ['Delta one.', 'Delta two.'])
})

test('non-destructive: prev() and from() still resolve correctly after peek', () => {
    const { tts, window } = makeTTS(FOUR)
    tts.start() // block 0
    tts.next()  // block 1
    tts.peek(3) // grows the iterator buffer with raw ranges for later blocks

    // prev() walks the peek-grown buffer back to block 0.
    assert.deepEqual(texts(tts.prev()), ['Alpha one.', 'Alpha two.'])

    // from(range) uses find() over the same peek-grown buffer; it must still
    // land on the block the range points into and materialize its marks.
    const charlie = window.document.querySelectorAll('p')[2]
    const range = window.document.createRange()
    range.selectNodeContents(charlie)
    assert.deepEqual(texts(tts.from(range)), ['Charlie one.', 'Charlie two.'])
})

test('peek is idempotent: same args return the same SSML', () => {
    const { tts } = makeTTS(FOUR)
    tts.start()
    assert.deepEqual(tts.peek(2), tts.peek(2))
})

test('section-end: over-count truncation from a MIDDLE block (0 < remaining < count)', () => {
    const { tts } = makeTTS(THREE)
    tts.start() // block 0 of 3
    tts.next()  // block 1: only block 2 remains ahead
    assert.equal(tts.peek(10).length, 1)
})
