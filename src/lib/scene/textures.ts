import * as THREE from "three";

/**
 * Every texture in the game is drawn on a canvas at load time: no image files,
 * no network requests, nothing to fail on a Vercel cold start.
 */

function makeCanvas(width: number, height: number): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("2D canvas context unavailable");
  return { canvas, ctx };
}

const cache = new Map<string, THREE.Texture>();

function cached(key: string, build: () => THREE.Texture): THREE.Texture {
  const hit = cache.get(key);
  if (hit) return hit;
  const tex = build();
  cache.set(key, tex);
  return tex;
}

/** Soft round glow, the building block of every spark and lamp. */
export function glowTexture(): THREE.Texture {
  return cached("glow", () => {
    const { canvas, ctx } = makeCanvas(128, 128);
    const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, "rgba(255,255,255,1)");
    g.addColorStop(0.18, "rgba(255,255,255,0.92)");
    g.addColorStop(0.45, "rgba(255,255,255,0.32)");
    g.addColorStop(0.75, "rgba(255,255,255,0.06)");
    g.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  });
}

/** Tight crisp dot for stars and distant promenade lights. */
export function starTexture(): THREE.Texture {
  return cached("star", () => {
    const { canvas, ctx } = makeCanvas(64, 64);
    const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, "rgba(255,255,255,1)");
    g.addColorStop(0.2, "rgba(255,255,255,0.8)");
    g.addColorStop(0.5, "rgba(255,255,255,0.16)");
    g.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  });
}

/** Vertical light streak: rocket trails, launch beams, water reflections. */
export function streakTexture(): THREE.Texture {
  return cached("streak", () => {
    const { canvas, ctx } = makeCanvas(64, 256);
    const g = ctx.createLinearGradient(0, 0, 0, 256);
    g.addColorStop(0, "rgba(255,255,255,0)");
    g.addColorStop(0.25, "rgba(255,255,255,0.55)");
    g.addColorStop(0.62, "rgba(255,255,255,1)");
    g.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 256);
    // soften the horizontal edges
    const fade = ctx.createLinearGradient(0, 0, 64, 0);
    fade.addColorStop(0, "rgba(0,0,0,1)");
    fade.addColorStop(0.35, "rgba(0,0,0,0)");
    fade.addColorStop(0.65, "rgba(0,0,0,0)");
    fade.addColorStop(1, "rgba(0,0,0,1)");
    ctx.globalCompositeOperation = "destination-out";
    ctx.fillStyle = fade;
    ctx.fillRect(0, 0, 64, 256);
    ctx.globalCompositeOperation = "source-over";
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  });
}

/** Window grid used as the emissive map on the merged skyline. */
export function windowTexture(): THREE.Texture {
  return cached("windows", () => {
    const W = 256;
    const H = 512;
    const { canvas, ctx } = makeCanvas(W, H);
    ctx.fillStyle = "#02040a";
    ctx.fillRect(0, 0, W, H);
    const cols = 8;
    const rows = 20;
    const cw = W / cols;
    const ch = H / rows;
    const warm = ["#ffd79a", "#ffc06b", "#fff0c9", "#ffcf86"];
    const cool = ["#a9e4ff", "#d6ecff", "#8fd0ff"];
    let s = 20260101;
    const rand = () => {
      s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
      return s / 4294967296;
    };
    for (let r = 0; r < rows; r += 1) {
      const floorLit = rand() < 0.55;
      for (let c = 0; c < cols; c += 1) {
        if (!floorLit && rand() < 0.72) continue;
        if (rand() < 0.34) continue;
        const palette = rand() < 0.18 ? cool : warm;
        const color = palette[Math.floor(rand() * palette.length)];
        ctx.fillStyle = color;
        ctx.globalAlpha = 0.5 + rand() * 0.5;
        ctx.fillRect(c * cw + cw * 0.26, r * ch + ch * 0.3, cw * 0.46, ch * 0.4);
      }
    }
    ctx.globalAlpha = 1;
    // faint floor bands keep the grid reading as a building, not a checkerboard
    ctx.fillStyle = "rgba(90,140,200,0.08)";
    for (let r = 0; r < rows; r += 1) ctx.fillRect(0, r * ch + ch * 0.86, W, 1);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.anisotropy = 4;
    return tex;
  });
}

/** The bauhinia (洋紫荊) emblem: five petals, used on barges and pads. */
export function bauhiniaTexture(): THREE.Texture {
  return cached("bauhinia", () => {
    const S = 256;
    const { canvas, ctx } = makeCanvas(S, S);
    ctx.clearRect(0, 0, S, S);
    ctx.translate(S / 2, S / 2);
    const petal = (angle: number) => {
      ctx.save();
      ctx.rotate(angle);
      const g = ctx.createLinearGradient(0, -20, 0, -120);
      g.addColorStop(0, "rgba(255,255,255,0.98)");
      g.addColorStop(0.45, "rgba(255,236,250,0.92)");
      g.addColorStop(1, "rgba(255,150,215,0.55)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(0, -8);
      ctx.bezierCurveTo(38, -46, 44, -104, 0, -120);
      ctx.bezierCurveTo(-44, -104, -38, -46, 0, -8);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    };
    for (let i = 0; i < 5; i += 1) petal((i * Math.PI * 2) / 5 - Math.PI / 2);
    const core = ctx.createRadialGradient(0, 0, 2, 0, 0, 26);
    core.addColorStop(0, "rgba(255,255,255,1)");
    core.addColorStop(1, "rgba(255,120,200,0)");
    ctx.fillStyle = core;
    ctx.beginPath();
    ctx.arc(0, 0, 26, 0, Math.PI * 2);
    ctx.fill();
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  });
}

/** Seamless value noise for water shimmer and smoke. */
export function noiseTexture(size = 128, seed = 7): THREE.Texture {
  return cached(`noise:${size}:${seed}`, () => {
    const { canvas, ctx } = makeCanvas(size, size);
    const img = ctx.createImageData(size, size);
    let s = seed >>> 0;
    const rand = () => {
      s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
      return s / 4294967296;
    };
    for (let i = 0; i < size * size; i += 1) {
      const v = Math.floor(rand() * 255);
      img.data[i * 4] = v;
      img.data[i * 4 + 1] = v;
      img.data[i * 4 + 2] = v;
      img.data[i * 4 + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.minFilter = THREE.LinearFilter;
    return tex;
  });
}

/** Soft horizontal cloud band for the haze above the skyline. */
export function hazeTexture(): THREE.Texture {
  return cached("haze", () => {
    const { canvas, ctx } = makeCanvas(256, 128);
    const g = ctx.createRadialGradient(128, 64, 4, 128, 64, 120);
    g.addColorStop(0, "rgba(120,175,235,0.55)");
    g.addColorStop(0.5, "rgba(80,130,200,0.18)");
    g.addColorStop(1, "rgba(40,70,140,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 256, 128);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  });
}

export function disposeTextureCache(): void {
  for (const tex of cache.values()) tex.dispose();
  cache.clear();
}
