import {materialLab,MATERIAL_STAGES} from './gpu-material-stages.js';
import {benchmarkMap,benchmarkFrames,benchmarkPose,BENCHMARK_SPEED_KMH,BENCHMARK_HZ,SUITE_KEY,SUITE_STAGES,suiteProfiles,suiteUrl} from './gpu-benchmark-route.js';
import {realRideProfile,realRideControls,RealRideRecorder} from './real-ride-benchmark.js';
import {waitForBenchmarkFrame} from './benchmark-frame-fence.js';
import {preflightWebGL,preflightWebGLRaster} from './benchmark-webgl-preflight.js';
import {stageActive,stageConfig,stageGraphics,stageLoadTest,materialGraphicsProfile,GPU_STAGES,GpuStageRun,gpuWorkStopped} from './gpu-stage-config.js';
import {bindGpuTrees,updateGpuTrees,gpuTreeReport,sampleGpuTreeCounts} from './gpu-tree-generation.js';
import {bindGpuGeneration,generateGpuTerrain,gpuGenerationReport,updateGpuGrass} from './gpu-generation.js';
import {TileStreamPacer} from './tile-stream-pacer.js';
import {gpuEnabled,makeGPURenderer,drawGPUScreen,NativeSunShadows,gpuRenderReport,haltGpuRendering} from './gpu-runtime.js';
import {setRenderRangeCentre,renderRangeUniforms} from './render-range-fade.js';
import {rideWindow,distances} from './osm-distance.js?v=circle1';
import {liveTraffic} from './live-traffic.js';
import {GpuProfiler} from './gpu-profiler.js?v=meshopt-compare2';
import {clearStreetPlans} from './street-queue.js?v=structure-continuity1';
import {ChunkDetailFade} from './terrain-palette.js?v=ground-parallax-safe1';
import {geometryPosition,gpsCoordinateLabel,geometryIssueReport,saveGeometryIssue} from './geometry-report.js?v=streams1';
import {createBikeFitFace} from './bike-fit-face.js?v=0.1.0-alpha.3-outland';
import {readRiderFace} from './rider-face.js?v=0.1.0-alpha.3-outland';
import {readBikePaint,saveBikePaint} from './bike-paint.js?v=0.1.0-alpha.3-outland';
import {saveCameraScreenshot} from './ride-image.js?v=0.1.0-alpha.3-outland';
import {readAero,saveAero} from './bike-fit.js?v=0.1.0-alpha.3-outland';
import {QUESTS,QuestRide,planQuestJourney} from './quests.js?v=ride-balance1';
import {drawQuestRoute,questMapRoute} from './quest-map.js?v=0.1.0-alpha.3-outland';
import {QuestProgress} from './quest-progress.js?v=0.1.0-alpha.3-outland';
import {QuestUI} from './quest-ui.js?v=0.1.0-alpha.3-outland';
import {NativeLevelUp} from './native-level-up.js?v=ride-balance1';
import {rideLoadingState,vegetationLoadingState,holdWorldRendering} from './loading-state.js?v=vegetation-startup1';
import {MapFauna} from './fauna.js?v=ride-balance1';
import {PBR_PARAMETERS,PBR_DEFAULTS,setGroundPbrSettings} from './ground-pbr-controls.js?v=normal-only1';
import {setSatelliteBlend} from './vista-uniforms.js?v=imageryblend1';
import {BLOOM_PARAMETERS,FrameLimiter,readRenderSettings,saveRenderSettings as persistRenderSettings,renderSettings,graphicsPreset,graphicsPresetName} from './render-settings.js?v=range30k1';
import {shadowCategory,castsSceneryShadow,vegetationShadowSource} from './scenery-shadows.js?v=perf-budget1';
import * as THREE from './vendor/three.module.js?v=0.1.0-alpha.3-outland';
import {heightAt,areaAt,TILE_SIZE} from './adt.js?v=river3';
import {decodeAsset,assetDecoders} from './asset-decode.js?v=ride-balance1';
import {FogCulling} from './fog-culling.js?v=circle1';
import {DirectionalFog} from './directional-fog.js?v=0.1.0-alpha.3-outland';
import {NativeDirectionalFog} from './gpu-environment.js';
import {Snowfall,regionalSnowfall} from './snowfall.js?v=0.1.0-alpha.3-outland';
import {ZoneTitles,parentZone} from './zone-titles.js?v=0.1.0-alpha.3-outland';
import {terrainMesh,setTerrainMaterial,disposeTerrain} from './terrain-mesh.js?v=perf-budget1';
import {TerrainFade} from './terrain-fade.js?v=0.1.0-alpha.3-outland';
import {assetFadeClock,SceneLoadFades} from './asset-fade.js?v=0.1.0-alpha.3-outland';
import {GroundTextures,createGroundMaterial} from './ground-material.js?v=ground-parallax-safe1';
import {BikeCameraRig} from './bike-camera.js?v=lean1';
import {rideProfiler} from './ride-profiler.js?v=meshopt-compare2';
import {meshoptExperiment,meshoptTest} from './meshopt-experiment.js?v=default2';
import {installMeshoptPanel} from './meshopt-test-panel.js?v=3';
import {ShaderWarmup} from './shader-warmup.js?v=0.1.0-alpha.3-outland';
import {CameraCollision} from './camera-collision.js?v=terrain2';
import {rideStep,inclineAt,supportedInclineAt,formatIncline,canRideRise} from './riding.js?v=ride-balance1';
import {advanceRideSteering} from './ride-steering-control.js?v=guided-steering2';
import {Bicycle} from './bicycle.js?v=ride-balance1';
import {BikeLightControl,BikeLightPool} from './bike-lights.js?v=real-time-shadows1';
import {MountLibrary} from './horse.js?v=ride-balance1';
import {DEFAULT_MOUNT} from './mount-catalog.js?v=0.1.0-alpha.3-outland';
import {Multiplayer} from './multiplayer.js?v=ride-balance1';
import {loadContinentPack} from './continent-pack.js?v=ride-balance1';
import {DOLOMITES_ID, gridHeight} from './dolomites-grid.js?v=graded1';
import {dolomitesMap, dolomitesRoadSurface, loadDolomitesTerrain} from './dolomites-map.js?v=naturalblend1';
import {createHorizon} from './dolomites-horizon.js?v=range30k1';
import {createScenery} from './dolomites-scenery.js?v=circle1';
let horizon=null,dolomitesTextures=null,localScenery=null,mapFauna=null;
let preview=null,touring=false;
const rideParams=new URLSearchParams(location.search),previewStart=rideParams.get('vigo');
const tilePacer=rideParams.get('tilePacing')==='1'?new TileStreamPacer():null;
if(tilePacer)window.wowbikeTilePacing=()=>tilePacer.report();
const benchmarkEnabled=stageActive&&rideParams.get('gpuRoute')!=='off';
const realRideEnabled=!stageActive&&rideParams.get('realRide')==='sa-calobra';
const visualReview=rideParams.get('visualReview')==='sa-calobra'||materialLab.active;
const realRideRecorder=realRideEnabled?new RealRideRecorder():null;
let realRideAutoStarted=false,realRideWarmupAt=null;
const suiteIndex=benchmarkEnabled&&rideParams.has('gpuSuite')?Number(rideParams.get('gpuSuite')):null;
const suiteMode=rideParams.get('gpuSuiteMode')||'all',suiteStages=suiteProfiles(suiteMode);
let stageRoute=null,stagePose=null;
import {islandTour,islandStructures} from './mallorca.js?v=ground-parallax-safe1';
let course=null,arch=null,coast=null;
import {tourMap} from './dolomites-tour.js?v=osm3';
import {START_LOCATIONS,tilesForMap,insideLocation,randomCrossroad} from './start-locations.js?v=ma2';
import {LiquidRenderer} from './water.js?v=ride-balance1';
import {liquidAt,liquidKind} from './liquids.js?v=river3';
import {fetchAsset,assetCache,configureAssetSources} from './assets.js?v=0.1.0-alpha.3-outland';
import {roadTexture} from './local-ground.js?v=ground-parallax-safe1';
import {controlledSpeed,powerForGrade,waterLimitedSpeed} from './physics.js?v=0.1.0-alpha.3-outland';
import {worldTile,streamWindows,sceneryGroundReady,worldStreamRadius,TERRAIN_CAMERA_FAR} from './tile-window.js?v=0.1.0-alpha.3-outland';
import {advanceWorldTime,earthSolarState,solarCycleMinute,SUNRISE_MINUTE,SUNSET_MINUTE,worldTimeLabel} from './world-clock.js?v=real-time-shadows1';
import {ridingSky} from './earth-sky.js';
import {ClassicSky,SUN_POSITION} from './sky.js?v=ride-balance1';
import {METRES_PER_WORLD_UNIT,worldUnits} from './units.js?v=0.1.0-alpha.3-outland';
import {mapPoint,compassPoints,drawNetwork,drawSessionTrace,drawPlayerArrow} from './minimap.js?v=0.1.0-alpha.3-outland';
import {drawTimeTrials} from './time-trial-map.js?v=0.1.0-alpha.3-outland';
import {MinimapTiles,minimapTileRect,minimapScale,visibleMinimapTiles,MINIMAP_ZOOM_LEVELS} from './minimap-tiles.js?v=ride-balance1';
import {PedalSteering} from './pedal-input.js?v=0.1.0-alpha.3-outland';
import {scrollFirstPersonCamera,scrollRideCamera,CameraTouchGesture} from './camera-gestures.js?v=0.1.0-alpha.3-outland';
import {FrameRateCounter} from './frame-rate.js?v=0.1.0-alpha.3-outland';
import {WorldObjects} from './world-objects.js?v=regional-landscape1';
import {SHIP_ROUTES} from './ship-data.js?v=0.1.0-alpha.3-outland';
import {DOCKS} from './dock-data.js?v=0.1.0-alpha.3-outland';
import {DockVisit,DockTravelMenu} from './dock-travel.js?v=0.1.0-alpha.3-outland';
import {ShipTransfer} from './ship-transfer.js?v=0.1.0-alpha.3-outland';
import {drawShipStops} from './ship-map.js?v=0.1.0-alpha.3-outland';
import {Atmosphere} from './atmosphere.js?v=ride-balance1';
import {fogDistance,updateLinearFog,installCircularFog} from './stream-fog.js?v=0.1.0-alpha.3-outland';
import {RideSession,RouteRecording,durationText} from './ride-session.js?v=0.1.0-alpha.3-outland';
import {CyclingComputer} from './cycling-computer.js?v=earthmulti1';
import {Routes} from './routes.js?v=route-library1';
import {WorldChat} from './chat.js?v=0.1.0-alpha.3-outland';
import {SharedRoads} from './shared-roads.js?v=0.1.0-alpha.3-outland';
import {EarthMenu,geolocate} from './earth-menu.js?v=shore-path1';
import {trackRoute,readGPX} from './earth-track.js?v=router1';
import {readTour,attachTour} from './streamed-tour.js';
import {EarthNavigation} from './earth-navigation.js?v=ortho2';
import {bridgeAt,bridgeMeshes} from './live-bridges.js?v=normal-only1';
import {liveMap} from './earth-stream.js?v=naturalblend1';
import {MapDataLoader,mapDataCache,mapProgressText} from './map-data-cache.js?v=regional-landscape1';
import {mediterranean} from './mallorca-sea.js?v=climate1';
import {RoadEdits,patchedRoadPlanner} from './road-edits.js?v=0.1.0-alpha.3-outland';
let earthController,earthPosition,earthTextures,refreshRelief,navigation;
import {CourseEditor} from './course-editor.js?v=regional-landscape1';
import {flyStep,flyCommand} from './fly-controls.js?v=forest2';
import {RaceCourse} from './race-course.js?v=0.1.0-alpha.3-outland';
import {AreaAudio} from './area-audio.js?v=0.1.0-alpha.3-outland';
import {PowerMeter} from './power-meter.js?v=0.1.0-alpha.3-outland';
import {RideTelemetry} from './ride-telemetry.js?v=0.1.0-alpha.3-outland';
import {showRideSummary,closeRideSummary} from './ride-summary.js?v=ride-balance1';
import {trainingProfile} from './ride-zones.js?v=0.1.0-alpha.3-outland';
import {riderWeight,rideSettings} from './rider-profile.js?v=0.1.0-alpha.3-outland';
import {Segments,renderSegmentResults} from './segments-client.js?v=0.1.0-alpha.3-outland';
import {SegmentSigns} from './segment-signs.js?v=0.1.0-alpha.3-outland';
import {ROAD_CRR,OFFROAD_CRR,osmSurfaceResistance,offroadFraction as surfaceFraction,surfaceControlledSpeed,trainerSurfaceResistance,corneringGrip} from './ride-surface.js?v=ground-parallax-safe1';
import {RideGradient} from './gradient.js?v=real-grade1';
import {WifiTrainerDevice,wifiTrainerFetch} from './wifi-trainer.js?v=0.1.0-alpha.3-outland';
import {TrainerControl} from './trainer-control.js?v=0.1.0-alpha.3-outland';
import {ZwiftControllers} from './zwift-controllers.js?v=0.1.0-alpha.3-outland';
import {ControllerUnlockUI} from './controller-unlock-ui.js?v=0.1.0-alpha.3-outland';
import {VirtualDrivetrain} from './drivetrain.js?v=0.1.0-alpha.3-outland';
import {BikeFlight,crossesLandingSurface} from './bike-flight.js?v=0.1.0-alpha.3-outland';
import {renderGearBars} from './gear-indicator.js?v=0.1.0-alpha.3-outland';
import {HeartRateSensor} from './heart-rate.js?v=0.1.0-alpha.3-outland';
import {AutoPilot,pilotControls} from './auto-pilot.js?v=guided-steering2';
import {routeRoad} from './auto-pilot-road.js?v=steer2';
import {gradientColor} from './gradient-colors.js?v=0.1.0-alpha.3-outland';
import {RiderColors,riderMapMarker,riderDistance,riderAreaName} from './rider-hud.js?v=0.1.0-alpha.3-outland';
import {OnlineLobby} from './online-lobby.js?v=0.1.0-alpha.3-outland';
import {AmbientNPCs} from './ambient-npcs.js?v=ride-balance1';
import {SunShadows,configureMovingShadowReceiver,renderWithShadows} from './sun-shadows.js?v=ride-balance1';
import {renderCommand} from './render-commands.js?v=motionblur1';
import {readWaterSettings,saveWaterSettings,loadWaterDefaults} from './water-settings.js?v=launchfix1';
import {WaterSettingsPanel} from './water-settings-ui.js?v=0.1.0-alpha.3-outland';
const $=id=>document.getElementById(id);
const canvas=$('world'),status=$('load-status');
// This preview offers the areas whose native object catalogs are resolved.

const editorMode=new URLSearchParams(location.search).get('editor')==='1';document.body.classList.toggle('designer-mode',editorMode);if(editorMode){$('join-title').textContent='Course designer';$('join-description').textContent='Choose a location to place hay bales and arrows. Changes save on this device.';$('join-button').textContent='Open designer';$('rider-name').required=false;$('rider-weight').required=false;$('edit-course').hidden=false;}
const horseOption=$('horse-enabled'),horseStatus=$('horse-setting-status');
const cyclingLabel=canvas.getAttribute('aria-label');
$('horse-setting').hidden=editorMode;
try{horseOption.checked=localStorage.getItem('wowbike-horse-enabled')==='true';}catch{}
horseOption.addEventListener('change',applyHorseSetting);

assetCache.subscribe(state=>{const available=state.available;$('cache-size').textContent=available===undefined?'Checking storage…':available?`${(state.bytes/1048576).toFixed(1)} MiB`:'Streaming only';$('clear-assets').disabled=!available||!state.count;$('keep-assets').disabled=!available||state.persistent;$('keep-assets').textContent=state.persistent?'Downloads protected':'Keep downloads';$('cache-status').textContent=available===false?'Browser storage is unavailable. Assets will stream normally.':`Saved on this device · ${Math.round(state.limit/1048576)} MiB limit · ${state.hits} reused / ${state.downloads} downloaded this visit. ${state.persistent?'Protected from automatic cleanup.':state.full?'Storage is full; older downloads were removed.':'Browser may clear downloads when space is needed.'}`;});
$('keep-assets').addEventListener('click',async()=>{const kept=await assetCache.keep();toast(kept?'Downloaded assets are protected from automatic cleanup.':'Downloads will still be saved between visits; the browser may clear them when space is needed.',6000);});
// Request browser-managed persistence on the first welcome-menu interaction,
// including keyboard-only users. Existing downloads stay in the same database.
for(const event of ['pointerdown','keydown'])$('join-panel').addEventListener(event,()=>{void assetCache.keep();},{once:true,passive:true});
$('clear-assets').addEventListener('click',async()=>{try{await Promise.all([assetCache.clear(),mapDataCache.clear(),clearStreetPlans()]);toast('Saved downloads cleared. Loaded scenery stays available for this ride.');}catch{toast('Could not clear downloads. Please try again.');}});
const rider=new THREE.Vector3(0,50,0),EYE_HEIGHT=worldUnits(1.35);
const arrows={KeyW:'ArrowUp',KeyA:'ArrowLeft',KeyS:'ArrowDown',KeyD:'ArrowRight'};
const pedalPointers=new Set(),pedalSteering=new PedalSteering();
const held=code=>keys.has(code)||keys.has(arrows[code])||(code==='KeyW'&&pedalPointers.has('Enter'));
const manualSteeringInput=()=>chat?.editing?0:THREE.MathUtils.clamp(Number(held('KeyA'))-Number(held('KeyD'))+pedalSteering.value+(!fly?controllers.sample().steering:0),-1,1);
const steeringInput=()=>autoPilot.enabled?autoPilot.steering:manualSteeringInput();
const braking=()=>!fly&&controllers.sample().braking;
const reversing=()=>held('KeyS')||(!fly&&(pedalSteering.reverse||controllers.sample().reverse));
const sprinting=()=>keys.has('ShiftLeft')||keys.has('ShiftRight');
const keyboardPedalling=()=>held('KeyW')||(!fly&&sprinting());
const pedalling=()=>powerMeter.selected?(powerMeter.sample().cadence>0||powerMeter.sample().power>0):keyboardPedalling()||pedalSteering.throttle>.01;
const manualDrivePower=()=>powerForGrade(rideGradient.effective??0,sprinting())*(keyboardPedalling()?1:pedalSteering.throttle);
const riderCadence=()=>powerMeter.selected?(locked&&!fly?powerMeter.sample().animationCadence:0):drivetrain.enabled?(locked&&!fly&&pedalling()?drivetrain.cadence(Math.max(0,velocity)):0):null;
function riderPower(){if(powerMeter.selected)return Math.round(powerMeter.sample().power);return locked&&ready&&!fly&&pedalling()&&!reversing()&&!braking()&&velocity>=0?Math.round(manualDrivePower()):0;}
function pedalState(){
  const pressed=pedalPointers.size>0,turn=pedalSteering.value,drive=pedalSteering.drive,button=$('pedal-button');
  button.setAttribute('aria-pressed',String(pressed));button.setAttribute('aria-label',powerMeter.selected?'Drag left or right to steer; drag down to brake then reverse; power comes from your meter':'Drag up to accelerate, down to brake then reverse, left or right to steer. Release to coast. Enter also pedals.');
  button.dataset.steering=String(turn);button.dataset.drive=String(drive);
  $('pedal-hint').textContent=powerMeter.selected?'← / → steer · ↓ brake/reverse · meter supplies power':'↑ accelerate · ↓ brake/reverse · ← / → steer';
  const direction=turn>.05?' ←':turn<-.05?' →':'';
  $('pedal-label').textContent=!pressed?'DRAG TO RIDE':pedalSteering.reverse?(velocity>.03?'BRAKING':'REVERSE')+direction:pedalSteering.throttle>.01&&!powerMeter.selected?Math.round(manualDrivePower())+' W'+direction:turn>.05?'← LEFT':turn<-.05?'RIGHT →':'COAST';
}
function releasePedal(){pedalPointers.clear();pedalSteering.reset();pedalState();}
const keys=new Set(),tiles=new Map(),pending=new Map(),failed=new Map();
let manifest,activePack,environmentKey=null,renderer,scene,camera,material,bicycle,mounts,horse,horseLoading,ready=false,locked=false,fly=false,wireframe=false,radius=1,sensitivity=1,heading=2.5,lookYaw=0,pitch=-.08,chase=false,incline=null,groundIncline=0,last=performance.now(),terrainTime=0,statsTime=0,mapTime=0,downloaded=0;
let origin={x:-4251.7,z:-618.5},generation=0,toastTimer;
let ambientNpcs,questRide,levelUpSprite;
const completedRoadQuests=new Set();
let roadQuestLookup=null,roadQuestRetryAt=0;
function roadsideQuestActors(mapId){
  const actors=new Map();
  for(const quest of QUESTS){
    if(quest.mapId===mapId&&!completedRoadQuests.has(quest.id))actors.set(quest.giver.id,{...quest.giver,offersQuest:true});
  }
  if(questRide?.entries[questRide.nextIndex]?.quest.mapId===mapId){
    for(const [id,actor] of questRide.actors)if(!actors.has(id))actors.set(id,actor);
  }
  return actors;
}
function questGiverDistance(quest){
  const npc=ambientNpcs?.live.get(quest.giver.id);
  if(!npc?.root.visible)return Infinity;
  const {x,y,z}=npc.motion.position;
  return Math.hypot(x-origin.x-rider.x,y+EYE_HEIGHT-rider.y,z-origin.z-rider.z);
}
function discoverRoadQuest(now){
  if(editorMode||selectedStart?.room||!rideControlsAvailable()||worldObjects?.ships.passenger||voyage.pending||segments?.attempt)return;
  if(questRide?.current)return;
  const pending=questRide?.entries[questRide.nextIndex]?.quest;
  if(pending&&pending.mapId===selectedStart.mapId&&questGiverDistance(pending)<worldUnits(14))return;
  if(questRide){
    if(!$('quest-window').hidden&&!questRide.offered)return;
    questRide.dispose();questRide=null;
    ambientNpcs?.setQuestActors(roadsideQuestActors(selectedStart.mapId));
  }
  if(roadQuestLookup||now<roadQuestRetryAt||Math.abs(velocity)>1.5)return;
  roadQuestRetryAt=now+350;
  const location=selectedStart,epoch=launchEpoch;
  const candidate=QUESTS.find(quest=>quest.mapId===location.mapId&&!completedRoadQuests.has(quest.id)&&questGiverDistance(quest)<=worldUnits(6));
  if(!candidate)return;
  const lookup=roadQuestLookup=legacyNetwork(location.mapId).then(network=>{
    if(epoch!==launchEpoch||selectedStart!==location||!rideControlsAvailable()||questGiverDistance(candidate)>worldUnits(6)||Math.abs(velocity)>1.5||segments?.attempt||dockMenu.visible)return;
    const {entries}=planQuestJourney(network,QUESTS.filter(quest=>!completedRoadQuests.has(quest.id)),candidate);
    createRoadQuest(entries);
    questRide.offer(entries[0],routes);
  }).catch(error=>{
    if(epoch!==launchEpoch||selectedStart!==location)return;
    roadQuestRetryAt=performance.now()+8000;
    toast(error.message,5000);
  }).finally(()=>{if(roadQuestLookup===lookup)roadQuestLookup=null;});
}
function createRoadQuest(entries){
  const group=new THREE.Group();
  scene.add(group);
  questRide=new QuestRide(entries,group,origin,ground,{
    profile:()=>({ftp:training.ftp,settings:physicsSettings}),
    canMove:(from,to)=>!worldObjects?.blocked(from.point[0]-origin.x,from.point[1],from.point[2]-origin.z,to.point[0]-origin.x,to.point[1],to.point[2]-origin.z),
    onEvent:(event,ride)=>{
      if(event.type==='complete')completedRoadQuests.add(event.entry.quest.id);
      celebrateLevel(questUi.event(event,ride));
    },
    onDispose:()=>{scene.remove(group);questUi.dispose();}
  });
  questUi.ride=questRide;
  ambientNpcs?.setQuestActors(roadsideQuestActors(selectedStart.mapId));
  levelUpSprite??=new NativeLevelUp(scene);
  void levelUpSprite.load().catch(error=>console.warn('Classic level-up preload',error));
}
await loadWaterDefaults();
let waterSettingsPanel,waterTuning=readWaterSettings();
let questStorage;try{questStorage=localStorage;}catch{}
const questProgress=new QuestProgress(questStorage);
const questUi=new QuestUI(document,questProgress,{accept:acceptOfferedQuest,retry:()=>questRide?.retry(routes)});
function celebrateLevel(award){if(award&&award.level>award.previousLevel&&!matchMedia('(prefers-reduced-motion: reduce)').matches){levelUpSprite??=new NativeLevelUp(scene);void levelUpSprite.play();}}
const saveRenderSettings=value=>materialLab.active?renderSettings({...value,fps:60,resolution:1}):stageActive||realRideEnabled?renderSettings(value):persistRenderSettings(value);
let graphics=readRenderSettings();try{if(!localStorage.getItem('wowbike-render-settings'))graphics=graphicsPreset('medium',graphics);}catch{graphics=graphicsPreset('medium',graphics);}if(stageActive)graphics=renderSettings({...graphicsPreset('low'),...stageGraphics});if(realRideEnabled)graphics=renderSettings(realRideProfile);if(materialLab.active)graphics=renderSettings({...graphicsPreset('low'),...materialGraphicsProfile(rideParams)});let worldTime=graphics.worldTime,earthSun=null;const frameLimiter=new FrameLimiter(graphics.fps),fpsCounter=new FrameRateCounter();
let atmosphereUnavailable=false;
const bikeLightControl=new BikeLightControl();
const localBikeLightsEnabled=()=>bikeLightControl.enabled(worldTime,graphics.bikeLights,earthSun?.night);
function toggleBikeLightOverride(){if(!graphics.bikeLights){toast('Enable bike lights in Settings to use L.');return;}const enabled=bikeLightControl.toggle(worldTime,earthSun?.night);toast('Bike lights '+(enabled?'on':'off')+' · manual until next dawn/dusk');}
const numericGraphics={fps:'frame-rate-cap',resolution:'render-resolution',antiAliasing:'anti-aliasing',renderDistance:'draw-distance',loadDistance:'load-distance',distantImageryRange:'distant-imagery-range',shadowHz:'shadow-frequency',shadowResolution:'shadow-resolution',shadowDistance:'shadow-distance',shadowRadius:'shadow-radius',shadowBlur:'shadow-blur',shadowIntensity:'shadow-intensity',bloomStrength:'bloom-strength',bloomThreshold:'bloom-threshold',bloomRadius:'bloom-radius',bloomExposure:'bloom-exposure',fogDensity:'fog-density',fogHeight:'fog-height'};
const photoGraphics={lowSatelliteBlend:'low-satellite-blend'};
const booleanGraphics={pbrEnabled:'pbr-enabled',motionBlur:'motion-blur',shadows:'shadows-enabled',zoneFog:'zone-fog',bloom:'bloom',canopyShafts:'canopy-shafts',cameraIncline:'camera-incline',bikeLean:'bike-lean',cyclingComputer:'cycling-computer-enabled',dayNightCycle:'day-night-cycle',localTime:'local-time',bikeLights:'bike-lights',weather:'weather-effects',wildlife:'wildlife-enabled'};
const shadowGraphics={intensity:'shadowIntensity',resolution:'shadowResolution',distance:'shadowDistance',radius:'shadowRadius',blur:'shadowBlur'};
function renderGraphics(){
  $('shadow-mode').value=graphics.shadowMode;
  $('shadow-mode').disabled=!graphics.shadows;
  $('shadow-mode-hint').hidden=graphics.shadowMode!=='treegen';
  if(gpuEnabled)$('shadow-mode-hint').textContent='Native WebGPU: one directional PCF sun map within the near radius; no distant cascade.';
  const selected=graphicsPresetName(graphics);for(const name of ['low','medium','high'])$('graphics-'+name).setAttribute('aria-pressed',String(name===selected));
  for(const [key,id] of Object.entries(numericGraphics))$(id).value=String(graphics[key]);
  for(const [key,id] of Object.entries(booleanGraphics))$(id).checked=graphics[key];
  for(const key of ['shadowHz','shadowResolution','shadowDistance','shadowRadius','shadowBlur','shadowIntensity'])$(numericGraphics[key]).disabled=!graphics.shadows||(key==='shadowDistance'&&graphics.shadowMode==='treegen');
  for(const id of ['film-grain','bloom','bloom-strength','bloom-threshold','bloom-radius','bloom-exposure','canopy-shafts'])$(id).disabled=atmosphereUnavailable;
  for(const [key,id] of Object.entries(photoGraphics)){$(id).value=String(graphics[key]);sensorText(id+'-value',graphics[key]+'%');}
  for(const [key,p] of Object.entries(PBR_PARAMETERS)){
    $(p.id).value=String(graphics[key]);$(p.id).disabled=!graphics.pbrEnabled;
    sensorText(p.id+'-value',graphics[key]+p.unit);
  }
  $('motion-blur').disabled=atmosphereUnavailable;
  $('motion-blur-intensity').disabled=atmosphereUnavailable||!graphics.motionBlur;
  $('motion-blur-intensity').value=String(graphics.motionBlurIntensity);
  sensorText('motion-blur-intensity-value',graphics.motionBlurIntensity+'%');
  $('film-grain').value=String(graphics.filmGrain);
  sensorText('film-grain-value',graphics.filmGrain+'%');
  sensorText('bloom-strength-value',String(graphics.bloomStrength));
  updateClockControls();
}
function applyShadowSettings(){if(sunShadows)sunShadows.setMode(graphics.shadowMode);if(sunShadows)for(const [setting,key] of Object.entries(shadowGraphics))if(sunShadows.settings[setting]!==graphics[key])sunShadows.setSetting(setting,graphics[key]);}
function editGraphics(event){
  const field=event?.target;
  if(field?.type==='number'&&!Number.isFinite(field.valueAsNumber)){renderGraphics();return;}
  const values=Object.fromEntries(Object.entries(numericGraphics).map(([key,id])=>[key,Number($(id).value)]));
  values.shadowMode=$('shadow-mode').value;
  for(const [key,id] of Object.entries(booleanGraphics))values[key]=$(id).checked;
  if(values.loadDistance<values.renderDistance&&field?.id==='load-distance'){
    values.loadDistance=values.renderDistance;
    toast('Load distance must cover the visible terrain.');
  }
  applyGraphics({...graphics,...values});
}
function applyGraphics(settings=graphics){
  const previous=graphics;
  graphics=saveRenderSettings(settings);renderGraphics();
  const differs=(...keys)=>keys.some(key=>previous[key]!==graphics[key]);
  if(differs('motionBlur'))atmosphere?.motionBlur.reset();
  if(differs('fps'))frameLimiter.setRate(graphics.fps);
  if(renderer&&differs('resolution')){if(rideProfiler.enabled)renderer.info.autoReset=false;renderer.setPixelRatio(graphics.resolution);renderer.setSize(innerWidth,innerHeight);}
  if(differs('npcs'))ambientNpcs?.setLimit(graphics.npcs);
  if(differs('vegetation'))worldObjects?.setDetailRadius(graphics.vegetation);
  if(differs('vegetationAmount'))worldObjects?.setDetailAmount(graphics.vegetationAmount);
  if(differs('streetlamps','streetlampDistance'))worldObjects?.setStreetlamps(graphics.streetlamps,graphics.streetlampDistance);
  if(dolomitesTextures&&differs('lowSatelliteBlend'))setSatelliteBlend(dolomitesTextures,graphics.lowSatelliteBlend,0);
  if(differs(...Object.keys(PBR_DEFAULTS)))updateGroundPbrSettings();
  if(dolomitesTextures?.renderMetres)dolomitesTextures.renderMetres.value=graphics.renderDistance;
  if(previous.renderDistance!==graphics.renderDistance||previous.loadDistance!==graphics.loadDistance){
    drawDistanceRadius=graphics.drawDistance;streamedCenter='';updateTerrain();
  }else if(previous.distantImageryRange!==graphics.distantImageryRange)refreshRelief?.();
  if(differs('bikeLights'))bikeLightPool?.setEnabled(graphics.bikeLights);
  applyShadowSettings();
  if(differs('shadowMode')&&rideProfiler.enabled)resetShadowComparison();
  if(differs('shadowHz'))sunShadows?.setFrequency(graphics.shadowHz);
  if(differs('fps'))sunShadows?.setFrameRate(graphics.fps);
  if(differs('shadows'))sunShadows?.setEnabled(graphics.shadows);
  if(differs('localTime')){earthSun=null;worldTime=graphics.worldTime;sunShadows?.invalidate();refreshWorldClock();}
}
function setBloomParameter(parameter,value){graphics=saveRenderSettings({...graphics,[BLOOM_PARAMETERS[parameter].key]:value});renderGraphics();}
for(const id of [...Object.values(numericGraphics),...Object.values(booleanGraphics),'shadow-mode'])$(id).addEventListener('change',editGraphics);
if(materialLab.active){$('frame-rate-cap').disabled=true;$(numericGraphics.resolution).disabled=true;}
$('bloom-strength').addEventListener('input',editGraphics);
// Preview the uniform without resetting the frame limiter or resizing the canvas.
function applyRideDisplay(){
  localScenery?.setGrassMode($('grass-mode').value);
  localScenery?.setTreeMode($('tree-mode').value);
  if(worldObjects)worldObjects.lastUpdate=-1;
  sunShadows?.invalidateScenery();
}
for(const id of ['grass-mode','tree-mode','tree-budget','tree-detail','nav-layer','live-traffic']){
  const control=$(id),key='wowbikeosm.'+id;
  try{
    const saved=localStorage.getItem(key);
    if(id==='grass-mode'&&!localStorage.getItem('wowbikeosm.treegen-grass-v1')){
      if(!saved||saved==='original'){control.value='treegen';localStorage.setItem(key,'treegen');}
      else if([...control.options].some(o=>o.value===saved))control.value=saved;
      localStorage.setItem('wowbikeosm.treegen-grass-v1','1');
    }else if(id==='tree-budget'&&!localStorage.getItem('wowbikeosm.distance-budget-v1')){
      // The former default of 80 masked the distance control in dense forests.
      if(!saved||saved==='80'){control.value='distance';localStorage.setItem(key,'distance');}
      else if([...control.options].some(o=>o.value===saved))control.value=saved;
      localStorage.setItem('wowbikeosm.distance-budget-v1','1');
    }else if([...control.options].some(o=>o.value===saved))control.value=saved;
  }catch{}
  if(stageActive||materialLab.active){const v={'grass-mode':'treegen','tree-mode':'original','tree-budget':'80','tree-detail':'medium','live-traffic':'off'}[id];if(v!==undefined){control.value=v;control.disabled=true;}}
  if(realRideEnabled&&realRideControls[id]!==undefined){control.value=realRideControls[id];control.disabled=true;}
  control.addEventListener('change',()=>{
    // A diagnostic split is temporary, so the next ride starts full-screen.
    try{if(control.value!=='compare')localStorage.setItem(key,control.value);}catch{}
    if(id==='grass-mode'||id==='tree-mode')applyRideDisplay();
    else if(id==='tree-budget')localScenery?.setTreeBudget(control.value);
    else if(id==='tree-detail')localScenery?.setTreeDetail(control.value);
    else if(id==='nav-layer'&&navigation)navigation.satellite=control.value==='satellite';
  });
}
const treeDistanceControl=$('tree-distance');
try{const saved=Number(localStorage.getItem('wowbikeosm.tree-distance'));if(saved>=25&&saved<=500)treeDistanceControl.value=String(saved);}catch{}
if(stageActive||materialLab.active){treeDistanceControl.value='150';treeDistanceControl.disabled=true;}
if(realRideEnabled){treeDistanceControl.value=realRideControls['tree-distance'];treeDistanceControl.disabled=true;}
function displayTreeDistance(){sensorText('tree-distance-value',treeDistanceControl.value+' m');}
displayTreeDistance();
treeDistanceControl.addEventListener('input',()=>{displayTreeDistance();localScenery?.setTreeDistance(treeDistanceControl.valueAsNumber);});
treeDistanceControl.addEventListener('change',()=>{try{localStorage.setItem('wowbikeosm.tree-distance',treeDistanceControl.value);}catch{}localScenery?.setTreeDistance(treeDistanceControl.valueAsNumber);});
// Live updates touch only shared uniforms. No tile rebuild or new downloads.
for(const [key,id] of Object.entries(photoGraphics)){
  $(id).addEventListener('input',e=>{
    graphics[key]=e.target.valueAsNumber;
    sensorText(id+'-value',graphics[key]+'%');
    if(dolomitesTextures)setSatelliteBlend(dolomitesTextures,graphics.lowSatelliteBlend,0);
  });
  $(id).addEventListener('change',()=>{graphics=saveRenderSettings(graphics);renderGraphics();});
}
for(const [key,p] of Object.entries(PBR_PARAMETERS)){
  $(p.id).addEventListener('input',e=>{
    graphics[key]=e.target.valueAsNumber;
    sensorText(p.id+'-value',graphics[key]+p.unit);
    updateGroundPbrSettings();
  });
  $(p.id).addEventListener('change',()=>{graphics=saveRenderSettings(graphics);renderGraphics();});
}
$('pbr-reset').addEventListener('click',()=>applyGraphics({...graphics,...PBR_DEFAULTS}));
$('motion-blur-intensity').addEventListener('input',e=>{
  graphics.motionBlurIntensity=e.target.valueAsNumber;
  sensorText('motion-blur-intensity-value',graphics.motionBlurIntensity+'%');
});
$('motion-blur-intensity').addEventListener('change',()=>{graphics=saveRenderSettings(graphics);renderGraphics();});
$('film-grain').addEventListener('input',e=>{
  graphics.filmGrain=e.target.valueAsNumber;
  sensorText('film-grain-value',graphics.filmGrain+'%');
});
$('film-grain').addEventListener('change',e=>{
  graphics=saveRenderSettings({...graphics,filmGrain:e.target.valueAsNumber});
  renderGraphics();
});
$('world-time').addEventListener('input',()=>setWorldTime(Number($('world-time').value)));
for(const name of ['low','medium','high'])$('graphics-'+name).onclick=()=>applyGraphics(graphicsPreset(name,graphics));
function useSharedClock(){return !earthPosition&&joined&&!editorMode&&!preview&&!course;}
function useEarthClock(){return !!earthPosition&&graphics.localTime&&!editorMode;}
function updateClockControls(){
  $('world-time').disabled=useSharedClock()||useEarthClock();
  $('day-night-cycle').disabled=useSharedClock()||!!earthPosition;
  $('minimap-clock').title=useEarthClock()?'Local solar time at the riding location (not civil time zone)':'World time';
}
function worldNight(){return earthSun?.night??(worldTime<SUNRISE_MINUTE||worldTime>=SUNSET_MINUTE);}
function refreshWorldClock(){
  const minute=Math.floor(worldTime),label=worldTimeLabel(minute);
  const clock=$('minimap-clock');
  if(clock.dateTime!==label)clock.dateTime=label;
  sensorText('minimap-clock',label);$('world-time').value=String(minute);sensorText('world-time-value',label);updateClockControls();
  const daylight=$('minimap-daylight'),day=!worldNight();
  daylight.dataset.phase=day?'day':'night';
  daylight.style.setProperty('--orbit',(180+solarCycleMinute(minute)/4)+'deg');
  sensorText('minimap-celestial',day?'☀':'☾');
}
function setWorldTime(minute){
  worldTime=minute;
  earthSun=null;graphics=saveRenderSettings({...graphics,worldTime,...(earthPosition?{localTime:false}:{})});renderGraphics();
  refreshWorldClock();
  sunShadows?.invalidate();
}
let pendingLaunch=null,autoJoinPending=false,launchEpoch=0,launchStarted=0,loadingCompleteAt=0,allowPartialLaunch=false,bikeAssetsReady=false,vegetationRowsSignature='',startupRenderBase=0,nextLoadingDebug=0;
let riderKg=70,physicsSettings=rideSettings(70),segments,segmentSigns;
try{const saved=riderWeight(localStorage.getItem('wowbike-rider-weight'));if(saved!==null)$('rider-weight').value=saved;}catch{}
function updateWeight(){const weight=riderWeight($('rider-weight').value);try{if(weight!==null)localStorage.setItem('wowbike-rider-weight',String(weight));else if(!$('rider-weight').value.trim())localStorage.removeItem('wowbike-rider-weight');}catch{}if(weight!==null){segments?.setRiderWeight(weight);riderKg=weight;physicsSettings=rideSettings(weight);drivetrain.configure(physicsSettings);trainerControl.lastSent=-Infinity;}}
$('rider-weight').addEventListener('input',updateWeight);
let training={ftp:150,maxHeartRate:180};try{const saved=trainingProfile(JSON.parse(localStorage.getItem('wowbike-training-profile'))||{});training={ftp:saved.ftp??150,maxHeartRate:saved.maxHeartRate??180};}catch{}
$('rider-ftp').value=training.ftp??'';$('rider-max-hr').value=training.maxHeartRate??'';
function updateTraining(){training=trainingProfile({ftp:$('rider-ftp').value,maxHeartRate:$('rider-max-hr').value});try{localStorage.setItem('wowbike-training-profile',JSON.stringify(training));}catch{}}
$('rider-ftp').addEventListener('input',updateTraining);$('rider-max-hr').addEventListener('input',updateTraining);
let captured=false,dragLook=null;
let groundTextures,texturesEnabled=true,drawDistanceRadius=graphics.drawDistance,sunShadows,atmosphere,fogCulling,directionalFog,sceneLoadFades,shaderWarmup,bikeLightPool;
let snowfall,snowTarget=0,nextSnowCheck=0;
let rideBalance={},coordinatedLean=null,rideBalanceGeneration=-1;
let velocity=0,currentSpeed=0,rideTurnRate=0,rideSteer=0,tileIndex=new Map(),streamedCenter='',skybox,sunLight,ambientLight,liquidRenderer,boundaryBlocked=false,multiplayer,joined=false,joiningRide=false,spawnSpread=false,selectedStart=null,commonAssetsLoaded=false,worldObjects,minimapTiles,routes,areaAudio,raceCourse,courseEditor,routePlanner,chat;
renderGraphics();refreshWorldClock();
const riderColors=new RiderColors();let currentAreaId=0,currentAreaLabel='',rosterSignature='';
const zoneTitles=new ZoneTitles();
const rideSession=new RideSession(),rideTelemetry=new RideTelemetry(),rideRoute=new RouteRecording({sampleHz:5});let mapRadius=100,rollingResistance=ROAD_CRR,offroad=0;
const autoPilot=new AutoPilot();
const powerMeter=new PowerMeter({onChange:()=>renderPowerMeter()});
const heartRateSensor=new HeartRateSensor({onChange:()=>renderPowerMeter()});
const rideGradient=new RideGradient();
const trainerControl=new TrainerControl(powerMeter,{onChange:()=>renderPowerMeter()});
const drivetrain=new VirtualDrivetrain();let ergMode=false,trainerModeChanging=false;
const bikeFlight=new BikeFlight();let standingTransport=null,lastSolidGround=null,lastSolidLift=null;
function jumpBike(){if(worldObjects?.ships?.passenger||!rideControlsAvailable())return;if(autoPilot.enabled)stopAutoPilot('Manual control');if(!locked)activate(false);const angle=(incline||0)*Math.PI/180;bikeFlight.start({heading,speed:velocity*Math.cos(angle),forward:pedalling()&&!reversing(),backward:reversing(),verticalSpeed:(standingTransport?.verticalSpeed||0)+(reversing()?0:velocity*Math.sin(angle))});}
function rideControlsAvailable(allowMap=false){return !waterSettingsPanel?.visible&&!$('zwift-unlock-dialog').open&&$('bike-fit-panel').hidden&&!dockMenu.visible&&joined&&ready&&!fly&&!document.hidden&&$('power-panel').hidden&&$('routes-panel').hidden&&$('summary-panel').hidden&&(allowMap||!routePlanner?.visible)&&!chat?.editing&&$('ride-loading').hidden;}
function shiftGear(direction){if(ergMode){if(direction!=='front')trainerControl.adjustPower(direction);renderGears();return;}if(!drivetrain.enabled)return;if(direction==='front')drivetrain.shiftFront();else drivetrain.shift(direction);renderGears();trainerControl.lastSent=-Infinity;}
function acceptOfferedQuest(){if(!rideControlsAvailable(true)||!questRide?.offered)return false;if(worldObjects?.ships.passenger||questRide.offMap){toast('Return to the quest giver’s continent before accepting.');return false;}if(routePlanner?.visible)routePlanner.close();const accepted=questRide.acceptOffered(routes);if(accepted)toast('Quest accepted · '+questRide.current.quest.title,4500);return accepted;}
function renderGears(){const gear=drivetrain.gear;$('front-gear-metric').hidden=$('rear-gear-metric').hidden=ergMode;sensorText('gear',ergMode?'ERG '+trainerControl.ergWatts+' W':drivetrain.enabled?gear.label:'—');$('gear').setAttribute('aria-label',ergMode?'ERG target '+trainerControl.ergWatts+' watts':drivetrain.enabled?'Front '+gear.front+', rear '+gear.back+' teeth':'Virtual gears off');renderGearBars($('gear-front-value'),[36,52],drivetrain.enabled&&!ergMode?gear.front:null,'Front chainring');renderGearBars($('gear-back-value'),[...drivetrain.cassette].reverse(),drivetrain.enabled&&!ergMode?gear.back:null,'Rear cassette');}
let controllerUnlock;
const controllers=new ZwiftControllers({onPacket:packet=>controllerUnlock?.observe(packet),getErgMode:()=>ergMode,onChange:()=>renderPowerMeter(),onInput:()=>{if(rideControlsAvailable()&&!locked)activate(false);},onAction:action=>{if(action==='map'){if(rideControlsAvailable(true)){if(routePlanner?.visible)routePlanner.close();else if(!useComputerKey(1))routePlanner?.open();}return;}if(action==='auto-pilot'){if(rideControlsAvailable(true))toggleAutoPilot();return;}if(!rideControlsAvailable())return;if(action==='gear-up'||action==='gear-down')shiftGear(action==='gear-up'?1:-1);else if(action==='front-gear')shiftGear('front');else if(action==='camera')toggleCamera();else if(action==='jump')jumpBike();}});
controllerUnlock=new ControllerUnlockUI(controllers);
try{const limit=Number(localStorage.getItem('wowbike-trainer-limit'));if(limit>=1&&limit<=40)trainerControl.limit=limit;}catch{}
try{drivetrain.enabled=localStorage.getItem('wowbike-virtual-gears')!=='false';}catch{}
drivetrain.configure(physicsSettings);try{const saved=JSON.parse(localStorage.getItem('wowbike-cassette'));if(saved)drivetrain.setCassette(11,saved.max===46?46:34);}catch{}$('virtual-gears').checked=drivetrain.enabled;renderGears();renderCassette();updateWeight();
function renderCassette(){for(const max of [34,46])$('cassette-'+max).setAttribute('aria-pressed',String(drivetrain.rearMax===max));}
function changeCassette(max){drivetrain.setCassette(11,max);try{localStorage.setItem('wowbike-cassette',JSON.stringify({count:11,max}));}catch{}trainerControl.lastSent=-Infinity;renderCassette();renderGears();}
for(const max of [34,46])$('cassette-'+max).onclick=()=>changeCassette(max);
function sensorError(id,error){sensorText(id,error||'');$(id).hidden=!error;}
function sensorText(id,value){const node=$(id),text=String(value);if(node.textContent!==text)node.textContent=text;}
function updateGroundPbrSettings(){return setGroundPbrSettings(dolomitesTextures,graphics);}
function onGraphicsContextLost(event){
  event.preventDefault();
  if(stageActive&&renderer&&!gpuEnabled){haltGpuRendering(renderer,Error('WebGL context lost'),'webglcontextlost');return;}
  const notice=$('graphics-context-notice');
  if(notice){notice.hidden=false;notice.textContent='Graphics context lost. Chrome is attempting to recover. If this notice remains, reload the page.';}
}
function onGraphicsContextRestored(){
  const notice=$('graphics-context-notice');if(notice)notice.hidden=true;
  updateGroundPbrSettings();sunShadows?.invalidateScenery();
}

function renderPowerMeter(){
  const sample=powerMeter.sample(),live=sample.fresh,name=powerMeter.device?.name||'Bluetooth power meter';
  const status=powerMeter.connection==='choosing'?'Choose your power meter in the browser…':powerMeter.connection==='connecting'?'Connecting…':powerMeter.selected?(powerMeter.error||name+' · '+(live?'Live readings':powerMeter.connection==='connected'?'No recent power readings · turn the cranks':'Disconnected · zero power')):(powerMeter.error||(!powerMeter.supported?'Bluetooth unavailable in this browser':'Not connected'));
  sensorError('meter-status',powerMeter.error);$('connect-meter').title=status;sensorText('bluetooth-stage',powerMeter.stage||'No connection attempt yet.');sensorText('bluetooth-log',powerMeter.trace.join(' → '));sensorText('meter-watts',Math.round(sample.power));sensorText('meter-rpm',!powerMeter.selected||sample.cadence===null?'—':Math.round(sample.cadence));
  // Called directly by every Bluetooth notification, before the next HUD tick.
  if(powerMeter.selected)sensorText('power',Math.round(sample.power));
  $('power-readout').hidden=$('cadence-readout').hidden=powerMeter.connection!=='connected';$('heart-rate-readout').hidden=heartRateSensor.connection!=='connected';sensorText('cadence',powerMeter.selected?(sample.cadence===null?'—':Math.round(sample.cadence)):Math.round(riderCadence()||0));renderGears();
  sensorText('join-power','Settings');
  sensorText('open-power','Settings');$('open-power').dataset.live=String(live||heartRateSensor.sample().fresh);
  $('connect-meter').disabled=powerMeter.connecting||(powerMeter.connection!=='connected'&&!powerMeter.supported)||['connecting','closing'].includes(trainerControl.connection);sensorText('connect-meter',powerMeter.connecting?'Connecting…':powerMeter.connection==='connected'?'Disconnect Trainer':'Connect Trainer');
  const wifiConnected=powerMeter.device instanceof WifiTrainerDevice&&powerMeter.connection==='connected';
  $('connect-wifi-trainer').disabled=powerMeter.connecting||(!wifiConnected&&powerMeter.connection==='connected')||['connecting','closing'].includes(trainerControl.connection);
  $('wifi-trainer-host').disabled=powerMeter.connecting||wifiConnected;
  sensorText('connect-wifi-trainer',wifiConnected?'Disconnect Wi-Fi':'Connect via Wi-Fi');
  $('resume-meter').hidden=false;
  $('meter-timing').hidden=!powerMeter.selected;if(!$('power-panel').hidden)sensorText('packet-timing',sample.packetAge===null?'Waiting for the first power packet.':'Last power packet: '+Math.round(sample.packetAge)+' ms ago · Typical interval: '+(sample.packetInterval===null?'measuring…':Math.round(sample.packetInterval)+' ms'));
  const changing=trainerModeChanging||['connecting','closing'].includes(trainerControl.connection);
  $('virtual-gears').disabled=ergMode||changing;sensorError('trainer-status',trainerControl.error);
  for(const [id,selected] of [['mode-gradient',!ergMode],['mode-erg',ergMode]]){$(id).disabled=changing;$(id).setAttribute('aria-pressed',String(selected));}
  $('erg-controls').hidden=!ergMode;sensorText('erg-hud-target',String(trainerControl.ergWatts).padStart(3,'0'));$('hud-trainer-mode').disabled=changing;$('hud-trainer-mode').setAttribute('aria-pressed',String(ergMode));sensorText('hud-trainer-mode',ergMode?'ERG':'Incline');$('hud-trainer-mode').title=ergMode?'Switch to incline mode':'Switch to ERG mode';
  $('connect-ride').disabled=$('connect-click').disabled=controllers.connecting||!controllers.supported;sensorError('controller-status',controllers.error);
  const controllerSignature=JSON.stringify([...controllers.devices.values()].map(r=>[r.device.id,r.status]));if($('controller-list').dataset.signature!==controllerSignature){$('controller-list').dataset.signature=controllerSignature;$('controller-list').replaceChildren();for(const r of controllers.devices.values()){const row=document.createElement('div'),label=document.createElement('span'),remove=document.createElement('button');row.className='controller-row';label.textContent=(r.device.name||'Zwift controller')+' · '+r.status;remove.type='button';remove.textContent='Disconnect';remove.onclick=()=>controllers.disconnect(r.device.id);row.append(label,remove);$('controller-list').append(row);}}
  const heart=heartRateSensor.sample(),hrName=heartRateSensor.device?.name||'Wahoo heart-rate sensor';
  $('connect-heart-rate').title=heartRateSensor.connecting?'Choose/connect your heart-rate sensor…':heartRateSensor.error||(!heartRateSensor.selected?'Not connected':hrName+' · '+(heart.fresh?(heart.contact===false?'Check sensor contact':'Live readings'):'No recent reading · wear/wake the sensor'));sensorError('heart-rate-status',heartRateSensor.error);
  sensorText('sensor-bpm',heart.bpm===null?'—':heart.bpm);
  sensorText('heart-rate',heart.bpm??'—');
  $('connect-heart-rate').disabled=heartRateSensor.connecting||!heartRateSensor.supported;sensorText('connect-heart-rate',heartRateSensor.connecting?'Connecting…':heartRateSensor.connection==='connected'?'Disconnect HR':'Connect HR');pedalState();
}
const bikeFitPanel=$('bike-fit-panel'), aeroSlider=$('bike-fit-aero'),paintSelect=$('bike-fit-paint');
let aero=readAero(),bikePaint=readBikePaint(), bikeFitPreview, bikeFitLoading, bikeFitTrigger;
let riderFace=readRiderFace(), previewFace=riderFace?.texture, faceCloseUp=false;
const faceControls=createBikeFitFace(bikeFitPanel,{
  onPreview(texture){previewFace=texture;updateBikeFitPreview();},
  onCloseUp(value){faceCloseUp=value;updateBikeFitPreview();},
  onSave(face){riderFace=face;bicycle?.cyclist?.face.set(face?.texture);}
});
function updateBikeFitPreview(){bikeFitPreview?.(aero/100,bikePaint,previewFace,faceCloseUp);}
function renderAero(){
  aeroSlider.value=aero;
  $('bike-fit-value').value=aero+'%';
  paintSelect.value=bikePaint;
  if(bicycle){bicycle.aero=aero/100;bicycle.setPaint(bikePaint);}
  updateBikeFitPreview();
}
paintSelect.addEventListener('change',()=>{bikePaint=saveBikePaint(paintSelect.value);renderAero();});
aeroSlider.addEventListener('input',()=>{
  aero=aeroSlider.valueAsNumber;
  saveAero(aero);
  renderAero();
});
async function openBikeFit(event){
  bikeFitTrigger=event.currentTarget;
  chat?.close(true,false);
  openRideMenu();
  bikeFitPanel.hidden=false;
  $('close-bike-fit').focus();
  renderAero();
  if(bikeFitPreview||bikeFitLoading)return;
  const status=$('bike-fit-status');
  status.textContent='Loading rider preview…';
  bikeFitLoading=true;
  try{
    const {createBikeFitPreview}=await import('./bike-fit-preview.js?v=ride-balance1');
    bikeFitPreview=await createBikeFitPreview($('bike-fit-stage'));
    status.textContent='';
    renderAero();
  }catch{
    status.textContent='Rider preview could not load. Reopen Bike fit to retry.';
  }finally{
    bikeFitLoading=false;
  }
}
function closeBikeFit(){
  bikeFitPanel.hidden=true;
  faceControls.close();
  bikeFitTrigger?.focus();
}
$('join-bike-fit').onclick=openBikeFit;
$('close-bike-fit').onclick=closeBikeFit;
bikeFitPanel.addEventListener('keydown',event=>{
  if(event.key!=='Tab')return;
  const controls=[...bikeFitPanel.querySelectorAll('button, input, select, [tabindex]')]
    .filter(control=>!control.disabled&&control.tabIndex>=0&&!control.closest('[hidden]'));
  const index=controls.indexOf(document.activeElement);
  event.preventDefault();
  controls[index<0?(event.shiftKey?controls.length-1:0):(index+(event.shiftKey?-1:1)+controls.length)%controls.length]?.focus();
});

function selectedHorse(){return !editorMode&&horseOption.checked?horse:null;}
function showHorseStatus(message){
  horseStatus.textContent=message;
  horseStatus.hidden=!message;
}
function updateRiderAppearance(){
  canvas.setAttribute('aria-label',selectedHorse()?'Riding a brown horse through WOW Bike terrain':cyclingLabel);
  sunShadows?.invalidate();
}
function applyHorseSetting(){
  try{localStorage.setItem('wowbike-horse-enabled',String(horseOption.checked));}catch{}
  updateRiderAppearance();
  if(!horseOption.checked||horse){showHorseStatus('');return;}
  if(!mounts||horseLoading)return;
  const library=mounts;
  showHorseStatus('Loading horse and rider…');
  horseLoading=library.load(DEFAULT_MOUNT).then(template=>{
    if(mounts!==library)return;
    horse=template.createReplica();
    updateRiderAppearance();
    showHorseStatus('');
  }).catch(error=>{
    if(mounts!==library||!horseOption.checked)return;
    horseOption.checked=false;
    try{localStorage.setItem('wowbike-horse-enabled','false');}catch{}
    showHorseStatus('Could not load the horse. Tick Horse to try again.');
    console.error(error);
  }).finally(()=>{horseLoading=null;});
}
function openPowerMeter(){$('fly-toggle').disabled=!joined||!ready||editorMode||!localScenery;openRideMenu();$('routes-panel').hidden=true;$('power-panel').hidden=false;renderPowerMeter();$('close-power').focus();}
function closePowerMeter(resume=false){$('power-panel').hidden=true;if(resume&&joined)activate(false);else if(resume&&!joined&&pendingLaunch&&riderWeight($('rider-weight').value)!==null){const launch=pendingLaunch;beginRide(launch.location,launch.spawn,launch.route,launch.quests);}else if(joined)$('open-power').focus();else $('join-power').focus();}
$('join-power').onclick=openPowerMeter;$('open-power').onclick=openPowerMeter;$('close-power').onclick=()=>closePowerMeter();$('resume-meter').onclick=()=>closePowerMeter(true);
const wifiTrainerHost=$('wifi-trainer-host');
$('wifi-trainer-settings').hidden=!window.isSecureContext;
try{wifiTrainerHost.value=localStorage.getItem('wowbike-wifi-trainer-host')||'';}catch{}
$('find-wifi-trainers').onclick=async()=>{
  const button=$('find-wifi-trainers');
  button.disabled=true;
  sensorError('wifi-discovery-status','Looking for trainers on your local network.');
  try{
    const response=await wifiTrainerFetch('discover',{signal:AbortSignal.timeout(4000)});
    if(!response.ok)throw Error('Discovery unavailable.');
    const trainers=await response.json();
    $('wifi-trainers').replaceChildren(...trainers.map(({host,name})=>new Option(name,host)));
    if(trainers.length===1&&!wifiTrainerHost.value)wifiTrainerHost.value=trainers[0].host;
    sensorError('wifi-discovery-status',trainers.length===1?'Found '+trainers[0].name+'.':trainers.length?'Choose a trainer in the hostname field.':'No trainers found. Enter the hostname or local IP address.');
  }catch{sensorError('wifi-discovery-status','Could not reach the trainer companion. Start it on this computer and allow local network access in Chrome.');}
  finally{button.disabled=false;}
};
$('connect-wifi-trainer').onclick=async()=>{
  if(powerMeter.connection==='connected'){await trainerControl.disable();powerMeter.useKeyboard();return;}
  const host=wifiTrainerHost.value.trim();
  if(!host){powerMeter.error='Enter your trainer’s hostname or local IP address.';renderPowerMeter();wifiTrainerHost.focus();return;}
  await powerMeter.connect({networkDevice:new WifiTrainerDevice(host)});
  if(powerMeter.connection==='connected'){
    try{localStorage.setItem('wowbike-wifi-trainer-host',host);}catch{}
    await trainerControl.enable(ergMode?'erg':drivetrain.enabled?'power':'simulation');
  }
};
$('connect-meter').onclick=async()=>{
  if(powerMeter.connection==='connected'){await trainerControl.disable();powerMeter.useKeyboard();return;}
  await powerMeter.connect({choose:powerMeter.device instanceof WifiTrainerDevice});
  if(powerMeter.connection==='connected')await trainerControl.enable(ergMode?'erg':drivetrain.enabled?'power':'simulation');
};
$('connect-heart-rate').onclick=()=>heartRateSensor.connection==='connected'?heartRateSensor.disconnect():heartRateSensor.connect();
$('connect-ride').onclick=()=>controllers.connect('ride');$('connect-click').onclick=()=>controllers.connect('click');
async function changeTrainerMode(next){
  if(next===ergMode||trainerModeChanging)return;
  trainerModeChanging=true;renderPowerMeter();
  try{if(trainerControl.enabled)await trainerControl.disable();ergMode=next;renderPowerMeter();if(powerMeter.connection==='connected')await trainerControl.enable(ergMode?'erg':drivetrain.enabled?'power':'simulation');}
  finally{trainerModeChanging=false;renderPowerMeter();}
}
$('mode-gradient').onclick=()=>changeTrainerMode(false);$('mode-erg').onclick=()=>changeTrainerMode(true);$('hud-trainer-mode').onclick=()=>changeTrainerMode(!ergMode);
$('virtual-gears').onchange=async()=>{const enabled=$('virtual-gears').checked,wasEnabled=trainerControl.enabled;drivetrain.enabled=enabled;try{localStorage.setItem('wowbike-virtual-gears',enabled);}catch{}if(wasEnabled){await trainerControl.disable();await trainerControl.enable(ergMode?'erg':enabled?'power':'simulation');}renderPowerMeter();};
renderPowerMeter();
function toast(message,duration=4500){$('toast').textContent=message;$('toast').hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').hidden=true,duration);}
// Dock travel preserves the workout; scheduled native ships remain scenery.
const ferryWarmPorts=new Set();let ferryWarmController=new AbortController(),aboardShipId=null,shipUiTime=0,dockDeparture=null;
const dockVisits=new DockVisit();
function shipNow(){return multiplayer?.serverNow()??Date.now();}
async function preloadFerryArrival(target,signal){
 const port=target.port,key=port.id;if(ferryWarmPorts.has(key))return;
 const requests=[],tile=worldTile(port.quay[0],port.quay[2]);
 if(manifest.tiles.some(t=>(t.mapId??1)===target.mapId&&t.x===tile.x&&t.y===tile.y))requests.push(`/api/terrain/${target.mapId}/${tile.x}/${tile.y}`);
 for(const id of [port.quayGroup,port.quaySkin,...port.quayTextures??[]])if(id)requests.push('/api/object/'+id);
 let count=0;for(const url of [...new Set(requests)]){signal.throwIfAborted();const response=await fetchAsset(url,signal);if(!response.ok)throw Error('Arrival asset HTTP '+response.status);await response.arrayBuffer();count++;if(voyage.pending?.stage==='preload'&&voyage.pending.target.port.id===key){$('loading-progress').value=Math.round(count/requests.length*70);$('loading-details').textContent='Preparing '+port.name+' · '+count+' / '+requests.length;}}
 ferryWarmPorts.add(key);
}
function resetShipWorld(target){
 const point=target.port.quay,mapId=target.mapId;
 generation++;tilePacer?.reset();for(const c of pending.values())c.abort();pending.clear();for(const tile of tiles.values())disposeTile(tile);tiles.clear();failed.clear();groundTextures?.dispose();liquidRenderer?.dispose();
 const preset=START_LOCATIONS.find(l=>l.id==='road-map-'+mapId),location={...preset,x:point[0],height:point[1],z:point[2],heading:target.port.arrivalHeading,label:target.port.name,area:target.port.name,objectFloorAtSpawn:true,harborStart:true};
 if(!editorMode)location.questActors=roadsideQuestActors(mapId);
 if(selectedStart?.mapId!==mapId){zoneTitles.reset();currentAreaId=0;currentAreaLabel='';}
 selectedStart=location;origin.x=location.x;origin.z=location.z;tileIndex=tilesForMap(manifest,mapId);streamedCenter='';ready=false;fly=false;resetScout();velocity=0;bikeFlight.reset();standingTransport=null;lastSolidGround=null;lastSolidLift=null;rideGradient.reset();groundIncline=0;cameraCollision.reset();bikeCameraRig.reset();heading=location.heading;lookYaw=0;pitch=-.08;rider.set(0,location.height+EYE_HEIGHT,0);
 worldObjects.setLocation(location);
 rideSession.rebase(rider.y);rideTelemetry.markBreak();questRide?.suspend();if(questRide)questRide.worldPlacementReady=false;segments?.cancel();if(segments?.identity)segments.identity.mapId=mapId;segments?.ready.then(()=>{if(selectedStart===location)segmentSigns?.setMap(mapId,segments.catalog);});
 liquidRenderer=new LiquidRenderer(scene,origin,skybox.uniforms,undefined,directionalFog?.heightFog.uniforms);if(manifest.textures?.length)groundTextures=new GroundTextures(renderer,manifest);skybox.setMap(mapId);minimapTiles?.setMap(mapId);loadMinimapNetwork(location);ambientNpcs?.setLocation(location);raceCourse?.setLocation(location);sunShadows?.invalidate();
 $('map-name').textContent=location.continent.toUpperCase();sensorText('current-area',location.area);$('pedal-button').disabled=true;updateTerrain();
}

const voyage=new ShipTransfer({preload:preloadFerryArrival,latest:target=>target,
 commit:target=>{if(!joined)throw Error('Ride ended.');resetShipWorld(target);},
 onChange:state=>{
  if(!state){$('start-available').textContent='Start with available scenery';$('start-available').hidden=true;$('ride-loading').hidden=true;$('cancel-start').textContent='Back';$('loading-title').textContent='Loading world';return;}
  pause();ready=false;$('map-load-details').hidden=true;$('map-cache-status').hidden=true;$('vegetation-loading').hidden=true;$('ride-loading').hidden=false;$('start-available').hidden=true;$('loading-title').textContent='Travel to '+state.target.port.name;$('cancel-start').textContent='Return to departure dock';
  $('loading-status').textContent=state.error?'Arrival loading was delayed. Retry, or return to your departure dock.':state.stage==='deck'?'Loading the destination dock…':'Preparing '+state.target.port.name+'…';
  if(state.stage==='deck')$('loading-progress').value=85;
  $('start-available').hidden=!state.error;$('start-available').textContent=state.error?'Retry arrival':'Start with available scenery';
 }
});
function leftShip(port){
 aboardShipId=null;worldObjects.ships.reset();dockVisits.arrive(port);pause();velocity=0;rideSession.rebase(rider.y);rideTelemetry.markBreak();bikeCameraRig.reset();cameraCollision.reset();lastSolidGround=rider.clone();lastSolidLift=null;heading=port.arrivalHeading;if(selectedStart){selectedStart.label=port.name;selectedStart.area=port.name;}
 if(questRide?.current?.quest.mapId===selectedStart?.mapId&&questRide.navigation)questRide.follow(routes,questRide.navigation);
 activate(false,{focus:false});toast('Arrived at '+port.name+' · Your cycling ride continues.',6000);
}
function recoverShipToDock(){
 const port=dockDeparture;if(!port){voyage.cancel();returnToMenu();return;}
 voyage.cancel();worldObjects.ships.reset();void voyage.start({shipId:null,mapId:port.mapId,port});
}
function travelToDock(port,departure){
 if(!joined||!ready||voyage.pending||port.id===departure.id)return;
 dockDeparture=departure;pause();velocity=0;stopAutoPilot();worldObjects.ships.reset();
 routes.stopForReset('Road recording stopped before dock travel. Your land section is ready to save.');routes.following=null;routes.progress=null;routes.render();rideRoute.markTransport();rideTelemetry.markBreak();questRide?.suspend();segments?.cancel();
 void voyage.start({shipId:null,mapId:port.mapId,port});
}
const dockMenu=new DockTravelMenu({panel:$('dock-travel-panel'),list:$('dock-destinations'),close:$('dock-close'),docks:DOCKS,onTravel:travelToDock,onClose:()=>{dockVisits.dismiss();$('pedal-button').disabled=!joined||!ready;if(joined)canvas.focus();}});
function openDockMenu(port){
 if(!port||!joined||!ready||voyage.pending||fly||editorMode)return false;
 dockVisits.current=port;openRideMenu();$('pedal-button').disabled=true;$('dock-origin').textContent='From '+port.name+' · Choose your destination';dockMenu.show(port);return true;
}
function actOnShip(){
 if(!rideControlsAvailable()||editorMode||voyage.pending)return false;
 const port=worldObjects?.dockAt(rider.x,rider.z,rider.y-EYE_HEIGHT,DOCKS);return openDockMenu(port);
}
$('ship-action').onclick=actOnShip;
$('ship-retry').onclick=()=>{const target=voyage.pending?.target;if(target)void voyage.start(target);};
function updateShipFrame(now){
 const ships=worldObjects?.ships;if(!ships||!selectedStart)return;
 // Ships continue on the shared clock, without attaching cycling passengers.
 ships.step(worldObjects.models,rider,{mapId:selectedStart.mapId,grounded:false,time:shipNow()});
 if(questRide){const quest=questRide.entries[questRide.nextIndex]?.quest;questRide.offMap=Boolean(quest&&quest.mapId!==selectedStart.mapId);questRide.inTransit=Boolean(quest&&voyage.pending);if(!questRide.offMap&&!questRide.inTransit&&locked&&ready)questRide.worldPlacementReady=true;questRide.scene.visible=!questRide.offMap&&!questRide.inTransit&&questRide.worldPlacementReady!==false;}
 if(now<shipUiTime)return;shipUiTime=now+250;if(routePlanner?.visible)routePlanner.draw();
 const port=joined&&ready&&!fly&&!editorMode&&!voyage.pending?worldObjects.dockAt(rider.x,rider.z,rider.y-EYE_HEIGHT,DOCKS):null;
 if(!voyage.pending&&!dockMenu.visible&&rideControlsAvailable()&&$('quest-window').hidden&&dockVisits.observe(port,{x:rider.x+origin.x,z:rider.z+origin.z}))openDockMenu(port);
 const panel=$('ship-hud');panel.hidden=!port||dockMenu.visible||!!voyage.pending;if(panel.hidden)return;
 $('ship-title').textContent=port.name;$('ship-status').textContent='Travel instantly to any dock.';
 const button=$('ship-action');button.hidden=false;button.disabled=false;button.textContent='Choose destination (E)';$('ship-retry').hidden=true;
}

let failedLaunch=null;
function beginRide(location,spawn,route=null,quests=null){
  dockMenu.hide();dockVisits.reset();dockDeparture=null;
  if(joined||joiningRide)return false;
  voyage.cancel();ferryWarmController.abort();ferryWarmController=new AbortController();aboardShipId=null;$('loading-title').textContent='Loading world';$('cancel-start').textContent='Back';$('start-available').textContent='Start with available scenery';
  pendingLaunch={location,spawn,route,quests};
  if(!editorMode&&!$('rider-name').value.trim()){routes?.close();if(routePlanner?.visible)routePlanner.close();$('join-panel').hidden=false;$('rider-name').focus();$('rider-name').reportValidity();return true;}
  if(!editorMode){const weight=riderWeight($('rider-weight').value);if(weight===null||!$('rider-weight').checkValidity()){routes?.close();if(routePlanner?.visible)routePlanner.close();$('join-panel').hidden=false;openPowerMeter();$('rider-weight').focus();$('rider-weight').reportValidity();return true;}riderKg=weight;physicsSettings=rideSettings(weight);drivetrain.configure(physicsSettings);updateWeight();}
  failedLaunch=null;$('retry-world-load').hidden=true;$('loading-details').textContent='';
  $('map-load-details').hidden=true;$('map-cache-status').hidden=true;$('vegetation-loading').hidden=true;
  launchEpoch++;launchStarted=performance.now();loadingCompleteAt=0;startupRenderBase=gpuRenderReport().frames;nextLoadingDebug=0;fpsCounter.reset();sensorText('fps','--');document.body.classList.add('preparing-world');vegetationRowsSignature='';allowPartialLaunch=false;$('start-available').hidden=true;$('loading-progress').value=0;autoJoinPending=true;$('join-panel').hidden=true;$('power-panel').hidden=true;$('ride-loading').hidden=false;$('loading-status').textContent='Loading world…';
  if(manifest)loadPendingLaunch();return true;
}
async function loadPendingLaunch(){
  if(!pendingLaunch||!autoJoinPending)return;
  const launch=pendingLaunch,epoch=launchEpoch;
  try{
    const preset=START_LOCATIONS.find(location=>location.id===launch.location);
    if(preset?.mapId===DOLOMITES_ID){
      let map;
      let request=launch.route?.earth;
      if(!benchmarkEnabled&&(request||document.documentElement.hasAttribute('data-stream-world'))){
        earthController=new AbortController();
        $('loading-status').textContent='Loading OpenStreetMap roads and elevation…';
        $('map-load-details').hidden=false;
        const loader=new MapDataLoader((stats,available)=>{
          if(epoch!==launchEpoch||!autoJoinPending)return;
          for(const kind of ['osm','terrain','satellite'])$('map-loading-'+kind).textContent=mapProgressText(stats[kind]);
          $('map-cache-status').hidden=available!==false;
        });
        loader.emit();
        request??=await readTour(launch.location,launch.route?.preset?new URLSearchParams('gpx=1'):rideParams,earthController.signal);
        map=await liveMap(request,earthController.signal,loader);
        attachTour(map,request);
        if(epoch!==launchEpoch){map.textures.dispose();return;}
        earthTextures=map.textures;
      }else map=await dolomitesMap(launch.location==='mallorca');
      if(!request&&launch.location==='vigo'){
        const {vigoMap}=await import('./vigo.js?v=ground-parallax-safe1');
        map=await vigoMap(map,previewStart);
        if(epoch!==launchEpoch)map.preview.dispose();
      }else if(benchmarkEnabled&&launch.location==='mallorca'){
        const response=await fetchAsset('./data/mallorca/gpu-benchmark-route.json');
        if(!response.ok)throw Error('Missing Sa Calobra benchmark route.');
        map=benchmarkMap(map,await response.json());stageRoute=map.benchmark;stageRun.routeFrames=benchmarkFrames(stageRoute);
      }else if(!request&&launch.location==='mallorca')map=islandTour(map,rideParams);
      else if(!request)map=await tourMap(map,launch.route?.preset?new URLSearchParams('gpx=1'):rideParams);
      if(epoch!==launchEpoch)return;
      earthPosition=geolocate(map);
      navigation=new EarthNavigation(earthPosition,tiles,map.raster);
      navigation.satellite=$('nav-layer').value==='satellite';
      selectStart(launch.location,map.spawn,launch.quests,null,map);
      routes.following=map.route;routes.progress=null;routes.render();
      return;
    }
    const pack=preset&&await loadContinentPack(preset.mapId);
    if(pack)await pack.loadEnvironment();
    if(epoch!==launchEpoch)return;
    if(pack&&(!launch.spawn||!pack.tileAt(launch.spawn[1],launch.spawn[3])))throw Error('Choose a starting point on the supplied mainland.');
    selectStart(launch.location,launch.spawn,launch.quests,pack);
    if(launch.route){routes.following=launch.route;routes.progress=null;routes.render();}
  }catch(error){
    if(epoch!==launchEpoch)return;
    const message=error?.message||String(error);
    if(stageActive)stageStartupFault={message,source:'world launch',stack:error?.stack??null};
    console.error('World launch failed:',error);
    returnToMenu(false);
    failedLaunch=launch;
    $('loading-title').textContent='Unable to load world';
    $('loading-status').textContent=message;
    $('loading-details').textContent='Retry the same starting location, or go back to choose another.';
    $('start-available').hidden=true;
    $('retry-world-load').hidden=false;
    $('ride-loading').hidden=false;
  }
}
function renderVegetationLoading(vegetation){
 const section=$('vegetation-loading');section.hidden=!vegetation;if(!vegetation)return;
 const v=vegetation;
 sensorText('vegetation-loading-phase',v.tilesTotal!==undefined?`${v.tilesReady} / ${v.tilesTotal} starting-area tiles planned · 3D rendering paused`:'3D rendering paused until vegetation is ready.');
 sensorText('vegetation-loading-summary',v.total?`${v.ready} / ${v.total} assets ready · ${v.cached} cached · ${v.generated} baked${v.geometry?' · '+v.geometry+' grass meshes':''}${v.failed?' · '+v.failed+' fallback':''}`:'Planning starting-area vegetation...');
 $('vegetation-loading-progress').value=v.fraction;
 const signature=JSON.stringify([v.rows,v.models]);
 if(signature!==vegetationRowsSignature){
  vegetationRowsSignature=signature;const list=$('vegetation-loading-types'),children=[];
  for(const row of v.rows){const dt=document.createElement('dt'),dd=document.createElement('dd');dt.textContent=row.type;dd.textContent=`${row.ready}/${row.total}${row.cached?' ('+row.cached+' cached)':''}${row.failed?' ('+row.failed+' fallback)':''}`;children.push(dt,dd);}
  list.replaceChildren(...children);
  const modelList=$('vegetation-loading-model-list'),modelRows=[];
  for(const model of v.models){const dt=document.createElement('dt'),dd=document.createElement('dd');dt.textContent=model.name;dd.textContent=`${model.ready}/${model.total}${model.failed?' fallback':''}`;modelRows.push(dt,dd);}
  modelList.replaceChildren(...modelRows);
 }
 sensorText('vegetation-loading-active',v.deferred?'Remaining models will stream during the ride.':v.baking.length?'Baking: '+v.baking.join(' · '):v.queued?`${v.queued} waiting to bake`:v.complete?'Starting-area vegetation ready':'Preparing model selections...');
}
function queueRideLaunch(){
 if(!autoJoinPending||joined||joiningRide||!selectedStart)return;
 const center=currentTile(),id=`${center.x}/${center.y}`,tile=tiles.get(id),placements=worldObjects?.tiles.get(`${selectedStart.mapId}/${id}`)?.ready;
 const terrainOnly=selectedStart.terrainOnly,now=performance.now();
 const vegetation=vegetationLoadingState(localScenery?.startupVegetation(id));
 renderVegetationLoading(vegetation);
 const loading=rideLoadingState({terrain:ready,textures:Boolean(selectedStart.harborStart||!groundTextures||tile?.surface),bike:bikeAssetsReady,placements:Boolean(terrainOnly||placements||selectedStart.harborStart&&worldObjects?.manifest),detail:Boolean(terrainOnly||selectedStart.harborStart||selectedStart.requiresCityFloor||activePack&&!activePack.terrain.groundDetail||worldObjects?.detailReady),sceneryReady:worldObjects?.startup?.ready||0,sceneryTotal:terrainOnly?0:worldObjects?.startup?.total||0,vegetation});
 sensorText('loading-status',loading.message);if(Number($('loading-progress').value)!==loading.progress)$('loading-progress').value=loading.progress;
 sensorText('loading-details',`${loading.progress}% ready · ${assetCache.hits} saved assets reused · ${assetCache.downloads} downloaded`);
 $('start-available').hidden=!ready||now-launchStarted<15000;
 if(loading.complete){loadingCompleteAt||=now;}else loadingCompleteAt=0;
 if(!ready||(!allowPartialLaunch&&(!loading.complete||now-loadingCompleteAt<500)))return;
 localScenery?.startupVegetation(null);
 autoJoinPending=false;const epoch=launchEpoch;queueMicrotask(()=>{if(epoch===launchEpoch&&selectedStart)joinRide();});
}
$('start-available').onclick=()=>{if(voyage.pending?.error){$('ship-retry').click();return;}allowPartialLaunch=true;queueRideLaunch();};
$('retry-world-load').onclick=()=>{const launch=failedLaunch;if(launch)beginRide(launch.location,launch.spawn,launch.route,launch.quests);};
$('cancel-start').onclick=()=>{if(voyage.pending){recoverShipToDock();return;}returnToMenu();$('ride-loading').hidden=true;};
function report(message,error=false){status.textContent=message;status.classList.toggle('error',error);}
function ground(x,z,reference=rider.y-EYE_HEIGHT,drop){
  if(selectedStart?.mapId===DOLOMITES_ID){
    const wx=x+origin.x,wz=z+origin.z,cell=worldTile(wx,wz);
    const grid=tiles.get(cell.x+'/'+cell.y)?.data.grid;
    if(!grid)return null;
    const deck=bridgeAt(grid,wx,wz,reference);
    if(deck!=null)return deck;
    const terrain=gridHeight(grid,wx,wz);
    const hit=arch?.at(wx,wz,reference,terrain)??preview?.at(wx,wz);
    return hit?hit.height/METRES_PER_WORLD_UNIT:terrain;
  }
  let ground=null;for(const tile of tiles.values()){const h=heightAt(tile.data,x+origin.x,z+origin.z);if(h!==null){ground=h;break;}}
  if(selectedStart?.requiresCityFloor)return worldObjects?.heightAt(x,z,reference)??null;
  return worldObjects?.groundAt(x,z,reference,ground,drop)??ground;
}
function onLiveDeck(returnRow=false){
  if(!earthPosition)return false;
  const {x,y}=currentTile();
  const result=bridgeAt(tiles.get(x+'/'+y)?.data.grid,rider.x+origin.x,rider.z+origin.z,rider.y-EYE_HEIGHT,returnRow);return returnRow?result:result!=null;
}
function waterAt(x,z){let highest=null;for(const tile of tiles.values()){const surface=liquidAt(tile.data.liquids,x+origin.x,z+origin.z);if(surface&&(highest===null||surface.height>highest.height))highest=surface;}return highest;}
function freshwaterHeight(x,z){
  const water=waterAt(x,z);
  if(!water)return null;
  const kind=liquidKind(water.type);
  return kind==='lake'||kind==='river'?water.height:null;
}
function currentTile(){return worldTile(rider.x+origin.x,rider.z+origin.z);}
function disposeTile(tile){tile.data.grid?.releaseTile?.();tile.bridges?.dispose();tile.fade?.dispose();worldObjects?.invalidateDetail(true);worldObjects?.releaseTile(tile.file);liquidRenderer?.releaseTile(tile.liquidMeshes);tile.textureController?.abort();tile.surface?.dispose();scene.remove(tile.mesh);disposeTerrain(tile.mesh);}
// Imagery is entirely optional. Only one nearby terrain chunk upgrades at
// once (the source caps tile requests at three); no extra geometry work.
function updateTerrain(){
  if(!manifest||!selectedStart||gpuWorkStopped(renderer))return;
  if(worldObjects){
    worldObjects.streamRadius=worldStreamRadius(Math.min(2,drawDistanceRadius));
    worldObjects.groundAvailable=placementGroundAvailable;
  }
  tileIndex.ensure?.(currentTile(),drawDistanceRadius);
  refreshRelief?.();
  const wanted=localScenery?rideWindow(tileIndex,(rider.x+origin.x)*METRES_PER_WORLD_UNIT,(rider.z+origin.z)*METRES_PER_WORLD_UNIT,graphics.renderDistance)
    :streamWindows(tileIndex,currentTile(),drawDistanceRadius);
  const groundIds=new Set(wanted.ground.map(t=>t.x+'/'+t.y)),textureIds=new Set(wanted.textures.map(t=>t.x+'/'+t.y)),sceneryIds=new Set(wanted.scenery.map(t=>t.x+'/'+t.y));
  const wx=rider.x+origin.x,wz=rider.z+origin.z,vegetationRange=worldUnits(graphics.vegetation);
  for(const file of wanted.ground){
    const east=(32-file.x)*TILE_SIZE,north=(32-file.y)*TILE_SIZE;
    const dx=Math.max(east-TILE_SIZE-wx,wx-east,0),dz=Math.max(north-TILE_SIZE-wz,wz-north,0);
    if(dx*dx+dz*dz<=vegetationRange*vegetationRange){sceneryIds.add(file.x+'/'+file.y);textureIds.add(file.x+'/'+file.y);}
  }
  for(const[id,tile]of tiles)if(!groundIds.has(id)){horizon?.setTile(tile.data.grid,false);disposeTile(tile);tiles.delete(id);coast?.sea.invalidate();}
  for(const[id,controller]of pending)if(!groundIds.has(id)){controller.abort();pending.delete(id);}
  for(const id of failed.keys())if(!groundIds.has(id))failed.delete(id);
  if(navigation&&velocity>1){
    const lead=worldUnits(Math.min(240,velocity*12));
    const x=32-(wx-Math.sin(heading)*lead)/TILE_SIZE,z=32-(wz-Math.cos(heading)*lead)/TILE_SIZE;
    const rank=t=>t.x===Math.floor(32-wx/TILE_SIZE)&&t.y===Math.floor(32-wz/TILE_SIZE)?-1:
      (t.x+.5-x)**2+(t.y+.5-z)**2;
    wanted.ground.sort((a,b)=>rank(a)-rank(b));
  }
  const center=currentTile(),centerId=center.x+'/'+center.y;
  if(tilePacer&&!tiles.has(centerId))wanted.ground.sort((a,b)=>Number(b.x===center.x&&b.y===center.y)-Number(a.x===center.x&&a.y===center.y));
  tilePacer?.setStartup(!joined||!ready||holdWorldRendering({joined,autoJoinPending,joiningRide,hasStart:!!selectedStart}));
  const syncScenery=()=>localScenery?.sync(wanted.scenery,tiles,drawDistanceRadius,wanted.ground);
  // Alternate eligible scenery and terrain jobs, but always prioritize ground under the rider.
  const sceneryFirst=!!tilePacer&&tiles.has(centerId)&&tilePacer.lastKind==='terrain';
  if(sceneryFirst)syncScenery();
  // The control retains independent parallel geometry and texture slots.
  for(const file of wanted.ground){
    if(pending.size>=(tilePacer?1:2))break;
    const id=file.x+'/'+file.y;if(tiles.has(id)||pending.has(id)||(failed.get(id)||0)>performance.now())continue;
    const token=tilePacer?.tryStart('terrain',id,{urgent:id===centerId});if(tilePacer&&!token)break;
    void loadTile(file,token);
  }
  // Preserve the original prefetch/scenery order in the comparison control.
  if(!tilePacer&&!pending.size&&joined&&!preview&&graphics.loadDistance>graphics.renderDistance)
    tileIndex.preload?.(wx*METRES_PER_WORLD_UNIT,wz*METRES_PER_WORLD_UNIT,graphics.loadDistance);
  if(!sceneryFirst)syncScenery();
  if(tilePacer&&!pending.size&&!tilePacer.active&&joined&&!preview&&graphics.loadDistance>graphics.renderDistance)
    tileIndex.preload?.(wx*METRES_PER_WORLD_UNIT,wz*METRES_PER_WORLD_UNIT,graphics.loadDistance);
  let textureLoads=[...tiles.values()].filter(t=>t.textureLoading).length;
  // Keep texture requests nearest-first even after crossing into another tile.
  for(const file of wanted.ground){
    const id=file.x+'/'+file.y,tile=tiles.get(id);if(!tile)continue;
    if(file.mapId===DOLOMITES_ID)continue;
    const scenery=sceneryIds.has(id);
    if(!scenery){
      if(tile.sceneryActive){worldObjects?.releaseTile(tile.file);tile.sceneryActive=false;}
    }
    if(scenery&&!tile.sceneryActive&&sceneryGroundReady(tile.file,tileIndex,tiles,Boolean(groundTextures))&&worldObjects){
      worldObjects.addTile(tile.file);
      tile.sceneryActive=true;
    }
    if(!textureIds.has(id)){
      if(tile.surface||tile.textureLoading){tile.textureController?.abort();tile.textureController=null;tile.textureLoading=false;tile.surface?.dispose();tile.surface=null;setTerrainMaterial(tile.mesh,tile.fade.useFallback(material));}
      continue;
    }
    if(groundTextures&&tile.file.texture&&!tile.surface&&!tile.textureLoading&&textureLoads<(tilePacer?1:2)&&performance.now()>=(tile.textureRetryAt||0)){
      const token=tilePacer?.tryStart('texture',id,{urgent:id===centerId});if(tilePacer&&!token)continue;
      tile.textureController=new AbortController();textureLoads++;void loadGround(tile,tile.textureController.signal,token);
    }
  }
  checkReady();
}
function placementGroundAvailable(x,z){
  const {x:tileX,y:tileY}=worldTile(x,z);
  const tile=tiles.get(tileX+'/'+tileY);
  return Boolean(tile&&tile.fade.uniform.value>=1&&(!groundTextures||!tile.file.texture||tile.surface));
}
// Do not upload two completed street surfaces in one animation frame.
let streetUpload=Promise.resolve();
function nextStreetFrame(){
  streetUpload=streetUpload.then(()=>new Promise(resolve=>requestAnimationFrame(()=>resolve())));
  return streetUpload;
}
async function loadTile(t,streamToken){
  const id=`${t.x}/${t.y}`,controller=new AbortController(),epoch=generation;pending.set(id,controller);
  try{
    if(t.mapId===DOLOMITES_ID){
      const {data,segments,cover}=await loadDolomitesTerrain(t,{...origin},controller.signal,preview);
      if(controller.signal.aborted||epoch!==generation)return;
      if(t.live&&joined){
        await nextStreetFrame();
        if(controller.signal.aborted||epoch!==generation)return;
      }
      const fade=new TerrainFade(material,preview ? .12 : 1.5),surface=dolomitesRoadSurface(material,segments,data.grid,cover,dolomitesTextures);
      if(surface){
        surface.setEnabled(texturesEnabled);
        surface.material.wireframe=wireframe;
        fade.useSurface(surface.material);
      }
      // Swap backdrop cells and solid terrain together. Dithering here
      // would expose the sky through the newly cut hole.
      fade.update(fade.duration);
      const detailFade=new ChunkDetailFade(preview?0:10);
      if(surface?.detailVisibility)surface.detailVisibility.value=detailFade.uniform.value;
      const mesh=terrainMesh(data,surface?.material??fade.fallback);if(gpuEnabled)generateGpuTerrain(data,mesh,origin);
      const bridges=bridgeMeshes(data.grid,origin,dolomitesTextures,surface);
      // Complete dependent geometry before cutting the horizon or publishing
      // this tile; a failed liquid build must not leave overlapping meshes.
      let liquidMeshes;
      try{liquidMeshes=liquidRenderer?.createTile(data,fade.uniform)||[];}
      catch(error){bridges?.dispose();fade.dispose();surface?.dispose();disposeTerrain(mesh);throw error;}
      horizon?.setTile(data.grid);
      if(bridges){if(!preview)bridges.root.userData.renderRangeFade=renderRangeUniforms(dolomitesTextures);scene.add(bridges.root);}
      if(meshoptExperiment.enabled&&!preview){
        if(mesh.userData.singleTerrainMesh)meshoptExperiment.offer(mesh.geometry,'terrain');
        bridges?.root.traverse(part=>meshoptExperiment.offerMesh(part,'bridges and tunnels'));
      }
      failed.delete(id);scene.add(mesh);tiles.set(id,{data,segments,mesh,fade,detailFade,file:t,surface,bridges,liquidMeshes});coast?.sea.invalidate();checkReady();
      return;
    }
    const pack=activePack;
    const r=await fetchAsset(pack?.assetUrl(t.fileDataID)??`/api/terrain/${t.mapId??1}/${id}`,controller.signal);if(!r.ok){const text=await r.text();throw Error(`Tile ${id}: ${r.status} ${text.slice(0,120)}`);}
    const bytes=await r.arrayBuffer();downloaded+=bytes.byteLength;const data=await decodeAsset('terrain',[bytes,{...origin},pack?.environment?.liquidTypes],{signal:controller.signal,priority:10});
    if(controller.signal.aborted||epoch!==generation)return;
    pack?.validateTerrain(data,t);
    const fade=new TerrainFade(material),mesh=terrainMesh(data,fade.fallback),tile={data,mesh,fade,file:t,surface:null,textureError:false,liquidMeshes:liquidRenderer?.createTile(data,fade.uniform)||[]};failed.delete(id);scene.add(mesh);tiles.set(id,tile);checkReady();
  }catch(e){if(!controller.signal.aborted&&epoch===generation&&e.name!=='AbortError'){failed.set(id,performance.now()+5000);report('A terrain tile could not load.',true);if(!ready&&!joined){$('join-status').textContent='Terrain download failed.';if(autoJoinPending)$('loading-status').textContent='Terrain delayed. Retrying automatically...';}toast('Terrain download delayed. Retrying automatically.');console.error(e);}}
  finally{if(pending.get(id)===controller)pending.delete(id);tilePacer?.finish(streamToken);if(epoch===generation)updateTerrain();}
}
async function loadGround(tile,signal,streamToken){
  tile.textureLoading=true;try{
    const surface=await groundTextures.prepareTile(tile.file,tile.data,material,signal);
    if(signal.aborted||tiles.get(`${tile.file.x}/${tile.file.y}`)!==tile){surface.dispose();return;}
    tile.surface?.dispose();tile.surface=surface;worldObjects?.invalidateDetail();surface.setEnabled(texturesEnabled);surface.material.wireframe=wireframe;tile.fade.useSurface(surface.material);setTerrainMaterial(tile.mesh,surface.material);tile.textureError=false;
  }catch(e){if(e.name!=='AbortError'){tile.textureError=true;tile.textureRetryAt=performance.now()+15000;toast('Ground textures delayed. Retrying automatically.');console.error('Ground texture loading failed',e);}}finally{if(tile.textureController?.signal===signal)tile.textureLoading=false;tilePacer?.finish(streamToken);}
  checkReady();
}
function checkReady(){if(!selectedStart)return;
  if(voyage.pending){const state=voyage.pending;if(state.stage!=='deck')return;const target=state.target,h=worldObjects.staticHeightAt(rider.x,rider.z,target.port.quay[1]);
    if(h!==null&&Math.abs(h-target.port.quay[1])<worldUnits(.3)){rider.y=h+EYE_HEIGHT;ready=true;rideSession.rebase(rider.y);questRide?.suspend();voyage.finish(true);$('pedal-button').disabled=false;$('join-button').disabled=false;leftShip(target.port);}return;
  }
  if(!ready){const h=(selectedStart?.requiresCityFloor||selectedStart?.objectFloorAtSpawn)?(worldObjects?.heightAt(rider.x,rider.z,selectedStart.height)??null):ground(rider.x,rider.z);if(h!==null){rider.y=h+EYE_HEIGHT;ready=true;worldObjects?.alignMarker(h);$('join-button').disabled=false;$('join-status').textContent=selectedStart.area+' ready';$('pedal-button').disabled=!joined;if(joined){activate(false);toast('Hold W/↑: 200 W · release: coast · A/D or ←/→ steer · S/↓ reverse · Space jump · V camera',7500);}}}
  queueRideLaunch();
  const objectStatus=localScenery?.counts??worldObjects?.status,objectText=objectStatus?` · ${objectStatus.buildings} buildings · ${objectStatus.plants} plants${localScenery?` · ${objectStatus.native} streamed plants (${objectStatus.shrubs} shrubs${objectStatus.olives?`, ${objectStatus.olives} grove trees`:""})${objectStatus.rocks?` + ${objectStatus.rocks} rocks`:""}`:""}${objectStatus.detailed||objectStatus.pendingDetail?` | OSM detail ${objectStatus.detailed}/${objectStatus.detailed+objectStatus.pendingDetail} tiles${objectStatus.deferred?' ('+objectStatus.deferred+' retrying)':''}`:''}${objectStatus.loading?' · Loading objects…':''}${objectStatus.error?' · Some objects waiting for retry':''}`:'';
  const textured=[...tiles.values()].filter(t=>t.surface).length,textureError=[...tiles.values()].some(t=>t.textureError);
  if(ready&&!failed.size)report(textureError?'Terrain ready. Press T to retry missing ground textures.':`${activePack?.terrain.build??manifest.build} · ${tiles.size} tiles in RAM · ${textured}/${tiles.size} textured${pending.size?' · Streaming…':''}${objectText}`,textureError);
  if(!ready&&!failed.size){const message=(selectedStart?.requiresCityFloor||selectedStart?.objectFloorAtSpawn)?'Loading '+selectedStart.label+' streets…':'Fetching terrain…';report(`${activePack?.terrain.build??manifest.build} · ${message}${objectText}`);if(selectedStart?.requiresCityFloor||selectedStart?.objectFloorAtSpawn)$('join-status').textContent=message;}
}
let previousPilotUI;
function renderAutoPilot(){
  if(autoPilot.enabled&&autoPilot.route!==routes?.following)autoPilot.stop('Route changed');
  const available=joined&&ready&&!fly&&Boolean(routes?.following);
  const {enabled,status}=autoPilot;
  const message=!routes?.following?'Choose a route to use Auto pilot':!joined?'Start your ride to use Auto pilot':status;
  const last=previousPilotUI;
  if(last&&last.available===available&&last.enabled===enabled&&last.status===status&&last.message===message)return;
  const button=$('auto-pilot');
  if(last?.available!==available){button.parentElement.hidden=!available;button.disabled=!available;const mobile=$('mobile-ride-tour');mobile.hidden=!available;mobile.disabled=!available;}
  if(last?.enabled!==enabled){
    button.setAttribute('aria-pressed',String(enabled));
    sensorText('auto-pilot',enabled?'Stop Auto pilot':'Auto pilot');
  }
  if(last?.status!==status)button.title=status;
  if(last?.message!==message)sensorText('auto-pilot-status',message);
  previousPilotUI={available,enabled,status,message};
}
function stopAutoPilot(message='Auto pilot off'){if(autoPilot.enabled)autoPilot.stop(message);renderAutoPilot();}
function toggleAutoPilot(){
  if(autoPilot.enabled){stopAutoPilot();return;}
  if(!ready||!joined||fly||voyage.pending||worldObjects?.ships.passenger)return;
  if(!routes?.following){toast('Choose a route on the map before enabling Auto pilot.');return;}
  if(autoPilot.start(routes.following)&&!locked)activate(false,{focus:false});
  renderAutoPilot();
}
$('auto-pilot').onclick=toggleAutoPilot;
function toggleCamera(){chase=!chase;firstPersonApproach=firstPersonCameraDistance=0;lookYaw=0;pitch=-.08;}
// Menu focus and mouse capture are independent of riding/trainer engagement.
function releaseRideInput(){touchCamera.reset();controllers.release();keys.clear();releasePedal();dragLook=null;}
function openRideMenu(){chat?.close(true,false);releaseRideInput();if(captured)document.exitPointerLock();}
function updateTourButtons(){
  for(const id of ['vigo-tour','mobile-ride-tour']){
    const button=$(id);button.textContent=touring?'Pause tour':'Ride tour';button.setAttribute('aria-pressed',String(touring));
  }
}
function endTour(){if(touring&&realRideRecorder?.active)finishRealRide(autoPilot.status==='Route complete'?'Completed':'Stopped');touring=false;updateTourButtons();}
function toggleTour(){
  if(realRideEnabled&&!realRideAutoStarted)return;
  if(touring){pause();return;}
  if(!routes?.following||!joined||!ready||fly||voyage.pending||worldObjects?.ships.passenger)return;
  if(rideParams.has('view')){lookYaw=0;pitch=-.08;}
  areaAudio?.unlock();activate(false);touring=autoPilot.start(routes.following);
  if(touring&&realRideRecorder)realRideRecorder.start(performance.now());
  updateTourButtons();renderAutoPilot();
}
$('vigo-tour').onclick=toggleTour;
$('mobile-ride-tour').onclick=toggleTour;
function pause(){endTour();areaAudio?.silenceBike();questProgress.save();touchCamera.reset();questRide?.suspend();if(autoPilot.enabled)autoPilot.stop('Auto pilot paused');trainerControl.suspend();controllers.release();keys.clear();releasePedal();locked=false;dragLook=null;velocity=0;renderAutoPilot();}
function activate(isCaptured,{focus=true,keepView=false}={}){if(benchmarkEnabled||realRideEnabled&&!realRideAutoStarted)return;if(!joined||!ready||document.hidden||voyage.pending)return;if(preview&&!locked){if(!keepView){lookYaw=0;pitch=-.08;}preview.vista=null;}
  captured=isCaptured;locked=true;keys.clear();if(focus)canvas.focus();}
function dragFallback(){if(!locked)activate(false);if(parked)toast('Mouse capture unavailable. Click the scene to retry, or right-drag to look.');}
async function captureScoutMouse(){
  if(!parked||!ready||!joined||document.pointerLockElement===canvas)return;
  try{if(!canvas.requestPointerLock){dragFallback();return;}await canvas.requestPointerLock();}catch{dragFallback();}
}
function look(dx,dy){lookYaw-=dx*.002*sensitivity;pitch=THREE.MathUtils.clamp(pitch-dy*.002*sensitivity,-Math.PI/2+.02,Math.PI/2-.02);}
// The camera reuses the editor's movement and streaming origin. Save the
// cycling position separately so scouting never adds distance or elevation.
let parked=null;
function resetScout(){
  parked=null;
  $('scout-panel').hidden=true;
  $('fly-toggle').textContent='Fly mode (Shift+F)';
}
function setScout(enabled){
  if(editorMode||!ready||!joined||!localScenery){toast('Fly mode is available during an OSM ride.');return;}
  if(enabled===Boolean(parked)){toast(enabled?'Fly mode is already on.':'Fly mode is off.');return;}
  if(enabled&&(voyage.pending||worldObjects?.ships.passenger||bikeFlight.active||standingTransport)){
    toast('Stop on solid ground before flying.');return;
  }
  if(!$('power-panel').hidden)closePowerMeter();
  if(!enabled&&document.pointerLockElement===canvas)document.exitPointerLock();
  pause();rideTelemetry.markBreak();cameraCollision.reset();bikeCameraRig.reset();
  if(enabled){
    parked={position:rider.clone(),heading,lookYaw,pitch,chase,areaId:currentAreaId};
    fly=true;segments?.cancel();rider.y+=worldUnits(12);pitch=-.28;
    $('scout-panel').hidden=false;
    $('fly-toggle').textContent='Return to bike (Shift+F)';
  }else{
    rider.copy(parked.position);
    ({heading,lookYaw,pitch,chase}=parked);
    fly=false;resetScout();
    rideSession.rebase(rider.y);
    toast('Back at your bike.');
  }
  currentSpeed=0;streamedCenter='';sunShadows?.invalidate();updateTerrain();
  activate(enabled&&document.pointerLockElement===canvas,{keepView:true});
  if(enabled&&!matchMedia('(pointer:coarse)').matches)captureScoutMouse();
}
$('fly-toggle').onclick=()=>setScout(!parked);
$('return-bike').onclick=()=>setScout(false);
function setFly(value){
  if(!editorMode||!ready||!joined)return;stopAutoPilot();routes?.stopForReset();velocity=0;bikeFlight.reset();keys.clear();releasePedal();fly=value;
  if(!fly){const landing=courseEditor?.landing(rider),h=landing?.y??ground(rider.x,rider.z);if(h!==null){rider.y=h+EYE_HEIGHT;heading+=lookYaw;lookYaw=0;pitch=-.08;}else{fly=true;toast('No loaded, rideable ground below. Fly over a street before returning.');}}
  if(fly&&captured)document.exitPointerLock();activate(false);document.body.classList.toggle('editing',fly);$('edit-course').textContent='Choose location';courseEditor?.setEnabled(fly);rideSession.rebase(rider.y);
}
function terrainAvailable(x,z){const t=worldTile(x+origin.x,z+origin.z);return tiles.has(t.x+'/'+t.y);}
function advanceFlight(dt){
  if(bikeFlight.elapsed>20&&lastSolidGround){rider.copy(lastSolidGround);const lift=lastSolidLift&&worldObjects?.transports?.states.get(lastSolidLift.id);if(lift)rider.y=lift.matrix.elements[13]+lastSolidLift.offset;bikeFlight.reset();velocity=0;rideSession.rebase(rider.y);cameraCollision.reset();toast('Returned to the last solid ground.');return true;}
  const distance=Math.max(bikeFlight.horizontalSpeed,Math.abs(bikeFlight.vy)+9.81*dt)*dt;
  const steps=Math.max(1,Math.ceil(distance/.2)),stepTime=dt/steps;
  for(let i=0;i<steps&&bikeFlight.active;i++){
    const old=rider.y-EYE_HEIGHT,step=bikeFlight.step(stepTime),y=old+worldUnits(step.dy);
    let x=rider.x+worldUnits(step.dx),z=rider.z+worldUnits(step.dz);
    const drop=Math.max(worldUnits(3.82),old-y+worldUnits(1)),h=ground(x,z,old,drop);
    const motion=h!==null?worldObjects?.transportMotionAt?.(x,z,h):null;
    const risingContact=crossesLandingSurface(old,y,h,bikeFlight.vy,motion?.verticalSpeed||0,motion?.dy||0,worldUnits(.02));
    const blocked=!insideLocation(selectedStart,x+origin.x,z+origin.z)||(h===null&&!terrainAvailable(x,z))||
      (h!==null&&h>Math.max(old,y)+worldUnits(.03)&&!risingContact)||worldObjects?.blocked(rider.x,old,rider.z,x,y,z);
    if(blocked){x=rider.x;z=rider.z;bikeFlight.hitWall();}
    const floor=blocked?ground(x,z,old,drop):h;
    const contact=blocked&&floor!==null?worldObjects?.transportMotionAt?.(x,z,floor):motion;
    if(crossesLandingSurface(old,y,floor,bikeFlight.vy,contact?.verticalSpeed||0,contact?.dy||0,worldUnits(.02))){rider.set(x,floor+EYE_HEIGHT,z);velocity=bikeFlight.land(heading);standingTransport=contact||null;break;}
    rider.set(x,y+EYE_HEIGHT,z);
  }
}
function move(dt){
  rideTurnRate=0;coordinatedLean=null;
  if(rideBalanceGeneration!==generation){rideBalanceGeneration=generation;rideBalance={};}
  if(!locked||!ready||!joined){rideSteer=0;rideBalance={};return 0;}
  if(worldObjects?.ships.passenger&&!worldObjects.ships.states.get(worldObjects.ships.passenger.id).frame.docked)return 0;
  if(fly){rideBalance={};const step=flyStep(heading+lookYaw,pitch,Number(held('KeyW'))-Number(held('KeyS')),Number(held('KeyD'))-Number(held('KeyA')),Number(keys.has('KeyE'))-Number(keys.has('KeyQ')),dt,parked?(sprinting()?115:30):(sprinting()?54:18)),dx=worldUnits(step.dx),dz=worldUnits(step.dz);if(insideLocation(selectedStart,rider.x+dx+origin.x,rider.z+dz+origin.z)){rider.x+=dx;rider.z+=dz;}rider.y+=worldUnits(step.dy);return Math.hypot(step.dx,step.dy,step.dz)/Math.max(dt,.0001);}
  if(localScenery&&!terrainAvailable(rider.x,rider.z))return 0;
  if(autoPilot.enabled&&Math.abs(manualSteeringInput())>.05)stopAutoPilot('Manual control');
  if(touring&&!autoPilot.enabled){if(autoPilot.status==='Route complete'){pause();return 0;}endTour();velocity=0;}
  const startX=rider.x,startY=rider.y,startZ=rider.z;let airborne=bikeFlight.active,movementBlocked=false,speed=velocity;
  if(bikeFlight.active){rideBalance={};if(advanceFlight(dt))return 0;}
  else{
    lastSolidGround=rider.clone();const lift=standingTransport&&worldObjects?.transports?.states.get(standingTransport.id);lastSolidLift=lift?{id:standingTransport.id,offset:rider.y-lift.matrix.elements[13]}:null;
    const grade=rideGradient.effective??0,currentWater=waterAt(rider.x,rider.z),currentDepth=currentWater?(currentWater.height-rider.y+EYE_HEIGHT)*METRES_PER_WORLD_UNIT:0;
    velocity=waterLimitedSpeed(velocity,currentDepth);
    const deckRow=onLiveDeck(true),roadStructure=deckRow||arch?.at(rider.x+origin.x,rider.z+origin.z,rider.y-EYE_HEIGHT)||preview?.at(rider.x+origin.x,rider.z+origin.z)||worldObjects?.roadAt(rider.x,rider.z,rider.y-EYE_HEIGHT);let target=deckRow?osmSurfaceResistance(roadTexture(deckRow.surface??(deckRow[5]?'gravel':'road'),deckRow.attrs,deckRow.roadClass),deckRow.surface,deckRow.roughness):roadStructure?ROAD_CRR:OFFROAD_CRR;
    if(!roadStructure)for(const tile of tiles.values()){const value=tile.surface?.rollingAt(rider.x+origin.x,rider.z+origin.z);if(value!==null&&value!==undefined){target=value;break;}}
    const smoothing=1-Math.exp(-dt/.8);
    offroad+=(surfaceFraction(target)-offroad)*smoothing;
    const osmRide=!!earthPosition;
    rollingResistance=osmRide?rollingResistance+(target-rollingResistance)*smoothing:trainerSurfaceResistance(velocity,grade,offroad,physicsSettings);
    const controls=pilotControls(autoPilot.enabled,braking(),reversing());
    const input={forward:pedalling(),reverse:controls.reverse,braking:controls.braking,boost:sprinting(),settings:{...physicsSettings,crr:osmRide?rollingResistance:ROAD_CRR},power:powerMeter.selected?powerMeter.sample().power:manualDrivePower()};
    const next=touring&&!controls.braking?Math.min(autoPilot.tourSpeed(),velocity+dt*1.6):osmRide?controlledSpeed(velocity,dt,grade,input):surfaceControlledSpeed(velocity,dt,grade,input,offroad);
    speed=waterLimitedSpeed((velocity+next)/2,currentDepth);velocity=waterLimitedSpeed(next,currentDepth);
    const horizontalSpeed=speed/Math.hypot(1,Math.tan((incline||0)*Math.PI/180));
    if(autoPilot.enabled){
      const position={x:(rider.x+origin.x)*METRES_PER_WORLD_UNIT,z:(rider.z+origin.z)*METRES_PER_WORLD_UNIT};
      const lookup=localScenery&&!preview?(p,d)=>routeRoad(tiles,p,d,(rider.y-EYE_HEIGHT)*METRES_PER_WORLD_UNIT):null;
      autoPilot.tick(position,heading,horizontalSpeed,lookup);
    }
    // Apply the steering response before the motion and use the exact same
    // value for the front fork, lean, and multiplayer replicas.
    const guided=autoPilot.enabled; // Ride Tour uses the same Auto Pilot controller.
    const control=advanceRideSteering(rideBalance,rideSteer,steeringInput(),horizontalSpeed,dt,
      {guided,mount:Boolean(selectedHorse()),grip:guided?corneringGrip(target):.66});
    rideSteer=control.steering;coordinatedLean=control.lean;
    const wheelbase=undefined,rearOffset=selectedHorse()?0:undefined;
    const full=rideStep(heading,1,rideSteer,dt,horizontalSpeed,wheelbase,rearOffset);
    const steps=Math.max(1,Math.ceil(Math.hypot(worldUnits(full.dx),worldUnits(full.dz))/.3));
    for(let i=0;i<steps;i++){
      const subDt=dt/steps,old=rider.y-EYE_HEIGHT;
      let step=rideStep(heading,1,rideSteer,subDt,horizontalSpeed,wheelbase,rearOffset);
      let x=rider.x+worldUnits(step.dx),z=rider.z+worldUnits(step.dz),h=ground(x,z,old);
      if(!insideLocation(selectedStart,x+origin.x,z+origin.z)){if(!boundaryBlocked)toast('Stormwind Crit city boundary');boundaryBlocked=true;movementBlocked=true;break;}boundaryBlocked=false;
      if(h===null&&!terrainAvailable(x,z)){movementBlocked=true;break;}
      const water=waterAt(x,z),depth=h!==null&&water?(water.height-h)*METRES_PER_WORLD_UNIT:0,limited=waterLimitedSpeed(speed,depth),fraction=speed?Math.abs(limited/speed):1;
      if(fraction<1){velocity=waterLimitedSpeed(velocity,depth);step=rideStep(heading,1,rideSteer,subDt*fraction,horizontalSpeed,wheelbase,rearOffset);x=rider.x+worldUnits(step.dx);z=rider.z+worldUnits(step.dz);h=ground(x,z,old);}
      if(h===null||(!(course&&touring)&&old-h>worldUnits(.15))){
        bikeFlight.fall({vx:step.dx/Math.max(subDt,.0001),vz:step.dz/Math.max(subDt,.0001),vy:horizontalSpeed*Math.tan((incline||0)*Math.PI/180)+(standingTransport?.verticalSpeed||0)});
        airborne=true;advanceFlight(dt*(steps-i)/steps);break;
      }
      const before=preview?.at(rider.x+origin.x,rider.z+origin.z);
      const barrier=before&&before.type!=='road'&&(preview.at(x+origin.x,z+origin.z)?.distance??Infinity)>3.52;
      if(!barrier&&!worldObjects?.blocked(rider.x,old,rider.z,x,h,z)&&((course&&touring)||canRideRise(h-old,Math.hypot(x-rider.x,z-rider.z)))){rider.set(x,h+EYE_HEIGHT,z);heading=step.heading;rideTurnRate=step.turnRate;}else{movementBlocked=true;break;}
    }
  }
  if(bikeFlight.active)velocity=-Math.sin(heading)*bikeFlight.vx-Math.cos(heading)*bikeFlight.vz;
  const before=rideSession.distance,flat=Math.hypot(rider.x-startX,rider.z-startZ);
  if(worldObjects?.ships.passenger){rideSession.rebase(rider.y);}
  else if(airborne){rideSession.moveAir({x:startX,y:startY,z:startZ},rider);}
  else rideSession.move({x:startX,y:startY,z:startZ},rider,rideGradient.multiplier);
  if(!touring&&!worldObjects?.ships.passenger&&!editorMode&&!document.hidden&&flat>1e-6){const award=questProgress.awardRiding(rideSession.distance-before,airborne?0:(rider.y-startY)/flat);if(award){questUi.renderAward(award,{showGain:false});celebrateLevel(award);}}
  if(movementBlocked)velocity=0;if(airborne||movementBlocked){rideTurnRate=0;coordinatedLean=null;rideBalance={};}autoPilot.noteMovement(!braking()&&!reversing()&&movementBlocked&&flat<worldUnits(.02),dt);
  return flat*METRES_PER_WORLD_UNIT*(airborne?1:Math.hypot(1,Math.tan((incline||0)*Math.PI/180)))*(Math.sign(bikeFlight.active?velocity:speed)||1)/Math.max(dt,.0001);
}
const bikeCameraRig=new BikeCameraRig(),cameraGround=new THREE.Vector3();
let chaseZoom=1,chaseDistance=1,firstPersonApproach=0,firstPersonCameraDistance=0;
const touchCamera=new CameraTouchGesture();
function scrollCamera(delta){
  if(!chase&&!selectedHorse()&&(delta<0||firstPersonApproach>0)){
    firstPersonApproach=scrollFirstPersonCamera(firstPersonApproach,delta);
    return;
  }
  const next=scrollRideCamera(chase,chaseZoom,delta);
  if(next.chase!==chase){lookYaw=0;pitch=-.08;if(next.chase)chaseDistance=next.zoom;}
  chase=next.chase;chaseZoom=next.zoom;
}
const cameraCollision=new CameraCollision(),chaseTarget=new THREE.Vector3(),cameraPivot=new THREE.Vector3();
canvas.addEventListener('wheel',event=>{
  if(!joined||!ready||fly||event.ctrlKey)return;
  event.preventDefault();
  const delta=event.deltaY*(event.deltaMode===1?16:event.deltaMode===2?innerHeight:1);
  scrollCamera(delta);
},{passive:false});
function updateCamera(mount,dt){
  if(benchmarkEnabled&&stagePose&&ready&&joined){
    camera.up.set(0,1,0);camera.position.copy(rider);camera.rotation.set(stagePose.pitch,stagePose.heading+stagePose.yaw,0,'YXZ');return;
  }
  if(preview?.vista&&joined&&!locked){preview.vista(camera);return;}
  const yaw=heading+lookYaw,follow=ready&&!fly&&graphics.cameraIncline;
  const root=mount?.root||bicycle?.root;
  const bikePitch=follow?(root?.visible?root.rotation.x*180/Math.PI:incline):null;
  bikeCameraRig.update(bikePitch,heading,follow?(root?.rotation.z||0):0,dt);
  cameraGround.set(rider.x,rider.y-EYE_HEIGHT,rider.z);
  bikeCameraRig.point(cameraPivot,cameraGround,0,EYE_HEIGHT-worldUnits(.35),0);
  if(chase&&!fly){
    chaseDistance=THREE.MathUtils.damp(chaseDistance,chaseZoom,12,dt);
    const distance=worldUnits((mount?4.5:2.2)*chaseDistance);
    const baseHeight=mount?3.1-Math.sin(pitch)*2:1.8-Math.sin(pitch)*1.5;
    const height=worldUnits(Math.max(.35,baseHeight+(chaseDistance-1)*(mount?.9:.65)));
    bikeCameraRig.chase(camera,chaseTarget,cameraGround,{targetHeight:mount?worldUnits(1.8):1.3,height,distance,lookYaw});
    if(ready){cameraCollision.position(camera,cameraPivot,tiles,origin,worldObjects,dt);if(camera.position.distanceToSquared(chaseTarget)>1e-6)camera.lookAt(chaseTarget);}
  }else{
    if(fly){camera.up.set(0,1,0);camera.position.copy(rider);camera.rotation.set(pitch,yaw,0,'YXZ');}
    else{
      firstPersonCameraDistance=THREE.MathUtils.damp(firstPersonCameraDistance,firstPersonApproach,12,dt);
      const approach=mount?0:firstPersonCameraDistance;
      const showingComputer=bicycle?.computer?.root.visible;
      const cameraPitch=showingComputer?Math.max(-Math.PI/2+.02,pitch-(dolomitesTextures ? .015 : .31)*(1-approach)):pitch;
      bikeCameraRig.firstPerson(camera,cameraGround,{
        eyeHeight:mount?EYE_HEIGHT:1.35-.32*approach,
        back:mount?worldUnits(.22):.22-(showingComputer ? .49 : .30)*approach,
        pitch:cameraPitch,lookYaw,
      });
      if(mount?.root.visible)mount.positionFirstPersonCamera(camera.position,heading);
    }
    if(ready&&!fly)cameraCollision.position(camera,cameraPivot,tiles,origin,worldObjects,dt,true);
    cameraCollision.reset();
  }
}
let bikeAudioSurface={dirt:1},bikeSurfaceAt=-Infinity;
function updateBikeSound(now){
  const active=joined&&ready&&locked&&!fly&&!selectedHorse()&&!worldObjects?.ships.passenger&&!voyage.pending&&!document.hidden;
  const grounded=!bikeFlight.active;
  if(active&&grounded&&now-bikeSurfaceAt>=100){
    bikeSurfaceAt=now;const floor=rider.y-EYE_HEIGHT,water=waterAt(rider.x,rider.z),structure=onLiveDeck()||preview?.at(rider.x+origin.x,rider.z+origin.z)?'road':worldObjects?.surfaceAt(rider.x,rider.z,floor);
    bikeAudioSurface=null;
    if(water&&(water.height-floor)*METRES_PER_WORLD_UNIT>.04)bikeAudioSurface={water:1};
    else if(structure)bikeAudioSurface={[structure]:1};
    else for(const tile of tiles.values()){const surface=tile.surface?.rollingAt?.soundAt?.(rider.x+origin.x,rider.z+origin.z);if(surface){bikeAudioSurface=surface;break;}}
    bikeAudioSurface??={dirt:1};
  }
  areaAudio?.updateBike({active,grounded,speed:currentSpeed,surface:bikeAudioSurface,pedalling:pedalling()&&!reversing()&&!braking(),cadence:riderCadence()??drivetrain.cadence(Math.max(0,currentSpeed)),gear:drivetrain.gear.label,chainring:drivetrain.gear.front});
}
function updateRiderModel(dt){
  const mount=selectedHorse(),visible=ready&&!fly;
  const steer=rideSteer,pedals=locked&&pedalling()&&!reversing()&&!braking();
  bicycle?.update(rider,heading,incline,steer,currentSpeed,dt,visible&&!mount,EYE_HEIGHT,pedals,chase,riderCadence(),sunShadows?.enabled,rideTurnRate,graphics.bikeLean&&autoPilot.enabled,coordinatedLean);
  horse?.update(rider,heading,incline,steer,currentSpeed,dt,visible&&Boolean(mount),EYE_HEIGHT,false,chase);
  const computer=bicycle?.computer;
  const computerVisible=Boolean(graphics.cyclingComputer&&computer&&joined&&bicycle.root.visible&&!chase&&!worldObjects?.ships.passenger&&!voyage.pending);
  if(computer&&computer.root.visible!==computerVisible){
    computer.root.visible=computerVisible;
    if(computerVisible)computerTime=-Infinity;
  }
  document.body.classList.toggle('first-person-view',joined&&visible&&!chase);
  document.body.classList.toggle('cycling-computer-active',computerVisible);
  $('computer-map').hidden=!joined;
  updateCamera(mount,dt);
}
function renderOnlineRiders(){
  if(!joined)return;$('online-rider-panel').hidden=false;const self=multiplayer?.id||'local',rows=[...(multiplayer?.onlineRiders||[])];
  if(!rows.some(r=>r.id===self))rows.unshift({id:self,name:multiplayer?.name||$('rider-name').value,map:selectedStart?.mapId,areaId:currentAreaId});
  riderColors.sync(rows.map(r=>r.id));const display=rows.map(r=>({id:r.id,name:r.name,area:riderAreaName(r.areaId,r.map,(r.map===selectedStart?.mapId&&activePack)?activePack.areas:areaAudio?.manifest?.areas,r.id===self?currentAreaLabel:r.room==='stormwind-crit'?'Stormwind Crit':''),color:riderColors.get(r.id)}));
  const signature=JSON.stringify(display);if(signature===rosterSignature)return;rosterSignature=signature;
  $('online-riders').replaceChildren(...display.map(r=>{const row=document.createElement('li'),swatch=document.createElement('span'),name=document.createElement('span'),area=document.createElement('span');swatch.className='rider-swatch';swatch.style.background=r.color;name.className='rider-name';name.textContent=r.name;name.style.color=r.color;area.className='rider-area';area.textContent=r.area;row.title=r.name+' · '+r.area;row.append(swatch,name,area);return row;}));
}
const computerZoomLevels=[500,350,240,150,90];
let computerZoom=2,computerTime=-Infinity;
const computerRay=new THREE.Raycaster(),computerPointer=new THREE.Vector2();

function useComputerKey(key){
  const computer=bicycle?.computer;
  if(!computer?.root.visible||!rideControlsAvailable())return false;
  if(key===1)computer.toggle();
  else if(computer.page==='map'){
    computerZoom=THREE.MathUtils.clamp(computerZoom+(key===0?1:-1),0,computerZoomLevels.length-1);
  }
  computerTime=-Infinity;
  return true;
}

$('computer-map').onclick=()=>routePlanner.open();

function updateCyclingComputer(now){
  const computer=bicycle?.computer;
  if(!computer?.root.visible||now-computerTime<150)return;
  computerTime=now;
  let map;
  if(computer.page==='map'){
    const x=rider.x+origin.x,z=rider.z+origin.z,mid=currentTile();
    const radius=computerZoomLevels[computerZoom];
    const scale=260*METRES_PER_WORLD_UNIT/radius;
    if(!navigation)minimapTiles?.update(mid,x,z,radius);
    const renderedTiles=navigation?[]:visibleMinimapTiles(minimapTiles?.index??tileIndex,mid,x,z,radius).map(tile=>({
      ...minimapTileRect(tile,x,z,scale*TILE_SIZE),
      image:minimapTiles?.entries.get(tile.x+'/'+tile.y)?.image,
    }));
    const quest=questMapRoute(questRide?.mapRoute,selectedStart.mapId);
    const following=routes?.following;
    map={x,z,heading,scale,tiles:renderedTiles,navigation,network:minimapNetwork,peers:(multiplayer?.mapRiders||[]).map(r=>({...r,color:riderColors.get(r.id)})),
      points:quest?.points??(following?.mapId===selectedStart.mapId?following.points:null)};
  }
  const telemetry=telemetryState();
  computer.draw({map,speed:(locked?telemetry.speed:0)*3.6,power:telemetry.power,
    heartRate:telemetry.heartRate,cadence:powerMeter.selected?telemetry.cadence:riderCadence(),
    grade:rideGradient.effective===null?null:rideGradient.effective*100,
    gain:rideSession.gain,distance:rideSession.distance/1000,elapsed:durationText(rideSession.elapsed(now)),
    ftp:training.ftp,maxHeartRate:training.maxHeartRate});
}

function drawMap(){const canvas=$('minimap'),w=210,h=174,dpr=Math.min(2,Math.max(1,window.devicePixelRatio||1));const cw=Math.round(w*dpr),ch=Math.round(h*dpr);if(canvas.width!==cw||canvas.height!==ch){canvas.width=cw;canvas.height=ch;}const c=canvas.getContext('2d');c.setTransform(cw/w,0,0,ch/h,0,0);c.clearRect(0,0,w,h);if(!selectedStart){$('tile-coordinate').textContent='—';return;}const mapHeading=fly?heading+lookYaw:heading;const mid=currentTile(),scale=minimapScale(mapRadius),worldX=rider.x+origin.x,worldZ=rider.z+origin.z;
  if(!navigation)minimapTiles?.update(mid,worldX,worldZ,mapRadius);
  c.save();c.translate(w/2,h/2);c.beginPath();c.arc(0,0,70,0,Math.PI*2);c.clip();c.fillStyle='#19332d';c.fillRect(-70,-70,140,140);c.rotate(mapHeading-Math.PI);
  if(navigation)navigation.draw(c,worldX,worldZ,scale/TILE_SIZE,70);
  else for(const t of visibleMinimapTiles(minimapTiles?.index.size?minimapTiles.index:tileIndex,mid,worldX,worldZ,mapRadius)){const id=`${t.x}/${t.y}`,{x,y,size}=minimapTileRect(t,worldX,worldZ,scale),image=minimapTiles?.entries.get(id)?.image;
    if(image)c.drawImage(image,x,y,size+.1,size+.1);else{c.fillStyle=tiles.has(id)?'#c49c6a50':pending.has(id)?'#a5b58d35':'#a5b58d08';c.strokeStyle=tiles.has(id)?'#cfb68e80':'#a5b58d25';c.fillRect(x+1,y+1,scale-2,scale-2);c.strokeRect(x+1,y+1,scale-2,scale-2);}
    const surface=tiles.get(id)?.surface,roads=surface?.image,pad=surface?.border??0;
    if(roads)c.drawImage(roads,pad,pad,roads.width-2*pad,roads.height-2*pad,x,y,size+.1,size+.1);
    if(failed.has(id)&&!image){c.strokeStyle='#e5a18b';c.beginPath();c.moveTo(x+9,y+9);c.lineTo(x+20,y+20);c.stroke();}}
  const networkScale=scale/TILE_SIZE;
  drawNetwork(c,minimapNetwork,worldX,worldZ,networkScale);
  drawTimeTrials(c,segments?.definitions,selectedStart.mapId,
    ([x,,z])=>[(worldX-x)*networkScale,(worldZ-z)*networkScale],
    {width:2,radius:70,rotation:mapHeading-Math.PI});
  if(!routes?.following)raceCourse?.draw(c,worldX,worldZ,scale/TILE_SIZE);
  if(!questRide?.mapRoute)routes?.draw(c,worldX,worldZ,scale/TILE_SIZE,mapRadius/METRES_PER_WORLD_UNIT);
  if(joined&&!worldObjects?.ships.passenger&&!fly)for(const points of rideRoute.traceParts(selectedStart.mapId))drawSessionTrace(c,points,worldX,worldZ,networkScale,{live:points===rideRoute.draft?.points&&!rideRoute.needsNewLeg});
  if(selectedStart)drawShipStops(c,selectedStart.mapId,p=>[(worldX-p[0])*networkScale,(worldZ-p[2])*networkScale],{labels:false,ships:worldObjects?.ships});
  drawQuestRoute(c,questMapRoute(questRide?.mapRoute,selectedStart?.mapId),p=>[(worldX-p[0])*networkScale,(worldZ-p[2])*networkScale]);
  c.restore();c.save();c.translate(w/2,h/2);c.font='600 12px system-ui,sans-serif';c.textAlign='center';c.textBaseline='middle';
  const peers=multiplayer?.mapRiders||[];for(const remote of peers){const p=mapPoint(remote.x,remote.z,worldX,worldZ,mapHeading,scale/TILE_SIZE),marker=riderMapMarker(p),color=riderColors.get(remote.id);
    c.save();c.translate(marker.x,marker.y);c.fillStyle=color;c.strokeStyle='#071613';c.lineWidth=1.8;c.beginPath();
    if(marker.edge){c.rotate(marker.angle+Math.PI/2);c.moveTo(0,-7);c.lineTo(5,5);c.lineTo(0,2);c.lineTo(-5,5);c.closePath();}else c.arc(0,0,4.5,0,Math.PI*2);c.fill();c.stroke();c.restore();
    if(marker.edge){const metres=Math.hypot(remote.x-worldX,remote.z-worldZ)*METRES_PER_WORLD_UNIT,label=riderDistance(metres),x=Math.max(-48,Math.min(48,marker.x*.68)),y=marker.y*.68;c.font='600 10px system-ui';c.lineWidth=3;c.strokeStyle='#071613';c.strokeText(label,x,y);c.fillStyle=color;c.fillText(label,x,y);}
  }
  const questObjective=questMapRoute(questRide?.mapRoute,selectedStart?.mapId)?.objective;const target=questObjective?[0,...questObjective.point]:routes?.progress?.target||routes?.following?.points[0];if(target){const p=mapPoint(target[1],target[3],worldX,worldZ,heading,scale/TILE_SIZE),d=Math.hypot(p.x,p.y);if(d>60){c.save();c.translate(p.x*60/d,p.y*60/d);c.rotate(Math.atan2(p.y,p.x)+Math.PI/2);c.beginPath();c.moveTo(0,-6);c.lineTo(4,4);c.lineTo(0,2);c.lineTo(-4,4);c.closePath();c.fillStyle='#ffdc72';c.strokeStyle='#10231a';c.lineWidth=2;c.fill();c.stroke();c.restore();}}
  c.strokeStyle='#cfb68e50';c.lineWidth=1;c.beginPath();c.arc(0,0,70,0,Math.PI*2);c.stroke();c.font='700 12px system-ui,sans-serif';
  for(const p of compassPoints(mapHeading,79)){c.strokeStyle='#10231f';c.lineWidth=3;c.strokeText(p.name,p.x,p.y);c.fillStyle=p.name==='N'?'#f1b38e':'#d6ddc9';c.fillText(p.name,p.x,p.y);}
  drawPlayerArrow(c,0,0,riderColors.get(multiplayer?.id||'local'));c.restore();
  $('tile-coordinate').textContent=`${mid.x} : ${mid.y}`;
}
// Some window configurations deliver a single animation callback per second
// even while the document is visible. Keep a single timer for those gaps.
let frameFallback=0;
function frame(now){
  requestAnimationFrame(frame);
  clearTimeout(frameFallback);
  if(dolomitesTextures&&!document.hidden)frameFallback=setTimeout(recoverDolomitesFrame,120);
  drawFrame(Math.max(now,last));
}
function recoverDolomitesFrame(){
  if(!dolomitesTextures||document.hidden)return;
  frameFallback=setTimeout(recoverDolomitesFrame,Math.max(14,Math.floor(frameLimiter.interval*.5)));
  drawFrame(performance.now());
}
function applyBenchmarkPose(){
  if(!benchmarkEnabled||!stageRoute||!joined||!ready)return false;
  const pose=benchmarkPose(stageRoute,stageRun.frameCount);
  const x=pose.x-origin.x,z=pose.z-origin.z,height=ground(x,z,pose.y);
  if(!Number.isFinite(height)){renderer.wowbikeGpuFault='Benchmark ground missing at '+pose.s.toFixed(1)+' m';return false;}
  stagePose=pose;rider.set(x,height+EYE_HEIGHT,z);heading=pose.heading;lookYaw=pose.yaw;pitch=pose.pitch;chase=false;fly=false;locked=false;velocity=stageRun.sampleStart===null?0:pose.speed;return true;
}
function drawFrame(now){
  if(stageActive&&(stageRun?.result||stageRun?.pending||stageRun?.routeComplete||gpuWorkStopped(renderer)))return;
  if(gpuEnabled&&renderer?.wowbikeGpuFault){if(!renderer.wowbikeGpuPaused){renderer.wowbikeGpuPaused=true;pause();}return;}
  if(!renderer||!frameLimiter.shouldRun(now))return;const pacingFrameStart=tilePacer?performance.now():0;assetFadeClock.value=now/1000;rideProfiler.begin();const dt=Math.min((now-last)/1000,.1);last=now;const replaying=applyBenchmarkPose();renderAutoPilot();standingTransport=worldObjects?.transports?.update(worldObjects.models,rider,{map:selectedStart?.mapId,eyeHeight:EYE_HEIGHT,grounded:ready&&!fly&&!bikeFlight.active,time:multiplayer?.serverNow()??Date.now()})||null;updateShipFrame(now);if(standingTransport?.dy)rideSession.rebase(rider.y);const terrainIncline=ready&&!fly?supportedInclineAt(ground,rider.x,rider.z,heading):null;if(!bikeFlight.active&&terrainIncline!==null){groundIncline=terrainIncline;rideGradient.update(Math.tan(terrainIncline*Math.PI/180),dt);}currentSpeed=replaying?velocity:(move(dt)||0);updateBikeSound(now);rideProfiler.mark('physics');const sensor=powerMeter.sample(),trainerActive=locked&&ready&&joined&&!worldObjects?.ships.passenger&&!fly&&!bikeFlight.active&&!document.hidden&&!braking()&&!reversing()&&sensor.fresh;trainerControl.tick(rideGradient.effective,trainerActive,rollingResistance,drivetrain.load(sensor.cadence,rideGradient.effective,{crr:rollingResistance,limit:trainerControl.limit}));routes?.update(now);if(joined&&!editorMode&&!benchmarkEnabled){rideTelemetry.update(now,telemetryState());if(ready&&!worldObjects?.ships.passenger&&!fly&&!document.hidden){segments?.poll(now);segments?.update(now,segmentState());}if(!fly&&!document.hidden&&!worldObjects?.ships.passenger&&!voyage.pending)rideRoute.sample(now,routes.options.getState());}if(ready&&!fly&&!bikeFlight.active){const nextIncline=supportedInclineAt(ground,rider.x,rider.z,heading);if(nextIncline!==null)groundIncline=nextIncline;}incline=ready&&!fly?(bikeFlight.active?bikeFlight.pitch:groundIncline):null;rideProfiler.mark('ride services');worldObjects?.update(rider,dt,localScenery);rideProfiler.mark('scenery');updateRiderModel(dt);skybox?.update(dt);multiplayer?.update(dt,camera,chase);ambientNpcs?.update(now,joined&&ready&&!fly&&!selectedStart?.terrainOnly,rider,camera,worldTime,useSharedClock()||graphics.dayNightCycle,{heading,speed:velocity,groundY:rider.y-EYE_HEIGHT});discoverRoadQuest(now);questRide?.update(joined&&ready&&!worldObjects?.ships.passenger&&!fly&&!document.hidden&&questRide.entries[questRide.nextIndex]?.quest.mapId===selectedStart?.mapId?{x:rider.x,y:rider.y-EYE_HEIGHT,z:rider.z}:null,ambientNpcs,routes,toast,{now,active:locked,canOffer:rideControlsAvailable()&&Math.abs(velocity)<=1.5&&!segments?.attempt&&$('quest-window').hidden});questUi.tick(now);levelUpSprite?.update(dt,{x:rider.x,y:rider.y-EYE_HEIGHT,z:rider.z});
  if(dolomitesTextures)setRenderRangeCentre(dolomitesTextures,rider,origin);
  localScenery?.update(camera.position,dt,camera,rider);rideProfiler.mark('vegetation');
  mapFauna?.update(now,dt,{active:graphics.wildlife&&joined&&ready&&!!earthPosition&&!document.hidden,tiles,geolocate:earthPosition,viewer:camera.position,limit:Math.min(24,graphics.npcs*2),night:worldNight(),rider:!fly&&!worldObjects?.ships.passenger&&!voyage.pending&&!editorMode&&Math.abs(velocity)>.25?{x:rider.x,y:rider.y-EYE_HEIGHT,z:rider.z}:null});
  coast?.traffic?.update((rider.x+origin.x)*METRES_PER_WORLD_UNIT,(rider.z+origin.z)*METRES_PER_WORLD_UNIT,
    ready&&joined&&!document.hidden&&$('live-traffic').value==='on');
  const showTrees=$('tree-mode').value==='compare',showGrass=$('grass-mode').value==='compare';
  const comparing=joined&&ready&&localScenery&&(showGrass||showTrees);
  const divider=$('grass-comparison');
  if(divider.hidden===!!comparing)divider.hidden=!comparing;
  if(comparing){
    const c=localScenery.counts;
    const label=showTrees?(showGrass?'Vegetation':'Trees & shrubs'):'Grass';
    const missing=(showTrees&&!c.native&&!c.palmModels)||(showGrass&&!c.grassModels);
    sensorText('grass-left',label+' · WoW'+(missing?' (fallback)':''));
    sensorText('grass-right',label+' · Original');
  }
  rideProfiler.mark('characters and camera');
  if(now-terrainTime>220){updateTerrain();terrainTime=now;}
  if(manifest&&selectedStart){const c=currentTile(),key=`${c.x}/${c.y}`;if(key!==streamedCenter){streamedCenter=key;updateTerrain();}}
  raceCourse?.update({x:rider.x+origin.x,y:rider.y-EYE_HEIGHT,z:rider.z+origin.z},now,joined&&ready&&!fly);
  if(autoJoinPending)queueRideLaunch();segmentSigns?.update(now,rider,ground,worldObjects);courseEditor?.update(now);
  if(useSharedClock())worldTime=multiplayer.worldMinute();
  else if(!earthPosition&&graphics.dayNightCycle&&joined&&ready)worldTime=advanceWorldTime(worldTime,dt);
  if(skybox&&now-statsTime>200){
    sunShadows?.setRealTime(useEarthClock());
    if(useEarthClock()){const [lat,lon]=earthPosition(rider.x+origin.x,rider.z+origin.z);earthSun=earthSolarState(lat,lon);worldTime=earthSun.minute;}else earthSun=null;
    skybox.applyLocation(rider.z+origin.z,rider.x+origin.x,rider.y-EYE_HEIGHT,sunLight,ambientLight,worldTime,graphics.zoneFog,
      ridingSky(earthPosition,tiles,rider.x+origin.x,rider.z+origin.z,rider.y-EYE_HEIGHT),earthSun?.direction);
    refreshWorldClock();
    if(!graphics.shadows){
      sunLight.target.position.copy(rider);
      sunLight.position.copy(rider).addScaledVector(skybox.lightDirection,1000);
    }
  }
  if(ready&&horizon){
    horizon.update(rider.x+origin.x,rider.z+origin.z,coast?.sea.offshore);
    scene.fog.streamFar=scene.fog.far=horizon.far;
    scene.fog.near=-worldUnits(900);
  }else if(ready){
    const streamLimit=Math.max(worldStreamRadius(drawDistanceRadius),worldUnits(graphics.vegetation));
    const limit=fogDistance([...tiles.values()].map(t=>t.file),origin,camera.position,camera.fov,camera.aspect,streamLimit,graphics.circularFog);
    updateLinearFog(scene.fog,limit,preview?100:dt,!preview&&graphics.zoneFog?skybox?.currentDefinition?.fogProfiles:undefined,graphics.circularFog,drawDistanceRadius>=4?4:1);
  }
  bicycle?.lights?.setEnabled(joined&&localBikeLightsEnabled());
  bikeLightPool?.update(bicycle?.lights);
  const areas=activePack?.areas??areaAudio?.manifest?.areas;
  const parentArea=areas?.[areas[currentAreaId]?.parent]?.name;
  const zoneTitle=$('zone-title');
  const title=joined&&ready&&!editorMode?zoneTitles.update(now,parentZone(currentAreaId,areas)):'';
  if(zoneTitle.textContent!==title)zoneTitle.textContent=title;
  zoneTitle.hidden=!title;
  const weatherActive=graphics.weather&&joined&&ready&&!editorMode;
  if(weatherActive&&now>=nextSnowCheck){
    snowTarget=regionalSnowfall(selectedStart?.mapId,currentAreaId,areas,selectedStart?.area);
    if(snowTarget&&!worldObjects?.npcOutdoorsAt(rider.x,rider.y-EYE_HEIGHT,rider.z,false))snowTarget=0;
    nextSnowCheck=now+250;
  }
  snowfall?.update(dt,weatherActive?snowTarget:0,skybox?.uniforms.uSunDirection.value.y??1,canvas.height,weatherActive);
  directionalFog?.heightFog.update(dt,{
    density:ready?graphics.fogDensity*(horizon ? .18 : 1):0,height:graphics.fogHeight,
    profiles:graphics.zoneFog?skybox?.currentDefinition?.fogProfiles:undefined,
    sunHeight:skybox?.uniforms.uSunDirection.value.y,camera:camera.position,
    beam:bikeLightPool?.slots[0],origin,waterHeight:freshwaterHeight,
    area:graphics.zoneFog?[currentAreaLabel,parentArea].filter(Boolean).join(' '):'',
    waterfalls:worldObjects?.nativeSpray.fogVolumes,
    riverFalls:liquidRenderer?.waterfalls.fogVolumes,spray:liquidRenderer?.settings.sprayStrength
  });
  coast?.sea.update(rider.x+origin.x,rider.z+origin.z,tiles);
  liquidRenderer?.update(dt,camera,skybox?.currentDefinition,skybox?.uniforms.uSunDirection.value);worldObjects?.setWaterEnvironment(liquidRenderer?.materials.get('river').uniforms);
  if(manifest&&selectedStart&&now-mapTime>=200){if(!joined||chase||fly)drawMap();if(routePlanner?.visible)routePlanner.draw();mapTime=now;}
  updateCyclingComputer(now);
  rideProfiler.mark('streaming and lighting');
  for(const tile of tiles.values()){
    tile.fade.update(dt);
    if(tile.detailFade){tile.detailFade.update(dt);if(tile.surface?.detailVisibility)tile.surface.detailVisibility.value=tile.detailFade.uniform.value;}
  }sceneLoadFades?.update(dt);
  // Continue streaming, baking and placement updates without drawing the world. Init/terrain compute remains allowed.
  const holding=stageActive&&!joined||holdWorldRendering({joined,autoJoinPending,joiningRide,hasStart:!!selectedStart});
  document.body.classList.toggle('preparing-world',holding);
  if(!holding){
  const drawWorld=()=>gpuEnabled?(sunShadows?.update(now,rider,skybox?.lightDirection),updateGpuGrass(camera,origin,now),updateGpuTrees(camera,sunLight,now),drawGPUScreen(renderer,scene,camera,skybox)):warmWorldShaders(()=>renderWithShadows(renderer,scene,camera,sunShadows,now,rider,skybox?.lightDirection,error=>{console.error('Shadows disabled after a rendering error',error);toast('Shadows disabled after an error. The ride can continue.',7000);}));
  if(stageActive&&!gpuEnabled&&!stagePreflight?.done){
    if(!stagePreflight){stagePreflight={done:false,phase:'starting',compiled:0,total:0,uploaded:0};stageRun.pending=true;
      const stopped=()=>gpuWorkStopped(renderer);
      preflightWebGL(renderer,scene,camera,stagePreflight,{stopped}).then(()=>preflightWebGLRaster(renderer,stagePreflight,()=>{fogCulling?.beginFrame();renderAtmosphere(drawWorld);},{stopped})).catch(error=>{if(!stageRun.result)haltGpuRendering(renderer,error,'WebGL preflight');}).finally(()=>{stageRun.pending=false;showStage();});}
    rideProfiler.end();return;
  }
  fogCulling?.beginFrame();if(rideProfiler.enabled)renderer.info.reset();
  try{if(gpuProfiler)gpuProfiler.render(renderer,renderAtmosphere,drawWorld);
  else renderAtmosphere(drawWorld);}catch(error){if(!stageActive)throw error;haltGpuRendering(renderer,error,'renderer.render');}
  if(stageActive&&!gpuWorkStopped(renderer)){
    // Back-pressure for this test only: do not enqueue another frame until all previous GPU work completes.
    stageRun.pending=true;Promise.resolve().then(()=>waitForBenchmarkFrame(renderer,gpuEnabled,()=>gpuWorkStopped(renderer))).then(()=>{if(!gpuWorkStopped(renderer))stageRun.completed();}).catch(error=>{if(!stageRun.result)haltGpuRendering(renderer,error,'frame completion');}).finally(()=>{stageRun.pending=false;if(stageRoute&&(stageRun.routeComplete||stageRun.sampleStart===null&&stageRun.readyAt!==undefined&&performance.now()-stageRun.readyAt>=stageRun.warmup))showStage();});
  }
  }
  if(tilePacer&&!holding&&!document.hidden)tilePacer.observeFrame({cpuMs:performance.now()-pacingFrameStart,targetMs:1000/graphics.fps,frameAt:now,queue:gpuEnabled?renderer.backend?.device?.queue:null,pipelineCount:renderer.wowbikeAsyncPipelines?.report().inFlight??0});
  rideProfiler.mark('render');
  const fps=holding?null:fpsCounter.frame(now);if(gpuEnabled&&(fps!==null||holding&&rideParams.has('gpuDebug')&&now>=nextLoadingDebug)){nextLoadingDebug=now+500;const g=gpuGenerationReport(),t=gpuTreeReport();const desc=(holding?'3D rendering paused | '+(gpuRenderReport().frames-startupRenderBase)+' world frames since start | ':'')+'WebGPU: '+g.terrainTiles+' generated tiles, '+g.terrainVertices+' vertices, '+g.refinedRoadTiles+' roadbed tiles, '+g.grassBlocks+' grass blocks, '+g.grassCards+' candidate cards, '+g.grassDispatches+' grass dispatches, '+g.computeFailures+' errors | trees '+t.farCandidates+'/'+t.nearCandidates+' far/near, '+t.dispatches+' dispatches, '+t.reusedBatches+' reused, '+t.coarseSkips+' batch skips, '+t.failures+' errors'+(t.sample?' | GPU sample '+t.sample.visible+'/'+t.sample.candidates+' visible':'')+' | camera '+camera.position.toArray().map(n=>n.toFixed(1)).join(',')+' | fog '+scene.fog.near.toFixed(0)+'/'+scene.fog.far.toFixed(0)+(g.referenceMaxError===null?'':' | tile readback '+g.referenceMaxError.toFixed(6)+' world units');document.getElementById('fps-readout').title=desc;if(rideParams.has('gpuDebug'))document.getElementById('gpu-debug').textContent=desc;}if(fps!==null){sensorText('fps',String(fps));sensorText('world-coordinates',joined&&selectedStart?gpsCoordinateLabel(geometryPosition(rider,origin,EYE_HEIGHT),earthPosition):'');}
  if(realRideRecorder?.active&&touring&&!holding&&!gpuWorkStopped(renderer))realRideRecorder.frame(now,fps,rideSession.distance);
  if(realRideEnabled&&!realRideAutoStarted&&joined&&ready&&!holding&&!document.hidden&&!gpuWorkStopped(renderer)){
    realRideWarmupAt??=performance.now();
    if(performance.now()-realRideWarmupAt>=6000){realRideAutoStarted=true;toggleTour();}
  }
  if(manifest&&now-statsTime>200){if(joined&&ready){currentAreaId=0;for(const tile of tiles.values()){currentAreaId=areaAt(tile.data,rider.x+origin.x,rider.z+origin.z);if(currentAreaId)break;}currentAreaLabel=riderAreaName(currentAreaId,selectedStart.mapId,activePack?.areas??areaAudio?.manifest?.areas,selectedStart.label==='Map point'?'':selectedStart.label);sensorText('current-area',currentAreaLabel);areaAudio?.update(now,currentAreaId,worldObjects?.audioAt(rider.x,rider.z,rider.y-EYE_HEIGHT),{mapId:selectedStart.mapId,night:worldNight()});renderOnlineRiders();}$('power').textContent=riderPower();renderPowerMeter();if(pedalPointers.size)pedalState();$('incline').textContent=formatIncline(rideGradient.effective===null?null:Math.atan(rideGradient.effective)*180/Math.PI);const gradeColor=gradientColor(rideGradient.effective===null?null:rideGradient.effective*100);$('incline').style.color=gradeColor;sensorText('speed',Math.round((replaying?currentSpeed:fly?Math.abs(currentSpeed):locked?velocity:0)*3.6));$('elevation-gain').innerHTML=`${Math.round(rideSession.gain)} <small>m</small>`;$('duration').textContent=durationText(rideSession.elapsed(now));$('distance').innerHTML=`${((replaying?stagePose.s:rideSession.distance)/1000).toFixed(2)} <small>km</small>`;statsTime=now;}
  rideProfiler.mark('HUD');rideProfiler.end();
}
function warmWorldShaders(draw){return shaderWarmup&&!dolomitesTextures?shaderWarmup.render(draw):draw();}
function renderAtmosphere(drawWorld){
  if(!atmosphere){drawWorld();return;}
  const lamps=worldObjects?.streetlamps;
  try{atmosphere.render(camera,skybox,graphics,drawWorld,sunShadows,lamps,{protectedRoots:[bicycle?.root,horse?.root],cutKey:`${generation}:${joined}:${ready}:${fly}:${chase}:${origin.x}:${origin.z}`});}
  catch(error){
    console.warn('Atmospheric lighting disabled after a rendering error',error);
    const retryWithoutHDR=atmosphere.hdr;
    atmosphere.dispose();atmosphere=null;
    if(retryWithoutHDR){
      atmosphere=new Atmosphere(renderer,{hdr:false});
      renderAtmosphere(drawWorld);
      return;
    }
    atmosphereUnavailable=true;renderGraphics();
    drawWorld();
  }
}

const gpuProfiler=rideProfiler.enabled&&!gpuEnabled?new GpuProfiler({sampleLimit:meshoptTest?600:120}):null;
rideProfiler.observe();
function resetShadowComparison(){
  rideProfiler.reset();
  gpuProfiler?.dispose();if(gpuProfiler){gpuProfiler.samples.length=0;gpuProfiler.frame=0;gpuProfiler.discarded=0;}
  sunShadows?.resetStats();
}
if(gpuEnabled){window.wowbikeGpuGeneration=()=>({...gpuGenerationReport(),trees:gpuTreeReport()});window.wowbikeGpuTrees=gpuTreeReport;window.wowbikeGpuTreeCounts=sampleGpuTreeCounts;window.wowbikeStartupReport=()=>({renderingPaused:holdWorldRendering({joined,autoJoinPending,joiningRide,hasStart:!!selectedStart}),worldFrames:gpuRenderReport().frames-startupRenderBase});}
if(rideProfiler.enabled)window.wowbikeResetPerformance=resetShadowComparison;
if(rideProfiler.enabled)window.wowbikePerformance=()=>rideProfiler.report({fps:fpsCounter.value,graphics:{...graphics},meshoptimizer:meshoptExperiment.report(),shadowRenderer:sunShadows?.stats(),gpu:gpuEnabled?{...gpuRenderReport(),generation:{...gpuGenerationReport(),trees:gpuTreeReport()}}:gpuProfiler?.report(),decoderFallback:assetDecoders.disabled,decoderFailure:assetDecoders.failure||null,shaders:shaderWarmup?.report(),terrainTiles:tiles.size,render:{frameCalls:renderer?.info.render.calls,frameTriangles:renderer?.info.render.triangles,geometries:renderer?.info.memory.geometries,textures:renderer?.info.memory.textures},sceneryTiles:worldObjects?.tiles.size||0,vegetation:localScenery?.floraStats()});
if(meshoptTest){
  const comparisonReport=()=>({...window.wowbikePerformance(),comparison:{
    ready:!!(renderer&&joined&&ready&&(gpuEnabled||!renderer.getContext().isContextLost())),
    viewport:renderer?[canvas.width,canvas.height]:null,map:selectedStart?.mapId??null,
    route:routes?.following?.id??routes?.following?.title??selectedStart?.label??null,
    camera:fly?'fly':chase?'third person':'first person',
    position:joined?[rider.x+origin.x,rider.z+origin.z]:null,heading,worldTime,speed:currentSpeed
  }});
  installMeshoptPanel(comparisonReport,resetShadowComparison);
}
if(meshoptExperiment.enabled)window.addEventListener('pagehide',event=>{if(!event.persisted)meshoptExperiment.stop();});
let stageRun=null,stagePanel=null,stageTimer=null,stageStartupFault=null,stagePreflight=null;
function stageSnapshot(){return {ready:!!(renderer&&joined&&ready&&(gpuEnabled||stagePreflight?.done)),fault:renderer?.wowbikeGpuFault||stageStartupFault?.message||null,faultDetail:renderer?.wowbikeGpuFaultDetail??stageStartupFault??null,generation:gpuGenerationReport(),trees:gpuTreeReport(),viewport:renderer?[canvas.width,canvas.height]:null,tiles:tiles.size,sceneStats:renderer?{drawCalls:renderer.info.render.calls,triangles:renderer.info.render.triangles,textures:renderer.info.memory.textures,geometries:renderer.info.memory.geometries,vegetation:localScenery?.floraStats(),shadows:sunShadows?.stats(),shadowMap:sunLight?.shadow?.map?{width:sunLight.shadow.map.width,height:sunLight.shadow.map.height}:null,shadowResolution:sunLight?.shadow?.mapSize?.toArray()}:null};}
function finishRealRide(status){
  const snap=stageSnapshot(),out=realRideRecorder.finish(performance.now(),{status:snap.fault?'Failed':status,renderer:gpuEnabled?'WebGPU':'WebGL2',route:routes?.following?.title,metres:rideSession.distance,settings:{...graphics},actualShadows:snap.sceneStats?.shadows,viewport:snap.viewport,fault:snap.fault,faultDetail:snap.faultDetail,sceneStats:snap.sceneStats,generation:snap.generation,trees:snap.trees,unsupported:gpuEnabled?['legacy atmosphere/film grain/bloom/motion blur/canopy shafts','legacy treegen shadow method','legacy MSAA']:[]});
  if(!out)return;let panel=$('real-ride-report');if(!panel){panel=document.createElement('pre');panel.id='real-ride-report';panel.style.cssText='position:fixed;top:66px;left:8px;z-index:10000;max-width:60vw;max-height:70vh;overflow:auto;background:#16251ef2;color:white;padding:10px;font:12px monospace;white-space:pre-wrap';document.body.appendChild(panel);}panel.textContent=JSON.stringify(out,null,2);window.wowbikeRealRideReport=()=>out;
}
function showStage(){
  if(stageRun.result&&stagePanel.dataset.done)return;
  const snap=stageSnapshot(),out=stageRun.tick(snap);if(out){
    if(renderer){renderer.wowbikeGpuTestStopped=true;pause();}clearInterval(stageTimer);
    stagePanel.dataset.done='1';
    const profile=SUITE_STAGES.find(p=>!!p.webgl===!gpuEnabled&&p.stage===stageConfig.stage&&(p.loadTest??null)===stageLoadTest);
    const result={...out,profileId:profile?.id??null,profileLabel:profile?.label??out.name,suiteMode:Number.isInteger(suiteIndex)?suiteMode:null,loadTest:stageLoadTest,settings:{...graphics},flags:stageConfig,preflight:stagePreflight?{...stagePreflight}:null,frameFence:gpuEnabled?'WebGPU queue.onSubmittedWorkDone':'WebGL2 fenceSync/clientWaitSync',route:stageRoute?{title:stageRoute.title,sha256:stageRoute.sha256,revision:stageRoute.revision,metres:stageRoute.metres,descentMetres:stageRoute.descentMetres,completedMetres:stagePose?.s??0,speedKmh:BENCHMARK_SPEED_KMH,poseHz:BENCHMARK_HZ,expectedFrames:stageRun.routeFrames,panDegrees:.8*180/Math.PI}:null};
    stagePanel.textContent=JSON.stringify(result,null,2);
    const label=document.createElement('p');label.textContent='GPU work stopped. Close this tab before running another stage.';stagePanel.before(label);label.style.cssText=stagePanel.style.cssText;label.style.top='12px';label.style.maxHeight='48px';
    window.wowbikeGpuStageResult=()=>result;
    if(Number.isInteger(suiteIndex)&&suiteIndex>=0&&suiteIndex<suiteStages.length){
      try{
        const reports=suiteIndex===0?[]:JSON.parse(sessionStorage.getItem(SUITE_KEY)||'[]');
        if(reports.length!==suiteIndex||reports.some((r,i)=>r.suiteMode!==suiteMode||r.profileId!==suiteStages[i].id)||profile?.id!==suiteStages[suiteIndex].id)throw Error('Suite sequence was interrupted');
        reports.push(result);sessionStorage.setItem(SUITE_KEY,JSON.stringify(reports));
        const next=suiteIndex+1,proceed=['Passed','Inconclusive'].includes(out.status)&&stageRun.routeComplete;
        label.textContent=proceed&&next<suiteStages.length?'Renderer stopped. Next identical descent in 3 seconds.':'Renderer stopped. Opening comparison report in 3 seconds.';
        setTimeout(()=>location.assign(proceed&&next<suiteStages.length?suiteUrl(next,suiteMode):'./gpu-benchmark.html?results=1'),3000);
      }catch(error){label.textContent='Suite stopped: '+error.message;}
    }else if(benchmarkEnabled){try{sessionStorage.setItem(SUITE_KEY,JSON.stringify([result]));}catch{}const link=document.createElement('a');link.textContent=' Open report / download JSON';link.href='./gpu-benchmark.html?results=1';link.style.color='#f5d686';label.append(link);}
    return;
  }
  stagePanel.textContent=`${gpuEnabled?(stageLoadTest===4?'Load test 4':`GPU stage ${stageConfig.stage}`)+': '+GPU_STAGES[stageConfig.stage]:'WebGL2 comparison / '+(stageLoadTest===4?'high':'baseline')+' settings'}\n${stageRun.phase} | ${Math.round((performance.now()-stageRun.started)/1000)} s\n${snap.tiles} tiles | ${snap.sceneStats?.vegetation?.grass?.blocks??0} grass blocks | ${snap.generation.terrainTiles} GPU terrain | ${snap.trees.dispatches} GPU tree dispatches\nRender ${graphics.renderDistance} m, ${graphics.fps} FPS cap, ${graphics.resolution*100}% resolution, shadows ${graphics.shadows?'on':'off'}.\nOne GPU frame in flight; this is a stability test, not a normal FPS benchmark.${stageRoute?'\nSa Calobra: '+(stagePose?.s??0).toFixed(0)+' / '+stageRoute.metres.toFixed(0)+' m | '+stageRun.frameCount+' / '+stageRun.routeFrames+' completed frames':''}`;
  if(stagePreflight&&!stagePreflight.done)stagePanel.textContent+=`\nWebGL preflight: ${stagePreflight.compiled}/${stagePreflight.total} materials prepared, ${stagePreflight.uploaded} textures uploaded\n${stagePreflight.phase}: ${stagePreflight.item??''}`;
}
function startStagePanel(){stageRun=new GpuStageRun({stage:stageConfig.stage,config:stageConfig,backend:gpuEnabled?'WebGPU':'WebGL2',requireVegetation:benchmarkEnabled,timeout:benchmarkEnabled?300000:180000});stagePanel=document.createElement('pre');stagePanel.id='gpu-stage-result';stagePanel.style.cssText='position:fixed;top:66px;left:8px;z-index:10000;max-width:65vw;max-height:75vh;overflow:auto;white-space:pre-wrap;background:#16251ef2;color:white;padding:10px;font:12px monospace;border:1px solid #778c7b;border-radius:4px';document.body.appendChild(stagePanel);stageTimer=setInterval(showStage,500);showStage();}
async function start(){
  if(stageActive)startStagePanel();
  try{
    $('app-loading-status').textContent='Opening saved assets (up to 10 seconds)...';await assetCache.ready;$('app-loading-status').textContent='Loading world catalog...';
    renderer=gpuEnabled?await makeGPURenderer(canvas):new THREE.WebGLRenderer({canvas,antialias:false,powerPreference:'high-performance'});
    renderer.wowbikeTilePacer=tilePacer;
    if(stageRun?.result){renderer.wowbikeGpuTestStopped=true;return;}
    if(stageActive&&!gpuEnabled)renderer.debug.onShaderError=(gl,program,vertex,fragment)=>{
      if(gl.isContextLost()){haltGpuRendering(renderer,Error('WebGL context lost'),'WebGL shader validation');return;}
      const readLog=fn=>{try{return String(fn()??'').slice(0,2000);}catch{return '';}};
      const logs={program:readLog(()=>gl.getProgramInfoLog(program)),vertex:readLog(()=>gl.getShaderInfoLog(vertex)),fragment:readLog(()=>gl.getShaderInfoLog(fragment))};
      renderer.wowbikeGpuRenderContext={...renderer.wowbikeGpuRenderContext,shaderLogs:logs};
      haltGpuRendering(renderer,Error('WebGL shader link/validation failed'),'WebGL shader validation');
    };
    if(gpuEnabled){bindGpuGeneration(renderer);bindGpuTrees(renderer);if(materialLab.active){const banner=document.createElement('div');banner.style.cssText='position:fixed;top:102px;left:8px;z-index:9999;color:white;background:#16251ee6;padding:6px;max-width:70vw;font:13px monospace;pointer-events:none';banner.textContent='Material isolation '+materialLab.stage+': '+MATERIAL_STAGES[materialLab.stage]+' | '+graphics.fps+' FPS target / '+graphics.resolution*100+'% resolution | '+(graphics.shadows?'single PCF shadows':'shadows off')+' | trace enabled';document.body.appendChild(banner);}if(rideParams.has('gpuDebug')){const el=document.createElement('div');el.id='gpu-debug';el.style.cssText='position:fixed;top:66px;left:8px;z-index:9999;color:white;background:#16251ee6;padding:6px;max-width:70vw;font:12px monospace;pointer-events:none';document.body.appendChild(el);}}
    // Count every pass of a profiled frame, rather than only the last
    // fullscreen postprocessing triangle. The animation loop resets once.
    if(rideProfiler.enabled)renderer.info.autoReset=false;
    canvas.addEventListener('webglcontextlost',onGraphicsContextLost);canvas.addEventListener('webglcontextrestored',onGraphicsContextRestored);renderer.setPixelRatio(graphics.resolution);renderer.setSize(innerWidth,innerHeight);renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.1;
    if(!gpuEnabled)installCircularFog(THREE.ShaderChunk);
    if(gpuEnabled){atmosphere=null;atmosphereUnavailable=true;renderGraphics();document.title='WOW Bike OSM GPU - Native WebGPU';}else{atmosphere=new Atmosphere(renderer);if(stageActive)document.title='WOW Bike OSM - Legacy WebGL2 benchmark';}
    scene=new THREE.Scene();scene.updateMatrix();scene.matrixAutoUpdate=false;mapFauna=new MapFauna(scene,origin,()=>sunShadows?.invalidateScenery());if(!editorMode)sceneLoadFades=new SceneLoadFades(scene);segmentSigns=new SegmentSigns(origin);scene.background=new THREE.Color('#b7d2cc');scene.fog=new THREE.Fog('#b7d2cc',322,460);
    camera=new THREE.PerspectiveCamera(75,innerWidth/innerHeight,.08,TERRAIN_CAMERA_FAR);rider.set(0,50,0);camera.rotation.order='YXZ';fogCulling=gpuEnabled?null:new FogCulling(renderer,camera,scene);
    ambientLight=new THREE.HemisphereLight('#e3e4ce','#74513a',2.1);sunLight=new THREE.DirectionalLight('#ffe1af',2.6);sunLight.position.set(...SUN_POSITION);scene.add(ambientLight,sunLight);sunShadows=gpuEnabled?new NativeSunShadows(scene,renderer,sunLight,shadowTargets):new SunShadows(scene,renderer,sunLight,shadowTargets);applyShadowSettings();sunShadows.setFrequency(graphics.shadowHz);sunShadows.setFrameRate(graphics.fps);sunShadows.setEnabled(graphics.shadows);
    material=createGroundMaterial();
    bikeLightPool=new BikeLightPool(scene,{enabled:graphics.bikeLights,reserveLocal:true});
    sunShadows.attachHeadlight(bikeLightPool.slots[0],()=>bicycle?.root);
    bicycle=new Bicycle(scene,renderer);bicycle.aero=aero/100;bicycle.setPaint(bikePaint);
    mounts=new MountLibrary(scene);
    if(!editorMode&&horseOption.checked)applyHorseSetting();
    requestAnimationFrame(frame);
    const r=await fetchAsset('./data/classic-manifest.json');if(!r.ok)throw Error('Terrain manifest is missing');manifest=await r.json();assetCache.configure(manifest.build);configureAssetSources(manifest);
    multiplayer=new Multiplayer(scene,bicycle,origin,()=>ready?{map:selectedStart.mapId,room:selectedStart.room||'world',areaId:parked?.areaId??currentAreaId,x:(parked?.position.x??rider.x)+origin.x,y:(parked?.position.y??rider.y)-EYE_HEIGHT,z:(parked?.position.z??rider.z)+origin.z,heading,speed:fly?0:velocity,incline:incline||0,mount:selectedHorse()?.mountId,cadence:riderCadence(),aero,paint:bikePaint,bikeLights:localBikeLightsEnabled(),steering:rideSteer,bikeLean:graphics.bikeLean&&autoPilot.enabled,pedalling:locked&&!fly&&pedalling()&&!reversing()&&!braking(),visible:ready&&!fly}:null,(text,detail)=>{const status=$('ride-status');if(status.textContent!==text)status.textContent=text;status.title=detail||text;status.dataset.online=String(text.startsWith('Online'));},mounts);
    multiplayer.onWorldClockChange=()=>{if(useSharedClock())sunShadows?.invalidate();};
    multiplayer.getLocalFace=()=>riderFace?.share?riderFace:null;
    skybox=new ClassicSky(scene);scene.fog.color.copy(skybox.horizonColor);directionalFog=gpuEnabled?new NativeDirectionalFog(scene,camera,skybox.uniforms):new DirectionalFog(renderer,camera,scene,skybox.uniforms);
    snowfall=new Snowfall(scene);
    shaderWarmup=gpuEnabled?null:new ShaderWarmup(renderer,scene,camera,{measure:(name,work)=>rideProfiler.measure(name,work),bind:(mesh,material)=>{
      if(material.fog)directionalFog.bind(material);
      let moving=mesh.isSkinnedMesh||material.userData.receiveMovingShadow;
      for(let parent=mesh.parent;parent&&!moving;parent=parent.parent)moving=parent.isBone;
      if(moving&&graphics.shadows)configureMovingShadowReceiver(material,graphics.shadowHz>=graphics.fps);
    }});

    $('app-loading').hidden=true;report(gpuEnabled?'Native WebGPU migration build. Choose Routes or Map to load terrain.':'Choose a starting location to load terrain.');if(autoJoinPending&&pendingLaunch)loadPendingLaunch();
    else if((realRideEnabled||visualReview)&&!editorMode){
      const response=await fetchAsset('./data/mallorca/sa-calobra-test.gpx');if(!response.ok)throw Error('Missing Sa Calobra TEST GPX');
      const [track]=readGPX(await response.text(),'Sa Calobra TEST.gpx');
      if(!$('rider-name').value.trim())$('rider-name').value='Rider';
      beginRide('dolomites',null,{earth:{...track,title:'Sa Calobra TEST',index:0}});
    }else if((benchmarkEnabled||previewStart!==null||rideParams.has('gpx')||rideParams.has('mallorca'))&&!editorMode){
      if(!$('rider-name').value.trim())$('rider-name').value='Preview';
      beginRide(benchmarkEnabled?'mallorca':previewStart!==null?'vigo':rideParams.has('mallorca')?'mallorca':'dolomites');
    }
  }catch(e){if(stageActive)stageStartupFault={message:e.message,source:'startup',stack:e.stack};$('app-loading-status').textContent='Unable to load: '+e.message;report(e.message,true);toast(`Unable to start: ${e.message}`,9000);console.error(e);}
}
function selectStart(id,spawn,quests,pack=null,localMap=null){
  mapFauna?.clear();
  if(!manifest||joined||joiningRide)return;if(routes){routes.following=null;routes.progress=null;routes.render();}const preset=id==='random'?randomCrossroad():START_LOCATIONS.find(l=>l.id===id);if(!preset)return;const location=spawn?{...preset,x:spawn[1],height:spawn[2],z:spawn[3],heading:spawn[4],...spawn.harborStart?{harborStart:true,objectFloorAtSpawn:true,label:spawn.harborStart.name,area:spawn.harborStart.name}:{}}:preset;
  if(multiplayer)multiplayer.earthFrame=localMap?.frame??null;
  if(localMap?.source?.live){
    location.label=location.area=localMap.title;
    location.continent='OpenStreetMap';
    location.id='earth';
  }
  if(pack){location.bounds=pack.bounds;location.hasTerrain=pack.tileAt;}
  if(!editorMode&&!localMap)location.questActors=roadsideQuestActors(location.mapId);
  pause();generation++;tilePacer?.reset();for(const controller of pending.values())controller.abort();pending.clear();for(const tile of tiles.values())disposeTile(tile);tiles.clear();failed.clear();groundTextures?.dispose();liquidRenderer?.dispose();
  segments?.cancel();segments?.ready.then(()=>{if(selectedStart===location)segmentSigns?.setMap(location.mapId,segments.catalog);});
  rideGradient.reset();groundIncline=0;bikeFlight.reset();standingTransport=null;lastSolidGround=null;lastSolidLift=null;bikeCameraRig.reset();cameraCollision.reset();zoneTitles.reset();currentAreaId=0;currentAreaLabel='';rosterSignature='';$('online-riders').replaceChildren();offroad=0;rollingResistance=ROAD_CRR;selectedStart=location;activePack=pack;if(location.id!=='earth'&&mapRadius>500){mapRadius=500;$('map-range').textContent='500 m';}origin.x=location.x;origin.z=location.z;tileIndex=pack?.tiles??tilesForMap(manifest,location.mapId);ready=false;fly=false;resetScout();chase=false;spawnSpread=false;streamedCenter='';rider.set(0,location.height+EYE_HEIGHT,0);heading=location.heading;lookYaw=0;pitch=-.08;
  $('map-name').textContent=location.continent.toUpperCase();sensorText('current-area',location.area);$('join-button').disabled=true;$('pedal-button').disabled=true;$('join-status').textContent='Loading '+location.area+'…';
  if(localMap)tileIndex=localMap.index;
  preview?.dispose();preview=localMap?.preview??null;
  course=localMap?.course??null;
  arch=localMap?.arch??null;
  coast?.dispose();
  coast=null;
  horizon?.dispose();
  dolomitesTextures=localMap?.textures??null;
  localScenery?.dispose();
  if(dolomitesTextures){(dolomitesTextures.renderMetres??={value:graphics.renderDistance}).value=graphics.renderDistance;setRenderRangeCentre(dolomitesTextures,rider,origin);setSatelliteBlend(dolomitesTextures,graphics.lowSatelliteBlend,0);updateGroundPbrSettings();dolomitesTextures.wetSandSkyBands=skybox?.uniforms.uBands;}
  localScenery=localMap?createScenery(origin,dolomitesTextures,preview,()=>{sunShadows?.invalidateScenery();checkReady();},skybox?.uniforms,tilePacer):null;
  if(localScenery){
    localScenery.setGrassMode($('grass-mode').value);
    localScenery.setTreeMode($('tree-mode').value);
  localScenery.setTreeBudget($('tree-budget').value);
    localScenery.setTreeDetail($('tree-detail').value);
    localScenery.setTreeDistance(treeDistanceControl.valueAsNumber);
    scene.add(localScenery.root);
  }
  horizon=localMap?.relief?createHorizon(localMap.relief,origin,dolomitesTextures):null;
  if(horizon)scene.add(horizon.root);
  if(localMap?.reliefLoader){
    const signal=earthController.signal;
    let cx=Infinity,cz=Infinity,busy=false,retry=0,extended=false,photoController=null;
    let distantController=null,lastDistantX=Infinity,lastDistantZ=Infinity,lastDistantRange=-1,coarseReady=false,distantRetry=0;
    function refreshDistant(x,z){
      const range=graphics.distantImageryRange;
      if(signal.aborted||!horizon||!localMap.distantPhotoLoader)return;
      if(!range){
        if(lastDistantRange!==0){distantController?.abort();horizon.clearDistantPhoto();void localMap.distantPhotoLoader(x,z,0);lastDistantRange=0;}
        return;
      }
      if(!coarseReady||performance.now()<distantRetry&&range===lastDistantRange)return;
      if(range===lastDistantRange&&Math.hypot(x-lastDistantX,z-lastDistantZ)<Math.max(3000,range*.28))return;
      distantController?.abort();distantController=new AbortController();distantRetry=0;
      const request=AbortSignal.any([signal,distantController.signal]);
      lastDistantX=x;lastDistantZ=z;lastDistantRange=range;
      localMap.distantPhotoLoader(x,z,range,request,image=>{
        if(!request.aborted&&horizon)horizon.setDistantPhoto(image);
      }).then(image=>{
        if(!request.aborted&&!image){distantRetry=performance.now()+45000;lastDistantX=Infinity;lastDistantZ=Infinity;}
      }).catch(()=>{if(!request.aborted){distantRetry=performance.now()+45000;lastDistantX=Infinity;lastDistantZ=Infinity;}});
    }
    refreshRelief=async()=>{
      const x=(rider.x+origin.x)*METRES_PER_WORLD_UNIT,z=(rider.z+origin.z)*METRES_PER_WORLD_UNIT;
      refreshDistant(x,z);
      const detailed=drawDistanceRadius>=4;
      if(signal.aborted||busy||performance.now()<retry||(extended===detailed&&Math.hypot(x-cx,z-cz)<(detailed?1200:2900)))return;
      busy=true;
      try{
        const data=await localMap.reliefLoader(x,z);
        if(signal.aborted)return;
        if(detailed&&data.loadDetail){
          // This background job never gates a ride or requests extra OSM.
          try{
            data.detail=await Promise.race([data.loadDetail(),new Promise(resolve=>setTimeout(()=>resolve(null),4500))]);
          }catch{/* The coarse relief remains available. */}
          if(signal.aborted)return;
        }
        const next=createHorizon({...data,deferred:true},origin,localMap.textures);
        const prepared=new Set(tiles.values());
        for(const tile of prepared)next.setTile(tile.data.grid);
        if(!await next.prepare(rider.x+origin.x,rider.z+origin.z,signal))return;
        const current=new Set(tiles.values());
        for(const tile of prepared)if(!current.has(tile))next.setTile(tile.data.grid,false);
        for(const tile of current)if(!prepared.has(tile))next.setTile(tile.data.grid);
        next.update(rider.x+origin.x,rider.z+origin.z);
        next.inheritBackdrop(horizon);
        horizon?.dispose();horizon=next;scene.add(next.root);
        // Optional imagery must never delay ride startup or the height mesh.
        photoController?.abort();photoController=new AbortController();
        const photoSignal=AbortSignal.any([signal,photoController.signal]);
        data.loadBackdrop?.(photoSignal).then(image=>{
          if(image&&!signal.aborted&&horizon===next)next.setBackdrop(image);
        }).catch(error=>{if(!photoSignal.aborted)console.warn('Satellite backdrop unavailable',error);}).finally(()=>{
          if(!photoSignal.aborted){coarseReady=true;refreshDistant(x,z);}
        });
        camera.far=next.far*1.12;camera.updateProjectionMatrix();cx=x;cz=z;extended=detailed;
      }catch(error){
        retry=performance.now()+45000;
        if(!signal.aborted)console.warn('Background elevation delayed',error);
      }finally{busy=false;}
    };
  }
  camera.far=horizon?horizon.far*1.12:TERRAIN_CAMERA_FAR;
  camera.updateProjectionMatrix();
  if(course||preview)worldTime=790;
  if((course||localMap?.source?.live)&&rideParams.has('view')){
    const [yaw,elevation]=rideParams.get('view').split(',').map(Number);
    if(Number.isFinite(yaw)&&Number.isFinite(elevation)){
      lookYaw=THREE.MathUtils.degToRad(yaw%360)-heading;
      pitch=THREE.MathUtils.degToRad(THREE.MathUtils.clamp(elevation,-80,80));
    }
  }
  if(preview){
    scene.add(preview.root);
    if(previewStart==='church'){lookYaw=.84;pitch=.21;}

  }
  for(const button of document.querySelectorAll('[data-start]'))button.setAttribute('aria-pressed',String(button.dataset.start===id));
  if(!tileIndex.size){$('join-status').textContent='This continent is missing from the terrain catalog.';return;}
  const terrain=pack?.terrain??manifest;
  liquidRenderer=new LiquidRenderer(scene,origin,skybox.uniforms,undefined,directionalFog?.heightFog.uniforms,dolomitesTextures&&!preview?renderRangeUniforms(dolomitesTextures):null);groundTextures=!localMap&&terrain.textures?.length?new GroundTextures(renderer,terrain,pack):null;skybox.setMap(location.mapId);sunShadows?.invalidate();
  if(localMap?.source?.live){
    const sea=mediterranean(liquidRenderer.materials.get('ocean'),localMap.oceanLoader),root=new THREE.Group();
    root.scale.setScalar(1/METRES_PER_WORLD_UNIT);root.position.set(-origin.x,0,-origin.z);
    root.add(sea.mesh);scene.add(root);
    const traffic=liveTraffic(root,localMap.frame,tiles,sea,text=>{
      $('traffic-status').textContent=text;
    });
    coast={root,sea,traffic,dispose(){traffic.dispose();root.removeFromParent();sea.dispose();}};
  }else if(arch){
    coast=islandStructures(localMap.bridge,origin,localMap.textures,liquidRenderer.materials.get('ocean'));
    scene.add(coast.root);
  }
  if(!commonAssetsLoaded){commonAssetsLoaded=true;areaAudio??=new AreaAudio();minimapTiles=new MinimapTiles(manifest.build);worldObjects=new WorldObjects(scene,origin,()=>checkReady(),pack);worldObjects.setDetailRadius(graphics.vegetation);worldObjects.setDetailAmount(graphics.vegetationAmount);worldObjects.setStreetlamps(graphics.streetlamps,graphics.streetlampDistance);worldObjects.detailSample=(x,z)=>{const cell=worldTile(x,z),tile=tiles.get(cell.x+'/'+cell.y);const effects=tile?.surface?.rollingAt?.effectsAt?.(x,z);if(!effects?.length)return null;const height=heightAt(tile.data,x,z);if(height===null)return null;const water=liquidAt(tile.data.liquids,x,z);if(worldObjects.detailBlockedAt(x-origin.x,z-origin.z,height))return null;return{height,effects,water:water?.height??-Infinity};};raceCourse=new RaceCourse(scene,origin,worldObjects);if(editorMode)courseEditor=new CourseEditor({scene,camera,canvas,origin,course:raceCourse,objects:worldObjects,getTerrain:()=>selectedStart?.requiresCityFloor?[]:[...tiles.values()].map(t=>t.mesh),onUiFocus:()=>{keys.clear();releasePedal();},notify:toast});bicycle.load().then(()=>{if(bicycle.steering)bicycle.computer=new CyclingComputer(bicycle.steering);bicycle.cyclist?.face.set(riderFace?.texture);bikeAssetsReady=true;ambientNpcs=new AmbientNPCs(scene,origin,{roads:async map=>{const graph=await legacyNetwork(map);if(selectedStart?.mapId===map)minimapNetwork=graph.data;return graph;},revision:()=>worldObjects.placementRevision,emoteAudio:(...args)=>areaAudio?.playSpectatorEmote(...args),floor:(x,z,reference)=>ground(x,z,reference),water:waterAt,outdoors:(x,y,z)=>worldObjects.npcOutdoorsAt(x,y,z),blocked:(x,y,z)=>Boolean(worldObjects?.blocked(x-.25,y,z,x+.25,y,z)||worldObjects?.blocked(x,y,z-.25,x,y,z+.25))});ambientNpcs.setLimit(graphics.npcs);void segments?.ready.then(()=>ambientNpcs?.setTrialActors(segments.definitions??[]));if(selectedStart&&!selectedStart.terrainOnly)ambientNpcs.setLocation(selectedStart,activePack);checkReady();}).catch(e=>{if(e.name!=='AbortError'){console.error(e);toast('Bicycle or rider could not load. Terrain controls remain available.');}});}
  const sourceKey=pack?pack.terrain.build+'/'+location.mapId:'classic';
  if(environmentKey!==sourceKey){
    environmentKey=sourceKey;
    if(pack?.environment){
      const environment=pack.environment;
      const source={nativeTextures:true,lighting:environment.lighting,assetUrl:pack.assetUrl,register:pack.registerAssetFiles};
      areaAudio.load(pack.terrain.build,{catalog:environment.audio,assetUrl:pack.assetUrl,register:pack.registerAssetFiles,rootResolver:id=>pack.objects.models[id]?.wmoId});
      skybox.load({sky:environment.sky},source).catch(e=>console.error('Regional sky texture could not load',e));
    }else if(!pack){
      areaAudio.load(manifest.build);
      skybox.load(manifest).catch(e=>console.error('Classic sky texture could not load',e));
    }else{
      skybox.lighting=null;skybox.currentDefinition=null;skybox.regional.setFiles({});
      areaAudio.load(pack.terrain.build,{catalog:{build:pack.terrain.build,areas:{},roots:{},wmo:[],music:{},ambience:{},intros:{},kits:{},files:{}}});
      console.warn('Regional environment catalog is not installed for this preview.');
    }
  }
  worldObjects.detailDefinitions=terrain.groundDetail;
  loadMinimapNetwork(location);if(!navigation)minimapTiles?.setMap(location.mapId,pack);worldObjects.setLocation(location,{assetPack:pack});if(!localMap)ambientNpcs?.setLocation(location,pack);raceCourse?.setLocation(location);updateTerrain();
}
function segmentState(){
  const state=telemetryState();
  return {
    x:rider.x+origin.x,y:rider.y-EYE_HEIGHT,z:rider.z+origin.z,
    power:state.power,heartRate:state.heartRate,practice:false,
    startAllowed:rideControlsAvailable()&&!editorMode&&!voyage.pending&&!worldObjects?.ships.passenger&&!bikeFlight.active
  };
}
let trialNavigation=null,previousTrialNavigation=null;
function followTrial(segment){
  if(autoPilot.enabled||questRide?.current||questRide?.offered)return;
  previousTrialNavigation=routes.following;
  const path=segment.points;
  const points=path.map((point,index)=>{
    const a=path[Math.max(0,index-1)],b=path[Math.min(path.length-1,index+1)];
    return [index,...point,Math.atan2(a[0]-b[0],a[2]-b[2])];
  });
  trialNavigation={title:segment.name,mapId:segment.mapId,location:selectedStart.id,points,planned:true,smoothed:true};
  routes.following=trialNavigation;routes.progress=null;routes.render();
  canvas.focus();
}
function stopFollowingTrial(){
  if(routes.following===trialNavigation){routes.following=previousTrialNavigation;routes.progress=null;routes.render();}
  trialNavigation=previousTrialNavigation=null;
}
function telemetryState(){const power=powerMeter.sample(),heart=heartRateSensor.sample();return{active:joined&&locked&&ready&&!worldObjects?.ships.passenger&&!voyage.pending&&!fly&&!document.hidden,distance:rideSession.distance,gain:rideSession.gain,elevation:((rider.y-EYE_HEIGHT)*METRES_PER_WORLD_UNIT-Math.max(0,bikeFlight.height))*rideGradient.multiplier,speed:Math.max(0,velocity),cadence:powerMeter.selected&&power.fresh?power.cadence:null,power:powerMeter.selected?(power.fresh?power.power:null):riderPower(),heartRate:heart.fresh?heart.bpm:null,powerSource:powerMeter.selected?'sensor':autoPilot.enabled?'practice':'keyboard',position:ready&&!worldObjects?.ships.passenger&&!voyage.pending&&!fly?{x:rider.x+origin.x,z:rider.z+origin.z,mapId:selectedStart?.mapId}:null};}
function returnToMenu(show=true){
  mapFauna?.clear();
  failedLaunch=null;$('retry-world-load').hidden=true;
  refreshRelief=null;earthController?.abort();earthController=null;earthPosition=null;navigation=null;
  earthTextures?.dispose();earthTextures=null;
  coast?.dispose();coast=null;arch=null;
  horizon?.dispose();horizon=null;dolomitesTextures=null;
  localScenery?.dispose();localScenery=null;
  if(camera){camera.far=TERRAIN_CAMERA_FAR;camera.updateProjectionMatrix();}
  preview?.dispose();preview=null;course=null;$('vigo-nav').hidden=true;
  dockMenu.hide();dockVisits.reset();dockDeparture=null;
  questRide?.dispose();questRide=null;completedRoadQuests.clear();roadQuestLookup=null;roadQuestRetryAt=0;
  voyage.cancel();ferryWarmController.abort();aboardShipId=null;$('ship-hud').hidden=true;$('loading-title').textContent='Loading world';$('cancel-start').textContent='Back';launchEpoch++;pendingLaunch=null;autoJoinPending=false;$('ride-loading').hidden=true;if(segments){segments.running=false;segments.cancel();}segmentSigns?.dispose();
  chat?.stop();pause();if(captured)document.exitPointerLock();multiplayer?.leave();routes.following=null;routes.progress=null;joined=false;earthSun=null;worldTime=graphics.worldTime;refreshWorldClock();joiningRide=false;fly=false;resetScout();ready=false;courseEditor?.setEnabled(false);document.body.classList.remove('editing');document.body.classList.add('joining');areaAudio?.suspend();
  generation++;tilePacer?.reset();for(const controller of pending.values())controller.abort();pending.clear();for(const tile of tiles.values())disposeTile(tile);tiles.clear();failed.clear();raceCourse?.clear();worldObjects?.reset();if(worldObjects)worldObjects.location=null;minimapTiles?.clear();selectedStart=null;activePack=null;rideGradient.reset();liquidRenderer?.dispose();liquidRenderer=null;groundTextures?.dispose();groundTextures=null;ambientNpcs?.clear();tileIndex=new Map();streamedCenter='';currentSpeed=0;zoneTitles.reset();currentAreaId=0;currentAreaLabel='';rosterSignature='';$('online-riders').replaceChildren();$('minimap').getContext('2d').clearRect(0,0,210,174);sunShadows?.invalidate();
  $('ride-end-actions').hidden=true;
  const button=$('join-button');button.textContent=editorMode?'Open designer':'Start ride';button.type='submit';button.onclick=null;button.disabled=true;$('start-actions').append(button);$('pedal-button').disabled=true;$('edit-course').disabled=true;$('join-status').textContent='Choose a starting location';for(const start of document.querySelectorAll('[data-start]'))start.setAttribute('aria-pressed','false');$('join-panel').hidden=!show;routes.render();
}
$('take-screenshot').onclick=async event=>{
  if(!joined||!ready||!renderer)return;
  const button=event.currentTarget;
  button.disabled=true;
  try{
    await saveCameraScreenshot(canvas,()=>{
      const labels=[...multiplayer.remotes.values()].map(remote=>remote.tag?.sprite).filter(sprite=>sprite?.visible);
      for(const label of labels)label.visible=false;
      try{renderAtmosphere(()=>renderer.render(scene,camera));}
      finally{for(const label of labels)label.visible=true;}
    },selectedStart);
    toast('Screenshot downloaded.');
  }catch(error){toast(error.message);}
  finally{button.disabled=false;}
};
function endRide(){if(!joined)return;if(parked)setScout(false);const now=performance.now();rideRoute.stop(now,routes.options.getState());routes.stopForReset(null);const location=selectedStart,geo=earthPosition,summary=rideTelemetry.finish(now,telemetryState()),route=rideRoute.draft;const segmentResults=segments?.finish(now,segmentState())||[];returnToMenu(false);if(summary)showRideSummary(summary,location,{route,segmentResults,training,geo:location.id==='earth'?geo:null,saveRoute:(draft,title)=>routes.saveRide(draft,title,{geo:location.id==='earth'?geo:null})});else $('join-panel').hidden=false;}
async function joinRide(){
  if(!ready||joiningRide)return;const name=editorMode?'Designer':$('rider-name').value.replace(/\s+/gu,' ').trim();if(!name){$('rider-name').reportValidity();return;}
  const epoch=launchEpoch;joiningRide=true;bikeLightControl.reset();areaAudio?.unlock();$('join-button').disabled=true;$('join-status').textContent=editorMode?'Opening designer…':'Connecting riders…';$('loading-status').textContent=$('join-status').textContent;
  try{
    if(!stageActive&&!realRideEnabled&&!spawnSpread&&!editorMode&&!selectedStart.terrainOnly){const token=multiplayer.token,x=worldUnits((parseInt(token.slice(0,2),16)/255-.5)*6),z=worldUnits((parseInt(token.slice(2,4),16)/255-.5)*6),h=(selectedStart.requiresCityFloor||selectedStart.objectFloorAtSpawn)?(worldObjects?.heightAt(x,z,selectedStart.height)??null):ground(x,z);if(h!==null)rider.set(x,h+EYE_HEIGHT,z);spawnSpread=true;}
    multiplayer.onChat=(messages,time)=>{if(chat.active){chat.accept(messages,time);if(!chat.pending)chat.status.textContent='';}};
    if(stageActive||editorMode||selectedStart.terrainOnly&&!multiplayer.earthFrame)multiplayer.solo(name);else if(await multiplayer.join(name)===false)return;if(epoch!==launchEpoch)return;pendingLaunch=null;joined=true;if(useSharedClock())worldTime=multiplayer.worldMinute();refreshWorldClock();chat.start({token:multiplayer.token,name,sharedTransport:multiplayer.sharedHosting&&!editorMode});areaAudio?.start();areaAudio?.resume();rideSession.start(performance.now(),rider.y);if(bicycle?.computer)bicycle.computer.page='map';computerZoom=2;computerTime=-Infinity;firstPersonApproach=firstPersonCameraDistance=0;routes.render();$('join-panel').hidden=true;$('ride-loading').hidden=true;document.body.classList.remove('joining');canvas.focus();
    if(preview||course){
      $('vigo-nav').hidden=false;
      $('preview-links').hidden=!preview;
      $('tour-links').hidden=!course;
      $('tour-stop').hidden=!!course?.live;
      if(course?.live){
        $('tour-track').hidden=$('tour-vigo').hidden=true;
        $('island-label').hidden=false;
        $('island-label').textContent=course.title+' · '+(routes.following.metres/1000).toFixed(1)+' km';
      }else if(course){
        $('island-label').textContent='Sa Calobra · 110 km';
        const choice=$('tour-stop');
        $('tour-track').hidden=$('tour-vigo').hidden=!!course.island;
        $('island-label').hidden=!course.island;
        choice.replaceChildren(...course.stops.map(({index,label})=>
          new Option(label+' · '+(course.points[index][0]/1000).toFixed(1)+' km',String(index))));
        choice.value=String(course.stops.find(s=>s.index===Number(rideParams.get('stop')))?.index??0);
        choice.onchange=()=>location.assign((course.island?'?mallorca=1':'?gpx='+course.track)+'&stop='+choice.value);
        $('tour-track').value=String(course.track);
        $('tour-track').onchange=e=>location.assign('?gpx='+e.target.value);
      }
      for(const a of $('vigo-nav').querySelectorAll('a'))a.toggleAttribute('aria-current',a.search==='?vigo='+(previewStart||'start'));
    }
    if(questRide)toast('Ride up to a gold ! to review a quest. Press Accept when ready.',6000);
    if(editorMode){$('edit-course').disabled=false;setFly(true);}
    else{const now=performance.now();rollingResistance=ROAD_CRR;offroad=0;rideTelemetry.start(now,telemetryState());segments.start({mapId:selectedStart.mapId,player:name,riderWeight:riderKg,token:multiplayer.token,now});rideRoute.start(selectedStart.id,name,now,routes.options.getState());rideRoute.draft.token=multiplayer.token;const button=$('join-button');button.textContent='End Ride';button.type='button';button.disabled=false;button.onclick=endRide;$('ride-end-actions').prepend(button);$('ride-end-actions').hidden=false;$('pedal-button').disabled=false;if(stageActive||realRideEnabled||preview||course)pause();else activate(false);}
  }catch(error){if(epoch===launchEpoch){$('ride-loading').hidden=true;$('join-panel').hidden=false;$('join-status').textContent=error.message;$('join-button').disabled=false;toast(error.message);}}finally{if(epoch===launchEpoch)joiningRide=false;}
}
$('join-form').addEventListener('submit',e=>{e.preventDefault();if(pendingLaunch)beginRide(pendingLaunch.location,pendingLaunch.spawn,pendingLaunch.route,pendingLaunch.quests);else routePlanner.open();});$('summary-close').onclick=()=>{closeRideSummary();$('summary-panel').hidden=true;$('join-panel').hidden=false;$('rider-name').focus();};
const pedalButton=$('pedal-button');
pedalButton.addEventListener('pointerdown',e=>{e.preventDefault();if(waterSettingsPanel?.visible)return;if(e.button!==0||!ready||!joined)return;if(!locked)activate(false);pedalPointers.add(e.pointerId);pedalSteering.start(e.pointerId,e.clientX,e.clientY);pedalState();pedalButton.setPointerCapture(e.pointerId);});
pedalButton.addEventListener('pointermove',e=>{if(!pedalPointers.has(e.pointerId))return;e.preventDefault();pedalSteering.move(e.pointerId,e.clientX,e.clientY);pedalState();});
for(const event of ['pointerup','pointercancel','lostpointercapture'])pedalButton.addEventListener(event,e=>{pedalPointers.delete(e.pointerId);pedalSteering.end(e.pointerId);pedalState();});
pedalButton.addEventListener('contextmenu',e=>e.preventDefault());
for(const event of ['keydown','keyup'])pedalButton.addEventListener(event,e=>{if(e.code==='Space'&&rideControlsAvailable()){e.preventDefault();e.stopPropagation();if(event==='keydown'&&!e.repeat)jumpBike();return;}if(e.code!=='Enter')return;e.preventDefault();e.stopPropagation();if(!ready||!joined)return;if(event==='keydown'){if(!locked)activate(false);pedalPointers.add(e.code);}else pedalPointers.delete(e.code);pedalState();});
pedalButton.addEventListener('blur',()=>{pedalPointers.delete('Enter');pedalState();});
$('edit-course').onclick=()=>{if(editorMode)returnToMenu();};
canvas.addEventListener('contextmenu',event=>{if(fly)event.preventDefault();});
canvas.addEventListener('click',async event=>{if(waterSettingsPanel?.visible)return;
  const computer=bicycle?.computer;
  if(computer?.root.visible&&!captured&&rideControlsAvailable()){
    const rect=canvas.getBoundingClientRect();
    computerPointer.set(2*(event.clientX-rect.left)/rect.width-1,1-2*(event.clientY-rect.top)/rect.height);
    computerRay.setFromCamera(computerPointer,camera);
    const key=computer.keyAt(computerRay);
    if(key>=0&&useComputerKey(key))return;
  }if(event.pointerType==='touch'||event.sourceCapabilities?.firesTouchEvents){if(ready&&joined&&!locked)activate(false);return;}if(fly){if(!locked)activate(false,{keepView:true});if(parked)captureScoutMouse();return;}if(!ready||!joined||captured)return;try{if(!canvas.requestPointerLock){dragFallback();return;}await canvas.requestPointerLock();}catch{dragFallback();}});
document.addEventListener('pointerlockchange',()=>{captured=document.pointerLockElement===canvas;if(captured)activate(true,{keepView:fly});else releaseRideInput();});
document.addEventListener('pointerlockerror',dragFallback);
document.addEventListener('mousemove',e=>{if(locked&&captured)look(e.movementX,e.movementY);});
canvas.addEventListener('pointerdown',e=>{if(e.pointerType==='touch'){if(!joined||!ready||fly)return;e.preventDefault();if(!locked)activate(false);touchCamera.start(e.pointerId,e.clientX,e.clientY);try{canvas.setPointerCapture(e.pointerId);}catch{}return;}if(fly&&e.button===2){e.preventDefault();if(!locked)activate(false);dragLook={x:e.clientX,y:e.clientY};canvas.setPointerCapture(e.pointerId);return;}if(!fly&&locked&&!captured&&e.button===0){dragLook={x:e.clientX,y:e.clientY};canvas.setPointerCapture(e.pointerId);}});
canvas.addEventListener('pointermove',e=>{if(e.pointerType==='touch'){if(joined&&ready&&!fly){e.preventDefault();const delta=touchCamera.move(e.pointerId,e.clientX,e.clientY);if(delta)scrollCamera(delta);}return;}if(locked&&!captured&&dragLook){look(e.clientX-dragLook.x,e.clientY-dragLook.y);dragLook={x:e.clientX,y:e.clientY};}});
for(const type of ['pointerup','pointercancel','lostpointercapture'])canvas.addEventListener(type,e=>{touchCamera.end(e.pointerId);dragLook=null;});
window.addEventListener('pointerdown',()=>{areaAudio??=new AreaAudio();areaAudio.unlock();},{capture:true,passive:true});
window.addEventListener('keydown',e=>{if(waterSettingsPanel?.visible){if(e.code==='Escape'){e.preventDefault();waterSettingsPanel.close();}return;}if(dockMenu.visible){if(e.code==='Escape')dockMenu.hide();return;}if(!bikeFitPanel.hidden){if(e.code==='Escape')closeBikeFit();return;}if(routePlanner?.visible){if(e.code==='Escape'||e.code==='KeyM'&&!e.repeat)routePlanner.close();return;}if(joined)areaAudio?.unlock();if(!$('summary-panel').hidden){if(e.code==='Escape')$('summary-close').click();return;}if(!$('power-panel').hidden){if(e.code==='Escape')closePowerMeter();return;}if(e.code==='Escape'&&!$('ride-loading').hidden){$('cancel-start').click();return;}if(e.code==='Escape'&&!$('routes-panel').hidden){routes.close();return;}if(e.target.closest?.('input,textarea,select,[contenteditable=true]'))return;if(e.target.closest?.('button')&&['Space','Enter'].includes(e.code))return;if((e.code==='KeyG'||e.code==='KeyY')&&e.shiftKey&&!e.ctrlKey&&!e.altKey&&!e.metaKey&&!e.repeat&&localScenery&&rideControlsAvailable()){
  e.preventDefault();
  const control=$(e.code==='KeyY'?'tree-mode':'grass-mode');
  control.selectedIndex=(control.selectedIndex+1)%control.options.length;
  control.dispatchEvent(new Event('change'));
  toast((e.code==='KeyY'?'Trees & shrubs · ':'Grass · ')+control.selectedOptions[0].textContent,2000);
  return;
}if(!editorMode&&e.code==='KeyF'&&e.shiftKey&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&joined&&ready&&$('routes-panel').hidden){
  e.preventDefault();if(!e.repeat)setScout(!parked);return;
}if(fly&&courseEditor?.handleKey(e))return;if(['Equal','NumpadAdd','Minus','NumpadSubtract'].includes(e.code)){e.preventDefault();const zoomIn=e.code==='Equal'||e.code==='NumpadAdd';if(joined&&ready&&!chase&&!fly)useComputerKey(zoomIn?0:2);else zoomMap(zoomIn?-1:1);return;}if(!fly&&e.code==='KeyE'&&!e.repeat&&ready&&joined&&actOnShip()){e.preventDefault();return;}if(ergMode&&(e.code==='KeyQ'||e.code==='KeyE')&&rideControlsAvailable()){e.preventDefault();if(!e.repeat)shiftGear(e.code==='KeyQ'?-1:1);return;}if(e.code==='KeyM'&&!e.repeat&&ready&&joined&&$('routes-panel').hidden){e.preventDefault();if(e.shiftKey||!useComputerKey(1))routePlanner.open();return;}if(e.code==='KeyP'&&!e.repeat){if(ready&&joined){e.preventDefault();flagGeometryIssue();}return;}if(!$('routes-panel').hidden)return;if(!ready||!joined)return;if(e.code==='KeyL'&&!e.repeat&&!fly){e.preventDefault();toggleBikeLightOverride();return;}if(e.code==='Escape'){releaseRideInput();if(captured)document.exitPointerLock();return;}if(['KeyW','KeyA','KeyS','KeyD','ArrowUp','ArrowLeft','ArrowDown','ArrowRight','KeyQ','KeyE','ShiftLeft','ShiftRight'].includes(e.code)){e.preventDefault();if(!locked)activate(false);keys.add(e.code);}if(!fly&&(e.code==='Space'||e.code==='KeyZ')){e.preventDefault();if(!e.repeat)jumpBike();}if(!fly&&!editorMode&&!e.repeat&&['KeyF','BracketLeft','BracketRight'].includes(e.code)){e.preventDefault();shiftGear(e.code==='KeyF'?'front':e.code==='BracketRight'?1:-1);}if(editorMode&&!e.repeat&&e.code==='KeyF')returnToMenu();if(!fly&&!e.repeat&&e.code==='KeyV')toggleCamera();if(!e.repeat&&e.code==='KeyT')retryDownloads();});
window.addEventListener('keyup',e=>keys.delete(e.code));window.addEventListener('blur',()=>{releaseRideInput();if(captured)document.exitPointerLock();});document.addEventListener('pointerdown',()=>{if(joined)areaAudio?.unlock();});document.addEventListener('visibilitychange',()=>{if(document.hidden){segments?.cancel();questProgress.save();touchCamera.reset();questRide?.suspend();pause();trainerControl.suspend();controllers.suspend();powerMeter.suspend();heartRateSensor.suspend();areaAudio?.suspend();keys.clear();releasePedal();multiplayer?.suspend();}else{controllers.resume();powerMeter.resume();heartRateSensor.resume();areaAudio?.resume();multiplayer?.resume();if(joined&&ready&&!voyage.pending)activate(false,{focus:false});}});
window.addEventListener('online',()=>multiplayer?.resume());window.addEventListener('offline',()=>multiplayer?.suspend('Offline · waiting for network'));
window.addEventListener('pageshow',e=>{if(e.persisted){controllers.resume();powerMeter.resume();heartRateSensor.resume();areaAudio?.resume();multiplayer?.resume();}});
window.addEventListener('resize',()=>{if(!renderer)return;renderer.setSize(innerWidth,innerHeight);camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();});
if(new URLSearchParams(location.search).has('shadow-test')){
  const panel=document.createElement('fieldset');
  panel.style.cssText='position:fixed;z-index:1000;top:3.5rem;left:.75rem;padding:.4rem .6rem;color:#fff;background:#20242a';
  const legend=document.createElement('legend');
  legend.textContent='Near scenery shadow faces';
  panel.append(legend);
  for(const [mode,label] of [['default','Game default'],['front','Front'],['back','Back'],['both','Both']]){
    const button=document.createElement('button');
    button.type='button';
    button.textContent=label;
    button.setAttribute('aria-pressed',String(mode==='default'));
    button.addEventListener('click',()=>{
      if(!sunShadows){toast('Shadows unavailable');return;}
      sunShadows.setNearCasterFaces(mode);
      for(const choice of panel.querySelectorAll('button'))choice.setAttribute('aria-pressed',String(choice===button));
      button.blur();
    });
    panel.append(button);
  }
  document.body.append(panel);
}
function shadowTargets(dynamicOnly=false){
  const dynamicRoots=[...ambientNpcs?.live.values()||[]].map(npc=>npc.root);
  const records=worldObjects?.models.values()||[];
  for(const record of records)if(record.animation)dynamicRoots.push(...record.animation.roots);
  for(const model of [bicycle,horse])if(model?.root)dynamicRoots.push(model.root);
  for(const remote of multiplayer?.remotes.values()||[])if(remote.bike?.root)dynamicRoots.push(remote.bike.root);
  if(dynamicOnly)return{dynamicRoots};

  const terrain=[...tiles.values()].flatMap(tile=>tile.mesh.userData.renderMeshes);
  const receivers=[...terrain],casters=[],headlightCasters=[];
  for(const group of localScenery?.root.children||[])for(const mesh of group.children){
    if(vegetationShadowSource(mesh)){
      // Shadow passes toggle mesh flags. Retain the source across passes.
      receivers.push(mesh);
      if(mesh.visible&&mesh.count){casters.push(mesh);headlightCasters.push(mesh);}
      continue;
    }
    if(mesh.receiveShadow)receivers.push(mesh);
    if(mesh.castShadow)mesh.userData.sceneryShadowSource=true;
    if(mesh.userData.sceneryShadowSource)casters.push(mesh);
  }
  for(const mesh of preview?.root.children||[]){
    if(mesh.receiveShadow)receivers.push(mesh);
    if(mesh.castShadow&&!mesh.isInstancedMesh&&mesh.name!=='Graded carriageway')mesh.userData.sceneryShadowSource=true;
    if(mesh.userData.sceneryShadowSource)casters.push(mesh);
  }
  for(const mesh of terrain){
    mesh.userData.shadowCategory='terrain';
    mesh.castShadow=false;
  }
  for(const record of worldObjects?.models.values()||[]){
    if(!record.loaded||record.disposed||record.animation)continue;
    const category=shadowCategory(record.info);
    for(const mesh of record.meshes){
      mesh.userData.shadowCategory=category;
      mesh.castShadow=false;
      if(castsSceneryShadow(category))casters.push(mesh);
      headlightCasters.push(mesh);
      receivers.push(mesh);
    }
  }
  for(const root of dynamicRoots)root.traverse(mesh=>{if(mesh.isMesh)receivers.push(mesh);});
  return{casters,headlightCasters,receivers,dynamicRoots};
}
function handleRenderCommand(message){
  const roads=/^\/?roads\s+debug(?:\s+(on|off))?$/i.exec(message.trim());
  if(roads){
    const enabled=localScenery?.setRoadDebug(roads[1]?roads[1].toLowerCase()==='on':undefined);
    toast(enabled==null?'Start an OSM ride first':enabled?'Roads yellow / paths green / bridges cyan / tunnels pink / rails orange / junctions white':'Road overlay off');
    return true;
  }
  const command=renderCommand(message);if(!command)return false;if(command.kind==='water-settings'){queueMicrotask(()=>waterSettingsPanel?.open());return true;}if(command.kind==='bloom-intensity'){
  if(command.error)toast(command.error);
  else if(atmosphereUnavailable)toast('Bloom is unavailable on this renderer.');
  else{setBloomParameter('strength',command.value/100);toast('Bloom strength '+graphics.bloomStrength);}
  return true;
}if(command.kind==='bloom-parameter'){
  if(command.error)toast(command.error);
  else if(atmosphereUnavailable)toast('Bloom is unavailable on this renderer.');
  else{
    if(command.value!==undefined)setBloomParameter(command.parameter,command.value);
    toast('Bloom '+command.parameter+' '+graphics[BLOOM_PARAMETERS[command.parameter].key]);
  }
  return true;
}if(command.kind==='time'){
  if(command.error)toast(command.error);
  else if(useSharedClock()){
    sharedRoads.setTime(command.minute).then(({worldClock})=>{
      if(!worldClock)throw Error('The server did not save the world time.');
      multiplayer.acceptWorldClock(worldClock);
      toast('World time set to '+worldTimeLabel(worldClock.minute)+' for all riders.');
    }).catch(error=>toast(error.message));
  }
  else {setWorldTime(command.minute);toast('World time set to '+worldTimeLabel(command.minute));}
  return true;
}if(command.kind==='atmosphere'){
  if(atmosphereUnavailable&&['bloom','canopyShafts'].includes(command.setting)){toast('This effect is unavailable on this renderer.');return true;}
  applyGraphics({...graphics,[command.setting]:command.enabled});
  const label={bloom:'Bloom',canopyShafts:'Volumetric lighting',circularFog:'Circular fog',zoneFog:'Zone fog',streetlamps:'Streetlamps',cameraIncline:'Camera incline'}[command.setting];
  toast(label+(command.enabled?' on':' off'));
  return true;
}if(command.kind==='shadow-near-faces'){
  sunShadows?.setNearCasterFaces(command.mode);
  toast(sunShadows?'Near scenery shadow faces: '+command.mode:'Shadows unavailable');
  return true;
}if(command.kind==='shadow-map'){
  sunShadows?.setMapMode(command.mode);
  toast(sunShadows?'Sun shadow maps: '+command.mode:'Shadows unavailable');
  return true;
}if(command.kind==='shadows'){sunShadows?.setEnabled(command.enabled);graphics.shadows=command.enabled;saveRenderSettings(graphics);renderGraphics();toast(sunShadows?.describe()||'Shadows unavailable');}else if(command.kind==='shadow-setting'){if(command.error)toast(command.error,7000);else{applyGraphics({...graphics,[shadowGraphics[command.setting]]:command.value});toast(sunShadows?.describe()||'Shadows unavailable',7000);}}else if(command.kind==='shadow-settings')toast(sunShadows?.describe()||'Shadows unavailable',8000);else{applyGraphics({...graphics,...distances({drawDistance:command.radius})});toast('Terrain range '+graphics.renderDistance+' m');}return true;}
function retryDownloads(){areaAudio?.retry();minimapTiles?.retry();worldObjects?.retry();failed.clear();if(tilePacer){for(const t of tiles.values())if(t.textureError){t.textureError=false;t.textureRetryAt=0;}updateTerrain();return;}const queue=[...tiles.values()].filter(t=>t.textureError);const retry=async()=>{while(queue.length){const t=queue.shift();t.textureError=false;t.textureController=new AbortController();await loadGround(t,t.textureController.signal);}};retry();retry();updateTerrain();}
window.addEventListener('pagehide',event=>{if(!event.persisted){coast?.traffic?.dispose();voyage.cancel();ferryWarmController.abort();gpuProfiler?.dispose();rideProfiler.dispose();shaderWarmup?.dispose();sceneLoadFades?.dispose();}questProgress.save();questRide?.suspend();autoPilot.stop();keys.clear();releasePedal();if(event.persisted){trainerControl.suspend();controllers.suspend();heartRateSensor.suspend();powerMeter.suspend();areaAudio?.suspend();multiplayer?.suspend();return;}chat?.dispose();waterSettingsPanel?.dispose();closeRideSummary();routePlanner?.dispose();questRide?.dispose();levelUpSprite?.dispose();trainerControl.dispose();controllerUnlock.dispose();controllers.dispose();powerMeter.dispose();heartRateSensor.dispose();areaAudio?.dispose();minimapTiles?.dispose();segmentSigns?.dispose();courseEditor?.dispose();raceCourse?.dispose();worldObjects?.dispose();multiplayer?.dispose();generation++;tilePacer?.reset();for(const c of pending.values())c.abort();for(const t of tiles.values())disposeTile(t);tiles.clear();localScenery?.dispose();mapFauna?.dispose();horse?.dispose();mounts?.dispose();mounts=null;bicycle?.dispose();bikeLightPool?.dispose();liquidRenderer?.dispose();skybox?.dispose();snowfall?.dispose();groundTextures?.dispose();material?.dispose();sunShadows?.dispose();atmosphere?.dispose();directionalFog?.dispose();fogCulling?.dispose();renderer?.dispose();assetDecoders.dispose();});
function zoomMap(direction){const i=MINIMAP_ZOOM_LEVELS.indexOf(mapRadius),last=navigation?MINIMAP_ZOOM_LEVELS.length-1:MINIMAP_ZOOM_LEVELS.indexOf(500);mapRadius=MINIMAP_ZOOM_LEVELS[Math.max(0,Math.min(last,i+direction))];$('map-range').textContent=mapRadius>=1000?(mapRadius/1000)+' km':mapRadius+' m';$('minimap').setAttribute('aria-label',`Rotating minimap, ${mapRadius} metre radius`);}
routes=new Routes({getState:()=>ready&&joined&&!worldObjects?.ships.passenger&&!voyage.pending&&!fly?{x:rider.x+origin.x,y:rider.y-EYE_HEIGHT,z:rider.z+origin.z,heading,mapId:selectedStart.mapId}:null,getLocation:()=>selectedStart,getAuthor:()=>$('rider-name').value.trim()||'Rider',getToken:()=>multiplayer.token,getGeo:()=>selectedStart?.id==='earth'?earthPosition:null,refreshLocal:()=>routePlanner?.refreshRouteMenu(),isJoined:()=>joined,onOpen:openRideMenu,onFollow:route=>{if(!joined)return beginRide(route.location,route.points[0],route);else if(selectedStart.id!==route.location){toast('Choose this route before joining a ride.');return false;}return true;},notify:toast});
let minimapNetwork;
function playerMapMarker(){
  if(!ready||!joined||!selectedStart)return null;
  return {
    mapId:selectedStart.mapId,point:[rider.x+origin.x,rider.y,rider.z+origin.z],
    heading:fly?heading+lookYaw:heading,color:riderColors.get(multiplayer?.id||'local')
  };
}
function ridePosition(){
  if(worldObjects?.ships.passenger||voyage.pending)return null;
  const state=routes.options.getState();
  return state&&!selectedStart.room?{mapId:selectedStart.mapId,point:[state.x,state.y,state.z]}:null;
}
function loadMinimapNetwork(location){
  minimapNetwork=null;
  if(location.mapId===DOLOMITES_ID)return;
  legacyNetwork(location.mapId).then(graph=>{
    if(selectedStart===location)minimapNetwork=graph.data;
  }).catch(error=>console.warn('Minimap road network',error));
}
const sharedRoads=new SharedRoads();
routePlanner=new EarthMenu({
  joined:()=>joined,
  playLegacy:route=>routes.followSaved(route),
  shareLegacy:route=>routes.shareRide(route),
  position:()=>earthPosition?.(rider.x+origin.x,rider.z+origin.z),
  route:()=>earthPosition&&routes.following?.points.map(([,x,,z])=>earthPosition(x,z)),
  routingProvider:()=>routes.following?.routingProvider,
  follow:request=>{
    if(!joined||!ready||!earthPosition?.project||fly||voyage.pending||worldObjects?.ships.passenger)
      throw Error('Return to your bicycle before following a route.');
    if(trialNavigation||questRide?.current)throw Error('Finish your active challenge before following a new route.');
    const route=trackRoute(request,{project:earthPosition.project});
    stopAutoPilot();routes.following=route;routes.progress=null;routes.render();
    toast('Following planned route. Enable Auto pilot if desired.');canvas.focus();
    return true;
  },
  onOpen:()=>{openRideMenu();routes.close();$('power-panel').hidden=true;},
  start:request=>{
    routes.close();
    if(!$('rider-name').value.trim())$('rider-name').value='Rider';
    beginRide('dolomites',null,request.preset?request:{earth:request});
  }
});
async function legacyNetwork(id){
  const {graph,roads,removed,defaults}=await sharedRoads.network(id);
  const edits=new RoadEdits(defaults);
  edits.shared=roads;edits.removed=removed;
  return patchedRoadPlanner(graph,edits.roadsForGraph(graph),removed);
}
chat=new WorldChat({onCommand:message=>flyCommand(message,setScout)||sharedRoads.command(message,text=>{toast(text);})||handleRenderCommand(message),canOpen:()=>!waterSettingsPanel?.visible&&joined&&ready&&bikeFitPanel.hidden&&$('summary-panel').hidden&&$('power-panel').hidden&&$('routes-panel').hidden&&!routePlanner?.visible&&(!fly||Boolean(parked)),onOpen:()=>{keys.clear();releasePedal();controllers.release();dragLook=null;if(captured)document.exitPointerLock();},onClose:()=>canvas.focus()});
segments=new Segments({
  sharedRoads,onCatalog:(catalog,definitions)=>{
    ambientNpcs?.setTrialActors(definitions);
    if(selectedStart)segmentSigns?.setMap(selectedStart.mapId,catalog);
    routePlanner.draw();
  },
  onTrial:followTrial,onTrialEnd:stopFollowingTrial,
  notify:toast,onChange:results=>{if(!$('summary-panel').hidden)renderSegmentResults(results);}
});
void segments.ready.then(()=>routePlanner.draw());
start();

waterSettingsPanel=new WaterSettingsPanel(document,{read:()=>waterTuning,onChange:settings=>{waterTuning=saveWaterSettings(settings);liquidRenderer?.setSettings(waterTuning);worldObjects?.setWaterSettings(waterTuning);},onOpen:openRideMenu,onClose:()=>canvas.focus()});
const lobby=new OnlineLobby({colors:riderColors,isVisible:()=>!joined&&!joiningRide&&!$('join-panel').hidden&&$('summary-panel').hidden,areaNames:()=>areaAudio?.manifest?.areas});

function flagGeometryIssue(){if(!joined||!selectedStart){toast('Start a ride to report a geometry issue.');return;}const report=geometryIssueReport({position:geometryPosition(rider,origin,EYE_HEIGHT),mapId:selectedStart.mapId,area:$('current-area').textContent,worldObjects,graphics,camera});const {x,z}=report.position;if(earthPosition)report.geographic=earthPosition(x,z);report.nearbyBuildings=localScenery?.nearbyBuildings?.(x,z)??[];saveGeometryIssue(report);toast('Geometry report saved - '+gpsCoordinateLabel(report.position,earthPosition),7000);}
$('report-geometry').onclick=flagGeometryIssue;








