// Minimal jsdom harness for exercising tts.js under `node --test`.
//
// `./setup-dom.js` MUST be imported first: text-walker.js reads NodeFilter at
// module-evaluation time, so the globals have to exist before it is linked.
import './setup-dom.js'
import { JSDOM } from 'jsdom'
import { textWalker } from '../text-walker.js'
import { TTS } from '../tts.js'

// Build an HTML document out of paragraph strings. A document-level lang is
// required: the engine feeds getLang(...) straight into new Intl.Segmenter(),
// and a null locale would throw — real books always carry a language.
export const docFromParagraphs = (paragraphs, lang = 'en') =>
    `<!DOCTYPE html><html lang="${lang}"><body>\n`
    + paragraphs.map(p => `<p>${p}</p>`).join('\n')
    + '\n</body></html>'

// Create a TTS over `html`, wiring a fresh document and a highlight spy.
// Returns the instance plus the list of ranges passed to highlight().
export const makeTTS = (html, granularity = 'sentence') => {
    const { window } = new JSDOM(html)
    globalThis.document = window.document
    globalThis.NodeFilter = window.NodeFilter
    globalThis.Range = window.Range
    globalThis.XMLSerializer = window.XMLSerializer
    globalThis.CSS = (window.CSS && window.CSS.escape) ? window.CSS : { escape: s => String(s) }
    globalThis.DOMParser = window.DOMParser

    const highlights = []
    const tts = new TTS(window.document, textWalker, range => highlights.push(range), granularity)
    return { tts, highlights, window }
}

// Extract [{ mark, text }] from an SSML <speak> string, mirroring how the host
// (Pallas parseSSML) turns the engine's SSML into prefetch/speak text: each
// <mark> opens a chunk, and the text that follows it (including nested
// emphasis/lang/phoneme) up to the next mark is that chunk's text.
export const parseSSML = ssml => {
    const doc = new globalThis.DOMParser().parseFromString(ssml, 'application/xml')
    const chunks = []
    let cur = null
    const visit = node => {
        for (const child of node.childNodes) {
            if (child.nodeType === 1) {
                if (child.localName === 'mark') {
                    cur = { mark: child.getAttribute('name'), text: '' }
                    chunks.push(cur)
                } else visit(child)
            } else if (child.nodeType === 3 || child.nodeType === 4) {
                if (cur) cur.text += child.nodeValue
            }
        }
    }
    visit(doc.documentElement)
    return chunks
        .map(c => ({ mark: c.mark, text: c.text.replace(/\s+/g, ' ').trim() }))
        .filter(c => c.text)
}

// Boundary-point + string equality for two live-DOM Ranges (used to prove a
// highlighted range is unchanged across a peek).
export const sameRange = (a, b) =>
    a.startContainer === b.startContainer && a.startOffset === b.startOffset
    && a.endContainer === b.endContainer && a.endOffset === b.endOffset
    && a.toString() === b.toString()
