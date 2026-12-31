import {materialLab} from './gpu-material-stages.js';
import * as THREE from './vendor/three.module.js?v=0.1.0-alpha.3-outland';
import {G,N} from './gpu-runtime.js';

const jerseyHem = 1.116;
const bibHem = .650;
const bibWaist = jerseyHem + .022;

// Evaluate the clothing cut in the bind pose so the hems travel with the skin.
export function createRiderOutfit(rider,{native=false}={}) {
  if(native&&!materialLab.has(1))return new Map();
  let skin;
  rider.traverse(mesh => {
    if (mesh.material?.name === 'Original_ThinHuman_skin') skin = mesh.material;
  });
  if (!skin) return new Map();

  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 1024;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff';
  // Block lettering from the reference, with chamfered P/S corners and squared counters.
  ctx.translate(512, 378);
  ctx.scale(2.23, 1.80);
  ctx.translate(-103, -50);
  const glyphs = [
    'M0 0 H43 L56 12 V46 L43 60 H19 V100 H0 Z M19 19 H38 V41 H19 Z',
    'M65 100 L89 0 H108 L132 100 H113 L108 78 H89 L84 100 Z M93 59 H104 L98.5 34 Z',
    'M140 13 L153 0 H187 L202 12 V24 H182 V19 H160 V40 H189 L201 52 V87 L187 100 H153 L140 87 V75 H159 V82 H181 V59 H153 L140 45 Z'
  ];
  for (const glyph of glyphs) ctx.fill(new Path2D(glyph), 'evenodd');
  const lettering = new THREE.CanvasTexture(canvas);
  lettering.flipY = false;
  lettering.anisotropy = 4;

  if(native)return nativeOutfit(rider,skin,lettering);

  const bindVertex = `
    varying vec3 outfitPosition;
    varying vec3 outfitNormal;
  `;
  const jersey = skin.clone();
  jersey.customProgramCacheKey=()=>'rider-jersey-pas-v1';
  jersey.onBeforeCompile = shader => {
    shader.uniforms.outfitLettering = {value: lettering};
    shader.vertexShader = bindVertex + shader.vertexShader.replace('#include <begin_vertex>', `
      #include <begin_vertex>
      outfitPosition = position;
      outfitNormal = normal;
    `);
    shader.fragmentShader = bindVertex + 'uniform sampler2D outfitLettering;\n' +
      shader.fragmentShader.replace('#include <map_fragment>', `
        #include <map_fragment>
        vec3 p = outfitPosition;
        float x = abs(p.x);
        float collar = 1.524 + .37 * min(x, .15) + .06 * p.z;
        float sleeve = .267 + .18 * (p.y - 1.35);
        float edge = min(min(p.y - ${jerseyHem.toFixed(3)}, collar - p.y), sleeve - x);
        float coverage = smoothstep(-max(fwidth(edge), .0007), max(fwidth(edge), .0007), edge);
        vec3 cloth = vec3(.214, .107, .046);
        float weave = p.y * 1500.0;
        cloth *= 1.0 + .035 * cos(weave) * (1.0 - smoothstep(.5, 3.14, fwidth(weave)));
        vec2 printUV = vec2(.5 + p.x / .38, (1.52 - p.y) / .47);
        float ink = texture2D(outfitLettering, clamp(printUV, 0.0, 1.0)).a;
        ink *= smoothstep(.15, .55, normalize(outfitNormal).z);
        cloth = mix(cloth, vec3(.887, .854, .745), ink);
        // Match the underlying body to the shorts where the two surfaces meet at the hem.
        float shortsEdge = min(min(p.y - ${bibHem.toFixed(3)}, ${bibWaist.toFixed(3)} - p.y), .235 - x);
        float hemAA = max(fwidth(shortsEdge), .0007);
        float shortsCoverage = smoothstep(-hemAA, hemAA, shortsEdge);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.12, .055, .025), shortsCoverage);
        diffuseColor.rgb = mix(diffuseColor.rgb, cloth, coverage);
      `);
  };

  const materials = new Map();
  rider.traverse(mesh => {
    if (!mesh.isSkinnedMesh) return;
    const original = mesh.material;
    if (/^(Original_ThinHuman_skin|PNS_)/.test(original.name)) {
      materials.set(mesh, {original, proposed: jersey});
    } else if (original.name === 'Brown_riding_shorts') {
      // The source groups the hands with the shorts, but preserves their skin UVs.
      const shorts = original.clone();
      shorts.customProgramCacheKey=()=>'rider-bib-shorts-v1';
      shorts.color.set(0xffffff);
      shorts.map = skin.map;
      shorts.onBeforeCompile = shader => {
        const varyings = 'varying vec2 outfitXY;\n';
        shader.vertexShader = varyings + shader.vertexShader.replace('#include <begin_vertex>', `
          #include <begin_vertex>
          outfitXY = position.xy;
        `);
        shader.fragmentShader = varyings + shader.fragmentShader.replace('#include <map_fragment>', `
          #include <map_fragment>
          if (abs(outfitXY.x) < .4) {
            if (outfitXY.y < ${(bibHem + .002).toFixed(3)}) discard;
            diffuseColor.rgb = vec3(.12, .055, .025);
          }
        `);
      };
      materials.set(mesh, {original, proposed: shorts});
    }
  });
  return materials;
}

// Match the original cut and artwork in the *unskinned* attributes. The
// renderer still skins the geometry; the interpolation follows that geometry.
function nativeOutfit(rider,skin,lettering){
  const convert=source=>{const m=new G.MeshStandardNodeMaterial();for(const k of Object.keys(source)){if(k in m&&!/^(is[A-Z]|_|id$|uuid$|type$|version$)/.test(k))m[k]=source[k];}return m;};
  const p=N.varying(N.attribute('position','vec3')),n=N.varying(N.attribute('normal','vec3'));
  const x=p.x.abs(),aa=edge=>N.fwidth(edge).max(.0007),coverage=edge=>N.smoothstep(aa(edge).negate(),aa(edge),edge);
  const collar=x.min(.15).mul(.37).add(1.524).add(p.z.mul(.06)),sleeve=p.y.sub(1.35).mul(.18).add(.267);
  const jerseyMask=coverage(p.y.sub(jerseyHem).min(collar.sub(p.y)).min(sleeve.sub(x)));
  const shortsMask=coverage(p.y.sub(bibHem).min(N.float(bibWaist).sub(p.y)).min(N.float(.235).sub(x)));
  const weave=p.y.mul(1500),thread=N.float(1).add(weave.cos().mul(.035).mul(N.float(1).sub(N.smoothstep(.5,3.14,N.fwidth(weave)))));
  const uv=N.vec2(p.x.div(.38).add(.5),N.float(1.52).sub(p.y).div(.47)).clamp(0,1);
  const ink=N.texture(lettering,uv).a.mul(N.smoothstep(.15,.55,n.normalize().z));
  const bib=N.vec3(.12,.055,.025),cloth=N.mix(N.vec3(.214,.107,.046).mul(thread),N.vec3(.887,.854,.745),ink);
  // Use the original skin texture explicitly. materialColor is a contextual
  // reference and can be specialised against a different mesh when the same
  // graph is cloned for riders. The GLTF uses UV0 for its skin atlas.
  const sampleSkin=()=>skin.map?.isTexture?N.texture(skin.map,N.uv(skin.map.channel??0)).mul(N.vec4(N.uniform(skin.color),1)):N.vec4(N.uniform(skin.color),1);
  const jersey=convert(skin);jersey.map=skin.map;
  const skinColor=sampleSkin();
  jersey.colorNode=N.vec4(N.mix(N.mix(skinColor.rgb,bib,shortsMask),cloth,jerseyMask),skinColor.a);
  // The legacy outfit changes only albedo, never the material roughness.
  jersey.userData={...skin.userData,nativeRiderOutfit:true};
  const materials=new Map();
  rider.traverse(mesh=>{
    if(!mesh.isSkinnedMesh)return;const original=mesh.material;
    if(/^(Original_ThinHuman_skin|PNS_)/.test(original.name))materials.set(mesh,{original,proposed:jersey});
    else if(original.name==='Brown_riding_shorts'){
      const shorts=convert(original);shorts.color=new G.Color(0xffffff);shorts.map=skin.map;
      const bare=sampleSkin();shorts.colorNode=N.vec4(N.mix(bare.rgb,bib,x.lessThan(.4).toFloat()),bare.a);
      shorts.maskNode=x.greaterThanEqual(.4).or(p.y.greaterThanEqual(bibHem+.002));
      shorts.userData={...original.userData,nativeRiderOutfit:true};materials.set(mesh,{original,proposed:shorts});
    }
  });return materials;
}
