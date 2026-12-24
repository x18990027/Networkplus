import json
from pathlib import Path
import runpy
import tempfile
import unittest
from unittest.mock import patch

root = Path(__file__).resolve().parents[1]
compat = runpy.run_path(str(root / 'setup/compat-mac.command'))


class Compatibility(unittest.TestCase):
    def test_grant_cancel_revoke(self):
        origin = compat['origin_for'](root/'manifest.json')
        with tempfile.TemporaryDirectory() as tmp:
            file = Path(tmp)/'host.json'
            old = dict(name=compat['HOST'], type='stdio', path=str(Path(__file__).resolve()),
                       allowed_origins=['chrome-extension://'+'a'*32+'/'],description='fixture')
            file.write_text(json.dumps(old))
            def run(answer):
                return compat['authorize'](file,origin,lambda *_: answer)
            self.assertFalse(run(''))
            self.assertEqual(json.loads(file.read_text()),old)
            self.assertTrue(run('grant'))
            self.assertEqual(json.loads(file.read_text())['allowed_origins'],old['allowed_origins']+[origin])
            self.assertFalse(run('grant'))
            self.assertTrue(run('REMOVE'))
            self.assertEqual(json.loads(file.read_text()),old)


    def test_installer_choices(self):
        run = compat['offer_legacy']
        origin = compat['origin_for'](root/'manifest.json')
        with tempfile.TemporaryDirectory() as tmp:
            file = Path(tmp)/'host.json'
            old = dict(name=compat['HOST'],type='stdio',path=str(Path(__file__).resolve()),
                       allowed_origins=['chrome-extension://'+'b'*32+'/'])
            with patch.dict(run.__globals__, registered_manifest=lambda:file), patch('sys.platform','darwin'):
                self.assertFalse(run())
                file.write_text(json.dumps(old))
                for choice,handled in [('cancel',True),('install',False),('grant',True)]:
                    with patch.dict(run.__globals__,prompt=lambda *_:choice):
                        self.assertEqual(run(),handled)
                        allowed=json.loads(file.read_text())['allowed_origins']
                        self.assertEqual(origin in allowed,choice=='grant')
                self.assertFalse(run())
                file.with_name('local.network_plusplus.json').touch()
                self.assertFalse(run())


if __name__ == '__main__':
    unittest.main()
