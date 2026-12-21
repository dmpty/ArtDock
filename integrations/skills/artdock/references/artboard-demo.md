# ArtDock 画板实时演示与多方案验收手册

用于两类高频场景：
1. **多方案候选挑选（≥2 张图）**：生成多个纹理、Logo、立绘、UI 候选方案供用户对比选择；
2. **UI / 场景排版演示**：实装到游戏之前，在画板上组合已有资产实时预览预期效果。

---

## 一、多方案候选验收 SOP（推荐优先用 `create_candidate_showcase_artboard`）

当用户要求生成多个方案、示例图、风格变体供选择（例如「生成四张游戏地面纹理供选择」「设计三个 Logo 方案」）时，所有图片入库后**自动执行**：

1. **一键创建或更新候选展示画板**
   - 调用 `create_candidate_showcase_artboard`：
     - `projectName`：所属项目名（自动复用或创建画板项目，避免重名）
     - `artboardName`：清晰命名（如 `地形纹理候选方案`、`Logo 候选方案`）
     - `items`：每项传入已入库 `assetId`、`code`（默认自动 `A/B/C/D`）、`title`（方案名，如 `草地纹理`）、`note`（简短设计说明与适用场景）
     - `columns`：4 个方案默认 `2`（自动 2×2 布局）；2–3 个方案可设 `2` 或 `3`
   - 工具会自动完成：以 `assetId` 引用资产库图层保持关联、绘制卡片底框与 A/B/C/D 徽标、自动避让排版、保存方案快照，并返回画板直达链接 `webUrl`。
2. **向用户交付并等待确认**
   - 在回复中**保留对话内图片预览**，同时给出：
     - A/B/C/D 对应方案名称与特点对比；
     - ArtDock 画板访问链接（直接使用工具返回的 `webUrl`）；
     - 邀请用户确认偏好的方案编号或调整方向。
3. **用户确认后更新状态并继续迭代**
   - 用户选定方案（例如「选 B」）后：
     - 调用 `update_asset_metadata` 将中选资产更新为 `provenance.reviewStatus = "selected"`、标签补充 `已选用`；
     - 将未中选方案更新为 `provenance.reviewStatus = "rejected"`、标签补充 `未采用`（保留历史不删除）；
     - 若需基于中选方案继续细化或衍生新图，新产出的资产必须建立指向中选资产的血缘引用（`sourceReferences`）。

---

## 二、自定义 UI / 场景排版演示 SOP

当需要把多个资产拼装成完整游戏界面（HUD、弹窗、主界面等）时：

1. **摸底资产与项目**
   - 调用 `list_assets` 搜索所需资产，记录 `id`、`width`、`height`、`majorCategory`。
   - 调用 `ensure_artboard_project` 复用或新建项目文件夹，再用 `list_artboards` 查看已有画板。
2. **保护已有方案**
   - 修改已有非空画板前，先调用 `save_artboard_snapshot`（如 `修改前备份`）。
3. **按游戏分辨率与层级清晰排版**
   - 常用预设：PC/横屏手游 `1920×1080`，720p `1280×720`，竖屏手游 `1080×1920`，展示拼板 `1200×1200`。
   - 推荐 `zIndex` 分层约定：
     - `1–9`：背景大图 / 全屏动态背景（`asset`）
     - `10–29`：UI 底框、半透明遮罩、面板容器（`shape` 或 UI 切图 `asset`）
     - `30–69`：角色立绘、图标、按钮、3D/视频卡片（`asset`）
     - `70–89`：标题、数值、按钮文案（`text`）
     - `90–99`：AI 设计说明便签（`note`，放在画布边缘或留白处，不遮挡核心视觉）
   - 尽量保持图片原始宽高比（`fit: "contain"`），四周留出 `40–64px` 安全边距，所有图片图层优先绑定 `assetId` 保持引用关联。
4. **推送实时演示并附上直链**
   - 调用 `add_artboard_layers` / `update_artboard_layers` / `replace_artboard_layers` 时填写清晰的 `summary`，浏览器端会实时刷新并高亮改动图层。
   - 方案成型后调用 `save_artboard_snapshot`，并把返回的 `webUrl` 提供给用户验收。
