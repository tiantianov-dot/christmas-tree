# 圣诞 3D 互动回忆树 · 工程架构与开发规范文档

本文档作为项目的单一事实来源（Single Source of Truth），定义了 3D 圣诞树网页应用的技术边界、视觉渲染规范、交互状态机及分阶段验收标准，可直接放入代码库根目录作为 `ARCHITECTURE.md` 指导分步开发。

---

## 1. 项目目标与体验底线

面向移动端扫码（微信内置浏览器 & iOS Safari）的 9:16 竖屏 3D 互动礼物页。所有工程决策服从以下四条硬底线：

* **构图零崩坏**：永久锁死镜头缩放与俯仰角，仅开放水平 360° 阻尼旋转，保证任意时刻画面都处于最佳海报比例。
* **视觉去廉价化**：冷杉绿树体不发荧光、香槟金灯带带电影辉光、拍立得照片绝不被辉光过曝吞噬。
* **高清与流畅兼得**：移动端稳跑 50–60fps，照片挂在树上可清晰辨认，点击放大后达到手机原相册级锐度。
* **离线化秒开**：零海外 CDN 依赖，全部脚本、字体子集、音频与图片经由构建工具本地打包，总首屏资源严格控在 **6MB 以内**。

---

## 2. 技术栈与目录边界

### 2.1 技术选型

| 层级 | 选型 | 选用理由 |
| :--- | :--- | :--- |
| **构建与语言** | `Vite 5+` + `TypeScript` | 强类型约束可大幅降低多轮迭代时的参数拼写与状态错乱风险 |
| **3D 渲染内核** | `Three.js` (WebGL 2) + 原生 `GLSL` | 微信/iOS 兼容性最稳（暂不启用 WebGPU）；粒子与显形动效直写 Shader 性能最优 |
| **动画编排** | `GSAP 3` | 统一接管开场四幕时序、照片弧线飞出与相机/灯光过渡，避免手写 `lerp` 状态失控 |
| **样式与 UI 层** | 原生 CSS / Tailwind（轻量） | 仅用于首屏引导、底部标题、音乐开关及照片高清放大叠加层 |
| **部署环境** | 静态产物 (`dist/`) + HTTPS Nginx | 避免境外托管节点在微信内加载超时；HTTPS 为音频与全屏体验的必要前提 |

### 2.2 工程目录结构（严格边界）

禁止将全部逻辑堆砌在单个 `main.ts` 中，每个模块只负责单一职责：

```text
christmas-tree/
├── public/
│   ├── audio/
│   │   └── bgm.mp3                 # 剪裁零静音前导的牛姐原版音频 (128-160kbps)
│   ├── photos/
│   │   ├── 01.webp ~ 08.webp       # 8张拍立得素材 (长边1200-1500px, 单张<250KB)
│   └── fonts/                      # 仅含用到的英/中字符的精简 woff2 字体子集
├── src/
│   ├── main.ts                     # 入口：初始化 App 控制器与生命周期
│   ├── core/
│   │   ├── Engine.ts               # WebGLRenderer、Scene、Camera、Composer、Resize 管理
│   │   ├── StateMachine.ts         # 全局状态机与事件总线
│   │   └── Controls.ts             # 锁死缩放/俯仰角的水平 360° 阻尼控制器
│   ├── scene/
│   │   ├── Background.ts           # 午夜蓝渐晕背景球 + 远/前景大光圈虚化雪花
│   │   ├── FirTree.ts              # 暗冷杉绿层级树体 (支持自下而上 Shader 显形)
│   │   ├── RibbonParticles.ts      # 开场散粒子 -> 螺旋香槟金灯带变形系统
│   │   ├── TopStar.ts              # 树顶 2D Billboard 十字星芒 + 呼吸动画
│   │   ├── Ornaments.ts            # 金属香槟金圆球 (程序化 PMREM 环境反光)
│   │   └── PolaroidGallery.ts      # 8张挂树拍立得生成、枝头微摆、射线拾取与飞出动画
│   ├── shaders/
│   │   ├── firReveal.glsl.ts       # 冷杉树体渐显与暗绿着色器
│   │   ├── goldRibbon.glsl.ts      # 散粒子聚树变形 + 柔边发光粒子着色器
│   │   └── snowBokeh.glsl.ts       # 前景大光圈虚化雪花着色器
│   ├── audio/
│   │   └── AudioManager.ts         # 触控解锁播放、时间戳监听 (~50s 副歌触发)
│   ├── ui/
│   │   ├── OverlayUI.ts            # 引导层、底部文案、手势提示淡出、静音按钮
│   │   └── PhotoModal.ts           # 照片放大停稳后的原生高清叠加层 (预留翻面接口)
│   ├── config/
│   │   ├── theme.ts                # 配色、相机角度、粒子上限、辉光阈值等唯一调参表
│   │   └── memories.ts             # 8张照片的路径、挂点槽位、日期、短句与可选背面文案
│   └── styles/
│       └── main.css                # 禁止微信下拉回弹、防长按选中、UI 排版样式
├── ARCHITECTURE.md                 # 本文档
├── FEATURE_MAP.md                  # 阶段验收对照表
├── package.json
└── tsconfig.json
```

---

## 3. 核心状态机与四幕时序规范

全局仅允许存在以下 5 个互斥状态，所有交互与动画必须通过 `StateMachine` 驱动：

```typescript
export type AppState =
  | 'IDLE'          // 第一幕：雪夜待机，散粒子游弋，等待点击解锁音频
  | 'ASSEMBLING'    // 第二幕：0–8s，粒子螺旋聚树，冷杉树体自下而上显形，锁手势
  | 'IGNITING'      // 第三幕：8–10s，顶星点亮，拍立得与金球依次挂出，淡入文字与提示
  | 'EXPLORING'     // 第四幕：自由 360° 水平旋转、自动微旋、响应照片点击
  | 'PHOTO_FOCUSED';// 聚焦态：选中拍立得放大展示，背景压暗，暂停树体旋转
```

### 音频与画面时间轴联动（BGM：《All I Want for Christmas Is You》原版）

| 音频时间戳 | 状态切换 | 画面与灯光动作 |
| :--- | :--- | :--- |
| **点击前** | `IDLE` | 静音；散粒子在屏幕中景缓慢漂浮，中央呼吸光圈提示“轻点屏幕，点亮你的圣诞夜” |
| **`0.0s` (点击瞬间)** | `IDLE` → `ASSEMBLING` | 立即触发 `audio.play()`；指尖激起光波，散粒子随清脆钟琴前奏螺旋上升；冷杉树体随光带高度自下而上逐层显形 |
| **`~7.5s` (前奏落点)** | `ASSEMBLING` → `IGNITING` | 光带抵达树顶，十字星芒轰然点亮；8 张拍立得与香槟金圆球由下至上交错弹出并微幅晃动；底部淡入 `Merry Christmas` |
| **`~9.5s`** | `IGNITING` → `EXPLORING` | 解锁水平 360° 触摸拖动；底部浮现“滑动 360° 旋转 · 轻点照片放大”，**用户首次拖动或点击后永久淡出** |
| **`~50.0s` (鼓点进入)** | 保持当前态（切换灯光模式） | `AudioManager` 派发 `partyMode` 事件：灯带粒子闪烁频率提升、亮度微幅随节奏呼吸、飘雪微加速，营造欢快圣诞氛围 |

---

## 4. 视觉与核心交互实现规范

### 4.1 色彩与“防过曝辉光”渲染铁律

* **背景**：极深午夜蓝至暗黑径向渐变（中心 `#0C1A2E` → 边缘 `#03060C`）。
* **冷杉绿树体**：低饱和暗冷杉绿梯度（`#0B2E20` → `#1E4D38`），树梢极少量霜白点缀（`#A8C0B8`）。采用 `NormalBlending`，按 6–7 层微垂松枝轮廓排布，严禁做成光秃圆锥。
* **高亮辉光隔离方案（移动端最稳架构）**：
  * 不采用高耗能的多 Pass 遮罩辉光，而是采用 **高阈值 HDR Bloom**：将 `UnrealBloomPass` 的 `threshold` 设为 `0.90`–`0.95`。
  * **需要发光的对象**（香槟金灯带粒子、顶星光核）：关闭材质色调映射（`toneMapped: false`），并将颜色 RGB 通道乘以 `1.4–2.2` 的增益，精准触发柔美辉光。
  * **禁止发光的对象**（暗绿树体、拍立得照片与象牙白相框 `#E8E4DC`）：确保最终输出亮度严格低于 `0.85`。这样灯带流光溢彩的同时，拍立得照片绝不会过曝发白。

### 4.2 锁死镜头比例的 360° 旋转规范

相机绑定于固定高度和半径的水平圆形轨道（微仰平视，最显树体挺拔）：

* `controls.enableZoom = false`（彻底禁止双指缩放）
* `controls.enablePan = false`（彻底禁止拖动偏离中心）
* `controls.minPolarAngle = controls.maxPolarAngle = Math.PI * 0.47`（锁死俯仰角在约 85°，可在 `theme.ts` 微调）
* `controls.enableDamping = true`，`controls.dampingFactor = 0.05`（丝滑惯性停稳）
* `controls.autoRotate = true`，`controls.autoRotateSpeed = 0.45`（慢速自动自转；手指触碰立即暂停，松手 **3 秒** 无操作后平滑恢复）

### 4.3 8 张拍立得挂树与高清放大机制

* **空间排布**：下层 3 张、中层 3 张、上层 2 张，沿树冠外层螺旋错落分布，相邻照片水平夹角错开至少 45°，防止视觉打架。
* **防穿模与物理挂件感**：
  * 锚点坐标位于树冠外缘包络线再向外偏置 `0.08–0.12` 单位，卡片顺圆锥坡度轻微后仰。
  * 每张拍立得结构为：`PivotGroup`（原点在顶部中心的小金夹/细金线处）→ `PhotoMesh`（向下偏移 `-height / 2`）。通过周期性正弦函数微调 `PivotGroup.rotation.z`（±2.5°）模拟晚风轻晃。
  * 贴图开启最大各向异性过滤（`texture.anisotropy = renderer.capabilities.getMaxAnisotropy()`），采用无硬阴影的柔光平衡着色，保证转到树背面时画面依然清晰可辨。
* **防误触与点击判定**：
  * 为每张拍立得附带比视觉相框宽出 20% 的隐形碰撞盒（`Raycaster` 检测目标）。
  * 仅当 `pointerdown` 到 `pointerup` 的屏幕位移 `< 8px` 且耗时 `< 300ms` 时，才触发照片点击；否则一律视为旋转操作。
* **“飞出 + 原生高清层”无缝衔接**：
  1. 点击命中后，状态切至 `PHOTO_FOCUSED`，树体停转，背景叠加暗化遮罩。
  2. GSAP 驱动被选中的 3D 拍立得沿微弧线在 `0.65s` 内飞至镜头正中央并摆正放大。
  3. 飞抵终点瞬间，`PhotoModal` 以 `opacity: 0 → 1` 在原位无缝覆盖原生 DOM 高清拍立得（直接渲染 1500px 原图与锐利底部日期/文案），**彻底消除 WebGL 抗锯齿带来的文字或人脸细微模糊**。
  4. 点击空白处：隐藏 DOM 高清层，3D 卡片沿原轨迹飞回枝头继续微晃，恢复 `EXPLORING`。
  5. **背面写字扩展预留**：`PhotoModal` 内置可选 CSS 3D 翻转容器；若该张照片配置了 `backNote`，放大态下轻点卡片中央即可原地 180° 翻转查看手写体留言，未配置则不响应翻转。

---

## 5. 数据驱动配置规范 (`src/config/memories.ts`)

所有业务内容与代码解耦，后期替换真实合照和文案只需改这一个文件，不动渲染逻辑：

```typescript
export interface MemoryItem {
  id: number;
  src: string;          // 如 '/photos/01.webp'
  date: string;         // 拍立得底部左侧日期，如 '2026.10.01'
  caption: string;      // 拍立得底部短句，如 '第一次一起看海'
  backNote?: string;    // 可选：留空则禁用翻面；填写后支持点击翻面看长留言
  tier: 'bottom' | 'middle' | 'top';
  angleDeg: number;     // 挂在树上的水平方位角 (0-360)
}
```

---

## 6. 移动端与微信环境铁律

开发过程中必须强制落实以下防御项，否则真机必踩坑：

* **封死页面橡皮筋回弹**：`html, body, #app` 强制 `position: fixed; inset: 0; overflow: hidden; touch-action: none; overscroll-behavior: none; user-select: none; -webkit-user-select: none; -webkit-touch-callout: none;`。
* **GPU 性能天花板**：
  * 像素比上限：`renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))`。
  * 总粒子预算：冷杉绿树体 + 金色灯带 + 飘雪总粒子数严格控在 **10,000–15,000** 之间。
  * Bloom 通道降采样：后期辉光缓冲区按画布 `0.5x` 分辨率渲染，视觉几乎无损但移动端帧率大幅提升。
* **微信音频双保险**：在首屏用户 `click` / `touchend` 同步调用栈内直接触发 `audio.play()`（不可放在 `setTimeout` 或异步回调里，否则 iOS 微信会拦截播放）；同时监听 `WeixinJSBridgeReady` 作为兜底兼容。
* **内存与切后台保护**：监听 `visibilitychange`，用户切出微信或锁屏时自动暂停音频与 `requestAnimationFrame` 循环，切回后恢复，防止手机在后台持续耗电发烫。

---

## 7. 开发纪律与一键检查门禁

在 `package.json` 中配置统一检查脚本，**每个开发阶段结束必须跑通 `npm run check` 且零报错才允许进入下一阶段**：

```json
{
  "scripts": {
    "dev": "vite --host",
    "typecheck": "tsc --noEmit",
    "build": "vite build",
    "check": "npm run typecheck && npm run build"
  }
}
```

* **参数集中化**：颜色、相机距离、俯仰角、粒子数量、辉光阈值全部收口在 `src/config/theme.ts`，严禁在 Shader 或 Scene 代码里散落魔法数字。
* **零冗余补丁**：不留调试用的 `console.log`、废弃代码块和冗余注释；需要调整效果时直接重构对应模块。
* **局域网真机预览**：开发期始终用 `vite --host` 启动，电脑改完参数直接拿手机连同一 Wi-Fi 扫码看真实手感和帧率，不以桌面端 Chrome 模拟器为准。

---

## 8. 分阶段推进路线与验收清单

建议按以下 4 个阶段串行推进，每一步都有明确的肉眼验收标准，随时可叫停微调：

### Phase 1 · 视觉骨架与手感验证（最先上手机实测）
* **交付内容**：`Engine`、`Controls`、`Background`、`FirTree`、`RibbonParticles`（静态成品态）、`TopStar`、`Ornaments` + `theme.ts`。
* **验收标准**：
  1. 手机打开直接看到完整的暗冷杉绿圣诞树、香槟金发光螺旋灯带、十字顶星、金球与飘雪。
  2. 绿树无荧光发白现象，金带辉光柔和高级。
  3. 水平单指拖动有丝滑阻尼惯性；斜着划或双指捏合**完全不会缩放、不会偏离中心、不会翻到树底**。
  4. iPhone / 安卓微信内帧率平稳流畅，无明显发烫。

### Phase 2 · 8 张拍立得挂树与高清聚焦系统
* **交付内容**：`PolaroidGallery`、`PhotoModal`、`memories.ts`（先用 8 张带编号和模拟人像构图的占位 WebP 图测试）。
* **验收标准**：
  1. 8 张拍立得通过小金夹实打实挂在树枝/灯带外缘，旋转 360° 检查**零穿模、无遮挡**，随微风有细微轻晃。
  2. 挂在树上时白边不发过曝辉光，画面内容清晰可辨。
  3. 旋转拖动绝不误触拍照；轻点照片平滑飞至屏幕正中并无缝切换为原生高清展示层，边缘与文字极度锐利；点空白处丝滑飞回枝头。

### Phase 3 · 音乐集成与四幕完整剧情
* **交付内容**：`StateMachine`、`AudioManager`、`OverlayUI`，补全 `IDLE → ASSEMBLING → IGNITING → EXPLORING` 的 Shader 变形与 GSAP 编排。
* **验收标准**：
  1. 进入页面停留在雪夜散粒子态，点击瞬间在 iOS 微信内 **100% 稳定出声**。
  2. `0–8s` 钟琴前奏期间完成散粒子聚成金带、绿树自下而上长出、顶星点亮与挂件弹出，卡点自然不生硬。
  3. 首次拖动或点击后，底部引导语自动消失，画布保持极简干净。
  4. 播至 `~50s` 欢快鼓点段时，树身灯带自动切入欢快闪烁呼吸模式。

### Phase 4 · 真实素材替换、极限优化与上线部署
* **交付内容**：替换真实 8 张 WebP 合照、终版文案、精简音频与字体子集；打包 `dist/` 部署至 HTTPS 静态站点并生成二维码。
* **验收标准**：
  1. 打开 Chrome DevTools 限制为 `Fast 3G` 网络，首屏可交互时间 `< 3 秒`。
  2. 微信扫码全流程完整走通（含切后台再切回、静音开关、录屏测试），生成高清二维码准备印制在礼物盒贺卡上。