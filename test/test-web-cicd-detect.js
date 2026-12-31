const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { detectWebProject } = require('../out/domain/web-cicd/detectProject');

console.log('🧪 Web CI/CD project detection');

function fixture(name, files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `wcc-${name}-`));
  Object.entries(files).forEach(([file, content]) => {
    const target = path.join(dir, file);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, content);
  });
  return dir;
}

const flutter = detectWebProject(fixture('flutter', { 'pubspec.yaml': 'name: app\n' }));
assert.strictEqual(flutter.kind, 'flutter');
assert.strictEqual(flutter.outputDir, 'build/web');
assert.match(flutter.buildCommand, /flutter build web --release/);

const next = detectWebProject(fixture('next', {
  'package.json': JSON.stringify({ dependencies: { next: '15.0.0' } }),
  'next.config.js': 'module.exports = {};\n'
}));
assert.strictEqual(next.kind, 'next');
assert.strictEqual(next.outputDir, 'out');
assert.strictEqual(next.warnings.length, 1, 'next without output export warns');
assert.match(next.warnings[0], /output: 'export'/);

const nextExported = detectWebProject(fixture('next-ok', {
  'package.json': JSON.stringify({ dependencies: { next: '15.0.0' } }),
  'next.config.js': "module.exports = { output: 'export' };\n"
}));
assert.strictEqual(nextExported.warnings.length, 0);

const vite = detectWebProject(fixture('vite', {
  'package.json': JSON.stringify({ dependencies: { vite: '6.0.0' } }),
  'dist/index.html': '<html></html>'
}));
assert.strictEqual(vite.kind, 'node');
assert.strictEqual(vite.outputDir, 'dist');

const staticSite = detectWebProject(fixture('static', { 'index.html': '<html></html>' }));
assert.strictEqual(staticSite.kind, 'static');
assert.strictEqual(staticSite.buildCommand, '');
assert.strictEqual(staticSite.outputDir, '.');

const nothing = detectWebProject(fixture('empty', { 'readme.md': 'hi' }));
assert.strictEqual(nothing, null, 'a folder with none of the four shapes is rejected');
console.log('🎉 detection verified for Flutter, Next.js, npm and plain HTML');
