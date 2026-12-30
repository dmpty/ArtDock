---
name: artdock
description: >-
  ArtDock 本地美术资产检索、生成归档、来源追溯与预览验收。任意项目生成、编辑或整理图片、游戏美术、3D 模型、动作、特效、音视频等资产时主动启用，无需用户提及 ArtDock。制作或导出完整模型动画时，配置可播放组合并验证。适用于内置生图、外部工具、脚本和 API 产物。
metadata:
  version: "2.2.0"
---

# ArtDock 美术资产全生命周期协作指南

ArtDock 是 AI 美术生产过程中的默认资产管理基础设施。无论用户是否明确提到 ArtDock，只要涉及美术资产的**生成、编辑、衍生、检索、归档或方案挑选**，都应主动协同 `artdock` MCP 工具完成闭环。

## 跨 Skill 与生成工具协作原则

- **并行协作，不抢占生成工具**：ArtDock 可以与客户端内置生图工具（Codex ImageGen、Antigravity `image-generator` 等）、外部生成脚本或其它生成类 Skill 同时使用。
- **不限制工具选择**：绝不要因为启用了 ArtDock 而强迫用户改走第三方 API；优先使用最适合当前任务的生成工具，ArtDock 负责**生成前资产检索、生成后自动入库与管理、多方案画板展示与交付**。
- **任意工作区全局生效**：根据当前工作区路径与用户需求自动识别所属项目，不要将其他项目的资产误归入 ArtDock 仓库自身。

## 核心铁律

1. **生成即归档（默认开启，除非用户明确拒绝）**：凡通过任意工具产出有实际美术价值的 2D / 3D / 视频 / 音频文件（含正式资产、候选方案、概念稿、测试样图、未采用方案、修改前后版本），交付前必须按 [references/generation-archive.md](./references/generation-archive.md) 以 `managed` 模式自动入库、分类、归档虚拟文件夹并记录参数；仅排除临时文件、缓存、自动缩略图、技术调试截图。用户明确说「不要入库」时严格跳过。
2. **禁止编造未知参数**：入库元数据尽可能记录真实可获取的字段（项目、用途、工具、Prompt、尺寸、血缘等）；无法获取的模型名、Seed、版权信息一律留空，**严禁猜测或编造**。
3. **绝不直接篡改物理文件来完成逻辑管理**：修改显示名、分类、标签、来源、血缘引用、版权以及调整虚拟文件夹时，只调用逻辑元数据与虚拟文件夹工具，严禁去磁盘重命名或移动文件破坏引用。
4. **删除优先走回收站**：除用户明确要求「彻底删除/永久销毁」外，删除资产一律调用 `trash_asset`，不要直接调用 `permanently_delete_asset`。
5. **修改画板前先保护现场，演示后必附画板直达链接**：对已有非空画板做大幅改动或整页替换前，先调用 `save_artboard_snapshot` 留存快照，并填写清晰的 `summary`；**每次使用任意画板完成方案展示、UI 排版或实时演示后，必须在向用户的回复中附上该画板的独立直达访问链接 `webUrl`（格式如 `http://127.0.0.1:3840/artboards/<artboardId>`）**。
6. **凭证只用不泄密**：通过 `list_credentials` / `get_credential` 获取第三方 API Key 后，仅在内存中用于发起外部生成请求，**严禁将明文密钥打印到聊天回复、画板便签或持久化日志中**。
7. **MCP 不可用时优雅降级**：若 `artdock` MCP 暂时不可用或调用失败，必须保留本地生成产物，在回复中明确告知用户「已生成本地文件但暂未入库 ArtDock」及完整路径，并提示待 ArtDock 恢复后可通过 `scan_unarchived_assets` 或 Web 端遗漏补录一键入库。
8. **完整模型动画必须配好播放**。任意项目制作、导出或更新可播放的角色、道具、场景动画或特效时，按 [模型动画配置与验收](references/animation-preview.md) 调用 `configure_animation_preview`。关联模型、动作、所需贴图和同步层，有实机录像时配好对应片段。打开直达链接验证画面、拖帧和倍速，交付时附链接。仅导入文件或建立血缘不算完成配置。用户明确要求跳过入库或配置时遵从其要求。

## 工作流优先级与参考手册

按以下优先级加载对应参考手册（无需一次性全读）：

1. **【最高优先级・默认主流程】任意工具生成/编辑美术资产后的自动入库、归档、血缘与交付** -> 必读 [references/generation-archive.md](./references/generation-archive.md)
2. **多候选方案（≥2 张）画板展示、UI 排版与确认闭环** -> 读 [references/artboard-demo.md](./references/artboard-demo.md)
3. **已有资产整理、分类映射、多对多虚拟文件夹与导出** -> 读 [references/asset-ops.md](./references/asset-ops.md)
4. **从 ArtDock 凭证中心获取第三方 API Key 发起外部生成** -> 读 [references/credential-pipeline.md](./references/credential-pipeline.md)
5. **制作或更新完整模型动画** -> 必读 [references/animation-preview.md](./references/animation-preview.md)

## 常用工具速查

- **防重与补录**：`check_asset_exists`、`scan_unarchived_assets`
- **分类**：`list_categories`、`create_subcategory`
- **本地文件与入库**：`import_local_asset`（默认 `managed` + SHA-256 幂等去重）、`export_asset_to_local`、`trash_asset`、`restore_asset`
- **逻辑检索与血缘**：`list_assets`、`get_asset_detail`、`update_asset_metadata`、`add_asset_reference`、`remove_asset_reference`
- **虚拟文件夹**：`list_virtual_folders`、`ensure_virtual_folder_path`（推荐，按路径幂等复用/创建）、`create_virtual_folder`、`add_assets_to_folder`、`remove_assets_from_folder`、`delete_virtual_folder`
- **画板演示与多方案验收**：`ensure_artboard_project`、`create_candidate_showcase_artboard`（推荐，一键 2×2 候选板并返回 `webUrl`）、`list_artboard_projects`、`create_artboard_project`、`list_artboards`、`get_artboard`、`create_artboard`、`add_artboard_layers`、`update_artboard_layers`、`replace_artboard_layers`、`save_artboard_snapshot`、`restore_artboard_snapshot`
- **凭证库（只读）**：`list_credentials`、`get_credential`
