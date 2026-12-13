// Character map prototype, step 2: puts dist/charmap/data.json into template.html and writes dist/charmap/index.html,
// one self-contained page (no external resources). Run layout.js first, or `npm run charmap` for both.
const fs = require('fs');
const path = require('path');
const OUT = path.join(__dirname, '..', '..', 'dist', 'charmap');
const data = fs.readFileSync(path.join(OUT, 'data.json'), 'utf8').replace(/</g, '\\u003c');
const html = fs.readFileSync(path.join(__dirname, 'template.html'), 'utf8').replace('__DATA__', () => data);
fs.writeFileSync(path.join(OUT, 'index.html'), html);
console.log('dist/charmap/index.html', html.length, 'bytes');
