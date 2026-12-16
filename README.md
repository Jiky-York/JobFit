# 简历适配工作台 · 按 JD 改写，不编造

一份主档案 + N 个按岗位描述的变体 + 不编造的 AI 改写 + 逐条由你确认。
一期只验证一个假设 **H1**：AI 按 JD 差异化改写简历，能提高面试转化率；北极星是「已标记已投递的变体数」，不是导出数。

## 打开方式

1. **在线版（推荐）**：仓库名为 **JobFit**，GitHub Pages 以 `main / docs` 方式托管，地址为 `https://<你的 GitHub 用户名>.github.io/JobFit/`；仓库右侧 Environments 里的 `github-pages` 也会给出同一地址。无需安装任何东西。
2. **单文件成品**：直接双击 `standalone.html`（样式与脚本已内联，离线可用）。仓库根目录的 `index.html` 只是开发用入口，直接打开会显示一句引导并给出「打开完整版」按钮。
3. **本地开发**：`npm install && npm run dev`，访问 `http://127.0.0.1:5173/`。

## 三条铁律

- 主档案永不覆盖：`Variant` 只存相对主档案的 `diff.overrides`。
- AI 只出建议不落库：每条建议由你逐条采纳或拒绝。
- 真实性由独立 Fact-Check 层判定：生成模型无权自评，`riskFlag` 只能由 `factcheck` 写入。

## 命令

```bash
npm install
npm run dev             # 本地开发 http://127.0.0.1:5173/
npm run verify          # typecheck + 223 单测 + eval 216 条金标门禁 + build
npm run deploy:prepare  # verify + 生成单文件成品 + 同步 docs/（Pages 内容）
npm run report:tags     # 三事件判读演练（本地样本，非灰度实证）
```

`MOCK=1` 下无 LLM Key 也能跑通全链路；AI 产出的建议草稿仍必须过 Fact-Check 三道闸门与 eval 硬门禁（编造漏过率必须为 0）。

## 目录

| 路径 | 作用 |
|---|---|
| `src/core/` | 领域模型、diff、Fact-Check、matchScore、配额、埋点、导出（v5 起不再改动） |
| `src/editor/` | 双栏编辑器、组合层、抽屉、渲染控制、排版重排引擎、竞品优点吸收层与各层单测 |
| `src/eval/` · `scripts/eval.ts` | 216 条金标集与 CI 硬门禁 |
| `docs/` | GitHub Pages 静态成品（`index.html` / `assets/` / `standalone.html` / `.nojekyll`） |
| `scripts/build-standalone.ts` | 把 dist 内联成可双击打开的单文件 |
| `scripts/prepare-docs.ts` | 把 dist 同步到 `docs/` |

## 设计与验收

- TypeScript `strict`；`npm run verify` = typecheck + test + eval:run + build。
- 「零机制术语」用逐帧 + 逐态遍历断言实现，扫 `container.innerHTML` 全量属性位，并配自检反例与变异自检。
- 预览与打印同源：同一棵 `PaperDocument` 树，只写 CSS 变量，不改文字、不删条目。
- 三条铁律、全站唯一 AI 入口、顶栏 ≤2 可见按钮、无弹窗教操作、模块默认折叠、刷新不丢，均为红线。

竞品调研、10 人评审团结论与逐轮可投喂交付形态文档保存在上层工作区（`Top3_十人评审团_评审报告.md`、`简历适配器_可借鉴功能设计文档.md`、`竞品优势落地_迭代v1~v8_Agent交付形态.md`）。

## GitHub Pages 部署（仓库 `JobFit`）

`docs/` 已经是构建好的静态成品（含 `.nojekyll`），推送后在仓库 **Settings → Pages** 把来源设为 `Deploy from a branch` / `main` / `/docs` 即可，不需要 Actions 构建权限。更新内容时执行：

```bash
npm run deploy:prepare   # verify + 单文件成品 + 同步 docs/
git add -A && git commit -m "chore: 更新静态成品"
git push origin main
```

`.github/workflows/verify.yml` 会在 push / PR 时跑 `npm run verify`，保证 eval 编造漏过率始终为 0。

## 已知未验证项

导出 PDF 实测页数与断点校准、真实灰度流量与 H1 实证、多标签页并发写 localStorage 的覆盖风险（需给写入加序号/锁）、原生联想下拉与邮件唤起的真机走查。
