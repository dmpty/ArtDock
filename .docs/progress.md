# 项目进度

[协作约定](../AGENTS.md)

## 当前任务

> 进行中（已暂停）：UI 视觉美化（字号、字体、新 Logo、主题），改动尚未提交。Devin 日额度已耗尽，交接见 [handoff.md](handoff.md)。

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
- 2026-12-20：开始 UI 视觉美化。已为 Devin 安装 artdock MCP；打包 Ubuntu Mono / Glow Sans SC 字体子集；通过凭证库 ARK_KEY + Seedream 5.5 生成新 Logo，并导入资产库「ArtDock 品牌」文件夹；完成主题与主要组件的样式改版。typecheck 和 build 已通过；test 与宽屏走查待补，Devin 日额度耗尽后暂停，详见 [handoff.md](handoff.md)。
