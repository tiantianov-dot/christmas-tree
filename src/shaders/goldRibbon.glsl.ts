export const goldRibbonVertexShader = /* glsl */ `
  attribute vec3 aIdlePos;
  attribute vec3 aColor;
  attribute float aSize;
  attribute float aProgress;
  attribute vec3 aRandom; // x: phase, y: twinkleFreq, z: hdrGain

  uniform float uTime;
  uniform float uAssemble;
  uniform float uRippleProgress;
  uniform float uPixelRatio;
  uniform float uPartyMode;
  uniform float uBeatEnergy;

  varying vec3 vColor;
  varying float vTwinkle;
  varying float vHdrGain;
  varying float vAlpha;

  void main() {
    // 1. IDLE state: atmospheric drifting midnight stardust nebula
    float idleAngle = uTime * (0.08 + aRandom.x * 0.06) + aRandom.x * 6.2831;
    vec3 idlePos = aIdlePos;
    idlePos.x += sin(idleAngle + aIdlePos.y * 0.7) * 0.22;
    idlePos.y += cos(uTime * 0.36 + aRandom.x * 9.0) * 0.16;
    idlePos.z += cos(idleAngle * 0.85 + aIdlePos.x * 0.6) * 0.22;

    // Expanding tap shockwave ripple at the moment of start
    float rippleRadius = uRippleProgress * 4.8;
    float idleDist = length(idlePos.xy);
    float rippleRing = exp(-pow((idleDist - rippleRadius) * 2.4, 2.0)) * (1.0 - uRippleProgress);
    idlePos += normalize(idlePos + vec3(0.001)) * rippleRing * 0.32;

    // 2. Staggered bottom-to-top spiral assembly curve (0 -> 1 over 0-7.5s)
    float startT = aProgress * 0.62;
    float endT = min(1.0, startT + 0.38);
    float localT = smoothstep(startT, endT, uAssemble);
    float easeT = localT * localT * localT * (localT * (localT * 6.0 - 15.0) + 10.0);

    // Graceful helical vortex curl along flight path
    float swirlAngle = (1.0 - easeT) * easeT * (4.4 + aRandom.x * 2.6);
    float cs = cos(swirlAngle);
    float sn = sin(swirlAngle);

    vec3 pos = mix(idlePos, position, easeT);
    float midArc = sin(easeT * 3.14159265);
    vec2 spunXZ = vec2(pos.x * cs - pos.z * sn, pos.x * sn + pos.z * cs);
    pos.xz = mix(pos.xz, spunXZ, midArc * 0.85);
    pos.y += midArc * 0.26;

    // Gentle organic fairy-light shimmer float once settled
    float settled = smoothstep(0.88, 1.0, easeT);
    pos.y += sin(uTime * 1.35 + aRandom.x * 12.0) * 0.01 * settled;

    vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
    gl_Position = projectionMatrix * mvPosition;

    // Calm celestial shimmer normally; lively rhythmic sparkle wave in partyMode
    float normalTwinkle = 0.74 + 0.26 * sin(uTime * (1.4 + aRandom.y * 2.2) + aRandom.x * 18.0);
    float chaseWave = 0.5 + 0.5 * sin(aProgress * 32.0 - uTime * 5.6 + aRandom.x * 4.0);
    float partyTwinkle = 0.65 + 0.58 * pow(chaseWave, 2.1) + uBeatEnergy * 0.28;
    float twinkle = mix(normalTwinkle, partyTwinkle, uPartyMode);

    float arrivalFlash =
      exp(-pow((localT - 0.86) * 7.5, 2.0)) *
      step(0.01, uAssemble) *
      (1.0 - step(0.999, uAssemble));
    float sizePulse = mix(0.88, 1.15, twinkle) + arrivalFlash * 0.35 + rippleRing * 0.3;

    float stateScale = mix(1.12, 1.0, easeT);
    float distScale = 250.0 / max(-mvPosition.z, 1.0);
    gl_PointSize = clamp(aSize * stateScale * sizePulse * distScale * uPixelRatio, 1.4, 28.0);

    vColor = aColor;
    vTwinkle = twinkle;
    vHdrGain =
      aRandom.z *
      mix(0.78, 1.0, easeT) *
      (1.0 + arrivalFlash * 0.45 + uPartyMode * (0.14 + uBeatEnergy * 0.16));
    vAlpha = mix(0.82, 0.98, easeT);
  }
`;

export const goldRibbonFragmentShader = /* glsl */ `
  varying vec3 vColor;
  varying float vTwinkle;
  varying float vHdrGain;
  varying float vAlpha;

  void main() {
    vec2 uv = gl_PointCoord - 0.5;
    float r2 = dot(uv, uv);
    if (r2 > 0.25) discard;

    // Guaranteed smooth zero-falloff before point-sprite boundary (eliminates any hard edge)
    float boundaryFade = smoothstep(0.25, 0.03, r2);

    // Incandescent ivory-champagne filament core + silky circular bokeh halo
    float core = exp(-r2 * 44.0);
    float halo = exp(-r2 * 11.5) * boundaryFade;
    float intensity = core * 1.12 + halo * 0.48;

    vec3 color = mix(vColor, vec3(1.0, 0.97, 0.91), core * 0.62);
    vec3 hdrColor = color * vHdrGain * vTwinkle * intensity;

    float alpha = clamp((core + halo * 0.72) * vAlpha * boundaryFade, 0.0, 1.0);
    if (alpha < 0.008) discard;

    gl_FragColor = vec4(hdrColor, alpha);
  }
`;
