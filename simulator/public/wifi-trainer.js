const loopbackGame = ['localhost', '127.0.0.1'].includes(globalThis.location?.hostname);
const trainerBase = loopbackGame ? '' : 'http://127.0.0.1:4179';

export function wifiTrainerFetch(path, options = {}) {
  return fetch(trainerBase + '/api/wifi-trainer/' + path, {
    ...options,
    ...(loopbackGame ? {} : {targetAddressSpace: 'loopback'}),
    cache: 'no-store'
  });
}

// Presents the local Direct Connect transport through the same interface as GATT.
export class WifiTrainerDevice extends EventTarget {
  constructor(host) {
    super();
    this.name = host;
    this.characteristics = new Map();
    this.gatt = {
      connected: false,
      connect: () => this.connect(),
      disconnect: () => this.disconnect(),
      getPrimaryService: id => this.getService(id)
    };
  }

  connect() {
    return new Promise((resolve, reject) => {
      const stream = this.stream = new AbortController();
      const fail = message => {
        if (this.stream !== stream) return;
        clearTimeout(timer);
        this.cancelConnect = null;
        this.disconnect();
        reject(Error(message));
      };
      this.cancelConnect = () => {
        clearTimeout(timer);
        reject(Error('Wi-Fi trainer connection cancelled.'));
      };
      const timer = setTimeout(() => fail('Could not reach the trainer. Check its address and Wi-Fi connection.'), 7000);
      this.readEvents(stream.signal, event => {
        if (this.stream !== stream) return;
        const {token, services, characteristic, value, error} = event;
        if (error) return fail(error);
        if (token) {
          clearTimeout(timer);
          this.cancelConnect = null;
          this.token = token;
          this.services = services;
          this.gatt.connected = true;
          resolve(this.gatt);
        }
        const target = this.characteristics.get(characteristic);
        if (target) {
          target.value = new DataView(Uint8Array.from(value).buffer);
          target.dispatchEvent(new Event('characteristicvaluechanged'));
        }
      }).then(
        () => fail('Wi-Fi trainer connection closed.'),
        error => fail(error.message)
      );
    });
  }

  async readEvents(signal, onEvent) {
    let response;
    try {
      response = await wifiTrainerFetch('events?host=' + encodeURIComponent(this.name), {signal});
    } catch {
      throw Error(loopbackGame ? 'Could not reach the local game server.'
        : 'Could not reach the trainer companion. Start it, enter this game’s website address, and allow local network access in Chrome.');
    }
    if (!response.ok) throw Error((await response.json()).error);
    const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
    let buffer = '';
    try {
      while (true) {
        const {value, done} = await reader.read();
        if (done) return;
        buffer += value;
        let end;
        while ((end = buffer.indexOf('\n\n')) >= 0) {
          const message = buffer.slice(0, end);
          buffer = buffer.slice(end + 2);
          if (message.startsWith('data: ')) onEvent(JSON.parse(message.slice(6)));
        }
        if (buffer.length > 65536) throw Error('Invalid trainer event stream.');
      }
    } finally {
      await reader.cancel().catch(() => {});
      reader.releaseLock();
    }
  }

  disconnect() {
    const cancel = this.cancelConnect;
    this.cancelConnect = null;
    this.stream?.abort();
    this.stream = null;
    this.characteristics.clear();
    this.token = null;
    if (this.gatt.connected) {
      this.gatt.connected = false;
      this.dispatchEvent(new Event('gattserverdisconnected'));
    }
    cancel?.();
  }

  async request(type, id, value) {
    if (!this.token) throw Error('Wi-Fi trainer disconnected.');
    const response = await wifiTrainerFetch('request', {
      method: 'POST',
      headers: {'Content-Type': 'application/json', 'X-Trainer-Session': this.token},
      body: JSON.stringify({type, id, value}),
      signal: AbortSignal.timeout(3000)
    });
    const data = await response.json();
    if (!response.ok) throw Error(data.error);
    return Uint8Array.from(data);
  }

  async getService(id) {
    if (!this.services?.includes(id)) throw Error('Trainer service unavailable.');
    const bytes = await this.request(2, id);
    const ids = new Set();
    for (let at = 0; at + 17 <= bytes.length; at += 17) {
      ids.add(bytes[at + 2] * 256 + bytes[at + 3]);
    }
    return {
      getCharacteristic: async characteristicId => {
        if (!ids.has(characteristicId)) throw Error('Trainer characteristic unavailable.');
        if (!this.characteristics.has(characteristicId)) {
          const characteristic = Object.assign(new EventTarget(), {
            startNotifications: () => this.request(5, characteristicId),
            readValue: async () => new DataView((await this.request(3, characteristicId)).buffer),
            writeValueWithResponse: value => this.request(4, characteristicId, [...value])
          });
          this.characteristics.set(characteristicId, characteristic);
        }
        return this.characteristics.get(characteristicId);
      }
    };
  }
}
