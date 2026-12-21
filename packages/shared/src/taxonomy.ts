export type MajorCategory = '2d' | '3d' | 'video' | 'audio';

export interface MajorCategoryMeta {
  id: MajorCategory;
  name: string;
  description: string;
}

export interface DefaultSubcategorySeed {
  id: string;
  majorCategory: MajorCategory;
  name: string;
  description: string;
  sortOrder: number;
}

export const MAJOR_CATEGORIES: MajorCategoryMeta[] = [
  { id: '2d', name: '2D 资产', description: '图标、UI、原画、贴图、序列帧与 2D 特效' },
  { id: '3d', name: '3D 资产', description: '人物、道具、场景、植被、骨骼动画与 3D 特效' },
  { id: 'video', name: '视频资产', description: '特效合成、UI 动效、过场动画、PV 与动态背景' },
  { id: 'audio', name: '音频资产', description: 'BGM、音效、UI 反馈、环境音、配音与短乐' },
];

export const DEFAULT_SUBCATEGORIES: DefaultSubcategorySeed[] = [
  // 2D
  { id: '2d:icon', majorCategory: '2d', name: '图标', description: '技能、道具、装备、Buff、货币、系统功能图标', sortOrder: 10 },
  { id: '2d:ui', majorCategory: '2d', name: 'UI 组件', description: '按钮、面板、弹窗、九宫格底框、进度条、HUD 切图', sortOrder: 20 },
  { id: '2d:character', majorCategory: '2d', name: '角色立绘/原画', description: '立绘、半身像、头像、三视图、皮肤原画', sortOrder: 30 },
  { id: '2d:environment', majorCategory: '2d', name: '场景与背景', description: '关卡背景、大地图、主界面背景、天空盒贴图、Loading 图', sortOrder: 40 },
  { id: '2d:prop', majorCategory: '2d', name: '道具与物件', description: '独立物品图、卡牌卡面、武器/装备图、徽章', sortOrder: 50 },
  { id: '2d:texture', majorCategory: '2d', name: '纹理与贴图', description: 'Albedo/Normal/Roughness/Metallic/AO、无缝材质、噪点图', sortOrder: 60 },
  { id: '2d:sprite', majorCategory: '2d', name: '2D 动画/序列帧', description: 'Sprite Sheet 精灵表、序列帧、Spine/Live2D 贴图', sortOrder: 70 },
  { id: '2d:vfx_2d', majorCategory: '2d', name: '2D 特效贴图', description: '粒子贴图、刀光、光晕、法阵、遮罩 Mask', sortOrder: 80 },
  { id: '2d:concept', majorCategory: '2d', name: '概念与参考', description: '草图、情绪板、配色参考、设计稿', sortOrder: 90 },
  { id: '2d:typography', majorCategory: '2d', name: '艺术字与 Logo', description: '游戏 Logo、标题艺术字、位图字体、标识徽记', sortOrder: 100 },
  { id: '2d:other_2d', majorCategory: '2d', name: '其他 2D', description: '未归类的 2D 图片/矢量素材', sortOrder: 999 },

  // 3D
  { id: '3d:character', majorCategory: '3d', name: '人物与角色', description: '主角、NPC、怪物、Boss、绑定/蒙皮角色模型', sortOrder: 10 },
  { id: '3d:prop', majorCategory: '3d', name: '装饰物与道具', description: '家具、武器、载具、拾取物、场景小摆件', sortOrder: 20 },
  { id: '3d:vfx_3d', majorCategory: '3d', name: '3D 特效', description: '粒子网格、法阵模型、溶解/流光特效网格', sortOrder: 30 },
  { id: '3d:environment', majorCategory: '3d', name: '场景与建筑', description: '建筑单体、室内外模块套件、地形、关卡白盒', sortOrder: 40 },
  { id: '3d:foliage', majorCategory: '3d', name: '植被与自然', description: '树木、花草、岩石、自然地貌组件', sortOrder: 50 },
  { id: '3d:animation', majorCategory: '3d', name: '骨骼与动画', description: '独立动作文件、通用骨架模板', sortOrder: 60 },
  { id: '3d:material', majorCategory: '3d', name: '材质与着色', description: '材质球、PBR 预设包、Shader 演示模型', sortOrder: 70 },
  { id: '3d:other_3d', majorCategory: '3d', name: '其他 3D', description: '未归类的 3D 模型与导出文件', sortOrder: 999 },

  // Video
  { id: 'video:vfx_video', majorCategory: 'video', name: '特效与合成素材', description: '粒子/光效/转场叠加视频、透明通道动效视频', sortOrder: 10 },
  { id: 'video:ui_motion', majorCategory: 'video', name: 'UI 动效演示', description: '界面交互动画、抽卡/结算演出动效', sortOrder: 20 },
  { id: 'video:cutscene', majorCategory: 'video', name: '过场与剧情动画', description: 'CG 过场、角色登场、开场动画', sortOrder: 30 },
  { id: 'video:promo', majorCategory: 'video', name: '宣传与展示', description: 'PV、预告片、买量素材、实机演示录屏', sortOrder: 40 },
  { id: 'video:loop_bg', majorCategory: 'video', name: '动态背景', description: '大厅/登录界面循环背景视频', sortOrder: 50 },
  { id: 'video:reference', majorCategory: 'video', name: '参考视频', description: '动作参考、运镜参考、氛围节奏参考', sortOrder: 60 },
  { id: 'video:other_video', majorCategory: 'video', name: '其他视频', description: '未归类视频资产', sortOrder: 999 },

  // Audio
  { id: 'audio:bgm', majorCategory: 'audio', name: '背景音乐', description: '主城、战斗、剧情主题曲、场景循环配乐', sortOrder: 10 },
  { id: 'audio:sfx', majorCategory: 'audio', name: '通用音效', description: '打击、技能、脚步、物理碰撞、机关交互音效', sortOrder: 20 },
  { id: 'audio:ui_sfx', majorCategory: 'audio', name: 'UI 交互音效', description: '点击、悬停、弹窗、升级提示、奖励获取音效', sortOrder: 30 },
  { id: 'audio:ambience', majorCategory: 'audio', name: '环境音', description: '风声、雨声、森林、街道、室内环境底噪', sortOrder: 40 },
  { id: 'audio:voice', majorCategory: 'audio', name: '人声与配音', description: '角色台词、战斗语音、旁白', sortOrder: 50 },
  { id: 'audio:jingle', majorCategory: 'audio', name: '短乐与提示音', description: '胜利/失败短乐、成就解锁、转场提示音', sortOrder: 60 },
  { id: 'audio:other_audio', majorCategory: 'audio', name: '其他音频', description: '未归类音频资产', sortOrder: 999 },
];

const EXT_TO_MAJOR: Record<string, MajorCategory> = {
  // 2D
  '.png': '2d',
  '.jpg': '2d',
  '.jpeg': '2d',
  '.webp': '2d',
  '.gif': '2d',
  '.svg': '2d',
  '.bmp': '2d',
  '.avif': '2d',
  '.ico': '2d',
  '.tif': '2d',
  '.tiff': '2d',
  '.tga': '2d',
  '.psd': '2d',
  '.exr': '2d',
  '.hdr': '2d',
  // 3D
  '.glb': '3d',
  '.gltf': '3d',
  '.obj': '3d',
  '.fbx': '3d',
  '.stl': '3d',
  '.dae': '3d',
  '.ply': '3d',
  '.usdz': '3d',
  '.usd': '3d',
  '.blend': '3d',
  '.3ds': '3d',
  // Video
  '.mp4': 'video',
  '.webm': 'video',
  '.mov': 'video',
  '.mkv': 'video',
  '.avi': 'video',
  '.m4v': 'video',
  '.ogv': 'video',
  // Audio
  '.mp3': 'audio',
  '.wav': 'audio',
  '.ogg': 'audio',
  '.flac': 'audio',
  '.m4a': 'audio',
  '.aac': 'audio',
  '.opus': 'audio',
  '.wma': 'audio',
};

export function isSupportedAssetFilename(filenameOrExt: string): boolean {
  const lower = filenameOrExt.toLowerCase();
  const dotIdx = lower.lastIndexOf('.');
  const ext = dotIdx >= 0 ? lower.slice(dotIdx) : (lower.startsWith('.') ? lower : `.${lower}`);
  return Object.prototype.hasOwnProperty.call(EXT_TO_MAJOR, ext);
}

export function detectMajorCategory(filenameOrExt: string): MajorCategory {
  const lower = filenameOrExt.toLowerCase();
  const dotIdx = lower.lastIndexOf('.');
  const ext = dotIdx >= 0 ? lower.slice(dotIdx) : (lower.startsWith('.') ? lower : `.${lower}`);
  return EXT_TO_MAJOR[ext] ?? '2d';
}

export function defaultSubcategoryForMajor(major: MajorCategory): string {
  switch (major) {
    case '2d':
      return '2d:other_2d';
    case '3d':
      return '3d:other_3d';
    case 'video':
      return 'video:other_video';
    case 'audio':
      return 'audio:other_audio';
  }
}

export const ARTBOARD_PRESETS = [
  { id: 'fhd-landscape', name: '1920 × 1080 (PC/横屏手游)', width: 1920, height: 1080 },
  { id: 'hd-landscape', name: '1280 × 720 (720p 横屏)', width: 1280, height: 720 },
  { id: 'mobile-portrait', name: '1080 × 1920 (竖屏手游)', width: 1080, height: 1920 },
  { id: 'ipad-landscape', name: '1366 × 1024 (平板横屏)', width: 1366, height: 1024 },
  { id: 'square-showcase', name: '1200 × 1200 (正方形展示板)', width: 1200, height: 1200 },
] as const;
