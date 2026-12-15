import * as THREE from "three";
import { LANE_COLORS, LANE_X, RING_Y, RING_Z, BARGE_Z } from "@/lib/scene/layout";
import { glowTexture, streakTexture } from "@/lib/scene/textures";

/**
 * Everything that burns: pooled firework shells (chrysanthemum, bauhinia,
 * ring, willow, palm, double), rockets with trails, the launch beams, and the
 * glowing timing rings the player aims at.
 *
 * All buffers are pre-allocated and reused — no allocation happens in update().
 */

export type BurstKind = "chrysanthemum" | "bauhinia" | "ring" | "willow" | "palm" | "double";

const MAX_PARTICLES = 240;
const GHOSTS = 2;
const MAX_SHELLS = 9;
const MAX_ROCKETS = 5;
const MAX_FLASHES = 9;
const MAX_RINGS = 9;

const POINT_VERT = /* glsl */ `
  attribute float aSize;
  attribute float aAlpha;
  attribute vec3 aColor;
  varying vec3 vColor;
  varying float vAlpha;
  uniform float uViewportScale;
  void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mv;
    float dist = max(2.0, -mv.z);
    gl_PointSize = clamp(aSize * uViewportScale / dist, 1.0, 72.0);
    vColor = aColor;
    vAlpha = aAlpha;
  }
`;

const POINT_FRAG = /* glsl */ `
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    vec2 d = gl_PointCoord - vec2(0.5);
    float r = length(d);
    if (r > 0.5) discard;
    float a = pow(max(0.0, 1.0 - r * 2.0), 1.55);
    float core = pow(max(0.0, 1.0 - r * 3.3), 3.0);
    vec3 col = vColor * (0.9 + core * 1.7) + vec3(core * 0.85);
    gl_FragColor = vec4(col, a * vAlpha);
  }
`;

interface Shell {
  points: THREE.Points;
  geo: THREE.BufferGeometry;
  mat: THREE.ShaderMaterial;
  pos: Float32Array;
  vel: Float32Array;
  col: Float32Array;
  size: Float32Array;
  life: Float32Array;
  maxLife: Float32Array;
  alpha: Float32Array;
  bufferPos: Float32Array;
  bufferColor: Float32Array;
  bufferSize: Float32Array;
  bufferAlpha: Float32Array;
  count: number;
  active: boolean;
  gravity: number;
  drag: number;
  age: number;
}

interface Rocket {
  sprite: THREE.Sprite;
  spriteMat: THREE.SpriteMaterial;
  trail: THREE.Points;
  trailGeo: THREE.BufferGeometry;
  trailMat: THREE.ShaderMaterial;
  trailPos: Float32Array;
  trailCol: Float32Array;
  trailSize: Float32Array;
  trailAlpha: Float32Array;
  history: Float32Array;
  from: THREE.Vector3;
  to: THREE.Vector3;
  t: number;
  duration: number;
  active: boolean;
  color: THREE.Color;
  kind: BurstKind;
  radius: number;
  lane: number;
}

interface Flash {
  sprite: THREE.Sprite;
  mat: THREE.SpriteMaterial;
  life: number;
  maxLife: number;
  baseScale: number;
  active: boolean;
}

interface RingView {
  group: THREE.Group;
  target: THREE.Mesh;
  targetMat: THREE.MeshBasicMaterial;
  inner: THREE.Mesh;
  innerMat: THREE.MeshBasicMaterial;
  approach: THREE.Mesh;
  approachMat: THREE.MeshBasicMaterial;
  core: THREE.Sprite;
  coreMat: THREE.SpriteMaterial;
  noteId: number;
  lane: number;
  noteTime: number;
  bauhinia: boolean;
  state: "idle" | "live" | "hit" | "miss";
  timer: number;
}

export interface FireworksDiagnostics {
  shells: number;
  rockets: number;
  rings: number;
  particles: number;
}

export class Fireworks {
  readonly group = new THREE.Group();
  private readonly shells: Shell[] = [];
  private readonly rockets: Rocket[] = [];
  private readonly flashes: Flash[] = [];
  private readonly rings: RingView[] = [];
  private readonly beams: Array<{ mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial; glow: THREE.Sprite; glowMat: THREE.SpriteMaterial; lane: number }> = [];
  private readonly viewportUniform = { value: 1000 };
  private readonly disposables: Array<THREE.BufferGeometry | THREE.Material> = [];
  private readonly pointMat: THREE.ShaderMaterial;
  private readonly ringGeo: THREE.BufferGeometry;
  private readonly innerGeo: THREE.BufferGeometry;
  private readonly approachGeo: THREE.BufferGeometry;
  private readonly scratch = new THREE.Vector3();
  private readonly quality: "low" | "high";
  private burstScale = 1;
  private seed = 1337;
  private ambientTimer = 0.6;
  private readonly onBurst?: (kind: BurstKind, lane: number, radius: number) => void;

  constructor(quality: "low" | "high", onBurst?: (kind: BurstKind, lane: number, radius: number) => void) {
    this.quality = quality;
    this.onBurst = onBurst;

    this.pointMat = new THREE.ShaderMaterial({
      uniforms: { uViewportScale: this.viewportUniform },
      vertexShader: POINT_VERT,
      fragmentShader: POINT_FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.disposables.push(this.pointMat);

    for (let i = 0; i < MAX_SHELLS; i += 1) this.shells.push(this.makeShell(i));
    for (let i = 0; i < MAX_ROCKETS; i += 1) this.rockets.push(this.makeRocket());
    for (let i = 0; i < MAX_FLASHES; i += 1) this.flashes.push(this.makeFlash());
    this.ringGeo = new THREE.TorusGeometry(2.75, 0.1, 8, 64);
    this.innerGeo = new THREE.TorusGeometry(1.0, 0.05, 8, 40);
    this.approachGeo = new THREE.TorusGeometry(2.75, 0.03, 6, 48);
    this.disposables.push(this.ringGeo, this.innerGeo, this.approachGeo);
    for (let i = 0; i < MAX_RINGS; i += 1) this.rings.push(this.makeRing(i));
    for (let lane = 0; lane < 3; lane += 1) this.beams.push(this.makeBeam(lane));
  }

  private rand(): number {
    this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0;
    return this.seed / 4294967296;
  }

  private makeShell(index: number): Shell {
    const total = MAX_PARTICLES * (1 + GHOSTS);
    const geo = new THREE.BufferGeometry();
    const bufferPos = new Float32Array(total * 3);
    const bufferColor = new Float32Array(total * 3);
    const bufferSize = new Float32Array(total);
    const bufferAlpha = new Float32Array(total);
    geo.setAttribute("position", new THREE.BufferAttribute(bufferPos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute("aColor", new THREE.BufferAttribute(bufferColor, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute("aSize", new THREE.BufferAttribute(bufferSize, 1).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute("aAlpha", new THREE.BufferAttribute(bufferAlpha, 1).setUsage(THREE.DynamicDrawUsage));
    geo.setDrawRange(0, 0);
    const mat = this.pointMat.clone();
    const points = new THREE.Points(geo, mat);
    points.frustumCulled = false;
    points.name = `shell:${index}`;
    points.visible = false;
    this.group.add(points);

    return {
      points,
      geo,
      mat,
      pos: new Float32Array(MAX_PARTICLES * 3),
      vel: new Float32Array(MAX_PARTICLES * 3),
      col: new Float32Array(MAX_PARTICLES * 3),
      size: new Float32Array(MAX_PARTICLES),
      life: new Float32Array(MAX_PARTICLES),
      maxLife: new Float32Array(MAX_PARTICLES),
      alpha: new Float32Array(MAX_PARTICLES),
      bufferPos,
      bufferColor,
      bufferSize,
      bufferAlpha,
      count: 0,
      active: false,
      gravity: 8,
      drag: 0.5,
      age: 0,
    };
  }

  private makeRocket(): Rocket {
    const spriteMat = new THREE.SpriteMaterial({
      map: glowTexture(),
      color: 0xffffff,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      opacity: 0,
    });
    const sprite = new THREE.Sprite(spriteMat);
    sprite.scale.setScalar(2.6);
    sprite.visible = false;
    this.group.add(sprite);

    const N = 34;
    const trailGeo = new THREE.BufferGeometry();
    const trailPos = new Float32Array(N * 3);
    const trailCol = new Float32Array(N * 3);
    const trailSize = new Float32Array(N);
    const trailAlpha = new Float32Array(N);
    trailGeo.setAttribute("position", new THREE.BufferAttribute(trailPos, 3).setUsage(THREE.DynamicDrawUsage));
    trailGeo.setAttribute("aColor", new THREE.BufferAttribute(trailCol, 3).setUsage(THREE.DynamicDrawUsage));
    trailGeo.setAttribute("aSize", new THREE.BufferAttribute(trailSize, 1).setUsage(THREE.DynamicDrawUsage));
    trailGeo.setAttribute("aAlpha", new THREE.BufferAttribute(trailAlpha, 1).setUsage(THREE.DynamicDrawUsage));
    const trailMat = this.pointMat.clone();
    const trail = new THREE.Points(trailGeo, trailMat);
    trail.frustumCulled = false;
    trail.visible = false;
    this.group.add(trail);

    this.disposables.push(spriteMat, trailGeo, trailMat);
    return {
      sprite,
      spriteMat,
      trail,
      trailGeo,
      trailMat,
      trailPos,
      trailCol,
      trailSize,
      trailAlpha,
      history: new Float32Array(N * 3),
      from: new THREE.Vector3(),
      to: new THREE.Vector3(),
      t: 0,
      duration: 0.45,
      active: false,
      color: new THREE.Color(0xffffff),
      kind: "chrysanthemum",
      radius: 11,
      lane: 0,
    };
  }

  private makeFlash(): Flash {
    const mat = new THREE.SpriteMaterial({
      map: glowTexture(),
      color: 0xffffff,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      opacity: 0,
    });
    this.disposables.push(mat);
    const sprite = new THREE.Sprite(mat);
    sprite.visible = false;
    this.group.add(sprite);
    return { sprite, mat, life: 0, maxLife: 0.2, baseScale: 20, active: false };
  }

  private makeRing(index: number): RingView {
    const group = new THREE.Group();
    group.visible = false;
    const targetMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    const target = new THREE.Mesh(this.ringGeo, targetMat);
    group.add(target);

    const innerMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.55,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    const inner = new THREE.Mesh(this.innerGeo, innerMat);
    group.add(inner);

    const approachMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.35,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    const approach = new THREE.Mesh(this.approachGeo, approachMat);
    group.add(approach);

    const coreMat = new THREE.SpriteMaterial({
      map: glowTexture(),
      color: 0xffffff,
      transparent: true,
      opacity: 0.8,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const core = new THREE.Sprite(coreMat);
    core.scale.setScalar(1.1);
    group.add(core);

    this.disposables.push(targetMat, innerMat, approachMat, coreMat);
    group.name = `ring:${index}`;
    this.group.add(group);
    return {
      group,
      target,
      targetMat,
      inner,
      innerMat,
      approach,
      approachMat,
      core,
      coreMat,
      noteId: -1,
      lane: 0,
      noteTime: 0,
      bauhinia: false,
      state: "idle",
      timer: 0,
    };
  }

  private makeBeam(lane: number): {
    mesh: THREE.Mesh;
    mat: THREE.MeshBasicMaterial;
    glow: THREE.Sprite;
    glowMat: THREE.SpriteMaterial;
    lane: number;
  } {
    const geo = new THREE.PlaneGeometry(1.5, 1);
    const mat = new THREE.MeshBasicMaterial({
      map: streakTexture(),
      color: LANE_COLORS[lane],
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    this.disposables.push(geo, mat);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(LANE_X[lane], (1.8 + RING_Y) / 2, BARGE_Z);
    mesh.scale.set(1, RING_Y - 2.4, 1);
    mesh.renderOrder = 3;
    this.group.add(mesh);

    const glowMat = new THREE.SpriteMaterial({
      map: glowTexture(),
      color: LANE_COLORS[lane],
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.disposables.push(glowMat);
    const glow = new THREE.Sprite(glowMat);
    glow.position.set(LANE_X[lane], 2.1, BARGE_Z + 0.4);
    glow.scale.setScalar(5.5);
    this.group.add(glow);
    return { mesh, mat, glow, glowMat, lane };
  }

  setViewportHeight(pixelHeight: number, fovDeg: number): void {
    const fov = (fovDeg * Math.PI) / 180;
    this.viewportUniform.value = pixelHeight / (2 * Math.tan(fov / 2));
  }

  setBurstScale(scale: number): void {
    this.burstScale = scale;
  }

  /** Fire a rocket from a barge; it bursts at the timing ring after `travel`s. */
  launch(lane: number, opts: { kind?: BurstKind; radius?: number; travel?: number; free?: boolean } = {}): void {
    const rocket = this.rockets.find((r) => !r.active) ?? this.rockets[0];
    const color = new THREE.Color(LANE_COLORS[lane]);
    rocket.active = true;
    rocket.t = 0;
    rocket.duration = opts.travel ?? 0.42;
    rocket.color.copy(color);
    rocket.lane = lane;
    rocket.kind = opts.kind ?? "chrysanthemum";
    rocket.radius = (opts.radius ?? 10.5) * this.burstScale * (opts.free ? 0.8 : 1);
    const jitter = opts.free ? (this.rand() - 0.5) * 14 : 0;
    rocket.from.set(LANE_X[lane] + 0.4, 1.9, BARGE_Z);
    rocket.to.set(LANE_X[lane] + jitter * 0.35, RING_Y + (opts.free ? (this.rand() - 0.5) * 8 : 0), RING_Z + jitter * 0.2);

    rocket.sprite.visible = true;
    rocket.spriteMat.color.copy(color).multiplyScalar(2.2);
    rocket.spriteMat.opacity = 1;
    rocket.sprite.position.copy(rocket.from);
    rocket.trail.visible = true;
    for (let i = 0; i < 34; i += 1) {
      rocket.history[i * 3] = rocket.from.x;
      rocket.history[i * 3 + 1] = rocket.from.y;
      rocket.history[i * 3 + 2] = rocket.from.z;
    }

    const beam = this.beams[lane];
    if (beam) {
      beam.mat.opacity = 0.85;
      beam.glowMat.opacity = 0.9;
    }
  }

  /** Burst immediately at a world position. */
  burst(kind: BurstKind, position: THREE.Vector3, color: number, radius: number, secondary?: number, lane = -1): void {
    const shell = this.shells.find((s) => !s.active) ?? this.shells[0];
    const r = radius * this.burstScale;
    this.spawnFlash(position, color, r * 0.26);

    shell.active = true;
    shell.age = 0;
    shell.count = MAX_PARTICLES;
    shell.points.visible = true;
    shell.geo.setDrawRange(0, MAX_PARTICLES * (1 + GHOSTS));
    const c = new THREE.Color(color);
    const c2 = new THREE.Color(secondary ?? color);
    let gravity = 8.5;
    let drag = 0.55;
    let lifeBase = 1.9;

    const setParticle = (i: number, dx: number, dy: number, dz: number, speed: number, tint: THREE.Color, lifeMul: number) => {
      const len = Math.hypot(dx, dy, dz) || 1;
      const nx = dx / len;
      const ny = dy / len;
      const nz = dz / len;
      shell.pos[i * 3] = position.x;
      shell.pos[i * 3 + 1] = position.y;
      shell.pos[i * 3 + 2] = position.z;
      shell.vel[i * 3] = nx * speed;
      shell.vel[i * 3 + 1] = ny * speed;
      shell.vel[i * 3 + 2] = nz * speed;
      shell.col[i * 3] = tint.r * 1.45;
      shell.col[i * 3 + 1] = tint.g * 1.45;
      shell.col[i * 3 + 2] = tint.b * 1.45;
      shell.size[i] = 0.44 + this.rand() * 0.26;
      const life = lifeBase * lifeMul * (0.75 + this.rand() * 0.5);
      shell.life[i] = life;
      shell.maxLife[i] = life;
      shell.alpha[i] = 1;
    };

    const lowQ = this.quality === "low";
    const count = lowQ ? Math.floor(MAX_PARTICLES * 0.62) : MAX_PARTICLES;

    if (kind === "bauhinia") {
      // five petals, held facing the camera, decelerating into a flower
      gravity = 1.6;
      drag = 2.3;
      lifeBase = 2.6;
      const petals = 5;
      const perPetal = Math.floor(count / petals);
      const tintB = new THREE.Color(0xffe2f4);
      for (let p = 0; p < petals; p += 1) {
        const angle = (p / petals) * Math.PI * 2 - Math.PI / 2;
        const ca = Math.cos(angle);
        const sa = Math.sin(angle);
        for (let k = 0; k < perPetal; k += 1) {
          const i = p * perPetal + k;
          const t = (k + this.rand() * 0.7) / perPetal;
          const spread = Math.sin(Math.PI * t) * 0.34 * (this.rand() - 0.5) * 2;
          const along = 0.28 + 0.72 * t;
          const dx = ca * along - sa * spread;
          const dy = sa * along + ca * spread;
          const dz = (this.rand() - 0.5) * 0.12;
          const speed = r * (0.92 + this.rand() * 0.2);
          const tint = k % 5 === 0 ? tintB : c2;
          setParticle(i, dx, dy, dz, speed, tint, 1);
        }
      }
      for (let i = petals * perPetal; i < count; i += 1) {
        setParticle(i, this.rand() - 0.5, this.rand() - 0.5, this.rand() - 0.5, r * 0.35, tintB, 0.5);
      }
    } else if (kind === "ring") {
      gravity = 5.5;
      drag = 0.8;
      lifeBase = 1.7;
      // a randomly tilted plane
      const tilt = this.rand() * Math.PI;
      const u = this.scratch.set(Math.cos(tilt), Math.sin(tilt) * 0.5, Math.sin(tilt) * 0.35).normalize().clone();
      const v = new THREE.Vector3().crossVectors(u, new THREE.Vector3(0, 1, 0.001)).normalize();
      for (let i = 0; i < count; i += 1) {
        const a = (i / count) * Math.PI * 2;
        const dx = u.x * Math.cos(a) + v.x * Math.sin(a);
        const dy = u.y * Math.cos(a) + v.y * Math.sin(a);
        const dz = u.z * Math.cos(a) + v.z * Math.sin(a);
        setParticle(i, dx, dy, dz, r * (0.98 + this.rand() * 0.05), i % 7 === 0 ? c2 : c, 1);
      }
    } else if (kind === "willow") {
      gravity = 5.2;
      drag = 1.15;
      lifeBase = 3.3;
      for (let i = 0; i < count; i += 1) {
        const u = this.rand() * 2 - 1;
        const phi = this.rand() * Math.PI * 2;
        const s = Math.sqrt(Math.max(0, 1 - u * u));
        setParticle(i, s * Math.cos(phi), Math.abs(u) * 0.7 + 0.25, s * Math.sin(phi), r * (0.5 + this.rand() * 0.35), c, 1.2);
      }
    } else if (kind === "palm") {
      gravity = 7.5;
      drag = 0.45;
      lifeBase = 2.6;
      const streamers = 11;
      const per = Math.floor(count / streamers);
      for (let s = 0; s < streamers; s += 1) {
        const theta = (s / streamers) * Math.PI * 2 + this.rand() * 0.2;
        const elev = 0.55 + this.rand() * 0.55;
        for (let k = 0; k < per; k += 1) {
          const i = s * per + k;
          const spreadJitter = 0.06;
          const dx = Math.cos(theta) * Math.cos(elev) + (this.rand() - 0.5) * spreadJitter;
          const dy = Math.sin(elev) + (this.rand() - 0.5) * spreadJitter;
          const dz = Math.sin(theta) * Math.cos(elev) + (this.rand() - 0.5) * spreadJitter;
          setParticle(i, dx, dy, dz, r * (0.7 + k * 0.03), c, 1);
        }
      }
    } else if (kind === "double") {
      gravity = 7.5;
      drag = 0.9;
      lifeBase = 2.1;
      const half = Math.floor(count / 2);
      for (let i = 0; i < count; i += 1) {
        const u = this.rand() * 2 - 1;
        const phi = this.rand() * Math.PI * 2;
        const s = Math.sqrt(Math.max(0, 1 - u * u));
        const inner = i < half;
        setParticle(
          i,
          s * Math.cos(phi),
          u,
          s * Math.sin(phi),
          inner ? r * 0.55 : r * 1.0,
          inner ? c2 : c,
          inner ? 0.8 : 1.15,
        );
      }
    } else {
      // chrysanthemum: even sphere, tapering speed
      for (let i = 0; i < count; i += 1) {
        const u = this.rand() * 2 - 1;
        const phi = this.rand() * Math.PI * 2;
        const s = Math.sqrt(Math.max(0, 1 - u * u));
        const tint = i % 9 === 0 ? c2 : c;
        setParticle(i, s * Math.cos(phi), u, s * Math.sin(phi), r * (0.82 + this.rand() * 0.3), tint, 1);
      }
    }

    shell.gravity = gravity;
    shell.drag = drag;
    for (let i = 0; i < count; i += 1) shell.alpha[i] = 1;
    // park unused particles
    for (let i = count; i < MAX_PARTICLES; i += 1) {
      shell.life[i] = 0;
      shell.alpha[i] = 0;
    }
    this.onBurst?.(kind, lane, r);
  }

  private spawnFlash(position: THREE.Vector3, color: number, scale: number): void {
    const flash = this.flashes.find((f) => !f.active) ?? this.flashes[0];
    flash.active = true;
    flash.life = flash.maxLife;
    flash.baseScale = scale;
    flash.sprite.visible = true;
    flash.sprite.position.copy(position);
    flash.sprite.scale.setScalar(scale * 0.6);
    flash.mat.color.set(color).lerp(new THREE.Color(0xffffff), 0.2);
    flash.mat.opacity = 0.85;
  }

  /** Create or refresh the timing ring for a note. */
  ensureRing(noteId: number, lane: number, bauhinia: boolean, noteTime: number): void {
    const existing = this.rings.find((r) => r.noteId === noteId);
    if (existing) return;
    const ring = this.rings.find((r) => r.state === "idle");
    if (!ring) return;
    const color = new THREE.Color(bauhinia ? 0xff6fc4 : LANE_COLORS[lane]);
    ring.noteId = noteId;
    ring.lane = lane;
    ring.noteTime = noteTime;
    ring.bauhinia = bauhinia;
    ring.state = "live";
    ring.timer = 0;
    ring.group.visible = true;
    ring.group.position.set(LANE_X[lane], RING_Y, RING_Z);
    ring.group.scale.setScalar(1);
    ring.targetMat.color.copy(color).multiplyScalar(2.1);
    ring.targetMat.opacity = 0.92;
    ring.innerMat.color.copy(color).multiplyScalar(1.8);
    ring.innerMat.opacity = 0.5;
    ring.approachMat.color.copy(color).multiplyScalar(0.65);
    ring.approachMat.opacity = 0;
    ring.coreMat.color.copy(color).multiplyScalar(1.2);
    ring.coreMat.opacity = bauhinia ? 0.9 : 0.55;
    ring.core.scale.setScalar(bauhinia ? 1.8 : 1.15);
    ring.inner.visible = true;
    ring.target.visible = true;
    ring.approach.visible = true;
  }

  hitRing(noteId: number): void {
    const ring = this.rings.find((r) => r.noteId === noteId && r.state === "live");
    if (!ring) return;
    ring.state = "hit";
    ring.timer = 0;
    ring.coreMat.color.set(0xffffff);
    ring.targetMat.color.set(0xffffff);
    ring.innerMat.color.set(0xffffff);
  }

  missRing(noteId: number): void {
    const ring = this.rings.find((r) => r.noteId === noteId && r.state === "live");
    if (!ring) return;
    ring.state = "miss";
    ring.timer = 0;
    ring.targetMat.color.set(0x8a93a8);
    ring.innerMat.color.set(0x6b7488);
    ring.coreMat.opacity = 0;
  }

  /** Release every timing ring at once (restart / quit). */
  clearRings(): void {
    for (const ring of this.rings) {
      if (ring.state !== "idle") this.releaseRing(ring);
      ring.noteId = -1;
      ring.state = "idle";
      ring.group.visible = false;
    }
    for (const shell of this.shells) {
      shell.active = false;
      shell.points.visible = false;
      shell.geo.setDrawRange(0, 0);
    }
    for (const rocket of this.rockets) {
      rocket.active = false;
      rocket.sprite.visible = false;
      rocket.trail.visible = false;
    }
  }

  /** Idle show on the title screen: occasional bursts over the harbour. */
  attract(dt: number): void {
    this.ambientTimer -= dt;
    if (this.ambientTimer > 0) return;
    this.ambientTimer = 0.9 + this.rand() * 1.7;
    const lane = Math.floor(this.rand() * 3);
    const kinds: BurstKind[] = ["chrysanthemum", "ring", "double", "willow", "bauhinia", "palm"];
    const kind = kinds[Math.floor(this.rand() * kinds.length)];
    const position = new THREE.Vector3(
      LANE_X[lane] * 0.9 + (this.rand() - 0.5) * 9,
      21 + this.rand() * 12,
      RING_Z - this.rand() * 7,
    );
    this.burst(kind, position, kind === "bauhinia" ? 0xff6fc4 : LANE_COLORS[lane], 9 + this.rand() * 4);
  }

  /** Extra pyrotechnics while Fever is running. */
  feverBurst(): void {
    const lane = Math.floor(this.rand() * 3);
    const position = new THREE.Vector3(
      LANE_X[lane] + (this.rand() - 0.5) * 10,
      26 + this.rand() * 9,
      RING_Z - this.rand() * 4,
    );
    this.burst("double", position, LANE_COLORS[lane], 8, 0xffe6a8);
  }

  /** Fire a celebratory burst for the end of a run. */
  finale(seconds: number): void {
    const lanes = [0, 1, 2];
    for (let i = 0; i < 6; i += 1) {
      const lane = lanes[i % 3];
      const position = new THREE.Vector3(
        LANE_X[lane] + (this.rand() - 0.5) * 12,
        24 + this.rand() * 12,
        RING_Z - this.rand() * 6,
      );
      const kinds: BurstKind[] = ["chrysanthemum", "willow", "ring", "double", "palm", "bauhinia"];
      window.setTimeout(() => {
        this.burst(kinds[i % kinds.length], position, i % 2 ? 0xffd27a : LANE_COLORS[lane], 12, undefined, lane);
      }, (i * (seconds * 1000)) / 6);
    }
  }

  update(dt: number, elapsed: number, now: number, fever: number): void {
    this.updateShells(dt);
    this.updateRockets(dt);
    this.updateFlashes(dt);
    this.updateRings(dt, now);
    this.updateBeams(dt, fever);
    this.updateAmbient(dt, elapsed, fever);
  }

  private updateShells(dt: number): void {
    for (const shell of this.shells) {
      if (!shell.active) continue;
      shell.age += dt;
      const pos = shell.pos;
      const vel = shell.vel;
      const drag = Math.max(0, 1 - shell.drag * dt);
      let alive = 0;
      for (let i = 0; i < MAX_PARTICLES; i += 1) {
        if (shell.life[i] <= 0) {
          shell.alpha[i] = 0;
          continue;
        }
        shell.life[i] -= dt;
        if (shell.life[i] <= 0) {
          shell.alpha[i] = 0;
          continue;
        }
        alive += 1;
        vel[i * 3] *= drag;
        vel[i * 3 + 1] = vel[i * 3 + 1] * drag - shell.gravity * dt;
        vel[i * 3 + 2] *= drag;
        pos[i * 3] += vel[i * 3] * dt;
        pos[i * 3 + 1] += vel[i * 3 + 1] * dt;
        pos[i * 3 + 2] += vel[i * 3 + 2] * dt;
        const ratio = shell.life[i] / shell.maxLife[i];
        const twinkle = 0.72 + 0.28 * Math.sin(shell.age * 22 + i * 1.7);
        shell.alpha[i] = Math.max(0, ratio) * (ratio > 0.86 ? 1 : twinkle);
      }

      const ghosts = 1 + GHOSTS;
      for (let i = 0; i < MAX_PARTICLES; i += 1) {
        const base = i * ghosts;
        for (let g = 0; g < ghosts; g += 1) {
          const idx = (base + g) * 3;
          const back = g * 0.055;
          shell.bufferPos[idx] = pos[i * 3] - vel[i * 3] * back;
          shell.bufferPos[idx + 1] = pos[i * 3 + 1] - vel[i * 3 + 1] * back;
          shell.bufferPos[idx + 2] = pos[i * 3 + 2] - vel[i * 3 + 2] * back;
          const fade = g === 0 ? 1 : g === 1 ? 0.42 : 0.16;
          shell.bufferColor[idx] = shell.col[i * 3];
          shell.bufferColor[idx + 1] = shell.col[i * 3 + 1];
          shell.bufferColor[idx + 2] = shell.col[i * 3 + 2];
          shell.bufferSize[base + g] = shell.size[i] * (g === 0 ? 1 : 0.8);
          shell.bufferAlpha[base + g] = shell.alpha[i] * fade;
        }
      }
      (shell.geo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
      (shell.geo.attributes.aColor as THREE.BufferAttribute).needsUpdate = true;
      (shell.geo.attributes.aSize as THREE.BufferAttribute).needsUpdate = true;
      (shell.geo.attributes.aAlpha as THREE.BufferAttribute).needsUpdate = true;

      if (alive === 0) {
        shell.active = false;
        shell.points.visible = false;
        shell.geo.setDrawRange(0, 0);
      }
    }
  }

  private updateRockets(dt: number): void {
    for (const rocket of this.rockets) {
      if (!rocket.active) continue;
      rocket.t += dt;
      const p = Math.min(1, rocket.t / rocket.duration);
      const ease = 1 - Math.pow(1 - p, 2.1);
      const x = rocket.from.x + (rocket.to.x - rocket.from.x) * ease + (this.rand() - 0.5) * 0.16;
      const y = rocket.from.y + (rocket.to.y - rocket.from.y) * ease;
      const z = rocket.from.z + (rocket.to.z - rocket.from.z) * ease;
      rocket.sprite.position.set(x, y, z);
      rocket.spriteMat.opacity = 0.85 + this.rand() * 0.15;
      rocket.sprite.scale.setScalar(2.2 + p * 1.2);

      // shift history
      for (let i = 33; i > 0; i -= 1) {
        rocket.history[i * 3] = rocket.history[(i - 1) * 3];
        rocket.history[i * 3 + 1] = rocket.history[(i - 1) * 3 + 1];
        rocket.history[i * 3 + 2] = rocket.history[(i - 1) * 3 + 2];
      }
      rocket.history[0] = x;
      rocket.history[1] = y;
      rocket.history[2] = z;
      for (let i = 0; i < 34; i += 1) {
        const a = Math.max(0, 1 - i / 34);
        rocket.trailPos[i * 3] = rocket.history[i * 3] + (this.rand() - 0.5) * 0.08 * i;
        rocket.trailPos[i * 3 + 1] = rocket.history[i * 3 + 1];
        rocket.trailPos[i * 3 + 2] = rocket.history[i * 3 + 2];
        rocket.trailCol[i * 3] = rocket.color.r;
        rocket.trailCol[i * 3 + 1] = rocket.color.g;
        rocket.trailCol[i * 3 + 2] = rocket.color.b;
        rocket.trailSize[i] = 0.5 - i * 0.008;
        rocket.trailAlpha[i] = a * a * 0.95;
      }
      (rocket.trailGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
      (rocket.trailGeo.attributes.aColor as THREE.BufferAttribute).needsUpdate = true;
      (rocket.trailGeo.attributes.aSize as THREE.BufferAttribute).needsUpdate = true;
      (rocket.trailGeo.attributes.aAlpha as THREE.BufferAttribute).needsUpdate = true;

      if (p >= 1) {
        rocket.active = false;
        rocket.sprite.visible = false;
        rocket.trail.visible = false;
        this.burst(rocket.kind, rocket.to, rocket.color.getHex(), rocket.radius / this.burstScale, undefined, rocket.lane);
      }
    }
  }

  private updateFlashes(dt: number): void {
    for (const flash of this.flashes) {
      if (!flash.active) continue;
      flash.life -= dt;
      const k = Math.max(0, flash.life / flash.maxLife);
      flash.mat.opacity = Math.pow(k, 2.6) * 0.7;
      flash.sprite.scale.setScalar(flash.baseScale * (1.5 - k * 0.6));
      if (flash.life <= 0) {
        flash.active = false;
        flash.sprite.visible = false;
      }
    }
  }

  private updateRings(dt: number, now: number): void {
    for (const ring of this.rings) {
      if (ring.state === "idle") continue;
      const timeToNote = ring.noteTime - now;

      if (ring.state === "live") {
        if (timeToNote < -0.26) {
          // slipped past without a hit: fade out quietly
          ring.state = "miss";
          ring.timer = 0;
        } else {
          const approach = Math.max(0, Math.min(1, timeToNote / 1.35));
          ring.approach.scale.setScalar(1 + approach * 0.6);
          ring.approachMat.opacity = 0.02 + (1 - approach) * 0.08;
          const beatPulse = Math.max(0, Math.sin(Math.max(0, now) * 8)) * 0.06;
          const ready = 1 - Math.min(1, Math.abs(timeToNote) / 0.16);
          ring.group.scale.setScalar(1 + beatPulse + ready * 0.12);
          ring.targetMat.opacity = 0.75 + ready * 0.25;
          ring.innerMat.opacity = 0.35 + ready * 0.5;
          ring.coreMat.opacity = 0.5 + ready * 0.45;
          ring.core.scale.setScalar((ring.bauhinia ? 1.8 : 1.15) * (0.9 + ready * 0.35));
          ring.target.rotation.z = now * 0.35;
          ring.inner.rotation.z = -now * 0.5;
          ring.approach.rotation.z = now * 0.2;
        }
      }

      if (ring.state === "hit") {
        ring.timer += dt;
        const k = Math.min(1, ring.timer / 0.42);
        ring.group.scale.setScalar(1 + k * 1.5);
        ring.targetMat.opacity = (1 - k) * 0.9;
        ring.innerMat.opacity = (1 - k) * 0.8;
        ring.approachMat.opacity = (1 - k) * 0.5;
        ring.coreMat.opacity = (1 - k) * 0.9;
        if (k >= 1) this.releaseRing(ring);
      }

      if (ring.state === "miss") {
        ring.timer += dt;
        const k = Math.min(1, ring.timer / 0.5);
        ring.group.scale.setScalar(1 - k * 0.35);
        ring.targetMat.opacity = (1 - k) * 0.5;
        ring.innerMat.opacity = (1 - k) * 0.3;
        ring.approachMat.opacity = 0;
        ring.coreMat.opacity = 0;
        if (k >= 1) this.releaseRing(ring);
      }
    }
  }

  private releaseRing(ring: RingView): void {
    ring.state = "idle";
    ring.noteId = -1;
    ring.group.visible = false;
    ring.group.scale.setScalar(1);
  }

  private updateBeams(dt: number, fever: number): void {
    for (const beam of this.beams) {
      const target = fever > 0.5 ? 0.12 : 0;
      const next = Math.max(target, beam.mat.opacity - dt * 1.6);
      beam.mat.opacity = next;
      beam.glowMat.opacity = Math.max(0, beam.glowMat.opacity - dt * 2.2);
      beam.mesh.rotation.y = 0;
    }
  }

  private updateAmbient(dt: number, _elapsed: number, fever: number): void {
    if (fever <= 0.01) return;
    this.ambientTimer -= dt;
    if (this.ambientTimer > 0) return;
    this.ambientTimer = 0.9 + this.rand() * 1.1;
    const lane = Math.floor(this.rand() * 3);
    const position = new THREE.Vector3(
      LANE_X[lane] + (this.rand() - 0.5) * 9,
      25 + this.rand() * 11,
      RING_Z - this.rand() * 5,
    );
    const kinds: BurstKind[] = ["chrysanthemum", "ring", "double", "willow"];
    this.burst(kinds[Math.floor(this.rand() * kinds.length)], position, LANE_COLORS[lane], 9);
  }

  get diagnostics(): FireworksDiagnostics {
    let particles = 0;
    let shellsActive = 0;
    for (const shell of this.shells) {
      if (shell.active) {
        shellsActive += 1;
        for (let i = 0; i < MAX_PARTICLES; i += 1) if (shell.life[i] > 0) particles += 1;
      }
    }
    return {
      shells: shellsActive,
      rockets: this.rockets.filter((r) => r.active).length,
      rings: this.rings.filter((r) => r.state !== "idle").length,
      particles,
    };
  }

  dispose(): void {
    for (const item of this.disposables) item.dispose();
    for (const shell of this.shells) shell.geo.dispose();
    this.group.clear();
  }
}

