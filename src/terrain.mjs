// Source-independent terrain contract. A real DEM provider can replace this
// function without changing the resident GPU buffer or render pipeline.
export const TILE_SIZE = 192;
export const SEGMENTS = 32;
export const SIDE = SEGMENTS + 3; // a one-sample apron on each side
export const SAMPLES = SIDE * SIDE;
export const TILE_BYTES = SAMPLES * Float32Array.BYTES_PER_ELEMENT;
export const STEP = TILE_SIZE / SEGMENTS;

// Continuous global function: adjoining tiles sample identical coordinates.
export function elevation(x, z) {
  return 26 * Math.sin(x / 345 + z / 571)
    + 19 * Math.cos(z / 233 - x / 577)
    + 9 * Math.sin(x / 108 + z / 154)
    + 4 * Math.cos(x / 39 - z / 86)
    + 2.2 * Math.sin(x / 21 + z / 35);
}

export function prepareTile(tx, tz, sample=elevation) {
  const heights = new Float32Array(SAMPLES);
  const x0 = tx * TILE_SIZE, z0 = tz * TILE_SIZE;
  let min = Infinity, max = -Infinity;
  for (let j = 0; j < SIDE; j++) {
    for (let i = 0; i < SIDE; i++) {
      const h = sample(x0 + (i - 1) * STEP, z0 + (j - 1) * STEP);
      heights[j * SIDE + i] = h;
      min = Math.min(min, heights[j * SIDE + i]);
      max = Math.max(max, heights[j * SIDE + i]);
    }
  }
  return {tx, tz, heights, min, max};
}

export function makeIndices() {
  const width = SEGMENTS + 1;
  const indices = new Uint16Array(SEGMENTS * SEGMENTS * 6);
  let p = 0;
  for (let z = 0; z < SEGMENTS; z++) for (let x = 0; x < SEGMENTS; x++) {
    const a = z * width + x, b = a + 1, c = a + width, d = c + 1;
    indices.set([a, c, b, b, c, d], p); p += 6;
  }
  return indices;
}
