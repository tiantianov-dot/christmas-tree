import * as THREE from 'three';
import gsap from 'gsap';
import { getTreeEnvelopeRadius, getTreeWorldY, THEME } from '../config/theme';
import { MEMORIES } from '../config/memories';

interface OrnamentRecord {
  pivot: THREE.Group;
  heightNorm: number;
  basePhase: number;
  baseTiltZ: number;
}

function createSeededRandom(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/**
 * Generates an in-memory studio PMREM reflection environment with warm champagne
 * softboxes and midnight rim lights so metallic baubles gleam realistically
 * without downloading any external HDR texture.
 */
function createProceduralStudioPMREM(renderer: THREE.WebGLRenderer): THREE.Texture {
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();

  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color('#091322');

  // Overhead soft warm-ivory studio diffuser
  const topBox = new THREE.Mesh(
    new THREE.PlaneGeometry(14, 14),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(1.25, 1.08, 0.84), side: THREE.DoubleSide })
  );
  topBox.position.set(0, 7, 0);
  topBox.rotation.x = Math.PI / 2;
  envScene.add(topBox);

  // Key warm champagne side softboxes around 360 degrees
  const stripColors = [
    new THREE.Color(1.35, 1.06, 0.66),
    new THREE.Color(1.1, 0.94, 0.72),
    new THREE.Color(0.55, 0.7, 0.95),
    new THREE.Color(1.25, 0.98, 0.62),
  ];
  for (let i = 0; i < 4; i++) {
    const angle = (i / 4) * Math.PI * 2 + 0.4;
    const strip = new THREE.Mesh(
      new THREE.PlaneGeometry(3.2, 8.5),
      new THREE.MeshBasicMaterial({ color: stripColors[i], side: THREE.DoubleSide })
    );
    strip.position.set(Math.cos(angle) * 8, 1.5, Math.sin(angle) * 8);
    strip.lookAt(0, 0, 0);
    envScene.add(strip);
  }

  // Lower warm reflection bounce simulating fairy lights below
  const lowerRing = new THREE.Mesh(
    new THREE.RingGeometry(2.5, 6.5, 24),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(0.65, 0.48, 0.25), side: THREE.DoubleSide })
  );
  lowerRing.position.set(0, -6.5, 0);
  lowerRing.rotation.x = -Math.PI / 2;
  envScene.add(lowerRing);

  const rt = pmrem.fromScene(envScene, 0.035);

  envScene.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.geometry.dispose();
      if (obj.material instanceof THREE.Material) {
        obj.material.dispose();
      }
    }
  });
  pmrem.dispose();

  return rt.texture;
}

export class Ornaments {
  public readonly group = new THREE.Group();

  private readonly envMap: THREE.Texture;
  private readonly sphereGeom: THREE.SphereGeometry;
  private readonly capGeom: THREE.CylinderGeometry;
  private readonly ringGeom: THREE.TorusGeometry;
  private readonly materials: THREE.MeshStandardMaterial[];
  private readonly capMaterial: THREE.MeshStandardMaterial;
  private readonly records: OrnamentRecord[] = [];
  private igniteTimeline: gsap.core.Timeline | null = null;

  constructor(renderer: THREE.WebGLRenderer) {
    this.envMap = createProceduralStudioPMREM(renderer);

    this.sphereGeom = new THREE.SphereGeometry(1, 22, 18);
    this.capGeom = new THREE.CylinderGeometry(0.22, 0.28, 0.26, 10);
    this.ringGeom = new THREE.TorusGeometry(0.14, 0.04, 6, 12);

    // 3 curated couture ornament finishes; envMapIntensity tuned so baubles gleam richly without blooming white
    this.materials = [
      new THREE.MeshStandardMaterial({
        color: new THREE.Color(THEME.colors.ornamentGold),
        metalness: 0.92,
        roughness: 0.19,
        envMap: this.envMap,
        envMapIntensity: 0.92,
      }),
      new THREE.MeshStandardMaterial({
        color: new THREE.Color(THEME.colors.ornamentPearl),
        metalness: 0.48,
        roughness: 0.26,
        envMap: this.envMap,
        envMapIntensity: 0.72,
      }),
      new THREE.MeshStandardMaterial({
        color: new THREE.Color(THEME.colors.ornamentBronze),
        metalness: 0.88,
        roughness: 0.23,
        envMap: this.envMap,
        envMapIntensity: 0.86,
      }),
    ];

    this.capMaterial = new THREE.MeshStandardMaterial({
      color: new THREE.Color(THEME.colors.ornamentCap),
      metalness: 0.9,
      roughness: 0.28,
      envMap: this.envMap,
      envMapIntensity: 0.8,
    });

    this.buildOrnaments();
  }

  public get studioEnvMap(): THREE.Texture {
    return this.envMap;
  }

  private buildOrnaments(): void {
    const rand = createSeededRandom(20260777);
    const targetCount = THEME.ornaments.count;
    const { minRadius, maxRadius, envelopeOffset, polaroidWorldClearance } = THEME.ornaments;

    // Precompute exact 3D world positions of all 8 Polaroid centers for strict zero-overlap clearance
    const polaroidCenters = MEMORIES.map((m) => {
      const tierCfg = THEME.polaroids.tiers[m.tier];
      const yCenter = getTreeWorldY(tierCfg.heightRatio);
      const angleRad = (m.angleDeg * Math.PI) / 180;
      const r = getTreeEnvelopeRadius(yCenter) + THEME.polaroids.envelopeOffset + 0.05;
      return new THREE.Vector3(Math.cos(angleRad) * r, yCenter, Math.sin(angleRad) * r);
    });

    const placed: Array<{ x: number; y: number; z: number; r: number }> = [];
    const candidate = new THREE.Vector3();
    let attempts = 0;

    while (this.records.length < targetCount && attempts < targetCount * 36) {
      attempts++;

      // Distribute across 0.10 - 0.86 of tree height, balancing fuller lower-mid boughs
      const hNorm = 0.1 + Math.pow(rand(), 0.86) * 0.76;
      const y = getTreeWorldY(hNorm);
      const angleDeg = rand() * 360;
      const angleRad = (angleDeg * Math.PI) / 180;

      const radius = minRadius + rand() * (maxRadius - minRadius) * (1 - hNorm * 0.28);
      const envR = getTreeEnvelopeRadius(y) + envelopeOffset + radius * 0.18;
      const x = Math.cos(angleRad) * envR;
      const z = Math.sin(angleRad) * envR;
      candidate.set(x, y, z);

      // Strict 3D world clearance from every Polaroid card
      let blockedByPolaroid = false;
      for (const pCenter of polaroidCenters) {
        if (candidate.distanceTo(pCenter) < polaroidWorldClearance) {
          blockedByPolaroid = true;
          break;
        }
      }
      if (blockedByPolaroid) continue;

      // Reject close collisions between ornaments
      let collides = false;
      for (const other of placed) {
        const dx = x - other.x;
        const dy = y - other.y;
        const dz = z - other.z;
        const minDist = (radius + other.r) * 2.35;
        if (dx * dx + dy * dy + dz * dz < minDist * minDist) {
          collides = true;
          break;
        }
      }
      if (collides) continue;

      placed.push({ x, y, z, r: radius });

      const matRoll = rand();
      const mat =
        matRoll < 0.56 ? this.materials[0] : matRoll < 0.82 ? this.materials[2] : this.materials[1];

      const pivot = new THREE.Group();
      pivot.position.set(x, y + radius * 1.18, z);

      const bauble = new THREE.Mesh(this.sphereGeom, mat);
      bauble.scale.setScalar(radius);
      bauble.position.y = -radius * 1.18;
      pivot.add(bauble);

      const cap = new THREE.Mesh(this.capGeom, this.capMaterial);
      cap.scale.setScalar(radius);
      cap.position.y = -radius * 0.22;
      pivot.add(cap);

      const ring = new THREE.Mesh(this.ringGeom, this.capMaterial);
      ring.scale.setScalar(radius);
      ring.position.y = -radius * 0.04;
      pivot.add(ring);

      pivot.scale.setScalar(0.0001);
      pivot.visible = false;
      this.group.add(pivot);

      this.records.push({
        pivot,
        heightNorm: hNorm,
        basePhase: rand() * Math.PI * 2,
        baseTiltZ: (rand() - 0.5) * 0.04,
      });
    }

    // Sort bottom-to-top so IGNITING pop-in flows gracefully upward
    this.records.sort((a, b) => a.heightNorm - b.heightNorm);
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
    }
  }

  public setImmediateRevealed(revealed: boolean): void {
    this.igniteTimeline?.kill();
    for (const rec of this.records) {
      rec.pivot.visible = revealed;
      rec.pivot.scale.setScalar(revealed ? 1 : 0.0001);
    }
  }

  public playIgnitePopIn(): void {
    this.igniteTimeline?.kill();
    const tl = gsap.timeline();

    this.records.forEach((rec, i) => {
      const delay = (i / Math.max(1, this.records.length - 1)) * 1.25;
      rec.pivot.visible = true;
      rec.pivot.scale.setScalar(0.0001);

      tl.to(
        rec.pivot.scale,
        {
          x: 1,
          y: 1,
          z: 1,
          duration: 0.72,
          ease: 'power3.out',
        },
        delay
      );
    });

    this.igniteTimeline = tl;
  }

  public update(elapsed: number): void {
    for (const rec of this.records) {
      if (!rec.pivot.visible) continue;
      rec.pivot.rotation.z = rec.baseTiltZ + Math.sin(elapsed * 1.05 + rec.basePhase) * 0.032;
    }
  }

  public dispose(): void {
    this.igniteTimeline?.kill();
    this.sphereGeom.dispose();
    this.capGeom.dispose();
    this.ringGeom.dispose();
    this.capMaterial.dispose();
    for (const m of this.materials) {
      m.dispose();
    }
    this.envMap.dispose();
  }
}
