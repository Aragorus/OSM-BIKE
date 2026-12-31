// Coast detail uses the existing sand moisture channel and texture-array layers.
// IDs 33 and 34 remain the two asphalt wear overlays; road/field IDs do not change.
export const WET_SAND_LAYER=35,BEACH_WRACK_LAYER=36;
const clamp=(v,a=0,b=1)=>Math.max(a,Math.min(b,v));
const smooth=(a,b,x)=>{const t=clamp((x-a)/(b-a));return t*t*(3-2*t);};
// Metres, not UVs: gentle swash scallops remain coherent across tile edges.
export function beachMoisture(distance,x,z){
  const width=9.0+1.15*Math.sin(x*.19+z*.13)+.60*Math.sin(x*.43-z*.32)+.28*Math.sin(x*.79+z*.62);
  return 1-smooth(.2,width,Math.max(0,distance));
}
// Dark wet sand near the waves, then a broken high-water wrack line and a
// lighter, secondary deposit left by a previous swash. Matches the shader.
export function wrackBand(moisture){
  return smooth(.06,.21,moisture)*(1-smooth(.36,.56,moisture))+
    .42*smooth(.59,.70,moisture)*(1-smooth(.76,.90,moisture));
}
// Flat, compact wet sand takes its colour from the dry-sand palette, but
// never inherits the baked directional shadows or ripples. Only subtle,
// isotropic grain remains. No source artwork is overwritten.
export function wetSandPixels(dry,n=256){
  if(dry?.length!==n*n*4)throw Error('Invalid beach sand source');
  const out=new Uint8Array(dry.length),avg=[0,0,0];
  for(let i=0;i<dry.length;i+=4)for(let c=0;c<3;c++)avg[c]+=dry[i+c]/(n*n);
  const target=avg.map((v,c)=>v*[.76,.71,.67][c]);
  const random=randomGenerator(716253);
  for(let k=0;k<out.length;k+=4){
    const grain=(random()+random()-1)*2.5;
    for(let c=0;c<3;c++)out[k+c]=Math.round(clamp(target[c]+grain,0,255));
    out[k+3]=255;
  }
  return out;
}
function randomGenerator(seed){return ()=>{seed=(Math.imul(seed,1664525)+1013904223)|0;return (seed>>>0)/4294967296;};}
// A single transparent texture, repeated in world space. Tiny shells, worn
// shell fragments, seaweed strands, driftwood slivers and their contact
// shading. Stamp over the opposite edges so mips and repeat remain seamless.
export function wrackPixels(n=256){
  const canvas=document.createElement('canvas');canvas.width=canvas.height=n;
  const ctx=canvas.getContext('2d',{willReadFrequently:true});const rand=randomGenerator(508974);
  const scale=n/256;
  function stamp(x,y,a,s,draw){for(const dx of [-n,0,n])for(const dy of [-n,0,n]){
    if(x+dx<-24*scale||x+dx>n+24*scale||y+dy<-24*scale||y+dy>n+24*scale)continue;
    ctx.save();ctx.translate(x+dx,y+dy);ctx.rotate(a);ctx.scale(s*scale,s*scale);draw();ctx.restore();
  }}
  const pick=a=>a[Math.floor(rand()*a.length)];
  function shell(){
    const hues=['#e7d9bb','#cfb99c','#e4c9ac','#c3aa90','#b89982','#f0e2ca'];
    const colour=pick(hues),shape=rand(),ribs=6+Math.floor(rand()*4);
    const x=rand()*n,y=rand()*n,a=rand()*Math.PI*2,s=.58+rand()*.92;
    stamp(x,y,a,s,()=>{
      // Ribbed cockle/scallop shell, tapered toward its hinge.
      ctx.fillStyle='rgba(76,55,33,.32)';ctx.beginPath();ctx.ellipse(.9,1.3,5.6,4.2,0,0,Math.PI*2);ctx.fill();
      if(shape<.70){
        ctx.beginPath();ctx.moveTo(0,3.8);ctx.bezierCurveTo(-3,3,-7,-1,-5.5,-3.3);ctx.bezierCurveTo(-3,-6,3,-6,5.5,-3.3);ctx.bezierCurveTo(7,-1,3,3,0,3.8);ctx.closePath();
        const g=ctx.createLinearGradient(-5,-5,4,4);g.addColorStop(0,'#fff0d6');g.addColorStop(.52,colour);g.addColorStop(1,'#96816b');ctx.fillStyle=g;ctx.fill();
        ctx.lineWidth=.55;ctx.strokeStyle='rgba(125,94,67,.48)';
        for(let i=0;i<ribs;i++){const t=i/(ribs-1),a=-2.7+t*2.26;ctx.beginPath();ctx.moveTo(0,3.35);ctx.quadraticCurveTo(2.2*Math.cos(a),.8+1.8*Math.sin(a),6.1*Math.cos(a),-1.6+3.1*Math.sin(a));ctx.stroke();}
        ctx.strokeStyle='rgba(255,244,218,.65)';ctx.lineWidth=.55;ctx.beginPath();ctx.moveTo(-4.2,-2.8);ctx.quadraticCurveTo(-.8,-5.3,3.7,-3.7);ctx.stroke();
      }else if(shape<.90){
        // Rounded snail shell with an offset spiral and small aperture.
        ctx.fillStyle=colour;ctx.beginPath();ctx.ellipse(0,0,4.8,3.8,-.4,0,Math.PI*2);ctx.fill();ctx.strokeStyle='#9e8170';ctx.lineWidth=.75;ctx.beginPath();for(let i=0;i<34;i++){const t=i/33*5.8,r=4*(1-i/35),x=Math.cos(t)*r,y=Math.sin(t)*r*.82;i?ctx.lineTo(x,y):ctx.moveTo(x,y);}ctx.stroke();
        ctx.fillStyle='#66513c';ctx.beginPath();ctx.ellipse(3,1.3,1.3,2,-.25,0,Math.PI*2);ctx.fill();
      }else{
        ctx.fillStyle=colour;ctx.beginPath();ctx.moveTo(-4,-2);ctx.lineTo(-1,-4);ctx.lineTo(3,-2);ctx.lineTo(4,2);ctx.lineTo(-2,3);ctx.closePath();ctx.fill();
      }
    });
  }
  for(let i=0;i<51;i++)shell();
  for(let i=0;i<54;i++){
    const x=rand()*n,y=rand()*n,a=rand()*Math.PI*2,s=.55+rand()*1.04;
    const tones=['#393822','#51432b','#776243','#4a3825','#293525','#877253'],tone=pick(tones),bend=(rand()-.5)*8,wood=rand()<.37;
    stamp(x,y,a,s,()=>{
      ctx.lineCap='round';ctx.lineJoin='round';ctx.strokeStyle='rgba(63,47,30,.28)';ctx.lineWidth=3.0;ctx.beginPath();ctx.moveTo(-7,1);ctx.quadraticCurveTo(-1,bend+1,7,1);ctx.stroke();
      ctx.lineWidth=wood?2.2:1.55;ctx.strokeStyle=tone;ctx.beginPath();ctx.moveTo(-7,0);ctx.quadraticCurveTo(-1,bend,7,0);ctx.stroke();
      if(!wood){ctx.lineWidth=1.15;ctx.beginPath();ctx.moveTo(-2,bend*.35);ctx.quadraticCurveTo(1,-bend*.4,4,-3);ctx.moveTo(1,bend*.42);ctx.quadraticCurveTo(3,bend*.9,5,4);ctx.stroke();}
      else{ctx.strokeStyle='rgba(222,198,154,.68)';ctx.lineWidth=.7;ctx.beginPath();ctx.moveTo(-6,-.5);ctx.quadraticCurveTo(-1,bend-.5,6,-.5);ctx.stroke();}
    });
  }
  // A few tangled kelp/sea-grass clumps. Several curved stems overlap so the
  // dark strandline reads as washed-up organic matter rather than dots.
  for(let i=0;i<11;i++){
    const x=rand()*n,y=rand()*n,a=rand()*Math.PI*2,s=.45+rand()*.62;
    const curves=Array.from({length:5},()=>[-12+rand()*5,(rand()-.5)*8,(rand()-.5)*17,10+rand()*5,(rand()-.5)*12]);
    stamp(x,y,a,s,()=>{
      ctx.lineCap='round';ctx.lineJoin='round';
      for(const [x0,y0,bend,x1,y1] of curves){
        ctx.lineWidth=2.2;ctx.strokeStyle='rgba(69,45,24,.34)';ctx.beginPath();ctx.moveTo(x0+.7,y0+1);ctx.quadraticCurveTo(0,bend+1,x1+.7,y1+1);ctx.stroke();
        ctx.lineWidth=1.6;ctx.strokeStyle='#59492b';ctx.beginPath();ctx.moveTo(x0,y0);ctx.quadraticCurveTo(0,bend,x1,y1);ctx.stroke();
        ctx.lineWidth=.55;ctx.strokeStyle='rgba(186,159,99,.58)';ctx.beginPath();ctx.moveTo(x0,y0-.5);ctx.quadraticCurveTo(0,bend-.5,x1,y1-.5);ctx.stroke();
      }
    });
  }
  for(let i=0;i<70;i++){
    const x=rand()*n,y=rand()*n,r=.45+rand()*1.7,tone=pick(['#cec0a3','#99876f','#63563e','#b3a38b','#e2d4bd']);
    stamp(x,y,rand()*6.28,1,()=>{ctx.fillStyle=tone;ctx.globalAlpha=.73;ctx.beginPath();ctx.ellipse(0,0,r,r*.65,0,0,6.29);ctx.fill();});
  }
  return new Uint8Array(ctx.getImageData(0,0,n,n).data.buffer);
}
export function beachTextureLayers(layers){
  if(layers.length!==WET_SAND_LAYER)throw Error('Unexpected base terrain array layout');
  return [...layers,wetSandPixels(layers[6]),wrackPixels()];
}
