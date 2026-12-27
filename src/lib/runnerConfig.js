// Which sites may send programs to this runner, and where the VPython library is.
//
// Both come from config.json, next to index.html, so they can be changed without a
// rebuild. Whatever that file does not give properly keeps its built-in value.

/** @param {unknown} list comma-separated addresses; exact sites only, no wildcards */
export function origins(list) {
	if (typeof list !== 'string') return []
	return list.split(',').flatMap((address) => {
		try {
			const { protocol, hostname, origin } = new URL(address.trim())
			return /^https?:$/.test(protocol) && !hostname.includes('*') ? [origin] : []
		} catch {
			return []
		}
	})
}

/** @param {unknown} url */
export function baseUrl(url) {
	if (typeof url !== 'string') return ''
	try {
		const { protocol, href } = new URL(url.trim())
		return /^https?:$/.test(protocol) ? href.replace(/\/+$/, '') : ''
	} catch {
		return ''
	}
}

/**
 * @param {{PUBLIC_TRUSTED_HOST: string, PUBLIC_PACKAGE_BASE_URL: string}} builtIn
 * @param {typeof fetch} fetcher
 * @param {number} timeoutMs
 */
export async function loadRunnerConfig(builtIn, fetcher = fetch, timeoutMs = 5000) {
	/** @type {any} */
	let config = {}
	try {
		const response = await fetcher('config.json', {
			cache: 'no-cache',
			signal: AbortSignal.timeout(timeoutMs)
		})
		if (response.ok) config = (await response.json()) ?? {}
		else console.warn('config.json not found; using the built-in settings')
	} catch (err) {
		console.warn('config.json could not be read; using the built-in settings:', err)
	}
	const trustedHosts = origins(config.PUBLIC_TRUSTED_HOST)
	return {
		trustedHosts: trustedHosts.length ? trustedHosts : origins(builtIn.PUBLIC_TRUSTED_HOST),
		packageBaseUrl: baseUrl(config.PUBLIC_PACKAGE_BASE_URL) || baseUrl(builtIn.PUBLIC_PACKAGE_BASE_URL)
	}
}
