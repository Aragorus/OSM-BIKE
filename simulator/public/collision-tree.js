// Constructed in an asset worker. Leaves retain original triangle IDs so native
// Three.js raycasting still supplies identical hit points, normals and faces.
export function buildCollisionTree(positions,indices,leafSize=96){
  const count=indices.length/3;if(count<leafSize*2)return null;
  const order=Array.from({length:count},(_,i)=>i),centers=new Float32Array(count*3),boxes=new Float32Array(count*6);
  for(let t=0;t<count;t++)for(let axis=0;axis<3;axis++){
    const a=positions[indices[t*3]*3+axis],b=positions[indices[t*3+1]*3+axis],c=positions[indices[t*3+2]*3+axis];
    boxes[t*6+axis]=Math.min(a,b,c);boxes[t*6+3+axis]=Math.max(a,b,c);centers[t*3+axis]=(a+b+c)/3;
  }
  const nodes=[];
  function split(start,end){
    const index=nodes.length,node={min:[Infinity,Infinity,Infinity],max:[-Infinity,-Infinity,-Infinity],start,count:end-start};nodes.push(node);
    for(let i=start;i<end;i++)for(let a=0;a<3;a++){node.min[a]=Math.min(node.min[a],boxes[order[i]*6+a]);node.max[a]=Math.max(node.max[a],boxes[order[i]*6+3+a]);}
    if(end-start>leafSize){
      const ext=node.max.map((v,i)=>v-node.min[i]),axis=ext.indexOf(Math.max(...ext));
      const sorted=order.slice(start,end).sort((a,b)=>centers[a*3+axis]-centers[b*3+axis]);for(let i=0;i<sorted.length;i++)order[start+i]=sorted[i];
      const middle=(start+end)>>1;node.left=split(start,middle);node.right=split(middle,end);node.count=0;
    }
    return index;
  }
  split(0,count);
  const triangles=Uint32Array.from(order),sorted=new indices.constructor(indices.length);
  for(let i=0;i<count;i++)for(let a=0;a<3;a++)sorted[i*3+a]=indices[triangles[i]*3+a];
  return {nodes,indices:sorted,triangles};
}
