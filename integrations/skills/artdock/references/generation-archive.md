# 通用美术资产生成与自动入库工作流（默认主流程）

> 适用范围：**一切产生美术资产的场景**——无论使用客户端内置工具（Codex ImageGen、Antigravity `image-generator` 等）、第三方 API、脚本程序，还是对已有图片/模型/音频/视频做二次编辑、风格转换与迭代。

## 一、默认 10 步标准闭环

1. **按需检索已有资产**
   - 若需求涉及风格延续、参考既有素材、同系列扩展、或对已有资产二次加工，先调用 `list_assets` / `list_virtual_folders` 获取参考资产 `id` 与项目文件夹结构。
2. **使用最合适的工具生成资产**
   - 自由使用用户指定或当前客户端最便捷的生成工具（内置生图、外部工具或经 [credential-pipeline.md](./credential-pipeline.md) 调用的第三方 API）。**不要为了用 ArtDock 而放弃客户端内置生图能力**。
3. **获取真实本地文件路径**
   - 确认所有生成的图片 / 3D 模型 / 视频 / 音频均已完整落盘，并取得其绝对路径（例如 Codex 内置 ImageGen 的 `~/.codex/generated_images/<session>/exec-*.png`、Antigravity `image-generator` 返回路径或本地导出路径）。
4. **判断是否应当入库（白名单 / 黑名单 / 用户意图）**
   - **默认全部入库**：正式资产、候选方案、概念稿、测试样图、未采用方案、修改前后的历史版本。
   - **明确排除**：临时中间文件（`.tmp`/`.part`）、程序缓存、自动缩略图、纯技术调试截图/报错截图。
   - **用户明确要求不入库时**：直接跳过后续入库步骤，尊重用户决定。
5. **去重检查（防重复入库）**
   - 可先调用 `check_asset_exists({ sourcePath })` 预检；同时 `import_local_asset` 已默认开启 SHA-256 哈希去重（同一文件重复导入会自动复用已有资产并增量合并文件夹、标签与血缘，不会产生重复物理副本）。
6. **自动识别项目并组织虚拟文件夹**
   - 项目名识别优先级：
     1. 用户本轮对话中明确指定的项目名（如 `Project001`、`三国战棋`）；
     2. 当前工作区根目录名 / Git 仓库名 / `package.json` 名称（若当前工作区恰好是 `ArtDock` 仓库自身但用户在为其他游戏做素材，避免误标为 `ArtDock`）；
     3. 无明确项目上下文时归入 `未分类项目`。
   - 调用 `ensure_virtual_folder_path` 幂等复用或创建层级结构，例如：
     - `["Project001", "地形纹理", "草地"]`
     - `["Project001", "UI", "战斗HUD"]`
     - `["Project001", "角色", "立绘候选"]`
     - `["Project001", "特效"]` / `["Project001", "场景"]`
   - 充分利用多对多特性：若同一资产既属于品类目录又属于某个版本/评审批次，将多个 `folderId` 一起传入，**严禁重复复制物理文件**。
7. **以 `managed` 模式导入托管库并写入完整元数据**
   - 调用 `import_local_asset`，默认 `storageMode: "managed"`（仅在用户明确要求不复制或单个超大视频/模型时用 `linked`）。
   - 尽量完整填写已知信息，**未知字段必须留空，严禁编造**：
     - `displayName`：清晰可读的业务名称（如 `Project001-火山岩地面纹理-方案D`）
     - `subcategoryId`：准确的小类 ID（详见 [asset-ops.md](./asset-ops.md)，避免全部堆入 `other_*`）
     - `tags`：包含业务关键词 + 状态标签（如 `["地形纹理", "火山岩", "无缝贴图", "候选"]`）
     - `folderIds`：步骤 6 得到的虚拟文件夹 ID 列表
     - `provenance`：
       - `sourceType`：新生成用 `"ai_prompt"`；基于已有资产编辑/风格转换/垫图用 `"derived_asset"`
       - `project`：所属项目名
       - `usage`：具体业务用途（如 `2.5D 关卡地面无缝贴图`）
       - `tool`：实际使用的生成工具名（如 `Codex ImageGen`、`Antigravity image-generator`、`Ark Seedream 5.5`）
       - `generatedAt`：生成时间 ISO 字符串
       - `prompt`：完整正向提示词（尽量原样保留）
       - `negativePrompt`：负向提示词（有则填）
       - `model`：实际已知的模型名称（**未知时留空，禁止编造**）
       - `seed`：实际已知的 Seed（**未知时留空，禁止编造**）
       - `version`：版本号（如 `v1`、`v2`）
       - `reviewStatus`：状态枚举（`candidate` / `concept` / `test` / `selected` / `rejected` / `approved` / `archived`）
       - `mediaParams`：已知媒体参数（如 `{ seamless: true, aspectRatio: "1:1" }`）
     - `copyright`：仅在明确已知授权范围时填写，**禁止编造**。
8. **建立血缘关系（二次加工/参考图必做）**
   - 若本次生成参考了资产库中的已有资产（图生图、局部重绘、风格转换、高清放大、2D 转 3D、基于旧版修改等），必须在 `import_local_asset` 时传入 `sourceReferences: [{ assetId, relationNote }]`（或导入后调用 `add_asset_reference`），清晰注明关系（如 `卡通风格转换`、`基于 v1 细化纹理`）。
9. **配置动画预览与多方案验收**
   - 任意项目产出完整可播放的模型动画时，按 [animation-preview.md](./animation-preview.md) 调用 `configure_animation_preview`。角色、道具、场景和多层特效都适用，内嵌动画也要选好默认片段。若有实机录像，关联真实帧区间。不要止于入库、血缘或静态截图。
   - 当本轮生成了 **2 个及以上**候选方案、示例图或设计稿供用户挑选时，按 [artboard-demo.md](./artboard-demo.md) 调用 `create_candidate_showcase_artboard` 创建或更新项目画板（4 张图自动按 2×2 排版、标注 A/B/C/D 与说明），获取 `webUrl`。
10. **验证结果后再向用户交付**
    - 有模型动画时，打开预览链接检查网格、动作、贴图、分层同步、拖帧与倍速。附上组合及已有实机片段的直达链接，明确未验证项或缺失依赖。
    - 核对每个资产的返回 `id`（以及 `deduplicated` 状态）与画板 `webUrl` 后再回复用户。
    - **保留对话中的图片预览能力**（不要因为入了 ArtDock 就不展示图片），同时附上简洁的入库摘要（资产名称、分类、虚拟文件夹路径）与画板访问链接。
    - 用户确认选用某方案后，调用 `update_asset_metadata` 将入选资产更新为 `reviewStatus: "selected"`（标签同步 `已选用`）、其余候选更新为 `reviewStatus: "rejected"`（标签同步 `未采用`），保留所有历史版本。

## 二、状态枚举与标签约定

| 场景 | `provenance.reviewStatus` | 推荐同步标签 |
| :--- | :--- | :--- |
| 多方案待挑选 | `candidate` | `候选` |
| 早期概念/草图 | `concept` | `概念稿` |
| 参数测试样图 | `test` | `测试样图` |
| 用户确认中选 | `selected` | `已选用` |
| 评审未采用（保留历史） | `rejected` | `未采用` |
| 最终定稿可交付 | `approved` | `定稿` |
| 历史旧版本 | `archived` | `历史版本` |

## 三、MCP 不可用时的降级与补录规范

若调用 ArtDock MCP 时出现连接失败、工具不可用或报错：

1. **绝不删除或丢弃已生成的本地资产文件**。
2. 在回复中明确说明：
   - 生成已完成，文件已保存在本地路径（列出完整路径）；
   - 当前 ArtDock MCP 不可用，**资产尚未入库**；
   - 恢复后可在 ArtDock Web 端「AI 接入中心 → 遗漏扫描补录」或直接回复「把刚才的图补录进 ArtDock」（调用 `scan_unarchived_assets` + `import_local_asset`）完成补录。
