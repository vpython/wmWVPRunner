// Safari 27.2 can hand Python a wrong number when a JavaScript function ends by
// directly returning a WebAssembly call (WebKit bugs 329421 and 330019).
import test from 'node:test'
import assert from 'node:assert/strict'
import { isWebKit, correctNumberCalls, preloadCorrectedPyodide } from '../src/lib/utils/pyodideNumbers.js'

const LINE = 'if(e==="number")return Number.isSafeInteger(t)?_PyLong_FromDouble(t):_PyFloat_FromDouble(t);'
const SOURCE = `"use strict";function Yr(t){let e=typeof t;${LINE}return "other"}`
const SAFARI = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.2 Safari/605.1.15'
const IPAD_CHROME = 'Mozilla/5.0 (iPad; CPU OS 27_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/150.0.0.0 Mobile/15E148 Safari/604.1'
const CHROME = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/150.0.0.0 Safari/537.36'
const FIREFOX = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:150.0) Gecko/20100101 Firefox/150.0'

test('Safari, and every browser on an iPad, uses WebKit', () => {
	assert.equal(isWebKit(SAFARI), true)
	assert.equal(isWebKit(IPAD_CHROME), true)
	assert.equal(isWebKit(CHROME), false)
	assert.equal(isWebKit(FIREFOX), false)
})

test('no number conversion is returned directly any more', () => {
	const fixed = correctNumberCalls(SOURCE)
	assert.ok(fixed)
	assert.doesNotMatch(fixed, /return[^;{}]*_Py(Long|Float)_FromDouble\(/)
})

test('numbers still go to the same converter, and other values are untouched', () => {
	const run = new Function('_PyLong_FromDouble', '_PyFloat_FromDouble', `${correctNumberCalls(SOURCE)};return Yr`)
	const convert = run((n) => ['int', n], (n) => ['float', n])
	assert.deepEqual([3, -7, 1.5, -1e300, NaN, 'x'].map(convert), [
		['int', 3], ['int', -7], ['float', 1.5], ['float', -1e300], ['float', NaN], 'other'
	])
})

test('a Pyodide whose code looks different is left alone', () => {
	assert.equal(correctNumberCalls('function other(){}'), null)
	assert.equal(correctNumberCalls(SOURCE + SOURCE), null)
})

const setup = (body, ok = true) => {
	const seen = { urls: [], scripts: [] }
	return [seen, {
		userAgent: SAFARI,
		fetcher: async (url) => { seen.urls.push(url); return new Response(body, { status: ok ? 200 : 503 }) },
		runScript: async (code) => { seen.scripts.push(code) }
	}]
}

test('WebKit runs the corrected script from the same Pyodide', async () => {
	const [seen, options] = setup(SOURCE)
	assert.equal(await preloadCorrectedPyodide('https://cdn.example/v1/full/', options), true)
	assert.deepEqual(seen.urls, ['https://cdn.example/v1/full/pyodide.asm.js'])
	assert.deepEqual(seen.scripts, [correctNumberCalls(SOURCE)])
})

test('other browsers load Pyodide the usual way', async () => {
	const [seen, options] = setup(SOURCE)
	assert.equal(await preloadCorrectedPyodide('https://cdn.example/', { ...options, userAgent: CHROME }), false)
	assert.deepEqual(seen, { urls: [], scripts: [] })
})

test('any problem falls back to the usual way', async () => {
	const [missing, a] = setup('nope', false)
	assert.equal(await preloadCorrectedPyodide('https://cdn.example/', a), false)
	assert.deepEqual(missing.scripts, [])
	const [changed, b] = setup('function other(){}')
	assert.equal(await preloadCorrectedPyodide('https://cdn.example/', b), false)
	assert.deepEqual(changed.scripts, [])
	const [, c] = setup(SOURCE)
	assert.equal(await preloadCorrectedPyodide('https://cdn.example/', { ...c, runScript: async () => { throw new Error('blocked') } }), false)
	assert.equal(await preloadCorrectedPyodide('https://cdn.example/', { ...c, fetcher: async () => { throw new TypeError('network') } }), false)
})
