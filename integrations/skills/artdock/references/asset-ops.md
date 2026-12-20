# ArtDock 资产入库、分类与血缘整理手册

## 1. 导入策略选择（`import_local_asset`）

- **默认使用 `storageMode: "managed"`**：复制到 ArtDock 托管库，回收站可完整还原，不因外部工程目录变动而断链。
- **仅在用户明确要求“不要复制”或单个超大视频/模型文件时使用 `storageMode: "linked"`**。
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

> 尽量归入精确小类，避免偷懒全部堆进 `other_*`。

## 3. 非破坏性整理标准流程

1. **命名规范**：`displayName` 使用清晰的中文/双语业务名称（例如 `烈焰斩-技能图标-V2`），不改动磁盘原文件名。
2. **多对多虚拟文件夹**：一个资产可以同时归属多个维度（如同时在 `S1赛季版本` 和 `战斗UI备选`）。先调用 `list_virtual_folders` 复用已有文件夹，再调用 `add_assets_to_folder`。
3. **补全血缘与版权**：
   - 若基于已有资产垫图/二创/转 3D，务必调用 `add_asset_reference(sourceAssetId, derivedAssetId, relationNote)` 或在导入时传 `sourceAssetIds`。
   - 若为 AI 生成，在 `provenance` 中尽量记录 `sourceType: "ai_prompt"`、`prompt`、`negativePrompt`、`model`、`seed`。
   - 若有明确来源链接或授权范围，记录 `provenance.sourceUrl` 与 `copyright`（`license`、`author`、`commercialUse`、`attributionRequired`）。
4. **导出另存为**：交付到游戏引擎目录时使用 `export_asset_to_local`，根据用户工程习惯决定 `useDisplayName` 为 `false`（保留原英文资源名）或 `true`。
