import {isRoadTexture} from './road-textures.js?v=0.1.0-alpha.3-outland';

export const SOUND_SURFACES=Object.freeze(['road','cobble','stone','gravel','dirt','grass','sand','snow','wood','water']);
// Sound follows the visible paint, independently of the physics resistance.
export function textureSoundSurface(name='',nativeType=''){
  const text=String(name).toLowerCase(),type=String(nativeType).toLowerCase();
  const classify=value=>{
    if(/snow|ice|frost/.test(value))return 'snow';
    if(/wood|plank|board/.test(value))return 'wood';
    if(/cobble|brick|pavement|flagstone/.test(value))return 'cobble';
    if(/gravel|pebble|shingle/.test(value))return 'gravel';
    if(/sand|desert|beach|dune/.test(value))return 'sand';
    if(/grass|grassy|meadow|lush|field|moss|leaves/.test(value))return 'grass';
    if(/dirt|earth|soil|mud/.test(value))return 'dirt';
    if(/rock|stone|slate|cliff/.test(value))return 'stone';
    return null;
  };
  return classify(text)||(isRoadTexture(text)?'road':classify(type))||'dirt';
}

// Frequency, grain and level distinguish a soft contact from hard, rough ground.
export const SURFACE_SOUND=Object.freeze({
  road:{tone:650,body:.55,grain:.05,grainTone:1700,pulse:.03},
  cobble:{tone:850,body:.8,grain:.55,grainTone:1800,pulse:.75},
  stone:{tone:1100,body:.65,grain:.2,grainTone:2400,pulse:.18},
  gravel:{tone:1400,body:.8,grain:1,grainTone:3400,pulse:.4},
  dirt:{tone:700,body:.7,grain:.35,grainTone:1500,pulse:.2},
  grass:{tone:450,body:.45,grain:.35,grainTone:2800,pulse:.08},
  sand:{tone:950,body:.6,grain:.55,grainTone:2300,pulse:.08},
  snow:{tone:550,body:.5,grain:.65,grainTone:1650,pulse:.13},
  wood:{tone:430,body:.7,grain:.3,grainTone:1100,pulse:.6},
  water:{tone:900,body:.7,grain:.8,grainTone:3700,pulse:.15},
});

// Native structure names distinguish timber decks from city stonework when
// there is no painted terrain under the wheels.
export function structureSoundSurface(name=''){
  return /dock|pier|wood|plank|ropebridge|hangingbridge|logbridge|footbridge|scaffold|elevator/i.test(name)?'wood':'stone';
}
