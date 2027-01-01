from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED
root=Path(__file__).resolve().parent
def pack(name,paths):
    target=root.parent/name
    with ZipFile(target,'w',compression=ZIP_DEFLATED,compresslevel=4) as z:
        for path in paths:
            for f in ([path] if path.is_file() else path.rglob('*')):
                if f.is_file():
                    rel=f.relative_to(root)
                    assert not set(rel.parts)&{'secret','test-results','data','node_modules','.env'}
                    z.write(f,'julepin/'+rel.as_posix())
    with ZipFile(target) as z:
        assert z.testzip() is None
        print(target,len(z.namelist()),target.stat().st_size)
common=[root/f for f in ['启动聚乐拼.cmd','停止聚乐拼.cmd','使用说明.txt','start.ps1','stop.ps1','portable/db.ps1']]
pack('聚乐拼-Windows-x64.zip',common+[root/'julepin.exe',root/'portable/package',root/'public/licenses'])
pack('聚乐拼-源码.zip',common+[root/f for f in ['.gitignore','.gitattributes','.github/workflows/ci.yml','ops/deploy/README.md','ops/deploy/install','ops/deploy/sync','ops/deploy/julepin-sync.service','ops/deploy/julepin-sync.timer','README.md','package_release.py','go.mod','go.sum','index.html','package.json','package-lock.json','vite.config.ts','tsconfig.json','src','public','dist/.keep','flow.mjs','restart.mjs','revision.mjs','walkthrough.mjs','review.mjs','ui-fixture.mjs','test-browser.mjs','members.mjs','acceptance.mjs','linkage.mjs']]+list(root.glob('*.go')))

