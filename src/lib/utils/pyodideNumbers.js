// Safari 27.2 can turn a number into a different one when a strict-mode JavaScript
// function ends by directly returning a WebAssembly call that takes a float
// (https://bugs.webkit.org/show_bug.cgi?id=329421 and 330019). Pyodide passes every
// number from JavaScript to Python that way, so a program could read the wrong
// position for an object. Keeping the result in a variable first avoids the bug.
//
// Pyodide only loads pyodide.asm.js if it isn't already on the page, so in WebKit we
// load it ourselves, with that one line changed. This can go once Safari 27.2 is rare.
const NUMBER_CALLS =
	/return Number\.isSafeInteger\((\w+)\)\?_PyLong_FromDouble\(\1\):_PyFloat_FromDouble\(\1\)(?=[;}])/g

// Every browser on an iPhone or iPad uses WebKit, whatever its name.
/** @param {string} userAgent */
export const isWebKit = (userAgent) =>
	/AppleWebKit\//.test(userAgent) && !/(Chrome|Chromium)\//.test(userAgent)

// The corrected source, or null if it isn't the code we expect.
/** @param {string} source */
export const correctNumberCalls = (source) => {
	if ([...source.matchAll(NUMBER_CALLS)].length !== 1) return null
	return source.replace(
		NUMBER_CALLS,
		'{let made;if(Number.isSafeInteger($1))made=_PyLong_FromDouble($1);else made=_PyFloat_FromDouble($1);return made}'
	)
}

/**
 * @param {string} code
 * @returns {Promise<unknown>}
 */
const runInPage = (code) =>
	new Promise((resolve, reject) => {
		const address = URL.createObjectURL(new Blob([code], { type: 'text/javascript' }))
		const script = document.createElement('script')
		/** @param {(event: any) => void} settle */
		const done = (settle) => (/** @type {any} */ event) => {
			URL.revokeObjectURL(address)
			settle(event)
		}
		script.onload = done(resolve)
		script.onerror = done(reject)
		script.src = address
		document.head.appendChild(script)
	})

// Returns true if the corrected script was loaded. On any problem Pyodide loads as usual.
/** @param {string} pyodideURL */
export const preloadCorrectedPyodide = async (
	pyodideURL,
	{ userAgent = navigator.userAgent, fetcher = fetch, runScript = runInPage } = {}
) => {
	if (!isWebKit(userAgent)) return false
	try {
		const response = await fetcher(`${pyodideURL}pyodide.asm.js`)
		if (!response.ok) throw new Error(`status ${response.status}`)
		const corrected = correctNumberCalls(await response.text())
		if (corrected === null) throw new Error('unexpected Pyodide code')
		await runScript(corrected)
		return true
	} catch (e) {
		console.warn('Loading Pyodide without the Safari number correction:', e)
		return false
	}
}
