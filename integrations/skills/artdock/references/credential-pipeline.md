# ArtDock 凭证中心与第三方 API 生成协同手册

ArtDock 凭证中心仅保存本地加密的 Key-Value 鉴权信息，**不内置任何第三方 API 调用工具**。

> 注意：如果当前任务适合直接使用 AI 客户端内置生图工具（如 Codex ImageGen、Antigravity `image-generator`），**无需强行改走第三方 API**，直接生成后按 [generation-archive.md](./generation-archive.md) 自动入库即可。仅当用户指定或任务需要使用第三方生图/3D/视频/音频 API 时，按本手册获取凭证。

## 标准闭环步骤

1. **检索可用凭证**
   - 调用 `list_credentials` 查看允许 MCP 访问的凭证 `key` 名称、分组和说明。
   - 若缺失所需 Key，停止调用并提示用户在 ArtDock Web 端「API Key 凭证中心」添加对应 Key 且勾选「允许 AI 通过 MCP 获取」。
2. **安全读取并使用凭证**
   - 调用 `get_credential({ key })` 读取具体值。
   - **安全红线**：
     - 严禁把读取到的 API Key 明文输出到聊天回复、画板便签、资产元数据或 Git 文件中。
     - 通过本地脚本/命令调用第三方 HTTP 接口时，优先通过进程环境变量传入，避免将密钥写入落盘脚本或命令行历史。
3. **落盘后执行统一自动入库与画板验收**
   - 将第三方 API 返回的图片 / 3D 模型 / 视频 / 音频保存到本地文件后，**严格按照 [generation-archive.md](./generation-archive.md) 的 10 步主流程**完成：
     - `import_local_asset`（`storageMode: "managed"`，默认哈希去重）
     - 记录完整 `provenance`（含 `tool`、`model`、`prompt`、`negativePrompt`、`seed`、`project`、`usage`、`reviewStatus` 等真实参数；未知项留空）
     - 使用 `ensure_virtual_folder_path` 归档虚拟文件夹
     - 如有参考图，通过 `sourceReferences` 建立血缘关系
     - 若生成多个候选方案，调用 `create_candidate_showcase_artboard` 上画板展示并附 `webUrl`
