import {Cover as C} from './earth-cover.js?v=ground-parallax-safe1';
const box=(lat,lon,[s,n,w,e])=>lat>=s&&lat<=n&&(w<=e?lon>=w&&lon<=e:lon>=w||lon<=e);
const boxes=(...ranges)=>(lat,lon)=>ranges.some(r=>box(lat,lon,r));
const Europe=boxes([36,71,-11,35]),NorthAmerica=boxes([24,72,-168,-52]),Eurasia=boxes([36,72,-11,180]),Neotropics=boxes([-28,23,-91,-35]),Africa=boxes([-34,16,15,42]),AsiaTropics=boxes([-12,24,70,153]),WestUS=boxes([30,49,-125,-100]),everywhere=(lat)=>Math.abs(lat)<73;
const balearic=boxes([38.6,40.2,1.05,4.4]),temperate=(lat,lon)=>!balearic(lat,lon)&&(Europe(lat,lon)||NorthAmerica(lat,lon)||boxes([30,58,35,147])(lat,lon));
const mallorca=boxes([39.24,39.99,2.29,3.54]);
const warm=(lat,lon)=>Math.abs(lat)<36||boxes([36,44,-10,33],[24,42,-125,-65])(lat,lon);
const forest=[C.wood],open=[C.grass,C.meadow,C.scrub,C.heath],mixed=[...forest,...open],shore=[C.sand,C.rock,C.gravel,C.mud,C.saltmarsh],wet=[C.wetland,C.reedbed,C.swamp,C.peat,C.mud,C.meadow,C.grass],settled=[C.urban,C.grass,C.meadow],dry=[C.sand,C.dune,C.scrub,C.rock,C.heath],coastSea=[C.ocean],fresh=[C.water],pasture=[C.meadow,C.grass];
const def=(id,models,range,cover,size,weight,options={})=>({id,models,range,cover,size,weight,group:[1,1],maxHeight:2800,maxSlope:.48,mode:'ground',...options});
export const FAUNA=Object.freeze([
 def('deer',['deerskin'],temperate,mixed,1.45,.13,{group:[1,3],color:0x9b7751}),
 def('brown-bear',['bearskindrkbrown'],boxes([49,71,-168,-110],[42,55,-118,-108],[44.8,47.7,10.5,15],[41,48,20,30],[54,69,12,180]),forest,1.35,.007,{color:0x563e32,maxHeight:2500}),
 def('beaver',['beaver'],(lat,lon)=>temperate(lat,lon)&&lat>38,wet.concat(forest),.9,.05,{dimension:'length',water:'fresh',maxHeight:1900,group:[1,2]}),
 def('moose',['moose'],boxes([46,70,-168,-52],[55,71,10,180]),forest.concat(wet),1.9,.055,{group:[1,2]}),
 def('coyote',['wolfskincoyote'],NorthAmerica,mixed,.63,.03),
 def('rabbit',['rabbit2_rabbitskin2_tan','hare-brown'],(lat,lon)=>temperate(lat,lon)||Europe(lat,lon)||boxes([-40,-17,112,151])(lat,lon),open,.28,.14,{group:[1,3],distance:90}),
 def('raccoon',['raccoon2'],NorthAmerica,forest.concat(settled),.37,.055,{night:true,distance:110}),
 def('skunk',['skunk','skunk2_black'],NorthAmerica,mixed,.26,.045,{night:true,distance:90}),
 def('prairie-dog',['prairie-dog-animated','prariedog'],boxes([30,49,-109,-96]),[C.grass,C.meadow,C.heath],.28,.15,{group:[2,4],color:0x9e8263,distance:90}),
 def('turkey',['turkeyskin05'],boxes([26,49,-125,-65]),mixed,.85,.05,{group:[2,4]}),
 def('red-fox',['fox-brown'],(lat,lon)=>temperate(lat,lon)||boxes([40,65,-10,180])(lat,lon),mixed,.48,.052,{night:true,walkSpeed:.8,group:[1,1]}),
 def('squirrel',['squirrel-brown'],(lat,lon)=>temperate(lat,lon)||boxes([40,66,-10,180])(lat,lon),forest.concat([C.grass]),.35,.105,{dimension:'length',distance:75,walkSpeed:.45,group:[1,2]}),
 def('wild-boar',['wild-boar'],(lat,lon)=>Eurasia(lat,lon)&&!balearic(lat,lon),forest.concat([C.scrub]),.72,.035,{night:true,group:[1,3],walkSpeed:.6}),
 def('gazelle',['gazelle-amber'],boxes([-12,24,17,45],[20,33,36,55]),[C.meadow,C.scrub,C.grass,C.heath],.95,.055,{group:[2,4],walkSpeed:.95}),
 def('chicken',['chicken-white'],everywhere,pasture,.31,.06,{pasture:'chicken',requireLivestock:true,group:[2,4],walkSpeed:.28,distance:85}),
 def('duck',['duck-green'],(lat,lon)=>Math.abs(lat)<68,wet.concat(shore),.8,.12,{dimension:'span',water:'fresh',group:[2,4],walkSpeed:.35,distance:140}),
 def('gull',['gull'],(lat,lon)=>Math.abs(lat)<70,shore.concat([C.grass,C.meadow]),1.2,.12,{dimension:'span',water:'ocean',group:[2,4],walkSpeed:.35,distance:160}),
 def('gull-flying',['gull'],(lat,lon)=>Math.abs(lat)<70,coastSea.concat(shore,[C.grass,C.meadow]),1.2,.055,{dimension:'span',mode:'soar',coastal:true,group:[1,2],distance:220}),
 def('rat',['rat_blackskin','rat2_blackskin2','rat-brown'],everywhere,[C.urban],.22,.04,{dimension:'length',night:true,distance:55}),
 def('cat',['cat_bombay','cat2large_cat2_orangetabby','cat2large_cat2_max','cat-sand'],everywhere,settled,.28,.045,{domestic:true,nearBuildings:true,color:0x262524,distance:85}),
 def('polecat',['ferretstripeddark'],(lat,lon)=>Europe(lat,lon)&&!balearic(lat,lon)&&lat<63,mixed.concat(wet),.48,.025,{dimension:'length',night:true,distance:85}),
 def('butterfly',['butterfly-purple'],(lat)=>Math.abs(lat)<65,[C.grass,C.meadow,C.scrub,C.heath,C.orchard],.07,.19,{dimension:'span',mode:'flutter',group:[1,3],distance:35,maxHeight:2400,maxSlope:.6}),
 def('dog',['mastiffdog_yellow'],everywhere,settled,.57,.035,{domestic:true,nearBuildings:true,distance:110}),
 def('horse',['horse'],everywhere,pasture,1.6,.095,{pasture:'horse',group:[1,3],color:0x74503a}),
 def('sheep',['sheep2_white','sheep2_black','sheep','ramskinwhite'],everywhere,pasture,.83,.15,{pasture:'sheep',group:[3,6],color:0xd9d3ba}),
 def('goat',['goat','goatwhite'],everywhere,pasture.concat([C.scrub]),.78,.075,{pasture:'goat',group:[2,4],maxSlope:.65}),
 // Feral reddish goats in Mallorca's unbuilt uplands, independent of
 // livestock tagging. The existing road and building clearances still apply.
 def('mallorca-red-goat',['goat-mallorca-red'],mallorca,[C.scrub,C.rock,C.gravel,C.heath,C.meadow,C.grass,C.wood],.82,.38,{group:[2,5],minHeight:140,maxHeight:1500,maxSlope:.88,awayFromBuildings:true,distance:220,walkSpeed:.65}),
 def('pig',['pig2_darkpink'],everywhere,pasture,.72,.045,{pasture:'pig',requireLivestock:true,group:[2,4]}),
 def('camel',['camel_tan'],boxes([13,34,-17,60],[-31,-17,117,143],[35,47,45,91]),dry.concat(pasture),2.1,.04,{group:[1,3]}),
 def('giraffe',['giraffeskinspotted'],Africa,[C.meadow,C.scrub,C.grass],5,.035,{group:[1,3],maxHeight:2000}),
 def('hippo',['hippo2_wet_gray'],Africa,wet,1.5,.035,{water:'fresh',group:[1,3],maxHeight:1600}),
 def('capybara',['capybara_brown'],boxes([-34,11,-79,-35]),wet.concat(forest),.55,.11,{water:'fresh',group:[2,5],maxHeight:1200}),
 def('crocodile',['crocodileskinswamp'],(lat,lon)=>Africa(lat,lon)||AsiaTropics(lat,lon)||boxes([-20,-11,125,144],[8,23,-89,-75])(lat,lon),wet.concat([C.sand]),2.8,.025,{dimension:'length',water:'fresh',maxHeight:500}),
 def('monkey',['monkeyblack'],(lat,lon)=>Neotropics(lat,lon)||AsiaTropics(lat,lon)||boxes([-10,12,8,36])(lat,lon),forest,.55,.055,{group:[1,3],maxHeight:1500}),
 def('sloth',['sloth_tex0_3066266'],Neotropics,forest,.65,.008,{maxHeight:1000,distance:70,mode:'tree'}),
 def('panda',['pandacubskin'],boxes([28,34,101,105]),forest,.55,.008,{minHeight:1300,maxHeight:3200}),
 def('otter',['otter'],(lat,lon)=>temperate(lat,lon)||boxes([40,65,-10,180])(lat,lon),wet.concat(forest),.9,.055,{dimension:'length',water:'fresh',distance:115,maxHeight:1700}),
 def('frog',['frog2_brown','toad-frog2','frog','toadgreen'],(lat,lon)=>Math.abs(lat)<62,wet.concat(forest),.12,.13,{dimension:'length',water:'fresh',group:[1,3],distance:45,maxHeight:2400,color:0x59753c}),
 def('snake',['snakeskingreen'],warm,open.concat(forest),.85,.055,{dimension:'length',distance:65,maxHeight:1600}),
 def('scorpion',['scorpionskingolden'],warm,dry,.15,.06,{dimension:'length',night:true,distance:35,maxHeight:1800}),
 def('freshwater-turtle',['turtle'],(lat,lon)=>warm(lat,lon)&&!boxes([36,46,-12,4])(lat,lon),wet.concat([C.sand,C.rock]),.32,.06,{dimension:'length',water:'fresh',distance:60,maxHeight:1000}),
 def('crab',['crabsmall','crab2_orange','hermitcrab_crab2_vermillian'],(lat,lon)=>Math.abs(lat)<65,shore,.15,.10,{dimension:'length',water:'ocean',group:[1,3],distance:45,maxHeight:15}),
 def('sea-lion',['sealion2_sealionbrown'],boxes([27,58,-132,-113],[-55,-15,-81,-69],[-52,-23,-72,-44],[-45,-30,112,155]),shore,1.8,.045,{dimension:'length',water:'ocean',group:[2,4],maxHeight:8,maxSlope:.25}),
 def('dolphin',['dolphin2_dolphin_blue'],(lat,lon)=>Math.abs(lat)<61,coastSea,2.4,.035,{dimension:'length',mode:'water',group:[1,3],distance:260,maxHeight:20}),
 def('crane',['cranewhite'],boxes([30,65,-10,180],[24,58,-125,-65],[-29,10,20,42]),wet,1.05,.05,{water:'fresh',group:[1,3]}),
 def('eagle',['eagle2darkbrown','eagle','eagle-brown'],everywhere,open.concat(forest,[C.rock]),2,.035,{dimension:'span',mode:'soar',distance:340,color:0x49382a,maxHeight:3700}),
 def('condor',['birds_condor_01'],boxes([-52,11,-79,-66],[31,39,-124,-110]),[C.rock,C.scrub,C.meadow],2.65,.025,{dimension:'span',mode:'soar',distance:340,color:0x302a27,maxHeight:4900}),
 def('raven',['raven2_black'],(lat,lon)=>temperate(lat,lon)||boxes([45,73,-168,180])(lat,lon),mixed.concat(settled),.95,.075,{dimension:'span',mode:'soar',group:[1,2],distance:170}),
 def('snowy-owl',['owl2_white'],boxes([59,75,-168,-50],[64,75,5,180]),[C.heath,C.meadow,C.scrub],1.45,.025,{dimension:'span',mode:'soar',distance:180}),
 def('parrot',['parrotskingreen'],(lat,lon)=>Neotropics(lat,lon)||AsiaTropics(lat,lon)||boxes([-24,10,10,40])(lat,lon),forest,.55,.07,{dimension:'span',mode:'soar',distance:145,group:[1,2]}),
 def('toucan',['toucan_color01'],Neotropics,forest,.75,.065,{dimension:'span',mode:'soar',distance:145,maxHeight:1500,group:[1,2]}),
 def('small-bird',['bird01','bird02'],everywhere,mixed.concat(settled),.38,.05,{dimension:'span',mode:'soar',distance:130,group:[1,3],color:0x52473a})
]);
export const FAUNA_MODELS=[...new Set(FAUNA.flatMap(d=>d.models))];
export function habitatAllows(d,s){
 if(!d.range(s.lat,s.lon)||!d.cover.includes(s.cover)||s.height<(d.minHeight??-100)||s.height>d.maxHeight||s.slope>d.maxSlope)return false;
 if(d.water&&!s[d.water])return false;
 if(d.pasture&&(!s.pasture||s.livestock?.length&&!s.livestock.includes(d.pasture)))return false;
 if(d.requireLivestock&&!s.livestock?.includes(d.pasture))return false;
 if(d.coastal&&!s.oceanSurface&&!s.ocean)return false;
 if(d.nearBuildings&&!s.nearBuildings)return false;
 if(d.awayFromBuildings&&s.nearBuildings)return false;
 if(d.mode==='tree'&&!s.tree)return false;
 if(d.mode==='water'&&!s.oceanSurface)return false;
 return true;
}
export function chooseFauna(s,random,definitions=FAUNA){
 const eligible=definitions.filter(d=>habitatAllows(d,s));
 const total=eligible.reduce((sum,d)=>sum+d.weight,0),chance=Math.min(.62,total),roll=random();
 if(!chance||roll>=chance)return null;
 let value=roll/chance*total;
 for(const d of eligible){value-=d.weight;if(value<0)return d;}
 return null;
}

