---
name: artdock
description: >-
  本地美术资产管理、AI 实时画板演示与第三方 API 凭证协作工作流。当用户需要导入/整理/检索 2D、3D、视频、音频美术资产，管理虚拟文件夹与来源/血缘/版权属性，在画板上排版 UI 或展示方案供实装前验收，或从 ArtDock 凭证库获取第三方 API Key 生成新素材并入库时使用。
---

# ArtDock 美术资产与画板协作指南

ArtDock 提供本地美术资产库、非破坏性虚拟文件夹与血缘元数据、实时同步交互画板，以及加密的第三方 API Key 凭证库。所有操作优先通过 `artdock` MCP 工具完成。

## 核心铁律

1. **绝不直接篡改物理文件来完成逻辑管理**：修改显示名、分类、标签、来源、血缘引用、版权以及增删虚拟文件夹时，只调用逻辑元数据与虚拟文件夹工具（`update_asset_metadata`、`add_assets_to_folder` 等），严禁去磁盘重命名或移动文件破坏引用。
2. **删除优先走回收站**：除用户明确要求“彻底删除/永久销毁”外，删除资产一律调用 `trash_asset`，不要直接调用 `permanently_delete_asset`。
3. **修改画板前先保护现场**：对已有非空画板做大幅改动或整页替换（`replace_artboard_layers`）前，先调用 `save_artboard_snapshot` 留存快照，并始终填写可读的 `summary`，以便浏览器端实时高亮提示用户。
4. **凭证只用不泄密**：通过 `list_credentials` / `get_credential` 获取第三方 API Key 后，仅在内存中用于发起外部生成请求，**严禁将明文密钥打印到聊天回复、批注图层或持久化日志中**。

## 按场景读取对应手册

根据当前任务加载所需参考手册（无需一次性全读）：

- **资产入库、分类、虚拟文件夹与血缘整理** -> 读 [references/asset-ops.md](./references/asset-ops.md)
- **画板 UI 排版与 AI 实时方案演示** -> 读 [references/artboard-demo.md](./references/artboard-demo.md)
- **读取凭证中心 API Key 并联动第三方生成与入库** -> 读 [references/credential-pipeline.md](./references/credential-pipeline.md)

## 常用工具速查

- **分类**：`list_categories`、`create_subcategory`
- **本地文件**：`import_local_asset`、`export_asset_to_local`、`trash_asset`、`restore_asset`
- **逻辑检索与属性**：`list_assets`、`get_asset_detail`、`update_asset_metadata`、`add_asset_reference`、`remove_asset_reference`
- **虚拟文件夹**：`list_virtual_folders`、`create_virtual_folder`、`add_assets_to_folder`、`remove_assets_from_folder`、`delete_virtual_folder`
- **画板演示**：`list_artboard_projects`、`create_artboard_project`、`list_artboards`、`get_artboard`、`create_artboard`、`add_artboard_layers`、`update_artboard_layers`、`replace_artboard_layers`、`save_artboard_snapshot`、`restore_artboard_snapshot`
- **凭证库（只读）**：`list_credentials`、`get_credential`
