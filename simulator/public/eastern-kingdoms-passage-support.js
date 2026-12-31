// Placement-local collision ramps fitted to the native floors and terrain.
// Each row gives the distance along the crossing and the heights at the lanes.
const crossings = [
  {
    file: 108238, placement: 373730, alongX: true,
    lanes: [-116, -114, -112, -110, -108],
    rows: [
      [-272, 41.206, 41.262, 41.355, 41.477, 41.625],
      [-263, 41.94, 41.94, 41.94, 41.94, 41.94],
    ],
  },
  {
    file: 110684, placement: 163164, alongX: false,
    lanes: [-2, -1, 0, 1, 2],
    rows: [
      [-6, -1.08, -1.08, -1.08, -1.08, -1.08],
      [-3.3, -1.11, -1.11, -1.11, -1.11, -1.11],
      [1, -2.013, -2.007, -2.001, -1.984, -1.967],
    ],
  },
  {
    file: 110684, placement: 163164, alongX: false,
    lanes: [-2.4, -1, 1, 2],
    rows: [
      [-532, -73.498, -73.621, -73.739, -73.714],
      [-527.2, -73.01, -73.01, -73.01, -73.01],
      [-521, -73.04, -73.04, -73.04, -73.04],
    ],
  },
];

export function easternKingdomsPassageSupport(file) {
  const meshes = new Map();
  for (const {file: model, placement, alongX, lanes, rows} of crossings) {
    if (model !== file) continue;
    const mesh = meshes.get(placement) ?? {positions: [], collision: []};
    for (let row = 1; row < rows.length; row++) {
      const start = mesh.positions.length / 3;
      const [near, far] = [rows[row - 1], rows[row]];
      for (const [i, lane] of lanes.entries()) {
        for (const profile of [near, far]) {
          const distance = profile[0];
          mesh.positions.push(alongX ? distance : lane, profile[i + 1], alongX ? lane : distance);
        }
        if (i === 0) continue;
        const a = start + (i - 1) * 2;
        if (alongX) mesh.collision.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
        else mesh.collision.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    }
    meshes.set(placement, mesh);
  }
  for (const mesh of meshes.values()) {
    mesh.positions = new Float32Array(mesh.positions);
    mesh.collision = new Uint32Array(mesh.collision);
  }
  return meshes;
}
