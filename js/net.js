// Aetheria Echo — 双人 co-op：WebRTC DataChannel + 手写最小 MQTT 3.1.1 公共信令
// 不依赖任何第三方库；信令失败 8s 内优雅降级。
import { bus } from './util.js';

const BROKERS = [
  { url: 'wss://broker.emqx.io:8084/mqtt', proto: 'mqtt' },
  { url: 'wss://broker.hivemq.com:8884/mqtt', proto: null },
  { url: 'wss://mqtt.eclipseprojects.io/mqtt', proto: 'mqtt' },
  { url: 'wss://test.mosquitto.org:8081/mqtt', proto: null },
];
const ICE = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun.cloudflare.com:3478' },
  ],
  iceCandidatePoolSize: 2,
};

function utf8(s) { return new TextEncoder().encode(s); }
function mqttStr(s) {
  const b = utf8(s);
  return [b.length >> 8, b.length & 255, ...b];
}
function mqttLen(n) {
  const out = [];
  do {
    let d = n % 128; n = Math.floor(n / 128);
    if (n > 0) d |= 128;
    out.push(d);
  } while (n > 0);
  return out;
}
function packet(type, body) {
  return new Uint8Array([type, ...mqttLen(body.length), ...body]);
}

export class MqttWS {
  constructor(clientId) {
    this.clientId = clientId;
    this.ws = null;
    this.buf = new Uint8Array(0);
    this.handlers = new Map();
    this.connected = false;
    this.pingTimer = 0;
    this.url = '';
  }
  async connect(timeout = 5000) {
    let lastErr = null;
    for (const b of BROKERS) {
      try {
        await this._open(b.url, timeout, b.proto);
        this.url = b.url;
        return b.url;
      } catch (e) { lastErr = e; }
    }
    throw lastErr || new Error('no broker');
  }
  _open(url, timeout, proto) {
    return new Promise((resolve, reject) => {
      let done = false;
      let ws;
      try { ws = proto ? new WebSocket(url, proto) : new WebSocket(url); } catch (e) { reject(e); return; }
      ws.binaryType = 'arraybuffer';
      const timer = setTimeout(() => { if (!done) { done = true; try { ws.close(); } catch {} reject(new Error('mqtt timeout')); } }, timeout);
      ws.onopen = () => {
        const body = [
          ...mqttStr('MQTT'), 4, 0x02, 0, 60,
          ...mqttStr(this.clientId),
        ];
        ws.send(packet(0x10, body));
      };
      ws.onmessage = ev => {
        this._data(ev.data);
      };
      ws.onerror = () => { if (!done) { done = true; clearTimeout(timer); reject(new Error('mqtt ws error')); } };
      ws.onclose = () => {
        this.connected = false;
        if (!done) { done = true; clearTimeout(timer); reject(new Error('mqtt closed')); }
        bus.emit('net:mqtt', { connected: false });
      };
      this.ws = ws;
      this._onConnect = () => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        this.connected = true;
        this.pingTimer = setInterval(() => {
          try { this.ws.send(new Uint8Array([0xC0, 0])); } catch {}
        }, 12000);
        resolve(url);
      };
    });
  }
  _data(data) {
    const chunk = data instanceof ArrayBuffer ? new Uint8Array(data) : new Uint8Array(data.buffer || data);
    const merged = new Uint8Array(this.buf.length + chunk.length);
    merged.set(this.buf); merged.set(chunk, this.buf.length);
    this.buf = merged;
    let off = 0;
    while (off + 2 <= this.buf.length) {
      const type = this.buf[off] >> 4;
      let mult = 1, len = 0, p = off + 1, d = 0, guard = 0;
      do {
        d = this.buf[p++];
        len += (d & 127) * mult;
        mult *= 128;
        if (++guard > 4) break;
      } while (d & 128);
      if (p + len > this.buf.length) break;
      const body = this.buf.subarray(p, p + len);
      this._packet(type, body);
      off = p + len;
    }
    this.buf = this.buf.subarray(off);
  }
  _packet(type, body) {
    if (type === 2) { this._onConnect && this._onConnect(); return; }
    if (type === 3) {
      const tlen = (body[0] << 8) | body[1];
      const topic = new TextDecoder().decode(body.subarray(2, 2 + tlen));
      const payload = new TextDecoder().decode(body.subarray(2 + tlen));
      const set = this.handlers.get(topic);
      if (set) for (const fn of set) { try { fn(payload); } catch (e) { console.warn('[mqtt]', e); } }
    }
  }
  subscribe(topic, fn) {
    if (!this.handlers.has(topic)) this.handlers.set(topic, new Set());
    this.handlers.get(topic).add(fn);
    if (this.connected) {
      const pid = (Math.random() * 60000 | 0) + 1;
      const body = [pid >> 8, pid & 255, ...mqttStr(topic), 0];
      this.ws.send(packet(0x82, body));
    }
  }
  publish(topic, text) {
    if (!this.connected) return false;
    const body = [...mqttStr(topic), ...utf8(text)];
    try { this.ws.send(packet(0x30, body)); return true; } catch { return false; }
  }
  close() {
    if (this.pingTimer) clearInterval(this.pingTimer);
    this.pingTimer = 0;
    this.handlers.clear();
    try { this.ws && this.ws.close(); } catch {}
    this.ws = null; this.connected = false;
  }
}

const rid = n => Math.random().toString(36).slice(2, 2 + n);
const ACC = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export const net = {
  supported: typeof RTCPeerConnection !== 'undefined' && typeof WebSocket !== 'undefined',
  status: 'off',
  room: '',
  isHost: false,
  id: '',
  hostId: '',
  peerName: '',
  dc: null,
  pc: null,
  mqtt: null,
  onMessage: null,
  _timers: [],
  logs: [],
  _iceBuf: [],
  _remoteSet: false,
  _answered: false,
  _offering: false,
  _offerSdp: null,

  _log(x, y) { this.logs.push([Math.round(performance.now()), x, y]); if (this.logs.length > 200) this.logs.shift(); },
  _emit(status, extra = {}) {
    this.status = status;
    bus.emit('net:status', { status, room: this.room, isHost: this.isHost, ...extra });
  },

  async init() {
    if (!this.supported) { this._emit('unsupported'); return false; }
    return true;
  },

  _topic(code) { return `aetheria/echo/v1/${code}`; },

  async _signal(code) {
    const mqtt = new MqttWS(`ae_${this.id}_${rid(4)}`);
    this.mqtt = mqtt;
    await mqtt.connect(5000);
    mqtt.subscribe(this._topic(code), text => this._incoming(text));
    return mqtt;
  },

  async host(code) {
    if (!this.supported) return { ok: false, error: '此浏览器不支持 WebRTC' };
    this.close();
    this.isHost = true; this.room = String(code || '').toUpperCase().slice(0, 6);
    if (!this.room) this.room = Array.from({ length: 4 }, () => ACC[(Math.random() * ACC.length) | 0]).join('');
    this.id = 'h_' + rid(6);
    this._emit('connecting', { room: this.room });
    try {
      await this._signal(this.room);
    } catch (e) {
      this._emit('error', { error: '信令不可用' });
      this.close();
      return { ok: false, error: '信令不可用（公共信令连接超时）' };
    }
    const pc = new RTCPeerConnection(ICE);
    this.pc = pc;
    const dc = pc.createDataChannel('ae-game', { ordered: true });
    this._bindDC(dc);
    this._bindPC(pc);
    this._offer = async () => {
      if (!this.pc || this.pc.signalingState === 'closed' || this.status === 'online' || this._offering || this._answered || this._offerSdp) return;
      this._offering = true;
      try {
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        await this._gather(pc, 1400);
        this._offerSdp = pc.localDescription;
        this._pub({ t: 'offer', from: this.id, sdp: this._offerSdp });
        this._log('offer-sent');
      } catch (e) { console.warn('[net] offer', e); }
      finally { this._offering = false; }
    };
    // 等客户端 hello；同时定时重发，避免订阅时序
    this._timer(async () => { if (this.status === 'connecting' && !this._offerSdp) await this._offer(); }, 1500);
    this._timer(() => { if (this.status === 'online' || this._answered) return; if (this._offerSdp) this._pub({ t: 'offer', from: this.id, sdp: this._offerSdp }); }, 4500);
    this._timer(() => { if (this.status === 'online' || this._answered) return; this._pub({ t: 'offer', from: this.id, sdp: this._offerSdp }); }, 7000);
    this._timer(() => {
      if (this.status === 'connecting') {
        this._emit('error', { error: '房间无人加入（已超时）' });
        this.close();
      }
    }, 90000);
    return { ok: true, room: this.room };
  },

  async join(code) {
    if (!this.supported) return { ok: false, error: '此浏览器不支持 WebRTC' };
    this.close();
    this.isHost = false; this.room = String(code || '').toUpperCase().slice(0, 6);
    if (!this.room) return { ok: false, error: '请输入房间码' };
    this.id = 'c_' + rid(6);
    this._emit('connecting', { room: this.room });
    try {
      await this._signal(this.room);
    } catch (e) {
      this._emit('error', { error: '信令不可用' });
      this.close();
      return { ok: false, error: '信令不可用（公共信令连接超时）' };
    }
    const pc = new RTCPeerConnection(ICE);
    this.pc = pc;
    this._bindPC(pc);
    pc.ondatachannel = ev => this._bindDC(ev.channel);
    this._pub({ t: 'hello', from: this.id, name: '旅者' });
    this._helloRepeat = setInterval(() => {
      if (this.status === 'connecting') this._pub({ t: 'hello', from: this.id, name: '旅者' });
    }, 2500);
    this._timer(() => {
      if (this.status === 'connecting') {
        this._emit('error', { error: '房间无应答（信令超时）' });
        this.close();
      }
    }, 12000);
    return { ok: true, room: this.room };
  },

  _timer(fn, ms) {
    const t = setTimeout(fn, ms);
    this._timers.push(t);
    return t;
  },

  _bindPC(pc) {
    pc.onicecandidate = ev => {
      if (ev.candidate) this._pub({ t: 'ice', from: this.id, to: this.isHost ? this.clientId : this.hostId, candidate: ev.candidate });
    };
    pc.onconnectionstatechange = () => {
      this._log('pc-state', pc.connectionState);
      if (!this.pc) return;
      if (['failed', 'disconnected', 'closed'].includes(pc.connectionState)) {
        if (this.status === 'online') this._emit('off', { error: '连接断开' });
      }
    };
  },

  _bindDC(dc) {
    this.dc = dc;
    dc.onopen = () => {
      this._log('dc-open');
      this.status = 'online';
      this._clearTimers();
      this._pub({ t: 'hello', from: this.id, name: '旅者', ready: true });
      this._emit('online');
      bus.emit('ui:toast', { text: '联机已连接', kind: 'ok' });
    };
    dc.onmessage = ev => {
      let msg = null;
      try { msg = JSON.parse(ev.data); } catch { return; }
      if (!msg) return;
      if (msg.t === 'hello') {
        this.peerName = msg.name || '旅者';
        this.clientId = msg.from;
        this._emit('online');
        return;
      }
      if (this.onMessage) { try { this.onMessage(msg); } catch (e) { console.warn('[net] msg', e); } }
    };
    dc.onclose = () => { if (this.status === 'online') this._emit('off', { error: '队友离开' }); };
    dc.onerror = () => {};
  },

  _pub(obj) {
    if (!this.mqtt) return;
    const text = JSON.stringify({ ...obj, v: 1, room: this.room });
    this.mqtt.publish(this._topic(this.room), text);
  },

  _incoming(text) {
    try { const m = JSON.parse(text); this._log('in', m.t + ':' + m.from); } catch {}
    let msg = null;
    try { msg = JSON.parse(text); } catch { return; }
    if (!msg || msg.from === this.id) return;
    if (msg.room && msg.room !== this.room) return;
    if (msg.to && msg.to !== 'any' && msg.to !== this.id) return;
    if (this.isHost) {
      if (msg.t === 'hello') {
        this.clientId = msg.from;
        if (this.status !== 'online' && !this._answered) {
          if (this._offerSdp) this._pub({ t: 'offer', from: this.id, sdp: this._offerSdp });
          else this._offer && this._offer();
        }
        return;
      }
      if (msg.t === 'answer') {
        this.clientId = msg.from;
        this.hostId = this.id;
        this._answered = true;
        this._setRemote(msg.sdp).catch(e => console.warn('[net] answer', e));
        return;
      }
    } else {
      if (msg.t === 'offer') {
        this.hostId = msg.from;
        if (this._answered) return;
        this._answered = true;
        if (this._helloRepeat) { clearInterval(this._helloRepeat); this._helloRepeat = null; }
        this._log('got-offer');
        this._setRemote(msg.sdp).then(async () => {
          this._log('remote-set');
          const answer = await this.pc.createAnswer();
          await this.pc.setLocalDescription(answer);
          await this._gather(this.pc, 1400);
          this._pub({ t: 'answer', from: this.id, to: this.hostId, sdp: this.pc.localDescription });
          this._log('answer-sent');
        }).catch(e => console.warn('[net] offer', e));
        return;
      }
    }
    if (msg.t === 'ice' && msg.candidate) {
      if (!this._remoteSet) { this._iceBuf.push(msg.candidate); return; }
      this.pc.addIceCandidate(msg.candidate).catch(() => {});
    }
  },

  _gather(pc, ms = 1200) {
    if (!pc || pc.iceGatheringState === 'complete') return Promise.resolve();
    return new Promise(resolve => {
      let done = false;
      const fin = () => { if (done) return; done = true; clearTimeout(t); resolve(); };
      const t = setTimeout(fin, ms);
      pc.addEventListener('icegatheringstatechange', () => { if (pc.iceGatheringState === 'complete') fin(); });
    });
  },

  async _setRemote(desc) {
    if (!this.pc) return;
    await this.pc.setRemoteDescription(desc);
    this._remoteSet = true;
    for (const c of this._iceBuf.splice(0)) {
      try { await this.pc.addIceCandidate(c); } catch {}
    }
  },

  send(msg) {
    if (this.dc && this.dc.readyState === 'open') {
      try { this.dc.send(JSON.stringify(msg)); return true; } catch { return false; }
    }
    return false;
  },

  _clearTimers() {
    for (const t of this._timers) clearTimeout(t);
    this._timers = [];
    if (this._helloRepeat) { clearInterval(this._helloRepeat); this._helloRepeat = null; }
  },

  close() {
    this._clearTimers();
    try { this.dc && this.dc.close(); } catch {}
    try { this.pc && this.pc.close(); } catch {}
    try { this.mqtt && this.mqtt.close(); } catch {}
    this.dc = null; this.pc = null; this.mqtt = null;
    this._remoteSet = false; this._iceBuf = []; this._answered = false; this._offering = false; this._offerSdp = null;
    if (this.status !== 'off') this._emit('off');
    this.status = 'off'; this.room = ''; this.isHost = false;
  },
};
