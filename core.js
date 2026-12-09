// core.js — lógica de Finanzas sin interfaz: interpretar lo que dictas,
// reportes, consejos, retos y tablas de amortización.
(function (root) {
'use strict';

/* ---------- utilidades ---------- */
const norm = s => String(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
const pad = n => String(n).padStart(2, '0');
const ymd = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const parseDay = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const r2 = v => Math.round(v * 100) / 100;
const fm = v => '$' + (+v).toLocaleString('es-SV', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
function prevMonth(m) { let [y, mo] = m.split('-').map(Number); mo--; if (!mo) { mo = 12; y--; } return y + '-' + pad(mo); }
function nextMonth(m) { let [y, mo] = m.split('-').map(Number); mo++; if (mo > 12) { mo = 1; y++; } return y + '-' + pad(mo); }
function daysIn(m) { const [y, mo] = m.split('-').map(Number); return new Date(y, mo, 0).getDate(); }
const MESES = ['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'];
const monthName = m => { const [y, mo] = m.split('-'); return MESES[+mo - 1] + ' ' + y; };

/* ---------- números en palabras ---------- */
const NUM = {cero:0,un:1,uno:1,una:1,dos:2,tres:3,cuatro:4,cinco:5,seis:6,siete:7,ocho:8,nueve:9,diez:10,once:11,doce:12,trece:13,catorce:14,quince:15,dieciseis:16,diecisiete:17,dieciocho:18,diecinueve:19,veinte:20,veintiun:21,veintiuno:21,veintidos:22,veintitres:23,veinticuatro:24,veinticinco:25,veintiseis:26,veintisiete:27,veintiocho:28,veintinueve:29,treinta:30,cuarenta:40,cincuenta:50,sesenta:60,setenta:70,ochenta:80,noventa:90,cien:100,ciento:100,doscientos:200,doscientas:200,trescientos:300,trescientas:300,cuatrocientos:400,cuatrocientas:400,quinientos:500,quinientas:500,seiscientos:600,seiscientas:600,setecientos:700,setecientas:700,ochocientos:800,ochocientas:800,novecientos:900,novecientas:900};
const catOf = v => v >= 100 ? 3 : (v >= 20 && v % 10 === 0) ? 2 : 1;
const strip = w => w.replace(/^[.,;:]+|[.,;:]+$/g, '');
function wordsToDigits(t) {
  const k = t.split(/\s+/).filter(Boolean), kk = k.map(strip), out = [];
  const isN = j => {
    const w = kk[j];
    if (!(w in NUM) && w !== 'mil') return false;
    if (w === 'un' || w === 'una' || w === 'uno') { const n = kk[j + 1] || ''; return n === 'mil' || n in NUM || /^dolar/.test(n); }
    return true;
  };
  let i = 0;
  while (i < k.length) {
    if (!isN(i)) { out.push(k[i]); i++; continue; }
    let total = 0, cur = 0, last = 0;
    while (i < k.length) {
      const w = kk[i];
      if (w === 'mil') { cur = (cur || 1) * 1000; total += cur; cur = 0; last = 4; i++; continue; }
      if (w === 'y' && last === 2 && kk[i + 1] in NUM && NUM[kk[i + 1]] < 10) { i++; continue; }
      if (!(w in NUM)) break;
      const v = NUM[w], c = catOf(v);
      if (last !== 0 && last !== 4 && c >= last) break;
      cur += v; last = c; i++;
      if (/[.,;:]$/.test(k[i - 1])) break;
    }
    out.push(String(total + cur));
  }
  return out.join(' ');
}
function toDigits(raw) {
  const n0 = norm(raw).replace(/\$\s*/g, ' $ ').replace(/[¿?¡!;:]/g, ' ');
  let t = ' ' + wordsToDigits(n0) + ' ';
  return t.replace(/(\d{1,3})((?:[.,]\d{3})+)(?![.,]?\d)/g, (m, a, b) => a + b.replace(/[.,]/g, ''));
}

/* ---------- montos ---------- */
const MONEYW = /^(\$|dolar|dolares|usd|centavo|centavos|ctvs?|cents?)$/;
const CENTS = /^(centavos?|ctvs?|cents?)$/;
const DOL = /^(dolar|dolares|usd)$/;
const PREV_OK = new Set(['por','de','son','fue','fueron','total','pague','gaste','compre','costo','costaron','cobraron','pagaron','pago','recibi','cobre','a','en','me','eran','abone','deposite','depositaron','transferi','transfirieron','vendi','gane']);
const NEXT_OK = new Set(['','en','de','del','con','por','para','y','a','al','el','la','los','las','que','mas','tambien','ademas','luego','despues','hoy','ayer','anteayer','antier','este','esta','pero','o','e','cada','sin','desde','mi','mis','su','sus']);
const isNumTok = w => /^\d+([.,]\d{1,2})?$/.test(w);
function amounts(t) {
  const k = t.replace(/\$/g, ' $ ').split(/\s+/).map(strip).filter(Boolean);
  const out = [];
  for (let i = 0; i < k.length; i++) {
    if (!isNumTok(k[i])) continue;
    let val = parseFloat(k[i].replace(',', '.')), dec = /[.,]/.test(k[i]), money = k[i - 1] === '$', unsure = false, j = i + 1;
    if (DOL.test(k[j] || '')) { money = true; j++; }
    if (!dec && (k[j] === 'con' || k[j] === 'y') && /^\d{1,2}$/.test(k[j + 1] || '') &&
        (k[j] === 'con' || /^\d{2}$/.test(k[j + 1]) || CENTS.test(k[j + 2] || ''))) {
      val += parseInt(k[j + 1], 10) / 100; dec = true; money = true; j += 2;
      if (CENTS.test(k[j] || '')) j++;
    } else if (CENTS.test(k[j] || '')) { val = val / 100; money = true; j++; }
    else if (!dec && /^\d{2}$/.test(k[j] || '') && !DOL.test(k[j - 1] || '')) {
      val += parseInt(k[j], 10) / 100; unsure = true; dec = true; j++;
      if (DOL.test(k[j] || '')) { money = true; j++; }
    }
    let s = 0;
    if (money) s += 3;
    if (dec && !unsure) s += 2;
    if (PREV_OK.has(k[i - 1])) s += 1;
    const nx = k[j] || '';
    if (!NEXT_OK.has(nx) && !MONEYW.test(nx) && !isNumTok(nx)) s -= 2;
    out.push({ val: r2(val), s, unsure });
    i = j - 1;
  }
  return out;
}
function pickAmount(t) {
  const c = amounts(t);
  if (!c.length) return { amount: null, sure: false };
  let best = c[0];
  for (const x of c) if (x.s > best.s) best = x;
  const good = c.filter(x => x.s >= 0).length;
  return { amount: best.val, sure: !best.unsure && best.s >= 0 && good <= 1 };
}
const hasAmount = raw => amounts(toDigits(raw)).some(x => x.s >= 0);

/* ---------- categorías ---------- */
const DEBT_CAT = 'Pago de deudas';
const DEF = {
  gasto: {
    'Comida': ['almuerzo','comida','cena','desayuno','restaurante','pupusa','pupusas','pizza','cafe','hamburguesa','pollo','snack','antojo','refresco','delivery','hugo','pedidosya','soda','pan','helado','tacos'],
    'Supermercado': ['super','supermercado','selectos','walmart','despensa','mercado','pricesmart','compras de la semana'],
    'Transporte': ['gasolina','combustible','uber','taxi','bus','pasaje','parqueo','indriver','peaje','taller','llantas','lavado'],
    'Hogar': ['alquiler','renta','luz','energia','agua','internet','cable','gas','limpieza','casa','muebles'],
    'Salud': ['farmacia','medicina','medicinas','doctor','consulta','dentista','clinica','laboratorio','gimnasio','gym'],
    'Entretenimiento': ['cine','netflix','spotify','salida','juego','concierto','cerveza','cervezas','bar','fiesta','disney','hbo','videojuego'],
    'Compras': ['ropa','zapatos','amazon','regalo','tienda','shein','temu','camisa','perfume'],
    'Educación': ['curso','libro','libros','universidad','uca','colegiatura','matricula','cuota de la u'],
    'Servicios': ['telefono','celular','recarga','plan','suscripcion','claro','tigo','icloud','seguro'],
    'Otros': []
  },
  ingreso: {
    'Salario': ['salario','sueldo','quincena','planilla','aguinaldo','bono'],
    'Freelance': ['freelance','proyecto','cliente','consultoria','honorarios'],
    'Ventas': ['vendi','venta','ventas'],
    'Otros ingresos': []
  }
};
const IN_RE = /\b(me pagaron|me pago|me depositaron|me transfirieron|me devolvieron|me dieron|recibi|cobre|ingreso|salario|sueldo|quincena|vendi|gane|reembolso|aguinaldo|remesa|bono)\b/;
function kwCat(t, type) {
  for (const [c, kw] of Object.entries(DEF[type])) if (kw.some(k => new RegExp('\\b' + k + '(s|es)?\\b').test(t))) return c;
  return null;
}

/* ---------- medios de pago y deudas ---------- */
const GENERIC = new Set(['tarjeta','credito','debito','prestamo','deuda','de','del','la','el','banco','cuenta','mi','con','pago','personal','en','y']);
function nameTokens(name) { return norm(name).split(/[^a-z0-9ñ]+/).filter(w => w.length >= 2 && !GENERIC.has(w)); }
function matchName(t, name) {
  const toks = nameTokens(name);
  if (toks.length) return toks.some(w => new RegExp('\\b' + w + '\\b').test(t));
  const full = norm(name).trim();
  return full.length > 2 && new RegExp('\\b' + full.replace(/\s+/g, '\\s+') + '\\b').test(t);
}
function findAcct(t, accts, excludeId) {
  const list = (accts || []).filter(a => a.id !== excludeId);
  const byName = list.filter(a => nameTokens(a.name).length && matchName(t, a.name));
  if (byName.length) return byName[0].id;
  const byPhrase = list.filter(a => !nameTokens(a.name).length && matchName(t, a.name));
  if (byPhrase.length) return byPhrase[0].id;
  const kind = k => (list.find(a => a.kind === k) || {}).id;
  if (/\bcredito\b/.test(t)) return kind('credito') || '';
  if (/\bdebito\b/.test(t)) return kind('debito') || '';
  if (/\b(efectivo|cash)\b/.test(t)) return kind('efectivo') || '';
  if (/\b(transferencia|transferi|transfirieron|depositaron|deposite|deposito)\b/.test(t)) return kind('transferencia') || '';
  if (/\bprestamo\b/.test(t)) return kind('prestamo') || '';
  if (/\btarjeta\b/.test(t)) return kind('debito') || kind('credito') || '';
  return '';
}

/* ---------- fechas ---------- */
const DIAS = ['domingo','lunes','martes','miercoles','jueves','viernes','sabado'];
function findDate(t, today) {
  const d = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  if (/\b(anteayer|antier|antes de ayer)\b/.test(t)) { d.setDate(d.getDate() - 2); return { date: ymd(d), found: true }; }
  if (/\bayer\b/.test(t)) { d.setDate(d.getDate() - 1); return { date: ymd(d), found: true }; }
  if (/\bhoy\b/.test(t)) return { date: ymd(d), found: true };
  const w = t.match(/\b(domingo|lunes|martes|miercoles|jueves|viernes|sabado)\b/);
  if (w) { const diff = (d.getDay() - DIAS.indexOf(w[1]) + 7) % 7; d.setDate(d.getDate() - diff); return { date: ymd(d), found: true }; }
  return { date: ymd(d), found: false };
}

/* ---------- descripción breve ---------- */
const STOP = new Set(['gaste','gastamos','pague','pagamos','compre','compramos','me','pagaron','pago','recibi','cobre','depositaron','transfirieron','devolvieron','dieron','gasto','ingreso','en','de','del','por','el','la','los','las','un','una','unos','unas','fue','fueron','hoy','ayer','anteayer','antier','con','y','e','que','al','lo','pasado','a','mi','mis','su','sus','tambien','ademas','luego','despues','mas','otro','otra','abone','abono','para','desde','total','son','eran','costo','como','unos']);
const PAYMEANS = new Set(['tarjeta','tarjetas','credito','debito','efectivo','transferencia','cash','prestamo']);
const LEAD = new Set(['con','en','por','desde','de','usando','mi','la','el','su','a','mis','las','los','del','al']);
function cleanDesc(raw, extraTokens) {
  const w = raw.replace(/\$/g, ' $ ').split(/\s+/).filter(Boolean);
  const nw = w.map(x => strip(norm(x)).replace(/[¿?¡!]/g, ''));
  const keep = w.map(() => true);
  const isNumWord = i => /\d/.test(nw[i]) || (nw[i] in NUM && !['un','una','uno'].includes(nw[i])) || nw[i] === 'mil' ||
    (['un','una','uno'].includes(nw[i]) && (/\d/.test(nw[i + 1] || '') || nw[i + 1] in NUM || /^dolar/.test(nw[i + 1] || '')));
  const dropBack = i => { keep[i] = false; let j = i - 1; while (j >= 0 && keep[j] && LEAD.has(nw[j])) { keep[j] = false; j--; } };
  for (let i = 0; i < w.length; i++) {
    if (isNumWord(i) || MONEYW.test(nw[i]) || nw[i] === '$') keep[i] = false;
    else if (PAYMEANS.has(nw[i]) || (extraTokens && extraTokens.has(nw[i]))) dropBack(i);
    else if (nw[i] === 'de' && !keep[i - 1] && PAYMEANS.has(nw[i - 1] || '') && /^(credito|debito)$/.test(nw[i + 1] || '')) keep[i] = false;
    else if (['hoy','ayer','anteayer','antier'].includes(nw[i])) keep[i] = false;
    else if (DIAS.includes(nw[i])) { dropBack(i); if (nw[i + 1] === 'pasado') keep[i + 1] = false; }
  }
  for (let i = 0; i < w.length; i++)
    if ((nw[i] === 'con' || nw[i] === 'y') && keep[i] && (i === 0 || !keep[i - 1]) && (i === w.length - 1 || !keep[i + 1])) keep[i] = false;
  let words = w.filter((x, i) => keep[i]).map(x => x.replace(/[¿?¡!]/g, ''));
  const st = x => STOP.has(strip(norm(x)));
  while (words.length && st(words[0])) words.shift();
  const cut = words.findIndex((x, i) => i > 0 && /^(porque|que|ya|pero)$/.test(strip(norm(x))));
  if (cut > 0) words = words.slice(0, cut);
  words = words.slice(0, 4);
  while (words.length && st(words[words.length - 1])) words.pop();
  let d = words.join(' ').replace(/[.,;:]+$/, '');
  return d ? d.charAt(0).toUpperCase() + d.slice(1) : '';
}

/* ---------- interpretar un movimiento ---------- */
const PAYW = /\b(abono|abone|abonar|abonamos|cuota|pague|pago|pagar|pagamos)\b/;
const STRONG_PAY = /\b(abono|abone|abonar|abonamos|cuota)\b/;
function parseOne(raw, ctx, today, force) {
  ctx = ctx || {}; today = today || new Date();
  const accts = ctx.accts || [], debts = ctx.debts || [], learn = ctx.learn || {};
  const t = toDigits(raw);
  const { amount, sure } = pickAmount(t);
  // ¿es un pago a una deuda?
  let debt = null;
  for (const d of debts) if (matchName(t, d.name)) { debt = d; break; }
  if (!debt) {
    const a = accts.find(a => a.debtId && ['credito','prestamo'].includes(a.kind) && matchName(t, a.name));
    if (a) debt = debts.find(d => d.id === a.debtId) || null;
  }
  const isPay = !force && !!debt && (STRONG_PAY.test(t) || (PAYW.test(t) && !kwCat(t, 'gasto')));
  const type = isPay ? 'gasto' : (force || (IN_RE.test(t) ? 'ingreso' : 'gasto'));
  // medio de pago
  const linkedAcct = isPay ? (accts.find(a => a.debtId === debt.id) || {}).id : null;
  let acct = findAcct(isPay ? t.replace(new RegExp('\\b(' + nameTokens(debt.name).join('|') + ')\\b', 'g'), ' ') : t, accts, linkedAcct);
  if (isPay && accts.find(a => a.id === acct && a.debtId === debt.id)) acct = '';
  const { date, found } = findDate(t, today);
  // descripción
  const extra = new Set();
  for (const a of accts) for (const w of nameTokens(a.name)) extra.add(w);
  for (const d of debts) for (const w of nameTokens(d.name)) extra.add(w);
  let desc = isPay ? 'Pago ' + debt.name : cleanDesc(raw, extra);
  // categoría: lo aprendido primero, luego palabras clave
  let cat = null;
  if (isPay) cat = DEBT_CAT;
  else {
    for (const w of norm(desc).split(/[^a-z0-9ñ]+/)) { const c = learn[type + '|' + w]; if (c) { cat = c; break; } }
    if (!cat) cat = kwCat(t, type);
    if (!cat) cat = type === 'gasto' ? 'Otros' : 'Otros ingresos';
  }
  if (!desc) desc = cat;
  return { type, amount, sure, cat, desc, date, dateFound: found, acct, debt: isPay ? debt.id : '', raw: raw.trim() };
}

/* ---------- varios movimientos en una frase ---------- */
const SEPW = new Set(['y','e','tambien','ademas','luego','despues','mas']);
function splitMulti(raw) {
  const w = raw.trim().split(/\s+/).filter(Boolean);
  const nw = w.map(x => strip(norm(x)));
  const numish = i => i >= 0 && i < w.length && (/\d/.test(nw[i]) || (nw[i] in NUM && !['un','una','uno'].includes(nw[i])) || nw[i] === 'mil');
  const segs = []; let start = 0;
  for (let i = 0; i < w.length; i++) {
    let cl = null, cr = null;
    if (i > start && SEPW.has(nw[i]) && !(numish(i - 1) && numish(i + 1))) { cl = i; cr = i + 1; }
    else if (/[,;]$/.test(w[i]) && !(/\d,$/.test(w[i]) && numish(i + 1))) { cl = i + 1; cr = i + 1; }
    else if (/\.$/.test(w[i]) && !/\d\.$/.test(w[i])) { cl = i + 1; cr = i + 1; }
    if (cl === null || cr >= w.length) continue;
    const L = w.slice(start, cl).join(' '), R = w.slice(cr).join(' ');
    if (hasAmount(L) && hasAmount(R)) { segs.push(L.replace(/[,;.]+$/, '')); start = cr; i = cr - 1; }
  }
  segs.push(w.slice(start).join(' ').replace(/[,;.]+$/, ''));
  return segs.filter(s => s.trim());
}
function parseAll(raw, ctx, today) {
  const out = [];
  for (const seg of splitMulti(raw)) {
    const p = parseOne(seg, ctx, today);
    if (!p.dateFound && out.length && out[out.length - 1].dateFound) { p.date = out[out.length - 1].date; p.dateFound = true; }
    out.push(p);
  }
  return out;
}
const learnTokens = s => norm(s).split(/[^a-z0-9ñ]+/).filter(w => w.length >= 4 && !STOP.has(w) && !/^\d+$/.test(w));

/* ---------- cálculos del mes ---------- */
const HORMIGA = 5; // compras menores a $5
const acctKind = (st, id) => (st.accts.find(a => a.id === id) || {}).kind || '';
const isCashOut = (st, x) => x.type === 'gasto' && (!!x.debt || !['credito','prestamo'].includes(acctKind(st, x.acct)));
function monthStats(st, m) {
  let ing = 0, gas = 0, pay = 0, cash = 0, credit = 0, hN = 0, hS = 0, n = 0;
  const cats = {}, ingCats = {};
  for (const x of st.tx) {
    if (!x.date.startsWith(m)) continue;
    n++;
    if (x.type === 'ingreso') { ing += x.amount; ingCats[x.cat] = (ingCats[x.cat] || 0) + x.amount; continue; }
    if (x.debt) pay += x.amount;
    else {
      gas += x.amount; cats[x.cat] = (cats[x.cat] || 0) + x.amount;
      if (x.amount < HORMIGA) { hN++; hS += x.amount; }
      if (['credito','prestamo'].includes(acctKind(st, x.acct))) credit += x.amount;
    }
    if (isCashOut(st, x)) cash += x.amount;
  }
  return { ing, gas, pay, cash, credit, flow: ing - cash, cats, ingCats, hN, hS, n };
}
function elapsedDays(m, today) {
  const cur = ymd(today).slice(0, 7);
  if (m === cur) return today.getDate();
  return m < cur ? daysIn(m) : 0;
}
function accumulated(st, uptoDate) {
  let s = +(st.settings && st.settings.saldoInicial) || 0;
  for (const x of st.tx) if (x.date <= uptoDate) s += x.type === 'ingreso' ? x.amount : (isCashOut(st, x) ? -x.amount : 0);
  return s;
}
function budgetStatus(st, m) {
  const b = st.budget || {}, s = monthStats(st, m), res = [];
  if (b.total > 0) res.push({ scope: 'total', name: 'tu presupuesto total', limit: b.total, spent: s.gas, pct: s.gas / b.total * 100 });
  for (const [c, lim] of Object.entries(b.cats || {})) if (lim > 0) {
    const sp = s.cats[c] || 0;
    res.push({ scope: 'cat:' + c, name: c, limit: lim, spent: sp, pct: sp / lim * 100 });
  }
  return res;
}
// Revisa si un umbral de aviso se cruzó (devuelve avisos nuevos y los marca)
function budgetAlerts(st, m) {
  const b = st.budget || {};
  if (!b.on) return [];
  const th = (b.thresholds || [50, 80, 100]).slice().sort((a, c) => a - c);
  b.fired = b.fired || {};
  const out = [];
  for (const s of budgetStatus(st, m)) {
    let hit = null;
    for (const v of th) if (s.pct >= v && !b.fired[m + '|' + s.scope + '|' + v]) hit = v;
    if (hit === null) continue;
    for (const v of th) if (v <= hit) b.fired[m + '|' + s.scope + '|' + v] = true;
    const rest = Math.max(0, s.limit - s.spent);
    const tpl = (b.msg || '').trim() || (hit >= 100
      ? 'Llegaste al {pct}% de {nombre}: gastaste {gastado} de {limite}.'
      : 'Ya usaste el {pct}% de {nombre}. Te quedan {restante}.');
    const money = v => fm(v);
    out.push({ level: hit, scope: s.scope, text: tpl.replace(/\{nombre\}/g, s.name).replace(/\{pct\}/g, Math.round(s.pct))
      .replace(/\{restante\}/g, money(rest)).replace(/\{limite\}/g, money(s.limit)).replace(/\{gastado\}/g, money(s.spent)) });
  }
  return out;
}

/* ---------- consejos de ahorro ---------- */
function recurring(st, m) {
  const months = [m, prevMonth(m), prevMonth(prevMonth(m))], seen = {};
  for (const x of st.tx) {
    if (x.type !== 'gasto' || x.debt) continue;
    const mm = x.date.slice(0, 7); if (!months.includes(mm)) continue;
    const k = norm(x.desc); (seen[k] = seen[k] || { desc: x.desc, months: new Set(), sum: 0, n: 0 });
    seen[k].months.add(mm); seen[k].sum += x.amount; seen[k].n++;
  }
  return Object.values(seen).filter(v => v.months.size >= 2).map(v => ({ desc: v.desc, monthly: v.sum / v.months.size }))
    .sort((a, b) => b.monthly - a.monthly).slice(0, 3);
}
function savingsTips(st, m, today) {
  const s = monthStats(st, m), p = monthStats(st, prevMonth(m)), tips = [];
  const el = elapsedDays(m, today), dim = daysIn(m), cur = m === ymd(today).slice(0, 7);
  if (!s.gas) return ['Aún no hay gastos este mes. Cuando registres algunos, aquí verás dónde puedes ahorrar.'];
  const f = cur && el ? dim / el : 1;
  const ups = [];
  for (const [c, v] of Object.entries(s.cats)) {
    const proj = v * f, before = p.cats[c] || 0;
    if (before > 0 && proj > before * 1.2 && proj - before > 10) ups.push({ c, proj, before });
  }
  ups.sort((a, b) => (b.proj - b.before) - (a.proj - a.before));
  for (const u of ups.slice(0, 2)) tips.push(`${u.c}: ${cur ? 'a este ritmo cerrarías el mes en' : 'gastaste'} $${u.proj.toFixed(0)}, contra $${u.before.toFixed(0)} el mes anterior. Es la categoría donde más fácil puedes recortar.`);
  if (s.hS >= 15) tips.push(`Los gastos pequeños (menos de $${HORMIGA}) ya suman ${fm(s.hS)} en ${s.hN} compras. Juntos pesan más de lo que parece.`);
  const top = Object.entries(s.cats).sort((a, b) => b[1] - a[1])[0];
  if (top && top[1] / s.gas > 0.35 && !ups.find(u => u.c === top[0])) tips.push(`${top[0]} se lleva el ${Math.round(top[1] / s.gas * 100)}% de tus gastos. Bajarla un 10% te ahorraría unos $${(top[1] * f * 0.1).toFixed(0)} al mes.`);
  if (s.credit / s.gas > 0.4) tips.push(`El ${Math.round(s.credit / s.gas * 100)}% de tus gastos fue con crédito o préstamo. Ese dinero se paga después, a veces con intereses.`);
  const rec = recurring(st, m);
  if (rec.length) tips.push('Pagos que se repiten cada mes: ' + rec.map(r => `${r.desc} (~${fm(r.monthly)})`).join(', ') + '. Revisa si todos siguen valiendo la pena.');
  for (const bs of budgetStatus(st, m)) if (cur && el && bs.spent * f > bs.limit && bs.pct < 100)
    tips.push(`A este ritmo te pasarías de ${bs.name} (${'$' + bs.limit.toFixed(0)}) antes de fin de mes.`);
  if (!tips.length) tips.push('Vas bien: no hay categorías disparadas ni gastos pequeños acumulándose. ¡Sigue así!');
  return tips;
}

/* ---------- reporte diario ---------- */
function dailyReport(st, day, today) {
  const items = st.tx.filter(x => x.date === day);
  const gas = items.filter(x => x.type === 'gasto' && !x.debt).reduce((a, x) => a + x.amount, 0);
  const ing = items.filter(x => x.type === 'ingreso').reduce((a, x) => a + x.amount, 0);
  const d0 = parseDay(day), from = new Date(d0); from.setDate(from.getDate() - 30);
  const first = st.tx.reduce((a, x) => x.date < a ? x.date : a, day);
  const fromS = ymd(from) > first ? ymd(from) : first;
  const span = Math.max(1, Math.round((d0 - parseDay(fromS)) / 864e5));
  const prev = st.tx.filter(x => x.type === 'gasto' && !x.debt && x.date >= fromS && x.date < day).reduce((a, x) => a + x.amount, 0);
  const avg = prev / span;
  const cats = {}; for (const x of items) if (x.type === 'gasto' && !x.debt) cats[x.cat] = (cats[x.cat] || 0) + x.amount;
  const top = Object.entries(cats).sort((a, b) => b[1] - a[1])[0];
  const lines = [];
  if (!items.length) lines.push('No registraste movimientos este día.');
  else {
    lines.push(`Gastaste ${fm(gas)}` + (ing ? ` y recibiste ${fm(ing)}` : '') + ` en ${items.length} movimiento${items.length > 1 ? 's' : ''}.`);
    if (prev > 0 && gas > 0) {
      const diff = (gas - avg) / avg * 100;
      lines.push(Math.abs(diff) < 10 ? `Es parecido a tu promedio diario (${fm(avg)}).`
        : diff >= 200 ? `Fue un día de gasto alto: ${(gas / avg).toFixed(1)} veces tu promedio diario (${fm(avg)}).`
        : diff > 0 ? `Es ${Math.round(diff)}% más que tu promedio diario (${fm(avg)}).`
        : `Es ${Math.round(-diff)}% menos que tu promedio diario (${fm(avg)}). ¡Bien!`);
    }
    if (top) lines.push(`Lo que más pesó: ${top[0]} (${fm(top[1])}).`);
  }
  const m = day.slice(0, 7), b = st.budget || {};
  if (b.total > 0 && m === ymd(today).slice(0, 7)) {
    const s = monthStats(st, m), left = b.total - s.gas, daysLeft = daysIn(m) - today.getDate() + 1;
    lines.push(left > 0 ? `Para no pasarte del presupuesto, puedes gastar unos ${fm((left / daysLeft))} por día el resto del mes.`
      : `Ya pasaste tu presupuesto del mes por ${fm((-left))}.`);
  }
  return { day, gas, ing, n: items.length, lines };
}

/* ---------- reporte mensual ---------- */
function monthlyReport(st, m, today) {
  const s = monthStats(st, m), p = monthStats(st, prevMonth(m));
  const days = Math.max(1, elapsedDays(m, today));
  const endDay = m + '-' + pad(daysIn(m));
  const acum = accumulated(st, endDay < ymd(today) ? endDay : ymd(today));
  let out3 = 0, k = 0, mm = m;
  for (let i = 0; i < 3; i++) { const q = monthStats(st, mm); if (q.n) { out3 += q.cash; k++; } mm = prevMonth(mm); }
  const avgOut = k ? out3 / k : 0;
  const ind = [];
  if (s.ing > 0) {
    const rate = s.flow / s.ing * 100;
    ind.push({ name: 'Ahorro del mes', value: Math.round(rate) + '%', status: rate >= 20 ? 'ok' : rate >= 10 ? 'mid' : 'bad',
      text: rate >= 0 ? `De cada $100 que entraron, te quedaron $${Math.max(0, rate).toFixed(0)}. Una referencia común es guardar al menos 20%.`
        : `Saliste más dinero del que entró: ${fm((-s.flow))} de diferencia.` });
    const dl = s.pay / s.ing * 100;
    if (s.pay > 0) ind.push({ name: 'Peso de tus deudas', value: Math.round(dl) + '%', status: dl < 20 ? 'ok' : dl <= 36 ? 'mid' : 'bad',
      text: `De tus ingresos, ${Math.round(dl)}% se fue en pagar deudas. Por debajo de 36% suele considerarse manejable.` });
  } else ind.push({ name: 'Ahorro del mes', value: '—', status: 'mid', text: 'No registraste ingresos este mes, así que no se puede calcular cuánto ahorraste.' });
  if (avgOut > 0) {
    const cov = acum / avgOut;
    ind.push({ name: 'Colchón para emergencias', value: cov > 0 ? cov.toFixed(1) + ' meses' : '0 meses', status: cov >= 3 ? 'ok' : cov >= 1 ? 'mid' : 'bad',
      text: `Con el dinero que tienes (${fm(acum)}) podrías cubrir ${cov > 0 ? cov.toFixed(1) : 0} meses de tus salidas normales. Lo recomendable suele ser de 3 a 6 meses.` });
  }
  ind.push({ name: 'Gasto promedio por día', value: '$' + (s.gas / days).toFixed(2), status: 'info', text: `En ${days} días gastaste ${fm(s.gas)} en consumo.` });
  if (p.gas > 0) {
    const ch = (s.gas - p.gas) / p.gas * 100;
    ind.push({ name: 'Contra el mes anterior', value: (ch > 0 ? '+' : '') + Math.round(ch) + '%', status: ch <= 0 ? 'ok' : ch <= 10 ? 'mid' : 'bad',
      text: ch <= 0 ? `Gastaste ${fm((p.gas - s.gas))} menos que en ${monthName(prevMonth(m))}.` : `Gastaste ${fm((s.gas - p.gas))} más que en ${monthName(prevMonth(m))}.` });
  }
  if (s.hN) ind.push({ name: 'Gastos pequeños', value: fm(s.hS), status: s.hS > 30 ? 'bad' : s.hS > 15 ? 'mid' : 'ok',
    text: `${s.hN} ${s.hN === 1 ? 'compra' : 'compras'} de menos de $${HORMIGA}.` });
  const debtTotal = (st.debts || []).reduce((a, d) => a + (+d.balance || 0), 0);
  if (debtTotal > 0) ind.push({ name: 'Deuda total', value: fm(debtTotal), status: 'info', text: 'Lo que debes hoy, sumando todas tus deudas registradas.' });
  const top = Object.entries(s.cats).sort((a, b) => b[1] - a[1]).slice(0, 3);
  return { m, s, acum, ind, top, tips: savingsTips(st, m, today), challenges: proposeChallenges(st, m, today) };
}

/* ---------- retos ---------- */
function proposeChallenges(st, m, today) {
  const s = monthStats(st, m), p = monthStats(st, prevMonth(m)), out = [], f = (m === ymd(today).slice(0, 7) && elapsedDays(m, today)) ? daysIn(m) / elapsedDays(m, today) : 1;
  let best = null;
  for (const [c, v] of Object.entries(s.cats)) {
    const g = v * f - (p.cats[c] || 0);
    if (!best || g > best.g || (g === best.g && v > best.v)) best = { c, v: v * f, g };
  }
  if (best && best.v >= 10) { const t = Math.max(5, Math.floor(best.v * 0.9 / 5) * 5); out.push({ kind: 'cat', cat: best.c, target: t, text: `Gasta máximo $${t} en ${best.c}` }); }
  if (s.hN >= 3) { const t = Math.max(5, Math.floor(s.hS * f * 0.7)); out.push({ kind: 'hormiga', target: t, text: `Que tus gastos pequeños no pasen de $${t} en todo el mes` }); }
  if (s.ing > 0) { const r = s.flow / s.ing * 100, t = Math.min(30, Math.max(10, Math.ceil((r + 5) / 5) * 5)); out.push({ kind: 'ahorro', target: t, text: `Ahorra al menos ${t}% de lo que te entre` }); }
  const ds = (st.debts || []).filter(d => d.balance > 0 && d.payment > 0).sort((a, b) => b.rate - a.rate)[0];
  if (ds) { const t = Math.ceil(ds.payment * 1.1); out.push({ kind: 'deuda', debt: ds.id, target: t, text: `Abona al menos $${t} a ${ds.name} (10% más de lo planeado)` }); }
  if (!out.length) out.push({ kind: 'registro', target: 20, text: 'Registra al menos 20 movimientos para conocer mejor tus gastos' });
  return out.slice(0, 3);
}
function challengeProgress(st, ch, m) {
  const s = monthStats(st, m);
  if (ch.kind === 'cat') { const v = s.cats[ch.cat] || 0; return { now: fm(v), ok: v <= ch.target, pct: Math.min(100, v / ch.target * 100), invert: true }; }
  if (ch.kind === 'hormiga') return { now: fm(s.hS), ok: s.hS <= ch.target, pct: Math.min(100, s.hS / ch.target * 100), invert: true };
  if (ch.kind === 'ahorro') { const r = s.ing ? s.flow / s.ing * 100 : 0; return { now: Math.round(r) + '%', ok: r >= ch.target, pct: Math.max(0, Math.min(100, r / ch.target * 100)) }; }
  if (ch.kind === 'deuda') { const v = st.tx.filter(x => x.debt === ch.debt && x.date.startsWith(m)).reduce((a, x) => a + x.amount, 0); return { now: fm(v), ok: v >= ch.target, pct: Math.min(100, v / ch.target * 100) }; }
  return { now: String(s.n), ok: s.n >= ch.target, pct: Math.min(100, s.n / ch.target * 100) };
}

/* ---------- deudas: amortización ---------- */
function amortize(balance, annualRate, payment, maxMonths) {
  maxMonths = maxMonths || 600;
  const r = (+annualRate || 0) / 100 / 12;
  let bal = +balance || 0, n = 0, ti = 0; const rows = [];
  if (bal <= 0) return { months: 0, interest: 0, rows, never: false };
  if (!(payment > 0) || payment <= bal * r) return { months: Infinity, interest: Infinity, rows, never: true };
  while (bal > 0.005 && n < maxMonths) {
    n++;
    const it = bal * r, pr = Math.min(payment - it, bal);
    bal = bal - pr; ti += it;
    rows.push({ n, pay: pr + it, interest: it, principal: pr, balance: Math.max(0, bal) });
  }
  return { months: n, interest: ti, rows, never: bal > 0.005 };
}
function addMonths(today, n) { const d = new Date(today.getFullYear(), today.getMonth() + n, 1); return MESES[d.getMonth()] + ' ' + d.getFullYear(); }
function debtForecast(st, today) {
  const list = (st.debts || []).map(d => ({ d, a: amortize(d.balance, d.rate, d.payment) }));
  const active = list.filter(x => x.d.balance > 0);
  const never = active.some(x => x.a.never);
  const months = active.length ? Math.max(...active.map(x => x.a.months)) : 0;
  return { list, never, months, when: (!never && months) ? addMonths(today, months) : '', interest: never ? Infinity : active.reduce((a, x) => a + x.a.interest, 0),
    monthly: active.reduce((a, x) => a + (+x.d.payment || 0), 0), total: active.reduce((a, x) => a + (+x.d.balance || 0), 0) };
}

const API = { norm, ymd, parseDay, pad, prevMonth, nextMonth, daysIn, monthName, MESES, wordsToDigits, toDigits, pickAmount, hasAmount,
  parseOne, parseAll, splitMulti, learnTokens, DEF, DEBT_CAT, HORMIGA, monthStats, accumulated, budgetStatus, budgetAlerts,
  savingsTips, dailyReport, monthlyReport, proposeChallenges, challengeProgress, amortize, addMonths, debtForecast, isCashOut };
if (typeof module !== 'undefined' && module.exports) module.exports = API; else root.Core = API;
})(this);
