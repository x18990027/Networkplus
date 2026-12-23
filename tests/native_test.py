import subprocess
import sys
import tempfile
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'native'))
import host
java = "java"
with tempfile.TemporaryDirectory() as tmp:
    source = host.HOME / "RouteIndex.java"
    host.HOME = Path(tmp)
    subprocess.run(["javac", "-encoding", "UTF-8", "-d", tmp, str(source)], check=True)
    root = Path(tmp).resolve() / '测试 Project'
    folder = root / 'module/src/main/java'
    folder.mkdir(parents=True)
    (root/'pom.xml').touch()
    for pkg in ('order','orders','order.sub'):
        f = folder / (pkg.replace('.', '') + 'Controller.java')
        f.write_text('package com.example.' + pkg + '; @RestController class TestController { @GetMapping("/'+pkg+'") public String test(){return "";} }', encoding='utf8')
    base, scope = host.resolve_project(dict(dir=str(root), scope='module'), Path.home())
    rows = host.index(base, java, scope, 'com.example.order')
    assert {row[3]['path'] for row in rows} == {'/order','/order.sub'}
    assert all(row[0] == root for row in rows)
    try:
        host.resolve_project(dict(dir=str(root),scope='..'),Path.home())
    except ValueError:
        pass
    else:
        raise AssertionError('outside scope')
print('native PASS')
