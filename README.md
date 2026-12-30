# ArtDock

本地美术资产管理与 AI MCP 实时画板工作台（面向游戏开发与交互设计）。

## 核心特性

1. **完整分类体系（支持自定义扩充）**
   - 内置 **2D / 3D / 视频 / 音频** 四大类及 33 个细分小类（如 2D 图标/UI/角色立绘/场景/纹理/序列帧/2D 特效，3D 人物/装饰物/3D 特效/建筑/植被/骨骼动画/材质，视频特效/UI 动效/过场/PV，音频 BGM/SFX/UI 音效/环境音/配音/短乐）。
   - 支持应用内新增、隐藏或删除自定义小类。
2. **多格式资产预览**
   - 搜索框旁的 **「仅看可预览」** 开关默认关闭，浏览器会记住选择。开启后，网格和列表会在当前分类、文件夹和搜索结果中隐藏不支持预览的格式（如 `.blend`），标题旁显示隐藏数量。关闭开关即可恢复显示，原文件和引用保持不变。
   - **2D**：高清缩放、深/浅棋盘格与纯黑底图切换、自动提取分辨率元数据。
   - **3D**：内置 Three.js 交互式 WebGL 预览（GLB / GLTF / OBJ / FBX / STL），支持旋转缩放、线框/网格/光照切换、面数统计与骨骼动画播放。
   - **模型动画与实机录像**。在资产库点击模型或动作打开 3D 组合，点击「实机录像」直达已关联的客户端录屏片段。支持拖帧、单步、循环和 0.25× 至 4× 调速。详见[组合预览设计与验收](.docs/animation-preview.md)。
   - **视频**：支持 Range 拖拽进度、倍速与循环播放。
   - **音频**：Web Audio API 波形可视化播放器，支持点击波形跳转、循环与音量调节。
   - 筛选按文件格式判断。图片按常用网页图片格式筛选，3D 使用预览器支持的扩展名，音视频根据当前浏览器的播放能力判断。文件损坏、贴图缺失或具体编码不兼容仍可能导致预览失败。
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

## 配置可播放的模型动画

1. 将模型、外部动作、贴图和已有的实机录像导入同一项目。打开模型或动作，使用「组合设置」。内嵌多段动作的 GLB、GLTF、FBX 可直接选片段，独立动作要求模型的骨架与动作兼容。
2. 同步效果用「添加同步层」，每层选择自己的模型和动作，按需填写延迟帧。多个独立动作共用一个角色时，分别在各动作资产上保存组合，再从角色预览中切换动作。
3. 有真实录屏时，选择视频，填写录像帧率及起止帧，帧号从 1 开始且包含结束帧。可选用单图或等宽横向分帧图作为卡片封面。用「试播」检查后「保存组合」，只更新当前资产的预览设置。
4. 在「3D 组合」中旋转、缩放、俯视或切换背景，在「实机录像」中检查游戏场景、选敌、粒子和后处理等实际效果。两者共用播放控件，各自按来源帧率采样。右上角可收起属性栏或复制已保存的预览链接。

AI 制作完整模型动画时，按[配置手册](integrations/skills/artdock/references/animation-preview.md)调用 `configure_animation_preview`，打开返回的 `webUrl` 以及可选的 `recordingWebUrl` 验证后交付。Web 直达路径为 `/?assetId=<资产ID>` 及 `/?assetId=<资产ID>&preview=recording`。

## 一键安装 MCP、配套 Skill 与自动归档规则（支持 Antigravity + Codex）

ArtDock 配套提供 1 个主 Skill 和 5 份按需参考手册（位于 `integrations/skills/artdock/`）、跨工作区全局规则与防遗漏 `Stop` Hook。Skill 与全局规则 2.2.0 增加了完整模型动画的配置、播放验证与直达链接交付要求，保留原有自动入库、项目归档及画板展示流程。

### 方式 A：命令行一键安装 / 升级 / 遗漏补录（推荐，默认 Stdio）

```bash
# 1. 一键安装或升级到 Antigravity（原生插件包）+ Codex（全局 MCP + Skill + 规则 + Stop Hook）
npm run setup

# 可选参数：
npm run setup -- --target antigravity --transport stdio
npm run setup -- --target codex --transport http
npm run setup -- --no-rules --no-hooks                     # 仅安装 MCP + Skill，跳过全局规则或 Hook
npm run setup -- --doctor                                  # 体检版本状态 + 实际 MCP 握手测试
npm run setup -- --scan-missed --dir "~/.codex/generated_images"  # 扫描未入库资产
npm run setup -- --backfill --dir "~/.codex/generated_images"     # 一键补录未入库资产到托管库
npm run setup -- --uninstall                               # 干净卸载（保留原有配置、其他规则/Hook 与资产库）
```

- **Antigravity**：以单个原生插件包安装至 `~/.gemini/config/plugins/artdock/`（包含 `plugin.json`、`mcp_config.json`、`skills/artdock/`、`rules/AGENTS.md` 与 `hooks.json`），随插件整体启停，不修改用户全局配置。
- **Codex**：首次写入前自动备份原配置（`.artdock.bak`），以标记块安全合并 `~/.codex/config.toml` 与 `~/.codex/AGENTS.md`，按条目安全合并 `~/.codex/hooks.json`（完整保留其他 MCP、规则与 Hook），并将最新 Skill 同步至 `~/.agents/skills/artdock/`。

### 方式 B：Web UI 可视化一键安装与白名单自动归档

运行 `npm start` 打开 `http://127.0.0.1:3840`，进入左侧 **「AI 接入 (MCP & Skill)」** 页面，即可查看 Antigravity 与 Codex 安装及 Skill/规则/Hook 版本更新状态、自由勾选全局规则与防遗漏 Hook、一键升级/卸载、测试 MCP 握手，并可按需配置白名单生成目录监听与离线遗漏资产扫描补录（后台监听默认关闭，绝不扫描无关目录）。

### 方式 C：手动配置参考

- **Streamable HTTP**：`http://127.0.0.1:3840/mcp`
- **Stdio**：`node <ArtDock目录>/packages/server/dist/mcp/stdio.js`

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
