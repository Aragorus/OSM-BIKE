// Shared by native road extraction and live surface detection.
export const isRoadTexture=name=>/road|cobble|brick|path|winterspringdirt|tanarisdirtfootprint/i.test(name||'')&&!/gravel|burningsteppsbrick01/i.test(name||'');
