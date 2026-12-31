import {continents} from './continents.js?v=0.1.0-alpha.3-outland';
export function summaryLocationName(location){const label=location?.label?.trim()??'';return /^map point$/i.test(label)?'':label;}
export function defaultRideName(location){return (summaryLocationName(location)||continents.get(location?.mapId)?.name||'Azeroth')+' ride';}
