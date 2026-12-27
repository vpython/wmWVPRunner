// Print config.json for the values in the environment, or stop if one is unusable.
import { origins, baseUrl } from './src/lib/runnerConfig.js'

const { PUBLIC_TRUSTED_HOST = '', PUBLIC_PACKAGE_BASE_URL = '' } = process.env

/** @param {string} message */
function stop(message) {
	console.error('ERROR: ' + message)
	process.exit(1)
}

for (const address of PUBLIC_TRUSTED_HOST.split(',')) {
	if (!origins(address).length)
		stop(`PUBLIC_TRUSTED_HOST: "${address}" is not an exact site address, such as https://www.example.org`)
}
if (!baseUrl(PUBLIC_PACKAGE_BASE_URL))
	stop(`PUBLIC_PACKAGE_BASE_URL: "${PUBLIC_PACKAGE_BASE_URL}" is not a web address`)

console.log(JSON.stringify({ PUBLIC_TRUSTED_HOST, PUBLIC_PACKAGE_BASE_URL }))
