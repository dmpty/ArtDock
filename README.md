# ArtDock

本地美术资产管理与 AI MCP 实时画板工作台（面向游戏开发与交互设计）。

## 核心特性

1. **完整分类体系（支持自定义扩充）**
   - 内置 **2D / 3D / 视频 / 音频** 四大类及 33 个细分小类（如 2D 图标/UI/角色立绘/场景/纹理/序列帧/2D 特效，3D 人物/装饰物/3D 特效/建筑/植被/骨骼动画/材质，视频特效/UI 动效/过场/PV，音频 BGM/SFX/UI 音效/环境音/配音/短乐）。
   - 支持应用内新增、隐藏或删除自定义小类。
2. **多格式资产预览**
   - **2D**：高清缩放、深/浅棋盘格与纯黑底图切换、自动提取分辨率元数据。
   - **3D**：内置 Three.js 交互式 WebGL 预览（GLB / GLTF / OBJ / FBX / STL），支持旋转缩放、线框/网格/光照切换、面数统计与骨骼动画播放。
   - **视频**：支持 Range 拖拽进度、倍速与循环播放。
   - **音频**：Web Audio API 波形可视化播放器，支持点击波形跳转、循环与音量调节。
3. **本地文件管理 + MCP**
   - 支持拖拽上传、批量文件选择或本地绝对路径导入（默认**托管复制**到 `data/library/`，也可选**外部路径引用**不复制）。
   - 支持浏览器下载或导出另存为到本地指定路径（可选原文件名或应用内显示名）。
   - 支持软删除至本地回收站（`data/trash/`）、一键还原、彻底删除与清空回收站。
4. **虚拟逻辑管理（不操作本地文件、不破坏引用）+ MCP**
   - 自定义多对多虚拟文件夹（一个资产可同时加入多个文件夹；卡片右键「添加到文件夹 -> 选择或新建文件夹」）。
   - 仅作用于应用内的显示名、标签、来源（原创 / AI 提示词 Prompt / 引用已有资产生成 / 外部链接 / 采购）、双向血缘追溯（上游源资产 & 下游被引用生成的资产 & 画板引用）与版权信息。
5. **交互画板 + 项目汇总 + AI MCP 实时演示**
   - 按项目文件夹归档多个画板方案，内置常见 PC/横屏/竖屏游戏分辨率预设。
   - 拖拽已有资产上画板排版，支持文字/形状/设计批注图层、方案快照保存与还原、导出 PNG 预览图。
   - AI 通过 MCP 创建/修改画板图层时，经由 SSE 实时推送至浏览器高亮展示，方便在实装到游戏前确认预期效果。
6. **第三方 API Key / 凭证中心 + MCP（纯凭证，无调用工具）**
   - 以 Key-Value 形式管理第三方 API Key / 鉴权信息，本地 AES-256-GCM 加密存储（密钥存于 `data/master.key`，不进入 Git）。
   - 支持逐条控制是否允许 AI 通过 MCP 读取（`list_credentials` / `get_credential`），**严格不内置任何第三方调用工具**。

---

## 快速启动

环境要求：Node.js 22+（已在 Node v26 验证，内置 `node:sqlite`，免安装外部数据库）。

```bash
# 1. 安装依赖
npm install

# 2. 构建前后端
npm run build

# 3. 启动生产服务（同时提供 Web UI、REST API 与 Streamable HTTP MCP）
npm start
```

启动后访问：
- Web UI：`http://127.0.0.1:3840`
- MCP Streamable HTTP 端点：`http://127.0.0.1:3840/mcp`

开发模式（热重载前后端）：

```bash
npm run dev
# 前端开发端口: http://127.0.0.1:5173（自动代理 /api 和 /mcp 到 3840）
```

---

## MCP 客户端接入配置

### 方式一：Streamable HTTP（推荐，支持与浏览器画板零延迟实时联动）

先运行 `npm start` 启动本地服务，再在 AI 客户端（Antigravity / Cursor / Claude / Codex 等）中配置：

```json
{
  "mcpServers": {
    "artdock": {
      "url": "http://127.0.0.1:3840/mcp"
    }
  }
}
```

### 方式二：Stdio（无需常驻，也可与运行中的 Web 服务联动推送画板更新）

```json
{
  "mcpServers": {
    "artdock-stdio": {
      "command": "node",
      "args": ["E:/ai-projects/ArtDock/packages/server/dist/mcp/stdio.js"]
    }
  }
}
```

### 环境变量（可选）

| 变量名 | 默认值 | 说明 |
| --- | --- | --- |
| `ARTDOCK_HOST` | `127.0.0.1` | 绑定监听地址（默认仅本机回环） |
| `ARTDOCK_PORT` | `3840` | HTTP 服务端口 |
| `ARTDOCK_DATA_DIR` | `./data` | SQLite 数据库、托管资产库、回收站及加密密钥目录 |

---

## 测试验证

```bash
npm run typecheck
npm test
```
