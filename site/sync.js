'use strict';
/* Cloud sync. localStorage stays the working copy (offline); Supabase mirrors it when online.
   Uses globals from index.html: S, ME, KEY, save, render, toggles, palette. */
(() => {
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
  const cfg = window.SB || {};
  if (!cfg.url || !cfg.key || !ME) return;

  const AUTH = 'bibleMust.sb.' + ME.id, SEEN = KEY + '.seen';
  const get = k => { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } };
  const set = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
  let auth = get(AUTH), busy = false;

  const bar = document.createElement('div');
  bar.className = 'card noprint';
  bar.innerHTML = `<b>☁ Sync / Hifadhi mtandaoni</b>
    <form><input type="text" inputmode="email" autocomplete="email" placeholder="Email / Barua pepe" aria-label="Email">
    <input type="password" autocomplete="current-password" placeholder="Sync password (6+)" aria-label="Sync password">
    <div class="row"><button class="primary" value="in">Sign in</button><button value="up">Create sync account</button></div></form>
    <div class="row"><span class="mute"></span><button type="button" class="link">Stop syncing</button></div>`;
  document.getElementById('app').prepend(bar);
  const form = bar.querySelector('form'), [email, pass] = form.querySelectorAll('input'),
    status = bar.querySelector('span'), off = bar.querySelector('.link');
  const say = m => { status.textContent = m; };
  const show = () => { form.hidden = !!auth; off.hidden = !auth; };

  async function api(path, opts = {}, token) {
    const r = await fetch(cfg.url.replace(/\/$/, '') + path, { ...opts, headers: {
      apikey: cfg.key, 'Content-Type': 'application/json',
      ...(token ? { Authorization: 'Bearer ' + token } : {}), ...opts.headers } });
    const t = await r.text(), j = t ? JSON.parse(t) : null;
    if (!r.ok) throw Object.assign(new Error(j?.msg || j?.message || j?.error_description || 'Error ' + r.status), { status: r.status });
    return j;
  }
  const keep = j => { auth = { access: j.access_token, refresh: j.refresh_token,
    exp: Date.now() + (j.expires_in - 60) * 1000, email: j.user?.email }; set(AUTH, auth); };
  async function token() {
    if (Date.now() < auth.exp) return auth.access;
    keep(await api('/auth/v1/token?grant_type=refresh_token', { method: 'POST', body: JSON.stringify({ refresh_token: auth.refresh }) }));
    return auth.access;
  }

  /* Nothing typed is ever lost: highest count per verse/language, union of daily logs.
     Position and settings come from whichever side changed last. */
  function merge(a, b) {
    const [newer, older] = (b.at || 0) > (a.at || 0) ? [b, a] : [a, b];
    const out = { ...older, ...newer, p: {}, log: {} };
    for (const s of [a, b]) {
      for (const [k, n] of Object.entries(s.p || {})) {
        const m = out.p[k] || [0, 0];
        out.p[k] = [Math.max(m[0], n[0] || 0), Math.max(m[1], n[1] || 0)];
      }
      for (const [d, v] of Object.entries(s.log || {})) out.log[d] = { ...out.log[d], ...v };
    }
    return out;
  }
  const canon = o => JSON.stringify(o, (k, v) => v && typeof v === 'object' && !Array.isArray(v)
    ? Object.fromEntries(Object.entries(v).sort(([x], [y]) => (x < y ? -1 : 1))) : v);
  const body = s => { const { at, ...rest } = s; return canon(rest); };
  function stamp() {           // note when this device last changed something
    const now = body(S), seen = get(SEEN);
    if (seen !== now && (seen !== null || Object.keys(S.p).length)) { S.at = Date.now(); save(); }
    set(SEEN, now);
  }

  async function sync() {
    if (!auth || busy) return;
    stamp();
    if (!navigator.onLine) return say('Offline: saved on this device.');
    busy = true;
    try {
      const t = await token();
      const rows = await api('/rest/v1/progress?select=data', {}, t);
      const cloud = rows[0]?.data;
      const merged = cloud ? merge(S, cloud) : S;
      if (body(merged) !== body(S)) {          // cloud had something new → update local storage
        Object.assign(S, merged); save(); set(SEEN, body(S));
        document.getElementById('goal').value = S.goal;
        document.getElementById('mode').value = S.mode;
        document.getElementById('reps').value = S.reps;
        document.getElementById('name').value = S.name || '';
        toggles(); palette();
        if (![...document.querySelectorAll('#boxes textarea')].some(x => x.value)) render();
      }
      if (!cloud || canon(cloud) !== canon(S)) {
        await api('/rest/v1/progress?on_conflict=user_id', { method: 'POST',
          headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
          body: JSON.stringify({ data: S, updated_at: new Date().toISOString() }) }, t);
      }
      say(`Synced ✓ ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} · ${auth.email || ''}`);
    } catch (e) {
      if (e.status === 401 || /refresh token/i.test(e.message)) { auth = null; localStorage.removeItem(AUTH); show(); say('Please sign in again.'); }
      else say('Not synced yet (saved on this device): ' + e.message);
    } finally { busy = false; }
  }

  form.onsubmit = async e => {
    e.preventDefault();
    const up = e.submitter?.value === 'up';
    say('…');
    try {
      const j = await api(up ? '/auth/v1/signup' : '/auth/v1/token?grant_type=password',
        { method: 'POST', body: JSON.stringify({ email: email.value.trim(), password: pass.value }) });
      if (!j.access_token) return say('Check your email, confirm, then press Sign in.');
      keep(j); pass.value = ''; show(); await sync();
    } catch (x) { say(x.message); }
  };
  off.onclick = () => { auth = null; localStorage.removeItem(AUTH); show(); say('Sync off. Progress stays on this device.'); };

  show();
  addEventListener('online', sync);
  addEventListener('offline', () => say('Offline: saved on this device.'));
  document.addEventListener('visibilitychange', sync);
  setInterval(sync, 15000);
  sync();
})();
