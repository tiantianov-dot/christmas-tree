import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { THEME } from '../config/theme';

export type FrameCallback = (delta: number, elapsed: number) => void;

export class Engine {
  public readonly canvas: HTMLCanvasElement;
  public readonly renderer: THREE.WebGLRenderer;
  public readonly scene: THREE.Scene;
  public readonly camera: THREE.PerspectiveCamera;
  public readonly composer: EffectComposer;
  public readonly bloomPass: UnrealBloomPass;

  private readonly renderTarget: THREE.WebGLRenderTarget;
  private rafId: number | null = null;
  private lastTimestamp = 0;
  private elapsed = 0;
  private paused = false;
  private frameCallback: FrameCallback | null = null;
  private readonly resizeObserver: ResizeObserver;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
      stencil: false,
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, THEME.renderer.maxPixelRatio));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = THEME.renderer.toneMappingExposure;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(THEME.colors.bgEdge);

    const width = window.innerWidth || 390;
    const height = window.innerHeight || 844;
    this.camera = new THREE.PerspectiveCamera(
      THEME.camera.fov,
      width / Math.max(height, 1),
      THEME.camera.near,
      THEME.camera.far
    );
    this.positionCameraForViewport(width, height);

    // HalfFloat HDR render target preserves > 1.0 luminance for high-threshold selective bloom
    const pr = this.renderer.getPixelRatio();
    this.renderTarget = new THREE.WebGLRenderTarget(
      Math.max(1, Math.floor(width * pr)),
      Math.max(1, Math.floor(height * pr)),
      {
        type: THREE.HalfFloatType,
        format: THREE.RGBAFormat,
        samples: THEME.renderer.msaaSamples,
      }
    );

    this.composer = new EffectComposer(this.renderer, this.renderTarget);
    const renderPass = new RenderPass(this.scene, this.camera);
    this.composer.addPass(renderPass);

    // UnrealBloomPass internally halves the passed resolution to 0.5x canvas pixel size
    const bloomInputRes = new THREE.Vector2(
      Math.max(1, Math.floor(width * pr)),
      Math.max(1, Math.floor(height * pr))
    );
    this.bloomPass = new UnrealBloomPass(
      bloomInputRes,
      THEME.bloom.strength,
      THEME.bloom.radius,
      THEME.bloom.threshold
    );
    this.composer.addPass(this.bloomPass);

    const outputPass = new OutputPass();
    this.composer.addPass(outputPass);

    this.resize(width, height);

    this.resizeObserver = new ResizeObserver(() => {
      this.resize(window.innerWidth, window.innerHeight);
    });
    this.resizeObserver.observe(document.documentElement);
    window.addEventListener('resize', this.handleWindowResize, { passive: true });
    window.addEventListener('orientationchange', this.handleWindowResize, { passive: true });
  }

  public getOptimalCameraDistance(width: number, height: number): number {
    const aspect = width / Math.max(height, 1);
    if (aspect < THEME.camera.minReferenceAspect) {
      return THEME.camera.baseDistance * (THEME.camera.minReferenceAspect / Math.max(aspect, 0.34));
    }
    return THEME.camera.baseDistance;
  }

  private positionCameraForViewport(width: number, height: number): void {
    const dist = this.getOptimalCameraDistance(width, height);
    const phi = THEME.camera.polarAngle;
    const theta = THEME.camera.initialAzimuth;
    const sinPhi = Math.sin(phi);
    this.camera.position.set(
      dist * sinPhi * Math.sin(theta),
      THEME.camera.targetY + dist * Math.cos(phi),
      dist * sinPhi * Math.cos(theta)
    );
    this.camera.lookAt(0, THEME.camera.targetY, 0);
  }

  private readonly handleWindowResize = (): void => {
    this.resize(window.innerWidth, window.innerHeight);
  };

  public resize(width: number, height: number): void {
    const w = Math.max(1, Math.floor(width));
    const h = Math.max(1, Math.floor(height));
    const pr = Math.min(window.devicePixelRatio || 1, THEME.renderer.maxPixelRatio);

    this.renderer.setPixelRatio(pr);
    this.renderer.setSize(w, h, false);

    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();

    // Maintain fixed polar angle and adjust radial distance seamlessly for narrow portrait viewports
    const target = new THREE.Vector3(0, THEME.camera.targetY, 0);
    const offset = this.camera.position.clone().sub(target);
    const desiredDist = this.getOptimalCameraDistance(w, h);
    if (offset.lengthSq() > 0.0001) {
      offset.setLength(desiredDist);
      this.camera.position.copy(target).add(offset);
    }

    this.composer.setPixelRatio(pr);
    // EffectComposer invokes bloomPass.setSize(w * pr, h * pr), where UnrealBloomPass
    // internally allocates bright + mip0 buffers at exact 0.5x canvas pixel resolution.
    this.composer.setSize(w, h);
  }

  /**
   * Pre-compiles all scene shader programs once during IDLE so no synchronous
   * Metal/GLSL compile freeze occurs when Ornaments & Polaroids appear in IGNITING.
   */
  public warmUpGPU(beforeCompile: () => void, afterCompile: () => void): void {
    beforeCompile();
    this.renderer.compile(this.scene, this.camera);
    afterCompile();
  }

  public start(callback: FrameCallback): void {
    this.frameCallback = callback;
    this.paused = false;
    this.lastTimestamp = performance.now();
    this.scheduleNextFrame();
  }

  public pause(): void {
    this.paused = true;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  public resume(): void {
    if (!this.paused) return;
    this.paused = false;
    this.lastTimestamp = performance.now();
    this.scheduleNextFrame();
  }

  private scheduleNextFrame(): void {
    if (this.paused || this.rafId !== null) return;
    this.rafId = requestAnimationFrame(this.tick);
  }

  private readonly tick = (now: number): void => {
    this.rafId = null;
    if (this.paused) return;

    const delta = Math.min(0.05, Math.max(0.001, (now - this.lastTimestamp) / 1000));
    this.lastTimestamp = now;
    this.elapsed += delta;

    this.frameCallback?.(delta, this.elapsed);
    this.composer.render();

    this.scheduleNextFrame();
  };

  public renderOnce(): void {
    this.composer.render();
  }

  public dispose(): void {
    this.pause();
    this.resizeObserver.disconnect();
    window.removeEventListener('resize', this.handleWindowResize);
    window.removeEventListener('orientationchange', this.handleWindowResize);
    this.renderTarget.dispose();
    this.composer.dispose();
    this.renderer.dispose();
  }
}
