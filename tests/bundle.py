"""Verify the release connector without registering it with Chrome."""
import json
import os
from pathlib import Path
import shutil
import struct
import subprocess
import sys
import tempfile
import zipfile

with tempfile.TemporaryDirectory() as tmp:
    root = Path(tmp).resolve() / '示例 Project'
    with zipfile.ZipFile(sys.argv[1]) as package:
        assert not any(n.endswith(('config.json', '.py', '.class')) for n in package.namelist())
        package.extractall(root)
    native = root / 'Networkplus/native'
    exe = native / ('networkpp.exe' if os.name == 'nt' else 'networkpp')
    exe.chmod(0o755)
    if sys.platform == 'darwin':
        # Keep registration inside the temporary home.
        subprocess.run([exe,'--install'],env=dict(os.environ,HOME=tmp,JAVA_HOME=os.environ.get('JAVA_HOME','/usr'),IDEA_BIN='/usr/bin/true'),check=True)
    (native/'config.json').write_text(json.dumps(dict(java=shutil.which('java'),idea=str(exe))))
    folder = root/'src/main/java'
    folder.mkdir(parents=True)
    (root/'pom.xml').touch()
    (folder/'ItemController.java').write_text('@RestController class ItemController { @GetMapping("/items") public String get(){return "";} }')
    def request(payload):
        raw = json.dumps(payload).encode()
        result = subprocess.run([exe], input=struct.pack('=I',len(raw))+raw, stdout=subprocess.PIPE,
                                check=True,timeout=40,env=dict(os.environ,PATH='')).stdout
        size, = struct.unpack('=I',result[:4])
        return json.loads(result[4:4+size])
    assert request({'action':'ping'})['connected']
    response = request({'action':'index','projects':[dict(name='items',dir=str(root))]})
    assert response.get('rows',[{}])[0].get('path') == '/items', response
    print('Packaged connector PASS')
