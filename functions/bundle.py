import pathlib
here = pathlib.Path(__file__).parent
src = (here / 'packages/chat/api/index.js').read_text()
kb = (here / 'packages/chat/api/knowledge.json').read_text().strip()
out = src.replace("const KB = require('./knowledge.json');", "const KB = " + kb + ";", 1)
(here / 'dist').mkdir(exist_ok=True)
(here / 'dist/api-bundled.js').write_text(out)
print('wrote', here / 'dist/api-bundled.js')
