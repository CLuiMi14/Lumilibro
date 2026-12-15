// PIN opcional: bloquea la pantalla de Lumilibro. No cifra los datos guardados en el navegador.
const KEY = 'lumilibro:pin', FAIL = 'lumilibro:fail';
const b64 = u => btoa(String.fromCharCode(...new Uint8Array(u)));
const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
async function hash(pin, salt) {
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits']);
  return b64(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: 150000 }, k, 256));
}
const read = () => { try { return JSON.parse(localStorage.getItem(KEY)); } catch (e) { return null; } };
export const hasPin = () => { const p = read(); return !!(p && p.s && p.h); };
export async function setPin(pin) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  localStorage.setItem(KEY, JSON.stringify({ s: b64(salt), h: await hash(pin, salt) }));
  localStorage.removeItem(FAIL);
}
export async function checkPin(pin) {
  const p = read(); if (!p) return true;
  const f = (() => { try { return JSON.parse(localStorage.getItem(FAIL)) || { n: 0, until: 0 }; } catch (e) { return { n: 0, until: 0 }; } })();
  if (Date.now() < f.until) return { wait: Math.ceil((f.until - Date.now()) / 1000) };
  if (await hash(pin, unb64(p.s)) === p.h) { localStorage.removeItem(FAIL); return true; }
  f.n++; if (f.n >= 3) f.until = Date.now() + Math.min(600, 15 * 2 ** (f.n - 3)) * 1000;
  localStorage.setItem(FAIL, JSON.stringify(f));
  return false;
}
export const removePin = () => { localStorage.removeItem(KEY); localStorage.removeItem(FAIL); };
export const validPin = s => /^\d{4,8}$/.test(s);
