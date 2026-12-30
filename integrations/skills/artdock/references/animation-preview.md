# 模型动画配置与验收

任意项目制作、导出或更新完整可播放的模型动画时，在资产入库后、交付前执行本流程。覆盖角色动作、机械与道具、场景动画、骨骼和形态动画、多层技能特效。用户明确要求不入库或跳过配置时遵从用户要求。

## 确认完整组合

1. 用 `list_assets`、`get_asset_detail` 核实同一项目、版本、导出来源以及已有的 `extra.preview3d`。复用可用资产，按 [默认入库流程](./generation-archive.md) 补齐本次产出的模型、动作、所需贴图与已有的实机录屏。记录已知的 `provenance.mediaParams.fps` 和 `frames`，未知就省略。
2. 从导出配置、骨骼层级、动画片段名和实际预览确认配对。多个动作共用模型时，每个独立动作使用自己的资产 ID 作入口，保留模型已有的默认组合。单个 GLB/GLTF/FBX 含多个片段时，配置默认片段并验证可切换。为需要同时出现的附层分别指定模型和动作，保留统一原点、尺度和时序。
3. 只有静态网格、骨骼文件或未导出的工程文件时，先查找已有配对。确有缺失就说明缺什么。不要凭文件名强配，不要覆盖不相关组合。引擎粒子、脚本和专用材质需要真实录像验收，未录制时明确区分浏览器 3D 预览与实机效果。

## 保存

调用 `configure_animation_preview`。该工具只替换入口资产的 `extra.preview3d`，其他元数据和血缘保留。把示例中的 ID 替换成入库返回的真实 ID，帧率、帧区间按实际文件填写。无录像就省略整个 `recording`，不需要另外制作演示视频。

**内嵌多动作模型**可直接指定默认片段，索引从 0 开始。

```json
{
  "assetId": "<模型ID>",
  "layers": [{ "modelId": "<模型ID>", "clipIndex": 0 }]
}
```

**独立动作和同步附层**可在同一时间轴上播放。下面用动作资产作入口。单层只保留第一项。

```json
{
  "assetId": "<动作ID>",
  "fps": 60,
  "layers": [
    { "modelId": "<主模型ID>", "motionId": "<动作ID>", "textureId": "<颜色贴图ID>", "rampId": "<明暗带ID>" },
    { "modelId": "<附层模型ID>", "motionId": "<附层动作ID>", "offsetFrames": 2 }
  ],
  "recording": { "assetId": "<实机录像ID>", "fps": 30, "startFrame": 61, "endFrame": 96 }
}
```

- `assetId` 必须是组合中的一个模型或动作。每层必须有 `modelId`。其余字段按需填写，`motionId` 指向带动画的 FBX、GLB 或 GLTF。默认沿用模型原材质，`textureId` 是整层颜色贴图覆盖，`rampId` 是卡通光照明暗带。
- `offsetFrames` 为从 0 开始的延迟帧数。3D 时间轴与录像各有自己的帧率。录像起止帧从 1 开始，包含首尾，省略 `endFrame` 表示播至片尾。确认画面标签和裁切边界，避免误把相邻动作或剪辑慢放当成原速。
- 若已有适合的效果图，可用可选字段 `cover: { assetId }` 指定库内卡片封面。等宽横向分帧图可用 `cover: { assetId, columns: 4, frame: 2 }`，表示共四帧、默认展示第二帧。按实际排布填写，不必额外生成封面。
- 若一份实机合辑含多个片段，也可用 `update_asset_metadata` 在录像上维护 `extra.preview3dScenes`。数组中每项为 `{ version: 1, layers, fps, recording }`，其中 `recording.assetId` 指向这份录像。先读原数组，按入口和版本合并，保留无关分段。单项配置优先。
- 若客户端工具清单尚未刷新，可用 `update_asset_metadata` 发送 `{ assetId, extra: { preview3d: { version: 1, layers, fps, recording } } }`，省略未知可选项。不要传 `sourceAssetIds` 覆盖血缘，不要移动或重命名原文件。

## 验证与交付

1. 回读 `get_asset_detail`，核对所有 ID、使用的动作片段、同步层和录屏区间。保存成功只代表配置已写入。
2. 打开返回的 `webUrl`，检查网格可见、颜色正确、动作实际改变姿态、附层同步。暂停并拖动到起、中、末帧，检查单步、回拖和变速。有 `recordingWebUrl` 时也要打开，检查片段属于同一动作且首尾没有串段。
3. 交付时附可点击的组合和已有实机片段链接。若手动构造链接，使用本机 ArtDock 实际地址加 `/?assetId=<入口ID>`，录像再加 `&preview=recording`。未能实测就写清未验证项。配置失败要区分「已入库、尚未配好播放」和「尚未入库」，列出缺失依赖与恢复步骤。
