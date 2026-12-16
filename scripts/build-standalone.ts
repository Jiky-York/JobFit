/**
 * 把 Vite 产物做成「双击就能打开」的单文件成品。
 * 样式与脚本全部内联，不依赖本地服务、不依赖相对资源路径；
 * 同一份内容同时给 GitHub Pages、仓库预览与本机面板使用。
 */
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';

const root = resolve(process.cwd());
const dist = resolve(root, 'dist');
const htmlPath = resolve(dist, 'index.html');

if (!existsSync(htmlPath)) {
  throw new Error('找不到 dist/index.html，请先执行 npm run build');
}

let html = readFileSync(htmlPath, 'utf8');
const scriptRe = /<script\b[^>]*\bsrc="(\.\/assets\/[^"]+\.js)"[^>]*><\/script>/;
const styleRe = /<link\b[^>]*\bhref="(\.\/assets\/[^"]+\.css)"[^>]*>/;
const scriptMatch = scriptRe.exec(html);
const styleMatch = styleRe.exec(html);

if (!scriptMatch || !styleMatch) {
  throw new Error('构建产物不是预期的相对资源形态（base 必须是 ./）');
}

const read = (rel: string) => readFileSync(resolve(dist, rel), 'utf8');
const js = read(scriptMatch[1]!);
const css = read(styleMatch[1]!);
if (js.includes('</script') || css.includes('</style')) {
  throw new Error('资源内含闭合标签，内联会截断页面');
}

// 必须用函数形式替换：压缩后的 JS 含 `$&` / `$'` 等序列，字符串形式会被当成替换模式展开
html = html
  .replace(scriptRe, () => `<script>\n${js}\n</script>`)
  .replace(styleRe, () => `<style>\n${css}\n</style>`);

// 内联脚本不需要 module 语义，去掉后 file:// 双击也能直接跑
html = html.replace('<script type="module"', '<script');

// 经典脚本放在 <head> 会立刻执行，此时 <div id="root"> 还没解析出来；
// 把它挪到 body 末尾，保证挂载节点已存在（module 版本的 defer 语义在这里没有了）
const start = html.indexOf('<script>\n');
const end = html.indexOf('\n</script>', start);
if (start < 0 || end < 0) throw new Error('找不到内联应用脚本');
const block = html.slice(start, end + '\n</script>'.length);
html = html.slice(0, start) + html.slice(end + '\n</script>'.length);
html = html.replace('</body>', `${block}\n  </body>`);

const banner = '<!-- 单文件成品：样式与脚本已内联，双击或静态托管都能直接打开 -->\n';
html = html.replace('<!doctype html>\n', `<!doctype html>\n${banner}`);

if (/src="\.\/assets|href="\.\/assets/.test(html) || !html.includes('id="root"')) {
  throw new Error('单文件成品仍引用外部资源，或缺少挂载节点');
}

const targets = [
  resolve(dist, 'standalone.html'),
  resolve(root, 'standalone.html'),
  resolve(root, '..', '简历适配工作台.html'),
];
for (const t of targets) writeFileSync(t, html);

console.log(`\n  单文件成品已生成（${(Buffer.byteLength(html) / 1024).toFixed(1)} KB）：`);
for (const t of targets) console.log(`  · ${t}`);
console.log('  双击、静态托管或 GitHub Pages 直接打开都不需要本地服务。\n');
