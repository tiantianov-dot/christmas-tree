import * as THREE from 'three';
import { getTreeEnvelopeRadius, THEME } from '../config/theme';
import { firRevealFragmentShader, firRevealVertexShader } from '../shaders/firReveal.glsl';

function createSeededRandom(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/**
 * Builds a lush, arching, scalloped 3D conifer bough tier with a curved drooping
 * branch bell-profile and irregular feathery radial bough fingers.
 */
function createScallopedTierGeometry(
  topY: number,
  bottomY: number,
  topR: number,
  bottomR: number,
  lobeCount: number,
  phase: number,
  droopDepth: number
): THREE.BufferGeometry {
  const radialSegs = lobeCount * 8;
  const ringSegs = 8;

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let rIdx = 0; rIdx <= ringSegs; rIdx++) {
    const v = rIdx / ringSegs; // 0 = upper tucked neck, 1 = outer drooping tip
    // Graceful arching conifer curve (convex fullness outward before dipping down at tips)
    const radialEase = Math.sin(v * Math.PI * 0.5);
    const baseR = THREE.MathUtils.lerp(topR, bottomR, Math.pow(radialEase, 0.88));
    // Arch out first, then droop softly downward toward bough tips
    const verticalEase = Math.pow(v, 1.18);
    const baseY = THREE.MathUtils.lerp(topY, bottomY, verticalEase);

    for (let sIdx = 0; sIdx <= radialSegs; sIdx++) {
      const u = sIdx / radialSegs;
      const theta = u * Math.PI * 2;

      // Multi-frequency organic pine bough fingers (avoids rigid geometric symmetry)
      const lobe1 = 0.5 + 0.5 * Math.cos(theta * lobeCount + phase);
      const lobe2 = 0.5 + 0.5 * Math.sin(theta * (lobeCount * 2 - 3) - phase * 1.6);
      const lobe3 = 0.5 + 0.5 * Math.cos(theta * (lobeCount * 3 + 1) + phase * 2.3);
      const scallop =
        0.78 +
        0.19 * Math.pow(lobe1, 1.25) +
        0.055 * lobe2 +
        0.03 * lobe3;

      const r = baseR * THREE.MathUtils.lerp(1.0, scallop, Math.pow(v, 0.72));
      const tipDroop = droopDepth * Math.pow(v, 1.85) * (0.55 + 0.45 * lobe1);
      const y = baseY - tipDroop;

      positions.push(Math.cos(theta) * r, y, Math.sin(theta) * r);
      uvs.push(u, v);
    }
  }

  const stride = radialSegs + 1;
  for (let rIdx = 0; rIdx < ringSegs; rIdx++) {
    for (let sIdx = 0; sIdx < radialSegs; sIdx++) {
      const a = rIdx * stride + sIdx;
      const b = a + 1;
      const c = (rIdx + 1) * stride + sIdx;
      const d = c + 1;
      indices.push(a, c, b);
      indices.push(b, c, d);
    }
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geom.setIndex(indices);
  geom.computeVertexNormals();
  return geom;
}

export class FirTree {
  public readonly group = new THREE.Group();

  private readonly tierMeshes: THREE.Mesh[] = [];
  private readonly tierCoreMaterial: THREE.ShaderMaterial;
  private readonly foliagePoints: THREE.Points;
  private readonly foliageMaterial: THREE.ShaderMaterial;
  private readonly trunkMesh: THREE.Mesh;
  private readonly trunkMaterial: THREE.ShaderMaterial;

  constructor(pixelRatio: number) {
    const rand = createSeededRandom(20261224);
    const { baseY, topY, tierCount, trunkHeight, trunkTopRadius, trunkBottomRadius } = THEME.tree;
    const totalHeight = topY - baseY;

    // 1. OPAQUE sculpted 7-tier Nordmann fir volume (zero X-ray bleed-through of rear Polaroids!)
    this.tierCoreMaterial = new THREE.ShaderMaterial({
      transparent: false,
      depthWrite: true,
      side: THREE.DoubleSide,
      uniforms: {
        uRevealHeight: { value: -0.15 },
        uBaseY: { value: baseY },
        uHeight: { value: totalHeight },
        uTurns: { value: THEME.ribbon.turns },
        uDeepColor: { value: new THREE.Color(THEME.colors.firDeep) },
        uDarkColor: { value: new THREE.Color(THEME.colors.firDark) },
        uMidColor: { value: new THREE.Color(THEME.colors.firMid) },
        uLightColor: { value: new THREE.Color(THEME.colors.firLight) },
        uWarmBounce: { value: new THREE.Color(THEME.colors.firWarmBounce) },
      },
      vertexShader: /* glsl */ `
        varying vec3 vNormalWorld;
        varying vec3 vWorldPos;
        varying vec2 vUv;
        varying float vHeightNorm;
        uniform float uBaseY;
        uniform float uHeight;
        void main() {
          vUv = uv;
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          vHeightNorm = clamp((position.y - uBaseY) / uHeight, 0.0, 1.0);
          vNormalWorld = normalize(mat3(modelMatrix) * normal);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uRevealHeight;
        uniform float uTurns;
        uniform vec3 uDeepColor;
        uniform vec3 uDarkColor;
        uniform vec3 uMidColor;
        uniform vec3 uLightColor;
        uniform vec3 uWarmBounce;

        varying vec3 vNormalWorld;
        varying vec3 vWorldPos;
        varying vec2 vUv;
        varying float vHeightNorm;

        // Lightweight procedural pine-needle micro-grain
        float hash21(vec2 p) {
          p = fract(p * vec2(123.34, 456.21));
          p += dot(p, p + 45.32);
          return fract(p.x * p.y);
        }

        void main() {
          // Crisp organic bottom-to-top growth reveal via discard (stays 100% opaque once revealed)
          float grain = hash21(floor(vec2(vUv.x * 90.0, vUv.y * 36.0)));
          float revealEdge = uRevealHeight + (grain - 0.5) * 0.035;
          if (vHeightNorm > revealEdge) discard;

          // Deep occluded shadow tucked beneath upper boughs -> lush botanical fir tips
          float outerTip = smoothstep(0.08, 0.94, vUv.y);
          float upward = clamp(vNormalWorld.y * 0.55 + 0.45, 0.0, 1.0);

          // Procedural striated pine-needle frond texture
          float needleTex =
            0.5 +
            0.3 * sin(vUv.x * 160.0 + vUv.y * 28.0) +
            0.2 * (grain - 0.5);

          vec3 col = mix(uDeepColor, uDarkColor, outerTip * 0.72);
          col = mix(col, uMidColor, outerTip * upward * (0.45 + 0.25 * needleTex));
          col = mix(col, uLightColor, pow(outerTip, 2.2) * upward * 0.28);

          // Subtle warm golden light bounce right beneath the champagne spiral ribbon
          float angle = atan(vWorldPos.z, vWorldPos.x);
          float ribbonAngle = vHeightNorm * uTurns * 6.2831853;
          float angDiff = abs(mod(angle - ribbonAngle + 9.424778, 6.2831853) - 3.1415926);
          float ribbonBounce = exp(-angDiff * angDiff * 2.8) * outerTip;
          col += uWarmBounce * ribbonBounce * 0.28;

          // Strict anti-bloom cap: rich dark Nordmann fir never turns neon
          col = min(col, vec3(0.32));
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });

    for (let tier = 0; tier < tierCount; tier++) {
      const t0 = tier / tierCount;
      const t1 = Math.min(1, (tier + 1.32) / tierCount);
      const tierBottomY = baseY + t0 * totalHeight;
      const tierTopY = baseY + t1 * totalHeight;

      const bottomR = getTreeEnvelopeRadius(tierBottomY + 0.06) * 0.93;
      const topR =
        tier === tierCount - 1
          ? 0.014
          : Math.max(0.04, getTreeEnvelopeRadius(tierTopY) * 0.36);
      const lobeCount = Math.max(7, Math.round(14 - tier * 1.05));
      const droopDepth = (0.24 - t0 * 0.14) * (tier === tierCount - 1 ? 0.35 : 1.0);

      const geom = createScallopedTierGeometry(
        tierTopY,
        tierBottomY,
        topR,
        bottomR,
        lobeCount,
        tier * 1.28,
        droopDepth
      );
      const mesh = new THREE.Mesh(geom, this.tierCoreMaterial);
      this.tierMeshes.push(mesh);
      this.group.add(mesh);
    }

    // 2. Dark subtle trunk nestled beneath lowest drooping boughs
    const trunkGeom = new THREE.CylinderGeometry(
      trunkTopRadius,
      trunkBottomRadius,
      trunkHeight,
      14,
      1
    );
    this.trunkMaterial = new THREE.ShaderMaterial({
      transparent: false,
      depthWrite: true,
      uniforms: {
        uRevealHeight: { value: -0.15 },
        uTrunkColor: { value: new THREE.Color(THEME.colors.trunkDark) },
      },
      vertexShader: /* glsl */ `
        varying vec3 vNormalView;
        void main() {
          vNormalView = normalize(normalMatrix * normal);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uRevealHeight;
        uniform vec3 uTrunkColor;
        varying vec3 vNormalView;
        void main() {
          if (uRevealHeight < 0.01) discard;
          float shade = 0.55 + 0.45 * clamp(vNormalView.z * 0.6 + 0.5, 0.0, 1.0);
          gl_FragColor = vec4(uTrunkColor * shade, 1.0);
        }
      `,
    });
    this.trunkMesh = new THREE.Mesh(trunkGeom, this.trunkMaterial);
    this.trunkMesh.position.y = baseY - trunkHeight * 0.34;
    this.group.add(this.trunkMesh);

    // 3. 8,400 lush feathery pine-needle sprigs tightly hugging the 7 scalloped tiers
    const count = THEME.particles.firCount;
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const sizes = new Float32Array(count);
    const heightNorms = new Float32Array(count);
    const phases = new Float32Array(count);
    const warmths = new Float32Array(count);
    const outerFactors = new Float32Array(count);

    const cDeep = new THREE.Color(THEME.colors.firDeep);
    const cDark = new THREE.Color(THEME.colors.firDark);
    const cMid = new THREE.Color(THEME.colors.firMid);
    const cLight = new THREE.Color(THEME.colors.firLight);
    const cFrost = new THREE.Color(THEME.colors.firFrost);
    const tmpColor = new THREE.Color();

    const tierWeights: number[] = [];
    let weightSum = 0;
    for (let tier = 0; tier < tierCount; tier++) {
      const tMid = (tier + 0.5) / tierCount;
      // Ensure top crown tiers keep rich feathery needle coverage right up to the star spire
      const w = Math.pow(1 - tMid * 0.58, 0.88);
      tierWeights.push(w);
      weightSum += w;
    }

    let idx = 0;
    for (let tier = 0; tier < tierCount && idx < count; tier++) {
      const isLast = tier === tierCount - 1;
      const tierQuota = isLast
        ? count - idx
        : Math.min(count - idx, Math.round((tierWeights[tier] / weightSum) * count));

      const tierStartT = tier / tierCount;
      const tierEndT = (tier + 1) / tierCount;
      const branchCount = Math.max(7, Math.round(14 - tier * 1.05));
      const tierAngleOffset = tier * 1.28;

      for (let p = 0; p < tierQuota && idx < count; p++) {
        const branchIdx = p % branchCount;
        const baseAngle =
          tierAngleOffset + (branchIdx / branchCount) * Math.PI * 2 + (rand() - 0.5) * 0.14;

        const localU = isLast ? Math.pow(rand(), 0.72) : Math.pow(rand(), 0.88);
        const hNorm = Math.min(0.996, Math.max(0.005, tierStartT + localU * (tierEndT - tierStartT)));
        const baseWorldY = baseY + hNorm * totalHeight;
        const envR = getTreeEnvelopeRadius(baseWorldY);

        // Tightly hug the outer scalloped bough mantle (0.68 - 1.02) so ZERO floating dust halo appears
        const rFrac = (isLast ? 0.62 : 0.68) + (isLast ? 0.42 : 0.34) * Math.pow(rand(), 0.52);
        const lobeMod =
          0.86 +
          0.16 *
            Math.pow(
              0.5 + 0.5 * Math.cos(baseAngle * branchCount - tierAngleOffset * branchCount),
              1.2
            );
        const radialR = envR * rFrac * lobeMod;

        const droopScale = Math.max(0.015, 0.25 - hNorm * 0.22) * Math.pow(Math.min(1.0, rFrac), 1.65);
        const twigSpread = (rand() - 0.5) * (0.16 + 0.16 * rFrac);
        const finalAngle = baseAngle + twigSpread;

        const verticalJitter = (rand() - 0.5) * 0.08 * (1 - hNorm * 0.42);
        const x = Math.cos(finalAngle) * radialR;
        const z = Math.sin(finalAngle) * radialR;
        const y = Math.max(baseY - 0.16, baseWorldY - droopScale + verticalJitter);

        positions[idx * 3] = x;
        positions[idx * 3 + 1] = y;
        positions[idx * 3 + 2] = z;

        const clampedHNorm = Math.min(1, Math.max(0, (y - baseY) / totalHeight));
        heightNorms[idx] = clampedHNorm;
        phases[idx] = rand();
        outerFactors[idx] = Math.min(1, rFrac);

        // Deep botanical conifer shading: darker in recesses, rich pine green on outer sprays
        if (rFrac < 0.78) {
          tmpColor.copy(cDeep).lerp(cDark, (rFrac - 0.62) / 0.16);
        } else if (rFrac < 0.91) {
          tmpColor.copy(cDark).lerp(cMid, (rFrac - 0.78) / 0.13);
        } else {
          tmpColor.copy(cMid).lerp(cLight, Math.min(1, (rFrac - 0.91) / 0.1));
        }

        tmpColor.lerp(cLight, clampedHNorm * 0.16);

        // Delicate frost tips ONLY on very outermost drooping tips
        const isOuterTip = rFrac > 0.97 && localU > 0.25 && localU < 0.68;
        if (isOuterTip && rand() < 0.15) {
          tmpColor.lerp(cFrost, 0.2 + rand() * 0.2);
        }

        const shadeJitter = 0.88 + rand() * 0.2;
        colors[idx * 3] = tmpColor.r * shadeJitter;
        colors[idx * 3 + 1] = tmpColor.g * shadeJitter;
        colors[idx * 3 + 2] = tmpColor.b * shadeJitter;

        const spireShrink = 1 - clampedHNorm * 0.24;
        sizes[idx] = (0.12 + (1 - Math.min(1, rFrac) * 0.3) * 0.065 + rand() * 0.038) * spireShrink;

        // Warm ambient light bounce from the champagne spiral ribbon
        const ribbonAngle = clampedHNorm * THEME.ribbon.turns * Math.PI * 2;
        const rawDiff = Math.abs(
          ((finalAngle - ribbonAngle + Math.PI * 3) % (Math.PI * 2)) - Math.PI
        );
        const proximity = Math.exp(-rawDiff * rawDiff * 2.4) * smoothstep(0.74, 1.0, rFrac);
        warmths[idx] = proximity;

        idx++;
      }
    }

    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geom.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
    geom.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geom.setAttribute('aHeightNorm', new THREE.BufferAttribute(heightNorms, 1));
    geom.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
    geom.setAttribute('aWarmth', new THREE.BufferAttribute(warmths, 1));
    geom.setAttribute('aOuterFactor', new THREE.BufferAttribute(outerFactors, 1));

    this.foliageMaterial = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.NormalBlending,
      uniforms: {
        uTime: { value: 0 },
        uRevealHeight: { value: -0.15 },
        uPixelRatio: { value: pixelRatio },
        uPartyMode: { value: 0 },
        uBeatEnergy: { value: 0 },
        uWarmBounceColor: { value: new THREE.Color(THEME.colors.firWarmBounce) },
        uFrontierColor: { value: new THREE.Color('#6F8F64') },
      },
      vertexShader: firRevealVertexShader,
      fragmentShader: firRevealFragmentShader,
    });

    this.foliagePoints = new THREE.Points(geom, this.foliageMaterial);
    this.foliagePoints.renderOrder = 1;
    this.group.add(this.foliagePoints);
  }

  public setRevealHeight(value: number): void {
    this.tierCoreMaterial.uniforms.uRevealHeight.value = value;
    this.trunkMaterial.uniforms.uRevealHeight.value = value;
    this.foliageMaterial.uniforms.uRevealHeight.value = value;
  }

  public setPixelRatio(pixelRatio: number): void {
    this.foliageMaterial.uniforms.uPixelRatio.value = pixelRatio;
  }

  public setPartyMode(value: number): void {
    this.foliageMaterial.uniforms.uPartyMode.value = value;
  }

  public setBeatEnergy(value: number): void {
    this.foliageMaterial.uniforms.uBeatEnergy.value = value;
  }

  public update(elapsed: number): void {
    this.foliageMaterial.uniforms.uTime.value = elapsed;
  }

  public dispose(): void {
    for (const m of this.tierMeshes) {
      m.geometry.dispose();
    }
    this.tierCoreMaterial.dispose();
    this.trunkMesh.geometry.dispose();
    this.trunkMaterial.dispose();
    this.foliagePoints.geometry.dispose();
    this.foliageMaterial.dispose();
  }
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}
