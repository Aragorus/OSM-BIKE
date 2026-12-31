import { CanvasTexture, Color, Texture, SRGBColorSpace, Vector3 } from './vendor/three.module.js?v=0.1.0-alpha.3-outland';
import {assetMaterialHooks} from './asset-fade.js?v=0.1.0-alpha.3-outland';
import { compatibleFaceSize, isFaceTexture } from './rider-face-data.js?v=0.1.0-alpha.3-outland';

const referenceSamples = new WeakMap();

function sampleSkin(image, centers, patchWidth, patchHeight) {
  const width = image?.naturalWidth || image?.width;
  const height = image?.naturalHeight || image?.height;
  if (!width || !height) return null;
  const canvas = document.createElement('canvas');
  canvas.width = centers.length * 5;
  canvas.height = 5;
  const ctx = canvas.getContext('2d');
  for (const [i, [u, v]] of centers.entries()) {
    ctx.drawImage(image, (u - patchWidth / 2) * width, (v - patchHeight / 2) * height,
      patchWidth * width, patchHeight * height, i * 5, 0, 5, 5);
  }
  const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
  const samples = [[], [], []];
  for (let i = 0; i < pixels.length; i += 4) {
    if (pixels[i + 3] < 250) continue;
    for (let channel = 0; channel < 3; channel++) samples[channel].push(pixels[i + channel]);
  }
  if (!samples[0].length) return null;
  const median = samples.map(values => values.sort((a, b) => a - b)[Math.floor(values.length / 2)] / 255);
  return new Color().setRGB(...median, SRGBColorSpace);
}

function skinToneGain(referenceImage, photoSkin) {
  const gain = new Vector3(1, 1, 1);
  if (!referenceImage || !photoSkin) return gain;
  if (!referenceSamples.has(referenceImage)) {
    // The original Thin Human atlas keeps the exposed neck and cheek skin
    // in separate UV islands. Sample both to avoid matching a single shadow.
    referenceSamples.set(referenceImage, sampleSkin(referenceImage,
      [[.252, .036], [.682, .59], [.818, .59]], .014, .018));
  }
  const reference = referenceSamples.get(referenceImage);
  if (!reference) return gain;
  const ratio = (target, source) => Math.min(1.35, Math.max(.43, target / Math.max(.02, source)));
  return gain.set(ratio(reference.r, photoSkin.r), ratio(reference.g, photoSkin.g), ratio(reference.b, photoSkin.b));
}

export class RiderFaceMaterial {
  constructor(root) {
    this.meshes = [];
    root.traverse(mesh => {
      if (mesh.isSkinnedMesh && mesh.material?.name === 'Original_ThinHuman_skin') {
        this.meshes.push({mesh, source: mesh.material});
      }
    });
  }

  set(data) {
    if (this.data === data) {
      if (this.texture?.isCanvasTexture) this.texture.needsUpdate = true;
      return;
    }
    this.clear();
    this.data = data;
    if (!this.meshes.length) return;
    if (typeof HTMLCanvasElement !== 'undefined' && data instanceof HTMLCanvasElement) {
      this.applyTexture(new CanvasTexture(data));
      return;
    }
    if (!isFaceTexture(data)) return;
    const image = new Image();
    image.onload = () => {
      if (this.image !== image || !compatibleFaceSize(image.naturalWidth, image.naturalHeight)) return;
      this.applyTexture(new Texture(image));
      this.onChange?.();
    };
    this.image = image;
    image.src = data;
  }

  applyTexture(texture) {
    this.revision=(this.revision||0)+1;
    this.texture = texture;
    this.texture.colorSpace = SRGBColorSpace;
    this.texture.needsUpdate = true;
    const photoSkin = sampleSkin(texture.image, [[.34, .53], [.66, .53]], .085, .075);
    for (const entry of this.meshes) {
      const source = entry.mesh.material;
      const toneGain = skinToneGain(source.map?.image, photoSkin);
      const material = source.clone(),sourceHooks=assetMaterialHooks(source);
      material.onBeforeCompile = (shader, renderer) => {
        sourceHooks.compile.call(material,shader,renderer);
        shader.uniforms.riderFaceMap = {value: this.texture};
        shader.uniforms.riderFaceTone = {value: toneGain};
        shader.vertexShader = 'varying vec3 riderFacePosition;\n' + shader.vertexShader.replace(
          '#include <begin_vertex>', '#include <begin_vertex>\nriderFacePosition = position;');
        shader.fragmentShader = 'varying vec3 riderFacePosition;\nuniform sampler2D riderFaceMap;\nuniform vec3 riderFaceTone;\n' +
          shader.fragmentShader.replace('#include <normal_fragment_begin>', `
            {
              vec3 head = riderFacePosition;
              float angle = atan(head.x, max(.00001, .012 - head.z));
              float vertical = (head.y - 1.625) / .083;
              float outline = length(vec2(angle / 1.42, vertical));
              float cheekFade = 1.0 - smoothstep(.61, 1.19, abs(angle));
              float earFade = 1.0 - smoothstep(.053, .078, abs(head.x));
              float depthFade = 1.0 - smoothstep(-.023, .012, head.z);
              float coverage = (1.0 - smoothstep(.73, 1.0, outline)) * cheekFade * earFade * depthFade;
              vec2 faceUV = vec2(.5 + angle / 2.8, .5 + vertical * .35);
              // Align the capture guide's eye line with the model's eye sockets.
              float eyeRow = 1.0 - smoothstep(.006, .033, abs(head.y - 1.660));
              float eyeColumn = smoothstep(.008, .019, abs(head.x)) *
                (1.0 - smoothstep(.049, .068, abs(head.x)));
              faceUV.y -= .056 * eyeRow * eyeColumn;
              vec3 photo = texture2D(riderFaceMap, clamp(faceUV, 0.0, 1.0)).rgb;
              float luminance = dot(photo, vec3(.2126, .7152, .0722));
              float chroma = max(max(photo.r, photo.g), photo.b) - min(min(photo.r, photo.g), photo.b);
              float neutralHighlight = smoothstep(.35, .70, luminance) * (1.0 - smoothstep(.03, .12, chroma));
              float toneWeight = mix(.45, .92, smoothstep(.015, .11, luminance)) * (1.0 - .65 * neutralHighlight);
              photo *= mix(vec3(1.0), riderFaceTone, toneWeight);
              diffuseColor.rgb = mix(diffuseColor.rgb, photo, coverage);
            }
            #include <normal_fragment_begin>`);
      };
      material.customProgramCacheKey = () => 'rider-face-v4:' + sourceHooks.key;
      Object.assign(entry, {source, material});
      entry.mesh.material = material;
    }
  }

  clear() {
    if (this.image) this.image.onload = null;
    this.image = null;
    for (const entry of this.meshes) {
      if (!entry.material) continue;
      entry.mesh.material = entry.source;
      this.revision=(this.revision||0)+1;
      entry.material.dispose();
      entry.material = null;
    }
    this.texture?.dispose();
    this.texture = null;
  }

  restoreClone(sourceRoot, cloneRoot) {
    const sources = new Map(this.meshes.filter(entry => entry.material).map(entry => [entry.mesh, entry.source]));
    function restore(source, clone) {
      if (sources.has(source)) clone.material = sources.get(source);
      source.children.forEach((child, index) => restore(child, clone.children[index]));
    }
    if (sources.size) restore(sourceRoot, cloneRoot);
  }
}
