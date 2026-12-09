// app.js — interfaz de Finanzas
{
const C = window.Core;
const $ = id => document.getElementById(id);
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = v => (v < 0 ? '−$' : '$') + Math.abs(v).toLocaleString('es-SV', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const num = s => { const v = parseFloat(String(s || '').replace(/[$\s]/g, '').replace(',', '.')); return isFinite(v) ? v : NaN; };
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const now = () => new Date();
const today = () => C.ymd(now());
const curM = () => today().slice(0, 7);
const KIND = { efectivo: 'Efectivo', debito: 'Tarjeta de débito', credito: 'Tarjeta de crédito', prestamo: 'Préstamo', transferencia: 'Transferencia' };

/* ---------- datos ---------- */
const KEY = 'finanzas_v2';
function fresh() {
  return {
    v: 2, tx: [], learn: {}, challenges: {}, debts: [],
    cats: { gasto: Object.keys(C.DEF.gasto).concat(C.DEBT_CAT), ingreso: Object.keys(C.DEF.ingreso) },
    accts: [{ id: 'efectivo', name: 'Efectivo', kind: 'efectivo' }, { id: 'debito', name: 'Tarjeta de débito', kind: 'debito' },
            { id: 'credito', name: 'Tarjeta de crédito', kind: 'credito' }, { id: 'transfer', name: 'Transferencia', kind: 'transferencia' }],
    budget: { on: false, total: 0, cats: {}, thresholds: [50, 80, 100], msg: '', fired: {} },
    settings: { voice: 'teclado', saldoInicial: 0, lastMonthlySeen: '' }
  };
}
function normalize(s) {
  const f = fresh();
  for (const k of Object.keys(f)) if (s[k] == null) s[k] = f[k];
  s.budget = Object.assign(f.budget, s.budget); s.settings = Object.assign(f.settings, s.settings);
  if (!s.cats.gasto.includes(C.DEBT_CAT)) s.cats.gasto.push(C.DEBT_CAT);
  return s;
}
let st = null;
try { st = JSON.parse(localStorage.getItem(KEY)); } catch (e) {}
if (st && Array.isArray(st.tx)) st = normalize(st); else st = fresh();
// trae los datos de la primera versión, si existen (una sola vez)
if (!st.migratedV1) {
  try {
    const old = JSON.parse(localStorage.getItem('misfinanzas_v1'));
    if (old && Array.isArray(old.tx) && old.tx.length && !st.tx.length) {
      const map = { Efectivo: 'efectivo', Transferencia: 'transfer' };
      if (old.tx.some(x => x.method === 'Tarjeta')) { st.accts.push({ id: 'tarjeta1', name: 'Tarjeta', kind: 'debito' }); map.Tarjeta = 'tarjeta1'; }
      st.tx = old.tx.map(x => ({ id: x.id, type: x.type, amount: x.amount, cat: x.cat, desc: x.desc, date: x.date, acct: map[x.method] || '', debt: '', raw: x.raw || '', ts: x.ts || Date.now() }));
      for (const t of ['gasto', 'ingreso']) for (const c of (old.cats && old.cats[t]) || []) if (!st.cats[t].includes(c)) st.cats[t].push(c);
      st.learn = Object.assign({}, old.learn || {}, st.learn);
    }
  } catch (e) {}
  st.migratedV1 = true;
}
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) { toast('No se pudo guardar: ' + e.message); } };
save();
if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
const ctx = () => ({ accts: st.accts, debts: st.debts, learn: st.learn });
const acctName = id => (st.accts.find(a => a.id === id) || {}).name || '';
const debtById = id => st.debts.find(d => d.id === id);

let tt; function toast(m) { const e = $('toast'); e.textContent = m; e.classList.add('show'); clearTimeout(tt); tt = setTimeout(() => e.classList.remove('show'), 3000); }
function download(name, content, type) { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([content], { type })); a.download = name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000); }

/* ---------- navegación ---------- */
const TITLES = { inicio: 'Inicio', movs: 'Movimientos', reportes: 'Reportes y retos', presupuesto: 'Presupuesto', deudas: 'Deudas', medios: 'Medios de pago', ajustes: 'Ajustes y respaldo' };
let view = 'inicio';
function show(v) {
  view = v;
  for (const k of Object.keys(TITLES)) $('v-' + k).classList.toggle('hidden', k !== v);
  for (const b of $('drawer').querySelectorAll('button[data-v]')) b.classList.toggle('sel', b.dataset.v === v);
  $('title').textContent = TITLES[v];
  document.body.classList.remove('menu');
  window.scrollTo(0, 0);
  render();
}
$('menuBtn').onclick = () => document.body.classList.add('menu');
$('scrim').onclick = () => document.body.classList.remove('menu');
$('drawer').onclick = e => { const b = e.target.closest('button[data-v]'); if (b) show(b.dataset.v); };
$('seeAll').onclick = () => show('movs');

/* ---------- efecto de un movimiento sobre las deudas ---------- */
function applyDebt(x, sign) {
  if (!x) return;
  if (x.debt) { const d = debtById(x.debt); if (d) d.balance = Math.round((d.balance - sign * x.amount) * 100) / 100; return; }
  if (x.type === 'gasto') {
    const a = st.accts.find(a => a.id === x.acct);
    const d = a && a.debtId && debtById(a.debtId);
    if (d) d.balance = Math.round((d.balance + sign * x.amount) * 100) / 100;
  }
}

/* ---------- inicio ---------- */
let notices = [];
function balHTML(m) {
  const s = C.monthStats(st, m);
  return `<div><span>Ingresos</span><b class="in">${money(s.ing)}</b></div><div><span>Gastos</span><b class="out">${money(s.gas)}</b></div><div><span>Disponible</span><b class="${s.flow < 0 ? 'out' : ''}">${money(s.flow)}</b></div>`;
}
function txHTML(x) {
  const sub = [x.cat, acctName(x.acct)].filter(Boolean).map(esc).join(' · ');
  const inc = x.type === 'ingreso';
  return `<div class="tx" data-id="${esc(x.id)}"><div><div>${esc(x.desc)}</div><div class="mute">${sub}</div></div><div class="amt ${inc ? 'in' : 'out'}">${inc ? '+' : '−'}${money(x.amount)}</div></div>`;
}
const sorted = () => [...st.tx].sort((a, b) => b.date.localeCompare(a.date) || b.ts - a.ts);
const ICON_KB = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="2" y="6" width="20" height="12" rx="2"/><path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M7 14h10"/></svg>';
const ICON_MIC = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg>';
function capHint(listening) {
  const g = st.settings.voice === 'google';
  $('bigBtn').innerHTML = g ? ICON_MIC : ICON_KB;
  $('capHint').textContent = listening ? 'Escuchando… toca de nuevo para terminar'
    : g ? 'Toca y habla. Puedes decir varios: "5 en café y 20 en gasolina con débito"'
    : 'Toca aquí, luego el micrófono de tu teclado y habla. Puedes decir varios movimientos a la vez.';
}
function renderInicio() {
  const m = curM(), pm = C.prevMonth(m);
  let html = '';
  if (st.settings.lastMonthlySeen !== pm && st.tx.some(x => x.date.startsWith(pm)))
    html += `<div class="card notice"><div class="crow"><span>Tu reporte de <b>${C.monthName(pm)}</b> está listo, con retos para este mes.</span><button class="pri" id="seeMonthly">Ver</button></div></div>`;
  html += notices.map((n, i) => `<div class="card notice alert"><div class="crow"><span>${esc(n.text)}</span><button data-dismiss="${i}" aria-label="Cerrar">✕</button></div></div>`).join('');
  $('notices').innerHTML = html;
  $('bal').innerHTML = balHTML(m);
  capHint(!!rec);
  const r = sorted().slice(0, 5);
  $('recent').innerHTML = r.length ? r.map(txHTML).join('') : '<p class="mute">Aún no hay movimientos. ¡Dicta el primero!</p>';
  const d = C.dailyReport(st, today(), now());
  $('todayCard').innerHTML = `<b>Resumen de hoy</b>${d.lines.map(l => `<div class="mute" style="margin-top:4px">${esc(l)}</div>`).join('')}`;
  renderDrafts();
}
$('notices').onclick = e => {
  if (e.target.id === 'seeMonthly') { st.settings.lastMonthlySeen = C.prevMonth(curM()); save(); rTab = 'mes'; $('rMonth').value = C.prevMonth(curM()); show('reportes'); return; }
  const i = e.target.dataset.dismiss; if (i != null) { notices.splice(+i, 1); renderInicio(); }
};

/* ---------- borradores (confirmar antes de guardar) ---------- */
let drafts = [];
function catOptions(type, sel) {
  const list = st.cats[type].slice(); if (sel && !list.includes(sel)) list.push(sel);
  return list.map(c => `<option ${c === sel ? 'selected' : ''}>${esc(c)}</option>`).join('') + '<option value="__new">+ Nueva categoría…</option>';
}
function draftHTML(d, i) {
  const acctOpts = '<option value="">Sin especificar</option>' + st.accts.map(a => `<option value="${esc(a.id)}" ${a.id === d.acct ? 'selected' : ''}>${esc(a.name)}</option>`).join('');
  const debtOpts = st.debts.length ? st.debts.map(x => `<option value="${esc(x.id)}" ${x.id === d.debt ? 'selected' : ''}>${esc(x.name)}</option>`).join('') : '<option value="">Primero agrega una deuda</option>';
  const isPay = d.cat === C.DEBT_CAT;
  return `<div class="card draft" data-i="${i}">
  <div class="dh"><div class="seg"><button type="button" data-act="type" data-t="gasto" class="${d.type === 'gasto' ? 'sel' : ''}">Gasto</button><button type="button" data-act="type" data-t="ingreso" class="${d.type === 'ingreso' ? 'sel' : ''}">Ingreso</button></div>
  ${d.id ? '' : `<button class="ib" data-act="rm" aria-label="Quitar este movimiento"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg></button>`}</div>
  <label>Monto ($)</label><input data-f="amount" inputmode="decimal" value="${d.amount != null ? Number(d.amount).toFixed(2) : ''}" class="${d.sure ? '' : 'warn'}">
  <label>Categoría</label><select data-f="cat">${catOptions(d.type, d.cat)}</select>
  <input data-f="newcat" class="hidden" placeholder="Nombre de la nueva categoría" style="margin-top:8px">
  <div class="${isPay ? '' : 'hidden'}" data-w="debt"><label>¿A qué deuda?</label><select data-f="debt">${debtOpts}</select></div>
  <label>Descripción</label><input data-f="desc" value="${esc(d.desc)}">
  <div class="row"><div><label>Fecha</label><input type="date" data-f="date" value="${esc(d.date)}"></div><div><label>${isPay ? 'Pagado desde' : 'Medio de pago'}</label><select data-f="acct">${acctOpts}</select></div></div>
  ${d.raw ? `<div class="mute small" style="margin-top:8px">Dijiste: "${esc(d.raw)}"${d.sure ? '' : ' · revisa el monto'}</div>` : ''}
  ${d.id ? '<button class="danger wide" data-act="del" style="margin-top:12px">Eliminar movimiento</button>' : ''}
  </div>`;
}
function renderDrafts() {
  $('drafts').innerHTML = drafts.map(draftHTML).join('');
  $('draftBar').classList.toggle('hidden', !drafts.length);
  $('saveAll').textContent = drafts.some(d => d.id) ? 'Guardar cambios' : drafts.length > 1 ? `Guardar los ${drafts.length}` : 'Guardar';
}
function syncDrafts() {
  for (const el of $('drafts').querySelectorAll('.draft')) {
    const d = drafts[+el.dataset.i]; if (!d) continue;
    const f = n => el.querySelector(`[data-f="${n}"]`);
    d.amountTxt = f('amount').value; d.cat = f('cat').value; d.newcat = f('newcat').value;
    d.desc = f('desc').value; d.date = f('date').value; d.acct = f('acct').value; d.debt = f('debt').value;
    const a = num(d.amountTxt); d.amount = isFinite(a) ? a : null;
  }
}
function openDrafts(list) { drafts = list; if (view !== 'inicio') show('inicio'); else renderDrafts(); setTimeout(() => $('drafts').scrollIntoView({ behavior: 'smooth', block: 'start' }), 50); }
function process() {
  const raw = $('txt').value.trim();
  if (!raw) return toast('Dicta o escribe algo primero');
  const list = C.parseAll(raw, ctx(), now());
  for (const p of list) if (!st.cats[p.type].includes(p.cat)) st.cats[p.type].push(p.cat);
  openDrafts(list);
  if (list.length > 1) toast(`Encontré ${list.length} movimientos. Revisa y guarda.`);
}
$('procBtn').onclick = process;
$('txt').addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); process(); } });
$('txt').addEventListener('beforeinput', e => { if (e.inputType === 'insertLineBreak') { e.preventDefault(); process(); } });
$('drafts').addEventListener('click', e => {
  const b = e.target.closest('[data-act]'); if (!b) return;
  const el = b.closest('.draft'), i = +el.dataset.i; syncDrafts(); const d = drafts[i];
  if (b.dataset.act === 'rm') { drafts.splice(i, 1); renderDrafts(); }
  else if (b.dataset.act === 'type') {
    const t = b.dataset.t; if (t === d.type) return;
    d.type = t; d.debt = '';
    d.cat = d.raw ? C.parseOne(d.raw, ctx(), now(), t).cat : st.cats[t][0];
    if (!st.cats[t].includes(d.cat)) st.cats[t].push(d.cat);
    renderDrafts();
  } else if (b.dataset.act === 'del') {
    if (!confirm('¿Eliminar este movimiento?')) return;
    const old = st.tx.find(x => x.id === d.id); applyDebt(old, -1);
    st.tx = st.tx.filter(x => x.id !== d.id); save(); drafts = []; render(); toast('Eliminado');
  }
});
$('drafts').addEventListener('change', e => {
  const s = e.target; if (s.dataset.f !== 'cat') return;
  const el = s.closest('.draft');
  el.querySelector('[data-f="newcat"]').classList.toggle('hidden', s.value !== '__new');
  el.querySelector('[data-w="debt"]').classList.toggle('hidden', s.value !== C.DEBT_CAT);
  if (s.value === '__new') el.querySelector('[data-f="newcat"]').focus();
});
$('dropAll').onclick = () => { drafts = []; $('txt').value = ''; renderDrafts(); };
$('saveAll').onclick = () => {
  syncDrafts();
  for (const [i, d] of drafts.entries()) {
    const label = drafts.length > 1 ? ` (movimiento ${i + 1})` : '';
    if (!(d.amount > 0)) return toast('Escribe un monto válido' + label);
    if (d.cat === '__new') { d.cat = (d.newcat || '').trim(); if (!d.cat) return toast('Escribe el nombre de la categoría' + label); }
    if (d.cat === C.DEBT_CAT && !debtById(d.debt)) return toast('Elige a qué deuda va el pago' + label + '. Si no existe, créala en Deudas.');
    if (!d.date) return toast('Falta la fecha' + label);
  }
  let edited = false; const months = new Set();
  for (const d of drafts) {
    if (!st.cats[d.type].includes(d.cat)) st.cats[d.type].push(d.cat);
    const isPay = d.type === 'gasto' && d.cat === C.DEBT_CAT;
    const recd = { id: d.id || uid(), type: d.type, amount: Math.round(d.amount * 100) / 100, cat: d.cat, desc: (d.desc || '').trim() || d.cat,
      date: d.date, acct: d.acct || '', debt: isPay ? d.debt : '', raw: d.raw || '', ts: d.ts || Date.now() };
    const i = st.tx.findIndex(x => x.id === recd.id);
    if (i >= 0) { applyDebt(st.tx[i], -1); st.tx[i] = recd; edited = true; } else st.tx.push(recd);
    applyDebt(recd, +1);
    if (!isPay) for (const w of C.learnTokens(recd.desc)) st.learn[recd.type + '|' + w] = recd.cat;
    months.add(recd.date.slice(0, 7));
  }
  const n = drafts.length;
  if (months.has(curM())) { const al = C.budgetAlerts(st, curM()); if (al.length) notices = notices.concat(al); }
  save(); drafts = []; $('txt').value = ''; render();
  toast(notices.length ? notices[notices.length - 1].text : edited ? 'Cambios guardados' : n > 1 ? `${n} movimientos guardados` : 'Guardado');
  if (notices.length) window.scrollTo({ top: 0, behavior: 'smooth' });
};
document.addEventListener('click', e => {
  const t = e.target.closest('.tx'); if (!t) return;
  const x = st.tx.find(y => y.id === t.dataset.id); if (!x) return;
  openDrafts([{ ...x, sure: true }]);
});

/* ---------- voz ---------- */
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
let rec = null, lang = 'es-SV';
function startGoogle() {
  if (!SR) { toast('Este navegador no tiene dictado. Usa el micrófono del teclado.'); $('txt').focus(); return; }
  rec = new SR(); rec.lang = lang; rec.interimResults = true; rec.continuous = false;
  let got = false, retry = false;
  rec.onresult = e => { let s = ''; for (const r of e.results) s += r[0].transcript; $('txt').value = s; got = true; };
  rec.onerror = e => {
    if (e.error === 'language-not-supported' && lang !== 'es-ES') { lang = 'es-ES'; retry = true; return; }
    const M = { 'not-allowed': 'Permite el micrófono para dictar', 'no-speech': 'No escuché nada, intenta de nuevo', network: 'Sin internet. Cambia a "Micrófono del teclado" en Ajustes.' };
    toast(M[e.error] || 'Error de dictado: ' + e.error);
  };
  rec.onend = () => { $('bigBtn').classList.remove('on'); rec = null; capHint(false); if (retry) return startGoogle(); if (got && $('txt').value.trim()) process(); };
  try { rec.start(); $('bigBtn').classList.add('on'); capHint(true); } catch (e) { rec = null; toast('No se pudo iniciar el dictado'); }
}
$('bigBtn').onclick = () => {
  if (st.settings.voice === 'google') return rec ? rec.stop() : startGoogle();
  const t = $('txt'); t.focus(); t.scrollIntoView({ behavior: 'smooth', block: 'center' });
};

/* ---------- movimientos ---------- */
function renderMovs() {
  const mm = $('mMov').value, q = C.norm($('q').value.trim()), ft = $('fType').value;
  const L = sorted().filter(x => x.date.startsWith(mm) && (!q || C.norm(x.desc + ' ' + x.cat + ' ' + acctName(x.acct) + ' ' + (x.raw || '')).includes(q)) &&
    (!ft || (ft === 'deuda' ? !!x.debt : ft === 'gasto' ? x.type === 'gasto' && !x.debt : x.type === ft)));
  let html = '', last = '';
  for (const x of L) {
    if (x.date !== last) { last = x.date; html += `<div class="day">${C.parseDay(x.date).toLocaleDateString('es-SV', { weekday: 'long', day: 'numeric', month: 'long' })}</div>`; }
    html += txHTML(x);
  }
  $('list').innerHTML = html || '<p class="mute">Sin movimientos con esos filtros.</p>';
}
$('mMov').onchange = $('fType').onchange = renderMovs; $('q').oninput = renderMovs;

/* ---------- reportes ---------- */
let rTab = 'dia';
$('rTabs').onclick = e => { const r = e.target.dataset.r; if (r) { rTab = r; renderReportes(); } };
$('rDay').onchange = $('rMonth').onchange = () => renderReportes();
function barRows(obj, color) {
  const arr = Object.entries(obj).sort((a, b) => b[1] - a[1]), tot = arr.reduce((a, b) => a + b[1], 0);
  return arr.length ? arr.map(([c, v]) => `<div class="crow"><span>${esc(c)}</span><span class="mute">${money(v)} · ${Math.round(v / tot * 100)}%</span></div><div class="bar"><i style="width:${v / tot * 100}%;background:${color}"></i></div>`).join('') : '<p class="mute">Nada registrado.</p>';
}
function renderReportes() {
  for (const b of $('rTabs').children) b.classList.toggle('sel', b.dataset.r === rTab);
  for (const k of ['dia', 'mes', 'retos']) $('r-' + k).classList.toggle('hidden', k !== rTab);
  const n = now();
  if (rTab === 'dia') {
    const d = C.dailyReport(st, $('rDay').value || today(), n);
    $('dayOut').innerHTML = `<b>${C.parseDay(d.day).toLocaleDateString('es-SV', { weekday: 'long', day: 'numeric', month: 'long' })}</b>` + d.lines.map(l => `<div style="margin-top:6px">${esc(l)}</div>`).join('');
    $('tipsNow').innerHTML = C.savingsTips(st, curM(), n).map(t => `<div class="tip">${esc(t)}</div>`).join('');
  } else if (rTab === 'mes') {
    const m = $('rMonth').value || curM(), r = C.monthlyReport(st, m, n), nm = C.nextMonth(m);
    if (m === C.prevMonth(curM()) && st.settings.lastMonthlySeen !== m) { st.settings.lastMonthlySeen = m; save(); }
    $('mBal').innerHTML = balHTML(m);
    $('mInd').innerHTML = r.ind.map(i => `<div class="ind"><span class="dot ${i.status}"></span><div style="flex:1"><div class="crow"><span>${esc(i.name)}</span><span class="v">${esc(i.value)}</span></div><div class="mute">${esc(i.text)}</div></div></div>`).join('')
      + (r.s.pay ? `<div class="mute small" style="margin-top:8px">Además pagaste ${money(r.s.pay)} a deudas. Esos pagos no cuentan como "gastos" para no contar doble las compras con tarjeta.</div>` : '');
    $('mTop').innerHTML = barRows(r.s.cats, 'var(--out)') + (Object.keys(r.s.ingCats).length ? '<div class="mute" style="margin:6px 0">Ingresos</div>' + barRows(r.s.ingCats, 'var(--in)') : '');
    $('mTips').innerHTML = r.tips.map(t => `<div class="tip">${esc(t)}</div>`).join('');
    $('chTitle').textContent = 'Retos para ' + C.monthName(nm);
    const accepted = st.challenges[nm];
    $('mCh').innerHTML = r.challenges.map(c => `<div class="tip">${esc(c.text)}</div>`).join('');
    $('acceptCh').textContent = accepted ? 'Retos aceptados ✓ (toca para reemplazarlos)' : 'Aceptar estos retos';
    $('acceptCh').onclick = () => { st.challenges[nm] = r.challenges; save(); toast('Retos guardados para ' + C.monthName(nm)); renderReportes(); };
  } else {
    const m = curM(), list = st.challenges[m];
    if (!list || !list.length) {
      $('chNow').innerHTML = `<b>Retos de ${C.monthName(m)}</b><p class="mute">No tienes retos para este mes. Puedes tomar los que propone el reporte de este mes (basados en lo que llevas) y seguirlos desde aquí.</p><button class="pri wide" id="takeCh">Ver retos propuestos</button>`;
      $('takeCh').onclick = () => { const props = C.proposeChallenges(st, m, n); st.challenges[m] = props; save(); renderReportes(); toast('Retos agregados'); };
    } else {
      $('chNow').innerHTML = `<b>Retos de ${C.monthName(m)}</b>` + list.map(c => {
        const p = C.challengeProgress(st, c, m), col = p.invert ? (p.pct >= 100 ? 'var(--out)' : p.pct >= 80 ? 'var(--mid)' : 'var(--in)') : (p.ok ? 'var(--in)' : 'var(--acc)');
        return `<div style="margin-top:12px"><div class="crow"><span>${esc(c.text)}</span><span class="mute">${esc(p.now)}</span></div><div class="bar"><i style="width:${p.pct}%;background:${col}"></i></div><div class="mute small" style="margin-top:-6px">${p.invert ? (p.ok ? 'Vas dentro del límite' : 'Te pasaste del límite') : (p.ok ? '¡Cumplido!' : 'Aún en progreso')}</div></div>`;
      }).join('') + '<button class="wide" id="clearCh" style="margin-top:14px">Quitar retos de este mes</button>';
      $('clearCh').onclick = () => { delete st.challenges[m]; save(); renderReportes(); };
    }
  }
}

/* ---------- presupuesto ---------- */
function renderPresupuesto() {
  const b = st.budget, m = curM(), bs = C.budgetStatus(st, m);
  $('bNow').innerHTML = bs.length ? bs.map(s => {
    const col = s.pct >= 100 ? 'var(--out)' : s.pct >= 80 ? 'var(--mid)' : 'var(--in)';
    return `<div style="margin-top:10px"><div class="crow"><span>${s.scope === 'total' ? 'Total' : esc(s.name)}</span><span class="mute">${money(s.spent)} de ${money(s.limit)}</span></div><div class="bar"><i style="width:${Math.min(100, s.pct)}%;background:${col}"></i></div></div>`;
  }).join('') : '<p class="mute">Aún no defines presupuesto. Hazlo abajo: puede ser solo un total, solo algunas categorías, o ambos.</p>';
  $('bOn').checked = !!b.on;
  $('bTotal').value = b.total > 0 ? b.total : '';
  $('bTh').value = (b.thresholds || [50, 80, 100]).join(', ');
  $('bMsg').value = b.msg || '';
  $('bCats').innerHTML = st.cats.gasto.filter(c => c !== C.DEBT_CAT).map(c => `<div class="crow" style="margin-bottom:6px"><span>${esc(c)}</span><input data-bc="${esc(c)}" inputmode="decimal" style="width:110px" value="${b.cats[c] > 0 ? b.cats[c] : ''}" aria-label="Presupuesto ${esc(c)}"></div>`).join('');
}
$('bSave').onclick = () => {
  const b = st.budget;
  b.on = $('bOn').checked;
  const t = num($('bTotal').value); b.total = t > 0 ? t : 0;
  b.cats = {}; for (const i of $('bCats').querySelectorAll('input')) { const v = num(i.value); if (v > 0) b.cats[i.dataset.bc] = v; }
  const th = $('bTh').value.split(/[^\d.]+/).map(Number).filter(v => v > 0 && v <= 500);
  b.thresholds = th.length ? [...new Set(th)].sort((a, c) => a - c) : [50, 80, 100];
  b.msg = $('bMsg').value.trim();
  // al guardar, los umbrales que ya se pasaron este mes no vuelven a avisar
  for (const k of Object.keys(b.fired)) if (k.startsWith(curM())) delete b.fired[k];
  C.budgetAlerts(st, curM());
  save(); renderPresupuesto(); toast('Presupuesto guardado');
};

/* ---------- deudas ---------- */
let editDebt = null;
function renderDeudas() {
  const f = C.debtForecast(st, now());
  $('dSum').innerHTML = !st.debts.length ? '<b>Tus deudas</b><p class="mute">Agrega tus deudas para ver en cuánto tiempo las terminas de pagar con el pago que les asignes.</p>'
    : `<b>Resumen</b><div class="bal" style="margin-top:8px"><div><span>Debes</span><b class="out">${money(f.total)}</b></div><div><span>Pagas al mes</span><b>${money(f.monthly)}</b></div><div><span>Intereses aprox.</span><b>${f.never ? '—' : money(f.interest)}</b></div></div>
       <p style="margin:12px 0 0">${f.total <= 0 ? '¡No tienes saldo pendiente!' : f.never ? 'Con los pagos actuales, al menos una deuda no se termina de pagar: el pago no alcanza a cubrir los intereses. Revisa las marcadas en rojo.' : `Con estos pagos quedarías <b>libre de deudas en ${f.months} meses</b>, alrededor de <b>${esc(f.when)}</b>.`}</p>`;
  $('dList').innerHTML = f.list.map(({ d, a }) => {
    const tail = d.balance <= 0 ? '<span class="in">Pagada</span>' : a.never ? '<span class="out">El pago no cubre los intereses: esta deuda nunca bajaría.</span>'
      : `Terminas en <b>${a.months} meses</b> (${esc(C.addMonths(now(), a.months))}) · intereses aprox. ${money(a.interest)}`;
    const rows = a.rows.map(r => `<tr><td>${r.n}</td><td>${money(r.pay)}</td><td>${money(r.interest)}</td><td>${money(r.principal)}</td><td>${money(r.balance)}</td></tr>`).join('');
    return `<div class="card"><div class="crow"><b>${esc(d.name)}</b><span class="out" style="font-weight:700">${money(Math.max(0, d.balance))}</span></div>
      <div class="mute">${d.rate || 0}% anual · pago de ${money(+d.payment || 0)} al mes</div><div style="margin-top:6px">${tail}</div>
      ${rows ? `<details><summary>Ver tabla de amortización</summary><div class="scroll"><table><thead><tr><th>Mes</th><th>Pago</th><th>Interés</th><th>Capital</th><th>Saldo</th></tr></thead><tbody>${rows}</tbody></table></div></details>` : ''}
      <div class="row" style="margin-top:8px"><button data-dedit="${esc(d.id)}">Editar</button><button data-dpay="${esc(d.id)}">Registrar pago</button><button class="danger" data-ddel="${esc(d.id)}">Eliminar</button></div></div>`;
  }).join('');
}
function fillDebtForm(d) {
  editDebt = d ? d.id : null;
  $('dFormT').textContent = d ? 'Editar deuda' : 'Agregar deuda';
  $('dName').value = d ? d.name : ''; $('dBal').value = d ? d.balance : ''; $('dRate').value = d ? d.rate : ''; $('dPay').value = d ? d.payment : '';
  $('dCancel').classList.toggle('hidden', !d);
  $('dSave').textContent = d ? 'Guardar cambios' : 'Guardar deuda';
}
$('dList').onclick = e => {
  const ed = e.target.dataset.dedit, pay = e.target.dataset.dpay, del = e.target.dataset.ddel;
  if (del) {
    if (!confirm('¿Eliminar esta deuda? Los pagos ya registrados se conservan como movimientos.')) return;
    st.debts = st.debts.filter(d => d.id !== del); for (const a of st.accts) if (a.debtId === del) a.debtId = '';
    if (editDebt === del) fillDebtForm(null); save(); renderDeudas(); return;
  }
  if (ed) { fillDebtForm(debtById(ed)); $('dForm').scrollIntoView({ behavior: 'smooth' }); }
  if (pay) { const d = debtById(pay); openDrafts([{ type: 'gasto', amount: d.payment || null, sure: true, cat: C.DEBT_CAT, desc: 'Pago ' + d.name, date: today(), acct: '', debt: d.id, raw: '' }]); }
};
$('dCancel').onclick = () => fillDebtForm(null);
$('dSave').onclick = () => {
  const name = $('dName').value.trim(), bal = num($('dBal').value), rate = num($('dRate').value) || 0, pay = num($('dPay').value) || 0;
  if (!name) return toast('Ponle un nombre a la deuda');
  if (!(bal >= 0)) return toast('Escribe el saldo actual');
  if (rate < 0 || rate > 300) return toast('Revisa la tasa de interés anual');
  if (editDebt) Object.assign(debtById(editDebt), { name, balance: bal, rate, payment: pay });
  else st.debts.push({ id: uid(), name, balance: bal, rate, payment: pay });
  save(); fillDebtForm(null); renderDeudas(); toast('Deuda guardada');
};

/* ---------- medios de pago ---------- */
let editAcct = null;
function debtSelect(sel, kind) {
  $('aDebtW').classList.toggle('hidden', !['credito', 'prestamo'].includes(kind));
  $('aDebt').innerHTML = '<option value="">Sin vincular</option><option value="__new">+ Crear deuda con este nombre</option>' + st.debts.map(d => `<option value="${esc(d.id)}" ${d.id === sel ? 'selected' : ''}>${esc(d.name)}</option>`).join('');
  if (sel === '__new') $('aDebt').value = '__new';
}
function renderMedios() {
  $('aList').innerHTML = st.accts.map(a => {
    const used = st.tx.some(x => x.acct === a.id), d = a.debtId && debtById(a.debtId);
    return `<div class="crow" style="padding:8px 0;border-bottom:1px solid var(--line)"><div><div>${esc(a.name)}</div><div class="mute">${KIND[a.kind]}${d ? ' · vinculada a ' + esc(d.name) : ''}</div></div><div class="row" style="flex:none;gap:6px"><button data-aedit="${esc(a.id)}">Editar</button>${used ? '' : `<button class="danger" data-adel="${esc(a.id)}" aria-label="Quitar ${esc(a.name)}">Quitar</button>`}</div></div>`;
  }).join('');
  if (!editAcct) debtSelect('__new', $('aKind').value);
}
$('aKind').onchange = () => debtSelect($('aDebt').value || '__new', $('aKind').value);
$('aList').onclick = e => {
  const ed = e.target.dataset.aedit, del = e.target.dataset.adel;
  if (ed) { const a = st.accts.find(x => x.id === ed); editAcct = ed; $('aFormT').textContent = 'Editar medio de pago'; $('aName').value = a.name; $('aKind').value = a.kind; debtSelect(a.debtId || '', a.kind); $('aCancel').classList.remove('hidden'); $('aName').scrollIntoView({ behavior: 'smooth', block: 'center' }); }
  if (del) { st.accts = st.accts.filter(a => a.id !== del); save(); renderMedios(); }
};
function resetAcct() { editAcct = null; $('aFormT').textContent = 'Agregar medio de pago'; $('aName').value = ''; $('aKind').value = 'efectivo'; $('aCancel').classList.add('hidden'); debtSelect('__new', 'efectivo'); }
$('aCancel').onclick = resetAcct;
$('aSave').onclick = () => {
  const name = $('aName').value.trim(), kind = $('aKind').value;
  if (!name) return toast('Ponle un nombre');
  let debtId = '';
  if (['credito', 'prestamo'].includes(kind)) {
    debtId = $('aDebt').value;
    if (debtId === '__new') { const d = { id: uid(), name, balance: 0, rate: 0, payment: 0 }; st.debts.push(d); debtId = d.id; toast('También creé la deuda "' + name + '". Completa su saldo en Deudas.'); }
  }
  if (editAcct) Object.assign(st.accts.find(a => a.id === editAcct), { name, kind, debtId });
  else st.accts.push({ id: uid(), name, kind, debtId });
  save(); resetAcct(); renderMedios(); if (!debtId) toast('Guardado');
};

/* ---------- ajustes ---------- */
function renderAjustes() {
  for (const r of document.querySelectorAll('input[name=voice]')) r.checked = r.value === st.settings.voice;
  $('sIni').value = st.settings.saldoInicial || '';
  $('cats').innerHTML = ['gasto', 'ingreso'].map(t => st.cats[t].map(c => {
    const fixed = c === C.DEBT_CAT || st.tx.some(x => x.type === t && x.cat === c);
    return `<div class="crow" style="padding:4px 0"><span>${esc(c)} <span class="mute">(${t})</span></span>${fixed ? '<span class="mute">en uso</span>' : `<button data-delcat="${esc(t)}|${esc(c)}">Quitar</button>`}</div>`;
  }).join('')).join('');
}
for (const r of document.querySelectorAll('input[name=voice]')) r.onchange = () => { st.settings.voice = r.value; save(); toast('Listo'); };
$('sIniSave').onclick = () => { const v = num($('sIni').value); st.settings.saldoInicial = isFinite(v) ? v : 0; save(); toast('Saldo inicial guardado'); };
$('cats').onclick = e => {
  const dc = e.target.dataset.delcat; if (!dc) return;
  const i = dc.indexOf('|'), t = dc.slice(0, i), c = dc.slice(i + 1);
  st.cats[t] = st.cats[t].filter(z => z !== c);
  for (const k in st.learn) if (st.learn[k] === c && k.startsWith(t + '|')) delete st.learn[k];
  delete st.budget.cats[c]; save(); renderAjustes();
};
$('bkBtn').onclick = () => download('respaldo-finanzas-' + today() + '.json', JSON.stringify(st), 'application/json');
$('csvBtn').onclick = () => {
  const q = v => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
  const rows = [['Fecha', 'Tipo', 'Monto', 'Categoría', 'Descripción', 'Medio de pago', 'Deuda', 'Texto dictado']]
    .concat(sorted().map(x => [x.date, x.debt ? 'pago de deuda' : x.type, x.amount.toFixed(2), x.cat, x.desc, acctName(x.acct), x.debt ? (debtById(x.debt) || {}).name : '', x.raw]));
  download('movimientos-' + today() + '.csv', '﻿' + rows.map(r => r.map(q).join(',')).join('\r\n'), 'text/csv');
};
$('impFile').onchange = async e => {
  const f = e.target.files[0]; if (!f) return;
  try {
    const d = JSON.parse(await f.text()); if (!Array.isArray(d.tx)) throw 0;
    if (!confirm(`Esto reemplaza tus datos actuales por los del respaldo (${d.tx.length} movimientos). ¿Continuar?`)) return;
    if (!d.v) { // respaldo de la versión 1
      const map = { Efectivo: 'efectivo', Transferencia: 'transfer' }, n = fresh();
      if (d.tx.some(x => x.method === 'Tarjeta')) { n.accts.push({ id: 'tarjeta1', name: 'Tarjeta', kind: 'debito' }); map.Tarjeta = 'tarjeta1'; }
      n.tx = d.tx.map(x => ({ ...x, acct: map[x.method] || '', debt: '' })); n.learn = d.learn || {};
      for (const t of ['gasto', 'ingreso']) for (const c of (d.cats && d.cats[t]) || []) if (!n.cats[t].includes(c)) n.cats[t].push(c);
      st = n;
    } else st = normalize(d);
    save(); render(); toast('Respaldo restaurado');
  } catch (err) { toast('Ese archivo no es un respaldo válido'); }
  e.target.value = '';
};
$('wipeBtn').onclick = () => { if (confirm('¿Borrar TODOS tus datos de este celular? No se puede deshacer.')) { st = fresh(); st.migratedV1 = true; save(); drafts = []; notices = []; render(); toast('Datos borrados'); } };

/* ---------- arranque ---------- */
function render() {
  if (view === 'inicio') renderInicio();
  else if (view === 'movs') renderMovs();
  else if (view === 'reportes') renderReportes();
  else if (view === 'presupuesto') renderPresupuesto();
  else if (view === 'deudas') renderDeudas();
  else if (view === 'medios') renderMedios();
  else renderAjustes();
}
$('mMov').value = $('rMonth').value = curM(); $('rDay').value = today();
render();
if (/[?&]registrar=1/.test(location.search)) { $('txt').scrollIntoView({ block: 'center' }); $('txt').focus(); }
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
}
