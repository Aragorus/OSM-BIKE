import * as THREE from './vendor/three.module.js?v=0.1.0-alpha.3-outland';
import {TILE_SIZE} from './adt.js?v=river3';
import {worldUnits} from './units.js?v=0.1.0-alpha.3-outland';

import {CELLS} from './dolomites-grid.js';

const CHUNK_SIZE=TILE_SIZE/16;
const CLEARANCE=worldUnits(.06);
const NEAR_PLANE_SAMPLES=[[0,0],[-1,-1],[-1,1],[1,-1],[1,1]];

export class CameraCollision {
  constructor(){
    this.reset();
    this.raycaster=new THREE.Raycaster();
    this.bounds=new THREE.Box3();
    this.arm=new THREE.Vector3();
    this.offset=new THREE.Vector3();
    this.rayOrigin=new THREE.Vector3();
    this.vertices=Array.from({length:3},()=>new THREE.Vector3());
    this.hit=new THREE.Vector3();
    this.hits=[];
    this.terrain=[];
  }

  reset(){this.fraction=1;}

  position(camera,pivot,tiles,mapOrigin,worldObjects,dt,immediate=false){
    const arm=this.arm.subVectors(camera.position,pivot),length=arm.length();
    if(length<1e-6)return;
    const halfHeight=camera.near*Math.tan(THREE.MathUtils.degToRad(camera.getEffectiveFOV()/2))+CLEARANCE;
    const halfWidth=(halfHeight-CLEARANCE)*camera.aspect+CLEARANCE;
    const radius=Math.hypot(halfWidth,halfHeight);
    this.bounds.makeEmpty().expandByPoint(pivot).expandByPoint(camera.position).expandByScalar(radius);
    const objects=worldObjects?.cameraColliders(this.bounds)||[];
    this.collectTerrain(tiles,mapOrigin);

    const direction=arm.divideScalar(length);
    const raycaster=this.raycaster;
    let available=length;
    // Probe around the near plane as well as through the center, so the
    // camera stops before the screen edges intersect a wall or hillside.
    for(const [horizontal,vertical] of NEAR_PLANE_SAMPLES){
      this.offset.set(horizontal*halfWidth,vertical*halfHeight,0).applyQuaternion(camera.quaternion);
      raycaster.set(this.rayOrigin.copy(pivot).add(this.offset),direction);
      raycaster.far=available+CLEARANCE;
      if(objects.length){
        this.hits.length=0;
        const hit=raycaster.intersectObjects(objects,false,this.hits)[0];
        if(hit)available=Math.min(available,Math.max(0,hit.distance-CLEARANCE));
      }
      available=this.terrainDistance(raycaster.ray,available);
      if(available===0)break;
    }
    const limit=available/length;
    this.fraction=immediate||limit<this.fraction?limit:THREE.MathUtils.damp(this.fraction,limit,9,dt);
    camera.position.copy(pivot).addScaledVector(direction,length*this.fraction);
  }

  collectTerrain(tiles,mapOrigin){
    const {min,max}=this.bounds;
    this.terrain.length=0;
    for(const {file,data} of tiles.values()){
      const east=(32-file.x)*TILE_SIZE-mapOrigin.x,north=(32-file.y)*TILE_SIZE-mapOrigin.z;
      if(east<min.x||east-TILE_SIZE>max.x||north<min.z||north-TILE_SIZE>max.z)continue;
      // OSM has one mesh spanning the entire tile. ADT chunks below
      // cover only 1/16 of a tile per axis. Query the actual OSM cells
      // crossed by the camera arm, including adjoining tiles at seams.
      if(data.grid){
        const cell=d=>Math.max(0,Math.min(CELLS-1,Math.floor(d*CELLS/TILE_SIZE)));
        const col0=cell(east-max.x),col1=cell(east-min.x);
        const row0=cell(north-max.z),row1=cell(north-min.z);
        const offset=k=>data.cellStarts?data.cellStarts[k]:k*6;
        for(let j=row0;j<=row1;j++){
          this.terrain.push({data,indexStart:offset(j*CELLS+col0),indexEnd:offset(j*CELLS+col1+1)});
        }
        continue;
      }
      for(const chunk of data.chunks){
        const x=chunk.east-mapOrigin.x,z=chunk.north-mapOrigin.z;
        if(chunk.maxHeight<min.y||chunk.minHeight>max.y)continue;
        if(x>=min.x&&x-CHUNK_SIZE<=max.x&&z>=min.z&&z-CHUNK_SIZE<=max.z){
          this.terrain.push({data,indexStart:chunk.indexStart,indexEnd:chunk.indexEnd});
        }
      }
    }
  }

  terrainDistance(ray,available){
    const [a,b,c]=this.vertices;
    for(const {data,indexStart,indexEnd} of this.terrain){
      const {positions,indices}=data;
      // The terrain mesh and its camera collision share indices, including holes.
      for(let i=indexStart;i<indexEnd;i+=3){
        a.fromArray(positions,indices[i]*3);
        b.fromArray(positions,indices[i+1]*3);
        c.fromArray(positions,indices[i+2]*3);
        const hit=ray.intersectTriangle(a,b,c,false,this.hit);
        if(hit)available=Math.min(available,Math.max(0,hit.distanceTo(ray.origin)-CLEARANCE));
      }
    }
    return available;
  }
}
