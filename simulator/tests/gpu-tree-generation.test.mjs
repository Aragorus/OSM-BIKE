import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../public/vendor/three.module.js';
import {treePlacement,treeSphere,packTreeSource,treeSphereVisible} from '../public/gpu-tree-generation.js';

test('GPU tree source preserves CPU yaw, non-uniform scale, tint and transition',()=>{
  const matrix=new T.Matrix4().compose(new T.Vector3(12520,173,-24753),new T.Quaternion().setFromAxisAngle(new T.Vector3(0,1,0),1.2),new T.Vector3(5,12,4));
  const legacy={matrix,tint:new T.Color(.72,.8,.93)},placement=treePlacement(legacy);
  for(const [i,v] of [12520,173,-24753,1.2,5,12,4].entries())assert.ok(Math.abs(placement[i]-v)<1e-8);
  const sphere=new T.Sphere(new T.Vector3(.13,.5,-.4),.9),reference=sphere.clone().applyMatrix4(matrix);
  const got=treeSphere(placement,sphere);
  for(const [i,v] of [...reference.center.toArray(),reference.radius].entries())assert.ok(Math.abs(got[i]-v)<1e-8);
  const a=new Float32Array(24);packTreeSource(a,1,legacy,.37);
  for(const [i,v] of [...placement,.37,.72,.8,.93,1].entries())assert.ok(Math.abs(a[12+i]-v)<1e-5);
  assert.ok(a.slice(0,12).every(v=>v===0));
});

test('conservative tree culling keeps crown edges and off-camera shadow casters, rejects out-of-range trees',()=>{
  const box=(xmin,xmax,zmin,zmax)=>[[1,0,0,-xmin],[-1,0,0,xmax],[0,1,0,10],[0,-1,0,30],[0,0,1,-zmin],[0,0,-1,zmax]];
  const camera=box(-10,10,-50,-1),shadow=box(10,30,-25,0),eye=[0,2,0];
  assert.equal(treeSphereVisible([10.8,5,-10,1],eye,camera,90),true);
  assert.equal(treeSphereVisible([12,5,-10,1],eye,camera,90),false);
  assert.equal(treeSphereVisible([12,5,-10,1],eye,camera,90,shadow),true);
  assert.equal(treeSphereVisible([25,5,-10,1],eye,camera,15,shadow),false);
  assert.equal(treeSphereVisible([0,5,-40,1],eye,camera,15),false);
});
