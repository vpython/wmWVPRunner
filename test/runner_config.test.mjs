// The runner reads its allowed sites and library address from config.json.
import test from 'node:test'
import assert from 'node:assert/strict'
import { loadRunnerConfig } from '../src/lib/runnerConfig.js'

const BUILT_IN = { PUBLIC_TRUSTED_HOST: 'https://beta.example', PUBLIC_PACKAGE_BASE_URL: 'https://lib.example/old' }
const builtIn = { trustedHosts: ['https://beta.example'], packageBaseUrl: 'https://lib.example/old' }
const serving = (body, ok = true) => async () => new Response(body, { status: ok ? 200 : 404 })
const load = (fetcher, ms) => loadRunnerConfig(BUILT_IN, fetcher, ms)

test('config.json replaces the built-in values', async () => {
	const body = JSON.stringify({
		PUBLIC_TRUSTED_HOST: 'https://a.example, https://b.example/',
		PUBLIC_PACKAGE_BASE_URL: 'https://lib.example/v9/'
	})
	assert.deepEqual(await load(serving(body)), {
		trustedHosts: ['https://a.example', 'https://b.example'],
		packageBaseUrl: 'https://lib.example/v9'
	})
})

test('a setting that is left out keeps its built-in value', async () => {
	const body = JSON.stringify({ PUBLIC_TRUSTED_HOST: 'https://a.example' })
	assert.deepEqual(await load(serving(body)), { ...builtIn, trustedHosts: ['https://a.example'] })
})

for (const [name, fetcher] of Object.entries({
	missing: serving('Not found', false),
	'not JSON': serving('{"PUBLIC_TRUSTED'),
	null: serving('null'),
	'wrong types': serving('{"PUBLIC_TRUSTED_HOST": 5, "PUBLIC_PACKAGE_BASE_URL": []}'),
	empty: serving('{"PUBLIC_TRUSTED_HOST": " , ", "PUBLIC_PACKAGE_BASE_URL": ""}'),
	'a wildcard': serving('{"PUBLIC_TRUSTED_HOST": "*"}'),
	unreachable: async () => { throw new TypeError('network') }
})) {
	test(`built-in values are used when config.json is ${name}`, async () => {
		assert.deepEqual(await load(fetcher), builtIn)
	})
}

test('a config.json that never arrives does not hold up the runner', async () => {
	const never = (_url, { signal }) => new Promise((_ok, fail) => signal.addEventListener('abort', () => fail(signal.reason)))
	const keepAlive = setTimeout(() => {}, 5000)
	assert.deepEqual(await load(never, 20), builtIn)
	clearTimeout(keepAlive)
})

test('spaces and capitals in the library address do no harm', async () => {
	const body = JSON.stringify({ PUBLIC_PACKAGE_BASE_URL: ' HTTPS://Lib.example/v9/ ' })
	assert.deepEqual(await load(serving(body)), { ...builtIn, packageBaseUrl: 'https://lib.example/v9' })
})
