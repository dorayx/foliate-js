// Register the DOM globals that tts.js / text-walker.js reference. This module
// is imported *before* those modules so their top-level references resolve:
// text-walker.js reads NodeFilter at module-evaluation time, which happens
// before any harness function body runs. makeTTS() later swaps in a fresh
// `document` per test document.
import { JSDOM } from 'jsdom'

const { window } = new JSDOM('<!DOCTYPE html><html lang="en"><body></body></html>')

globalThis.document = window.document
globalThis.NodeFilter = window.NodeFilter
globalThis.Range = window.Range
globalThis.XMLSerializer = window.XMLSerializer
// jsdom exposes window.CSS but not CSS.escape; mark names are numeric, so a
// String() fallback faithfully reproduces the engine's selector escaping.
globalThis.CSS = (window.CSS && window.CSS.escape) ? window.CSS : { escape: s => String(s) }
globalThis.DOMParser = window.DOMParser
