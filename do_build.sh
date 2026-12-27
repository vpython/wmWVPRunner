#!/bin/bash
# Build the runner and upload it.
#
#   ./do_build.sh              # replaces the live runner
#   FOLDER=v9 ./do_build.sh    # uploads to a folder of its own; the live runner is untouched
#
# The values come from build.env. PUBLIC_TRUSTED_HOST and PUBLIC_PACKAGE_BASE_URL can
# also be given on the command line, and then win.
set -e

BUCKET=wmvprunner

# An empty FOLDER is refused too: it is probably a mistyped variable, not the live runner.
if [ -n "${FOLDER+set}" ] && ! [[ "$FOLDER" =~ ^[A-Za-z0-9][A-Za-z0-9._-]*$ ]]; then
    echo "ERROR: FOLDER must be one plain name, such as v9." >&2
    exit 1
fi
DEST="$BUCKET/${FOLDER:+$FOLDER/}"

if [ ! -f build.env ]; then
    echo "ERROR: build.env not found. Copy build.env.sample to build.env and fill in values." >&2
    exit 1
fi
given_host=$PUBLIC_TRUSTED_HOST
given_base=$PUBLIC_PACKAGE_BASE_URL
. ./build.env
# Exported values win over a developer's .env, which stays as it is.
PUBLIC_TRUSTED_HOST=${given_host:-$PUBLIC_TRUSTED_HOST}
PUBLIC_PACKAGE_BASE_URL=${given_base:-$PUBLIC_PACKAGE_BASE_URL}
export PUBLIC_TRUSTED_HOST=${PUBLIC_TRUSTED_HOST%$'\r'}  # build.env may have Windows line ends
export PUBLIC_PACKAGE_BASE_URL=${PUBLIC_PACKAGE_BASE_URL%$'\r'}
: "${PUBLIC_TRUSTED_HOST:?must be set in build.env}" "${PUBLIC_PACKAGE_BASE_URL:?must be set in build.env}"
CONFIG=$(node make_config.mjs)  # stops here if a value is unusable

echo "=== Tests ==="
python3 test/test_async_transform.py
node --test test/*.test.mjs

echo "=== Building for $PUBLIC_TRUSTED_HOST ==="
npm run zip
npm run build
printf '%s\n' "$CONFIG" > build/config.json

echo "=== Uploading to gs://$DEST ==="
# One process: https://bugs.python.org/issue33725
upload() { gsutil -o GSUtil:parallel_process_count=1 -m -h "Cache-Control:$1" cp -r "${@:2}" "gs://$DEST"; }
if [ -z "$FOLDER" ]; then  # this setting is for the whole bucket, so a trial leaves it alone
    gsutil cors set cors.json "gs://$BUCKET" || echo "Warning: CORS set failed, continuing anyway..."
fi

# Nothing is deleted, and the page goes last, once all the files it needs are there.
# Names in _app change with their contents, so an open page keeps the ones it has.
# Keep _app and favicon.png together: copied alone to a new folder, _app would lose its name.
upload "public, max-age=3600" build/_app build/favicon.png
upload "no-cache" build/vpython.zip build/*.whl build/config.json
upload "no-cache, no-store, must-revalidate" build/index.html

echo "=== Done: https://storage.googleapis.com/${DEST}index.html ==="
