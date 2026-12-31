import { FACE_SIZE, FACE_MAX_LENGTH, validFace } from './rider-face-data.js?v=0.1.0-alpha.3-outland';

const storageKey = 'wowbike-rider-face';
const clamp = value => Math.min(1, Math.max(0, value));
const ditherThresholds = [
  [0, 8, 2, 10],
  [12, 4, 14, 6],
  [3, 11, 1, 9],
  [15, 7, 13, 5]
];

export function readRiderFace() {
  try {
    const face = JSON.parse(localStorage.getItem(storageKey));
    if (validFace(face)) return {...face, share: face.share === true};
  } catch {}
  return null;
}

export function saveRiderFace(face) {
  if (face) localStorage.setItem(storageKey, JSON.stringify(face));
  else localStorage.removeItem(storageKey);
}

// The guide and capture both use the central square of the video. Only this
// crop exists in memory, and only the blended texture is saved.
export function captureFaceView(video, canvas = createFaceCanvas()) {
  const side = Math.min(video.videoWidth, video.videoHeight);
  const ctx = canvas.getContext('2d', {willReadFrequently: true});
  ctx.drawImage(video, (video.videoWidth - side) / 2, (video.videoHeight - side) / 2,
    side, side, 0, 0, canvas.width, canvas.height);
  return ctx.getImageData(0, 0, canvas.width, canvas.height);
}

export function createFaceCanvas(size = FACE_SIZE) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  return canvas;
}

export function drawFaceProjection(canvas, photo, adjustments = {}) {
  const {eyeSpacing = 1, eyeMouthSpacing = 1, raise = 0} = adjustments;
  const size = canvas.width;
  const ctx = canvas.getContext('2d');
  const image = ctx.createImageData(size, size);
  const eyes = .41, mouth = .65;
  const targetEyes = eyes - raise;
  const targetMouth = targetEyes + (mouth - eyes) * eyeMouthSpacing;
  for (let y = 0; y < size; y++) {
    const v = y / (size - 1);
    let sourceY;
    if (v <= targetEyes) sourceY = v / targetEyes * eyes;
    else if (v <= targetMouth) sourceY = eyes + (v - targetEyes) / eyeMouthSpacing;
    else sourceY = mouth + (v - targetMouth) / (1 - targetMouth) * (1 - mouth);
    const eyeRow = clamp(1 - Math.abs(sourceY - eyes) / .14);
    const eyeScale = (eyeSpacing - 1) * eyeRow * eyeRow * (3 - 2 * eyeRow);
    const source = clamp(sourceY) * (photo.height - 1);
    const py = Math.floor(source), ty = source - py;
    const row = py * photo.width * 4, nextRow = Math.min(py + 1, photo.height - 1) * photo.width * 4;
    const vertical = (v - .5) / .35;
    for (let x = 0; x < size; x++) {
      const angle = (x / (size - 1) - .5) * 2.8, pixel = (y * size + x) * 4;
      image.data[pixel + 3] = 255;
      if (Math.hypot(angle / 1.42, vertical) > 1.02) continue;

      const eyeColumn = clamp((.65 - Math.abs(angle)) / .28);
      const sampleAngle = angle / (1 + eyeScale * eyeColumn);
      const sx = (.5 - .30 * Math.sin(sampleAngle)) * (photo.width - 1);
      const px = Math.floor(sx), tx = sx - px;
      const threshold = (ditherThresholds[y % 4][x % 4] + .5) / 16;
      for (let channel = 0; channel < 3; channel++) {
        const index = px * 4 + channel;
        const top = photo.data[row + index] * (1 - tx) + photo.data[row + index + 4] * tx;
        const bottom = photo.data[nextRow + index] * (1 - tx) + photo.data[nextRow + index + 4] * tx;
        image.data[pixel + channel] = Math.floor((top * (1 - ty) + bottom * ty) / 8 + threshold) * 8;
      }
    }
  }
  ctx.putImageData(image, 0, 0);
}

export function makeFaceTexture(photo, adjustments) {
  const canvas = createFaceCanvas();
  drawFaceProjection(canvas, photo, adjustments);
  for (const quality of [.84, .68, .48, .28]) {
    const texture = canvas.toDataURL('image/jpeg', quality);
    if (texture.length <= FACE_MAX_LENGTH) return texture;
  }
  throw Error('The face texture could not be compressed. Please retake the photo.');
}
