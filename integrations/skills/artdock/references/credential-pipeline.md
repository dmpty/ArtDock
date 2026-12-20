# ArtDock 凭证中心与第三方资产生成入库手册

ArtDock 凭证中心仅保存本地加密的 Key-Value 鉴权信息，**不内置任何第三方 API 调用工具**。当用户要求调用第三方生图、3D 生成、视频或音频 API 生成新资产时，按以下闭环执行：

## 标准闭环步骤

1. **检索可用凭证**
   - 先调用 `list_credentials` 查看允许 MCP 访问的凭证 `key` 名称、分组和说明。
   - 若缺失所需 Key，停止调用并提示用户在 ArtDock Web 端「API Key 凭证中心」添加对应 Key 且勾选「允许 AI 通过 MCP 获取」。
2. **安全读取并使用凭证**
   - 调用 `get_credential({ key })` 读取具体值。
   - **安全红线**：
     - 严禁把读取到的 API Key 明文输出到对用户的回复文本、画板便签或 Git 文件中。
     - 若需通过本地脚本/命令调用第三方 HTTP 接口，优先通过进程环境变量传入，避免将密钥写入落盘脚本或命令行历史。
3. **生成产物落盘并自动入库**
   - 将第三方 API 返回的图片 / 3D 模型 / 视频 / 音频保存到临时本地文件后，立即调用 `import_local_asset`（`storageMode: "managed"`）导入 ArtDock 托管库。
   - 入库时完整写入：
     - `displayName`：清晰的业务名称
     - `subcategoryId`：准确的小类 ID
     - `provenance`：`sourceType`（`ai_prompt` 或 `derived_asset`）、`prompt`、`negativePrompt`、`model`、`seed`、`sourceUrl`
     - `sourceAssetIds`：如果本次图生图/转 3D 引用了 ArtDock 已有资产作为参考图，务必传入源资产 ID 建立双向血缘！
     - `folderIds`：归入对应的虚拟文件夹
4. **上画板验收（可选）**
   - 如果新生成的素材用于具体界面或场景，继续按 [artboard-demo.md](./artboard-demo.md) 将其摆放到目标画板中，请用户在浏览器实时确认效果。
