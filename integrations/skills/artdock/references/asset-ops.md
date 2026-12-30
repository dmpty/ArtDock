# ArtDock 资产入库、分类与血缘整理手册

若整理或更新的资产构成完整模型动画，按 [模型动画配置与验收](./animation-preview.md) 同步配置可播放预览。组合关联与生成血缘分别维护。

> 若本次任务包含「生成/编辑新美术资产」，请优先遵循 [generation-archive.md](./generation-archive.md) 的 10 步主流程，本手册提供分类映射、去重、虚拟文件夹与导出的细节参考。

## 1. 导入策略与防重（`import_local_asset` / `check_asset_exists`）

- **默认使用 `storageMode: "managed"`**：复制到 ArtDock 托管库，回收站可完整还原，不因外部工程目录或临时目录清理而断链。
- **仅在用户明确要求「不要复制」或单个超大视频/模型文件时使用 `storageMode: "linked"`**。
- **自动哈希去重**：`import_local_asset` 默认按 SHA-256 去重；若相同文件已存在，会直接复用原资产（返回 `deduplicated: true`）并增量合并新的 `folderIds`、`tags`、`sourceReferences` 及空缺元数据，不会复制多余物理文件。导入前也可调用 `check_asset_exists({ sourcePath })` 预检。
- 导入前如果不确定合适的小类 ID，先调用 `list_categories` 获取最新大类与小类清单（包含用户自定义小类）。

## 2. 内置分类映射参考

- **2D (`2d`)**：
  - `2d:icon`（图标）、`2d:ui`（UI 组件）、`2d:character`（角色立绘/原画）、`2d:environment`（场景与背景）、`2d:prop`（道具与物件）、`2d:texture`（纹理与贴图）、`2d:sprite`（2D 动画/序列帧）、`2d:vfx_2d`（2D 特效贴图）、`2d:concept`（概念与参考）、`2d:typography`（艺术字与 Logo）、`2d:other_2d`
- **3D (`3d`)**：
  - `3d:character`（人物与角色）、`3d:prop`（装饰物与道具）、`3d:vfx_3d`（3D 特效）、`3d:environment`（场景与建筑）、`3d:foliage`（植被与自然）、`3d:animation`（骨骼与动画）、`3d:material`（材质与着色）、`3d:other_3d`
- **视频 (`video`)**：
  - `video:vfx_video`（特效与合成素材）、`video:ui_motion`（UI 动效演示）、`video:cutscene`（过场与剧情动画）、`video:promo`（宣传与展示）、`video:loop_bg`（动态背景）、`video:reference`（参考视频）、`video:other_video`
- **音频 (`audio`)**：
  - `audio:bgm`（背景音乐）、`audio:sfx`（通用音效）、`audio:ui_sfx`（UI 交互音效）、`audio:ambience`（环境音）、`audio:voice`（人声与配音）、`audio:jingle`（短乐与提示音）、`audio:other_audio`

> 尽量归入精确小类，避免全部堆进 `other_*`。

## 3. 虚拟文件夹与多对多组织规范

1. **优先调用 `ensure_virtual_folder_path`**：直接传入层级路径（如 `["Project001", "地形纹理", "草地"]`），服务端自动逐级查重复用，避免重复建同名目录。
2. **推荐项目树结构**：
   ```text
   <项目名>
   ├── 地形纹理 / <具体材质>
   ├── UI / <界面模块>
   ├── 角色 / <角色或类型>
   ├── 特效
   ├── 场景
   ├── 3D模型
   └── 音频
   ```
3. **多对多挂载不复制文件**：同一资产可同时归属品类目录与评审/版本目录（如同时在 `Project001/地形纹理/草地` 和 `Project001/S1评审批次`），通过 `folderIds` 或 `add_assets_to_folder` 绑定即可。

## 4. 逻辑元数据、血缘与版权规范

1. **命名规范**：`displayName` 使用清晰的中文/双语业务名称（例如 `烈焰斩-技能图标-V2`），绝不改动磁盘原文件名。
2. **结构化来源（`provenance`）**：按真实情况填写 `sourceType`、`project`、`usage`、`tool`、`generatedAt`、`prompt`、`negativePrompt`、`model`、`seed`、`version`、`reviewStatus`、`mediaParams`、`sourceUrl`、`notes`。**未知字段留空，禁止编造**。
3. **血缘引用**：基于已有资产垫图/二次编辑/风格转换/转 3D 时，在导入时传 `sourceReferences: [{ assetId, relationNote }]` 或调用 `add_asset_reference(sourceAssetId, derivedAssetId, relationNote)`。
4. **导出另存为**：交付到游戏引擎目录时使用 `export_asset_to_local`，根据用户工程习惯决定 `useDisplayName` 为 `false`（保留原英文资源名）或 `true`。
