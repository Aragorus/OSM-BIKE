export const DEFAULT_MOUNT = 'horse';

export const MOUNTS = Object.freeze({
  horse: {name: 'Brown Horse', model: 125614, textures: [125622]},
  ram: {name: 'Gray Ram', model: 125546, textures: [125557, 125542]},
  nightsaber: {name: 'Nightsaber', model: 124052, textures: [124059], scale: 1.5},
  mechanostrider: {name: 'Blue Mechanostrider', model: 124872, textures: [124868]},
  wolf: {name: 'Riding Wolf', model: 123418, textures: [123421, 123397], scale: 1.2},
  raptor: {name: 'Emerald Raptor', model: 125680, textures: [125681]},
  kodo: {name: 'Riding Kodo', model: 124711, textures: [124714], scale: .6},
  'skeletal-horse': {name: 'Red Skeletal Horse', model: 126304, textures: [126312]},
});

export function knownMount(id) {
  return typeof id === 'string' && Object.hasOwn(MOUNTS, id);
}
