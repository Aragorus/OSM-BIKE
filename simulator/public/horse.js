import {GroupLoadFade} from './asset-fade.js?v=0.1.0-alpha.3-outland';
import * as THREE from './vendor/three.module.js?v=0.1.0-alpha.3-outland';
import {cloneSkinned} from './cyclist.js?v=ride-balance1';
import {fetchAsset} from './assets.js?v=0.1.0-alpha.3-outland';
import {decodeBLTE} from './adt.js?v=river3';
import {loadNativeCreature} from './native-creature.js?v=ride-balance1';
import {parseM2Info} from './object-formats.js?v=0.1.0-alpha.3-outland';
import {METRES_PER_WORLD_UNIT,worldUnits} from './units.js?v=0.1.0-alpha.3-outland';
import {DEFAULT_MOUNT,MOUNTS} from './mount-catalog.js?v=0.1.0-alpha.3-outland';

const walkSpeed = 2.5 * METRES_PER_WORLD_UNIT;
const defaultRunSpeed = 11.2 * METRES_PER_WORLD_UNIT;
const mountAnimations = {0:'stand', 4:'walk', 5:'run'};
const riderAppearance = {
  model: 119563,
  textures: [],
  extra: true,
  geosets: [[0, 2], [4, 1], [5, 1], [13, 1]],
  bakeTexture: 174819,
  hairTexture: 119866,
  animations: {91:'mounted'},
};

export async function loadMountedAssets(read, mountId = DEFAULT_MOUNT, signal) {
  async function load(appearance) {
    const model = await read(appearance.model, true);
    return loadNativeCreature(appearance, parseM2Info(model), signal,
      id => id === appearance.model ? model : read(id));
  }
  const results = await Promise.allSettled([
    load({...MOUNTS[mountId], seat:true, animations:mountAnimations}),
    load(riderAppearance),
  ]);
  const failure = results.find(result => result.status === 'rejected');
  if (failure) {
    for (const result of results) if (result.status === 'fulfilled') disposeModel(result.value.scene, true);
    throw failure.reason;
  }
  return results.map(result => result.value);
}

function disposeModel(root, ownsMaterials) {
  const resources = new Set();
  root.traverse(object => {
    if (object.isSkinnedMesh) resources.add(object.skeleton);
    if (!ownsMaterials || !object.isMesh) return;
    resources.add(object.geometry);
    for (const material of [object.material].flat()) {
      resources.add(material);
      for (const value of Object.values(material)) if (value?.isTexture) resources.add(value);
    }
  });
  for (const resource of resources) resource.dispose();
}

export class Horse {
  constructor(scene, template = null, mountId = DEFAULT_MOUNT) {
    this.scene = scene;
    this.template = template;
    this.mountId = mountId;
    this.root = new THREE.Group();
    this.root.name = MOUNTS[mountId].name;
    this.root.scale.setScalar(worldUnits(1));
    this.root.visible = false;
    this.controller = new AbortController();
    this.seatPosition = new THREE.Vector3();
    this.seatRotation = new THREE.Quaternion();
    this.inverseRotation = new THREE.Quaternion();
    scene.add(this.root);
  }

  async load() {
    const signal = this.controller.signal;
    const read = async id => {
      const response = await fetchAsset('/api/mount/'+id, signal);
      if (!response.ok) throw Error(`Asset ${id} returned HTTP ${response.status}`);
      return decodeBLTE(await response.arrayBuffer(),32*1024*1024);
    };
    [this.mountAsset, this.riderAsset] = await loadMountedAssets(read, this.mountId, signal);
    try {
      this.bind(this.mountAsset.scene, this.riderAsset.scene);
    } catch (error) {
      disposeModel(this.mountAsset.scene, true);
      disposeModel(this.riderAsset.scene, true);
      throw error;
    }
    if (signal.aborted) {
      this.dispose();
      signal.throwIfAborted();
    }
  }

  bind(mount, rider) {
    this.seat = mount.getObjectByName('Saddle');
    if (!this.seat || !this.riderAsset.mounted) throw Error('The native saddle attachment or mounted pose is missing');
    this.rider = rider;
    mount.scale.setScalar(MOUNTS[this.mountId].scale ?? 1);
    this.root.add(mount, rider);
    this.restSeatPosition = this.root.worldToLocal(this.seat.getWorldPosition(new THREE.Vector3()));
    this.mountMixer = new THREE.AnimationMixer(mount);
    this.riderMixer = new THREE.AnimationMixer(rider);
    this.riderMixer.clipAction(this.riderAsset.mounted).play();
    this.ready = true;
  }

  createReplica() {
    const replica = new Horse(this.scene, this, this.mountId);
    replica.mountAsset = this.mountAsset;
    replica.riderAsset = this.riderAsset;
    replica.bind(cloneSkinned(this.mountAsset.scene), cloneSkinned(this.riderAsset.scene));
    return replica;
  }

  positionFirstPersonCamera(target, heading) {
    // Follow the saddle through its gait while keeping the horse's head in view.
    const rearOffset = worldUnits(.15 - this.restSeatPosition.z);
    target.copy(this.seatPosition);
    target.x += Math.sin(heading) * rearOffset;
    target.y += worldUnits(2.7 - this.restSeatPosition.y);
    target.z += Math.cos(heading) * rearOffset;
  }

  update(position, heading, incline, steering, speed, dt, visible, eyeHeight, _pedalling, showRider = true) {
    this.root.visible = visible && this.ready;
    if (!this.root.visible) return;
    this.loadFade??=new GroupLoadFade(this.root);this.loadFade.update(dt);
    this.rider.visible = showRider;
    this.root.position.set(position.x, position.y - eyeHeight, position.z);
    this.root.rotation.set((incline || 0) * Math.PI / 180, heading, 0, 'YXZ');
    const pace = Math.abs(speed);
    const gait = pace < .12 ? 'stand' : pace <= walkSpeed+.1 ? 'walk' : 'gallop';
    const clip = gait === 'stand' ? this.mountAsset.stand : gait === 'walk' ? this.mountAsset.walk : this.mountAsset.run;
    const action = this.mountMixer.clipAction(clip);
    if (this.action !== action) {
      this.action?.fadeOut(.14);
      action.reset().fadeIn(.14).play();
      this.action = action;
    }
    const scale = MOUNTS[this.mountId].scale ?? 1;
    const clipSpeed = gait === 'walk' ? walkSpeed * scale : (this.mountAsset.runSpeed * scale || defaultRunSpeed);
    action.timeScale = gait === 'stand' ? 1 : Math.sign(speed) * Math.max(.25, pace / clipSpeed);
    this.mountMixer.update(dt);
    this.riderMixer.update(dt);
    this.seat.getWorldPosition(this.seatPosition);
    this.root.worldToLocal(this.rider.position.copy(this.seatPosition));
    this.seat.getWorldQuaternion(this.seatRotation);
    this.root.getWorldQuaternion(this.inverseRotation).invert();
    this.rider.quaternion.copy(this.inverseRotation.multiply(this.seatRotation));
  }

  dispose() {
    this.loadFade?.dispose();
    this.controller.abort();
    this.scene.remove(this.root);
    for (const mixer of [this.mountMixer, this.riderMixer]) {
      if (!mixer) continue;
      mixer.stopAllAction();
      mixer.uncacheRoot(mixer.getRoot());
    }
    disposeModel(this.root, !this.template);
  }
}

export class MountLibrary {
  constructor(scene) {
    this.scene = scene;
    this.entries = new Map();
  }

  load(mountId) {
    let entry = this.entries.get(mountId);
    if (!entry) {
      const template = new Horse(this.scene, null, mountId);
      entry = {template, promise: template.load().then(() => template).catch(error => {
        this.entries.delete(mountId);
        template.dispose();
        throw error;
      })};
      this.entries.set(mountId, entry);
    }
    return entry.promise;
  }

  dispose() {
    for (const {template} of this.entries.values()) template.dispose();
    this.entries.clear();
  }
}
