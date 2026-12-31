import * as THREE from './vendor/three.module.js?v=0.1.0-alpha.3-outland';

export const foreverRiderFit = Object.freeze({
  size: 72.9, height: -16, forward: 4, headTilt: 14, helmetTilt: -1,
  hands: Object.freeze({width: 11, height: 12, forward: 33, roll: 12, pitch: -20, yaw: 4})
});

const helmetPivot = new THREE.Vector3(0, .093, -.018);
export function attachHelmet(head) {
  const mount = new THREE.Group();
  mount.name = 'Forever rider helmet';
  const helmet = new THREE.Group();
  helmet.position.copy(helmetPivot).negate();
  mount.add(helmet);
  head.add(mount);
  previewHelmet(helmet);
  return mount;
}

export function positionHelmet(mount, fit) {
  mount.scale.setScalar(fit.size / 100);
  mount.rotation.x = -THREE.MathUtils.degToRad(fit.helmetTilt);
  mount.position.copy(helmetPivot);
  mount.position.y += fit.height / 1000;
  mount.position.z -= fit.forward / 1000;
}

function previewHelmet(head) {
  const shell = new THREE.MeshStandardMaterial({vertexColors: true, roughness: .72, envMapIntensity: .2, side: THREE.DoubleSide});
  const liner = new THREE.MeshStandardMaterial({color: '#292927', roughness: .84});
  const dialMaterial = new THREE.MeshStandardMaterial({color: '#d5d4ce', roughness: .65});
  const center = helmetPivot;
  const shellGrey = new THREE.Color('#c4c6c8');
  const lowerGrey = new THREE.Color('#b4b7ba');
  const dark = new THREE.Color('#171918');
  const tone = new THREE.Color();
  const {smoothstep} = THREE.MathUtils;
  // Azimuth zero is the brow. The rear exhaust openings sit above the retention dial.
  const vents = [
    [0,.985,.28,.112,0],
    [-.41,1.02,.235,.071,-.14], [.41,1.02,.235,.071,.14],
    [-1.09,1.39,.105,.136,-.57], [1.09,1.39,.105,.136,.57],
    [Math.PI,1.415,.137,.334,0],
    [2.55,1.48,.159,.115,-.53], [3.73,1.48,.159,.115,.53]
  ];
  const turn = 2 * Math.PI;
  const columns = 384, rows = 160;
  const positions = [], colors = [], indices = [];
  for (let j = 0; j <= rows; j++) for (let i = 0; i <= columns; i++) {
    const angle = i / columns * turn;
    const front = Math.cos(angle), side = Math.sin(angle);
    const rear = Math.max(0, -front);
    const lowerEdge = 1.72 - .19 * front - .22 * rear ** 7 + .075 * side ** 2;
    const polar = .001 + j / rows * (lowerEdge - .001);
    const radius = Math.sin(polar);
    const seam = lowerEdge - .17 - .06 * Math.cos(3 * angle);
    const seamDepth = Math.exp(-((polar - seam) ** 2) / .00019);
    const lower = smoothstep(polar, seam, seam + .055);
    let recess = 0;
    for (const [azimuth, middle, halfLength, halfWidth, lean] of vents) {
      const dy = (polar - middle) / halfLength;
      const dx = (Math.atan2(Math.sin(angle - azimuth), Math.cos(angle - azimuth)) - lean * (polar - middle)) / halfWidth;
      const outline = Math.abs(dx) ** 3.5 + Math.abs(dy) ** 3.5;
      recess = Math.max(recess, 1 - smoothstep(outline, .61, 1.32));
    }
    const crownLine = .0013 * Math.exp(-((Math.abs(side) * radius - .39) ** 2) / .003) *
      smoothstep(polar, .24, .62) * (1 - smoothstep(polar, 1.06, 1.4));
    const tuck = smoothstep(polar, lowerEdge - .076, lowerEdge) * .004;
    const offset = crownLine - .0013 * seamDepth - .012 * recess - tuck;
    positions.push(
      center.x + (.111 + offset) * radius * side * (1 - .07 * rear),
      center.y + (.099 + offset) * Math.cos(polar) - .01 * rear * radius,
      center.z - ((front > 0 ? .143 : .156) + offset) * radius * front
    );
    tone.copy(shellGrey).lerp(lowerGrey, lower).multiplyScalar(1 - .1 * seamDepth)
      .lerp(dark, smoothstep(recess, .16, .88));
    tone.toArray(colors, colors.length);
    const index = j * (columns + 1) + i;
    if (i < columns && j < rows) indices.push(index, index + columns + 1, index + 1,
      index + 1, index + columns + 1, index + columns + 2);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  head.add(new THREE.Mesh(geometry, shell));

  function strap(points, radius) {
    const curve = new THREE.CatmullRomCurve3(points.map(point => new THREE.Vector3(...point)));
    head.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 16, radius, 6, false), liner));
  }
  for (const side of [-1, 1]) {
    strap([[side*.098,.081,.048],[side*.090,.048,.043],[side*.070,-.003,-.016]], .0034);
    strap([[side*.089,.086,-.067],[side*.070,-.003,-.016],[side*.044,-.035,-.073],[0,-.041,-.085]], .0034);
    strap([[side*.088,.071,.057],[side*.061,.043,.111],[0,.041,.121]], .0045);
  }
  const dial = new THREE.Mesh(new THREE.CylinderGeometry(.016, .016, .012, 24), liner);
  dial.rotation.x = Math.PI / 2;
  dial.position.set(0,.044,.128);
  head.add(dial);
  const dialCap = new THREE.Mesh(new THREE.CircleGeometry(.011, 24), dialMaterial);
  dialCap.position.set(0,.044,.1342);
  head.add(dialCap);
}

