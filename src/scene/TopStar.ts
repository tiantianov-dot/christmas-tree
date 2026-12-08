import * as THREE from 'three';
import gsap from 'gsap';
import { THEME } from '../config/theme';

export class TopStar {
  public readonly group = new THREE.Group();
  private readonly mesh: THREE.Mesh;
  private readonly material: THREE.ShaderMaterial;
  private igniteTween: gsap.core.Timeline | null = null;

  constructor() {
    this.group.position.set(0, THEME.tree.topY + THEME.star.offsetAboveTree, 0);

    const geom = new THREE.PlaneGeometry(1, 1);

    this.material = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false, // HDR pass-through for clean selective bloom
      uniforms: {
        uTime: { value: 0 },
        uIntensity: { value: 0 },
        uBurstRing: { value: 0 },
        uScale: { value: THEME.star.baseScale },
        uPartyMode: { value: 0 },
        uBeatEnergy: { value: 0 },
        uCoreColor: { value: new THREE.Color(THEME.colors.starCore) },
        uRayColor: { value: new THREE.Color(THEME.colors.starRay) },
        uHaloColor: { value: new THREE.Color(THEME.colors.starHalo) },
        uHdrGain: { value: THEME.star.hdrGain },
      },
      vertexShader: /* glsl */ `
        uniform float uScale;
        uniform float uTime;
        uniform float uPartyMode;
        uniform float uBeatEnergy;
        varying vec2 vUv;

        void main() {
          vUv = uv;

          // Subtle dual-harmonic breathing scale
          float breath = 1.0 + 0.055 * sin(uTime * 1.9) + 0.025 * sin(uTime * 3.3 + 0.8);
          float partyBoost = 1.0 + uPartyMode * (0.08 + uBeatEnergy * 0.14);
          float finalScale = uScale * breath * partyBoost;

          // View-aligned 2D billboard directly in camera space (no gimbal roll)
          vec4 mvCenter = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0);
          mvCenter.xy += position.xy * finalScale;
          gl_Position = projectionMatrix * mvCenter;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform float uIntensity;
        uniform float uBurstRing;
        uniform float uPartyMode;
        uniform float uBeatEnergy;
        uniform vec3 uCoreColor;
        uniform vec3 uRayColor;
        uniform vec3 uHaloColor;
        uniform float uHdrGain;

        varying vec2 vUv;

        void main() {
          if (uIntensity < 0.002) discard;

          vec2 p = (vUv - 0.5) * 2.0;
          float r = length(p);
          if (r > 1.0) discard;

          // 1. Crisp diamond-cut champagne-white core (no blobby white ball)
          float core = exp(-r * r * 125.0);
          float innerGlow = exp(-r * r * 24.0) * 0.44;
          float outerCorona = exp(-r * r * 4.2) * 0.16;

          // 2. Slender aristocratic 4-point cross diffraction spikes
          float ax = abs(p.x);
          float ay = abs(p.y);
          float vSpike = exp(-ax * 58.0) * exp(-ay * 1.85) * smoothstep(0.98, 0.08, ay);
          float hSpike = exp(-ay * 62.0) * exp(-ax * 2.45) * smoothstep(0.88, 0.06, ax);

          // 3. Delicate 45-degree diamond micro-rays
          vec2 d = vec2(p.x + p.y, p.x - p.y) * 0.70710678;
          float diag1 = exp(-abs(d.x) * 72.0) * exp(-abs(d.y) * 4.8) * smoothstep(0.58, 0.04, abs(d.y));
          float diag2 = exp(-abs(d.y) * 72.0) * exp(-abs(d.x) * 4.8) * smoothstep(0.58, 0.04, abs(d.x));
          float diagRays = (diag1 + diag2) * 0.44;

          // 4. Expanding ignition light ring on starlight burst
          float ringRadius = uBurstRing * 0.92;
          float ring = exp(-pow((r - ringRadius) * 14.0, 2.0)) * (1.0 - uBurstRing) * step(0.001, uBurstRing) * 0.68;

          float shimmer = 0.9 + 0.1 * sin(uTime * 2.7) + uPartyMode * (0.1 + uBeatEnergy * 0.22);

          vec3 col =
            uCoreColor * (core * 1.55 + innerGlow * 0.36) +
            uRayColor * ((vSpike * 1.32 + hSpike * 1.12 + diagRays) * 1.05 + ring) +
            uHaloColor * outerCorona;

          vec3 hdrColor = col * uHdrGain * uIntensity * shimmer;
          float alpha = clamp((core + innerGlow + vSpike + hSpike + diagRays + outerCorona + ring) * uIntensity, 0.0, 1.0);

          gl_FragColor = vec4(hdrColor, alpha);
        }
      `,
    });

    this.mesh = new THREE.Mesh(geom, this.material);
    this.mesh.renderOrder = 5;
    this.mesh.frustumCulled = false;
    this.group.add(this.mesh);
  }

  public setImmediateLit(lit: boolean): void {
    this.igniteTween?.kill();
    this.material.uniforms.uIntensity.value = lit ? 1.0 : 0.0;
    this.material.uniforms.uScale.value = THEME.star.baseScale;
    this.material.uniforms.uBurstRing.value = 0.0;
  }

  public playIgniteBurst(): void {
    this.igniteTween?.kill();
    this.material.uniforms.uIntensity.value = 0;
    this.material.uniforms.uScale.value = 0.22;
    this.material.uniforms.uBurstRing.value = 0;

    const tl = gsap.timeline();
    tl.to(this.material.uniforms.uIntensity, {
      value: 1.48,
      duration: 0.32,
      ease: 'power3.out',
    })
      .to(
        this.material.uniforms.uScale,
        {
          value: THEME.star.igniteBurstScale,
          duration: 0.36,
          ease: 'back.out(1.7)',
        },
        0
      )
      .to(
        this.material.uniforms.uBurstRing,
        {
          value: 1.0,
          duration: 0.95,
          ease: 'power2.out',
        },
        0.04
      )
      .to(
        this.material.uniforms.uIntensity,
        {
          value: 1.0,
          duration: 0.95,
          ease: 'power2.inOut',
        },
        0.34
      )
      .to(
        this.material.uniforms.uScale,
        {
          value: THEME.star.baseScale,
          duration: 0.95,
          ease: 'power2.inOut',
        },
        0.36
      );
    this.igniteTween = tl;
  }

  public setPartyMode(value: number): void {
    this.material.uniforms.uPartyMode.value = value;
  }

  public setBeatEnergy(value: number): void {
    this.material.uniforms.uBeatEnergy.value = value;
  }

  public update(elapsed: number): void {
    this.material.uniforms.uTime.value = elapsed;
  }

  public dispose(): void {
    this.igniteTween?.kill();
    this.mesh.geometry.dispose();
    this.material.dispose();
  }
}
