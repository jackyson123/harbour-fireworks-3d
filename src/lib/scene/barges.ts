import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { BARGE_Z, LANE_COLORS, LANE_X } from "@/lib/scene/layout";
import { bauhiniaTexture, glowTexture, streakTexture } from "@/lib/scene/textures";

interface BargeItem {
  group: THREE.Group;
  emblem: THREE.Mesh;
  emblemMat: THREE.MeshBasicMaterial;
  trimMat: THREE.MeshBasicMaterial;
  windowMat: THREE.MeshBasicMaterial;
  glow: THREE.Sprite;
  glowMat: THREE.SpriteMaterial;
  padMat: THREE.MeshBasicMaterial;
  bobPhase: number;
  pulse: number;
}

/**
 * Three illuminated firework barges moored out on the harbour: dark steel hulls
 * with glowing lane-coloured trim, a lit cabin, a bauhinia emblem and the
 * launch pad the rockets leave from.
 */
export class Barges {
  readonly group = new THREE.Group();
  private readonly items: BargeItem[] = [];
  private readonly boats: Array<{ mesh: THREE.Group; speed: number; dir: number; z: number }> = [];
  private readonly disposables: Array<THREE.BufferGeometry | THREE.Material> = [];
  private readonly hullMat: THREE.MeshStandardMaterial;

  constructor(_quality: "low" | "high") {
    this.hullMat = new THREE.MeshStandardMaterial({
      color: 0x0a1119,
      roughness: 0.75,
      metalness: 0.45,
      emissive: 0x081420,
      emissiveIntensity: 0.55,
    });
    this.disposables.push(this.hullMat);

    for (let lane = 0; lane < 3; lane += 1) {
      this.items.push(this.buildBarge(lane, LANE_COLORS[lane]));
    }
    this.buildAmbientBoats();
  }

  private buildBarge(lane: number, color: number): BargeItem {
    const group = new THREE.Group();
    group.position.set(LANE_X[lane], 0, BARGE_Z);
    group.scale.setScalar(1.2);

    const hullParts: THREE.BufferGeometry[] = [];
    // hull with a stepped bow
    hullParts.push(box(7.6, 1.7, 3.6, 0, 0.85, 0));
    hullParts.push(box(6.2, 0.9, 2.6, 0, 1.85, 0));
    hullParts.push(box(1.5, 1.1, 2.4, 3.9, 1.0, 0));
    hullParts.push(box(0.9, 0.7, 1.7, 4.6, 1.1, 0));
    // cabin + bridge
    hullParts.push(box(3.0, 1.5, 2.4, -1.5, 3.05, 0));
    hullParts.push(box(1.5, 0.9, 1.6, 0.9, 2.75, 0.2));
    // railings
    hullParts.push(box(7.8, 0.08, 0.08, 0, 2.46, 1.85));
    hullParts.push(box(7.8, 0.08, 0.08, 0, 2.46, -1.85));
    hullParts.push(box(0.08, 0.08, 3.7, 3.9, 2.46, 0));
    hullParts.push(box(0.08, 0.08, 3.7, -3.9, 2.46, 0));
    const hullGeo = mergeGeometries(hullParts, false);
    hullParts.forEach((p) => p.dispose());
    if (hullGeo) {
      this.disposables.push(hullGeo);
      const hull = new THREE.Mesh(hullGeo, this.hullMat);
      hull.name = `barge-hull:${lane}`;
      group.add(hull);
    }

    // mast
    const mastGeo = new THREE.CylinderGeometry(0.06, 0.06, 4.6, 6);
    this.disposables.push(mastGeo);
    const mast = new THREE.Mesh(mastGeo, this.hullMat);
    mast.position.set(-3.1, 4.9, 0);
    group.add(mast);

    // glowing deck piping + launch frame
    const trimParts: THREE.BufferGeometry[] = [];
    trimParts.push(box(7.9, 0.07, 0.1, 0, 2.02, 1.88));
    trimParts.push(box(7.9, 0.07, 0.1, 0, 2.02, -1.88));
    trimParts.push(box(0.1, 0.07, 3.8, 3.95, 2.02, 0));
    trimParts.push(box(0.1, 0.07, 3.8, -3.95, 2.02, 0));
    // waterline strip
    trimParts.push(box(7.7, 0.05, 0.07, 0, 0.22, 1.84));
    trimParts.push(box(7.7, 0.05, 0.07, 0, 0.22, -1.84));
    // launch frame around the pad
    trimParts.push(box(1.7, 0.06, 0.08, 0.2, 2.5, 1.0));
    trimParts.push(box(1.7, 0.06, 0.08, 0.2, 2.5, -1.0));
    trimParts.push(box(0.08, 0.06, 2.08, -0.65, 2.5, 0));
    trimParts.push(box(0.08, 0.06, 2.08, 1.05, 2.5, 0));
    // mast tip light
    trimParts.push(box(0.16, 0.16, 0.16, -3.1, 7.15, 0));
    const trimGeo = mergeGeometries(trimParts, false);
    trimParts.forEach((p) => p.dispose());
    const trimMat = new THREE.MeshBasicMaterial({ color, toneMapped: false, transparent: true, opacity: 0.95 });
    this.disposables.push(trimMat);
    if (trimGeo) {
      this.disposables.push(trimGeo);
      group.add(new THREE.Mesh(trimGeo, trimMat));
    }

    // warm cabin windows
    const windowGeo = new THREE.BoxGeometry(3.04, 0.42, 2.44);
    this.disposables.push(windowGeo);
    const windowMat = new THREE.MeshBasicMaterial({ color: 0xffd7a0, toneMapped: false, transparent: true, opacity: 0.75 });
    this.disposables.push(windowMat);
    const cabinWindow = new THREE.Mesh(windowGeo, windowMat);
    cabinWindow.position.set(-1.5, 3.25, 0);
    group.add(cabinWindow);

    // bauhinia emblem facing the camera
    const emblemMat = new THREE.MeshBasicMaterial({
      map: bauhiniaTexture(),
      color,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false,
    });
    this.disposables.push(emblemMat);
    const emblemGeo = new THREE.PlaneGeometry(2.1, 2.1);
    this.disposables.push(emblemGeo);
    const emblem = new THREE.Mesh(emblemGeo, emblemMat);
    emblem.position.set(0.85, 3.1, 1.25);
    group.add(emblem);

    // launch pad
    const padGeo = new THREE.CylinderGeometry(0.7, 0.8, 0.12, 22);
    this.disposables.push(padGeo);
    const padMat = new THREE.MeshBasicMaterial({ color, toneMapped: false, transparent: true, opacity: 0.8 });
    this.disposables.push(padMat);
    const pad = new THREE.Mesh(padGeo, padMat);
    pad.position.set(0.2, 2.34, 0);
    group.add(pad);

    // halo + deck pool
    const glowMat = new THREE.SpriteMaterial({
      map: glowTexture(),
      color,
      transparent: true,
      opacity: 0.26,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.disposables.push(glowMat);
    const glow = new THREE.Sprite(glowMat);
    glow.scale.setScalar(15);
    glow.position.set(0, 2.4, 0.8);
    group.add(glow);

    const poolGeo = new THREE.PlaneGeometry(7.6, 4.4);
    this.disposables.push(poolGeo);
    const poolMat = new THREE.MeshBasicMaterial({
      map: streakTexture(),
      color,
      transparent: true,
      opacity: 0.18,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    this.disposables.push(poolMat);
    const pool = new THREE.Mesh(poolGeo, poolMat);
    pool.rotation.x = -Math.PI / 2;
    pool.position.set(0, 2.06, 0);
    group.add(pool);

    this.group.add(group);
    return { group, emblem, emblemMat, trimMat, windowMat, glow, glowMat, padMat, bobPhase: lane * 1.9, pulse: 0 };
  }

  private buildAmbientBoats(): void {
    const lightMat = new THREE.MeshBasicMaterial({ color: 0xffd9a0, toneMapped: false });
    this.disposables.push(lightMat);
    for (let i = 0; i < 2; i += 1) {
      const boat = new THREE.Group();
      const hullGeo = new THREE.BoxGeometry(i === 0 ? 5.2 : 3.4, 1.0, i === 0 ? 2.0 : 1.5);
      this.disposables.push(hullGeo);
      const hull = new THREE.Mesh(hullGeo, this.hullMat);
      hull.position.y = 0.6;
      boat.add(hull);
      const cabinGeo = new THREE.BoxGeometry(i === 0 ? 2.4 : 1.2, 0.9, i === 0 ? 1.6 : 1.1);
      this.disposables.push(cabinGeo);
      const cabin = new THREE.Mesh(cabinGeo, this.hullMat);
      cabin.position.y = 1.5;
      boat.add(cabin);
      const windowGeo = new THREE.BoxGeometry(i === 0 ? 2.5 : 1.3, 0.26, i === 0 ? 1.7 : 1.2);
      this.disposables.push(windowGeo);
      const windowMat = new THREE.MeshBasicMaterial({ color: 0xffd9a8, toneMapped: false, transparent: true, opacity: 0.85 });
      this.disposables.push(windowMat);
      const strip = new THREE.Mesh(windowGeo, windowMat);
      strip.position.y = 1.55;
      boat.add(strip);
      const lampGeo = new THREE.SphereGeometry(0.14, 6, 6);
      this.disposables.push(lampGeo);
      const lamp = new THREE.Mesh(lampGeo, lightMat);
      lamp.position.set(0, 2.1, 0);
      boat.add(lamp);
      const haloMat = new THREE.SpriteMaterial({
        map: glowTexture(),
        color: 0xffc27a,
        transparent: true,
        opacity: 0.45,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      this.disposables.push(haloMat);
      const halo = new THREE.Sprite(haloMat);
      halo.scale.setScalar(3.2);
      halo.position.set(0, 2.1, 0);
      boat.add(halo);

      const z = i === 0 ? -34 : 16;
      boat.position.set(i === 0 ? -44 : 34, 0, z);
      boat.scale.setScalar(1.3);
      this.group.add(boat);
      this.boats.push({ mesh: boat, speed: i === 0 ? 1.5 : 1.05, dir: i === 0 ? 1 : -1, z });
    }
  }

  update(dt: number, elapsed: number, activeLane: number, fever: boolean): void {
    for (let i = 0; i < this.items.length; i += 1) {
      const item = this.items[i];
      item.group.position.y = Math.sin(elapsed * 0.85 + item.bobPhase) * 0.12;
      item.group.rotation.z = Math.sin(elapsed * 0.62 + item.bobPhase) * 0.008;
      item.group.rotation.x = Math.sin(elapsed * 0.5 + item.bobPhase * 1.4) * 0.006;

      const hot = i === activeLane ? 1 : 0;
      item.pulse = Math.max(item.pulse - dt * 2.4, 0);
      const beat = 0.5 + 0.5 * Math.sin(elapsed * 3.1 + i);
      item.emblemMat.opacity = 0.78 + beat * 0.16 + item.pulse * 0.6;
      item.emblem.rotation.z = Math.sin(elapsed * 0.7 + i) * 0.05;
      item.emblem.scale.setScalar(1 + item.pulse * 0.14);
      item.trimMat.opacity = 0.82 + beat * 0.14 + item.pulse * 0.2;
      item.windowMat.opacity = 0.62 + beat * 0.18;
      item.glowMat.opacity = 0.18 + beat * 0.07 + item.pulse * 0.3 + (fever ? 0.08 : 0);
      item.padMat.opacity = 0.55 + hot * 0.4 + item.pulse * 0.35;
    }

    for (const boat of this.boats) {
      boat.mesh.position.x += boat.speed * boat.dir * dt;
      if (boat.dir > 0 && boat.mesh.position.x > 130) boat.mesh.position.x = -130;
      if (boat.dir < 0 && boat.mesh.position.x < -130) boat.mesh.position.x = 130;
      boat.mesh.position.y = Math.sin(elapsed * 1.1 + boat.z) * 0.08;
      boat.mesh.position.z = boat.z;
    }
  }

  flash(lane: number): void {
    const item = this.items[lane];
    if (item) item.pulse = Math.min(1, item.pulse + 1);
  }

  dispose(): void {
    for (const item of this.disposables) item.dispose();
    this.group.clear();
  }
}

function box(w: number, h: number, d: number, x: number, y: number, z: number): THREE.BufferGeometry {
  const geo = new THREE.BoxGeometry(w, h, d);
  geo.translate(x, y, z);
  return geo;
}
