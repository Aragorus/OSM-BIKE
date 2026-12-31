// Native WoW world coordinates are yards; cycling physics and glTF use metres.
export const METRES_PER_WORLD_UNIT = .9144;
export const worldUnits = metres => metres / METRES_PER_WORLD_UNIT;
