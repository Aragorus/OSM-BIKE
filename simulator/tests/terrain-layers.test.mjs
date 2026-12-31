import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../public/vendor/three.module.js?v=0.1.0-alpha.3-outland';
import {TILE_SIZE} from '../public/adt.js';
import {METRES_PER_WORLD_UNIT as M} from '../public/units.js';
import {applyRoadbed,gridGeometry,gridHeight} from '../public/dolomites-grid.js';
import {prepareTerrainBuffers,terrainMesh,disposeTerrain} from '../public/terrain-mesh.js';
import {CameraCollision} from '../public/camera-collision.js';
import {createHorizon} from '../public/dolomites-horizon.js?v=alpine-realism1';

function slope(x,y,origin,refine){
  const east=(32-x)*TILE_SIZE,north=(32-y)*TILE_SIZE;
  const values=Float32Array.from({length:65**2},(_,i)=>69+(east-i%65*TILE_SIZE/64-1.2)*.55);
  const grid={east,north,values};
  if(refine){
    const changes=[];
    for(let i=251;i<=256;i++)for(let j=251;j<=256;j++)
      changes.push(257*j+i,69+(east-i*TILE_SIZE/256-1.2)*.55+.04);
    applyRoadbed(grid,changes);
  }
  const data=gridGeometry(grid);
  data.meshBuffers=prepareTerrainBuffers(data,origin);
  return {file:{x,y},data};
}

test('one visible ground surface at every sample around a four-tile crossing, including after streaming',()=>{
  const size=TILE_SIZE*M,origin={x:1.2,z:4.5};
  const h=createHorizon({x:-8*size,z:-8*size,cols:129,rows:129,step:size/8,range:10000,
    heights:new Int16Array(129**2).fill(40)},origin,{});
  const meshes=[],material=new T.MeshBasicMaterial({side:T.DoubleSide});
  const ray=new T.Raycaster(new T.Vector3(),new T.Vector3(0,-1,0));
  const check=()=>{
    h.update(origin.x,origin.z);
    for(const x of [-4.6,-.03,.02,1.2,6.1])for(const z of [-5.2,-.01,.03,4.5,9.8]){
      ray.ray.origin.set(x-origin.x,120,z-origin.z);
      const hits=ray.intersectObjects([...meshes,h.root],true).filter(hit=>hit.object.material.visible);
      const levels=new Set(hits.map(hit=>hit.point.y.toFixed(3)));
      assert.equal(levels.size,1,'unexpected terrain levels at '+x+','+z+' = '+[...levels]);
    }
  };
  check();
  const tiles=[];
  for(const [x,y] of [[31,31],[32,32],[32,31],[31,32]]){
    const {data}=slope(x,y,origin,x===31&&y===31);
    tiles.push(data.grid);h.setTile(data.grid);
    meshes.push(terrainMesh(data,material));check();
  }
  while(meshes.length){
    h.setTile(tiles.pop(),false);disposeTerrain(meshes.pop());check();
  }
  material.dispose();h.dispose();
});

for(const refine of [false,true])test('camera cannot pass below '+(refine?'refined':'regular')+' ground at the far corner of an OSM tile',()=>{
  const origin={x:1.2,z:4.5},tile=slope(31,31,origin,refine);
  const camera=new T.PerspectiveCamera(75,1.9,.08,1000),pivot=new T.Vector3(0,70.3,0);
  camera.position.set(6,70.5,0);camera.lookAt(pivot);
  const collision=new CameraCollision();
  collision.position(camera,pivot,new Map([['31/31',tile]]),origin,null,.033);
  assert.ok(camera.position.y>gridHeight(tile.data.grid,camera.position.x+origin.x,origin.z)+.05);
  assert.ok(camera.position.x>1);
});
