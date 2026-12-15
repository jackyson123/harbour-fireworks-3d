import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { mulberry32 } from "@/lib/game/rng";
import { CITY_Z } from "@/lib/scene/layout";
import { glowTexture, hazeTexture, starTexture, windowTexture } from "@/lib/scene/textures";

/**
 * The Hong Kong Island skyline seen from the harbour: three depth layers of
 * towers built from one merged geometry each, the landmark silhouettes (IFC,
 * Bank of China, HKCEC, Central Plaza, The Center) and the waterfront.
 *
 * Everything is dark with sparse lit windows so the fireworks stay the
 * brightest thing on screen.
 */
export class Skyline {
  readonly group = new THREE.Group();
  private readonly beacons: THREE.Sprite[] = [];
  private readonly beaconsBase: number[] = [];
  private readonly materials: THREE.MeshStandardMaterial[] = [];
  private readonly geos: THREE.BufferGeometry[] = [];
  private readonly extra: Array<THREE.Material | THREE.Texture> = [];

  constructor(quality: "low" | "high") {
    this.buildHaze();
    this.buildMountains();
    this.buildTowerLayers(quality);
    this.buildLandmarks();
    this.buildWaterfront();
  }

  private windowMaterial(color: number, emissive: number): THREE.MeshStandardMaterial {
    const mat = new THREE.MeshStandardMaterial({
      color,
      roughness: 0.9,
      metalness: 0.1,
      emissive: 0xffffff,
      emissiveMap: windowTexture(),
      emissiveIntensity: emissive,
    });
    this.materials.push(mat);
    return mat;
  }

  private buildHaze(): void {
    const tex = hazeTexture();
    this.extra.push(tex);
    for (let i = 0; i < 2; i += 1) {
      const mat = new THREE.SpriteMaterial({
        map: tex,
        color: i === 0 ? 0x1e4a72 : 0x16385c,
        transparent: true,
        opacity: 0.16,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        fog: false,
      });
      this.extra.push(mat);
      const sprite = new THREE.Sprite(mat);
      sprite.scale.set(420 + i * 90, 60 + i * 24, 1);
      sprite.position.set((i - 0.5) * 90, 16 + i * 8, CITY_Z - 56 - i * 26);
      this.group.add(sprite);
    }
  }

  private buildMountains(): void {
    // a low, soft ridge line — Hong Kong's hills behind the towers
    const shape = new THREE.Shape();
    const seed = mulberry32(55512);
    shape.moveTo(-460, 0);
    let x = -460;
    let y = 0;
    while (x < 460) {
      const step = 26 + seed() * 28;
      y = 9 + seed() * 9 + Math.sin(x * 0.013) * 5;
      shape.quadraticCurveTo(x + step * 0.5, y + 4, x + step, 6 + seed() * 5);
      x += step;
    }
    shape.lineTo(460, 0);
    shape.lineTo(460, -26);
    shape.lineTo(-460, -26);
    shape.closePath();

    const geo = new THREE.ShapeGeometry(shape);
    const mat = new THREE.MeshBasicMaterial({ color: 0x061020, fog: false });
    this.geos.push(geo);
    this.extra.push(mat);
    const ridge = new THREE.Mesh(geo, mat);
    ridge.position.set(0, -1, CITY_Z - 120);
    this.group.add(ridge);

    const starGeo = new THREE.BufferGeometry();
    const positions: number[] = [];
    let s = 4242;
    const rand = () => {
      s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
      return s / 4294967296;
    };
    for (let i = 0; i < 520; i += 1) {
      positions.push((rand() - 0.5) * 560, 34 + rand() * 120, CITY_Z - 150 - rand() * 90);
    }
    starGeo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    const starMat = new THREE.PointsMaterial({
      map: starTexture(),
      color: 0xcfe4ff,
      size: 1.2,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      fog: false,
    });
    this.geos.push(starGeo);
    this.extra.push(starMat);
    const stars = new THREE.Points(starGeo, starMat);
    stars.frustumCulled = false;
    this.group.add(stars);
  }

  private towerGeometry(w: number, h: number, d: number, x: number, z: number, uvScale = 5.6): THREE.BufferGeometry {
    const geo = new THREE.BoxGeometry(w, h, d);
    const uv = geo.attributes.uv as THREE.BufferAttribute;
    const repeatX = Math.max(1, Math.round(w / uvScale));
    const repeatY = Math.max(1, Math.round(h / (uvScale * 1.5)));
    for (let i = 0; i < uv.count; i += 1) {
      uv.setXY(i, uv.getX(i) * repeatX, uv.getY(i) * repeatY);
    }
    geo.translate(x, h / 2, z);
    return geo;
  }

  private buildTowerLayers(quality: "low" | "high"): void {
    const rng = mulberry32(88112233);
    const layers: Array<{ z: number; count: number; minH: number; maxH: number; color: number; emissive: number }> = [
      { z: CITY_Z - 46, count: quality === "high" ? 40 : 24, minH: 6, maxH: 18, color: 0x03060c, emissive: 0.2 },
      { z: CITY_Z - 6, count: quality === "high" ? 34 : 22, minH: 7, maxH: 25, color: 0x04070e, emissive: 0.34 },
      { z: CITY_Z + 34, count: quality === "high" ? 26 : 16, minH: 3, maxH: 9, color: 0x04070d, emissive: 0.46 },
    ];

    for (const layer of layers) {
      const parts: THREE.BufferGeometry[] = [];
      for (let i = 0; i < layer.count; i += 1) {
        const x = (rng() - 0.5) * 330;
        // leave breathing gaps so the skyline does not read as a wall
        if (Math.abs(x - -18) < 13 && layer.z > CITY_Z - 20) continue;
        if (Math.abs(x - -40) < 12 && layer.z > CITY_Z - 20) continue;
        if (Math.abs(x - 34) < 11 && layer.z > CITY_Z - 20) continue;
        const h = layer.minH + rng() * (layer.maxH - layer.minH);
        const w = 3.2 + rng() * 4.4;
        const d = 3.2 + rng() * 4.4;
        const z = layer.z + (rng() - 0.5) * 12;
        parts.push(this.towerGeometry(w, h, d, x, z));
        if (h > 14 && rng() > 0.55) {
          const top = this.towerGeometry(w * 0.6, h * 0.22, d * 0.6, x, z);
          top.translate(0, h, 0);
          parts.push(top);
        }
      }
      const merged = mergeGeometries(parts, false);
      parts.forEach((p) => p.dispose());
      if (!merged) continue;
      merged.computeVertexNormals();
      this.geos.push(merged);
      const mat = this.windowMaterial(layer.color, layer.emissive);
      this.group.add(new THREE.Mesh(merged, mat));
    }

    const beaconMat = new THREE.SpriteMaterial({
      map: glowTexture(),
      color: 0xff5a5a,
      transparent: true,
      opacity: 0.8,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      fog: false,
    });
    this.extra.push(beaconMat);
    [
      [-52, 26],
      [-72, 20],
      [62, 24],
      [96, 17],
    ].forEach(([x, y], i) => {
      const sprite = new THREE.Sprite(beaconMat.clone());
      sprite.scale.setScalar(2);
      sprite.position.set(x, y, CITY_Z - 4);
      this.group.add(sprite);
      this.beacons.push(sprite);
      this.beaconsBase.push(0.4 + (i % 4) * 0.4);
    });
  }

  private buildLandmarks(): void {
    const z = CITY_Z;
    const towerMat = this.windowMaterial(0x04070e, 0.38);

    // ---- IFC Two -----------------------------------------------------------
    const ifc = new THREE.Group();
    const ifcParts: THREE.BufferGeometry[] = [];
    ifcParts.push(this.towerGeometry(10.5, 7, 8.5, 0, 0));
    const mid = this.towerGeometry(8.6, 17, 7, 0, 0);
    mid.translate(0, 7, 0);
    ifcParts.push(mid);
    const upper = this.towerGeometry(7, 9, 5.8, 0, 0);
    upper.translate(0, 24, 0);
    ifcParts.push(upper);
    const crown = this.towerGeometry(5, 3.4, 4.2, 0, 0);
    crown.translate(0, 33, 0);
    ifcParts.push(crown);
    const ifcGeo = mergeGeometries(ifcParts, false);
    ifcParts.forEach((p) => p.dispose());
    if (ifcGeo) {
      this.geos.push(ifcGeo);
      ifc.add(new THREE.Mesh(ifcGeo, towerMat));
    }
    const crownMat = new THREE.MeshBasicMaterial({ color: 0xe8f6ff, toneMapped: false, transparent: true, opacity: 0.9 });
    this.extra.push(crownMat);
    const ring = new THREE.Mesh(new THREE.BoxGeometry(5.4, 0.22, 4.6), crownMat);
    ring.position.y = 36.4;
    ifc.add(ring);
    const crownGlow = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: glowTexture(),
        color: 0xbfe6ff,
        transparent: true,
        opacity: 0.55,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    this.extra.push(crownGlow.material as THREE.Material);
    crownGlow.scale.setScalar(13);
    crownGlow.position.set(0, 36.4, 0);
    ifc.add(crownGlow);
    const spire = new THREE.Mesh(new THREE.BoxGeometry(0.28, 3.6, 0.28), crownMat);
    spire.position.y = 38.2;
    ifc.add(spire);
    ifc.position.set(-18, 0, z - 2);
    this.group.add(ifc);

    // ---- Bank of China Tower ----------------------------------------------
    const boc = new THREE.Group();
    const prism = new THREE.CylinderGeometry(2.9, 3.2, 26, 3, 1, true);
    const bocShell = new THREE.MeshStandardMaterial({
      color: 0x081421,
      roughness: 0.45,
      metalness: 0.55,
      emissive: 0x1b4a72,
      emissiveIntensity: 0.3,
      side: THREE.DoubleSide,
    });
    this.materials.push(bocShell);
    this.geos.push(prism);
    const prismMesh = new THREE.Mesh(prism, bocShell);
    prismMesh.position.y = 13;
    prismMesh.rotation.y = Math.PI / 6;
    boc.add(prismMesh);

    const braceMat = new THREE.MeshBasicMaterial({ color: 0x9dc6e6, toneMapped: false, transparent: true, opacity: 0.45 });
    this.extra.push(braceMat);
    const braces: THREE.BufferGeometry[] = [];
    const radius = 3.0;
    for (let level = 0; level < 4; level += 1) {
      const y0 = 2.6 + level * 6.2;
      for (let side = 0; side < 3; side += 1) {
        const a0 = (side / 3) * Math.PI * 2 + Math.PI / 6;
        const a1 = ((side + 1) / 3) * Math.PI * 2 + Math.PI / 6;
        const p0 = new THREE.Vector3(Math.cos(a0) * radius, y0, Math.sin(a0) * radius);
        const p1 = new THREE.Vector3(Math.cos(a1) * radius, y0 + 6.2, Math.sin(a1) * radius);
        const p2 = new THREE.Vector3(Math.cos(a1) * radius, y0, Math.sin(a1) * radius);
        const p3 = new THREE.Vector3(Math.cos(a0) * radius, y0 + 6.2, Math.sin(a0) * radius);
        braces.push(beamGeometry(p0, p1, 0.07));
        braces.push(beamGeometry(p2, p3, 0.07));
      }
    }
    const braceGeo = mergeGeometries(braces, false);
    braces.forEach((b) => b.dispose());
    if (braceGeo) {
      this.geos.push(braceGeo);
      boc.add(new THREE.Mesh(braceGeo, braceMat));
    }
    const bocCrown = new THREE.Mesh(new THREE.BoxGeometry(1.6, 3.4, 1.6), braceMat);
    bocCrown.position.y = 27.6;
    boc.add(bocCrown);
    boc.position.set(-40, 0, z - 8);
    this.group.add(boc);

    // ---- HKCEC: low curved wing on the waterfront -------------------------
    const hkcec = new THREE.Group();
    const shellGeo = new THREE.SphereGeometry(1, 28, 10, 0, Math.PI * 2, 0, Math.PI / 2.2);
    const hkcecMat = new THREE.MeshStandardMaterial({
      color: 0x04080d,
      roughness: 0.45,
      metalness: 0.35,
      emissive: 0xffb974,
      emissiveIntensity: 0.0,
      side: THREE.DoubleSide,
    });
    this.materials.push(hkcecMat);
    this.geos.push(shellGeo);
    const roof = new THREE.Mesh(shellGeo, hkcecMat);
    roof.scale.set(19, 3.6, 12);
    hkcec.add(roof);

    const ribMat = new THREE.MeshBasicMaterial({ color: 0xffd9a4, toneMapped: false, transparent: true, opacity: 0.5 });
    this.extra.push(ribMat);
    const ribs: THREE.BufferGeometry[] = [];
    for (let i = 0; i <= 10; i += 1) {
      const a = (i / 10) * Math.PI;
      const r = 14.6;
      const p0 = new THREE.Vector3(Math.cos(a) * r, 0.08, Math.sin(a) * 5.6 - 0.3);
      const p1 = new THREE.Vector3(Math.cos(a) * r * 0.88, 3.3, Math.sin(a) * 4.9 - 0.3);
      ribs.push(beamGeometry(p0, p1, 0.09));
    }
    const ribGeo = mergeGeometries(ribs, false);
    ribs.forEach((b) => b.dispose());
    if (ribGeo) {
      this.geos.push(ribGeo);
      hkcec.add(new THREE.Mesh(ribGeo, ribMat));
    }
    const baseGeo = new THREE.BoxGeometry(30, 5.2, 16);
    this.geos.push(baseGeo);
    const baseMat = this.windowMaterial(0x04070e, 0.3);
    const hkcecBase = new THREE.Mesh(baseGeo, baseMat);
    hkcecBase.position.y = 2.6;
    hkcec.add(hkcecBase);
    hkcec.position.set(34, 0, z + 12);
    hkcec.rotation.y = -0.2;
    this.group.add(hkcec);

    // ---- Central Plaza: gold crown ----------------------------------------
    const plaza = new THREE.Group();
    const shaft = new THREE.Mesh(this.towerGeometry(6, 27, 6, 0, 0), towerMat);
    plaza.add(shaft);
    const topMat = new THREE.MeshBasicMaterial({ color: 0xc07f37, toneMapped: false, transparent: true, opacity: 0.16 });
    this.extra.push(topMat);
    const pyramid = new THREE.Mesh(new THREE.ConeGeometry(3.2, 4.6, 4), topMat);
    pyramid.position.y = 29.6;
    pyramid.rotation.y = Math.PI / 4;
    plaza.add(pyramid);
    plaza.position.set(6, 0, z - 22);
    this.group.add(plaza);

    // ---- The Center: magenta neon bands -----------------------------------
    const center = new THREE.Group();
    center.add(new THREE.Mesh(this.towerGeometry(8.4, 24, 8, 0, 0), towerMat));
    const stripMat = new THREE.MeshBasicMaterial({ color: 0xff4fb0, toneMapped: false, transparent: true, opacity: 0.8 });
    this.extra.push(stripMat);
    for (let i = 0; i < 5; i += 1) {
      const strip = new THREE.Mesh(new THREE.BoxGeometry(8.8, 0.2, 8.4), stripMat);
      strip.position.y = 4 + i * 4.6;
      center.add(strip);
    }
    center.position.set(-62, 0, z - 14);
    this.group.add(center);
  }

  private buildWaterfront(): void {
    const rng = mulberry32(9099);
    const waterline = CITY_Z + 30;
    const deckGeo = new THREE.BoxGeometry(360, 2.2, 22);
    const deckMat = new THREE.MeshStandardMaterial({
      color: 0x060c16,
      roughness: 0.95,
      emissive: 0x0d2237,
      emissiveIntensity: 0.14,
    });
    this.materials.push(deckMat);
    this.geos.push(deckGeo);
    const deck = new THREE.Mesh(deckGeo, deckMat);
    deck.position.set(0, 0.4, waterline);
    this.group.add(deck);

    const positions: number[] = [];
    for (let i = 0; i < 240; i += 1) {
      positions.push((rng() - 0.5) * 340, 1.4 + rng() * 0.5, waterline + 8.5 + rng() * 1.4);
    }
    for (let i = 0; i < 180; i += 1) {
      positions.push((rng() - 0.5) * 320, 0.9 + rng() * 4, waterline + 10.4 + rng() * 2);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    const mat = new THREE.PointsMaterial({
      map: glowTexture(),
      color: 0xffd6a0,
      size: 0.95,
      transparent: true,
      opacity: 0.62,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      sizeAttenuation: true,
      fog: false,
    });
    this.geos.push(geo);
    this.extra.push(mat);
    this.group.add(new THREE.Points(geo, mat));

    // clock tower nod on the left
    const towerGeo = new THREE.BoxGeometry(2.8, 11, 2.8);
    const towerMat = new THREE.MeshStandardMaterial({
      color: 0x1a1410,
      roughness: 0.9,
      emissive: 0xffb877,
      emissiveIntensity: 0.22,
    });
    this.materials.push(towerMat);
    this.geos.push(towerGeo);
    const tower = new THREE.Mesh(towerGeo, towerMat);
    tower.position.set(-54, 5.5, waterline + 6);
    this.group.add(tower);
    const capGeo = new THREE.BoxGeometry(2.9, 1.6, 2.9);
    this.geos.push(capGeo);
    const cap = new THREE.Mesh(capGeo, towerMat);
    cap.position.set(-54, 11.6, waterline + 6);
    this.group.add(cap);
    const spireGeo = new THREE.BoxGeometry(0.4, 2.2, 0.4);
    this.geos.push(spireGeo);
    const capSpire = new THREE.Mesh(spireGeo, towerMat);
    capSpire.position.set(-54, 13.5, waterline + 6);
    this.group.add(capSpire);
    const faceGeo = new THREE.CircleGeometry(1.15, 20);
    this.geos.push(faceGeo);
    const faceMat = new THREE.MeshBasicMaterial({ color: 0xfff0cf, toneMapped: false, transparent: true, opacity: 0.9 });
    this.extra.push(faceMat);
    const face = new THREE.Mesh(faceGeo, faceMat);
    face.position.set(-54, 8.4, waterline + 7.45);
    this.group.add(face);
  }

  update(_dt: number, elapsed: number): void {
    for (let i = 0; i < this.beacons.length; i += 1) {
      const sprite = this.beacons[i];
      const phase = (elapsed * this.beaconsBase[i] + i * 1.7) % 4;
      sprite.material.opacity = phase < 0.55 ? 0.85 : 0.12;
    }
  }

  dispose(): void {
    for (const geo of this.geos) geo.dispose();
    for (const mat of this.materials) mat.dispose();
    for (const item of this.extra) item.dispose();
    this.group.clear();
  }
}

function beamGeometry(from: THREE.Vector3, to: THREE.Vector3, thickness: number): THREE.BufferGeometry {
  const dir = new THREE.Vector3().subVectors(to, from);
  const length = dir.length();
  const geo = new THREE.BoxGeometry(thickness, length, thickness);
  const quat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());
  geo.applyQuaternion(quat);
  geo.translate((from.x + to.x) / 2, (from.y + to.y) / 2, (from.z + to.z) / 2);
  return geo;
}
