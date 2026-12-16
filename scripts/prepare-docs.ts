/**
 * 把构建产物同步到 docs/，供 GitHub Pages 以「main / docs」方式静态托管。
 * 不依赖 GitHub Actions、不需要构建权限：push 之后 Pages 直接可用。
 */
import { cpSync, existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const root = resolve(process.cwd());
const dist = resolve(root, 'dist');
const docs = resolve(root, 'docs');

const required = ['index.html', 'standalone.html', 'assets'];
for (const f of required) {
  if (!existsSync(resolve(dist, f))) throw new Error(`dist/ 缺少 ${f}，请先执行 npm run deploy:prepare`);
}

if (existsSync(docs)) rmSync(docs, { recursive: true, force: true });
mkdirSync(docs, { recursive: true });
for (const f of required) cpSync(resolve(dist, f), resolve(docs, f), { recursive: true });
// 跳过 Jekyll，避免 _ 开头文件/目录被忽略
writeFileSync(resolve(docs, '.nojekyll'), '');

const files = readdirSync(docs);
if (!files.includes('index.html') || !files.includes('standalone.html') || !files.includes('.nojekyll')) {
  throw new Error('docs/ 内容不完整');
}
console.log(`\n  docs/ 已就绪（GitHub Pages: main / docs）：${files.join(', ')}\n`);
