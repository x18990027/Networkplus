@echo off & goto :start
'''
:start
setlocal
cd /d "%~dp0"
reg query "HKCU\Software\Google\Chrome\NativeMessagingHosts\local.network_plus" /ve >nul 2>&1
if errorlevel 1 goto install
reg query "HKCU\Software\Google\Chrome\NativeMessagingHosts\local.network_plusplus" /ve >nul 2>&1
if not errorlevel 1 goto install
set PYTHONUTF8=1
where py >nul 2>&1
if errorlevel 1 (
  where python >nul 2>&1 || goto install
  python "compat-mac.command" --offer
) else (
  py -3 "compat-mac.command" --offer
)
if "%errorlevel%"=="0" exit /b 0
if "%errorlevel%"=="10" goto install
pause
exit /b 1
:install
if exist "..\native\networkpp.exe" (
  "..\native\networkpp.exe" --install
  pause
  exit /b
)
where py >nul 2>&1
if errorlevel 1 (
  python -x "%~f0"
) else (
  py -3 -x "%~f0"
)
if errorlevel 1 echo Installation failed. Check Python 3.9+, JDK 17 and IntelliJ IDEA.
pause
exit /b
'''
"""Per-user Chrome native messaging installation. No elevation required."""
import base64
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys

HOME = Path(__file__).resolve().parents[1] / 'native'


def resolve_idea():
    paths = [os.environ.get('IDEA_BIN'), shutil.which('idea64.exe')]
    for location in ('ProgramFiles', 'LOCALAPPDATA'):
        folder = Path(os.environ[location])
        for base in (folder / 'JetBrains', folder / 'Programs'):
            paths.extend(sorted(base.glob('IntelliJ IDEA*/bin/idea64.exe'), reverse=True))
    for path in paths:
        if path and Path(path).is_file():
            return Path(path)
    path = Path(input('Enter full path to idea64.exe: ').strip().strip('"'))
    if not path.is_file() or path.name.lower() != 'idea64.exe':
        raise ValueError('Invalid IntelliJ IDEA path')
    return path


def main():
    import winreg
    idea = resolve_idea()
    candidates = [idea.parent.parent / 'jbr' / 'bin' / 'javac.exe']
    if os.environ.get('JAVA_HOME'):
        candidates.append(Path(os.environ['JAVA_HOME']) / 'bin' / 'javac.exe')
    if shutil.which('javac.exe'):
        candidates.append(Path(shutil.which('javac.exe')))
    javac = next((path for path in candidates if path.is_file()), None)
    if not javac:
        raise RuntimeError('Set JAVA_HOME to your JDK 17+ directory')
    subprocess.run([str(javac), '--release', '11', '-encoding', 'UTF-8', '-d', str(HOME),
                    str(HOME / 'RouteIndex.java')], check=True)
    config = dict(java=str(javac.with_name('java.exe')), idea=str(idea), projects=[])
    (HOME / 'config.json').write_text(json.dumps(config), encoding='utf-8')
    # Use a relative script path and pass only the fixed native host to Python.
    launcher = HOME / 'launch.cmd'
    exe = sys.executable.replace('%', '%%')
    launcher.write_text('@echo off\nsetlocal DisableDelayedExpansion\n"'
                        + exe + '" -B -u "%~dp0host.py"\n', encoding='mbcs')
    key = json.loads((HOME.parent / 'manifest.json').read_text(encoding='utf-8'))['key']
    digest = hashlib.sha256(base64.b64decode(key)).hexdigest()[:32]
    ext = ''.join(chr(97 + int(c, 16)) for c in digest)
    name = 'local.network_plusplus'
    manifest = HOME / (name + '.json')
    manifest.write_text(json.dumps(dict(name=name, description='Network++ IDEA connector',
        path=str(launcher), type='stdio', allowed_origins=['chrome-extension://' + ext + '/'])),
        encoding='utf-8')
    with winreg.CreateKey(winreg.HKEY_CURRENT_USER, 'Software\\Google\\Chrome\\NativeMessagingHosts\\' + name) as reg:
        winreg.SetValueEx(reg, '', 0, winreg.REG_SZ, str(manifest))
    print('Installed Network++. Load unpacked extension from', HOME.parent)


if __name__ == '__main__':
    main()
