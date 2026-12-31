import {prepareTile} from './terrain.mjs';

self.onmessage = ({data: {tx, tz, id, delay}}) => {
  const prepare = () => {
    try {
      const start = performance.now();
      const tile = prepareTile(tx, tz);
      self.postMessage({...tile, id, ms:performance.now()-start}, [tile.heights.buffer]);
    } catch (error) {
      self.postMessage({id, error: String(error)});
    }
  };
  if (delay) setTimeout(prepare, delay);
  else prepare();
};
