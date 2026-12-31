/* A deliberately conservative gate, not a climate model or a snowline.
   Latitude can reject an implausible RGB match; it never creates snow.
   Known ice/snow polygons bypass this filter. */
const bands=[[0,3500],[25,2800],[40,1700],[55,850],[65,180],[72,0],[90,0]];
export function snowMinHeight(latitude){
  if(!Number.isFinite(latitude))return 3500;
  const lat=Math.min(90,Math.abs(latitude));
  for(let i=1;i<bands.length;i++){
    const [b,h]=bands[i],[a,l]=bands[i-1];
    if(lat<=b)return l+(h-l)*(lat-a)/(b-a);
  }
  return 0;
}
const smooth=(a,b,x)=>{const t=Math.max(0,Math.min(1,(x-a)/(b-a)));return t*t*(3-2*t);};
export function snowEvidence(rgb,height,latitude,valid=true){
  if(!valid||!rgb||!Number.isFinite(height))return 0;
  const [r,g,b]=rgb;
  const l=.3*r+.55*g+.15*b,spread=Math.max(r,g,b)-Math.min(r,g,b);
  return smooth(snowMinHeight(latitude)-150,snowMinHeight(latitude)+250,height)*
    smooth(.70,.87,l)*(1-smooth(.975,.997,Math.min(r,g,b)))*(1-smooth(.045,.15,spread))*(1-smooth(.012,.065,r-b));
}

// RGB alone cannot discriminate snow from all clouds/bright rocks. Prefer
// omission to invented snow; the source's coverage mask and terrain class
// further restrict the result. Photo atlases are sRGB decoded by WebGL;
// terrain tile colours are raw display RGB.
export const snowEvidenceGLSL=`
uniform float uSnowMinHeight;
float snowClimate(float h){return smoothstep(uSnowMinHeight-150.,uSnowMinHeight+250.,h);}
float snowPhoto(vec3 rgb){
  float l=dot(rgb,vec3(.30,.55,.15));
  float spread=max(max(rgb.r,rgb.g),rgb.b)-min(min(rgb.r,rgb.g),rgb.b);
  return smoothstep(.70,.87,l)*(1.-smoothstep(.975,.997,min(min(rgb.r,rgb.g),rgb.b)))*(1.-smoothstep(.045,.15,spread))*(1.-smoothstep(.012,.065,rgb.r-rgb.b));
}
vec3 snowDisplayRGB(vec3 rgb){
  return mix(12.92*rgb,1.055*pow(max(rgb,vec3(0.)),vec3(1./2.4))-.055,step(vec3(.0031308),rgb));
}
float vistaSnow(vec2 xz){
  float evidence=0.;
  if(uVistaAmount>0.){
    vec2 uv=(uVistaRect.xy-xz)*uVistaRect.zw;
    vec2 rim=min(uv,1.-uv);
    float edge=smoothstep(0.,.025,min(rim.x,rim.y));
    if(edge>0.){
      vec4 photo=texture2D(uVistaMap,uv,.5);
      evidence=snowPhoto(snowDisplayRGB(photo.rgb))*photo.a*edge*uVistaAmount;
    }
  }
  // NAIP's broad colour is deliberately not authoritative, including for
  // snow classification. At distance use the same Sentinel reference.
  if(uLocalAmount>0.&&!uLocalNAIP){
    vec2 uv=(uLocalRect.xy-xz)*uLocalRect.zw;
    vec2 rim=min(uv,1.-uv);
    float edge=smoothstep(0.,.062,min(rim.x,rim.y));
    if(edge>0.){
      vec4 photo=texture2D(uLocalMap,uv,.65);
      evidence=mix(evidence,snowPhoto(snowDisplayRGB(photo.rgb)),photo.a*edge*uLocalAmount);
    }
  }
  return evidence;
}
`;
