import {bridgeDeckGeometry} from './bridge-support.js?v=0.1.0-alpha.3-outland';

export const IRONFORGE_MODEL=7801267;
export const IRONFORGE_GATE_GROUPS=Object.freeze([7809018,7809028,7809122,7809086]);

// The pinned entrance and antechamber contain collision-only caps across
// their open portals. Keep the rendered geometry and the rest of the collision.
export const IRONFORGE_PORTAL_CAPS=new Map([
  [7809028,new Set([12159,12160,12163,12164,12174,12178,12180,12185,12613,12614])],
  [7809122,new Set([2885,2886,2887,2888])]
]);

export function ironforgeEntranceSupports(){
  return [
    // Exterior apron, where the ADT ends and the city threshold begins.
    {halfWidth:7.5,profile:[[10,-9.67],[12,-9.83],[16,-9.86],[19.7,-9.88],[21,-10.15],[23,-11.35],[26,-11.50]]},
    // First stairway.
    {halfWidth:5.6,profile:[[-41,-5.17],[-38,-5.30],[-36,-6.94],[-34,-8.14],[-32,-9.84]]},
    // Inner passage floor and its join with the antechamber.
    {halfWidth:9.5,profile:[[-68.4,-2.55],[-66,-3.03],[-64,-3.56],[-57,-3.56],[-54,-4.63],[-52,-5.18],[-51,-5.22]]},
    // Antechamber stairs and the lower landing into the Commons.
    {halfWidth:6.4,profile:[[-101,-5.05],[-98,-3.65],[-96,-2.73],[-93,-2.55],[-87,-2.55],[-84,-2.96],
      [-75,-2.96],[-72,-1.69],[-70.7,-1.69],[-68.4,-2.55]]}
  ].map(bridgeDeckGeometry);
}
