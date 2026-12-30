# 项目进度

[协作约定](../AGENTS.md)

## 当前任务

> 2026-12-30 已交付[通用模型动画和实机预览](animation-preview.md)，无待办。模型、外部动作、内嵌片段、颜色贴图和明暗带可在「组合设置」中试播、保存，多层共用帧时间轴。3D 与录像可分开拖帧，支持逐帧、循环、0.25× 至 4× 倍速、收起属性栏和直达链接。网格支持分帧封面，网格与列表均可一键进入已关联的实机片段。
>
> 本地 17 对 FBX 已关联为 14 招，含三组双层效果。录像分段、封面和资产 ID 保存在库内扩展属性。新增 `configure_animation_preview`，将配置与验收要求写入[跨项目技能手册](../integrations/skills/artdock/references/animation-preview.md)，Codex 与 Antigravity 技能及规则同步到 2.2.0。
>
> 已通过类型检查、生产构建、29 项自动化测试、HTTP 与 Stdio MCP 握手（39 个工具）以及 Chromium 真实文件和隔离测试库走查。Vite 提示按需加载的 3D 包超过 500 kB。实机画面来自原有录屏，未启动游戏引擎或测试跨骨架重定向。
>
> 2026-12-30 已完成资产库「仅看可预览」开关，无待办。默认关闭，浏览器本地记住选择。网格和列表在当前分类、文件夹及搜索结果上按格式筛选，显示隐藏项数量，全部被隐藏时可一键恢复。3D 与 Three.js 预览器共用格式清单。原文件、引用、侧栏总数、子文件夹及画板不受影响。详见 [使用说明](../README.md#核心特性)。
>
> 已通过 `npm run typecheck`、`npm run build` 和 `npm test`（服务端 15 项、前端 3 项）。Chromium 验证了 BLEND 隐藏与恢复、FBX 实际渲染、搜索、父子文件夹、刷新记忆、禁用存储时的开关和窄屏列表。筛选只判断格式，未逐文件校验内容或跨浏览器验证所有编解码器。
>
> 历史完成：每个画板独立直达链接 `/artboards/:id` 与 AI 画板演示必附链接规范（2026-12-21）。前端支持 `/artboards/<artboardId>` 独立路径直达（兼容旧 `/?section=artboard&artboardId=`）、切换画板实时同步地址栏、工具栏新增「复制链接」按钮；全部 10 个画板类 MCP 工具均返回 `webUrl`（`http://127.0.0.1:3840/artboards/<id>`）；`artdock` Skill 与全局触发规则同步升级至 **v2.1.0** 并已重新部署至 Antigravity 与 Codex，明确要求 AI 每次完成画板演示后必须在回复中附上该画板独立直达链接。无待办。
>
> 历史完成：多级用户文件夹完整树形交互与拖拽整理（2026-12-21）；字体清晰度与侧栏对比度修复（2026-12-21）；MCP 与 Skill 自动入库协作工作流完善（2026-12-21）。
>
> - **四层可靠性体系**：
>   - Layer 1 全局轻量触发规则（`integrations/rules/artdock-global-rule.md`）：Antigravity 打包进原生插件 `rules/AGENTS.md`，Codex 以标记块安全合并进 `~/.codex/AGENTS.md`（保留 CodeGraph 等已有规则），解决 Codex `omit_skill_descriptions=true` 导致不提 ArtDock 时不触发的问题。
>   - Layer 2 全生命周期 Skill v2.0.0（`integrations/skills/artdock/`）：扩展触发描述与跨 Skill 协作原则（不限制客户端内置 ImageGen / `image-generator`），新增最高优先级主手册 `references/generation-archive.md`（10 步默认入库闭环、白名单/黑名单、项目推导、严禁编造缺失参数、MCP 不可用降级规范），并升级 `asset-ops.md`、`artboard-demo.md`、`credential-pipeline.md`。
>   - Layer 3 客户端防遗漏 `Stop` Hook（`packages/server/src/cli/clientHook.ts`）：检测 Codex `~/.codex/generated_images/<session-id>/` 与 Antigravity 会话产物目录中尚未入库 ArtDock SQLite（按 SHA-256 比对）的美术文件，防循环、尊重用户跳过意图、严格 fail-open。
>   - Layer 4 后端硬保证：新增 `idx_assets_sha256` 索引与默认 SHA-256 幂等去重（命中时复用并增量合并文件夹/标签/血缘，支持 `allowDuplicate` 覆盖），新增可选白名单目录监听与离线遗漏扫描补录服务 `AutoIngestService`（默认关闭，不扫全盘）。
> - **MCP / 元数据 / 画板 / Web UI / 安装器升级**：
>   - `AssetProvenance` 兼容扩展 `project`、`usage`、`tool`、`generatedAt`、`version`、`reviewStatus`、`mediaParams`；`import_local_asset` 支持 `extra` 与带 `relationNote` 的 `sourceReferences`。
>   - 新增 MCP 工具：`check_asset_exists`、`ensure_virtual_folder_path`、`ensure_artboard_project`、`create_candidate_showcase_artboard`（一键 2×2 A/B/C/D 候选展示板）、`scan_unarchived_assets`；画板工具均返回直达 `webUrl`（Web UI `App.tsx` 已支持 `?section=artboard&artboardId=...` Deep Link）。
>   - `AssetPreviewModal` 与 `AssetGrid` 同步展示扩展来源字段与选用状态徽标；`IntegrationsView` 与 `setup.ts` 升级为支持 Skill/规则/Hook 版本检测、独立开关、安全备份/卸载与白名单扫描补录。
> - **验证**：`npm run typecheck`、`npm run build`、`npm test`（15/15，覆盖全部 9 项验收场景的核心逻辑与集成）及本机 `npm run setup -- --doctor`（38 个 MCP 工具握手通过）均已通过；待用户在真实 Codex 新会话中实测一次端到端生图体验。
>
> 历史记录：UI 视觉美化（2026-12-21），上一轮交接已归档至 [handoff-20261221-113245.md](handoff-20261221-113245.md)。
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
- 2026-12-21：完善 ArtDock MCP 与 Skill 自动入库协作工作流（四层可靠性架构：全局规则 + v2.0.0 全生命周期 Skill + Codex/Antigravity Stop Hook + 后端 SHA-256 幂等去重与可选白名单补录；扩展资产元数据、路径幂等虚拟文件夹、2×2 候选展示画板与 URL Deep Link；升级 CLI/Web 安装器版本检测与安全合并），全量构建、15/15 测试及本机重部署均已通过。
- 2026-12-21：修复 2K 屏字体细笔画发虚与侧栏数字对比度问题：改用带完整 CFF Hinting 的思源黑体（`Source Han Sans SC` 400/500/700）作为 `--font-sans` 主字体、`Ubuntu Mono` 仅用于 `--font-mono`，升级左侧栏计数为 13–14px 高对比度胶囊徽标并提亮输入框占位符与分组文字。
- 2026-12-21：将「用户文件夹」置顶整合进「资产分类」，新增自制深色确认弹窗 `ConfirmDialog.tsx` 替代浏览器 `confirm`，并修复无 Body `DELETE` 请求携带 `Content-Type: application/json` 被 Fastify 400 拒绝导致删除文件夹不生效的问题。
- 2026-12-21：补齐多级用户文件夹完整体验：数据库兼容新增 `sort_order` 与递归去重总计数、逐级折叠树与行内新建子文件夹、删除父文件夹可选级联、右侧子文件夹卡片与面包屑导航、以及文件夹排序/改归属拖拽与资产拖拽改所属文件夹。
- 2026-12-21：新增画板独立直达链接 `/artboards/<artboardId>`（前端路径路由 + 地址栏同步 + 一键复制链接）、全量画板 MCP 工具返回 `webUrl`，并将 Skill 与全局触发规则升级至 v2.1.0（强制要求 AI 每次画板演示后附直达链接）并完成本机重部署。
- 2026-12-30：新增「仅看可预览」开关，支持按格式隐藏 `.blend` 等文件、显示隐藏数量及一键恢复，调整窄屏工具栏和列表滚动，将前端格式判断回归测试接入 `npm test`。
- 2026-12-30：接入 3D 组合播放、逐帧时间轴、实机录像分段和横向分帧封面，配置本地 14 招，发布模型动画 MCP 配置工具及跨项目技能和规则 2.2.0。详见[方案与验收记录](animation-preview.md)。
