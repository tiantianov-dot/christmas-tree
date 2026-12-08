export const snowBokehVertexShader = /* glsl */ `
  attribute float aSize;
  attribute float aSpeed;
  attribute float aPhase;
  attribute float aBokeh;
  attribute float aOpacity;

  uniform float uTime;
  uniform float uPixelRatio;
  uniform float uVolumeHeight;
  uniform float uPartyMode;

  varying float vBokeh;
  varying float vOpacity;
  varying float vPhase;

  void main() {
    vec3 pos = position;

    // Gentle snow fall acceleration in partyMode
    float speedFactor = 1.0 + uPartyMode * 0.48;
    float fallDistance = uTime * aSpeed * speedFactor;
    float halfH = uVolumeHeight * 0.5;

    // Seamless vertical wrap across the snow volume
    pos.y = mod(pos.y - fallDistance + halfH, uVolumeHeight) - halfH;

    // Graceful winter air-current drift
    float driftFreq = 0.35 + aSpeed * 0.35;
    pos.x += sin(uTime * driftFreq + aPhase) * (0.28 + aBokeh * 0.25);
    pos.z += cos(uTime * driftFreq * 0.8 + aPhase * 1.4) * (0.22 + aBokeh * 0.2);

    vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
    gl_Position = projectionMatrix * mvPosition;

    // Softly fade snow near top/bottom volume bounds so wrap is invisible
    float verticalFade = smoothstep(-halfH, -halfH + 1.4, pos.y) * (1.0 - smoothstep(halfH - 1.4, halfH, pos.y));
    // Fade foreground flakes if they get too close to the camera lens
    float nearFade = smoothstep(1.2, 3.2, -mvPosition.z);

    float distScale = 240.0 / max(-mvPosition.z, 1.2);
    float maxPt = mix(14.0, 58.0, aBokeh);
    gl_PointSize = clamp(aSize * distScale * uPixelRatio, 1.2, maxPt);

    vBokeh = aBokeh;
    vOpacity = aOpacity * verticalFade * nearFade;
    vPhase = aPhase;
  }
`;

export const snowBokehFragmentShader = /* glsl */ `
  uniform vec3 uSnowFarColor;
  uniform vec3 uSnowBokehColor;

  varying float vBokeh;
  varying float vOpacity;
  varying float vPhase;

  void main() {
    if (vOpacity < 0.005) discard;

    vec2 uv = gl_PointCoord - 0.5;
    float r = length(uv);
    if (r > 0.5) discard;

    // Distant flakes: delicate soft crystalline dot
    float farMask = exp(-r * r * 14.0);

    // Foreground bokeh: photographic shallow-DOF circular lens disk with soft spherical edge ring
    float diskBody = 1.0 - smoothstep(0.32, 0.49, r);
    float rimHighlight = exp(-pow((r - 0.36) * 11.0, 2.0)) * 0.26;
    float bokehMask = clamp(diskBody * 0.72 + rimHighlight, 0.0, 1.0);

    float mask = mix(farMask, bokehMask, vBokeh);
    vec3 color = mix(uSnowFarColor, uSnowBokehColor, vBokeh);

    // Subtle cool-warm sparkle variation, strictly capped below bloom threshold
    color *= mix(0.88, 1.0, 0.5 + 0.5 * sin(vPhase * 5.0));
    color = min(color, vec3(0.68));

    float alpha = mask * vOpacity;
    if (alpha < 0.005) discard;

    gl_FragColor = vec4(color, alpha);
  }
`;
