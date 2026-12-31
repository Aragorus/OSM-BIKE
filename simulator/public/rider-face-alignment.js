import {FACE_SIZE} from './rider-face-data.js?v=0.1.0-alpha.3-outland';

const modelDirectory = new URL('./vendor/face-api/', import.meta.url);
let detector;

export function loadFaceDetector() {
  if (!detector) {
    detector = (async () => {
      const script = document.createElement('script');
      script.src = new URL('face-api.min.js', modelDirectory);
      const faceapi = await new Promise((resolve, reject) => {
        script.onload = () => resolve(globalThis.faceapi);
        script.onerror = () => reject(Error('Face alignment could not load.'));
        document.head.append(script);
      });
      await Promise.all([
        faceapi.nets.tinyFaceDetector.loadFromUri(modelDirectory.href),
        faceapi.nets.faceLandmark68TinyNet.loadFromUri(modelDirectory.href)
      ]);
      return faceapi;
    })().catch(error => { detector = undefined; throw error; });
  }
  return detector;
}

const average = points => ({
  x: points.reduce((sum, p) => sum + p.x, 0) / points.length,
  y: points.reduce((sum, p) => sum + p.y, 0) / points.length
});

export async function detectFaceFeatures(photo) {
  const faceapi = await loadFaceDetector();
  const source = document.createElement('canvas');
  source.width = photo.width;
  source.height = photo.height;
  source.getContext('2d').putImageData(photo, 0, 0);
  const detection = document.createElement('canvas');
  detection.width = detection.height = 224;
  detection.getContext('2d').drawImage(source, 0, 0, 224, 224);
  const face = await faceapi.detectSingleFace(detection,
    new faceapi.TinyFaceDetectorOptions({inputSize: 224, scoreThreshold: .5})).withFaceLandmarks(true);
  if (!face) return null;
  const points = face.landmarks.positions.map(({x, y}) => ({x: x / 224, y: y / 224}));
  const eyes = [average(points.slice(36, 42)), average(points.slice(42, 48))].sort((a, b) => a.x - b.x);
  const mouth = [points[48], points[54]].sort((a, b) => a.x - b.x);
  if ([...eyes, ...mouth].some(p => p.x < .03 || p.x > .97 || p.y < .03 || p.y > .97) ||
      eyes[1].x - eyes[0].x < .06 || mouth[1].x - mouth[0].x < .04 ||
      Math.min(...mouth.map(p => p.y)) - Math.max(...eyes.map(p => p.y)) < .07) return null;
  return {eyes, mouth};
}

const clamp = value => Math.max(0, Math.min(1, value));
const mix = (a, b, t) => a + (b - a) * t;

function rowMapping(x, y, left, right, [a, b]) {
  if (x < left) return {x: mix(0, a.x, x / left), y: mix(y, a.y, x / left)};
  if (x > right) return {x: mix(b.x, 1, (x - right) / (1 - right)), y: mix(b.y, y, (x - right) / (1 - right))};
  const t = (x - left) / (right - left);
  return {x: mix(a.x, b.x, t), y: mix(a.y, b.y, t)};
}

export function alignFacePhoto(photo, {eyes, mouth}) {
  const {width, height, data} = photo;
  const result = new ImageData(FACE_SIZE, FACE_SIZE);
  // Inverse warp anchored by the eye centers, lip corners, and image edges.
  // The destination landmarks match the existing front camera guides.
  for (let x = 0; x < FACE_SIZE; x++) {
    const u = x / (FACE_SIZE - 1);
    const eyeRow = rowMapping(u, .41, .42, .58, eyes);
    const lipRow = rowMapping(u, .65, .45, .55, mouth);
    for (let y = 0; y < FACE_SIZE; y++) {
      const v = y / (FACE_SIZE - 1);
      let a, b, t;
      if (v < .41) {
        a = {x: u, y: 0}; b = eyeRow; t = v / .41;
      } else if (v < .65) {
        a = eyeRow; b = lipRow; t = (v - .41) / .24;
      } else {
        a = lipRow; b = {x: u, y: 1}; t = (v - .65) / .35;
      }
      const sx = clamp(mix(a.x, b.x, t)) * (width - 1);
      const sy = clamp(mix(a.y, b.y, t)) * (height - 1);
      const x0 = Math.floor(sx), x1 = Math.min(width - 1, x0 + 1);
      const y0 = Math.floor(sy), y1 = Math.min(height - 1, y0 + 1);
      for (let c = 0; c < 4; c++) {
        const top = mix(data[(y0 * width + x0) * 4 + c], data[(y0 * width + x1) * 4 + c], sx - x0);
        const bottom = mix(data[(y1 * width + x0) * 4 + c], data[(y1 * width + x1) * 4 + c], sx - x0);
        result.data[(y * FACE_SIZE + x) * 4 + c] = mix(top, bottom, sy - y0);
      }
    }
  }
  return result;
}
