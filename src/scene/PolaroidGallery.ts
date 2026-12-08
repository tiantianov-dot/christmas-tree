import * as THREE from 'three';
import gsap from 'gsap';
import { getTreeOuterEnvelopeRadius, getTreeWorldY, THEME } from '../config/theme';
import { MEMORIES, type MemoryItem } from '../config/memories';
import type { StateMachine } from '../core/StateMachine';

interface PolaroidCardRecord {
  item: MemoryItem;
  anchor: THREE.Group;
  pivot: THREE.Group;
  cardGroup: THREE.Group;
  clipGroup: THREE.Group;
  hitbox: THREE.Mesh;
  heightNorm: number;
  baseTiltX: number;
  baseScale: number;
  swayPhase: number;
  swaySpeed: number;
  introSwingSign: number;
  entranceProgress: number;
  photoMaterial: THREE.ShaderMaterial;
  photoTexture: THREE.Texture | null;
  chinTexture: THREE.CanvasTexture;
}

export interface PolaroidFocusCallbacks {
  onFlyStart: (item: MemoryItem) => void;
  onFlyArrived: (item: MemoryItem) => void;
  onReturnComplete: () => void;
}

/**
 * Loads an image off the main thread (via decode()) with automatic retry & cache-busting
 * on failure so transient mobile cellular / tunnel hiccups NEVER leave a black photo.
 */
async function loadDecodedImageWithRetry(url: string, maxRetries = 4): Promise<HTMLImageElement> {
  let lastErr: unknown = null;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      const attemptUrl =
        attempt === 0 ? url : `${url}${url.includes('?') ? '&' : '?'}r=${attempt}_${Date.now()}`;
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.crossOrigin = 'anonymous';
        el.decoding = 'async';
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error(`Image load failed: ${attemptUrl}`));
        el.src = attemptUrl;
      });
      if (typeof img.decode === 'function') {
        await img.decode().catch(() => {});
      }
      if (img.naturalWidth > 0 && img.naturalHeight > 0) {
        return img;
      }
    } catch (err) {
      lastErr = err;
      await new Promise((r) => window.setTimeout(r, 350 * (attempt + 1)));
    }
  }
  throw lastErr ?? new Error(`Exhausted retries for ${url}`);
}

/**
 * Creates a valid 1x1 warm-parchment DataTexture so sampler2D uniforms are NEVER null
 * on iOS Safari WebGL2 / Metal (eliminates black texture binding edge cases).
 */
function createWarmFallbackTexture(): THREE.DataTexture {
  const data = new Uint8Array([224, 217, 205, 255]);
  const tex = new THREE.DataTexture(data, 1, 1, THREE.RGBAFormat);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function drawChinCanvas(canvas: HTMLCanvasElement, item: MemoryItem): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.fillStyle = THEME.colors.polaroidPaper;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.fillStyle = 'rgba(130, 118, 102, 0.04)';
  for (let i = 0; i < 180; i++) {
    const gx = ((i * 73) % 508) + 2;
    const gy = ((i * 41) % 108) + 2;
    ctx.fillRect(gx, gy, 2, 2);
  }

  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#5D564C';
  ctx.font = 'italic 24px "EB Garamond", Georgia, serif';
  ctx.textAlign = 'left';
  ctx.fillText(item.date, 22, 56);

  ctx.fillStyle = '#3B3630';
  ctx.font = '24px "Noto Serif SC Subset", "Songti SC", serif';
  ctx.textAlign = 'right';
  ctx.fillText(item.caption, canvas.width - 22, 56, 315);
}

function createChinCanvasTexture(item: MemoryItem, maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 112;
  drawChinCanvas(canvas, item);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = maxAnisotropy;
  texture.needsUpdate = true;
  return texture;
}

function createBackLinenTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 312;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    ctx.fillStyle = THEME.colors.polaroidBackLinen;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    ctx.fillStyle = 'rgba(255, 245, 225, 0.035)';
    for (let y = 0; y < canvas.height; y += 4) {
      ctx.fillRect(0, y, canvas.width, 1);
    }

    ctx.strokeStyle = 'rgba(216, 184, 122, 0.32)';
    ctx.lineWidth = 2;
    ctx.strokeRect(20, 22, canvas.width - 40, canvas.height - 44);

    ctx.fillStyle = 'rgba(220, 190, 130, 0.36)';
    ctx.font = '20px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('✦', canvas.width / 2, canvas.height / 2);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = maxAnisotropy;
  texture.needsUpdate = true;
  return texture;
}

/**
 * Soft-balanced custom shader material for Polaroid photo/paper planes:
 * - Always bound to a valid non-null sampler2D (safe on iOS Safari WebGL2 / Metal)
 * - Smoothly crossfades from warm parchment to photograph once decoded & GPU-uploaded
 * - Strictly capped linear output luminance (< 0.82) so Bloom NEVER overexposes photos
 */
function createBalancedPolaroidMaterial(
  map: THREE.Texture,
  hasInitialMap: boolean,
  baseColorHex: string,
  linearScale: number
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uMap: { value: map },
      uPhotoReveal: { value: hasInitialMap ? 1.0 : 0.0 },
      uColor: { value: new THREE.Color(baseColorHex) },
      uLinearScale: { value: linearScale },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vNormalView;
      void main() {
        vUv = uv;
        vNormalView = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uMap;
      uniform float uPhotoReveal;
      uniform vec3 uColor;
      uniform float uLinearScale;
      varying vec2 vUv;
      varying vec3 vNormalView;

      void main() {
        vec3 texRgb = texture2D(uMap, vUv).rgb;
        vec3 base = mix(uColor, texRgb, uPhotoReveal);

        float facing = clamp(abs(vNormalView.z), 0.0, 1.0);
        float softLight = mix(0.84, 1.0, facing);
        float paperGrad = mix(0.95, 1.03, vUv.y);

        vec3 col = base * softLight * paperGrad * uLinearScale;
        col = min(col, vec3(0.82));

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
}

export class PolaroidGallery {
  public readonly group = new THREE.Group();

  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly domElement: HTMLElement;
  private readonly stateMachine: StateMachine;
  private readonly callbacks: PolaroidFocusCallbacks;
  private readonly maxAnisotropy: number;

  private readonly records: PolaroidCardRecord[] = [];
  private readonly hitboxes: THREE.Mesh[] = [];
  private readonly raycaster = new THREE.Raycaster();
  private readonly pointerNdc = new THREE.Vector2();

  private readonly fallbackTexture: THREE.DataTexture;
  private readonly sharedPaperMat: THREE.ShaderMaterial;
  private readonly sharedEdgeMat: THREE.ShaderMaterial;
  private readonly sharedBackMat: THREE.ShaderMaterial;
  private readonly sharedBackTexture: THREE.CanvasTexture;
  private readonly sharedClipMat: THREE.MeshStandardMaterial;
  private readonly sharedMatBorderMat: THREE.MeshBasicMaterial;
  private readonly sharedHitboxMat: THREE.MeshBasicMaterial;
  private readonly photoMaterials: THREE.ShaderMaterial[] = [];

  // Staggered 1-texture-per-frame GPU upload queue prevents any multi-texture stutter frame
  private readonly pendingGpuUploads: Array<{ rec: PolaroidCardRecord; img: HTMLImageElement }> = [];
  private photosLoadStarted = false;
  private fullResPrefetchStarted = false;
  private disposed = false;

  private pointerDownPos = { x: 0, y: 0, time: 0 };
  private pointerTracking = false;

  private focusedRecord: PolaroidCardRecord | null = null;
  private isTransitioning = false;
  private igniteTimeline: gsap.core.Timeline | null = null;
  private activeFlightTween: gsap.core.Tween | null = null;

  constructor(
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera,
    renderer: THREE.WebGLRenderer,
    domElement: HTMLElement,
    stateMachine: StateMachine,
    studioEnvMap: THREE.Texture,
    callbacks: PolaroidFocusCallbacks
  ) {
    this.scene = scene;
    this.camera = camera;
    this.renderer = renderer;
    this.domElement = domElement;
    this.stateMachine = stateMachine;
    this.callbacks = callbacks;
    this.maxAnisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());

    this.fallbackTexture = createWarmFallbackTexture();

    this.sharedPaperMat = createBalancedPolaroidMaterial(
      this.fallbackTexture,
      false,
      THEME.colors.polaroidPaper,
      THEME.colors.polaroidPaperLinearScale
    );
    this.sharedEdgeMat = createBalancedPolaroidMaterial(
      this.fallbackTexture,
      false,
      '#B5ADA1',
      0.62
    );
    this.sharedBackTexture = createBackLinenTexture(this.maxAnisotropy);
    this.sharedBackMat = createBalancedPolaroidMaterial(
      this.sharedBackTexture,
      true,
      THEME.colors.polaroidBackLinen,
      0.56
    );
    this.sharedClipMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(THEME.colors.polaroidClipGold),
      metalness: 0.9,
      roughness: 0.22,
      envMap: studioEnvMap,
      envMapIntensity: 1.15,
    });
    this.sharedMatBorderMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color('#2B2621'),
    });
    this.sharedHitboxMat = new THREE.MeshBasicMaterial({
      colorWrite: false,
      depthWrite: false,
    });

    this.buildPolaroids();

    if (document.fonts && document.fonts.ready) {
      void document.fonts.ready.then(() => {
        if (this.disposed) return;
        for (const rec of this.records) {
          drawChinCanvas(rec.chinTexture.image as HTMLCanvasElement, rec.item);
          rec.chinTexture.needsUpdate = true;
          this.renderer.initTexture(rec.chinTexture);
        }
      });
    }

    this.domElement.addEventListener('pointerdown', this.handlePointerDown, { passive: true });
    this.domElement.addEventListener('pointerup', this.handlePointerUp, { passive: true });
    this.domElement.addEventListener('pointercancel', this.handlePointerCancel, { passive: true });
  }

  private buildPolaroids(): void {
    const {
      cardWidth,
      cardHeight,
      cardDepth,
      photoWidth,
      photoHeight,
      photoOffsetY,
      hitboxScale,
      envelopeOffset,
      swaySpeedMin,
      swaySpeedMax,
      tiers,
    } = THEME.polaroids;

    const cardGeom = new THREE.BoxGeometry(cardWidth, cardHeight, cardDepth);
    const boxMaterials = [
      this.sharedEdgeMat,
      this.sharedEdgeMat,
      this.sharedEdgeMat,
      this.sharedEdgeMat,
      this.sharedPaperMat,
      this.sharedBackMat,
    ];

    const matFrameGeom = new THREE.PlaneGeometry(photoWidth + 0.008, photoHeight + 0.008);
    const photoGeom = new THREE.PlaneGeometry(photoWidth, photoHeight);
    const chinGeom = new THREE.PlaneGeometry(cardWidth * 0.92, cardHeight * 0.175);
    const hitboxGeom = new THREE.BoxGeometry(
      cardWidth * hitboxScale,
      cardHeight * hitboxScale,
      0.09
    );

    const clipBodyGeom = new THREE.BoxGeometry(0.056, 0.042, 0.024);
    const clipLoopGeom = new THREE.TorusGeometry(0.018, 0.004, 6, 14);
    const threadGeom = new THREE.CylinderGeometry(0.0024, 0.0024, 0.17, 6);

    MEMORIES.forEach((item, index) => {
      const tierCfg = tiers[item.tier];
      const baseScale = tierCfg.scale;
      const yCenter = getTreeWorldY(tierCfg.heightRatio);
      const angleRad = (item.angleDeg * Math.PI) / 180;

      const anchorY = yCenter + cardHeight * 0.5 * baseScale;
      const anchorR = getTreeOuterEnvelopeRadius(anchorY) + envelopeOffset;

      const anchor = new THREE.Group();
      anchor.position.set(Math.cos(angleRad) * anchorR, anchorY, Math.sin(angleRad) * anchorR);
      anchor.rotation.y = Math.PI / 2 - angleRad;

      const pivot = new THREE.Group();
      pivot.rotation.x = -tierCfg.tiltRad;
      anchor.add(pivot);

      const clipGroup = new THREE.Group();
      const thread = new THREE.Mesh(threadGeom, this.sharedClipMat);
      thread.position.set(0, 0.09, -0.028);
      thread.rotation.x = 0.28;
      clipGroup.add(thread);

      const clipBody = new THREE.Mesh(clipBodyGeom, this.sharedClipMat);
      clipBody.position.set(0, -0.006, 0.002);
      clipGroup.add(clipBody);

      const clipLoop = new THREE.Mesh(clipLoopGeom, this.sharedClipMat);
      clipLoop.position.set(0, 0.02, 0.002);
      clipGroup.add(clipLoop);

      pivot.add(clipGroup);

      const cardGroup = new THREE.Group();
      cardGroup.position.set(0, -cardHeight * 0.5, 0);
      pivot.add(cardGroup);

      const paperMesh = new THREE.Mesh(cardGeom, boxMaterials);
      cardGroup.add(paperMesh);

      const matBorder = new THREE.Mesh(matFrameGeom, this.sharedMatBorderMat);
      matBorder.position.set(0, photoOffsetY, cardDepth * 0.5 + 0.0008);
      cardGroup.add(matBorder);

      // Warm parchment fallback tone until 384px WebP thumbnail finishes decoding & uploading
      const photoMat = createBalancedPolaroidMaterial(
        this.fallbackTexture,
        false,
        '#DDD5C7',
        THEME.colors.polaroidPhotoLinearScale
      );
      this.photoMaterials.push(photoMat);

      const photoMesh = new THREE.Mesh(photoGeom, photoMat);
      photoMesh.position.set(0, photoOffsetY, cardDepth * 0.5 + 0.0018);
      cardGroup.add(photoMesh);

      const chinTexture = createChinCanvasTexture(item, this.maxAnisotropy);
      const chinMat = createBalancedPolaroidMaterial(
        chinTexture,
        true,
        THEME.colors.polaroidPaper,
        THEME.colors.polaroidPaperLinearScale
      );
      this.photoMaterials.push(chinMat);

      const chinMesh = new THREE.Mesh(chinGeom, chinMat);
      chinMesh.position.set(0, -cardHeight * 0.372, cardDepth * 0.5 + 0.0014);
      cardGroup.add(chinMesh);

      const hitbox = new THREE.Mesh(hitboxGeom, this.sharedHitboxMat);
      hitbox.userData.memoryId = item.id;
      cardGroup.add(hitbox);
      this.hitboxes.push(hitbox);

      pivot.scale.setScalar(0.0001);
      pivot.visible = false;

      this.group.add(anchor);

      const swaySpeed =
        swaySpeedMin + ((index * 0.37) % 1) * (swaySpeedMax - swaySpeedMin);

      this.records.push({
        item,
        anchor,
        pivot,
        cardGroup,
        clipGroup,
        hitbox,
        heightNorm: tierCfg.heightRatio,
        baseTiltX: -tierCfg.tiltRad,
        baseScale,
        swayPhase: index * 1.13 + 0.4,
        swaySpeed,
        introSwingSign: index % 2 === 0 ? 1 : -1,
        entranceProgress: 0,
        photoMaterial: photoMat,
        photoTexture: null,
        chinTexture,
      });
    });
  }

  public prepareForShaderWarmup(): void {
    for (const rec of this.records) {
      rec.pivot.visible = true;
      rec.pivot.scale.setScalar(0.0001);
    }
  }

  public finishShaderWarmup(): void {
    for (const rec of this.records) {
      rec.pivot.visible = false;
      rec.pivot.scale.setScalar(0.0001);
      rec.entranceProgress = 0;
    }
  }

  /**
   * Loads crisp 384px WebP thumbnails (~287KB total) with automatic retries and queues
   * GPU uploads 1-per-frame so zero frame freeze occurs; then silently prefetches
   * full 1280px originals in low-concurrency pairs for instant Retina modal zoom.
   */
  public startLoadingPhotos(): void {
    if (this.photosLoadStarted || this.disposed) return;
    this.photosLoadStarted = true;

    const loadTasks = this.records.map(async (rec) => {
      const thumbUrl = rec.item.thumbSrc ?? rec.item.src;
      try {
        const img = await loadDecodedImageWithRetry(thumbUrl, 4);
        if (this.disposed) return;
        this.pendingGpuUploads.push({ rec, img });
      } catch {
        // Fallback to full src if thumbSrc ever failed
        if (thumbUrl !== rec.item.src) {
          try {
            const img = await loadDecodedImageWithRetry(rec.item.src, 3);
            if (!this.disposed) {
              this.pendingGpuUploads.push({ rec, img });
            }
          } catch {
            // Keep warm parchment placeholder safely
          }
        }
      }
    });

    void Promise.allSettled(loadTasks).then(() => {
      this.prefetchFullResOriginals();
    });
  }

  private prefetchFullResOriginals(): void {
    if (this.fullResPrefetchStarted || this.disposed) return;
    this.fullResPrefetchStarted = true;

    const queue = this.records.map((r) => r.item.src);
    const worker = async (): Promise<void> => {
      while (queue.length > 0 && !this.disposed) {
        const nextUrl = queue.shift();
        if (!nextUrl) break;
        await loadDecodedImageWithRetry(nextUrl, 2).catch(() => {});
      }
    };
    // Low concurrency (2) avoids hogging mobile bandwidth while warming browser cache
    void worker();
    void worker();
  }

  private flushOnePendingGpuUpload(): void {
    const next = this.pendingGpuUploads.shift();
    if (!next || this.disposed) return;

    const { rec, img } = next;
    const tex = new THREE.Texture(img);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = this.maxAnisotropy;
    tex.generateMipmaps = true;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.needsUpdate = true;

    // Upload this single 384px texture right now (< 1ms) so zero stall happens later
    this.renderer.initTexture(tex);

    rec.photoTexture?.dispose();
    rec.photoTexture = tex;
    rec.photoMaterial.uniforms.uMap.value = tex;
    gsap.to(rec.photoMaterial.uniforms.uPhotoReveal, {
      value: 1.0,
      duration: 0.35,
      ease: 'power2.out',
    });
  }

  public setImmediateRevealed(revealed: boolean): void {
    this.igniteTimeline?.kill();
    for (const rec of this.records) {
      rec.pivot.visible = revealed;
      rec.entranceProgress = revealed ? 1 : 0;
      rec.pivot.position.y = 0;
      rec.pivot.scale.setScalar(revealed ? rec.baseScale : 0.0001);
    }
  }

  /**
   * Silky damped bottom-to-top Polaroid entrance:
   * Drives a single scalar (entranceProgress: 0 -> 1) so GSAP and update(elapsed)
   * NEVER fight over pivot.rotation.z, seamlessly blending into gentle evening breeze sway.
   */
  public playIgnitePopIn(): void {
    this.igniteTimeline?.kill();
    const sorted = [...this.records].sort((a, b) => a.heightNorm - b.heightNorm);
    const tl = gsap.timeline();

    sorted.forEach((rec, i) => {
      const delay = 0.06 + i * 0.14;
      rec.pivot.visible = true;
      rec.entranceProgress = 0;
      rec.pivot.scale.setScalar(0.0001);
      rec.pivot.position.y = 0.14;

      tl.to(
        rec,
        {
          entranceProgress: 1,
          duration: 0.88,
          ease: 'power3.out',
        },
        delay
      );
    });

    this.igniteTimeline = tl;
  }

  public focusById(id: number): boolean {
    if (this.isTransitioning || !this.stateMachine.is('EXPLORING')) return false;
    const record = this.records.find((r) => r.item.id === id);
    if (!record || !record.pivot.visible) return false;
    this.flyToCamera(record);
    return true;
  }

  public setFocusedMeshHidden(hidden: boolean): void {
    if (!this.focusedRecord) return;
    this.focusedRecord.pivot.visible = !hidden;
  }

  public returnFocusedCard(): void {
    if (!this.focusedRecord || this.isTransitioning) return;
    const rec = this.focusedRecord;
    this.isTransitioning = true;
    rec.pivot.visible = true;
    rec.clipGroup.visible = true;

    rec.anchor.updateMatrixWorld(true);
    const targetPos = new THREE.Vector3();
    const targetQuat = new THREE.Quaternion();
    const targetEuler = new THREE.Euler(rec.baseTiltX, 0, 0, 'XYZ');
    const localQuat = new THREE.Quaternion().setFromEuler(targetEuler);

    rec.anchor.getWorldPosition(targetPos);
    rec.anchor.getWorldQuaternion(targetQuat);
    targetQuat.multiply(localQuat);

    const startPos = rec.pivot.position.clone();
    const startQuat = rec.pivot.quaternion.clone();
    const startScale = rec.pivot.scale.x;

    const midOutward = new THREE.Vector3().addVectors(startPos, targetPos).multiplyScalar(0.5);
    const camRight = new THREE.Vector3(1, 0, 0).applyQuaternion(this.camera.quaternion);
    midOutward.addScaledVector(camRight, 0.14);

    const state = { t: 0 };
    this.activeFlightTween?.kill();
    this.activeFlightTween = gsap.to(state, {
      t: 1,
      duration: THEME.polaroids.returnDurationSec,
      ease: 'power3.inOut',
      onUpdate: () => {
        const u = state.t;
        const oneMinus = 1 - u;
        rec.pivot.position.set(
          oneMinus * oneMinus * startPos.x +
            2 * oneMinus * u * midOutward.x +
            u * u * targetPos.x,
          oneMinus * oneMinus * startPos.y +
            2 * oneMinus * u * midOutward.y +
            u * u * targetPos.y,
          oneMinus * oneMinus * startPos.z +
            2 * oneMinus * u * midOutward.z +
            u * u * targetPos.z
        );
        rec.pivot.quaternion.slerpQuaternions(startQuat, targetQuat, u);
        const s = THREE.MathUtils.lerp(startScale, rec.baseScale, u);
        rec.pivot.scale.setScalar(s);
      },
      onComplete: () => {
        rec.anchor.attach(rec.pivot);
        rec.pivot.position.set(0, 0, 0);
        rec.pivot.rotation.set(rec.baseTiltX, 0, 0);
        rec.pivot.scale.setScalar(rec.baseScale);
        rec.entranceProgress = 1;
        rec.clipGroup.visible = true;
        this.focusedRecord = null;
        this.isTransitioning = false;
        this.callbacks.onReturnComplete();
      },
    });
  }

  private flyToCamera(rec: PolaroidCardRecord): void {
    this.isTransitioning = true;
    this.focusedRecord = rec;
    this.stateMachine.markFirstInteraction();
    this.stateMachine.transition('PHOTO_FOCUSED');
    this.callbacks.onFlyStart(rec.item);

    this.scene.attach(rec.pivot);
    rec.clipGroup.visible = false;

    const startPos = rec.pivot.position.clone();
    const startQuat = rec.pivot.quaternion.clone();
    const startScale = rec.pivot.scale.x;

    const viewW = window.innerWidth || 390;
    const viewH = window.innerHeight || 844;
    const modalCssWidth = Math.min(viewW * 0.78, 336);
    const focusDist = 2.45;
    const fovRad = THREE.MathUtils.degToRad(this.camera.fov);
    const visH = 2 * focusDist * Math.tan(fovRad * 0.5);
    const worldPerPx = visH / viewH;

    const targetWorldCardWidth = modalCssWidth * worldPerPx;
    const targetScale = targetWorldCardWidth / THEME.polaroids.cardWidth;

    const centerShiftY = 0.025 * visH;
    const pivotYLocal = centerShiftY + THEME.polaroids.cardHeight * 0.5 * targetScale;

    this.camera.updateMatrixWorld(true);
    const targetPos = new THREE.Vector3(0, pivotYLocal, -focusDist).applyMatrix4(
      this.camera.matrixWorld
    );
    const targetQuat = this.camera.quaternion.clone();

    const camDir = new THREE.Vector3(0, 0, -1).applyQuaternion(this.camera.quaternion);
    const camUp = new THREE.Vector3(0, 1, 0).applyQuaternion(this.camera.quaternion);
    const midPos = new THREE.Vector3()
      .addVectors(startPos, targetPos)
      .multiplyScalar(0.5)
      .addScaledVector(camUp, 0.22)
      .addScaledVector(camDir, -0.32);

    const state = { t: 0 };
    this.activeFlightTween?.kill();
    this.activeFlightTween = gsap.to(state, {
      t: 1,
      duration: THEME.polaroids.flyDurationSec,
      ease: 'power3.out',
      onUpdate: () => {
        const u = state.t;
        const oneMinus = 1 - u;
        rec.pivot.position.set(
          oneMinus * oneMinus * startPos.x + 2 * oneMinus * u * midPos.x + u * u * targetPos.x,
          oneMinus * oneMinus * startPos.y + 2 * oneMinus * u * midPos.y + u * u * targetPos.y,
          oneMinus * oneMinus * startPos.z + 2 * oneMinus * u * midPos.z + u * u * targetPos.z
        );
        rec.pivot.quaternion.slerpQuaternions(startQuat, targetQuat, u);
        const s = THREE.MathUtils.lerp(startScale, targetScale, u);
        rec.pivot.scale.setScalar(s);
      },
      onComplete: () => {
        rec.pivot.position.copy(targetPos);
        rec.pivot.quaternion.copy(targetQuat);
        rec.pivot.scale.setScalar(targetScale);
        this.isTransitioning = false;
        this.callbacks.onFlyArrived(rec.item);
      },
    });
  }

  private readonly handlePointerDown = (e: PointerEvent): void => {
    if (!this.stateMachine.is('EXPLORING') || this.isTransitioning) return;
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    this.pointerTracking = true;
    this.pointerDownPos = {
      x: e.clientX,
      y: e.clientY,
      time: performance.now(),
    };
  };

  private readonly handlePointerUp = (e: PointerEvent): void => {
    if (!this.pointerTracking) return;
    this.pointerTracking = false;

    if (!this.stateMachine.is('EXPLORING') || this.isTransitioning) return;

    const dx = e.clientX - this.pointerDownPos.x;
    const dy = e.clientY - this.pointerDownPos.y;
    const dist = Math.hypot(dx, dy);
    const elapsedMs = performance.now() - this.pointerDownPos.time;

    if (
      dist >= THEME.polaroids.clickMaxDistancePx ||
      elapsedMs >= THEME.polaroids.clickMaxDurationMs
    ) {
      return;
    }

    const rect = this.domElement.getBoundingClientRect();
    this.pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

    this.raycaster.setFromCamera(this.pointerNdc, this.camera);
    const hits = this.raycaster.intersectObjects(this.hitboxes, false);
    if (hits.length === 0) return;

    const hitId = hits[0].object.userData.memoryId as number | undefined;
    if (typeof hitId === 'number') {
      this.focusById(hitId);
    }
  };

  private readonly handlePointerCancel = (): void => {
    this.pointerTracking = false;
  };

  public update(elapsed: number): void {
    // Upload at most 1 decoded 384px thumbnail per frame to guarantee zero GPU hitch
    if (this.pendingGpuUploads.length > 0) {
      this.flushOnePendingGpuUpload();
    }

    const swayMax = THEME.polaroids.swayMaxRad;
    for (const rec of this.records) {
      if (!rec.pivot.visible || rec === this.focusedRecord) continue;

      const p = rec.entranceProgress;
      const rem = 1 - p;

      // Single unified transform driver: zero jitter between entrance glide and evening breeze
      rec.pivot.scale.setScalar(Math.max(0.0001, rec.baseScale * p));
      rec.pivot.position.y = rem * rem * 0.14;

      const breeze = Math.sin(elapsed * rec.swaySpeed + rec.swayPhase) * swayMax;
      const dampedIntroSwing = rem * rem * rec.introSwingSign * 0.13;
      rec.pivot.rotation.z = breeze * p + dampedIntroSwing;
    }
  }

  public dispose(): void {
    this.disposed = true;
    this.pendingGpuUploads.length = 0;
    this.igniteTimeline?.kill();
    this.activeFlightTween?.kill();
    this.domElement.removeEventListener('pointerdown', this.handlePointerDown);
    this.domElement.removeEventListener('pointerup', this.handlePointerUp);
    this.domElement.removeEventListener('pointercancel', this.handlePointerCancel);

    this.fallbackTexture.dispose();
    this.sharedPaperMat.dispose();
    this.sharedEdgeMat.dispose();
    this.sharedBackMat.dispose();
    this.sharedBackTexture.dispose();
    this.sharedClipMat.dispose();
    this.sharedMatBorderMat.dispose();
    this.sharedHitboxMat.dispose();
    for (const m of this.photoMaterials) {
      m.dispose();
    }
    for (const rec of this.records) {
      rec.photoTexture?.dispose();
      rec.chinTexture.dispose();
    }
  }
}
