#!/bin/bash
set -eu
cd "$(dirname "$0")/.."
trap 'echo "安装失败，出错行 $LINENO。请保留上方终端报错。"' ERR
hosts="$HOME/Library/Application Support/Google/Chrome/NativeMessagingHosts"
if [[ -f "$hosts/local.network_plus.json" && ! -f "$hosts/local.network_plusplus.json" ]] && command -v python3 >/dev/null; then
  if python3 setup/compat-mac.command --offer; then
    exit 0
  else
    status=$?
    [[ $status == 10 ]] || exit "$status"
  fi
fi
if [[ -f native/networkpp ]]; then
  chmod +x native/networkpp
  exec native/networkpp --install
fi
root="$HOME"
home="$PWD/native"
idea="${IDEA_BIN:-/Applications/IntelliJ IDEA CE.app/Contents/MacOS/idea}"
if [ ! -x "$idea" ]; then idea="/Applications/IntelliJ IDEA.app/Contents/MacOS/idea"; fi
if [ ! -x "$idea" ]; then
  idea="$(find /Applications "$HOME/Applications" -path '*/IntelliJ IDEA*.app/Contents/MacOS/idea' -print -quit 2>/dev/null || true)"
fi
if [ ! -x "$idea" ]; then echo "请用 IDEA_BIN 指定 IDEA 命令行程序路径"; exit 1; fi
# 优先复用 IDEA 内置 JBR，避免额外配置开发环境。
jdk="$(dirname "$(dirname "$idea")")/jbr/Contents/Home"
if [ ! -x "$jdk/bin/javac" ]; then
  jdk="${JAVA_HOME:-$(/usr/libexec/java_home -v 17 2>/dev/null || true)}"
fi
if [ ! -x "$jdk/bin/javac" ]; then echo "未找到 javac，请设置 JAVA_HOME 指向 JDK 17 或更高版本"; exit 1; fi
umask 077
mkdir -p "$home" "$hosts"
"$jdk/bin/javac" --release 11 -encoding UTF-8 -d "$home" native/RouteIndex.java
app="$home/Network++ Focus.app"
if [ ! -x "$app/Contents/MacOS/Network++ Focus" ] || [ native/FocusProject.m -nt "$app" ] || [ native/Info.plist -nt "$app" ]; then
  mkdir -p "$app/Contents/MacOS"
  cp native/Info.plist "$app/Contents/Info.plist"
  /usr/bin/clang -fobjc-arc -framework Cocoa -framework ApplicationServices native/FocusProject.m -o "$app/Contents/MacOS/Network++ Focus"
  /usr/bin/codesign --force --sign - "$app"
  touch "$app"
fi
chmod 700 "$home/host.py"
/usr/bin/python3 - "$root" "$home" "$hosts" "$idea" "$jdk/bin/java" <<'PY'
import base64, hashlib, json, sys, struct, subprocess, shutil, os
from pathlib import Path
root, home, hosts, idea, java = sys.argv[1:]
key = json.loads(Path("manifest.json").read_text())["key"]
digest = hashlib.sha256(base64.b64decode(key)).hexdigest()[:32]
ext = ''.join(chr(97+int(n,16)) for n in digest)
def write(file, config):
    file.write_text(json.dumps(config, indent=2, ensure_ascii=False))
# 预设工程用于兼容旧版面板和窗口置前工具。
projects = []
# Chrome 只启动用户应用支持目录中的连接器，避免依赖下载目录、移动磁盘和解压路径。
runtime = Path.home() / 'Library/Application Support/Network++/connector'
runtime.mkdir(parents=True, exist_ok=True, mode=0o700)
config = dict(projects=projects, java=java, idea=idea, source=str(Path(home).resolve()))
write(Path(home)/'config.json', config)
for name in ('host.py', 'RouteIndex.class', 'config.json'):
    target = runtime / name
    staging = runtime / (name + '.new')
    shutil.copyfile(Path(home)/name, staging)
    staging.chmod(0o700 if name == 'host.py' else 0o600)
    os.replace(staging,target)
executable = str(runtime/'host.py')
# 注册前按 Chrome 的消息格式启动实际文件，区分脚本执行失败与浏览器注册失败。
ping = b'{"action":"ping"}'
reply = subprocess.run([executable, 'chrome-extension://'+ext+'/'],
                       input=struct.pack('=I',len(ping))+ping, stdout=subprocess.PIPE,
                       timeout=10, check=True, cwd='/').stdout
status = json.loads(reply[4:])
if not status.get('connected'):
    sys.exit(status.get('error') or '连接器未通过启动自检')
print('本机连接器启动自检通过')
write(Path(hosts)/'local.network_plusplus.json' , dict(name='local.network_plusplus',
      description='Network++ IDEA connector', path=executable, type='stdio',
      allowed_origins=['chrome-extension://'+ext+'/']))
print('Chrome 注册目录',hosts)
print('连接器路径',executable)
print('辅助功能授权位置',Path(home)/'Network++ Focus.app')
print('已注册本机连接器，扩展 ID',ext)
print('在 chrome://extensions 开启开发者模式，加载已解压的扩展程序，选择',Path.cwd())
PY
