import {TEST_RIDE} from './physics.js?v=0.1.0-alpha.3-outland';
export const BIKE_WEIGHT_KG=8,MIN_RIDER_WEIGHT_KG=20,MAX_RIDER_WEIGHT_KG=300;
export function riderWeight(value){
  if(!['string','number'].includes(typeof value))return null;
  if(typeof value==='string'&&!value.trim())return null;
  const weight=Number(value);return Number.isFinite(weight)&&weight>=MIN_RIDER_WEIGHT_KG&&weight<=MAX_RIDER_WEIGHT_KG?Math.round(weight*10)/10:null;
}
export function rideSettings(weight){const valid=riderWeight(weight);if(valid===null)throw Error('Enter your weight in kg.');return{...TEST_RIDE,mass:valid+BIKE_WEIGHT_KG};}
