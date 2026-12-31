export const MOBILE_CACHE_MIB=192;
export const DESKTOP_CACHE_MIB=1024;
export function procCacheMiB(device=globalThis.navigator){
  // Chrome's client hint is preferred, with UA and iPadOS desktop-UA fallback.
  const ua=String(device?.userAgent??'');
  const handheld=device?.userAgentData?.mobile===true||
    /Android|iPhone|iPad|iPod|IEMobile|Windows Phone|Mobile|Tablet|Silk/i.test(ua)||
    (device?.platform==='MacIntel'&&device?.maxTouchPoints>1);
  return handheld?MOBILE_CACHE_MIB:DESKTOP_CACHE_MIB;
}
