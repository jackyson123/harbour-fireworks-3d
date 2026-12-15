import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { ShaderPass } from "three/addons/postprocessing/ShaderPass.js";
import { CAMERA, LANE_COLORS, LANE_X, RING_Y, RING_Z, BARGE_Z } from "@/lib/scene/layout";
import { Skyline } from "@/lib/scene/skyline";
import { Water } from "@/lib/scene/water";
import { Barges } from "@/lib/scene/barges";
import { Fireworks, type BurstKind } from "@/lib/scene/fireworks";
import { glowTexture, starTexture } from "@/lib/scene/textures";

export type Quality = "low" | "high";

export interface WorldDiagnostics {
  calls: number;
  triangles: number;
  geometries: number;
  textures: number;
  programs: number;
  dpr: number;
  width: number;
  height: number;
  post: boolean;
}

const VignetteGrain = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    uStrength: { value: 0.5 },
    uTime: { value: 0 },
    uGrain: { value: 0.03 },
  },
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform float uStrength, uTime, uGrain; varying vec2 vUv;
    float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
    void main(){
      vec4 c = texture2D(tDiffuse, vUv);
      float d = distance(vUv, vec2(0.5, 0.46));
      float vig = mix(1.0, smoothstep(0.9, 0.3, d), uStrength);
      float grain = (hash(vUv * vec2(1536.0, 1024.0) + uTime) - 0.5) * uGrain;
      c.rgb = c.rgb * vig + grain;
      gl_FragColor = c;
    }`,
};

/**
 * The Victoria Harbour diorama: skyline, water, three barges, the firework
 * system and a bloom pass that only lets the hot cores glow.
 */
export class HarbourWorld {
  readonly scene = new THREE.Scene();
  readonly camera: THREE.PerspectiveCamera;
  readonly renderer: THREE.WebGLRenderer;
  readonly skyline: Skyline;
  readonly water: Water;
  readonly barges: Barges;
  readonly fireworks: Fireworks;
  private composer: EffectComposer | null = null;
  private bloom: UnrealBloomPass | null = null;
  private vignette: ShaderPass | null = null;
  private readonly quality: Quality;
  private shake = 0;
  private readonly shakeOffset = new THREE.Vector3();
  private readonly baseTarget = new THREE.Vector3();
  private disposed = false;
  private readonly disposables: Array<THREE.BufferGeometry | THREE.Material | THREE.Texture> = [];

  constructor(
    private readonly canvas: HTMLCanvasElement,
    quality: Quality,
    options: { onBurst?: (kind: BurstKind, lane: number, radius: number) => void } = {},
  ) {
    this.quality = quality;
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: quality === "high",
      powerPreference: "high-performance",
      alpha: false,
      stencil: false,
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.setClearColor(0x03070f, 1);
    this.renderer.info.autoReset = false;

    this.scene.background = new THREE.Color(0x03070f);
    this.scene.fog = new THREE.FogExp2(0x061020, 0.0012);

    this.camera = new THREE.PerspectiveCamera(CAMERA.desktop.fov, 1, 0.4, 620);

    this.addSky();
    this.addLights();

    this.skyline = new Skyline(quality);
    this.scene.add(this.skyline.group);

    this.water = new Water();
    this.scene.add(this.water.group);
    for (let lane = 0; lane < 3; lane += 1) {
      this.water.addReflectionPillar(LANE_X[lane], LANE_COLORS[lane], BARGE_Z + 3);
    }

    this.barges = new Barges(quality);
    this.scene.add(this.barges.group);

    this.fireworks = new Fireworks(quality, options.onBurst);
    this.scene.add(this.fireworks.group);

    this.setupComposer();
    this.resize(window.innerWidth, window.innerHeight);
  }

  private addSky(): void {
    const geo = new THREE.SphereGeometry(300, 32, 20);
    const mat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        uTop: { value: new THREE.Color(0x02040c) },
        uMid: { value: new THREE.Color(0x0a1a33) },
        uHorizon: { value: new THREE.Color(0x1d3f63) },
        uGlow: { value: new THREE.Color(0x2a5f8c) },
      },
      vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `
        uniform vec3 uTop, uMid, uHorizon, uGlow; varying vec3 vDir;
        void main(){
          float h = clamp(vDir.y * 0.5 + 0.5, 0.0, 1.0);
          vec3 col = mix(uHorizon, uMid, pow(max(0.0001, h), 0.55));
          col = mix(col, uTop, pow(max(0.0001, smoothstep(0.55, 1.0, h)), 0.8));
          float city = pow(max(0.0, 1.0 - abs(vDir.y) * 3.6), 2.2);
          col += uGlow * city * 0.5;
          gl_FragColor = vec4(col, 1.0);
        }`,
    });
    this.disposables.push(geo, mat);
    const sky = new THREE.Mesh(geo, mat);
    sky.frustumCulled = false;
    this.scene.add(sky);

    const starGeo = new THREE.BufferGeometry();
    const positions: number[] = [];
    let s = 99;
    const rand = () => {
      s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
      return s / 4294967296;
    };
    for (let i = 0; i < 420; i += 1) {
      const theta = rand() * Math.PI * 2;
      const phi = Math.acos(0.08 + rand() * 0.92);
      const r = 250;
      positions.push(r * Math.sin(phi) * Math.cos(theta), r * Math.cos(phi) * 0.9, r * Math.sin(phi) * Math.sin(theta));
    }
    starGeo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    const starMat = new THREE.PointsMaterial({
      map: starTexture(),
      color: 0xd6e8ff,
      size: 1.5,
      transparent: true,
      opacity: 0.8,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      fog: false,
    });
    this.disposables.push(starGeo, starMat);
    const stars = new THREE.Points(starGeo, starMat);
    stars.frustumCulled = false;
    this.scene.add(stars);
  }

  private addLights(): void {
    const hemi = new THREE.HemisphereLight(0x2a4a70, 0x05080e, 0.55);
    this.scene.add(hemi);

    const moon = new THREE.DirectionalLight(0xbcd4ff, 0.7);
    moon.position.set(-30, 50, 20);
    this.scene.add(moon);

    const warm = new THREE.DirectionalLight(0xffc98a, 0.35);
    warm.position.set(18, 16, -40);
    this.scene.add(warm);

    if (this.quality === "high") {
      for (let lane = 0; lane < 3; lane += 1) {
        const light = new THREE.PointLight(LANE_COLORS[lane], 22, 26, 2);
        light.position.set(LANE_X[lane], 4.5, BARGE_Z + 1.5);
        this.scene.add(light);
      }
    }
  }

  private setupComposer(): void {
    const size = this.renderer.getSize(new THREE.Vector2());
    const target = new THREE.WebGLRenderTarget(Math.max(1, size.x), Math.max(1, size.y), {
      type: THREE.HalfFloatType,
      samples: 0,
    });
    const composer = new EffectComposer(this.renderer, target);
    composer.addPass(new RenderPass(this.scene, this.camera));
    const bloom = new UnrealBloomPass(
      new THREE.Vector2(Math.max(1, size.x), Math.max(1, size.y)),
      this.quality === "high" ? 0.52 : 0.44,
      0.4,
      1.06,
    );
    composer.addPass(bloom);
    composer.addPass(new OutputPass());
    const vignette = new ShaderPass(VignetteGrain);
    composer.addPass(vignette);
    this.composer = composer;
    this.bloom = bloom;
    this.vignette = vignette;
    this.resize(window.innerWidth, window.innerHeight);
  }

  /** Stage the camera for the current aspect ratio (portrait pulls back). */
  private frame(aspect: number): void {
    const t = Math.max(0, Math.min(1, (aspect - 0.5) / 0.95));
    const d = CAMERA.desktop;
    const p = CAMERA.portrait;
    const lerp = (a: number, b: number) => a + (b - a) * (1 - t);
    const px = lerp(d.position[0], p.position[0]);
    const py = lerp(d.position[1], p.position[1]);
    const pz = lerp(d.position[2], p.position[2]);
    const tx = lerp(d.target[0], p.target[0]);
    const ty = lerp(d.target[1], p.target[1]);
    const tz = lerp(d.target[2], p.target[2]);
    const fov = lerp(d.fov, p.fov);
    this.camera.position.set(px, py, pz);
    this.camera.fov = fov;
    this.camera.updateProjectionMatrix();
    this.baseTarget.set(tx, ty, tz);
    this.camera.lookAt(this.baseTarget);
    const distance = Math.hypot(px - tx, py - ty, pz - tz);
    this.fireworks.setBurstScale(distance / 74);
  }

  resize(width: number, height: number): void {
    const aspect = width / Math.max(1, height);
    const dpr = Math.min(window.devicePixelRatio || 1, this.quality === "high" ? 1.9 : 1.35);
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(width, height, false);
    this.camera.aspect = aspect;
    this.frame(aspect);
    this.camera.updateProjectionMatrix();
    this.fireworks.setViewportHeight(height * dpr, this.camera.fov);
    if (this.composer) {
      this.composer.setPixelRatio(dpr);
      this.composer.setSize(width, height);
      this.bloom?.resolution.set(width, height);
    }
  }

  launch(lane: number, opts: { kind?: BurstKind; radius?: number; travel?: number; free?: boolean } = {}): void {
    this.fireworks.launch(lane, opts);
    this.barges.flash(lane);
  }

  impulse(strength: number): void {
    this.shake = Math.min(1.2, this.shake + strength);
  }

  render(dt: number, elapsed: number, now: number, fever = 0, activeLane = -1): void {
    if (this.disposed) return;
    this.shake = Math.max(0, this.shake - dt * 2.6);
    if (this.shake > 0.001) {
      const s = this.shake * this.shake * 0.55;
      this.shakeOffset.set(
        Math.sin(elapsed * 61.3) * s,
        Math.sin(elapsed * 47.7 + 1.3) * s,
        Math.sin(elapsed * 53.1 + 2.4) * s * 0.4,
      );
      this.camera.position.copy(this.camera.position).add(this.shakeOffset);
    }
    this.camera.lookAt(this.baseTarget);

    this.skyline.update(dt, elapsed);
    this.barges.update(dt, elapsed, activeLane, fever > 0.5);
    this.water.update(dt, elapsed, fever);
    this.fireworks.update(dt, elapsed, now, fever);
    if (this.vignette) this.vignette.uniforms.uTime.value = elapsed % 1000;

    this.renderer.info.reset();
    if (this.composer) this.composer.render(dt);
    else this.renderer.render(this.scene, this.camera);
  }

  get diagnostics(): WorldDiagnostics {
    const info = this.renderer.info;
    return {
      calls: info.render.calls,
      triangles: info.render.triangles,
      geometries: info.memory.geometries,
      textures: info.memory.textures,
      programs: info.programs?.length ?? 0,
      dpr: this.renderer.getPixelRatio(),
      width: this.renderer.domElement.width,
      height: this.renderer.domElement.height,
      post: this.composer !== null,
    };
  }

  /** Render once and read the framebuffer back: proof the scene is not blank. */
  sampleFrame(): { mean: number; nonBlack: number; unique: number; width: number; height: number } {
    this.renderer.info.reset();
    if (this.composer) this.composer.render(1 / 60);
    else this.renderer.render(this.scene, this.camera);
    const gl = this.renderer.getContext();
    const w = gl.drawingBufferWidth;
    const h = gl.drawingBufferHeight;
    const pixels = new Uint8Array(w * h * 4);
    gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
    let sum = 0;
    let nonBlack = 0;
    const buckets = new Set<number>();
    const step = 4 * 7;
    let count = 0;
    for (let i = 0; i < pixels.length; i += step) {
      const r = pixels[i];
      const g = pixels[i + 1];
      const b = pixels[i + 2];
      const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      sum += lum;
      if (lum > 10) nonBlack += 1;
      buckets.add(((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4));
      count += 1;
    }
    return {
      mean: count ? sum / count : 0,
      nonBlack: count ? nonBlack / count : 0,
      unique: buckets.size,
      width: w,
      height: h,
    };
  }

  rebuildAfterContextRestore(): void {
    this.setupComposer();
  }

  dispose(): void {
    this.disposed = true;
    this.fireworks.dispose();
    this.barges.dispose();
    this.water.dispose();
    this.skyline.dispose();
    for (const item of this.disposables) item.dispose();
    this.composer?.dispose();
    this.renderer.dispose();
    this.scene.clear();
  }

  get canvasElement(): HTMLCanvasElement {
    return this.canvas;
  }

  get ringPositionY(): number {
    return RING_Y;
  }

  get ringPositionZ(): number {
    return RING_Z;
  }

  glowTexture(): THREE.Texture {
    return glowTexture();
  }
}
