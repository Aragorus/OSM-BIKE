import {continents} from './continents.js?v=0.1.0-alpha.3-outland';
import {configureContinentSource,fetchAsset} from './assets.js?v=0.1.0-alpha.3-outland';
import {decodeAsset} from './asset-decode.js?v=ride-balance1';
import {heightAt, TILE_SIZE} from './adt.js?v=river3';
import {worldTile} from './tile-window.js?v=0.1.0-alpha.3-outland';
import {validAssetVersion} from './asset-sources.js?v=0.1.0-alpha.3-outland';
import {LazyModelCatalog} from './lazy-model-catalog.js?v=0.1.0-alpha.3-outland';

const packs = new Map();
const fileId = id => Number.isInteger(id) && id > 0 && id <= 0xffffffff;
const coordinate = n => Number.isInteger(n) && n >= 0 && n < 64;
const record = value => value && typeof value === 'object' && !Array.isArray(value);

const HEIGHT_CACHE_TILES = 6;

export function createContinentPack(mapId, value, {baseUrl} = {}) {
  const continent = continents.get(mapId);
  const invalid = detail => Error(`${continent.name} dataset: ${detail}`);
  const {schema, format, scope, source, revision, terrain, minimap, objects, labels, areas, delivery = 'local'} = value ?? {};
  const build = terrain?.build;
  if (!continent?.pack || schema !== 1 || value.mapId !== mapId || scope !== 'mainland' ||
      format !== 'split-adt-v18' || typeof source !== 'string' || !source.trim() ||
      !validAssetVersion(revision) || !validAssetVersion(build) || !['local','wago-casc'].includes(delivery) ||
      minimap?.build !== build || objects?.build !== build || terrain.tileSize !== TILE_SIZE)
    throw Error('Invalid continent pack identity, build or terrain format.');
  if (!Array.isArray(terrain.tiles) || terrain.tiles.length < 1 || terrain.tiles.length > 4096 ||
      !Array.isArray(terrain.textures) || !record(minimap.tiles) || !record(objects.tiles) ||
      !record(objects.files) || !record(objects.models) || !Array.isArray(labels?.zones) ||
      (labels.places !== undefined && !Array.isArray(labels.places)) || (areas !== undefined && !record(areas)))
    throw invalid('missing terrain, minimap, object or label catalogs.');

  const textures = new Set(terrain.textures.map(texture => texture?.fileDataID));
  if (textures.size !== terrain.textures.length || ![...textures].every(fileId))
    throw invalid('invalid ground texture IDs.');
  for (const [id, file] of Object.entries(objects.files)) {
    if (!fileId(Number(id)) || id !== String(Number(id)) || !Number.isInteger(file?.maxBytes) ||
        file.maxBytes < 1 || file.maxBytes > 64 * 1024 * 1024)
      throw invalid('invalid object file descriptor.');
  }
  for (const [id, model] of Object.entries(objects.models)) {
    const valid = fileId(Number(id)) && typeof model?.name === 'string' &&
      (model.type === 'm2' && objects.files[id] && objects.files[model.skin] &&
       Array.isArray(model.textures) && model.textures.every(texture => texture === 0 || objects.files[texture]) ||
       model.type === 'wmo' && Array.isArray(model.groups) && model.groups.length > 0 &&
       model.groups.every(group => objects.files[group?.file]) && Array.isArray(model.materials) &&
       model.materials.every(material => !material?.texture || objects.files[material.texture]));
    if (!valid) throw invalid('invalid M2 or WMO model descriptor.');
  }

  const tiles = new Map();
  const zones = new Set(continent.zones);
  for (const tile of terrain.tiles) {
    const key = `${tile?.x}/${tile?.y}`;
    const namespaced = `${mapId}/${key}`;
    const texture = tile?.texture;
    const placement = objects.tiles[namespaced];
    if (tile?.mapId !== mapId || !coordinate(tile.x) || !coordinate(tile.y) || tiles.has(key) ||
        !zones.has(tile.zone) || !fileId(tile.fileDataID) || !Number.isInteger(tile.terrainFlags) ||
        !fileId(texture?.fileDataID) || !Array.isArray(texture.diffuseIDs) ||
        !texture.diffuseIDs.every(id => textures.has(id)) || !fileId(minimap.tiles[namespaced]) ||
        !fileId(placement) || !objects.files[placement])
      throw invalid('invalid or incomplete mainland tile ' + key + '.');
    tiles.set(key, tile);
  }
  if (Object.keys(minimap.tiles).length !== tiles.size || Object.keys(objects.tiles).length !== tiles.size)
    throw invalid('minimap and object coverage must match the terrain coverage.');

  function tileAt(x, z) {
    const tile = worldTile(x, z);
    return tiles.get(`${tile.x}/${tile.y}`);
  }
  const suppliedZones = new Set(terrain.tiles.map(tile => tile.zone));
  const zoneNames = new Set(labels.zones.map(zone => zone?.name));
  const validLabel = label => typeof label?.name === 'string' && label.name.trim() &&
    Number.isFinite(label.x) && Number.isFinite(label.z) && tileAt(label.x, label.z);
  if (zoneNames.size !== labels.zones.length || zoneNames.size !== suppliedZones.size ||
      !labels.zones.every(zone => validLabel(zone) && tileAt(zone.x, zone.z).zone === zone.name) ||
      !(labels.places ?? []).every(validLabel))
    throw invalid('labels must match the supplied mainland tiles.');

  const xs = terrain.tiles.map(tile => tile.x);
  const ys = terrain.tiles.map(tile => tile.y);
  const bounds = {
    minX: (31 - Math.max(...xs)) * TILE_SIZE, maxX: (32 - Math.min(...xs)) * TILE_SIZE,
    minZ: (31 - Math.max(...ys)) * TILE_SIZE, maxZ: (32 - Math.min(...ys)) * TILE_SIZE
  };
  const directory = baseUrl ? new URL('./',baseUrl) : new URL(`./data/continents/${mapId}/`, import.meta.url);
  if(value.creatures&&(value.creatures.catalog!=='creatures/catalog.json'||value.creatures.build!==build))throw invalid('invalid creature catalog.');
  if(value.environment&&(value.environment.catalog!=='environment/catalog.json'||value.environment.build!==build))throw invalid('invalid environment catalog.');
  const overview = value.overview ?? 'overview.webp';
  if (typeof overview !== 'string' || !/^overview(?:-[A-Za-z0-9._-]+)?\.(?:png|webp)$/.test(overview))
    throw invalid('invalid overview filename.');
  const query = new URLSearchParams({build, revision});
  const heightTiles = new Map();
  const remoteIds = new Map();
  if (delivery === 'wago-casc') {
    for (const id of textures) remoteIds.set(id, 'file');
    for (const id of Object.keys(objects.files)) remoteIds.set(Number(id), 'file');
    for (const id of Object.values(minimap.tiles)) remoteIds.set(id, 'file');
    for (const tile of tiles.values()) remoteIds.set(tile.texture.fileDataID, 'file');
    for (const tile of tiles.values()) remoteIds.set(tile.fileDataID, 'terrain');
    configureContinentSource(mapId, build, revision, remoteIds, {relayFallback:value.relayFallback!==false});
  }
  function validateTerrain(data, tile) {
    const east = (32 - tile.x) * TILE_SIZE;
    const north = (32 - tile.y) * TILE_SIZE;
    for (const chunk of data.chunks) {
      if (chunk.east > east + 0.02 || chunk.east <= east - TILE_SIZE + 0.02 ||
          chunk.north > north + 0.02 || chunk.north <= north - TILE_SIZE + 0.02)
        throw invalid(`ADT coordinates disagree with tile ${tile.x}/${tile.y}.`);
    }
    return data;
  }
  function assetUrl(id) {
    if (!fileId(id)) throw invalid('invalid asset ID.');
    if (delivery === 'local') return new URL(`assets/${id}.bin?${query}`, directory).href;
    const kind = remoteIds.get(id);
    if (!kind) throw invalid('asset ID is outside the manifest.');
    const params = new URLSearchParams(query);
    params.set('path', `/api/continent/${mapId}/${kind}/${id}`);
    return './relay.php?' + params;
  }
  objects.pending??={};
  const lazyModels=delivery==='wago-casc'?new LazyModelCatalog({
    pending:objects.pending,models:objects.models,files:objects.files,
    register:ids=>{for(const id of ids){if(!fileId(id))throw invalid('invalid scenery dependency ID.');remoteIds.set(id,'file');}},
    fetchBytes:async id=>{const response=await fetchAsset(assetUrl(id));if(!response.ok)throw invalid(`scenery ${id}: HTTP ${response.status}.`);return response.arrayBuffer();},
    decode:(type,bytes)=>decodeAsset(type,[bytes])
  }):null;
  async function groundHeight(x, z, signal) {
    const tile = tileAt(x, z);
    if (!tile) return null;
    const key = `${tile.x}/${tile.y}`;
    let data = heightTiles.get(key);
    if (!data) {
      const response = await fetchAsset(assetUrl(tile.fileDataID), signal);
      if (!response.ok) throw invalid(`terrain tile ${key}: HTTP ${response.status}.`);
      data = validateTerrain(await decodeAsset('terrain', [await response.arrayBuffer()], {signal}), tile);
    }
    heightTiles.delete(key);
    heightTiles.set(key, data);
    if (heightTiles.size > HEIGHT_CACHE_TILES) heightTiles.delete(heightTiles.keys().next().value);
    return heightAt(data, x, z);
  }
  let environmentRequest;
  const pack={
    terrain, minimap, objects: {...objects, minimumBuildingSpanMetres: 0, buildingDistance: 650, sceneryDistance: 220},
    labels, areas: areas ?? {}, bounds, tiles, tileAt, validateTerrain, assetUrl, groundHeight,lazyModels,
    creatureCatalogUrl:value.creatures?new URL(value.creatures.catalog,directory).href:null,
    environment:null,
    loadEnvironment(){
      if(!value.environment)return Promise.resolve(null);
      if(!environmentRequest)environmentRequest=(async()=>{
        const response=await fetchAsset(new URL(value.environment.catalog,directory).href);
        if(!response.ok)throw invalid('environment HTTP '+response.status);
        const data=await response.json();
        if(data.schema!==1||data.mapId!==mapId||data.build!==build||data.audio?.build!==build||!Array.isArray(data.lighting)||data.lighting.length!==6)throw invalid('mismatched environment catalog.');
        pack.registerAssetFiles([...Object.keys(data.audio.files),...Object.values(data.sky).map(v=>v?.fileDataID).filter(Boolean),...Object.keys(data.sky.regionalFiles)].map(Number));
        for(const d of Object.values(data.groundDetail.doodads)){
          if(!fileId(d.file))throw invalid('invalid ground detail model.');
          objects.pending[d.file]??={type:'m2',name:'world/nodxt/detail/native-'+d.file+'.m2',groundEffect:true};
        }
        for(const texture of terrain.textures)if(data.textureNames?.[texture.fileDataID])texture.name=data.textureNames[texture.fileDataID];
        terrain.groundDetail=data.groundDetail;pack.environment=data;return data;
      })().catch(error=>{environmentRequest=null;throw error;});
      return environmentRequest;
    },
    registerAssetFiles:ids=>{for(const id of ids){if(!fileId(id))throw invalid('invalid creature dependency ID.');remoteIds.set(id,'file');}},
    overviewUrl: new URL(`${overview}?${query}`, directory).href
  };
  return pack;
}

export async function loadContinentPack(mapId) {
  const continent = continents.get(mapId);
  if (!continent) throw Error('Choose a continent.');
  if (!continent.pack) return null;
  let request = packs.get(mapId);
  if (!request) {
    request = (async () => {
      const preview = new URLSearchParams(globalThis.location?.search ?? '').get('preview') === String(mapId);
      const url = new URL(`./data/continents/${mapId}/${preview ? 'preview/' : ''}manifest.json`, import.meta.url);
      const response = await fetch(url, {cache:'no-store'});
      if (response.status === 404) throw Error(continent.name + ' requires a compatible mainland dataset.');
      if (!response.ok) throw Error(continent.name + ' dataset: HTTP ' + response.status + '.');
      return createContinentPack(mapId, await response.json(), {baseUrl:url});
    })();
    packs.set(mapId, request);
  }
  try {
    return await request;
  } catch (error) {
    if (packs.get(mapId) === request) packs.delete(mapId);
    throw error;
  }
}
