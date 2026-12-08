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
    date: 'No. 01',
    caption: '山林阳光里的我们',
    backNote:
      '蓝天、松林和温柔的阳光落在肩头，风吹起发丝的那一刻，只要你在身边，随手一拍都是最喜欢的好天气。',
    tier: 'bottom',
    angleDeg: 18,
  },
  {
    id: 2,
    src: './photos/02.webp',
    thumbSrc: './photos/thumb_02.webp',
    date: 'No. 02',
    caption: '搞怪像素风情侣帽',
    backNote:
      '哪怕被像素滤镜变成奇奇怪怪的模样，两个人凑在一起比耶大笑的样子，还是可爱得让人移不开眼。',
    tier: 'middle',
    angleDeg: 63,
  },
  {
    id: 3,
    src: './photos/03.webp',
    thumbSrc: './photos/thumb_03.webp',
    date: 'No. 03',
    caption: '偷偷藏好熟睡的你',
    backNote:
      '安静闭着眼睛的时候连时间都跟着慢了下来，只想悄悄把这份毫无防备的温柔一直珍藏在相册里。',
    tier: 'top',
    angleDeg: 108,
  },
  {
    id: 4,
    src: './photos/04.webp',
    thumbSrc: './photos/thumb_04.webp',
    date: 'No. 04',
    caption: '草原上牵手看远山',
    backNote:
      '风吹过辽阔的草甸，远山就在眼前。不管去到多远的风景里，最让我安心的永远是紧紧牵着彼此的手。',
    tier: 'bottom',
    angleDeg: 153,
  },
  {
    id: 5,
    src: './photos/05.webp',
    thumbSrc: './photos/thumb_05.webp',
    date: 'No. 05',
    caption: '晚风里紧紧拥抱的合影',
    backNote:
      '夜色亮起街灯的时候，靠在你怀里额头相抵拍下这张合影。冬天的风很凉，但你的怀抱总是刚刚好。',
    tier: 'middle',
    angleDeg: 198,
  },
  {
    id: 6,
    src: './photos/06.webp',
    thumbSrc: './photos/thumb_06.webp',
    date: 'No. 06',
    caption: '猫咪贴纸与快乐奶茶',
    backNote:
      '一杯超大杯奶茶、两只搞怪小猫贴纸，还有镜头前笑得眉眼弯弯的我们，平凡的小日子因为你变得闪闪发光。',
    tier: 'top',
    angleDeg: 243,
  },
  {
    id: 7,
    src: './photos/07.webp',
    thumbSrc: './photos/thumb_07.webp',
    date: 'No. 07',
    caption: '夜色车窗与卷发筒',
    backNote:
      '车窗外是流动的晚灯，车里是戴着卷发筒鼓着腮帮子的可爱瞬间，每一次并肩坐在一起的夜晚都让人心动。',
    tier: 'bottom',
    angleDeg: 288,
  },
  {
    id: 8,
    src: './photos/08.webp',
    thumbSrc: './photos/thumb_08.webp',
    date: 'No. 08',
    caption: '凑近镜头的小确幸',
    backNote:
      '一起挤进小小镜头里拍下最真实的模样。圣诞快乐，愿往后的每一个冬天，我们都能这样亲密无间地并肩走下去。',
    tier: 'middle',
    angleDeg: 333,
  },
];
