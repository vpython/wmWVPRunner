# WASM WebVPython Runner

This is a WebVPython Runner that serves the `iframe` used by the WebVPython application.

This runner uses [pyodide](https://pyodide.org/en/stable/) to provide a python interpreter.

Not all WebVPython features have been implemented, but many are available.

See [COMPATIBILITY.md](COMPATIBILITY.md) for notes about differences from classic GlowScript/RapydScript behavior.

Please report and bugs here:

[Issues](https://github.com/vpython/wmWVPRunner/issues)

You can test this locally with npm:

first:

    npm install

then

    npm run dev

You'll need to set a value for PUBLIC_TRUSTED_HOST in the .env file, e.g.:

    PUBLIC_TRUSTED_HOST="http://localhost:8080"

There is a `sample.env` for your reference. you can: `cp sample.env .env` and then edit that .env file.

## Settings that can change without a rebuild

The runner reads `config.json`, next to its `index.html`:

    {"PUBLIC_TRUSTED_HOST": "https://one.example,https://two.example",
     "PUBLIC_PACKAGE_BASE_URL": "https://storage.googleapis.com/rswvprunner"}

- `PUBLIC_TRUSTED_HOST`: the sites that may send it programs. Exact addresses, no wildcards.
- `PUBLIC_PACKAGE_BASE_URL`: where the VPython library is loaded from.

A setting that is missing or damaged keeps the value from the build. So to drop a site for good, also take it out of `build.env` and publish again.

To change the live settings, edit a copy of the file and upload it. Without the header, Google may serve the old file for up to an hour:

    gsutil -h "Cache-Control:no-cache" cp config.json gs://wmvprunner/config.json

Put the same values in `build.env`: the next `do_build.sh` writes the file again from there.

In development, `serve.sh` writes `static/config.json`, and that file then wins over `.env` with `npm run dev` too. Delete it to use `.env`.

## Publishing

`do_build.sh` builds with the values in `build.env` (see `build.env.sample`), writes them to `config.json`, and uploads the result. To try a version without touching the live one, give it a folder of its own, and other values if needed:

    FOLDER=v9 PUBLIC_PACKAGE_BASE_URL=https://storage.googleapis.com/rswvprunner/v9 ./do_build.sh

Without `FOLDER`, it replaces the live runner.

## Test harness

A local test page is in `test/index.html`. It embeds the runner in an iframe and lets you send programs via `postMessage`. With `PUBLIC_TRUSTED_HOST="http://localhost:8080"` in your `.env` and `npm run dev` running, open a second terminal and run:

    npm run test-ui

Then visit `http://localhost:8080` and click **▶ Run**.
