export const firRevealVertexShader = /* glsl */ `
  attribute vec3 aColor;
  attribute float aSize;
  attribute float aHeightNorm;
  attribute float aPhase;
  attribute float aWarmth;
  attribute float aOuterFactor;

  uniform float uTime;
  uniform float uRevealHeight;
  uniform float uPixelRatio;
  uniform float uPartyMode;
  uniform float uBeatEnergy;

  varying vec3 vColor;
  varying float vAlpha;
  varying float vPhase;
  varying float vEdgeGlow;
  varying float vWarmth;
  varying float vOuterFactor;

  void main() {
    // Smooth bottom-to-top reveal trailing just behind the ascending gold ribbon
    float reveal = smoothstep(aHeightNorm - 0.085, aHeightNorm + 0.025, uRevealHeight);
    float frontierDist = abs(aHeightNorm - uRevealHeight);
    float edgeGlow =
      (1.0 - smoothstep(0.0, 0.085, frontierDist)) *
      step(0.01, uRevealHeight) *
      (1.0 - smoothstep(1.02, 1.14, uRevealHeight));

    vec3 pos = position;

    // Unfurl organically upward & outward as the tree grows
    float growEase = reveal * reveal * (3.0 - 2.0 * reveal);
    pos.xz *= mix(0.45, 1.0, growEase);
    pos.y -= (1.0 - growEase) * 0.24;

    // Gentle winter breeze sway, strongest on outer drooping bough tips
    float swayAmp = 0.014 * aOuterFactor * (0.25 + 0.75 * aHeightNorm);
    pos.x += sin(uTime * 0.85 + aPhase * 6.2831 + aHeightNorm * 4.0) * swayAmp;
    pos.z += cos(uTime * 0.72 + aPhase * 8.1) * swayAmp * 0.7;

    vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
    gl_Position = projectionMatrix * mvPosition;

    float distScale = 265.0 / max(-mvPosition.z, 1.0);
    gl_PointSize = clamp(aSize * distScale * uPixelRatio * mix(0.35, 1.0, growEase), 0.0, 26.0);

    vColor = aColor;
    vAlpha = growEase;
    vPhase = aPhase;
    vEdgeGlow = edgeGlow;
    vWarmth = aWarmth * (1.0 + uPartyMode * (0.3 + uBeatEnergy * 0.28));
    vOuterFactor = aOuterFactor;
  }
`;

export const firRevealFragmentShader = /* glsl */ `
  uniform vec3 uWarmBounceColor;
  uniform vec3 uFrontierColor;

  varying vec3 vColor;
  varying float vAlpha;
  varying float vPhase;
  varying float vEdgeGlow;
  varying float vWarmth;
  varying float vOuterFactor;

  void main() {
    if (vAlpha < 0.01) discard;

    vec2 p = gl_PointCoord - 0.5;
    float rot = vPhase * 6.2831853;
    float c = cos(rot);
    float s = sin(rot);
    vec2 rp = vec2(p.x * c - p.y * s, p.x * s + p.y * c);

    // Slightly elongated conifer needle tuft (natural feathery spray, never geometric star)
    vec2 ep = vec2(rp.x * 0.92, rp.y * 1.18);
    float dist = length(ep);
    if (dist > 0.5) discard;

    float angle = atan(ep.y, ep.x);
    // Fine irregular organic pine needle bristle modulation
    float bristle =
      0.38 +
      0.055 * sin(angle * 11.0 + vPhase * 12.0) +
      0.04 * cos(angle * 17.0 - vPhase * 9.0) +
      0.03 * sin(angle * 7.0 + vPhase * 5.0);

    float edgeFade = 1.0 - smoothstep(bristle * 0.45, bristle, dist);
    float coreSoft = exp(-dist * dist * 10.5);
    float tuftMask = clamp(edgeFade * 0.72 + coreSoft * 0.42, 0.0, 1.0);
    // Strictly zero before sprite border
    tuftMask *= smoothstep(0.5, 0.36, dist);

    // Soft top-to-bottom natural moonlight shading on each pine cluster
    float microShade = mix(0.76, 1.14, smoothstep(-0.38, 0.38, -p.y));
    vec3 col = vColor * microShade;

    // Warm golden ambient light bounce from the champagne fairy ribbon
    col += uWarmBounceColor * vWarmth * 0.46;

    // Subtle emerald-gold shimmer along active growth reveal frontier
    col = mix(col, uFrontierColor, vEdgeGlow * 0.44);

    // Hard anti-bloom clamp: strictly non-fluorescent dark Nordmann fir
    col = min(col, vec3(0.72));

    float finalAlpha = tuftMask * vAlpha * mix(0.76, 0.9, vOuterFactor);
    if (finalAlpha < 0.02) discard;

    gl_FragColor = vec4(col, finalAlpha);
  }
`;
