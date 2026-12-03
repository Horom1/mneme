// store.js — enregistrement des données sur le téléphone (IndexedDB).
//
// Deux "tiroirs" :
//  - meta   : le coffre chiffré qui contient toutes les fiches et les dossiers
//  - photos : une photo chiffrée par personne (rangées à part pour rester rapide)
// Quand l'appli est déverrouillée, les données déchiffrées vivent uniquement en mémoire.
'use strict';

const Store = (() => {
  // ---------- Accès à IndexedDB ----------
  let dbPromise = null;
  function open() {
    if (!dbPromise) {
      dbPromise = new Promise((resolve, reject) => {
        const req = indexedDB.open('mneme', 1);
        req.onupgradeneeded = () => {
          req.result.createObjectStore('meta');
          req.result.createObjectStore('photos');
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
    }
    return dbPromise;
  }

  async function run(storeName, mode, fn) {
    const db = await open();
    return new Promise((resolve, reject) => {
      const t = db.transaction(storeName, mode);
      let out;
      const r = fn(t.objectStore(storeName));
      if (r) r.onsuccess = () => { out = r.result; };
      t.oncomplete = () => resolve(out);
      t.onerror = () => reject(t.error);
      t.onabort = () => reject(t.error);
    });
  }
  const get = (s, k) => run(s, 'readonly', (os) => os.get(k));
  const put = (s, k, v) => run(s, 'readwrite', (os) => os.put(v, k));
  const del = (s, k) => run(s, 'readwrite', (os) => os.delete(k));

  async function entries(storeName) {
    const db = await open();
    return new Promise((resolve, reject) => {
      const out = [];
      const r = db.transaction(storeName).objectStore(storeName).openCursor();
      r.onsuccess = () => {
        const c = r.result;
        if (c) { out.push([c.key, c.value]); c.continue(); } else resolve(out);
      };
      r.onerror = () => reject(r.error);
    });
  }

  // Écrit le coffre + toutes les photos en une seule opération (tout ou rien)
  async function writeAll(vault, photoRecords) {
    const db = await open();
    return new Promise((resolve, reject) => {
      const t = db.transaction(['meta', 'photos'], 'readwrite');
      const ps = t.objectStore('photos');
      ps.clear();
      for (const [id, rec] of photoRecords) ps.put(rec, id);
      t.objectStore('meta').put(vault, 'vault');
      t.oncomplete = () => resolve();
      t.onerror = () => reject(t.error);
      t.onabort = () => reject(t.error);
    });
  }

  // ---------- État déverrouillé (en mémoire seulement) ----------
  let key = null;
  let salt = null;
  let iter = Crypto.ITER;
  let data = null;
  const photos = new Map(); // id -> { blob, url }

  function normalize(d) {
    d = d || {};
    d.v = 1;
    d.people = Array.isArray(d.people) ? d.people : [];
    d.folders = Array.isArray(d.folders) ? d.folders : [];
    d.lastBackup = d.lastBackup || 0;
    for (const p of d.people) {
      p.tags = p.tags || [];
      p.dossiers = p.dossiers || [];
      p.liens = p.liens || [];
    }
    return d;
  }

  function clearPhotoCache() {
    for (const { url } of photos.values()) URL.revokeObjectURL(url);
    photos.clear();
  }

  function cachePhoto(id, blob) {
    const old = photos.get(id);
    if (old) URL.revokeObjectURL(old.url);
    photos.set(id, { blob, url: URL.createObjectURL(blob) });
  }

  async function tryCode(code, vault) {
    const k = await Crypto.deriveKey(code, vault.salt, vault.iter);
    try {
      return { k, d: await Crypto.decryptJSON(k, vault.iv, vault.ct) };
    } catch (e) {
      return null; // mauvais code : le déchiffrement échoue
    }
  }

  // ---------- API utilisée par l'appli ----------
  async function hasVault() {
    return !!(await get('meta', 'vault'));
  }

  async function create(code) {
    salt = Crypto.rand(16);
    iter = Crypto.ITER;
    key = await Crypto.deriveKey(code, salt, iter);
    data = normalize({});
    await save();
  }

  async function unlock(code) {
    const vault = await get('meta', 'vault');
    const r = await tryCode(code, vault);
    if (!r) return false;
    key = r.k; salt = vault.salt; iter = vault.iter;
    data = normalize(r.d);
    await loadPhotos();
    return true;
  }

  async function checkCode(code) {
    return !!(await tryCode(code, await get('meta', 'vault')));
  }

  // Les enregistrements passent l'un après l'autre (file d'attente) :
  // le dernier écrit toujours la version la plus récente des données.
  let saving = Promise.resolve();
  async function writeVault() {
    if (!key) return;
    const { iv, ct } = await Crypto.encryptJSON(key, data);
    await put('meta', 'vault', { salt, iter, iv, ct });
  }
  function save() {
    saving = saving.then(writeVault, writeVault);
    return saving;
  }

  async function loadPhotos() {
    clearPhotoCache();
    for (const [id, rec] of await entries('photos')) {
      try {
        const bytes = await Crypto.decryptBytes(key, rec.iv, rec.ct);
        cachePhoto(id, new Blob([bytes], { type: 'image/jpeg' }));
      } catch (e) { /* photo illisible : ignorée */ }
    }
  }

  async function setPhoto(id, blob) {
    const bytes = new Uint8Array(await blob.arrayBuffer());
    await put('photos', id, await Crypto.encryptBytes(key, bytes));
    cachePhoto(id, blob);
  }

  async function removePhoto(id) {
    await del('photos', id);
    const old = photos.get(id);
    if (old) URL.revokeObjectURL(old.url);
    photos.delete(id);
  }

  const photoURL = (id) => (photos.get(id) || {}).url || null;

  function lock() {
    key = null; salt = null; data = null;
    clearPhotoCache();
  }

  async function changeCode(newCode) {
    const nSalt = Crypto.rand(16);
    const nKey = await Crypto.deriveKey(newCode, nSalt, Crypto.ITER);
    const recs = new Map();
    for (const [id, { blob }] of photos) {
      recs.set(id, await Crypto.encryptBytes(nKey, new Uint8Array(await blob.arrayBuffer())));
    }
    const { iv, ct } = await Crypto.encryptJSON(nKey, data);
    await writeAll({ salt: nSalt, iter: Crypto.ITER, iv, ct }, recs);
    key = nKey; salt = nSalt; iter = Crypto.ITER;
  }

  // Sauvegarde : un fichier texte qui contient tout, chiffré avec le code actuel
  async function makeBackup() {
    const ph = {};
    for (const [id, { blob }] of photos) ph[id] = Crypto.toB64(new Uint8Array(await blob.arrayBuffer()));
    const { iv, ct } = await Crypto.encryptJSON(key, { db: data, photos: ph });
    return JSON.stringify({
      app: 'mneme', v: 1, created: new Date().toISOString(),
      salt: Crypto.toB64(salt), iter, iv: Crypto.toB64(iv), ct: Crypto.toB64(ct)
    });
  }

  async function openBackup(obj, code) {
    try {
      const k = await Crypto.deriveKey(code, Crypto.fromB64(obj.salt), obj.iter);
      return await Crypto.decryptJSON(k, Crypto.fromB64(obj.iv), Crypto.fromB64(obj.ct));
    } catch (e) {
      return null;
    }
  }

  // Remplace toutes les données par celles de la sauvegarde (rechiffrées avec le code actuel)
  async function applyBackup(payload) {
    const newData = normalize(payload.db);
    const recs = new Map();
    const blobs = new Map();
    for (const [id, b64] of Object.entries(payload.photos || {})) {
      const bytes = Crypto.fromB64(b64);
      recs.set(id, await Crypto.encryptBytes(key, bytes));
      blobs.set(id, new Blob([bytes], { type: 'image/jpeg' }));
    }
    const { iv, ct } = await Crypto.encryptJSON(key, newData);
    await writeAll({ salt, iter, iv, ct }, recs);
    data = newData;
    clearPhotoCache();
    for (const [id, blob] of blobs) cachePhoto(id, blob);
  }

  return {
    get data() { return data; },
    isUnlocked: () => !!key,
    hasVault, create, unlock, checkCode, save, lock, changeCode,
    setPhoto, removePhoto, photoURL,
    makeBackup, openBackup, applyBackup
  };
})();
