import * as THREE from './vendor/three.module.js?v=0.1.0-alpha.3-outland';
const inverse=new THREE.Matrix4(),ray=new THREE.Ray(),box=new THREE.Box3();
const nativeRaycast=THREE.Mesh.prototype.raycast;
// One CPU-only proxy per collider. Traversal narrows native Three.js raycasting
// to indexed leaf ranges without allocating a mesh or geometry for each leaf.
export function accelerateCollider(mesh){
  const tree=mesh.geometry.userData.collisionTree;if(!tree)return mesh;
  const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',mesh.geometry.attributes.position);geometry.setIndex(new THREE.BufferAttribute(tree.indices,1));geometry.boundingSphere=new THREE.Sphere();geometry.boundingBox=new THREE.Box3();
  const proxy=new THREE.Mesh(geometry,mesh.material);
  mesh.raycast=function(raycaster,hits){
    ray.copy(raycaster.ray).applyMatrix4(inverse.copy(this.matrixWorld).invert());
    proxy.material=this.material;proxy.matrixWorld.copy(this.matrixWorld);
    const visit=index=>{
      const node=tree.nodes[index];box.min.fromArray(node.min);box.max.fromArray(node.max);if(!ray.intersectsBox(box))return;
      if(!node.count){visit(node.left);visit(node.right);return;}
      geometry.boundingBox.copy(box);box.getBoundingSphere(geometry.boundingSphere);geometry.setDrawRange(node.start*3,node.count*3);
      const first=hits.length;nativeRaycast.call(proxy,raycaster,hits);
      for(let i=first;i<hits.length;i++){const hit=hits[i];hit.object=this;hit.faceIndex=tree.triangles[hit.faceIndex];}
    };
    visit(0);
  };
  return mesh;
}
