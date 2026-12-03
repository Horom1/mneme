// crypto.js — chiffrement des données avec le code.
//
// Principe : à partir de ton code à 6 chiffres et d'un "sel" aléatoire, on fabrique
// une clé de chiffrement (PBKDF2, volontairement lent pour freiner les essais).
// Cette clé chiffre les fiches et les photos en AES-GCM (standard utilisé par les banques).
// Le code lui-même n'est jamais enregistré nulle part.
'use strict';

const Crypto = (() => {
  const enc = new TextEncoder();
  const dec = new TextDecoder();
  const ITER = 310000; // nombre de tours de PBKDF2

  const rand = (n) => crypto.getRandomValues(new Uint8Array(n));

  async function deriveKey(code, salt, iter = ITER) {
    const base = await crypto.subtle.importKey('raw', enc.encode(code), 'PBKDF2', false, ['deriveKey']);
    return crypto.subtle.deriveKey(
      { name: 'PBKDF2', salt, iterations: iter, hash: 'SHA-256' },
      base,
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt', 'decrypt']
    );
  }

  async function encryptBytes(key, bytes) {
    const iv = rand(12);
    const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, bytes));
    return { iv, ct };
  }

  async function decryptBytes(key, iv, ct) {
    return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, ct));
  }

  const encryptJSON = (key, obj) => encryptBytes(key, enc.encode(JSON.stringify(obj)));
  const decryptJSON = async (key, iv, ct) => JSON.parse(dec.decode(await decryptBytes(key, iv, ct)));

  // Conversions pour écrire des octets dans un fichier texte (sauvegarde)
  function toB64(u8) {
    let s = '';
    for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
    return btoa(s);
  }
  function fromB64(b64) {
    const s = atob(b64);
    const u8 = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++) u8[i] = s.charCodeAt(i);
    return u8;
  }

  return { ITER, rand, deriveKey, encryptBytes, decryptBytes, encryptJSON, decryptJSON, toB64, fromB64 };
})();
