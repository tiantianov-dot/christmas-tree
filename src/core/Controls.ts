import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { THEME } from '../config/theme';
import type { StateMachine } from './StateMachine';

export class Controls {
  public readonly orbit: OrbitControls;
  private readonly domElement: HTMLElement;
  private readonly stateMachine: StateMachine;
  private resumeTimer: number | null = null;
  private isUserDragging = false;
  private dragStartX = 0;
  private dragStartY = 0;
  private unlocked = false;

  constructor(camera: THREE.PerspectiveCamera, domElement: HTMLElement, stateMachine: StateMachine) {
    this.domElement = domElement;
    this.stateMachine = stateMachine;

    this.orbit = new OrbitControls(camera, domElement);
    this.orbit.target.set(0, THEME.camera.targetY, 0);

    // Strictly lock zoom, pan, and vertical polar angle to guarantee poster framing
    this.orbit.enableZoom = THEME.controls.enableZoom;
    this.orbit.enablePan = THEME.controls.enablePan;
    this.orbit.minPolarAngle = THEME.camera.polarAngle;
    this.orbit.maxPolarAngle = THEME.camera.polarAngle;

    this.orbit.enableDamping = THEME.controls.enableDamping;
    this.orbit.dampingFactor = THEME.controls.dampingFactor;
    this.orbit.rotateSpeed = THEME.controls.rotateSpeed;
    this.orbit.autoRotate = false;
    this.orbit.autoRotateSpeed = THEME.controls.autoRotateSpeed;
    this.orbit.enabled = false;

    // Prevent two-finger touch gestures from fighting the locked rig
    this.orbit.touches = {
      ONE: THREE.TOUCH.ROTATE,
      TWO: THREE.TOUCH.ROTATE,
    };

    this.orbit.addEventListener('start', this.handleControlStart);
    this.orbit.addEventListener('end', this.handleControlEnd);
    this.domElement.addEventListener('pointerdown', this.handlePointerDown, { passive: true });
    this.domElement.addEventListener('pointermove', this.handlePointerMove, { passive: true });

    this.orbit.update();
  }

  public setUnlocked(enabled: boolean): void {
    this.unlocked = enabled;
    this.orbit.enabled = enabled;
    this.clearResumeTimer();

    if (enabled) {
      this.orbit.autoRotate = true;
    } else {
      this.orbit.autoRotate = false;
      this.isUserDragging = false;
    }
  }

  public setAutoRotate(active: boolean): void {
    if (!this.unlocked) {
      this.orbit.autoRotate = false;
      return;
    }
    this.orbit.autoRotate = active;
  }

  public setAzimuthAngle(angleRad: number): void {
    const offset = this.orbit.object.position.clone().sub(this.orbit.target);
    const radius = offset.length();
    const phi = THEME.camera.polarAngle;
    const sinPhi = Math.sin(phi);
    this.orbit.object.position.set(
      this.orbit.target.x + radius * sinPhi * Math.sin(angleRad),
      this.orbit.target.y + radius * Math.cos(phi),
      this.orbit.target.z + radius * sinPhi * Math.cos(angleRad)
    );
    this.orbit.update();
  }

  public getAzimuthAngle(): number {
    return this.orbit.getAzimuthalAngle();
  }

  public update(): void {
    this.orbit.update();
  }

  private readonly handlePointerDown = (e: PointerEvent): void => {
    if (!this.unlocked) return;
    this.dragStartX = e.clientX;
    this.dragStartY = e.clientY;
  };

  private readonly handlePointerMove = (e: PointerEvent): void => {
    if (!this.unlocked || !this.isUserDragging) return;
    const dx = e.clientX - this.dragStartX;
    const dy = e.clientY - this.dragStartY;
    if (dx * dx + dy * dy >= 100) {
      this.stateMachine.markFirstInteraction();
    }
  };

  private readonly handleControlStart = (): void => {
    if (!this.unlocked) return;
    this.isUserDragging = true;
    this.orbit.autoRotate = false;
    this.clearResumeTimer();
  };

  private readonly handleControlEnd = (): void => {
    if (!this.unlocked) return;
    this.isUserDragging = false;
    this.clearResumeTimer();
    this.resumeTimer = window.setTimeout(() => {
      if (this.unlocked && !this.isUserDragging && this.stateMachine.is('EXPLORING')) {
        this.orbit.autoRotate = true;
      }
    }, THEME.controls.resumeDelayMs);
  };

  private clearResumeTimer(): void {
    if (this.resumeTimer !== null) {
      window.clearTimeout(this.resumeTimer);
      this.resumeTimer = null;
    }
  }

  public dispose(): void {
    this.clearResumeTimer();
    this.orbit.removeEventListener('start', this.handleControlStart);
    this.orbit.removeEventListener('end', this.handleControlEnd);
    this.domElement.removeEventListener('pointerdown', this.handlePointerDown);
    this.domElement.removeEventListener('pointermove', this.handlePointerMove);
    this.orbit.dispose();
  }
}
