import test from 'node:test';
import assert from 'node:assert/strict';
import {routeGradeBands,drawGradientRoad} from '../public/route-grade-colors.js';
import {gradientColor} from '../public/gradient-colors.js';

test('route preview colors use directional full terrain gradient, including reverse travel',()=>{
 const points=[[0,0,0],[10,0,0],[20,.6,0],[30,2.1,0]];
 assert.deepEqual(routeGradeBands(points).map(b=>b.color),[gradientColor(0),gradientColor(6),gradientColor(15)]);
 assert.deepEqual(routeGradeBands([...points].reverse()).map(b=>b.color),[gradientColor(-15)]);
 assert.deepEqual(routeGradeBands([[0,0,0],[0,20,0]]),[]);
});
test('gradient drawing preserves canvas state and route warning dash patterns',()=>{
 const strokes=[],context={save(){},restore(){this.restored=true;},setLineDash(value){this.dash=value;},beginPath(){},moveTo(){},lineTo(){},stroke(){strokes.push({color:this.strokeStyle,dash:this.dash});}};
 drawGradientRoad(context,[[0,0,0],[10,.6,0],[20,2.1,0]],p=>[p[0],p[2]],3,[6,4]);
 assert.equal(strokes.length,2);assert.deepEqual(strokes[0].dash,[6,4]);assert.equal(context.restored,true);
});
