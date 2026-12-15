import * as THREE from "three";
import { streakTexture } from "@/lib/scene/textures";

/**
 * Victoria Harbour water: one shader plane with drawn ripples, broken city
 * reflections near the far shore, lamp glints, and per-barge light pillars.
 */
export class Water {
  readonly group = new THREE.Group();
  private readonly material: THREE.ShaderMaterial;
  private readonly pools: Array<{ mesh: THREE.Mesh; base: number; phase: number }> = [];
  private readonly disposables: Array<THREE.BufferGeometry | THREE.Material> = [];

  constructor() {
    const geo = new THREE.PlaneGeometry(560, 220, 1, 1);
    this.material = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uFever: { value: 0 },
        uDeep: { value: new THREE.Color(0x02070f) },
        uShallow: { value: new THREE.Color(0x0a2138) },
        uCityGlow: { value: new THREE.Color(0x1d4a74) },
      },
      vertexShader: /* glsl */ `
        varying vec3 vWorld;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorld = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }`,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform float uFever;
        uniform vec3 uDeep, uShallow, uCityGlow;
        varying vec3 vWorld;

        float hash21(vec2 p) {
          p = fract(p * vec2(123.34, 456.21));
          p += dot(p, p + 45.32);
          return fract(p.x * p.y);
        }
        float vnoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          float a = hash21(i);
          float b = hash21(i + vec2(1.0, 0.0));
          float c = hash21(i + vec2(0.0, 1.0));
          float d = hash21(i + vec2(1.0, 1.0));
          return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
        }

        void main() {
          float t = uTime;
          float far = smoothstep(-4.0, -70.0, vWorld.z);
          vec3 col = mix(uDeep, uShallow, pow(max(0.0001, far), 1.35));

          // slow swell
          vec2 p = vec2(vWorld.x * 0.11, vWorld.z * 0.04);
          float swell = vnoise(p + vec2(t * 0.06, t * 0.17)) * 0.55
                      + vnoise(p * 2.3 - vec2(t * 0.1, t * 0.24)) * 0.45;
          col += vec3(0.012, 0.035, 0.06) * swell * (0.2 + far * 0.7);

          // broken vertical reflections of the city lights
          float band = smoothstep(-4.0, -40.0, vWorld.z) * (1.0 - smoothstep(-54.0, -70.0, vWorld.z));
          float column = vnoise(vec2(vWorld.x * 0.55, vWorld.z * 0.05 + t * 0.03));
          float columnMask = smoothstep(0.52, 0.78, column);
          float streak = vnoise(vec2(vWorld.x * 2.4, vWorld.z * 0.55 + t * 0.18));
          float streak2 = vnoise(vec2(vWorld.x * 6.2 + 7.0, vWorld.z * 1.9 - t * 0.26));
          float shimmer = pow(max(0.0, streak * 0.6 + streak2 * 0.4), 2.6);
          col += uCityGlow * band * columnMask * (0.05 + shimmer * 0.85);
          col += vec3(0.36, 0.22, 0.1) * band * shimmer * 0.3 * columnMask;

          // lamp glints on the near water
          float glint = pow(max(0.0, vnoise(vec2(vWorld.x * 5.2, vWorld.z * 1.7 + t * 0.4)) - 0.66), 2.0);
          col += vec3(1.0, 0.74, 0.4) * glint * 1.1 * (0.12 + band * 0.5);

          // fever warms the whole harbour
          col += vec3(0.1, 0.025, 0.09) * uFever * band * 0.6;

          gl_FragColor = vec4(col, 1.0);
        }`,
    });
    this.disposables.push(geo, this.material);
    const mesh = new THREE.Mesh(geo, this.material);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(0, 0, 12);
    mesh.name = "harbour-water";
    this.group.add(mesh);

    this.buildCityReflections();
  }

  /** Vertical smears of city light lying on the water under the skyline. */
  private buildCityReflections(): void {
    const tex = streakTexture();
    const groups: Array<{ color: number; count: number; z: number; len: number; opacity: number }> = [
      { color: 0xffb066, count: 18, z: -50, len: 11, opacity: 0.26 },
      { color: 0x7fc4ff, count: 10, z: -48, len: 9, opacity: 0.18 },
      { color: 0xff79c8, count: 7, z: -46, len: 7, opacity: 0.16 },
    ];
    let seed = 5150;
    const rand = () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    for (const group of groups) {
      const mat = new THREE.MeshBasicMaterial({
        map: tex,
        color: group.color,
        transparent: true,
        opacity: group.opacity,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      });
      const geos: THREE.BufferGeometry[] = [];
      for (let i = 0; i < group.count; i += 1) {
        const width = 0.3 + rand() * 0.9;
        const length = group.len * (0.5 + rand() * 0.9);
        const q = new THREE.PlaneGeometry(width, length);
        q.rotateX(-Math.PI / 2);
        q.translate((rand() - 0.5) * 240, 0, group.z + rand() * 8);
        geos.push(q);
      }
      if (!geos.length) continue;
      // merge all quads into one geometry
      const total = geos.reduce((sum, g) => sum + g.attributes.position.count, 0);
      const position = new Float32Array(total * 3);
      const uv = new Float32Array(total * 2);
      const index: number[] = [];
      let offset = 0;
      for (const g of geos) {
        const p = g.attributes.position.array as Float32Array;
        const u = g.attributes.uv.array as Float32Array;
        position.set(p, offset * 3);
        uv.set(u, offset * 2);
        const idx = g.index?.array;
        if (idx) {
          for (let k = 0; k < idx.length; k += 1) index.push((idx[k] as number) + offset);
        }
        offset += g.attributes.position.count;
        g.dispose();
      }
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute("position", new THREE.BufferAttribute(position, 3));
      geometry.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
      geometry.setIndex(index);
      this.disposables.push(geometry, mat);
      const mesh = new THREE.Mesh(geometry, mat);
      mesh.renderOrder = 2;
      this.group.add(mesh);
      this.pools.push({ mesh, base: group.opacity, phase: rand() * 6 });
    }
  }

  /** A shimmering light pillar on the water, one per barge. */
  addReflectionPillar(x: number, color: number, z = 2): void {
    const tex = streakTexture();
    const mat = new THREE.MeshBasicMaterial({
      map: tex,
      color,
      transparent: true,
      opacity: 0.22,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    const geo = new THREE.PlaneGeometry(4.2, 34);
    this.disposables.push(mat, geo);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(x, 0.06, z + 8);
    mesh.renderOrder = 2;
    this.group.add(mesh);
    this.pools.push({ mesh, base: 0.22, phase: x * 0.7 });
  }

  update(_dt: number, elapsed: number, fever = 0): void {
    this.material.uniforms.uTime.value = elapsed;
    this.material.uniforms.uFever.value = fever;
    for (const pool of this.pools) {
      const flicker = 0.78 + Math.sin(elapsed * 1.7 + pool.phase) * 0.14 + Math.sin(elapsed * 4.3 + pool.phase * 2) * 0.06;
      const mat = pool.mesh.material as THREE.MeshBasicMaterial;
      mat.opacity = pool.base * flicker * (1 + fever * 0.8);
    }
  }

  dispose(): void {
    for (const item of this.disposables) item.dispose();
    this.group.clear();
  }
}
