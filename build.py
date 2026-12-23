"""Run on each target OS with Python, PyInstaller, JDK and (macOS) Xcode CLI tools."""
from pathlib import Path
import platform
import shutil
import subprocess
import sys
import tempfile
import zipfile

root = Path(__file__).resolve().parent
win = sys.platform == 'win32'
assert win or sys.platform == 'darwin'
target = ('windows' if win else 'macos') + '-' + platform.machine().lower().replace('amd64','x64').replace('x86_64','x64')
def run(*args):
    subprocess.run(args, check=True, cwd=root)

with tempfile.TemporaryDirectory() as tmp:
    work = Path(tmp)
    pkg = work / 'Networkplus'
    native = pkg / 'native'
    setup = pkg / 'setup'
    native.mkdir(parents=True)
    setup.mkdir()
    for name in 'manifest.json devtools.html devtools.js panel.html panel.js insights.js tools.js replay.js theme.js panel.css network.js payload.js routes.js settings.js README.md LICENSE'.split():
        shutil.copy(root/name, pkg/name)
    run('javac','--release','11','-encoding','UTF-8','-d',tmp,'native/RouteIndex.java')
    run(sys.executable,'-m','PyInstaller','--onefile','--clean','--name','networkpp',
        '--specpath',tmp,'--workpath',work/'build','--distpath',native,
        '--add-data',str(work/'RouteIndex.class')+':.', 'native/host.py')
    if win:
        (setup/'install-windows.cmd').write_text('@echo off\ncd /d "%~dp0.."\nnative\\networkpp.exe --install\npause\n')
        shutil.copy(root/'setup/uninstall-windows.cmd',setup)
    else:
        app = native/'Network++ Focus.app'
        binary = app/'Contents/MacOS/Network++ Focus'
        binary.parent.mkdir(parents=True)
        shutil.copy(root/'native/Info.plist',app/'Contents')
        run('clang','-fobjc-arc','-framework','Cocoa','-framework','ApplicationServices','native/FocusProject.m','-o',binary)
        run('codesign','--force','--sign','-',app)
        installer = setup/'install-mac.command'
        installer.write_text('#!/bin/bash\nset -eu\ncd "$(dirname "$0")/.."\nchmod +x native/networkpp\nnative/networkpp --install\n')
        installer.chmod(0o755)
        shutil.copy(root/'setup/uninstall-mac.command',setup)
    with zipfile.ZipFile(root/f'Networkplus-{target}.zip','w',zipfile.ZIP_DEFLATED) as archive:
        for path in pkg.rglob('*'):
            if path.is_file():
                archive.write(path,path.relative_to(work))
