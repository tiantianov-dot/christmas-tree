import './styles/main.css';
import * as THREE from 'three';
import gsap from 'gsap';
import { THEME } from './config/theme';
import { Engine } from './core/Engine';
import { StateMachine } from './core/StateMachine';
import { Controls } from './core/Controls';
import { Background } from './scene/Background';
import { FirTree } from './scene/FirTree';
import { RibbonParticles } from './scene/RibbonParticles';
import { TopStar } from './scene/TopStar';
import { Ornaments } from './scene/Ornaments';
import { PolaroidGallery } from './scene/PolaroidGallery';
import { AudioManager } from './audio/AudioManager';
import { OverlayUI } from './ui/OverlayUI';
import { PhotoModal } from './ui/PhotoModal';

class ChristmasTreeApp {
  private readonly engine: Engine;
  private readonly stateMachine: StateMachine;
  private readonly controls: Controls;
  private readonly background: Background;
  private readonly firTree: FirTree;
  private readonly ribbon: RibbonParticles;
  private readonly topStar: TopStar;
  private readonly ornaments: Ornaments;
  private readonly polaroids: PolaroidGallery;
  private readonly audio: AudioManager;
  private readonly overlay: OverlayUI;
  private readonly modal: PhotoModal;

  private readonly animState = {
    assemble: 0,
    revealHeight: -0.15,
    ripple: 0,
    partyMode: 0,
    bgReveal: 0,
  };

  private masterTimeline: gsap.core.Timeline | null = null;
  private partyTween: gsap.core.Tween | null = null;
  private ambientLight: THREE.AmbientLight;
  private keyLight: THREE.DirectionalLight;
  private rimLight: THREE.DirectionalLight;

  constructor() {
    const canvas = document.getElementById('scene-canvas') as HTMLCanvasElement;
    const overlayRoot = document.getElementById('overlay-root') as HTMLElement;
    const modalRoot = document.getElementById('modal-root') as HTMLElement;

    this.stateMachine = new StateMachine();
    this.engine = new Engine(canvas);
    this.controls = new Controls(this.engine.camera, canvas, this.stateMachine);

    // Subtle balanced studio lights for metallic ornament clips and ornaments
    this.ambientLight = new THREE.AmbientLight('#8CA4C4', 0.45);
    this.keyLight = new THREE.DirectionalLight('#FFE4B8', 1.05);
    this.keyLight.position.set(4.5, 6.5, 5.5);
    this.rimLight = new THREE.DirectionalLight('#4B6B99', 0.55);
    this.rimLight.position.set(-5.0, 3.0, -5.0);
    this.engine.scene.add(this.ambientLight, this.keyLight, this.rimLight);

    const pr = this.engine.renderer.getPixelRatio();
    this.background = new Background(pr);
    this.firTree = new FirTree(pr);
    this.ribbon = new RibbonParticles(pr);
    this.topStar = new TopStar();
    this.ornaments = new Ornaments(this.engine.renderer);

    this.modal = new PhotoModal(modalRoot, {
      onRequestClose: () => {
        this.modal.hide();
        this.polaroids.returnFocusedCard();
      },
      onShown: () => {
        this.polaroids.setFocusedMeshHidden(true);
      },
    });

    this.polaroids = new PolaroidGallery(
      this.engine.scene,
      this.engine.camera,
      this.engine.renderer,
      canvas,
      this.stateMachine,
      this.ornaments.studioEnvMap,
      {
        onFlyStart: (item) => {
          this.controls.setUnlocked(false);
          this.modal.prepareBackdrop(item);
        },
        onFlyArrived: () => {
          this.modal.revealOverCard();
        },
        onReturnComplete: () => {
          this.stateMachine.transition('EXPLORING');
          this.controls.setUnlocked(true);
        },
      }
    );

    // Keep GSAP choreography strictly synced to real audio timestamps (shaders & textures are pre-warmed during IDLE)
    gsap.ticker.lagSmoothing(0);

    this.engine.scene.add(
      this.background.group,
      this.firTree.group,
      this.ribbon.group,
      this.topStar.group,
      this.ornaments.group,
      this.polaroids.group
    );

    // Pre-compile all WebGL2 shaders (PBR PMREM ornaments + Polaroids + tree) during IDLE
    // so zero synchronous Metal/GLSL compile hitch happens at t = 7.5s
    this.engine.warmUpGPU(
      () => {
        this.ornaments.prepareForShaderWarmup();
        this.polaroids.prepareForShaderWarmup();
      },
      () => {
        this.ornaments.finishShaderWarmup();
        this.polaroids.finishShaderWarmup();
      }
    );

    this.audio = new AudioManager(this.stateMachine, (muted) => {
      this.overlay.setMuted(muted);
    });

    this.overlay = new OverlayUI(overlayRoot, {
      onStartTap: () => {
        // Synchronous audio playback call inside the user tap stack
        this.audio.unlockAndPlaySync();
        this.polaroids.startLoadingPhotos();
        this.beginFourActSequence();
      },
      onToggleMute: () => {
        this.audio.toggleMute();
      },
    });

    this.bindStateEvents();
    this.bindLifecycleEvents();

    // Start in Act 1: IDLE
    this.overlay.setState('IDLE');
    this.engine.start(this.onFrame);

    // Begin loading tiny 384px thumbnails (~287KB total) right after first frame paints,
    // and warm-buffer BGM right after fonts finish so every Polaroid is 100% GPU-ready before IGNITING
    requestAnimationFrame(() => {
      window.setTimeout(() => this.polaroids.startLoadingPhotos(), 120);
    });
    if (document.fonts && document.fonts.ready) {
      void document.fonts.ready.then(() => this.audio.warmPreload());
    } else {
      window.setTimeout(() => this.audio.warmPreload(), 500);
    }
  }

  private bindStateEvents(): void {
    this.stateMachine.on('stateChange', ({ to }) => {
      this.overlay.setState(to);
      if (to === 'EXPLORING') {
        this.controls.setUnlocked(true);
      } else {
        this.controls.setUnlocked(false);
      }
    });

    this.stateMachine.on('firstInteraction', () => {
      this.overlay.dismissGestureHintPermanently();
    });

    this.stateMachine.on('partyMode', ({ active }) => {
      this.partyTween?.kill();
      this.partyTween = gsap.to(this.animState, {
        partyMode: active ? 1 : 0,
        duration: 1.6,
        ease: 'power2.inOut',
        onUpdate: () => {
          const p = this.animState.partyMode;
          this.ribbon.setPartyMode(p);
          this.firTree.setPartyMode(p);
          this.topStar.setPartyMode(p);
          this.background.setPartyMode(p);
          this.engine.bloomPass.strength =
            THEME.bloom.strength + p * THEME.bloom.partyStrengthBoost;
        },
      });
    });
  }

  /**
   * Act 2 (0-7.5s ASSEMBLING) -> Act 3 (7.5-9.5s IGNITING) -> Act 4 (9.5s+ EXPLORING)
   */
  private beginFourActSequence(): void {
    if (!this.stateMachine.transition('ASSEMBLING')) return;

    this.masterTimeline?.kill();
    const assembleDur = THEME.timeline.assembleDurationSec;
    const igniteDur = THEME.timeline.igniteDurationSec;

    const tl = gsap.timeline();

    // Instant tap shockwave ripple through the drifting stardust
    tl.to(
      this.animState,
      {
        ripple: 1,
        duration: 1.35,
        ease: 'power2.out',
        onUpdate: () => this.ribbon.setRippleProgress(this.animState.ripple),
      },
      0
    );

    // 0.0s - 7.5s: Stardust spirals into golden champagne ribbon
    tl.to(
      this.animState,
      {
        assemble: 1,
        duration: assembleDur,
        ease: 'power1.inOut',
        onUpdate: () => this.ribbon.setAssembleProgress(this.animState.assemble),
      },
      0
    );

    // 0.45s - 7.35s: Dark Nordmann fir boughs unfurl bottom-to-top right behind the rising gold light
    tl.to(
      this.animState,
      {
        revealHeight: 1.15,
        duration: assembleDur - 0.55,
        ease: 'power1.inOut',
        onUpdate: () => this.firTree.setRevealHeight(this.animState.revealHeight),
      },
      0.45
    );

    // Warm ground glow & midnight aura softly illuminate as the tree grows
    tl.to(
      this.animState,
      {
        bgReveal: 1,
        duration: assembleDur * 0.85,
        ease: 'power1.out',
        onUpdate: () => this.background.setReveal(this.animState.bgReveal),
      },
      0.6
    );

    // Subtle majestic slow camera rotation during assembly
    const startAzimuth = this.controls.getAzimuthAngle();
    const rotProxy = { angle: startAzimuth };
    tl.to(
      rotProxy,
      {
        angle: startAzimuth + Math.PI * 0.42,
        duration: assembleDur + igniteDur,
        ease: 'power1.inOut',
        onUpdate: () => this.controls.setAzimuthAngle(rotProxy.angle),
      },
      0
    );

    // Begin blooming metallic ornaments softly as the upper ribbon completes (~6.85s)
    tl.add(() => {
      this.ornaments.playIgnitePopIn();
    }, assembleDur - 0.65);

    // ~7.5s: Act 3 IGNITING — Top star bursts alight, 8 Polaroids glide smoothly onto boughs
    tl.add(() => {
      this.stateMachine.transition('IGNITING');
      this.topStar.playIgniteBurst();
      this.polaroids.playIgnitePopIn();
    }, assembleDur);

    // ~9.5s: Act 4 EXPLORING — Unlock full 360° horizontal exploration & photo tapping
    tl.add(() => {
      this.stateMachine.transition('EXPLORING');
    }, assembleDur + igniteDur);

    this.masterTimeline = tl;
  }

  private bindLifecycleEvents(): void {
    document.addEventListener('visibilitychange', this.handleVisibilityChange);
    window.addEventListener('resize', this.handleResizePixelRatio, { passive: true });
    window.addEventListener('beforeunload', this.handleBeforeUnload);
  }

  private readonly handleVisibilityChange = (): void => {
    const hidden = document.hidden;
    this.audio.handleVisibilityChange(hidden);
    if (hidden) {
      this.engine.pause();
    } else {
      this.engine.resume();
    }
  };

  private readonly handleResizePixelRatio = (): void => {
    const pr = this.engine.renderer.getPixelRatio();
    this.background.setPixelRatio(pr);
    this.firTree.setPixelRatio(pr);
    this.ribbon.setPixelRatio(pr);
  };

  private readonly handleBeforeUnload = (): void => {
    this.dispose();
  };

  private readonly onFrame = (_delta: number, elapsed: number): void => {
    const { beatEnergy } = this.audio.update();
    if (this.animState.partyMode > 0.01) {
      this.ribbon.setBeatEnergy(beatEnergy);
      this.firTree.setBeatEnergy(beatEnergy);
      this.topStar.setBeatEnergy(beatEnergy);
    }

    this.controls.update();
    this.background.update(elapsed);
    this.firTree.update(elapsed);
    this.ribbon.update(elapsed);
    this.topStar.update(elapsed);
    this.ornaments.update(elapsed);
    this.polaroids.update(elapsed);
  };

  public dispose(): void {
    document.removeEventListener('visibilitychange', this.handleVisibilityChange);
    window.removeEventListener('resize', this.handleResizePixelRatio);
    window.removeEventListener('beforeunload', this.handleBeforeUnload);

    this.masterTimeline?.kill();
    this.partyTween?.kill();
    this.audio.dispose();
    this.overlay.dispose();
    this.modal.dispose();
    this.polaroids.dispose();
    this.ornaments.dispose();
    this.topStar.dispose();
    this.ribbon.dispose();
    this.firTree.dispose();
    this.background.dispose();
    this.controls.dispose();
    this.engine.dispose();
  }
}

new ChristmasTreeApp();
