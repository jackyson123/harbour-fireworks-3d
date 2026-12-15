/** Shared scene geography: lanes, heights, camera staging. */

export const LANE_X: readonly [number, number, number] = [-11.5, 0, 11.5];
export const LANE_COLORS: readonly [number, number, number] = [0xffb43c, 0xff4fa8, 0x37d7ff];
export const LANE_CSS: readonly [string, string, string] = ["#ffb43c", "#ff4fa8", "#37d7ff"];
export const LANE_NAMES_CN: readonly [string, string, string] = ["左", "中", "右"];

export const RING_Y = 19.5;
export const RING_Z = -9;
export const BARGE_Z = -7.5;
export const WATER_Y = 0;
export const CITY_Z = -104;

export const CAMERA = {
  desktop: { position: [0, 12, 50] as const, target: [0, 7.5, -30] as const, fov: 42 },
  portrait: { position: [0, 11.5, 62] as const, target: [0, 8.5, -26] as const, fov: 52 },
};
