'use strict';
/* Cloud sync. localStorage stays the working copy (offline); Supabase mirrors it when online.
   Uses globals from index.html: S, ME, KEY, save, render, toggles, palette. */
(() => {
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
  if (!ME) return;

  /* One saved report per day, kept inside S so it is stored locally, backed up and synced. */
  const times = () => Object.values(S.p).reduce((a, n) => a + n[0] + n[1], 0);
  function snapshot() {
    const total = times(), day = today();
    if (!total || S.reports?.[day]?.times === total) return;
    const t = stats(), books = {};
    t.books.forEach((b, i) => { if (b.en || b.sw) books[EN[i]] = { done: b.done, en: b.en, sw: b.sw, of: b.total }; });
    S.reports = { ...S.reports, [day]: { completed: t.both, percent: +(100 * t.both / t.total).toFixed(3),
      english: t.en, swahili: t.sw, times: total, today: Object.keys(S.log[day] || {}).length,
      goal: S.goal, streak: streak(), colours: t.col, books } };
    save();
  }

  const card = document.createElement('div');
  card.innerHTML = '<h2 data-sw="Ripoti zilizohifadhiwa">Saved reports</h2><div class="card"><table></table><div class="row noprint"><button type="button" data-sw="Pakua zote (CSV)">Download all (CSV)</button></div></div>';
  document.getElementById('report').append(card);
  const HEAD = ['Date', 'Completed', 'Percent', 'English', 'Swahili', 'Times typed', 'Verses that day', 'Streak'];
  const rows = () => Object.entries(S.reports || {}).sort(([a], [b]) => (a < b ? 1 : -1))
    .map(([d, r]) => [d, r.completed, r.percent, r.english, r.swahili, r.times, r.today, r.streak]);
  function list() {
    snapshot();
    const pick = c => [c[0], c[1], c[5], c[6], c[7]];
    const head = L(pick(HEAD), ['Tarehe', 'Zilizokamilika', 'Mara', 'Mistari ya siku', 'Mfululizo']);
    card.querySelector('table').innerHTML = [head, ...rows().map(pick)]
      .map((r, i) => '<tr>' + r.map(x => (i ? `<td>${Number(x) === x ? x : String(x).replace(/[^\d-]/g, '')}</td>` : `<th>${x}</th>`)).join('') + '</tr>').join('');
  }
  card.querySelector('button').onclick = () => download('bible-reports-' + today() + '.csv',
    '\ufeff' + [HEAD, ...rows()].map(r => r.join(',')).join('\n'), 'text/csv');
  document.getElementById('tRep').addEventListener('click', list);
  snapshot();
  setInterval(snapshot, 15000);
  applyLang();

  const cfg = window.SB || {};
  if (!cfg.url || !cfg.key) return;

  const AUTH = 'bibleMust.sb.' + ME.id, SEEN = KEY + '.seen';
  const get = k => { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } };
  const set = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
  let auth = get(AUTH), busy = false;

  const bar = document.createElement('details');
  bar.className = 'noprint';
  bar.innerHTML = `<summary>☁ <span data-sw="Hifadhi mtandaoni">Sync to another phone</span></summary>
    <form><input type="text" inputmode="email" autocomplete="email" placeholder="Email" aria-label="Email">
    <input type="password" autocomplete="current-password" placeholder="Sync password (6+)" aria-label="Sync password">
    <div class="row"><button class="primary" value="in" data-sw="Ingia">Sign in</button><button value="up" data-sw="Fungua akaunti">Create sync account</button></div></form>
    <div class="row"><span class="mute"></span><button type="button" class="link" data-sw="Acha kusawazisha">Stop syncing</button></div>`;
  document.getElementById('app').append(bar);
  const form = bar.querySelector('form'), [email, pass] = form.querySelectorAll('input'),
    status = bar.querySelector('span'), off = bar.querySelector('.link');
  const say = m => { status.textContent = m; };
  window.syncLang = () => { email.placeholder = L('Email', 'Barua pepe'); pass.placeholder = L('Password (6+)', 'Nywila (6+)'); };
  applyLang();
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
    delete out.reports;
    for (const s of [a, b]) {
      for (const [k, n] of Object.entries(s.p || {})) {
        const m = out.p[k] || [0, 0];
        out.p[k] = [Math.max(m[0], n[0] || 0), Math.max(m[1], n[1] || 0)];
      }
      for (const [d, v] of Object.entries(s.log || {})) out.log[d] = { ...out.log[d], ...v };
      for (const [d, r] of Object.entries(s.reports || {}))
        if (!out.reports?.[d] || r.times > out.reports[d].times) out.reports = { ...out.reports, [d]: r };
    }
    return out;
  }
  const canon = o => JSON.stringify(o, (k, v) => v && typeof v === 'object' && !Array.isArray(v)
    ? Object.fromEntries(Object.entries(v).sort(([x], [y]) => (x < y ? -1 : 1))) : v);
  const body = s => { const { at, ...rest } = s; return canon(rest); };
  const mine = s => { const { reports, ...rest } = s; return body(rest); };
  function stamp() {           // note when this device last changed something
    const now = mine(S), seen = get(SEEN);
    if (seen !== now && (seen !== null || Object.keys(S.p).length)) { S.at = Date.now(); save(); }
    set(SEEN, now);
  }

  async function sync() {
    if (!auth || busy) return;
    stamp(); snapshot();
    if (!navigator.onLine) return say(L('Offline: saved on this device.', 'Huna mtandao: imehifadhiwa kwenye kifaa.'));
    busy = true;
    try {
      const t = await token();
      const rows = await api('/rest/v1/progress?select=data', {}, t);
      const cloud = rows[0]?.data;
      const merged = cloud ? merge(S, cloud) : S;
      if (body(merged) !== body(S)) {          // cloud had something new → update local storage
        Object.assign(S, merged); save(); set(SEEN, mine(S));
        document.getElementById('goal').value = S.goal;
        document.getElementById('mode').value = S.mode;
        document.getElementById('reps').value = S.reps;
        document.getElementById('name').value = S.name || '';
        toggles(); palette();
        if (!boxes.some(x => x.slots.some(Boolean))) render();
      }
      if (!cloud || canon(cloud) !== canon(S)) {
        await api('/rest/v1/progress?on_conflict=user_id', { method: 'POST',
          headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
          body: JSON.stringify({ data: S, updated_at: new Date().toISOString() }) }, t);
      }
      say(`${L('Synced', 'Imesawazishwa')} ✓ ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} · ${auth.email || ''}`);
    } catch (e) {
      if (e.status === 401 || /refresh token/i.test(e.message)) { auth = null; localStorage.removeItem(AUTH); show(); say(L('Please sign in again.', 'Tafadhali ingia tena.')); }
      else say(L('Not synced yet (saved on this device): ', 'Bado haijasawazishwa (imehifadhiwa kwenye kifaa): ') + e.message);
    } finally { busy = false; }
  }

  form.onsubmit = async e => {
    e.preventDefault();
    const up = e.submitter?.value === 'up';
    say('…');
    try {
      const j = await api(up ? '/auth/v1/signup' : '/auth/v1/token?grant_type=password',
        { method: 'POST', body: JSON.stringify({ email: email.value.trim(), password: pass.value }) });
      if (!j.access_token) return say(L('Check your email, confirm, then press Sign in.', 'Angalia barua pepe, thibitisha, kisha bonyeza Ingia.'));
      keep(j); pass.value = ''; show(); await sync();
    } catch (x) { say(x.message); }
  };
  off.onclick = () => { auth = null; localStorage.removeItem(AUTH); show(); say(L('Sync off. Progress stays on this device.', 'Usawazishaji umezimwa. Maendeleo yanabaki kwenye kifaa.')); };

  show();
  addEventListener('online', sync);
  addEventListener('offline', () => say(L('Offline: saved on this device.', 'Huna mtandao: imehifadhiwa kwenye kifaa.')));
  document.addEventListener('visibilitychange', sync);
  setInterval(sync, 15000);
  sync();
})();
