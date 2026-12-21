# 项目进度

[协作约定](../AGENTS.md)

## 当前任务

> 最近完成：UI 视觉美化（2026-12-21）。只改样式、交互、图标与 Logo，功能未动。无待办。上一轮交接已归档至 [handoff-20261221-113245.md](handoff-20261221-113245.md)。
>
> - 字体：`packages/web/src/assets/fonts/` 打包了 Ubuntu Mono 与 Glow Sans SC Normal 的子集，字体栈为 `'Ubuntu Mono', 'Glow Sans SC Normal', 'Glow Sans SC', 'Source Han Sans SC'`，优先使用本机已安装字体。重新生成用 `packages/web/scripts/subset-fonts.py`。
> - 字号：`src/index.css` 的 `@theme` 整体上调，xs 14px、sm 16px、base 17px、lg 20px，原 10px/11px 的写法改为 12px/13px。
> - 主题：中性色改为偏紫的墨色，新增 `brand` 色阶，取自 Logo 的靛紫，组件里原先的 `indigo-*` 全部改成 `brand-*`。另外统一了焦点环、滚动条、弹窗/Toast 入场动效和卡片悬浮效果。
> - Logo：经凭证库 `ARK_KEY` 调用 Seedream 5.5 生成，选定「层叠卡片 A」。正式版、Favicon 源图（已建立血缘）与 2 个备选方案已导入资产库的虚拟文件夹「ArtDock 品牌」；画板项目「ArtDock 品牌 / Logo 方案与品牌配色」可供验收。项目中的 favicon、icon-192、apple-touch-icon 与侧栏标志放在 `packages/web/public/` 和 `src/assets/brand/`。
> - Devin：已在用户级 `%APPDATA%\devin\mcp_config.json` 中以 stdio 方式安装 artdock MCP。
> - 验证：`npm run typecheck`、`npm run build`、`npm test`（9/9）均通过；浏览器中走查了资产库、预览弹窗、画板、凭证中心、AI 接入和导入弹窗。预览窗口只有 684px 宽，宽屏效果是用页面缩放模拟的，真实宽屏下的效果仍需用户实际查看。

- 状态：已完成首版全部 6 项核心需求开发与自动化验证
- 目标与验收：根据 [原始需求](requirements-raw.md) 与已确认的 [设计提案](design-proposal.md)，完成 ArtDock 本地美术资产管理 Web App、交互画板、加密凭证中心及 HTTP/Stdio MCP Server 的完整实现与集成测试。
- 已完成与分支：`master`
  - `packages/shared`：共享类型、四大类 + 33 个内置小类、扩展名自动识别、画板分辨率预设
  - `packages/server`：Fastify REST API、`node:sqlite` WAL 数据库、本地文件管理（托管复制/外部链接/导出另存为/回收站还原与清空）、多对多虚拟文件夹、血缘引用与版权属性、画板项目与快照服务、AES-256-GCM 加密凭证中心、SSE 实时推送总线、Streamable HTTP (`/mcp`) 与 Stdio MCP Server（共 32 个 MCP 工具，严格不含第三方 API 调用工具）
  - `packages/web`：React + Vite + Tailwind + Three.js 暗色工作台（分类侧栏与自定义小类管理、虚拟文件夹树、资产网格/列表与拖拽导入、右键「添加到文件夹/新建文件夹」菜单、2D/Three.js 3D/视频/音频波形预览器、来源/上下游血缘/画板引用/版权检查器、回收站、加密凭证中心与 MCP 配置助手、项目汇总交互画板与 AI MCP 实时高亮演示）
  - `README.md`：快速启动与 MCP 客户端接入文档
- 验证与缺口：
  - 已验证：全量 TypeScript 严格类型检查（`npm run typecheck`）、生产构建（`npm run build`）、端到端集成测试（`npm test`，覆盖分类/文件托管与链接/导出/回收站/虚拟文件夹/血缘/加密凭证/HTTP MCP/Stdio MCP 实时桥接/Web 静态资源服务）。
  - 未验证项：尚未在真实外部 AI 客户端（如独立 Claude Desktop / Cursor 进程）及真实大型 FBX/GLB 骨骼模型文件上做手工浏览器实测。
- 阻塞与下一步：无阻塞；可随时按需启动 `npm start` 体验，或根据实际使用反馈迭代细节。

## 交付记录

- 2026-12-20：整理用户首轮需求并确认分类扩充与架构方案（[requirements-raw.md](requirements-raw.md)、[design-proposal.md](design-proposal.md)）。
- 2026-12-20：完成 ArtDock V0.1 全栈实现（资产管理、多格式预览、虚拟文件夹与血缘元数据、交互画板与 AI MCP 实时演示、AES-256-GCM 凭证中心、HTTP + Stdio MCP Server），通过全量构建与自动化端到端测试（提交 `dcc67a2`）。
- 2026-12-20：按用户确认新增配套 `artdock` Skill（1 主 Skill + 3 份参考手册）、Antigravity 原生插件与 Codex 全局安全安装器（默认 Stdio，支持切换 HTTP / `--doctor` / `--uninstall`）及 Web UI「AI 接入中心」面板。
- 2026-12-20：开始 UI 视觉美化。已为 Devin 安装 artdock MCP；打包 Ubuntu Mono / Glow Sans SC 字体子集；通过凭证库 ARK_KEY + Seedream 5.5 生成新 Logo，并导入资产库「ArtDock 品牌」文件夹；完成主题与主要组件的样式改版。typecheck 和 build 已通过；test 与宽屏走查待补，Devin 日额度耗尽后暂停，详见 [handoff-20261221-113245.md](handoff-20261221-113245.md)。
- 2026-12-21：额度恢复后接手交接，完成 UI 美化收尾：资产网格改为按容器宽度自动分列，小类徽标移到缩略图底部；修正预览弹窗与画板工具栏在窄屏下的换行和溢出，画板画布改为 safe 居中，避免左侧被裁切；新建品牌方案画板；全量验证通过后提交。
