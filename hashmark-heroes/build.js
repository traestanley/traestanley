// Builds the single-file game: node build.js  ->  index.html
const fs = require('fs'), path = require('path');
const src = f => fs.readFileSync(path.join(__dirname, 'src', f), 'utf8');
const js = ['data.js', 'engine.js', 'league.js', 'cloud.js', 'trade.js', 'render.js', 'sprites.js', 'runner.js', 'figreal.js', 'cut.js', 'menuart.js', 'net.js', 'ui.js'].map(src).join('\n');
const html = src('shell.html').replace('/*@@JS@@*/', () => js);
fs.writeFileSync(path.join(__dirname, 'index.html'), html);
console.log('index.html written,', (html.length / 1024).toFixed(1), 'KB');
