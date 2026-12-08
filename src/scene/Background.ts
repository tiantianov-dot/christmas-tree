import * as THREE from 'three';
import { THEME } from '../config/theme';
import { snowBokehFragmentShader, snowBokehVertexShader } from '../shaders/snowBokeh.glsl';

function createSeededRandom(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export class Background {
  public readonly group = new THREE.Group();

  private readonly skyMesh: THREE.Mesh;
  private readonly skyMaterial: THREE.ShaderMaterial;
  private readonly starsPoints: THREE.Points;
  private readonly starsMaterial: THREE.ShaderMaterial;
  private readonly snowPoints: THREE.Points;
  private readonly snowMaterial: THREE.ShaderMaterial;
  private readonly groundMesh: THREE.Mesh;
  private readonly groundMaterial: THREE.ShaderMaterial;

  constructor(pixelRatio: number) {
    const rand = createSeededRandom(20261225);

    // 1. Deep midnight-blue radial gradient backdrop (screen-centered vignette)
    this.skyMaterial = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      depthTest: false,
      uniforms: {
        uCenterColor: { value: new THREE.Color(THEME.colors.bgCenter) },
        uMidColor: { value: new THREE.Color(THEME.colors.bgMid) },
        uEdgeColor: { value: new THREE.Color(THEME.colors.bgEdge) },
        uGlowStrength: { value: 0.25 },
      },
      vertexShader: /* glsl */ `
        varying vec2 vNdc;
        void main() {
          vec4 clipPos = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          gl_Position = clipPos;
          vNdc = clipPos.xy / max(clipPos.w, 0.0001);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uCenterColor;
        uniform vec3 uMidColor;
        uniform vec3 uEdgeColor;
        uniform float uGlowStrength;
        varying vec2 vNdc;

        void main() {
          // Royal velvet midnight-blue radial halo gently cradling the Christmas tree
          vec2 centered = vec2(vNdc.x * 0.92, (vNdc.y - 0.05) * 0.72);
          float d = length(centered);

          vec3 col = mix(uCenterColor * 1.45, uMidColor * 1.25, smoothstep(0.0, 0.58, d));
          col = mix(col, uEdgeColor, smoothstep(0.52, 1.22, d));

          // Whisper of atmospheric indigo-gold depth behind the tree once lit
          float treeAura = exp(-d * d * 4.4) * uGlowStrength;
          col += vec3(0.018, 0.024, 0.042) * treeAura;

          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    this.skyMesh = new THREE.Mesh(new THREE.SphereGeometry(48, 28, 20), this.skyMaterial);
    this.skyMesh.renderOrder = -10;
    this.group.add(this.skyMesh);

    // 2. Delicate distant midnight sky stars (220 particles, strictly non-blooming)
    const starCount = THEME.particles.skyStarCount;
    const starPos = new Float32Array(starCount * 3);
    const starSize = new Float32Array(starCount);
    const starPhase = new Float32Array(starCount);

    for (let i = 0; i < starCount; i++) {
      const theta = rand() * Math.PI * 2;
      const phi = Math.acos(0.05 + rand() * 0.92); // upper hemisphere & horizon band
      const radius = 26 + rand() * 14;
      starPos[i * 3] = radius * Math.sin(phi) * Math.cos(theta);
      starPos[i * 3 + 1] = radius * Math.cos(phi) - 2.0;
      starPos[i * 3 + 2] = radius * Math.sin(phi) * Math.sin(theta);
      starSize[i] = 0.06 + rand() * 0.11;
      starPhase[i] = rand() * Math.PI * 2;
    }

    const starGeom = new THREE.BufferGeometry();
    starGeom.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
    starGeom.setAttribute('aSize', new THREE.BufferAttribute(starSize, 1));
    starGeom.setAttribute('aPhase', new THREE.BufferAttribute(starPhase, 1));

    this.starsMaterial = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: { value: 0 },
        uPixelRatio: { value: pixelRatio },
      },
      vertexShader: /* glsl */ `
        attribute float aSize;
        attribute float aPhase;
        uniform float uTime;
        uniform float uPixelRatio;
        varying float vAlpha;
        void main() {
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mv;
          float twinkle = 0.45 + 0.55 * sin(uTime * 1.15 + aPhase);
          gl_PointSize = clamp(aSize * (340.0 / max(-mv.z, 1.0)) * uPixelRatio, 1.0, 5.5);
          vAlpha = twinkle * 0.48;
        }
      `,
      fragmentShader: /* glsl */ `
        varying float vAlpha;
        void main() {
          vec2 uv = gl_PointCoord - 0.5;
          float r2 = dot(uv, uv);
          if (r2 > 0.25) discard;
          float mask = exp(-r2 * 22.0);
          vec3 col = vec3(0.54, 0.62, 0.72);
          gl_FragColor = vec4(col, mask * vAlpha);
        }
      `,
    });
    this.starsPoints = new THREE.Points(starGeom, this.starsMaterial);
    this.starsPoints.renderOrder = -5;
    this.group.add(this.starsPoints);

    // 3. Dual-layer snow: distant delicate snow + foreground large aperture bokeh snow
    const farCount = THEME.particles.snowFarCount;
    const nearCount = THEME.particles.snowNearCount;
    const totalSnow = farCount + nearCount;

    const snowPos = new Float32Array(totalSnow * 3);
    const snowSize = new Float32Array(totalSnow);
    const snowSpeed = new Float32Array(totalSnow);
    const snowPhase = new Float32Array(totalSnow);
    const snowBokeh = new Float32Array(totalSnow);
    const snowOpacity = new Float32Array(totalSnow);

    const volumeHeight = 12.0;

    // Distant & midground gentle snowfall
    for (let i = 0; i < farCount; i++) {
      const r = 2.6 + Math.sqrt(rand()) * 11.5;
      const angle = rand() * Math.PI * 2;
      snowPos[i * 3] = Math.cos(angle) * r;
      snowPos[i * 3 + 1] = (rand() - 0.5) * volumeHeight;
      snowPos[i * 3 + 2] = Math.sin(angle) * r;

      snowSize[i] = 0.042 + rand() * 0.068;
      snowSpeed[i] = 0.24 + rand() * 0.34;
      snowPhase[i] = rand() * Math.PI * 2;
      snowBokeh[i] = 0.0;
      snowOpacity[i] = 0.26 + rand() * 0.38;
    }

    // Foreground shallow-DOF lens bokeh snowflakes orbiting the outer ring near camera
    for (let j = 0; j < nearCount; j++) {
      const i = farCount + j;
      const r = 5.4 + rand() * 5.2;
      const angle = rand() * Math.PI * 2;
      snowPos[i * 3] = Math.cos(angle) * r;
      snowPos[i * 3 + 1] = (rand() - 0.5) * volumeHeight;
      snowPos[i * 3 + 2] = Math.sin(angle) * r;

      snowSize[i] = 0.16 + rand() * 0.28;
      snowSpeed[i] = 0.36 + rand() * 0.36;
      snowPhase[i] = rand() * Math.PI * 2;
      snowBokeh[i] = 1.0;
      snowOpacity[i] = 0.1 + rand() * 0.14;
    }

    const snowGeom = new THREE.BufferGeometry();
    snowGeom.setAttribute('position', new THREE.BufferAttribute(snowPos, 3));
    snowGeom.setAttribute('aSize', new THREE.BufferAttribute(snowSize, 1));
    snowGeom.setAttribute('aSpeed', new THREE.BufferAttribute(snowSpeed, 1));
    snowGeom.setAttribute('aPhase', new THREE.BufferAttribute(snowPhase, 1));
    snowGeom.setAttribute('aBokeh', new THREE.BufferAttribute(snowBokeh, 1));
    snowGeom.setAttribute('aOpacity', new THREE.BufferAttribute(snowOpacity, 1));

    this.snowMaterial = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.NormalBlending,
      uniforms: {
        uTime: { value: 0 },
        uPixelRatio: { value: pixelRatio },
        uVolumeHeight: { value: volumeHeight },
        uPartyMode: { value: 0 },
        uSnowFarColor: { value: new THREE.Color('#B8CAE0') },
        uSnowBokehColor: { value: new THREE.Color('#D4DFEC') },
      },
      vertexShader: snowBokehVertexShader,
      fragmentShader: snowBokehFragmentShader,
    });
    this.snowPoints = new THREE.Points(snowGeom, this.snowMaterial);
    this.snowPoints.renderOrder = 6;
    this.group.add(this.snowPoints);

    // 4. Soft midnight snow-floor glow halo beneath the tree base
    this.groundMaterial = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.NormalBlending,
      uniforms: {
        uReveal: { value: 0 },
        uTime: { value: 0 },
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uReveal;
        uniform float uTime;
        varying vec2 vUv;
        void main() {
          vec2 p = (vUv - 0.5) * 2.0;
          float r = length(p);
          if (r > 1.0) discard;

          // Seamless vanishing edge + delicate moonlit frost & warm champagne bounce under boughs
          float edgeFade = smoothstep(1.0, 0.25, r);
          float outerGlow = exp(-r * r * 5.2) * edgeFade;
          float warmPool = exp(-pow((r - 0.36) * 3.4, 2.0)) * edgeFade;

          vec3 snowBlue = vec3(0.05, 0.11, 0.2);
          vec3 warmGold = vec3(0.32, 0.23, 0.11);
          vec3 col = mix(snowBlue, warmGold, warmPool * 0.62);
          col = min(col, vec3(0.42));

          float pulse = 0.94 + 0.06 * sin(uTime * 1.1);
          float alpha = outerGlow * (0.22 + warmPool * 0.24) * uReveal * pulse;
          gl_FragColor = vec4(col, alpha);
        }
      `,
    });
    this.groundMesh = new THREE.Mesh(new THREE.CircleGeometry(2.65, 48), this.groundMaterial);
    this.groundMesh.rotation.x = -Math.PI / 2;
    this.groundMesh.position.y = THEME.tree.baseY - THEME.tree.trunkHeight * 0.56;
    this.groundMesh.renderOrder = -1;
    this.group.add(this.groundMesh);
  }

  public setPixelRatio(pixelRatio: number): void {
    this.starsMaterial.uniforms.uPixelRatio.value = pixelRatio;
    this.snowMaterial.uniforms.uPixelRatio.value = pixelRatio;
  }

  public setReveal(progress: number): void {
    const clamped = Math.min(1, Math.max(0, progress));
    this.groundMaterial.uniforms.uReveal.value = clamped;
    this.skyMaterial.uniforms.uGlowStrength.value = 0.22 + clamped * 0.65;
  }

  public setPartyMode(value: number): void {
    this.snowMaterial.uniforms.uPartyMode.value = value;
  }

  public update(elapsed: number): void {
    this.starsMaterial.uniforms.uTime.value = elapsed;
    this.snowMaterial.uniforms.uTime.value = elapsed;
    this.groundMaterial.uniforms.uTime.value = elapsed;
  }

  public dispose(): void {
    this.skyMesh.geometry.dispose();
    this.skyMaterial.dispose();
    this.starsPoints.geometry.dispose();
    this.starsMaterial.dispose();
    this.snowPoints.geometry.dispose();
    this.snowMaterial.dispose();
    this.groundMesh.geometry.dispose();
    this.groundMaterial.dispose();
  }
}
