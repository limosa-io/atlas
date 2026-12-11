"""Offline deployment replay: fake external commands, isolated host filesystem."""
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
import unittest
import uuid

ROOT = Path(__file__).resolve().parents[1]

class DeploymentReplay(unittest.TestCase):
    def test_initial_repeat_and_upgrade(self):
        with tempfile.TemporaryDirectory() as work:
            base = Path(work)
            bin_dir = base / 'bin'
            bin_dir.mkdir()
            mock = bin_dir / 'mock'
            mock.write_text('''#!/usr/bin/env python3
import os, sys, pathlib, shutil
name=pathlib.Path(sys.argv[0]).name
args=sys.argv[1:]
with open(os.environ['COMMAND_LOG'], 'a') as f: f.write(name+' '+' '.join(args)+'\\n')
if name=='id': print('0')
if name=='install':
    if '-d' in args: pathlib.Path(args[-1]).mkdir(parents=True, exist_ok=True)
    else: shutil.copyfile(args[-2], args[-1])
if name=='docker':
    if args[:2]==['image','inspect']: print(os.environ['MOCK_IMAGE_ID'])
    if 'ps' in args: print('running-container')
''')
            mock.chmod(0o755)
            for name in ['id', 'install', 'docker', 'cloud-init', 'systemctl', 'curl']:
                (bin_dir / name).symlink_to(mock)
            script = (ROOT / 'deploy/scaleway/remote-deploy.sh').read_text()
            for old, new in [('/opt/atlas', str(base / 'atlas')),
                             ('/var/backups/atlas', str(base / 'backups')),
                             ('/run/atlas-deploy.lock', str(base / 'deploy.lock'))]:
                script = script.replace(old, new)
            runner = base / 'remote.sh'
            runner.write_text(script)
            log = base / 'commands'
            env = dict(os.environ, PATH=str(bin_dir)+':'+os.environ['PATH'],
                       COMMAND_LOG=str(log), MOCK_IMAGE_ID='sha256:first')
            def run(image_id, production_env=None):
                stage = Path('/tmp/atlas-deploy.' + uuid.uuid4().hex)
                stage.mkdir()
                try:
                    for name in ['compose.yaml', 'Caddyfile']:
                        shutil.copyfile(ROOT / 'deploy/scaleway' / name, stage / name)
                    (stage / 'image-ref').write_text('atlas:release1\n')
                    (stage / 'image-id').write_text(image_id+'\n')
                    (stage / 'profile').write_text('small\n')
                    (stage / 'image.tar').touch()
                    if production_env is not None:
                        (stage / 'production.env').write_text(production_env)
                    (stage / 'assets').mkdir()
                    (stage / 'assets/app-test.js').write_text('test')
                    env['MOCK_IMAGE_ID'] = image_id
                    subprocess.run(['bash', str(runner), str(stage)], env=env,
                                   check=True, capture_output=True, text=True)
                finally:
                    shutil.rmtree(stage, ignore_errors=True)
            run('sha256:first')
            secret = (base / 'atlas/.env.production').read_text()
            first = log.read_text()
            self.assertIn('docker load', first)
            self.assertNotIn('scripts/backup.js', first)
            self.assertIn('APP_MEMORY=640m', (base / 'atlas/runtime.env').read_text())
            log.write_text('')
            run('sha256:first')
            self.assertNotIn('docker load', log.read_text())
            self.assertNotIn('scripts/backup.js', log.read_text())
            self.assertEqual(secret, (base / 'atlas/.env.production').read_text())
            log.write_text('')
            run('sha256:second')
            actions = log.read_text()
            self.assertLess(actions.index('scripts/backup.js'), actions.index('docker load'))
            self.assertEqual(secret, (base / 'atlas/.env.production').read_text())
            self.assertTrue((base / 'atlas/previous-runtime.env').exists())
            log.write_text('')
            updated = secret + 'GITHUB_CLIENT_ID=test-id\nGITHUB_CLIENT_SECRET=test-secret\n'
            run('sha256:second', updated)
            self.assertIn('scripts/backup.js', log.read_text())
            self.assertEqual(updated, (base / 'atlas/.env.production').read_text())
            self.assertEqual(secret, (base / 'atlas/previous-production.env').read_text())
            log.write_text('')
            run('sha256:second')
            self.assertNotIn('docker load', log.read_text())
            self.assertEqual(updated, (base / 'atlas/.env.production').read_text())

if __name__ == '__main__':
    unittest.main()
