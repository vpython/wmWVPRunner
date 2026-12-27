"""do_build.sh must never take the live runner down.

npm and gsutil are replaced by stand-ins that record how they were called.
"""
import json
import os
import shutil
import subprocess
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
BUILD_ENV = 'PUBLIC_TRUSTED_HOST=https://beta.example\nPUBLIC_PACKAGE_BASE_URL=https://lib.example\n'


class DoBuild(unittest.TestCase):
    def setUp(self):
        self.dir = Path(tempfile.mkdtemp())
        self.addCleanup(shutil.rmtree, self.dir)
        shutil.copy(ROOT / 'do_build.sh', self.dir)
        for name in ('cors.json', 'package.json', 'make_config.mjs'):
            if (ROOT / name).exists():
                shutil.copy(ROOT / name, self.dir)
        (self.dir / 'src/lib').mkdir(parents=True)
        shutil.copy(ROOT / 'src/lib/runnerConfig.js', self.dir / 'src/lib')
        (self.dir / 'build.env').write_text(BUILD_ENV)
        (self.dir / '.env').write_text('PUBLIC_TRUSTED_HOST=http://localhost:8080\n')
        (self.dir / 'bin').mkdir()
        self.log = self.dir / 'calls.log'

    def run_script(self, fail_build=False, fail_upload=None, **env):
        def tool(name, body):
            path = self.dir / 'bin' / name
            path.write_text(f'#!/bin/sh\necho "{name} $*" >> "{self.log}"\n{body}\nexit 0\n')
            path.chmod(0o755)
        build = 'exit 1' if fail_build else (
            'mkdir -p build/_app; echo "$PUBLIC_TRUSTED_HOST" > build/index.html; echo dev > build/config.json; '
            'touch build/vpython.zip build/favicon.png build/x.whl build/_app/a.js')
        tool('npm', f'if [ "$2" = build ]; then {build}; fi')
        tool('python3', '')
        # The settings are really checked; the runner's own tests are not run again here.
        tool('node', f'case "$*" in *make_config*) exec "{shutil.which("node")}" "$@";; esac')
        tool('gsutil', f'case "$*" in *{fail_upload}*) exit 1;; esac' if fail_upload else '')
        self.log.unlink(missing_ok=True)
        result = subprocess.run(['bash', 'do_build.sh'], cwd=self.dir, capture_output=True, text=True,
                                env={'PATH': f"{self.dir / 'bin'}:{os.environ['PATH']}", **env})
        return result, self.log.read_text().splitlines() if self.log.exists() else []

    def uploads(self, calls):
        return [c for c in calls if c.startswith('gsutil') and ' cp ' in c]

    def test_failed_build_leaves_the_bucket_alone(self):
        result, calls = self.run_script(fail_build=True)
        self.assertNotEqual(result.returncode, 0)
        self.assertEqual([c for c in calls if c.startswith('gsutil')], [])

    def test_nothing_in_the_bucket_is_deleted(self):
        result, calls = self.run_script()
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual([c for c in calls if c.startswith('gsutil') and ' rm ' in c], [])

    def test_page_is_uploaded_after_the_files_it_needs(self):
        _, calls = self.run_script()
        uploads = self.uploads(calls)
        self.assertIn('build/_app', uploads[0])
        self.assertIn('build/index.html', uploads[-1])
        self.assertIn('no-cache', uploads[-1])

    def test_folder_keeps_every_upload_out_of_the_live_copy(self):
        result, calls = self.run_script(FOLDER='v9')
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertTrue(self.uploads(calls))
        for call in self.uploads(calls):
            self.assertTrue(call.endswith(' gs://wmvprunner/v9/'), call)
        self.assertIn('https://storage.googleapis.com/wmvprunner/v9/index.html', result.stdout)

    def test_odd_folder_names_are_refused(self):
        for folder in ('', '../x', '/', 'a b', '_app'):  # '': an unset variable must not mean the live copy
            result, calls = self.run_script(FOLDER=folder)
            self.assertNotEqual(result.returncode, 0, folder)
            self.assertEqual(self.uploads(calls), [])

    def test_folder_leaves_the_settings_of_the_whole_bucket_alone(self):
        _, calls = self.run_script(FOLDER='v9')
        self.assertEqual([c for c in calls if ' cors ' in c], [])
        _, calls = self.run_script()
        self.assertEqual(len([c for c in calls if ' cors ' in c]), 1)

    def test_bad_settings_stop_the_script_before_the_build(self):
        for env in ({'PUBLIC_TRUSTED_HOST': 'beta.example'},
                    {'PUBLIC_TRUSTED_HOST': 'https://beta.example,htps://www.example'},
                    {'PUBLIC_TRUSTED_HOST': 'https://*.example'},
                    {'PUBLIC_PACKAGE_BASE_URL': 'lib.example'}):
            result, calls = self.run_script(**env)
            self.assertNotEqual(result.returncode, 0, env)
            self.assertIn(list(env)[0], result.stderr)
            self.assertEqual([c for c in calls if c.startswith(('npm', 'gsutil'))], [])

    def test_windows_line_ends_in_build_env_do_no_harm(self):
        (self.dir / 'build.env').write_bytes(BUILD_ENV.replace('\n', '\r\n').encode())
        result, _ = self.run_script()
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(json.loads((self.dir / 'build/config.json').read_text())['PUBLIC_PACKAGE_BASE_URL'],
                         'https://lib.example')
        self.assertEqual((self.dir / 'build/index.html').read_text(), 'https://beta.example\n')

    def test_failed_upload_stops_before_the_page(self):
        result, calls = self.run_script(fail_upload='vpython.zip')
        self.assertNotEqual(result.returncode, 0)
        self.assertNotIn('build/index.html', ' '.join(self.uploads(calls)))

    def test_settings_file_is_never_cached(self):
        _, calls = self.run_script()
        [upload] = [c for c in self.uploads(calls) if 'build/config.json' in c]
        self.assertIn('Cache-Control:no-cache', upload)

    def test_config_json_holds_the_production_values(self):
        self.run_script()
        self.assertEqual(json.loads((self.dir / 'build/config.json').read_text()),
                         {'PUBLIC_TRUSTED_HOST': 'https://beta.example',
                          'PUBLIC_PACKAGE_BASE_URL': 'https://lib.example'})

    def test_values_on_the_command_line_win(self):
        self.run_script(PUBLIC_TRUSTED_HOST='https://a.example,https://b.example')
        config = json.loads((self.dir / 'build/config.json').read_text())
        self.assertEqual(config['PUBLIC_TRUSTED_HOST'], 'https://a.example,https://b.example')
        self.assertEqual((self.dir / 'build/index.html').read_text().strip(), 'https://a.example,https://b.example')

    def test_developers_own_env_file_is_untouched(self):
        self.run_script()
        self.assertIn('localhost:8080', (self.dir / '.env').read_text())


if __name__ == '__main__':
    unittest.main()
