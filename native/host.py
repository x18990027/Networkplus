#!/usr/bin/python3
"""One local process per Network++ panel. Only open a route returned by this process."""
import json
import os
import struct
import subprocess
import sys
import tempfile
import time
from pathlib import Path
from urllib.parse import urlencode, quote

FROZEN = getattr(sys, "frozen", False)
HOME = Path(sys.executable if FROZEN else __file__).resolve().parent


def source_files(root):
    for base, dirs, files in os.walk(root):
        dirs[:] = sorted(d for d in dirs if not d.startswith('.') and d not in
                         ('target', 'build', 'out', 'node_modules', 'dist'))
        if '/src/main/java/' not in Path(base).as_posix() + '/':
            continue
        for name in sorted(files):
            if name.endswith('.java'):
                file = (Path(base) / name).resolve()
                if root in file.parents and not any(c in str(file) for c in '\n\t\r'):
                    if 'Controller' in name or b'Controller' in file.read_bytes():
                        yield file


def index(root, java, scope=None, package=''):
    candidates = {str(f): f.stat().st_mtime_ns for f in source_files(scope or root)}
    if not candidates:
        return []
    package = ','.join(package.replace('，', ',').replace(',', ' ').split())
    result = subprocess.run([java, '-Dfile.encoding=UTF-8', '-cp', str(getattr(sys, '_MEIPASS', HOME)), 'RouteIndex', package],
                            input='\n'.join(candidates), capture_output=True, encoding='utf8',
                            check=True, timeout=30, cwd=HOME)
    rows = []
    for row in result.stdout.splitlines():
        if not row:
            continue
        file, line, verb, path, method, title = row.split('\t', 5)
        module = Path(file).relative_to(root).parts[0]
        rows.append((root, file, candidates[file], dict(project=root.name, line=int(line),
                     verb=verb, path=path, method=method, title=title,
                     module='' if module == 'src' else module)))
    return rows


def send(message):
    payload = json.dumps(message, ensure_ascii=False, separators=(',', ':')).encode()
    sys.stdout.buffer.write(struct.pack('=I', len(payload)) + payload)
    sys.stdout.buffer.flush()


def receive():
    header = sys.stdin.buffer.read(4)
    if not header:
        return None
    size, = struct.unpack('=I', header)
    if size > 524288:
        raise ValueError('消息过长')
    return json.loads(sys.stdin.buffer.read(size))


def idea_name(root):
    # 用户可能在 IDEA 中重命名过工程，显示名称与项目目录名不一定相同。
    try:
        file = root / '.idea' / '.name'
        if not file.is_symlink() and file.stat().st_size <= 1024:
            name = file.read_text(encoding='utf-8-sig').strip()
            if name and name.isprintable():
                return name
    except (OSError, UnicodeError):
        pass
    return root.name


def navigation_uri(root, path, line):
    # IDEA 的 navigate/reference 在指定工程内解析相对路径，光标坐标从 0 开始。
    # 不使用 --line + 绝对路径，以免 IDEA 把外部文件打开在最近活动的工程中。
    relative = path.relative_to(root).as_posix()
    query = urlencode({'project': idea_name(root), 'path': f'{relative}:{line - 1}:0'},
                      safe='/:', quote_via=quote)
    return 'jetbrains://idea/navigate/reference?' + query


def focus_project(idea, project, path, source=HOME):
    # 由 Launch Services 独立启动，避免命令行子进程沿用调用方的辅助功能权限。
    app = Path(source) / 'Network++ Focus.app'
    try:
        with tempfile.NamedTemporaryFile() as result:
            subprocess.run(['/usr/bin/open', '-gn', '--stdout', result.name, str(app),
                            '--args', idea, project, str(path)], check=True, timeout=2,
                           stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL,
                           stderr=subprocess.DEVNULL)
            # 短进程可能在 open -W 开始等待之前退出，直接读取本次调用的结果。
            for _ in range(80):
                code = result.read().strip()
                if code:
                    break
                time.sleep(0.025)
    except (OSError, subprocess.SubprocessError):
        code = None
    return code, {
        b'0': '',
        b'1': '请在系统设置 → 隐私与安全性 → 辅助功能中允许 Network++ Focus.app',
        b'2': '已发送定位，未匹配到工程窗口 · ' + project,
        b'4': '多个窗口匹配同一源码 · ' + project,
        b'5': 'IDEA 暂未返回窗口列表',
        b'3': 'IDEA 未能置前 · ' + project,
    }.get(code, '窗口工具启动失败或超时，请重新安装连接器')


def resolve_project(project, base):
    # 兼容旧版相对路径；绝对路径和 ~ 不依赖工作区。仅在所选工程内缩小扫描范围。
    directory = Path(project['dir']).expanduser()
    root = (base / directory).resolve(strict=True)
    sub = Path(project.get('scope') or '.')
    scope = (root / sub).resolve(strict=True)
    if (sub.is_absolute() or (scope != root and root not in scope.parents)
            or not scope.is_dir() or not root.name
            or not any((root / marker).exists() for marker in
                       ('pom.xml', 'build.gradle', 'build.gradle.kts', 'settings.gradle',
                        'settings.gradle.kts', '.idea', 'src/main/java'))):
        raise ValueError('请检查工程根目录或子目录')
    return root, scope


def settings_file():
    folder = Path(os.environ['LOCALAPPDATA']) if sys.platform == 'win32' else Path.home() / 'Library/Application Support'
    return folder / 'Network++' / 'projects.json'


def project_backup(request):
    # 固定在当前用户目录，浏览器不能指定备份文件名。只存项目配置，不存网络记录。
    path = settings_file()
    if request['action'] == 'readProjects':
        if not path.exists():
            return {'snapshot': None}
        raw = path.read_text(encoding='utf-8')
        if len(raw.encode('utf-8')) > 524288:
            raise ValueError('项目备份过大')
        return {'snapshot': json.loads(raw)}
    data = request['snapshot']
    items = data.get('items')
    if (not isinstance(items, list) or not isinstance(data.get('savedAt'), int)
            or not all(isinstance(item, dict) and item.get('name') for item in items)):
        raise ValueError('项目配置无效')
    path.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
    if path.exists():
        previous = path.read_text(encoding='utf-8')
        try:
            old = json.loads(previous)
            if old.get('savedAt', 0) >= data['savedAt']:
                return {'saved': old == data}
        except (ValueError, AttributeError):
            if not data['savedAt']:
                raise ValueError('已有备份无法解析，未覆盖')
    # 同目录临时文件原子替换，防止升级或关闭浏览器时留下半份配置。
    with tempfile.NamedTemporaryFile(mode='w', dir=path.parent, encoding='utf-8', delete=False) as f:
        temp = Path(f.name)
        json.dump(data, f, ensure_ascii=False, separators=(',', ':'))
    try:
        os.replace(temp, path)
    finally:
        temp.unlink(missing_ok=True)
    return {'saved': True}


def serve():
    config = None
    rows = []
    while True:
        request = receive()
        if request is None:
            return
        if request.get('action') == 'ping':
            missing = [name for name in (('config.json',) if FROZEN else ('config.json','RouteIndex.class')) if not (HOME / name).is_file()]
            if missing:
                send({'connected': False, 'error': '缺少 ' + ', '.join(missing) + '，请重新运行安装脚本'})
            else:
                settings = json.loads((HOME / 'config.json').read_text(encoding='utf-8'))
                missing = [key for key in ('java', 'idea') if not os.access(settings.get(key,''), os.X_OK)]
                send({'connected': not missing, 'error': '程序路径不可用，请重新安装 · ' + ', '.join(missing) if missing else ''})
            return
        if request.get('action') in ('readProjects', 'writeProjects'):
            send(project_backup(request))
            return
        if config is None:
            config = json.loads((HOME / 'config.json').read_text(encoding='utf-8'))
            base = Path.home().resolve()
        if request.get('action') == 'index':
            rows = []
            skipped = {}
            for project in request.get('projects', []):
                try:
                    root, scope = resolve_project(project, base)
                    found = index(root, config['java'], scope, project.get('packageName', ''))
                    for row in found:
                        row[3]['project'] = project['name']
                        rows.append(row)
                    if not found:
                        skipped[project['name']] = '未扫描到接口，请检查 Java 包名和扫描目录'
                except FileNotFoundError as exc:
                    skipped[project['name']] = '路径不存在 · ' + str(exc.filename)
                except PermissionError as exc:
                    skipped[project['name']] = '无读取或执行权限 · ' + str(exc.filename)
                except subprocess.TimeoutExpired:
                    skipped[project['name']] = '扫描超时，请缩小扫描目录'
                except subprocess.CalledProcessError:
                    skipped[project['name']] = 'Java 扫描失败，请检查 JDK 和安装脚本输出'
                except (ValueError, OSError, RuntimeError, subprocess.SubprocessError) as exc:
                    skipped[project['name']] = str(exc)[:160]
            for offset in range(0, len(rows), 200):
                send({'rows': [data for _, _, _, data in rows[offset:offset+200]]})
            send({'ready': True, 'issues': skipped, 'warning': '请检查工程配置 · ' + ', '.join(skipped) if skipped else ''})
        elif request.get('action') == 'open':
            key = request.get('id')
            if type(key) is not int or not 0 <= key < len(rows):
                send({'error': '未找到该接口，请重新扫描'})
                continue
            root, file, stamp, data = rows[key]
            path = Path(file)
            if (root not in path.parents or not path.is_file() or path.resolve() != path
                    or path.stat().st_mtime_ns != stamp):
                send({'error': '源码已变更，请重新扫描后定位'})
                continue
            # 仅接收索引编号，浏览器无法指定文件、可执行程序或命令行参数。
            uri = navigation_uri(root, path, data['line'])
            # 先让目标 IDEA 在后台处理 URI，避免启动命令先激活上次使用的其他项目。
            idea = config['idea']
            if sys.platform == 'win32':
                try:
                    subprocess.Popen([idea, uri], stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL,
                                     stderr=subprocess.DEVNULL, cwd=root)
                    send({'opened': data['project'] + ' · ' + data['method'] + ':' + str(data['line'])})
                except OSError:
                    send({'error': '无法启动 IDEA，请检查 idea64.exe 路径'})
                continue
            app = Path(idea).parents[2]
            try:
                subprocess.run(['/usr/bin/open', '-g', '-a', str(app), uri], check=True,
                               timeout=3, stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL,
                               stderr=subprocess.DEVNULL, cwd=root)
            except (OSError, subprocess.SubprocessError):
                send({'error': 'IDEA 未接收导航请求，请检查应用路径'})
                continue
            # macOS 跨桌面切换时，目标窗口可能尚未成为主窗口。仅在置前失败时重试。
            for delay in (0.25, 0.35, 0.55):
                time.sleep(delay)
                status, warning = focus_project(idea, idea_name(root), path, config.get('source', HOME))
                if status not in (b'2', b'3', b'4', b'5'):
                    break
            send({'warning': warning, 'opened': data['project'] + ' · ' + data['method'] + ':' + str(data['line'])})
        else:
            send({'error': '未知操作'})


if __name__ == '__main__':
    if FROZEN and sys.argv[1:] == ['--install']:
        from register import install
        install()
        sys.exit(0)
    if sys.platform == 'win32':
        import msvcrt
        for stream in (sys.stdin, sys.stdout):
            msvcrt.setmode(stream.fileno(), os.O_BINARY)
    try:
        serve()
    except (OSError, ValueError, subprocess.SubprocessError) as exc:
        send({'error': '本机索引失败，请检查项目目录或重新安装连接器。' + str(exc)[:160]})
