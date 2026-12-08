# 圣诞 3D 互动回忆树 · Christmas 3D Interactive Memory Tree

面向移动端扫码（微信内置浏览器 & iOS Safari）的 9:16 竖屏 3D 互动圣诞礼物页。严格遵循 [`ARCHITECTURE.md`](./ARCHITECTURE.md) 工程规范，零海外 CDN 依赖，总产物仅 **3.5MB**。

---

## 快速开发与构建

```bash
# 安装依赖
npm install

# 局域网真机预览（手机连同一 Wi-Fi 访问局域网 IP:5173）
npm run dev

# 强类型校验 + 生产构建门禁
npm run check

# 本地预览生产产物 dist/
npm run preview
```

---

## 替换真实合照、文案与配乐（Phase 4 定制指南）

### 1. 替换 8 张拍立得合照
将真实合照导出为正方形或 1:1 裁切的 WebP（长边 `1200–1500px`，单张 `< 250KB`），覆盖：
```text
public/photos/01.webp ~ 08.webp
```
（可选）同步生成 `384×384` 的 `thumb_01.webp ~ thumb_08.webp` 作为 3D 挂树轻量化缩略图，可大幅降低移动端显存占用并实现零卡顿秒显；若删除 `thumbSrc` 字段则自动回退读取 `src`。

### 2. 修改日期、短句与背面长留言
只需编辑 [`src/config/memories.ts`](./src/config/memories.ts)（与渲染逻辑完全解耦）：
- `date`：拍立得底部左侧日期（如 `'2026.10.01'`）
- `caption`：拍立得底部右侧短句
- `backNote`：可选背面留言；填写后放大态下轻点卡片中央即可原地 180° 翻转查看，留空则禁用翻转
- `tier` & `angleDeg`：挂树层级（下 3 / 中 3 / 上 2）与水平方位角（相邻间隔 ≥ 45°）

### 3. 替换背景音乐
如需替换为个人剪裁好的《All I Want for Christmas Is You》零静音前导原版音频（`128–160kbps`），直接覆盖：
```text
public/audio/bgm.mp3
```
时间轴联动参数（`7.5s` 前奏落点、`50.0s` 副歌 `partyMode` 触发点）集中定义于 [`src/config/theme.ts`](./src/config/theme.ts)。

### 4. 一键生成永久域名高清贺卡二维码
部署至自有 HTTPS 域名后运行：
```bash
/usr/bin/python3 scripts/generate_qr.py "https://your-domain.com" ./qr
```
即可同时产出高对比度纯净二维码与午夜蓝香槟金贺卡版高清二维码。

---

## HTTPS Nginx 静态部署参考

将 `npm run check` 生成的 `dist/` 上传至服务器，参考以下 Nginx 配置启用 Gzip/Brotli 与静态资源长缓存：

```nginx
server {
    listen 443 ssl http2;
    server_name your-domain.com;

    root /var/www/christmas-tree/dist;
    index index.html;

    gzip on;
    gzip_types text/plain text/css application/javascript application/json image/svg+xml;

    location /assets/ {
        expires 1y;
        add_header Cache-Control "public, immutable";
    }

    location ~* \.(webp|woff2|mp3)$ {
        expires 30d;
        add_header Cache-Control "public";
    }

    location / {
        try_files $uri $uri/ /index.html;
    }
}
```
