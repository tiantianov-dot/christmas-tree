/**
 * Single Source of Truth for all visual, spatial, lighting, particle,
 * camera, bloom, and animation parameters across the entire application.
 */

export interface TreeEnvelopeConfig {
  baseY: number;
  topY: number;
  baseRadius: number;
  topRadius: number;
  taperExponent: number;
  tierCount: number;
  tierAmplitude: number;
  trunkHeight: number;
  trunkTopRadius: number;
  trunkBottomRadius: number;
}

export const THEME = {
  colors: {
    // Rich velvet midnight-blue radial gradient background (#0C1A2E -> #03060C)
    bgCenter: '#122848',
    bgMid: '#081529',
    bgEdge: '#03060C',

    // Dark Nordmann fir foliage (strictly non-fluorescent, deep botanical evergreen)
    firDeep: '#051A12',
    firDark: '#0B2E20',
    firMid: '#14412E',
    firLight: '#21533D',
    firFrost: '#A8C0B8',
    firWarmBounce: '#684C24',
    trunkDark: '#1A120C',

    // Champagne gold fairy lights (HDR multiplied in shader for silky cinematic bloom)
    goldCore: '#FFF7E4',
    goldChampagne: '#F6D89B',
    goldWarm: '#EAB865',
    goldAmber: '#D89640',
    ribbonSilk: '#F6D79A',

    // Top star (fine-jewelry diamond starburst)
    starCore: '#FFFBF0',
    starRay: '#F9DC9E',
    starHalo: '#E6B25E',

    // Metallic ornaments
    ornamentGold: '#D9B675',
    ornamentPearl: '#DDD4C5',
    ornamentBronze: '#C29379',
    ornamentCap: '#B89552',

    // Polaroid ivory frame front + muted warm linen reverse (strictly < 0.85 linear luma)
    polaroidPaper: '#E8E4DC',
    polaroidBackLinen: '#564E45',
    polaroidPaperLinearScale: 0.72,
    polaroidPhotoLinearScale: 0.78,
    polaroidClipGold: '#D4B26E',
  },

  camera: {
    fov: 42,
    near: 0.1,
    far: 80,
    baseDistance: 10.2,
    minReferenceAspect: 0.47,
    targetY: 0.24,
    polarAngle: Math.PI * 0.47,
    initialAzimuth: 0.18,
  },

  controls: {
    enableZoom: false,
    enablePan: false,
    enableDamping: true,
    dampingFactor: 0.05,
    autoRotateSpeed: 0.45,
    resumeDelayMs: 3000,
    rotateSpeed: 0.65,
  },

  bloom: {
    // High-threshold HDR bloom isolates golden lights & top star from fir foliage & polaroids
    threshold: 0.92,
    strength: 0.52,
    radius: 0.66,
    resolutionScale: 0.5,
    partyStrengthBoost: 0.22,
  },

  renderer: {
    maxPixelRatio: 2,
    toneMappingExposure: 1.0,
    msaaSamples: 2,
  },

  tree: {
    baseY: -2.02,
    topY: 2.74,
    baseRadius: 1.48,
    topRadius: 0.045,
    taperExponent: 1.12,
    tierCount: 7,
    tierAmplitude: 0.16,
    trunkHeight: 0.56,
    trunkTopRadius: 0.12,
    trunkBottomRadius: 0.19,
  } satisfies TreeEnvelopeConfig,

  // Total particle budget strictly inside 10,000 - 15,000:
  // 8,400 (fir) + 3,600 (ribbon) + 1,150 (snow + stars) = 13,150
  particles: {
    firCount: 8400,
    ribbonMainCount: 2550,
    ribbonDustCount: 1050,
    snowFarCount: 680,
    snowNearCount: 250,
    skyStarCount: 220,
  },

  ribbon: {
    turns: 5.35,
    envelopeOffset: 0.045,
    sagAmplitude: 0.022,
    hdrGainMin: 1.42,
    hdrGainMax: 2.08,
    idleSpreadRadius: 3.0,
    idleHeightSpread: 3.7,
  },

  star: {
    offsetAboveTree: 0.22,
    baseScale: 1.48,
    igniteBurstScale: 2.15,
    hdrGain: 1.95,
  },

  ornaments: {
    count: 38,
    minRadius: 0.06,
    maxRadius: 0.094,
    envelopeOffset: 0.036,
    polaroidWorldClearance: 0.58,
  },

  polaroids: {
    cardWidth: 0.45,
    cardHeight: 0.55,
    cardDepth: 0.012,
    photoWidth: 0.384,
    photoHeight: 0.384,
    photoOffsetY: 0.047,
    hitboxScale: 1.2,
    envelopeOffset: 0.12,
    swayMaxRad: (2.2 * Math.PI) / 180,
    swaySpeedMin: 0.85,
    swaySpeedMax: 1.32,
    clickMaxDistancePx: 8,
    clickMaxDurationMs: 300,
    flyDurationSec: 0.65,
    returnDurationSec: 0.56,
    tiers: {
      bottom: { heightRatio: 0.2, tiltRad: 0.22, scale: 1.0 },
      middle: { heightRatio: 0.49, tiltRad: 0.23, scale: 0.92 },
      top: { heightRatio: 0.75, tiltRad: 0.24, scale: 0.8 },
    },
  },

  timeline: {
    assembleDurationSec: 7.5,
    igniteDurationSec: 2.0,
    partyModeTimestampSec: 50.0,
    bgmPath: './audio/bgm.mp3',
  },
} as const;

/**
 * Analytical tiered conifer canopy radius at world coordinate y.
 * Shared across FirTree, RibbonParticles, Ornaments, and PolaroidGallery.
 */
export function getTreeEnvelopeRadius(y: number): number {
  const { baseY, topY, baseRadius, topRadius, taperExponent, tierCount, tierAmplitude } =
    THEME.tree;
  const h = topY - baseY;
  const t = Math.min(1, Math.max(0, (y - baseY) / h));
  const baseCone = topRadius + (baseRadius - topRadius) * Math.pow(1 - t, taperExponent);
  const tierPhase = t * tierCount;
  const frac = tierPhase - Math.floor(tierPhase);
  const boughWave = Math.sin(Math.pow(1 - frac, 0.68) * Math.PI);
  const tierFactor = 1 + tierAmplitude * (boughWave - 0.3) * (1 - t * 0.42);
  return Math.max(topRadius, baseCone * tierFactor);
}

/**
 * Smooth outer envelope bounding bough tips so hanging Polaroids never clip foliage.
 */
export function getTreeOuterEnvelopeRadius(y: number): number {
  const { baseY, topY, baseRadius, topRadius, taperExponent, tierAmplitude } = THEME.tree;
  const h = topY - baseY;
  const t = Math.min(1, Math.max(0, (y - baseY) / h));
  const baseCone = topRadius + (baseRadius - topRadius) * Math.pow(1 - t, taperExponent);
  const maxBoughBoost = 1 + tierAmplitude * 0.72 * (1 - t * 0.42);
  return Math.max(topRadius, baseCone * maxBoughBoost);
}

export function getTreeWorldY(heightRatio: number): number {
  return THEME.tree.baseY + (THEME.tree.topY - THEME.tree.baseY) * heightRatio;
}
