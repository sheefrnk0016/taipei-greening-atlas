"""Optional maintainer helper: python tools/unpack_assets.py OUTPUT_DIRECTORY"""
from pathlib import Path
import sys,json,re,zlib,base64,shutil
root=Path(__file__).resolve().parents[1]
out=Path(sys.argv[1]).resolve()
assert out!=root, "Choose a new output directory"
out.mkdir(parents=True,exist_ok=True)
shutil.copytree(root/'assets',out/'assets',dirs_exist_ok=True,ignore=shutil.ignore_patterns('packed','._*'))
manifest=json.loads((root/'assets/packed/manifest.json').read_text())
html=(root/'index.html').read_text()
for payload in manifest['payloads']:
    parts=[]
    for filename in payload['parts']:
        code=(root/filename).read_text()
        parts.append(json.loads(re.search(r'\.push\(("[A-Za-z0-9+/=]+")\)',code).group(1)))
    text=zlib.decompress(base64.b64decode(''.join(parts))).decode()
    json.loads(text)
    (out/payload['decoder']).write_text('window.'+payload['variable']+'='+text+';\n')
html=re.sub(r'  <script defer src="assets/packed/[^"]+"></script>\n','',html)
(out/'index.html').write_text(html)
print('Restored offline web page at',out/'index.html')
