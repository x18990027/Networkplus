"""Register the packaged native host for the current Chrome user."""
import base64
import hashlib
import json
import os
from pathlib import Path
import shutil
import sys

NAME = 'local.network_plusplus'


def install():
    exe = Path(sys.executable).resolve()
    folder = exe.parent
    win = sys.platform == 'win32'
    paths = [os.getenv('IDEA_BIN')]
    if win:
        import winreg
        paths.append(shutil.which('idea64.exe'))
        for location in ('ProgramFiles', 'LOCALAPPDATA'):
            for base in ('JetBrains', 'Programs'):
                paths.extend(sorted((Path(os.environ[location]) / base).glob('IntelliJ IDEA*/bin/idea64.exe'), reverse=True))
    else:
        for base in (Path('/Applications'), Path.home() / 'Applications'):
            paths.extend(base.glob('IntelliJ IDEA*.app/Contents/MacOS/idea'))
    idea = next((Path(p).resolve() for p in paths if p and Path(p).is_file()), None)
    if not idea:
        sys.exit('IDEA not found. Set IDEA_BIN to the IntelliJ IDEA executable.')
    java = idea.parents[1] / ('jbr/bin/java.exe' if win else 'jbr/Contents/Home/bin/java')
    if not java.is_file() and os.getenv('JAVA_HOME'):
        java = Path(os.environ['JAVA_HOME']) / 'bin' / ('java.exe' if win else 'java')
    if not java.is_file():
        sys.exit('Java not found. Set JAVA_HOME to a JDK 11+ directory.')
    (folder / 'config.json').write_text(json.dumps(dict(java=str(java), idea=str(idea))), encoding='utf8')
    key = json.loads((folder.parent / 'manifest.json').read_text(encoding='utf8'))['key']
    digest = hashlib.sha256(base64.b64decode(key)).hexdigest()[:32]
    origin = 'chrome-extension://' + ''.join(chr(97 + int(c, 16)) for c in digest) + '/'
    hosts = folder if win else Path.home() / 'Library/Application Support/Google/Chrome/NativeMessagingHosts'
    hosts.mkdir(parents=True, exist_ok=True)
    manifest = hosts / (NAME + '.json')
    manifest.write_text(json.dumps(dict(name=NAME, description='Network++ IDEA connector',
        path=str(exe), type='stdio', allowed_origins=[origin])), encoding='utf8')
    if win:
        with winreg.CreateKey(winreg.HKEY_CURRENT_USER, 'Software\\Google\\Chrome\\NativeMessagingHosts\\' + NAME) as key:
            winreg.SetValueEx(key, '', 0, winreg.REG_SZ, str(manifest))
    print('Network++ installed. Reopen DevTools.')
