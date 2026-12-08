import * as THREE from 'three';
import { getTreeEnvelopeRadius, THEME } from '../config/theme';
import { goldRibbonFragmentShader, goldRibbonVertexShader } from '../shaders/goldRibbon.glsl';

function createSeededRandom(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/**
 * Computes a point along the hand-draped couture spiral garland at normalized t in [0, 1].
 */
function sampleRibbonSpine(t: number): THREE.Vector3 {
  const startY = THEME.tree.baseY + 0.14;
  const endY = THEME.tree.topY - 0.02;
  const spanY = endY - startY;
  const theta = t * THEME.ribbon.turns * Math.PI * 2;
  const drapeSag = Math.sin(theta * 5.0) * THEME.ribbon.sagAmplitude * (1 - t * 0.55);
  const y = startY + t * spanY - drapeSag;
  const r = Math.max(0.045, getTreeEnvelopeRadius(y) + THEME.ribbon.envelopeOffset);
  return new THREE.Vector3(Math.cos(theta) * r, y, Math.sin(theta) * r);
}

export class RibbonParticles {
  public readonly group = new THREE.Group();
  public readonly points: THREE.Points;
  private readonly material: THREE.ShaderMaterial;
  private readonly silkMesh: THREE.Mesh;
  private readonly silkMaterial: THREE.ShaderMaterial;

  constructor(pixelRatio: number) {
    const rand = createSeededRandom(20260101);
    const mainCount = THEME.particles.ribbonMainCount;
    const dustCount = THEME.particles.ribbonDustCount;
    const total = mainCount + dustCount;

    // 1. Delicate translucent champagne-gold silk core filament weaving the spiral together
    const curvePts: THREE.Vector3[] = [];
    const curveSamples = 180;
    for (let i = 0; i <= curveSamples; i++) {
      curvePts.push(sampleRibbonSpine(i / curveSamples));
    }
    const spline = new THREE.CatmullRomCurve3(curvePts);
    const tubeGeom = new THREE.TubeGeometry(spline, 260, 0.022, 7, false);

    this.silkMaterial = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
      uniforms: {
        uTime: { value: 0 },
        uAssemble: { value: 0 },
        uPartyMode: { value: 0 },
        uBeatEnergy: { value: 0 },
        uColor: { value: new THREE.Color(THEME.colors.ribbonSilk) },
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
        uniform float uTime;
        uniform float uAssemble;
        uniform float uPartyMode;
        uniform float uBeatEnergy;
        uniform vec3 uColor;
        varying vec2 vUv;
        varying vec3 vNormalView;

        void main() {
          // Silk trail materializes smoothly right behind the gathering stardust frontier
          float headReveal = smoothstep(vUv.x - 0.05, vUv.x + 0.08, uAssemble * 1.12 - 0.14);
          float fadeEnds = smoothstep(0.0, 0.03, vUv.x) * smoothstep(1.0, 0.96, vUv.x);
          float globalFade = smoothstep(0.08, 0.35, uAssemble);

          // Soft cylindrical sheen: luminous along silk center, feathered at edges
          float coreSheen = pow(clamp(abs(vNormalView.z), 0.0, 1.0), 1.35);

          // Flowing golden shimmer wave gliding gently up the spiral
          float shimmerSpeed = mix(1.8, 4.8, uPartyMode);
          float wave = 0.72 + 0.28 * sin(vUv.x * 26.0 - uTime * shimmerSpeed);

          float alpha = headReveal * fadeEnds * globalFade * coreSheen * (0.26 + uPartyMode * 0.12);
          if (alpha < 0.005) discard;

          vec3 hdr = uColor * (1.28 + uPartyMode * (0.28 + uBeatEnergy * 0.25)) * wave;
          gl_FragColor = vec4(hdr, alpha);
        }
      `,
    });
    this.silkMesh = new THREE.Mesh(tubeGeom, this.silkMaterial);
    this.silkMesh.renderOrder = 2;
    this.group.add(this.silkMesh);

    // 2. 3,600 sparkling champagne-gold fairy bulbs & gossamer stardust
    const targetPos = new Float32Array(total * 3);
    const idlePos = new Float32Array(total * 3);
    const colors = new Float32Array(total * 3);
    const sizes = new Float32Array(total);
    const progressArr = new Float32Array(total);
    const randomArr = new Float32Array(total * 3);

    const cCore = new THREE.Color(THEME.colors.goldCore);
    const cChampagne = new THREE.Color(THEME.colors.goldChampagne);
    const cWarm = new THREE.Color(THEME.colors.goldWarm);
    const cAmber = new THREE.Color(THEME.colors.goldAmber);
    const tmpColor = new THREE.Color();

    const { hdrGainMin, hdrGainMax, idleSpreadRadius, idleHeightSpread } = THEME.ribbon;

    for (let i = 0; i < total; i++) {
      const isMain = i < mainCount;
      const rawT = isMain ? i / mainCount : rand();
      const t = Math.pow(rawT, 0.85);

      const spinePt = sampleRibbonSpine(t);
      const radialLen = Math.hypot(spinePt.x, spinePt.z) || 1;
      const outX = spinePt.x / radialLen;
      const outZ = spinePt.z / radialLen;

      // Tighter couture drape around the golden silk core + delicate airy stardust halo
      const bandWidth = (isMain ? 0.056 : 0.15) * (1 - t * 0.48);
      const bandHeight = (isMain ? 0.074 : 0.22) * (1 - t * 0.42);
      const radialOffset = (rand() - 0.45) * bandWidth;
      const tangentOffset = (rand() - 0.5) * bandWidth;
      const verticalOffset = (rand() - 0.5) * bandHeight;

      targetPos[i * 3] = spinePt.x + outX * radialOffset - outZ * tangentOffset;
      targetPos[i * 3 + 1] = spinePt.y + verticalOffset;
      targetPos[i * 3 + 2] = spinePt.z + outZ * radialOffset + outX * tangentOffset;

      // IDLE nebula scatter: dreamy glowing dust framing the central breathing prompt
      const idleTheta = rand() * Math.PI * 2;
      const minClearing = isMain ? 0.58 : 0.24;
      const idleR = minClearing + Math.pow(rand(), 0.72) * (idleSpreadRadius - minClearing);
      const idleY = (rand() - 0.5) * idleHeightSpread + 0.18;
      idlePos[i * 3] = Math.cos(idleTheta) * idleR;
      idlePos[i * 3 + 1] = idleY;
      idlePos[i * 3 + 2] = Math.sin(idleTheta) * idleR * 0.85;

      const paletteRoll = rand();
      if (paletteRoll < 0.24) {
        tmpColor.copy(cCore);
      } else if (paletteRoll < 0.66) {
        tmpColor.copy(cChampagne);
      } else if (paletteRoll < 0.9) {
        tmpColor.copy(cWarm);
      } else {
        tmpColor.copy(cAmber);
      }
      colors[i * 3] = tmpColor.r;
      colors[i * 3 + 1] = tmpColor.g;
      colors[i * 3 + 2] = tmpColor.b;

      const isHeroBulb = isMain && rand() < 0.14;
      const spireScale = 1 - t * 0.22;
      if (isHeroBulb) {
        sizes[i] = (0.108 + rand() * 0.044) * spireScale;
      } else if (isMain) {
        sizes[i] = (0.048 + rand() * 0.042) * spireScale;
      } else {
        sizes[i] = (0.032 + rand() * 0.038) * spireScale;
      }

      progressArr[i] = t;

      const hdrGain = isHeroBulb
        ? hdrGainMax * (0.94 + rand() * 0.12)
        : isMain
          ? hdrGainMin + rand() * (hdrGainMax - hdrGainMin) * 0.65
          : hdrGainMin * (0.8 + rand() * 0.26);

      randomArr[i * 3] = rand();
      randomArr[i * 3 + 1] = rand();
      randomArr[i * 3 + 2] = hdrGain;
    }

    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.BufferAttribute(targetPos, 3));
    geom.setAttribute('aIdlePos', new THREE.BufferAttribute(idlePos, 3));
    geom.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
    geom.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geom.setAttribute('aProgress', new THREE.BufferAttribute(progressArr, 1));
    geom.setAttribute('aRandom', new THREE.BufferAttribute(randomArr, 3));

    this.material = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
      uniforms: {
        uTime: { value: 0 },
        uAssemble: { value: 0 },
        uRippleProgress: { value: 0 },
        uPixelRatio: { value: pixelRatio },
        uPartyMode: { value: 0 },
        uBeatEnergy: { value: 0 },
      },
      vertexShader: goldRibbonVertexShader,
      fragmentShader: goldRibbonFragmentShader,
    });

    this.points = new THREE.Points(geom, this.material);
    this.points.renderOrder = 3;
    this.points.frustumCulled = false;
    this.group.add(this.points);
  }

  public setAssembleProgress(value: number): void {
    const v = Math.min(1, Math.max(0, value));
    this.material.uniforms.uAssemble.value = v;
    this.silkMaterial.uniforms.uAssemble.value = v;
  }

  public setRippleProgress(value: number): void {
    this.material.uniforms.uRippleProgress.value = Math.min(1, Math.max(0, value));
  }

  public setPartyMode(value: number): void {
    this.material.uniforms.uPartyMode.value = value;
    this.silkMaterial.uniforms.uPartyMode.value = value;
  }

  public setBeatEnergy(value: number): void {
    this.material.uniforms.uBeatEnergy.value = value;
    this.silkMaterial.uniforms.uBeatEnergy.value = value;
  }

  public setPixelRatio(pixelRatio: number): void {
    this.material.uniforms.uPixelRatio.value = pixelRatio;
  }

  public update(elapsed: number): void {
    this.material.uniforms.uTime.value = elapsed;
    this.silkMaterial.uniforms.uTime.value = elapsed;
  }

  public dispose(): void {
    this.silkMesh.geometry.dispose();
    this.silkMaterial.dispose();
    this.points.geometry.dispose();
    this.material.dispose();
  }
}
