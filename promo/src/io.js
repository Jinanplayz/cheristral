// Talking back to server.mjs: progress lines and files to save.
export const log = (...a) => fetch('/log', { method: 'POST', body: a.map((x) => (typeof x === 'string' ? x : JSON.stringify(x))).join(' ') });
/** Save into promo/out, or into promo/ itself when `final` is set. */
export const save = (name, body, final = false) => fetch(`/save/${encodeURIComponent(name)}${final ? '?final=1' : ''}`, { method: 'POST', body });
export const done = (msg) => fetch('/done', { method: 'POST', body: msg });
