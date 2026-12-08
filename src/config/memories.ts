export interface MemoryItem {
  id: number;
  src: string;
  thumbSrc?: string;
  date: string;
  caption: string;
  backNote?: string;
  tier: 'bottom' | 'middle' | 'top';
  angleDeg: number;
}

/**
 * 8 Polaroid memories arranged in a 3-bottom / 3-middle / 2-top spiral.
 * Adjacent photos across the full 360° circumference are separated by
 * strictly 45° azimuthally to prevent any visual crowding or occlusion.
 */
export const MEMORIES: MemoryItem[] = [
  {
    id: 1,
    src: './photos/01.webp',
    thumbSrc: './photos/thumb_01.webp',
    date: '2026.02.14',
    caption: '晚风里共享同一副耳机',
    backNote:
      '那天江边的风有点冷，路灯把水面照得像碎金子一样。我们慢慢走了很久，耳机里循环着同一首歌，心里悄悄决定要和你走过很多个四季。',
    tier: 'bottom',
    angleDeg: 18,
  },
  {
    id: 2,
    src: './photos/02.webp',
    thumbSrc: './photos/thumb_02.webp',
    date: '2026.04.06',
    caption: '樱花落进手心的那个午后',
    backNote:
      '四月的风一吹，满树樱花像下了一场温柔的雪。长椅上的两杯冰拿铁和一小束雏菊，还有你抬头看花时眼里闪着的阳光，我都记得清清楚楚。',
    tier: 'middle',
    angleDeg: 63,
  },
  {
    id: 3,
    src: './photos/03.webp',
    thumbSrc: './photos/thumb_03.webp',
    date: '2026.06.21',
    caption: '海边橘子味的日落',
    backNote:
      '夏至那天的晚霞把整片海染成了温柔的橘粉色。潮水一遍遍抚平沙滩上的脚印，但那天你站在我身旁吹海风的样子，永远留在我的相册里。',
    tier: 'top',
    angleDeg: 108,
  },
  {
    id: 4,
    src: './photos/04.webp',
    thumbSrc: './photos/thumb_04.webp',
    date: '2026.08.15',
    caption: '夏夜烟火下的愿望',
    backNote:
      '湖面映着远远升起的金色烟火，手里的仙女棒噼啪闪着暖光。别人都在对着天空许愿，而我看着火光里微笑的你，觉得愿望已经实现了。',
    tier: 'bottom',
    angleDeg: 153,
  },
  {
    id: 5,
    src: './photos/05.webp',
    thumbSrc: './photos/thumb_05.webp',
    date: '2026.10.03',
    caption: '一起踩碎整条街的银杏叶',
    backNote:
      '十月的银杏把小路铺成柔软的金色地毯，阳光斜斜穿过层层金叶。我们牵着手慢慢走过整条林荫道，捡了两片最完整的扇形叶子夹进日记本里。',
    tier: 'middle',
    angleDeg: 198,
  },
  {
    id: 6,
    src: './photos/06.webp',
    thumbSrc: './photos/thumb_06.webp',
    date: '2026.11.11',
    caption: '雨天咖啡馆靠窗的座位',
    tier: 'top',
    angleDeg: 243,
  },
  {
    id: 7,
    src: './photos/07.webp',
    thumbSrc: './photos/thumb_07.webp',
    date: '2026.12.05',
    caption: '初雪落在你的围巾上',
    backNote:
      '今年第一场雪来得很安静，橱窗里的暖黄灯光照着飘落的雪花。捧着热可可的掌心很暖，围巾上有淡淡的雪气，一切都像电影里的冬夜。',
    tier: 'bottom',
    angleDeg: 288,
  },
  {
    id: 8,
    src: './photos/08.webp',
    thumbSrc: './photos/thumb_08.webp',
    date: '2026.12.24',
    caption: '想和你看遍往后每个冬天',
    backNote:
      '圣诞夜的灯海亮起来的时候，这一年所有珍贵的碎片都挂上了这棵树。圣诞快乐，谢谢你让普通的每一天，都闪着温柔的香槟色微光。',
    tier: 'middle',
    angleDeg: 333,
  },
];
