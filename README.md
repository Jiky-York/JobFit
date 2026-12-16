# JobFit · 简历适配工作台

按 JD 改写，不编造。一份主档案 + N 个按岗位描述的变体 + 不编造的 AI 改写 + 逐条由你确认。

## 打开方式

- 在线版：GitHub Pages（`main / docs`），地址 https://Jiky-York.github.io/JobFit/
- 单文件成品：`standalone.html`（样式与脚本已内联，双击即可打开）
- 本地开发：`npm install && npm run dev`，访问 http://127.0.0.1:5173/

## 命令

```bash
npm run verify          # typecheck + 223 单测 + eval 216 条金标门禁 + build
npm run deploy:prepare  # verify + 生成单文件成品 + 同步 docs/
```

三条铁律：主档案永不覆盖；AI 只出建议不落库；真实性由独立 Fact-Check 层判定。`MOCK=1` 无 Key 也能跑通全链路。
