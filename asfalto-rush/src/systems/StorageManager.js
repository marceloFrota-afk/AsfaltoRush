// =============================================================
// StorageManager.js — persistência segura no localStorage
// (configurações, recordes por modo, carteira de engrenagens).
// Tolerante a navegadores sem localStorage (modo privado etc.).
// =============================================================
import { STORAGE_KEYS } from '../config/gameConfig.js';
import { MODE_ORDER } from '../config/modes.js';
import { DEFAULT_SKIN } from '../config/cosmetics.js';

export const DEFAULT_SETTINGS = {
  musicOn: true,
  sfxOn: true,
  masterVolume: 0.8,       // 0..1
  shake: 'normal',         // 'normal' | 'reduced' | 'off'
  highContrast: false,
  particles: true,         // partículas e rastro
  flashes: true,           // flashes de tela
  showFps: false,
  truckSkin: DEFAULT_SKIN,
  keyBindings: null        // null = usar DEFAULT_KEY_BINDINGS (remapeamento futuro)
};

function memoryStore() {
  const m = new Map();
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: (k) => m.delete(k)
  };
}

class StorageManagerClass {
  constructor() {
    this.store = this._detect();
    this._settings = null;
    this._records = null;
    this._wallet = null;
    this._ranking = null;
    this._playerName = null;
  }

  _detect() {
    try {
      const ls = globalThis.localStorage;
      const t = '__asfalto_test__';
      ls.setItem(t, '1');
      ls.removeItem(t);
      return ls;
    } catch (e) {
      return memoryStore();
    }
  }

  _read(key, fallback) {
    try {
      const raw = this.store.getItem(key);
      if (!raw) return fallback;
      const parsed = JSON.parse(raw);
      return parsed ?? fallback;
    } catch (e) {
      return fallback;
    }
  }

  _write(key, value) {
    try { this.store.setItem(key, JSON.stringify(value)); } catch (e) { /* cota cheia etc. */ }
  }

  exportSave() {
    return {
      format: 'asfalto-rush-save',
      version: 1,
      data: {
        [STORAGE_KEYS.SETTINGS]: { ...this.getSettings() },
        [STORAGE_KEYS.RECORDS]: JSON.parse(JSON.stringify(this.getRecords())),
        [STORAGE_KEYS.WALLET]: JSON.parse(JSON.stringify(this.getWallet())),
        [STORAGE_KEYS.RANKING]: JSON.parse(JSON.stringify(this.getRanking())),
        [STORAGE_KEYS.PLAYER_NAME]: this.getPlayerName()
      }
    };
  }

  validateSave(save) {
    const invalid = () => { throw new Error('Arquivo de save inválido ou incompatível.'); };
    if (!save || typeof save !== 'object' || Array.isArray(save)
      || save.format !== 'asfalto-rush-save' || save.version !== 1
      || !save.data || typeof save.data !== 'object' || Array.isArray(save.data)) invalid();

    const data = save.data;
    const settings = data[STORAGE_KEYS.SETTINGS];
    const records = data[STORAGE_KEYS.RECORDS];
    const wallet = data[STORAGE_KEYS.WALLET];
    const ranking = data[STORAGE_KEYS.RANKING];
    const playerName = data[STORAGE_KEYS.PLAYER_NAME];
    const isObject = (value) => value && typeof value === 'object' && !Array.isArray(value);
    const isNonnegativeNumber = (value) => Number.isFinite(value) && value >= 0;
    if (!isObject(settings) || !isObject(records) || !isObject(wallet)
      || !Array.isArray(ranking) || typeof playerName !== 'string'
      || typeof settings.musicOn !== 'boolean' || typeof settings.sfxOn !== 'boolean'
      || !Number.isFinite(settings.masterVolume) || settings.masterVolume < 0 || settings.masterVolume > 1
      || !['normal', 'reduced', 'off'].includes(settings.shake)
      || ['highContrast', 'particles', 'flashes', 'showFps'].some((key) => typeof settings[key] !== 'boolean')
      || typeof settings.truckSkin !== 'string'
      || (settings.keyBindings !== null && !isObject(settings.keyBindings))
      || !isNonnegativeNumber(wallet.gears)
      || !Array.isArray(wallet.unlockedSkins)
      || wallet.unlockedSkins.some((skin) => typeof skin !== 'string')
      || ranking.some((entry) => !isObject(entry) || typeof entry.name !== 'string'
        || !isNonnegativeNumber(entry.score) || !isNonnegativeNumber(entry.distance))) invalid();

    for (const mode of MODE_ORDER) {
      const record = records[mode];
      if (!isObject(record) || !isNonnegativeNumber(record.score) || !isNonnegativeNumber(record.distance)) invalid();
    }
    return data;
  }

  importSave(save) {
    const data = this.validateSave(save);
    const keys = Object.values(STORAGE_KEYS);
    const previous = new Map(keys.map((key) => [key, this.store.getItem(key)]));
    try {
      keys.forEach((key) => this.store.setItem(key, JSON.stringify(data[key])));
    } catch (error) {
      previous.forEach((value, key) => {
        try {
          if (value === null) this.store.removeItem(key);
          else this.store.setItem(key, value);
        } catch { /* Retain the original write error. */ }
      });
      console.error('Não foi possível gravar o save importado:', error);
      throw new Error('Não foi possível substituir o save atual.');
    }

    this._settings = null;
    this._records = null;
    this._wallet = null;
    this._ranking = null;
    this._playerName = null;
  }

  // ---------- Configurações ----------
  getSettings() {
    if (!this._settings) {
      this._settings = { ...DEFAULT_SETTINGS, ...this._read(STORAGE_KEYS.SETTINGS, {}) };
    }
    return this._settings;
  }

  updateSettings(patch) {
    this._settings = { ...this.getSettings(), ...patch };
    this._write(STORAGE_KEYS.SETTINGS, this._settings);
    return this._settings;
  }

  // ---------- Recordes ----------
  _emptyRecords() {
    const r = {};
    MODE_ORDER.forEach((m) => { r[m] = { score: 0, distance: 0 }; });
    return r;
  }

  getRecords() {
    if (!this._records) {
      this._records = { ...this._emptyRecords(), ...this._read(STORAGE_KEYS.RECORDS, {}) };
    }
    return this._records;
  }

  getRecord(mode) {
    return this.getRecords()[mode] || { score: 0, distance: 0 };
  }

  // Retorna { newScore, newDistance, best }
  submitRecord(mode, score, distance) {
    const records = this.getRecords();
    const cur = records[mode] || { score: 0, distance: 0 };
    const res = { newScore: false, newDistance: false };
    if (score > cur.score) { cur.score = Math.floor(score); res.newScore = true; }
    if (distance > cur.distance) { cur.distance = Math.floor(distance); res.newDistance = true; }
    records[mode] = cur;
    this._write(STORAGE_KEYS.RECORDS, records);
    res.best = { ...cur };
    return res;
  }

  resetRecords() {
    this._records = this._emptyRecords();
    this._write(STORAGE_KEYS.RECORDS, this._records);
  }

  // ---------- Ranking infinito ----------
  _sanitizeName(name) {
    let clean = String(name ?? '').replace(/[\r\n\t]/g, ' ').trim();
    clean = clean.replace(/[^\p{L}\p{N} _.-]/gu, '').trim();
    if (!clean) clean = 'PILOTO';
    return clean.slice(0, 12);
  }

  getRanking() {
    if (!this._ranking) {
      const raw = this._read(STORAGE_KEYS.RANKING, []);
      this._ranking = Array.isArray(raw) ? raw : [];
    }
    return this._ranking.filter((e) => e && typeof e === 'object').map((e) => ({
      name: this._sanitizeName(e.name),
      score: Math.max(0, Math.floor(Number(e.score) || 0)),
      distance: Math.max(0, Math.floor(Number(e.distance) || 0))
    })).sort((a, b) => b.score - a.score || b.distance - a.distance).slice(0, 10);
  }

  getPlayerName() {
    if (this._playerName === null) {
      this._playerName = this._sanitizeName(this._read(STORAGE_KEYS.PLAYER_NAME, 'PILOTO'));
    }
    return this._playerName;
  }

  submitRanking(name, score, distance) {
    const cleanName = this._sanitizeName(name);
    this._playerName = cleanName;
    this._write(STORAGE_KEYS.PLAYER_NAME, cleanName);
    const entry = { name: cleanName, score: Math.max(0, Math.floor(Number(score) || 0)), distance: Math.max(0, Math.floor(Number(distance) || 0)) };
    const ranking = [...this.getRanking(), entry].sort((a, b) => b.score - a.score || b.distance - a.distance).slice(0, 10);
    this._ranking = ranking;
    this._write(STORAGE_KEYS.RANKING, ranking);
    return ranking;
  }

  // ---------- Carteira (expansão futura: loja/cosméticos) ----------
  getWallet() {
    if (!this._wallet) {
      this._wallet = { gears: 0, unlockedSkins: [DEFAULT_SKIN], ...this._read(STORAGE_KEYS.WALLET, {}) };
    }
    return this._wallet;
  }

  addGears(n) {
    const w = this.getWallet();
    w.gears += Math.max(0, Math.floor(n));
    this._write(STORAGE_KEYS.WALLET, w);
    return w.gears;
  }
}

export const StorageManager = new StorageManagerClass();
