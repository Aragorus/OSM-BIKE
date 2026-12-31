import { RiderTrack } from './rider-sync.js?v=0.1.0-alpha.3-outland';

const SEND_INTERVAL = 50;
const DIRECT_BUFFER = 100;
const DIRECT_TIMEOUT = 600;
const RETRY_INTERVAL = 15000;
const POSITION_FIELDS = ['x', 'y', 'z', 'heading', 'speed', 'incline', 'steering'];

const sameRide = (a, b) => (a.map ?? 1) === (b.map ?? 1) &&
  (a.room ?? 'world') === (b.room ?? 'world');

export class RiderLink {
  constructor(getLocal) {
    this.getLocal = getLocal;
    this.peers = new Map();
  }

  get supported() { return typeof globalThis.RTCPeerConnection === 'function'; }

  outgoing() {
    return [...this.peers.values()].filter(peer => peer.description && !peer.opened)
      .map(({ id, nonce, description }) => ({ to: id, nonce, ...description }));
  }

  sync(self, riders, signals) {
    const now = performance.now();
    const eligible = new Set(riders);
    for (const [id, peer] of this.peers) {
      if (!eligible.has(id)) this.remove(id);
      else if (self < id && now >= peer.retryAt &&
        (!peer.opened || now - (peer.lastPacket ?? peer.opened) > DIRECT_TIMEOUT)) this.remove(id);
    }
    for (const id of eligible) {
      if (self < id && !this.peers.has(id)) {
        const nonce = [...crypto.getRandomValues(new Uint8Array(12))]
          .map(byte => byte.toString(16).padStart(2, '0')).join('');
        this.connect(id, nonce);
      }
    }
    for (const signal of signals) {
      if (!eligible.has(signal.from)) continue;
      const peer = this.peers.get(signal.from);
      if (signal.type === 'offer' && signal.from < self && peer?.nonce !== signal.nonce) {
        this.remove(signal.from);
        this.connect(signal.from, signal.nonce, signal);
      } else if (signal.type === 'answer' && self < signal.from &&
        peer?.nonce === signal.nonce && peer.description && !peer.answering) {
        peer.answering = true;
        peer.connection.setRemoteDescription({ type: signal.type, sdp: signal.sdp })
          .catch(() => peer.connection.close());
      }
    }
    if (this.peers.size && !this.timer) this.timer = setInterval(() => this.broadcast(), SEND_INTERVAL);
  }

  async connect(id, nonce, offer) {
    let connection;
    try { connection = new RTCPeerConnection(); } catch { return; }
    const peer = { id, nonce, connection, retryAt: performance.now() + RETRY_INTERVAL, track: new RiderTrack() };
    this.peers.set(id, peer);
    try {
      if (offer) {
        connection.ondatachannel = event => this.attach(peer, event.channel);
        await connection.setRemoteDescription({ type: offer.type, sdp: offer.sdp });
      } else {
        this.attach(peer, connection.createDataChannel('rider-position', { ordered: false, maxRetransmits: 0 }));
      }
      await connection.setLocalDescription(offer ? await connection.createAnswer() : await connection.createOffer());
      const publish = () => {
        if (connection.iceGatheringState !== 'complete') return;
        const { type, sdp } = connection.localDescription;
        peer.description = { type, sdp };
        connection.onicegatheringstatechange = null;
      };
      connection.onicegatheringstatechange = publish;
      publish();
    } catch {
      connection.close();
    }
  }

  attach(peer, channel) {
    peer.channel = channel;
    channel.onopen = () => { peer.opened = performance.now(); };
    channel.onclose = () => { peer.track = new RiderTrack(); peer.lastPacket = null; };
    channel.onmessage = ({ data }) => {
      if (typeof data !== 'string' || data.length > 2048) return;
      let packet;
      try { packet = JSON.parse(data); } catch { return; }
      const local = this.getLocal();
      const state = packet?.state;
      if (!local?.visible || state?.visible !== true || !sameRide(local, state) ||
        !Number.isSafeInteger(packet.sequence) || packet.sequence <= (peer.sequence ?? 0) ||
        !POSITION_FIELDS.every(field => Number.isFinite(state[field]))) return;
      peer.sequence = packet.sequence;
      const now = performance.now();
      if (now - (peer.lastPacket ?? -Infinity) > DIRECT_TIMEOUT) peer.track = new RiderTrack();
      peer.lastPacket = now;
      peer.track.push({ state, sequence: packet.sequence, updated: now });
    };
  }

  broadcast() {
    const state = this.getLocal();
    if (!state?.visible) return;
    this.sequence = (this.sequence ?? 0) + 1;
    const packet = JSON.stringify({ sequence: this.sequence, state });
    for (const { channel } of this.peers.values()) {
      if (channel?.readyState === 'open' && channel.bufferedAmount === 0) channel.send(packet);
    }
  }

  sample(id, now) {
    const peer = this.peers.get(id);
    if (!peer || now - (peer.lastPacket ?? -Infinity) > DIRECT_TIMEOUT) return null;
    const state = peer.track.at(now - DIRECT_BUFFER, .15);
    const local = this.getLocal();
    return state && local?.visible && sameRide(state, local) ? state : null;
  }

  remove(id) {
    const peer = this.peers.get(id);
    if (!peer) return;
    this.peers.delete(id);
    peer.connection.close();
    if (!this.peers.size) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  reset() {
    for (const id of this.peers.keys()) this.remove(id);
  }
}
