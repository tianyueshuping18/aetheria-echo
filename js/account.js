// Aetheria Echo — 本地多账号 + Google 登录 / Drive 云存档（无第三方库）
import { exportSave, importSave, state, save } from './state.js';
import { bus } from './util.js';

const LS_ACTIVE = 'ae.account.active';
const LS_PROFILES = 'ae.account.profiles';
const LS_CLIENT = 'ae.account.googleClientId';
const LS_EMAIL = 'ae.account.email';
const DRIVE_NAME = 'aetheria-echo-save.json';
const SCOPE = 'openid email profile https://www.googleapis.com/auth/drive.appdata';

function readJSON(k, d) { try { return JSON.parse(localStorage.getItem(k)) || d; } catch { return d; } }
function writeJSON(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} }

async function hashPin(pin) {
  const text = 'aetheria:' + String(pin);
  try {
    if (crypto?.subtle) {
      const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
      return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
    }
  } catch {}
  return btoa(unescape(encodeURIComponent(text)));
}

export const account = {
  active: null,
  googleUser: null,
  token: null,
  clientId: '',
  fileId: null,
  _lastCloud: 0,
  _saving: false,

  init() {
    this.clientId = localStorage.getItem(LS_CLIENT) || '';
    this.active = localStorage.getItem(LS_ACTIVE) || null;
    const email = localStorage.getItem(LS_EMAIL) || '';
    try { this.token = sessionStorage.getItem('ae.google.token') || null; } catch { this.token = null; }
    if (email) this.googleUser = { email, name: email.split('@')[0], picture: '' };
    return this;
  },

  profiles() { return readJSON(LS_PROFILES, {}); },
  names() { return Object.keys(this.profiles()); },

  statusText() {
    if (this.googleUser && this.token) return `Google · ${this.googleUser.email}`;
    if (this.googleUser) return `Google · ${this.googleUser.email}（需重新登录）`;
    if (this.active) return `本地账号 · ${this.active}`;
    return '未登录 · 进度只存本机';
  },

  setClientId(id) {
    this.clientId = String(id || '').trim();
    try { localStorage.setItem(LS_CLIENT, this.clientId); } catch {}
    return this.clientId;
  },

  async createLocal(name, pin) {
    name = String(name || '').trim().slice(0, 20);
    if (name.length < 2) return { ok: false, error: '账号名至少 2 个字符' };
    if (!/^\d{4,8}$/.test(String(pin || ''))) return { ok: false, error: 'PIN 需 4–8 位数字' };
    const profiles = this.profiles();
    if (profiles[name]) return { ok: false, error: '账号已存在' };
    profiles[name] = { name, hash: await hashPin(pin), save: exportSave(), updated: Date.now() };
    writeJSON(LS_PROFILES, profiles);
    this.active = name;
    try { localStorage.setItem(LS_ACTIVE, name); } catch {}
    this.saveCurrent();
    return { ok: true, name };
  },

  async loginLocal(name, pin) {
    name = String(name || '').trim();
    const p = this.profiles()[name];
    if (!p) return { ok: false, error: '账号不存在' };
    if (p.hash !== await hashPin(pin)) return { ok: false, error: 'PIN 不正确' };
    const r = importSave(p.save);
    if (!r.ok) return { ok: false, error: '存档损坏：' + r.error };
    this.active = name;
    try { localStorage.setItem(LS_ACTIVE, name); } catch {}
    return { ok: true, name, imported: true };
  },

  saveCurrent() {
    if (this.active) {
      const profiles = this.profiles();
      if (profiles[this.active]) {
        profiles[this.active].save = exportSave();
        profiles[this.active].updated = Date.now();
        writeJSON(LS_PROFILES, profiles);
      }
    }
    if (this.token && Date.now() - this._lastCloud > 60000) this.cloudSave().catch(() => {});
  },

  logout() {
    this.active = null; this.token = null; this.googleUser = null; this.fileId = null;
    try { localStorage.removeItem(LS_ACTIVE); localStorage.removeItem(LS_EMAIL); sessionStorage.removeItem('ae.google.token'); } catch {}
    bus.emit('account:status', { text: this.statusText() });
  },

  // ── Google Identity Services（按需加载）──────────────────
  loadGis() {
    if (window.google?.accounts?.oauth2) return Promise.resolve();
    return new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = 'https://accounts.google.com/gsi/client';
      s.async = true; s.defer = true;
      s.onload = () => resolve();
      s.onerror = () => reject(new Error('Google 登录组件加载失败（网络或广告拦截）'));
      document.head.appendChild(s);
    });
  },

  async googleSignIn() {
    if (!this.clientId) return { ok: false, error: '先在设置里填入 Google OAuth Client ID' };
    try {
      await this.loadGis();
      const token = await new Promise((resolve, reject) => {
        const tc = google.accounts.oauth2.initTokenClient({
          client_id: this.clientId,
          scope: SCOPE,
          callback: resp => resp?.access_token ? resolve(resp.access_token) : reject(new Error(resp?.error || '未获得授权')),
          error_callback: err => reject(new Error(err?.message || '登录窗口被关闭')),
        });
        tc.requestAccessToken({ prompt: 'select_account' });
      });
      this.token = token;
      try { sessionStorage.setItem('ae.google.token', token); } catch {}
      const info = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', { headers: { Authorization: 'Bearer ' + token } });
      if (!info.ok) throw new Error('读取 Google 账号信息失败');
      this.googleUser = await info.json();
      try { localStorage.setItem(LS_EMAIL, this.googleUser.email || ''); } catch {}
      const r = await this.cloudDownloadOrCreate();
      bus.emit('account:status', { text: this.statusText() });
      return { ...r, ok: true, email: this.googleUser.email };
    } catch (e) {
      return { ok: false, error: e.message || String(e) };
    }
  },

  async _driveFind() {
    const q = encodeURIComponent(`name='${DRIVE_NAME}' and trashed=false`);
    const r = await fetch(`https://www.googleapis.com/drive/v3/files?spaces=appDataFolder&q=${q}&fields=files(id,name,modifiedTime)`, {
      headers: { Authorization: 'Bearer ' + this.token },
    });
    if (r.status === 401) throw new Error('Google 登录已过期，请重新登录');
    if (!r.ok) throw new Error('Drive 查询失败 ' + r.status);
    const j = await r.json();
    return j.files?.[0] || null;
  },

  async cloudDownload() {
    const f = await this._driveFind();
    if (!f) return { found: false };
    this.fileId = f.id;
    const r = await fetch(`https://www.googleapis.com/drive/v3/files/${f.id}?alt=media`, { headers: { Authorization: 'Bearer ' + this.token } });
    if (!r.ok) throw new Error('Drive 下载失败 ' + r.status);
    const text = await r.text();
    let raw;
    try { raw = JSON.parse(text); } catch { throw new Error('云端存档不是有效 JSON'); }
    const remoteUpdated = raw.updated || 0;
    const localUpdated = state.updated || 0;
    if (remoteUpdated > localUpdated) {
      const imp = importSave(text);
      if (!imp.ok) throw new Error('云端存档导入失败：' + imp.error);
      return { found: true, imported: true, remoteUpdated, localUpdated };
    }
    return { found: true, imported: false, remoteUpdated, localUpdated };
  },

  async cloudUpload() {
    const body = exportSave();
    const meta = { name: DRIVE_NAME, parents: ['appDataFolder'] };
    const boundary = 'ae' + Date.now().toString(36);
    const multipart = `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(meta)}\r\n--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${body}\r\n--${boundary}--`;
    let r;
    if (!this.fileId) {
      const f = await this._driveFind();
      if (f) this.fileId = f.id;
    }
    if (this.fileId) {
      r = await fetch(`https://www.googleapis.com/upload/drive/v3/files/${this.fileId}?uploadType=media`, {
        method: 'PATCH', headers: { Authorization: 'Bearer ' + this.token, 'Content-Type': 'application/json' }, body,
      });
    } else {
      r = await fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id', {
        method: 'POST', headers: { Authorization: 'Bearer ' + this.token, 'Content-Type': `multipart/related; boundary=${boundary}` }, body: multipart,
      });
    }
    if (r.status === 401) throw new Error('Google 登录已过期，请重新登录');
    if (!r.ok) throw new Error('Drive 上传失败 ' + r.status);
    const j = await r.json().catch(() => ({}));
    if (j.id) this.fileId = j.id;
    this._lastCloud = Date.now();
    return { ok: true };
  },

  async cloudDownloadOrCreate() {
    const d = await this.cloudDownload();
    if (d.imported) return { imported: true, synced: true };
    const u = await this.cloudUpload();
    return { imported: false, uploaded: true, ...u };
  },

  async cloudSave() {
    if (!this.token || this._saving) return { ok: false, error: '未登录 Google' };
    this._saving = true;
    try { return await this.cloudUpload(); }
    catch (e) {
      if (String(e.message).includes('过期')) { this.token = null; try { sessionStorage.removeItem('ae.google.token'); } catch {} }
      return { ok: false, error: e.message };
    }
    finally { this._saving = false; }
  },

  async syncNow() {
    if (!this.token) return { ok: false, error: '未登录 Google' };
    const d = await this.cloudDownload();
    if (d.imported) return { ok: true, imported: true };
    const u = await this.cloudUpload();
    return { ok: true, imported: false, ...u };
  },
};

account.init();
