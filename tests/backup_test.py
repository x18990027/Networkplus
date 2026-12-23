import sys
import tempfile
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'native'))
import host
with tempfile.TemporaryDirectory() as folder:
    dest = Path(folder) / 'Network++' / 'projects.json'
    host.settings_file = lambda: dest
    read = lambda: host.project_backup({'action':'readProjects'})['snapshot']
    data = {'savedAt': 10, 'items':[{'name':'项目 A','dir':'/tmp/测试','field':'code','expected':'200'}]}
    assert read() is None
    assert host.project_backup(dict(action='writeProjects',snapshot=data))['saved']
    assert read() == data
    older = dict(data,savedAt=9)
    assert not host.project_backup(dict(action='writeProjects',snapshot=older))['saved']
    assert read() == data
    assert not list(dest.parent.glob('tmp*'))
print('backup PASS')
