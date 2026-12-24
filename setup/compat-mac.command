#!/usr/bin/env python3
"""Authorize or revoke the current extension for an existing per-user Chrome host."""
import base64
import hashlib
import json
import os
from pathlib import Path
import sys
import subprocess
import tempfile

HOST = 'local.network_plus'


def registered_manifest():
    if sys.platform == 'win32':
        import winreg
        path = r'Software\Google\Chrome\NativeMessagingHosts' + '\\' + HOST
        with winreg.OpenKey(winreg.HKEY_CURRENT_USER, path) as key:
            name, _ = winreg.QueryValueEx(key, '')
        return Path(name)
    return Path.home() / 'Library/Application Support/Google/Chrome/NativeMessagingHosts' / (HOST + '.json')


def origin_for(manifest):
    key = json.loads(manifest.read_text(encoding='utf8'))['key']
    digest = hashlib.sha256(base64.b64decode(key, validate=True)).hexdigest()[:32]
    return 'chrome-extension://' + ''.join(chr(97 + int(c,16)) for c in digest) + '/'


def prompt(executable, origin, offer):
    message = (f"检测到旧版 IDEA 连接器。是否允许 Network++ 复用？\n\n"
               f"{executable}\n{origin}\n\n"
               "授权允许插件访问旧连接器的全部接口。Network++ 仅使用检测、索引和源码定位。")
    if sys.platform == "win32":
        import ctypes
        from ctypes import wintypes
        ask = ctypes.windll.user32.MessageBoxW
        ask.argtypes = (wintypes.HWND, wintypes.LPCWSTR, wintypes.LPCWSTR, wintypes.UINT)
        message += "\n\n是：授权复用" + ("  否：安装新版  取消：不更改" if offer else "  否：取消")
        choice = ask(None, message, "Network++", 0x20 | (0x203 if offer else 0x104))
        return "grant" if choice == 6 else "install" if choice == 7 and offer else "cancel"
    if sys.platform == "darwin":
        buttons = '{"取消", "安装新版", "授权复用"}' if offer else '{"取消", "授权复用"}'
        script = ('on run argv\nreturn button returned of (display dialog (item 1 of argv) '
                  'with title "Network++" buttons ' + buttons +
                  ' default button "取消" cancel button "取消")\nend run')
        result = subprocess.run(["/usr/bin/osascript","-e",script,message],capture_output=True,text=True)
        if result.returncode and "-128" not in result.stderr:
            raise ValueError("无法打开授权弹窗。请检查系统设置。")
        return {"授权复用":"grant","安装新版":"install"}.get(result.stdout.strip(),"cancel")
    return "cancel"


def authorize(path, origin, decide=None, offer=False):
    if not path.is_absolute() or path.is_symlink() or not path.is_file():
        raise ValueError('未找到有效的旧版注册文件，请改用新版安装脚本。')
    original = path.read_bytes()
    data = json.loads(original.decode('utf-8-sig'))
    allowed = data.get('allowed_origins')
    if data.get('name') != HOST or data.get('type') != 'stdio' or not isinstance(allowed,list) or not allowed:
        raise ValueError('旧版注册信息异常，未更改。')
    executable = Path(data['path'])
    revoke = origin in allowed
    if not revoke and (not executable.is_absolute() or not executable.is_file()):
        raise ValueError('旧版程序已移动，请重新安装连接器。')
    print('旧版连接器', executable)
    print('当前插件', origin)
    if revoke:
        if offer:
            return "install"
        if len(allowed) == 1:
            raise ValueError('已授权。未移除唯一的来源。')
        if (decide or input)('当前已兼容。输入 REMOVE 可撤销本插件的授权，直接回车保留：').strip() != 'REMOVE':
            return False
        allowed.remove(origin)
    else:
        choice = (decide or prompt)(executable,origin,offer)
        if choice == "install" and offer:
            return "install"
        if choice != "grant":
            return False
        allowed.append(origin)
    with tempfile.NamedTemporaryFile('w', dir=path.parent, encoding='utf8',delete=False) as tmp:
        temp = Path(tmp.name)
        json.dump(data,tmp,ensure_ascii=False,indent=2)
    try:
        if path.read_bytes() != original:
            raise ValueError('注册信息已变化，请重试。')
        os.replace(temp,path)
    finally:
        temp.unlink(missing_ok=True)
    print('已撤销授权。' if revoke else '已授权，返回 Network++ 后自动连接。')
    return True


def offer_legacy():
    try:
        path = registered_manifest()
        if (not path.is_file() or not path.is_absolute() or path.is_symlink()):
            return False
        if sys.platform == "win32":
            import winreg
            try:
                with winreg.OpenKey(winreg.HKEY_CURRENT_USER,
                        r"Software\Google\Chrome\NativeMessagingHosts\local.network_plusplus"):
                    return False
            except FileNotFoundError:
                pass
        elif path.with_name("local.network_plusplus.json").is_file():
            return False
        origin = origin_for(Path(__file__).resolve().parents[1] / "manifest.json")
        return authorize(path, origin, prompt, offer=True) != "install"
    except (FileNotFoundError,ValueError,KeyError,TypeError) as error:
        print("无法复用，将继续安装新版。", error)
        return False


if __name__ == '__main__':
    try:
        if "--offer" in sys.argv:
            sys.exit(0 if offer_legacy() else 10)
        authorize(registered_manifest(),origin_for(Path(__file__).resolve().parents[1] / 'manifest.json'))
    except (OSError,ValueError,KeyError,TypeError,EOFError) as error:
        print('未修改旧版注册。请检查旧连接器或运行新版安装脚本。',error)
        sys.exit(1)
