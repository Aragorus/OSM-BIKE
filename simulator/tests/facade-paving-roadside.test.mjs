import test from 'node:test';
import assert from 'node:assert/strict';
import {roadsideClearance} from '../public/roadside-clearance.js';
import {METRES_PER_WORLD_UNIT as M} from '../public/units.js';
import {procShrubHeight,procShrubWidth} from '../public/proctree-vegetation.js?v=alpine-realism1';
import {buildingColours} from '../public/building-colours.js';
import {wallUV} from '../public/architecture.js';
import {bridgeRailSpans} from '../public/bridge-assembly.js';
const row=(a,b,w,extra={})=>Object.assign([...a.map(v=>-v/M),...b.map(v=>-v/M),w/M,0,0,10,10,1],extra);
const grid={east:0,north:0};
test('late traffic signs move outside all road widths and preserve safe mapped positions',()=>{
 const clear=roadsideClearance(grid,[row([-90,-30],[-10,-30],8),row([-50,-60],[-50,-10],5)]);
 const sign=['city_limit',-50,-30,0,3,'Town'];const moved=clear.place(sign);
 assert.ok(moved);assert.ok(clear.clear(moved[1],moved[2],1.3));assert.equal(moved[5],'Town');
 const safe=['traffic_sign',-75,-36,0,3,'S'];assert.deepEqual(clear.place(safe),safe);
});
test('guard rails split around crossing carriageways, rocks clear full road and tunnel footprints',()=>{
 const roads=[row([-90,-30],[-10,-30],8),row([-50,-60],[-50,-10],5),row([-90,-50],[-10,-50],3,{tunnel:true,roadClass:'path'})];
 const clear=roadsideClearance(grid,roads);
 const spans=clear.railSpans([-80,-35,0],[-20,-35,0]);assert.equal(spans.length,2);
 for(const [a,b] of spans)for(let t=0;t<=1;t+=.05)assert.ok(clear.clear(a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t,.15));
 const rock=roadsideClearance(grid,roads,true);assert.equal(rock.clear(-80,-50,0),false);assert.equal(rock.clear(-80,-39,8),false);assert.equal(rock.clear(-80,-65,3),true);
});
test('facade panels fit actual floor heights while small masonry retains scale',()=>{
 const a=[0,0],b=[10,0],panel={mode:'repeat',storeyPanel:true,periodMetres:[2,2]};
 const uv=wallUV(a,b,13,panel,3.3);assert.ok(Math.abs(uv([0,0,16.3])[1]-1)<1e-8);assert.ok(Math.abs(uv([0,0,22.9])[1]-3)<1e-8);
 const brick=wallUV(a,b,13,{mode:'repeat',periodMetres:[.7,.55]},3.3);assert.ok(Math.abs(brick([0,0,16.3])[1]-6)<1e-8);
});
test('tagged material is varied stably, explicit facade colours are preserved',()=>{
 const h={osmId:42,wallMaterial:'plaster',kind:'house'},g={latitude:39.7,longitude:3};
 assert.equal(buildingColours({...h,wallColor:'#bbccdd'},g).wall,'#bbccdd');
 assert.equal(buildingColours(h,g).wall,buildingColours({...h,id:3},g).wall);
 assert.ok(new Set(Array.from({length:12},(_,i)=>buildingColours({...h,osmId:i},g).wall)).size>5);
});
test('native shrub preset scale is respected and surveyed plant heights are authoritative',()=>{
 const spec={kind:'scrub',height:.29},form={h:5,spread:1},v={heightFactor:1.2};
 assert.ok(procShrubHeight(form,spec,{},v)<.4);assert.equal(procShrubHeight(form,spec,{heightKnown:true},v),5);
 assert.ok(procShrubHeight({h:8},{kind:'shrub',height:4.84},{},v)<=2.6);
});

test('bridge rails are clipped only where another same-level deck overlaps',()=>{
 const deck=(z,h)=>row([-90,z],[-10,z],8,{bridge:true,shoulder:[{x:-90,z,h},{x:-10,z,h}]});
 const first=deck(-30,20),second=deck(-24,20),high=deck(-24,30),a=[-90,-26.1,20],b=[-10,-26.1,20];
 assert.deepEqual(bridgeRailSpans(first,[first,second],a,b),[]);
 assert.deepEqual(bridgeRailSpans(first,[first,high],a,b),[[a,b]]);
});

test('wild shrub dimensions are bounded even with inferred names, but mapped dimensions are honored',()=>{
 const spec={kind:'shrub',name:'Brittlebush',height:1.07,width:1.8};
 const form={h:4,spread:1.4},v={heightFactor:1.2,widthFactor:1.2};
 const h=procShrubHeight(form,spec,{species:'Brittlebush'},v);
 assert.ok(h<=.85);assert.ok(procShrubWidth(h,form,spec,{},v)*spec.width<=1.3+1e-8);
 assert.ok(procShrubHeight({h:.2},{height:4,kind:'shrub'},{species:'Hazel'},v)<=.24+1e-8);
 assert.equal(procShrubHeight(form,spec,{heightKnown:true},v),4);
 assert.ok(Math.abs(procShrubWidth(4,form,spec,{crown:2.7},v)*spec.width-2.7)<1e-8);
});
