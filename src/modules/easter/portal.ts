import * as THREE from 'three';

/**
 * 舷窗玻璃上画的东西（一块 shader 材质搞定）：
 *   uOpen = 0  缓慢漂移、闪烁的星空（和驾驶舱窗外同一种：黑底、冷白小星星、少量暖白）
 *   uOpen → 1  亮绿色旋转漩涡从中心展开，边缘一圈更亮的光
 * 漩涡默认用代码画；uMode = 1 用图片（慢慢转），2 用视频。
 * 玻璃的 UV 要铺满 0–1（圆心在 0.5, 0.5），SCENE_SPEC 里写过。
 */
export interface PortalColors {
  core: string;
  swirl: string;
  deep: string;
  glow: string;
}

export function makePortalMaterial(colors: PortalColors): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uOpen: { value: 0 },
      uSpin: { value: 1 },
      uMode: { value: 0 },
      uMap: { value: null },
      uCore: { value: new THREE.Color(colors.core) },
      uSwirl: { value: new THREE.Color(colors.swirl) },
      uDeep: { value: new THREE.Color(colors.deep) },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uOpen;
      uniform float uSpin;
      uniform int uMode;
      uniform sampler2D uMap;
      uniform vec3 uCore;
      uniform vec3 uSwirl;
      uniform vec3 uDeep;
      varying vec2 vUv;

      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float noise(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
      }

      // 一层星星：格子里随机放一颗，整层慢慢往一个方向漂
      vec3 stars(vec2 uv, float scale, vec2 drift, float size) {
        vec2 p = uv * scale + drift * uTime;
        vec2 cell = floor(p);
        vec2 f = fract(p) - 0.5;
        float h = hash(cell);
        if (h < 0.78) return vec3(0.0);
        vec2 off = (vec2(hash(cell + 1.7), hash(cell + 9.3)) - 0.5) * 0.6;
        float d = length(f - off);
        float twinkle = 0.5 + 0.5 * sin(uTime * (0.6 + h * 1.6) + h * 50.0);
        float s = smoothstep(size * (0.5 + h), 0.0, d) * (0.45 + 0.55 * twinkle);
        vec3 c = hash(cell + 3.1) > 0.9 ? vec3(1.0, 0.9, 0.72) : vec3(0.96, 0.96, 0.97);
        return c * s;
      }

      vec3 starfield(vec2 uv) {
        vec3 col = mix(vec3(0.02, 0.024, 0.043), vec3(0.035, 0.05, 0.11), smoothstep(0.8, -0.6, uv.y));
        col += stars(uv, 9.0, vec2(0.05, 0.012), 0.09) * 0.55;
        col += stars(uv + 3.7, 5.0, vec2(0.09, 0.02), 0.1);
        col += stars(uv + 8.1, 3.0, vec2(0.15, 0.035), 0.08) * 1.2;
        return col;
      }

      vec3 swirl(vec2 c, float r, float a) {
        if (uMode == 1) {
          float t = -uTime * 1.6 * uSpin;
          vec2 q = mat2(cos(t), -sin(t), sin(t), cos(t)) * c;
          return texture2D(uMap, q + 0.5).rgb;
        }
        if (uMode == 2) return texture2D(uMap, c + 0.5).rgb;
        float t = uTime * uSpin;
        // 螺旋：角度 + 半径的对数（越靠中心卷得越紧），随时间转
        float tw = a * 2.0 + log(r + 0.04) * 4.5 + t * 3.2;
        // 花纹的噪声要绕一圈首尾接上：atan 在左边水平方向会从 π 跳到 −π，直接拿 tw 当坐标会在那里断开成一根横线。
        // 所以把 tw 放到一个圆上取样（a 转一圈 tw 变 4π，tw * 0.5 正好转一整圈，接得上）
        vec2 ring = vec2(cos(tw * 0.5), sin(tw * 0.5)) * 2.6;
        float n = noise(ring + vec2(r * 6.0 - t * 1.5, r * 2.0)) * 1.6 + noise(c * 9.0 + t * 0.7) * 0.6;
        float band = 0.5 + 0.5 * sin(tw * 3.0 + n * 2.5);
        float fine = 0.5 + 0.5 * sin(tw * 9.0 + n * 4.0 - t * 2.0);
        vec3 col = mix(uDeep, uSwirl, smoothstep(0.15, 0.95, band));
        col = mix(col, uCore, smoothstep(0.75, 1.0, fine) * 0.45);
        // 中心最亮，像一口发光的井
        col += uCore * smoothstep(0.42, 0.0, r) * 0.9;
        return col;
      }

      void main() {
        vec2 c = vUv - 0.5;
        float r = length(c) * 2.0; // 0 = 圆心，1 = 玻璃边
        float a = atan(c.y, c.x);
        vec3 col = starfield(c * 1.6);
        if (uOpen > 0.001) {
          // 展开的边缘：轻微抖动的圆，往外一点点超过玻璃边缘（只在玻璃里显示）
          float R = uOpen * 1.08 + 0.03 * sin(a * 7.0 + uTime * 5.0) * uOpen;
          float inside = smoothstep(R, R - 0.1, r);
          col = mix(col, swirl(c, r, a), inside);
          // 边缘一圈亮光
          float rim = exp(-pow((r - R + 0.04) / 0.06, 2.0)) * min(uOpen * 2.0, 1.0);
          col += mix(uSwirl, uCore, 0.5) * rim * 1.4;
        }
        gl_FragColor = vec4(col, 1.0);
        #include <colorspace_fragment>
      }`,
  });
}

/** 舷窗周围溢出来的柔和绿光：一块比玻璃大的面片，叠加混合，中间（玻璃里面）留空 */
export function makeGlowMaterial(color: string, innerRatio: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uOpen: { value: 0 },
      uStrength: { value: 1 },
      uInner: { value: innerRatio },
      uColor: { value: new THREE.Color(color) },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uOpen;
      uniform float uStrength;
      uniform float uInner;
      uniform vec3 uColor;
      varying vec2 vUv;
      void main() {
        float r = length(vUv - 0.5) * 2.0;
        float outer = smoothstep(1.0, uInner, r);
        float inner = smoothstep(uInner * 0.85, uInner * 1.05, r);
        float pulse = 0.85 + 0.15 * sin(uTime * 4.0);
        float a = outer * outer * inner * uOpen * uStrength * pulse * 0.9;
        gl_FragColor = vec4(uColor * a, a);
        #include <colorspace_fragment>
      }`,
  });
}
