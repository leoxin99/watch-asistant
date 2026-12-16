// Build a self-contained, synthetic-only preview of the native WeChat pages.
// Run from mobile/ with miniprogram-compiler and esbuild on NODE_PATH.
const fs = require('node:fs')
const path = require('node:path')
const { wxmlToJs } = require('miniprogram-compiler')
const esbuild = require('esbuild')
const root = path.resolve(__dirname, '../..')
const app = path.join(root, 'miniprogram')
const text = (file) => fs.readFileSync(file, 'utf8')
const cfg = JSON.parse(text(path.join(app, 'app.json')))
const assets = {}
function picture(key, file) {
  const mime = file.endsWith('.jpg') ? 'jpeg' : path.extname(file).slice(1)
  assets[key] = 'data:image/' + mime + ';base64,' + fs.readFileSync(file).toString('base64')
}
for (const name of fs.readdirSync(path.join(app, 'assets'))) {
  if (/\.(png|jpg|webp)$/.test(name)) picture('/assets/' + name, path.join(app, 'assets', name))
}
picture('icon', path.join(root, 'ios/Wrist/Assets.xcassets/AppIcon.appiconset/Icon.png'))
const pages = {}
const js = []
for (const rel of cfg.pages) {
  const name = path.basename(rel)
  if (name === 'settings') continue // Do not provide pairing or real devices in this file.
  const { navigationBarTitleText } = JSON.parse(text(path.join(app, rel + '.json')))
  pages[name] = {
    style: text(path.join(app, rel + '.wxss')),
    title: navigationBarTitleText || '',
    path: rel + '.wxml',
  }
  js.push('require("./miniprogram/' + rel + '.js"); definitions.' + name + ' = lastDefinition;')
}
const config = { pages, style: text(path.join(app, 'app.wxss')), tabs: cfg.tabBar.list, assets }
const source = text(path.join(__dirname, 'runtime.js'))
  .replace('/* definitions */', () => js.join('\n'))
  .replace('/* config */ null', () => JSON.stringify(config))
const code = esbuild.buildSync({
  stdin: { contents: source, resolveDir: root },
  bundle: true,
  format: 'iife',
  target: 'es2019',
  minify: true,
  write: false,
}).outputFiles[0].text
const templates = '(function(global){var $gwx;\n' + wxmlToJs(app) + '\n})({})'
const program = 'window.wristTemplates=' + templates + ';\n' + code
if (/<\/script/i.test(program) || program.includes(root)) throw Error('Nonportable script')
const credit = [text(path.join(root, 'LICENSE')), text(path.join(__dirname, 'COMPILER-LICENSE.txt'))].join(
  '\n'
)
const output = text(path.join(__dirname, 'shell.html')).replace(
  '<!--program-->',
  () => '<!--\n' + credit + '\n-->\n<script>' + program + '</script>'
)
const dest = process.argv[2]
if (!dest || !dest.endsWith('.html')) throw Error('Specify a path ending in .html for the offline preview.')
fs.writeFileSync(dest, output)
console.log('Built ' + Object.keys(pages).length + ' pages, ' + Buffer.byteLength(output) + ' bytes.')
