# 待接手

2026-12-20T16:09:39.366Z · devin · daily 剩余 0%（预警线 10%）
预计重置时间为 2026-12-21T08:00:00.000Z

[项目进度](progress.md)

- 当前目标与范围：按用户本轮要求美化 ArtDock Web UI，**禁止修改任何功能**，只改样式、交互、图标与 Logo。具体有四项：(1) 调大过小的字号；(2) 改用 `E:\fonts` 中的字体，字体栈为 `'Ubuntu Mono', 'Glow Sans SC Normal', 'Glow Sans SC', 'Source Han Sans SC'`；(3) 用项目自身能力（凭证库 + MCP）设计并生成新 Logo 与浏览器标签图标，然后导入资产库；(4) 其余视觉部分自由发挥。
- 已完成、改动位置与工作区状态（以下改动**均未提交**，都在 `master` 工作区里）：
  - Devin MCP：已用 `devin mcp add -s user artdock ...` 写入 `%APPDATA%\devin\mcp_config.json`，使用 stdio 方式，带 `ARTDOCK_DATA_DIR/HOST/PORT` 环境变量。当前会话无需重启即可用 32 个工具。
  - 字体：`packages/web/scripts/subset-fonts.py` 负责生成字体文件（依赖 fontTools 和 brotli；brotli 临时装在 `%TEMP%\artdock-pyfont`，运行时设置 `PYTHONPATH`）。产物放在 `packages/web/src/assets/fonts/`：Ubuntu Mono 400/700 全字形，Glow Sans SC Normal 400/500/600/700 取 GB2312 加上源码中用到的汉字，另附 `UFL.txt`、`OFL.txt` 两份许可证。`src/index.css` 中的 `@font-face` 优先用 `local()` 加载本机已装字体。
  - Logo：凭证库 `ARK_KEY` 由临时脚本 `%TEMP%\artdock-logo\gen.mjs` 通过 MCP `get_credential` 在进程内读取，密钥没有落盘，也没有输出。脚本调用 `doubao-seedream-5-5-261028` 生成 4 个透明底方案，选定「层叠卡片 A」。已导入资产库的虚拟文件夹「ArtDock 品牌」：正式版 AI 原图 `428f126b…`、Favicon 源图 `a10bc46e…`（派生自原图，已建立血缘）、备选 `5886f914…` 和 `6b0f59ac…`。方案 v3 有缺陷，未入库。
  - 品牌接入：已生成 `packages/web/public/favicon.ico`（16/32/48）、`icon-192.png`、`apple-touch-icon.png` 和 `src/assets/brand/artdock-mark.png`。`index.html` 已加 icon 链接和 theme-color。侧栏品牌区改为 Logo 加渐变字标，新增 `src/vite-env.d.ts` 以支持导入图片。
  - 主题：`src/index.css` 已重写。字号整体上调：xs 14px、sm 16px、base 17px、lg 20px，`text-[10px]` 改 12px，`text-[11px]` 改 13px。`slate` 调色板换成偏紫的墨色，新增与 Logo 同色系的 `brand` 色阶，组件里的 `indigo-*` 已全部替换为 `brand-*`。另外补了焦点环、指针样式、滚动条、选区色和弹窗/Toast 入场动效，并照顾到减少动效偏好。
  - 组件：Sidebar（加宽到 w-72，导航选中态改版）、AssetGrid（工具栏、卡片悬浮、空状态、拖拽遮罩，小类徽标改为不换行截断）、App Toast（加图标和动效）。各弹窗的遮罩和面板加了动效。Vault/Integrations/Trash 的页头与间距做了统一。画板左右栏加宽到 w-72，预览弹窗右栏加宽到 440px。Three.js 和音频波形的配色同步改为品牌色。
- 验证结果与未验证项：
  - 已通过：`packages/web` 的 `tsc --noEmit`；`npm run build` 也通过（这次构建早于最后一处 AssetGrid 徽标 className 的修改）。在 684px 宽的浏览器预览里截过资产库首页，字体、Logo、侧栏和卡片都已生效。
  - 未验证：最后那处徽标修改之后没有重新 typecheck 和 build；`npm test` 没跑；宽屏下各页面没走查，包括画板、凭证中心、AI 接入、回收站、导入/导出/预览/小类管理弹窗和右键菜单。
- 阻塞与恢复条件：Devin 日额度已用尽，需等 2026-12-21T08:00Z 重置，之后用 `node .agents/skills/quota-handoff/scripts/check.mjs devin` 复查。
- 下一步具体操作：
  1. 依次运行 `npm run typecheck`、`npm run build`、`npm test`。
  2. 执行 `npm start` 后逐页截图走查，重点看：长文本是否溢出、加宽后的侧栏和画板面板、弹窗内表单的字号与对齐、右键菜单宽度（代码里写死 224px 用于定位，不要改动）。
  3. 可选：为 ContextMenu、ImportModal、IntegrationsView 等组件继续做细节打磨，只改 className。也可以用 MCP 新建一个「ArtDock 品牌 Logo 方案」画板展示 4 个方案供用户验收。
  4. 验证通过后，按路径暂存 `packages/web/{index.html,public,scripts,src}` 和 `.docs`。不要提交 `.agents/`、`AGENTS.md`，它们不属于本轮工作。按约定提交后推送到 `origin/master`。
