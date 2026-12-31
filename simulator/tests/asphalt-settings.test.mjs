import test from 'node:test';
import assert from 'node:assert/strict';
import {renderSettings,graphicsPreset,graphicsPresetName} from '../public/render-settings.js';
import {roadAttributes} from '../public/osm-detail.js';
import {roadWearLevel} from '../public/local-ground.js?v=alpine-realism1';
import {asphaltTintGLSL} from '../public/asphalt-finish.js?v=alpine-realism1';
test('lean preference persists across graphics presets',()=>{
 assert.equal(renderSettings().bikeLean,true);
 assert.equal(renderSettings({bikeLean:false}).bikeLean,false);
 let settings=graphicsPreset('high',{bikeLean:false});
 assert.equal(settings.bikeLean,false);assert.equal(graphicsPresetName(settings),'high');
});
test('raw OSM condition and smoothness tags are passed through to wear selection',()=>{
 assert.equal(roadWearLevel(roadAttributes({'surface:condition':'very_bad'})),2);
 assert.equal(roadWearLevel(roadAttributes({smoothness:'bad'})),1);
 assert.equal(roadWearLevel(roadAttributes({'surface:condition':'good',smoothness:'bad'}),16,'primary'),3);
 assert.equal(roadWearLevel(roadAttributes({smoothness:'intermediate'})),4);
 assert.equal(roadWearLevel(roadAttributes({}),16,'trunk'),5);
 assert.match(asphaltTintGLSL,/textureGrad/);assert.match(asphaltTintGLSL,/cracks\.a/);assert.match(asphaltTintGLSL,/patchSample\.a/);assert.match(asphaltTintGLSL,/asphaltBaseLift=1\.40/);assert.doesNotMatch(asphaltTintGLSL,/\b(?:vec[234]|float|int)\s+patch\b/);
});

import {ROAD_CRR,osmSurfaceResistance} from '../public/ride-surface.js';
import {LandTexture as L} from '../public/local-ground.js?v=alpine-realism1';
import {MINIMAP_ZOOM_LEVELS,minimapScale} from '../public/minimap-tiles.js';
test('rolling resistance increases by the requested percentage of tarmac baseline',()=>{
 for(const [id,kind,penalty] of [[L.asphalt,'road',0],[L.fineGravel,'gravel',.05],[L.gravel,'gravel',.05],[L.chunkyGravel,'gravel',.15],[L.mud,'dirt',.30],[L.sand,'sand',.50]])assert.equal(osmSurfaceResistance(id,kind),ROAD_CRR*(1+penalty));
 assert.equal(osmSurfaceResistance(-1,'mud'),ROAD_CRR*1.3);
});
test('OSM minimap can zoom to 5km without clamping to 500m',()=>{
 assert.equal(MINIMAP_ZOOM_LEVELS.at(-1),5000);assert.ok(Math.abs(minimapScale(500)/minimapScale(5000)-10)<1e-8);
});
