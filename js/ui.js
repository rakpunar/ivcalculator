/* UI: envanter grid (template), modal (template), tooltip, mesajlar */
import { STAT_ORDER, STAT_COLORS, STAT_LABEL, STATS, CAT_ICON } from './data.js';
import { natureDesc, natDescOf, moveMeta, imgSrc } from './api.js';
import { PLACEHOLDER, cropSprite } from './sprites.js';
import { calcMon, effLevel, hiddenPower, HP_TYPES } from './stats.js';
import { t } from './i18n.js';
import { confirmBox } from './dialog.js';
import { mons, on, setView, bulkView, stageAvailable, megaAvailable, setSel, selectAll, refreshView, setEv, resetEvs, evTotal, evsChanged, EV_MAX, EV_TOTAL, relUids, protUids, evPlans, evDone, planOf, origEvs, evNeed, evFinished, evOpen, evMark } from './state.js';
import { game } from './game.js';
import { compileSearch, evStat } from './search.js';
import { ITEMS, ABILITIES, itemOptions, ownAb, abActive, modText, stageOf } from './mods.js';

const $  = sel => document.querySelector(sel);
const grid = $('#grid');
const overlay = $('#overlay');
const modal = $('#modal');
const tooltip = $('#tooltip');

let modalMon = null;
let removeMonRef = null;   // main.js enjekte eder
let clearAllRef = null;    // main.js enjekte eder

/* ---------- yardımcılar ---------- */
const esc = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const tv = m => STATS.totalIV(m.ivs);
const API_STAT = { hp:'HP', attack:'Atk', defense:'Def', 'special-attack':'SpA', 'special-defense':'SpD', speed:'Spe' };

function typeChips(types){
  if(!types?.length) return '';
  return types.map(t => `<span class="type-icon t-${t}" title="${t[0].toUpperCase()+t.slice(1)}">${t.toUpperCase()}</span>`).join('');
}

/* Yerel sprite adaylarını sırayla dener; hiçbiri yüklenmezse yer tutucu */
const io = new IntersectionObserver(es => es.forEach(e => { if(e.isIntersecting){ io.unobserve(e.target); e.target._go(); } }), { rootMargin: '400px' });
/* Aday listesi → daha önce yüklenen (kırpılmış) kaynak: yeniden çizimde görsel anında gelir, yanıp sönme olmaz.
   hold (Pokémon): yeni görsel yüklenirken eskisi gösterilir (evrim/mega geçişinde boşluk olmaz). */
const shown = new Map();
export function setImg(img, cands, hold){
  const list = (cands ?? []).filter(Boolean), key = list.join('|'); let i = 0;
  if(shown.has(key)){ img.src = shown.get(key); if(hold) hold._src = img.src; return; }
  if(hold?._src) img.src = hold._src;
  const next = () => { if(i >= list.length){ img.onerror = null; if(!img.src) img.src = PLACEHOLDER; return; }
    imgSrc(list[i++]).then(cropSprite).then(src => { shown.set(key, src); if(hold) hold._src = src; img.src = src; }).catch(next); };
  img._go = next; io.observe(img); // görünür olunca yükle
}

/** sprite tıklanınca türün pokemondb sayfası (tür adı = ulusal dex kökü; formlar sayfa içinde) */
function dbLink(img, m){
  img.style.cursor = 'pointer'; img.title = t('Open on pokemondb.net');
  img.addEventListener('click', async e => {
    e.stopPropagation();
    const sp = m.eff?.base?.species; if(sp == null) return;
    const slug = (await game()).label(sp).replace(/♀/g, '-f').replace(/♂/g, '-m').normalize('NFD').replace(/[̀-ͯ'’.:]/g, '').toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    open('https://pokemondb.net/pokedex/' + slug, '_blank', 'noopener');
  });
}

function colorForValue(v, sorted){
  const r = sorted.indexOf(v);
  const t = sorted.length>1 ? r/(sorted.length-1) : 0;
  return `hsl(${130 - 130*t},60%,58%)`; // yeşil → kırmızı
}

/* ---------- grid ---------- */
const pretty = slug => slug.replace(/-/g,' ').replace(/\b\w/g, c => c.toUpperCase());
const effStage = m => stageAvailable(m, m.view.stage) ? m.view.stage : 'current';
const isMega  = m => !!m.view.mega && !!m.opts?.hasMega;

/* Segmented radio: gizli input + stilize span (klavye/erişilebilirlik korunur) */
const seg = (name, items, val) => `<div class="seg" role="radiogroup">${items.map(o =>
  `<label${o.dis ? ' class="dis"' : ''} title="${esc(o.title || '')}"><input type="radio" name="${name}" value="${o.v}"${o.v === val ? ' checked' : ''}${o.dis ? ' disabled' : ''}><span>${o.t}</span></label>`).join('')}</div>`;
const pick = (cls, items, val, labels) => `<select class="pick ${cls}">${items.map(v =>
  `<option value="${v}"${String(v) === String(val) ? ' selected' : ''}>${esc(labels?.[v] ?? pretty(String(v)))}</option>`).join('')}</select>`;

function ctrlHTML(m, i){ // i: radyo grup adı eki (kart indeksi veya 'M' = modal)
  if(!m.opts) return '<span class="na">…</span>';
  const o = m.opts, v = m.view, st = effStage(m);
  const stages = [{ v:'current', t:'Current' },
    { v:'final', t:'Final', dis:!o.finals.length, title:o.finals.length ? 'Show final evolution' : 'No further evolution' }];
  let h = seg('lv' + i, [{ v:'cur', t:'Lv. ' + (m.level ?? '?') }, { v:'100', t:'Lv. 100' }], v.lvl100 ? '100' : 'cur')
        + seg('st' + i, stages, st);
  if(o.hasMega) h += seg('mg' + i, [{ v:'off', t:'Normal' }, { v:'on', t:'Mega' }], v.mega ? 'on' : 'off');
  if(st === 'final' && !v.mega && o.finals.length > 1) h += pick('pk-final', o.finals, v.finalPick ?? o.finals[0], o.labels);
  if(v.mega && o.megas.length > 1) h += pick('pk-mega', o.megas, v.megaPick ?? o.megas[0], o.labels);
  if(o.forms.length > 1) h += pick('pk-form', o.forms, o.curForm, o.labels);
  if(i === 'M'){ // modal: stat çarpanı veren eşya / ability seçimi (son statlara yansır)
    const mk = (cls, ttl, tbl, list, val) => `<select class="pick ${cls}" aria-label="${ttl}" title="${ttl}"><option value="">${ttl}: —</option>${list.map(x => `<option value="${x.k}"${x.k === val ? ' selected' : ''}>${esc(x.n)}${modText(tbl, x.k) ? ` (${esc(modText(tbl, x.k))})` : ''}</option>`).join('')}</select>`;
    h += mk('pk-item', 'Held item', ITEMS, itemOptions(m), v.item);
  }
  return h;
}

/* ---------- filtre / sıralama (yalnızca görünüm; envanter sırası değişmez) ---------- */
const IVK = ['HP','Atk','Def','SpA','SpD','Spe'];
const F = { q:'', nature:'', type:'', minIV:0, minLv:0, perfect:0, shiny:false, form:false, hp:'', sort:'', dir:1, onlySel:false, ev:'', sp:new Set(), ab:new Set() };
/* Kayıtlı filtreler: kriterler saklanır (Pokémon listesi değil); seçilince her seferinde güncel envantere uygulanır */
try{ localStorage.removeItem('ivcalc.filters.v1'); }catch(e){}   // eski kayıtlı filtreler kaldırıldı
const nk = s => String(s ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
const abilsOf = m => (m.eff?.ownAbilities ?? [m.ability]).map(nk);   // türün olası ability'leri
const hpChip = m => { const ty = hiddenPower(m.ivs); return `<span class="type-icon t-${ty}" style="width:auto;padding:0 8px">${ty.toUpperCase()}</span>`; };
const isForm = m => +m.dex >= 3000 || +m.gform > 0 || (!!m.eff && !m.eff.isMega && m.eff.id !== m.eff.base?.species); // alternatif form (bölgesel, shadow, baby, event…)
const perfect = m => IVK.filter(k => STATS.get(m.ivs, k) >= 31).length;
const SORTS = { need:m => evNeed(m, evStat(F.q)), name:m => (m.eff?.label ?? m.name).toLowerCase(), level:m => m.level ?? 0, nature:m => m.nature ?? '', iv:tv, perfect,
  ...Object.fromEntries(IVK.map(k => [k.toLowerCase(), m => STATS.get(m.ivs, k)])) };
let qc = { q: '', f: null };   // derlenmiş arama (aynı sorgu için yeniden derlenmez)
const passes = m => {
  if(F.nature && m.nature !== F.nature) return false;
  if(F.type && !(m.types ?? []).includes(F.type)) return false;
  if(tv(m) < F.minIV || (m.level ?? 0) < F.minLv || perfect(m) < F.perfect) return false;
  if(F.shiny && !m.shiny) return false;
  if(F.form && !isForm(m)) return false;
  if(F.hp && hiddenPower(m.ivs) !== F.hp) return false;
  if(F.onlySel && !m.sel) return false;
  if(F.ev === 'plan' && !evOpen(m)) return false;
  if(F.ev === 'need' && !evNeed(m)) return false;
  if(F.ev === 'done' && !evFinished(m)) return false;
  if(F.sp.size && !F.sp.has(m.name)) return false;
  // seçili ability türün ability'leriyle hiç kesişmiyorsa o Pokémon için ability filtresi yokmuş gibi sayılır (tür seçiliyken)
  if(F.ab.size && (!F.sp.size || abilsOf(m).some(k => F.ab.has(k))) && !F.ab.has(nk(m.ability))) return false;
  return !F.q || (qc.q === F.q ? qc.f : (qc = { q: F.q, f: compileSearch(F.q) }).f)(m);
};
const visible = () => {
  const a = mons.map((m, i) => i).filter(i => passes(mons[i]));
  const f = SORTS[F.sort];
  if(f) a.sort((x, y) => { const p = f(mons[x]), q = f(mons[y]); return (p < q ? -1 : p > q ? 1 : x - y) * F.dir; });
  return a;
};
const msShell = (id, lbl) => `<details class="ms" id="${id}"><summary class="pick ms-sum"></summary><div class="ms-pop"><input class="inp ms-q" type="search" placeholder="Search…" aria-label="${lbl}"><div class="ms-list"></div><button type="button" class="mini ms-clr">Clear</button></div></details>`;
const msHide = d => { const q = d.querySelector('.ms-q').value.trim().toLowerCase(); d.querySelectorAll('.ms-o').forEach(l => { l.hidden = !!q && !l.textContent.toLowerCase().includes(q); }); };
/** açılır listeyi yerinde günceller (açık durum ve arama metni korunur); opts: [{v,t,n}] */
function fillMs(id, lbl, opts, sel){
  const d = $('#' + id); if(!d) return;
  d.querySelector('.ms-list').innerHTML = opts.map(o => `<label class="ms-o"><input type="checkbox" data-v="${esc(o.v)}"${sel.has(o.v) ? ' checked' : ''}><span>${esc(o.t)}</span><small>${o.n}</small></label>`).join('') || '<i class="ms-none">—</i>';
  d.querySelector('summary').textContent = t(lbl) + (sel.size ? ` · ${sel.size}` : ': ' + t('any'));
  d.querySelector('summary').classList.toggle('on', sel.size > 0);
  msHide(d);
}
function fillMsAll(){
  const sp = new Map(); mons.forEach(m => sp.set(m.name, (sp.get(m.name) ?? 0) + 1));
  [...F.sp].forEach(k => { if(!sp.has(k)) F.sp.delete(k); });
  fillMs('fsp', 'Pokémon', [...sp].sort((a, b) => a[0].localeCompare(b[0])).map(([v, n]) => ({ v, t: v, n })), F.sp);
  const ab = new Map(); // anahtar -> {t, n}: tür seçiliyse türlerin olası ability'leri, değilse listedeki ability'ler
  (F.sp.size ? mons.filter(m => F.sp.has(m.name)) : mons).forEach(m => {
    if(F.sp.size) (m.eff?.ownAbilities ?? []).forEach(a => { if(!ab.has(nk(a))) ab.set(nk(a), { t: a, n: 0 }); });
    const k = nk(m.ability); if(!ab.has(k)) ab.set(k, { t: m.ability, n: 0 }); ab.get(k).n++;
  });
  [...F.ab].forEach(k => { if(!ab.has(k)) F.ab.delete(k); });
  fillMs('fab', 'Ability', [...ab].sort((a, b) => a[1].t.localeCompare(b[1].t)).map(([v, o]) => ({ v, t: o.t, n: o.n })), F.ab);
}
function initFilter(){
  const el = $('#filters'), opt = (v, t) => `<option value="${v}">${t}</option>`;
  const natures = [...new Set(mons.map(m => m.nature).filter(Boolean))].sort();
  const types = [...new Set(mons.flatMap(m => m.types ?? []))].sort();
  const sig = natures.join() + '|' + types.join();
  if(el.dataset.sig === sig) return; el.dataset.sig = sig;
  const num = (id, lbl, max, v) => `<label class="fld"><span>${lbl}</span><input id="${id}" class="inp" type="number" inputmode="numeric" min="0" max="${max}" placeholder="0" value="${v || ''}"></label>`;
  el.innerHTML = `<div class="f-row">
      <input id="fq" class="inp f-search" type="search" placeholder="Search: pika, timid, spatk&gt;30, ev atk…" title="Comma separated, all must match. Column prefix: pokemon, abil, nature, item, move, gender, ot, lv, atk, def, spd (speed), spatk, spdef, hp, iv. EV plan: ev atk. Compare: spatk&gt;30, lv&gt;=50" aria-label="Search" value="${esc(F.q)}">
      <select id="fsort" class="pick" aria-label="Sort by">${opt('', 'Sort: inventory order')}${[['need','EV left'],['name','Name'],['level','Level'],['nature','Nature'],['iv','IV total'],['perfect','Perfect IVs (31)'],...IVK.map(k => [k.toLowerCase(), STAT_LABEL(k) + ' IV'])].map(([v, t]) => opt(v, t)).join('')}</select>
      <button class="mini" id="fdir" title="Toggle ascending / descending"></button>
      <button class="mini" id="ftoggle" aria-expanded="false" aria-controls="filters">Filters</button>
    </div>
    <div class="f-row f-more">
      <select id="fnat" class="pick" aria-label="Nature">${opt('', 'Nature: any')}${natures.map(n => opt(n, n)).join('')}</select>
      <select id="ftype" class="pick" aria-label="Type">${opt('', 'Type: any')}${types.map(n => opt(n, pretty(n))).join('')}</select>
      <select id="fhp" class="pick" aria-label="Hidden Power">${opt('', 'Hidden Power: any')}${HP_TYPES.map(n => opt(n, 'HP ' + pretty(n))).join('')}</select>
      ${num('fiv', 'IV ≥', 186, F.minIV)}${num('fpf', '31s ≥', 6, F.perfect)}${num('flv', 'Lv ≥', 100, F.minLv)}
      <label class="chip"><input id="fsh" type="checkbox"${F.shiny ? ' checked' : ''}><span>★ Shiny</span></label>
      <label class="chip"><input id="ffm" type="checkbox"${F.form ? ' checked' : ''}><span>Forms</span></label>
      <label class="chip"><input id="fos" type="checkbox"${F.onlySel ? ' checked' : ''}><span>Selected only</span></label>
      <select id="fev" class="pick" aria-label="EV">${opt('', 'EV: any')}${opt('plan', 'EV: has plan')}${opt('need', 'EV: needs training')}${opt('done', 'EV: done')}</select>
      ${msShell('fsp', 'Pokémon')}${msShell('fab', 'Ability')}
      <span class="f-end"><span id="fcnt"></span><button class="mini" id="fclr">Reset</button></span>
    </div>`;
  fillMsAll();
  $('#fnat').value = F.nature; $('#ftype').value = F.type; $('#fhp').value = F.hp; $('#fsort').value = F.sort; $('#fev').value = F.ev;
}
function initFilterEvents(){
  const set = () => { Object.assign(F, { q: $('#fq').value.trim().toLowerCase(), nature: $('#fnat').value, type: $('#ftype').value, hp: $('#fhp').value,
    minIV: +$('#fiv').value || 0, perfect: +$('#fpf').value || 0, minLv: +$('#flv').value || 0, shiny: $('#fsh').checked, form: $('#ffm').checked, onlySel: $('#fos').checked, ev: $('#fev').value, sort: $('#fsort').value }); renderGrid(); };
  const el = $('#filters'); let t;
  el.addEventListener('input', e => { if(e.target.classList.contains('ms-q')) return msHide(e.target.closest('.ms')); clearTimeout(t); t = setTimeout(set, 150); });
  el.addEventListener('change', e => {
    const cb = e.target.closest('.ms-o input'); if(!cb) return set();
    const S = cb.closest('.ms').id === 'fsp' ? F.sp : F.ab; cb.checked ? S.add(cb.dataset.v) : S.delete(cb.dataset.v); renderGrid();
  });
  document.addEventListener('click', e => document.querySelectorAll('.ms[open]').forEach(d => { if(!d.contains(e.target)) d.open = false; }));
  document.addEventListener('keydown', e => { if(e.key === 'Escape') document.querySelectorAll('.ms[open]').forEach(d => { d.open = false; }); });
  el.addEventListener('click', e => {
    if(e.target.id === 'fdir'){ F.dir = -F.dir; renderGrid(); }
    else if(e.target.id === 'ftoggle'){ const o = el.classList.toggle('open'); e.target.setAttribute('aria-expanded', o); }
    else if(e.target.classList.contains('ms-clr')){ (e.target.closest('.ms').id === 'fsp' ? F.sp : F.ab).clear(); renderGrid(); }
    else if(e.target.id === 'fclr'){ Object.assign(F, { q:'', nature:'', type:'', minIV:0, minLv:0, perfect:0, shiny:false, form:false, hp:'', sort:'', dir:1, onlySel:false, ev:'' }); F.sp.clear(); F.ab.clear(); el.dataset.sig = ''; renderGrid(); }
  });
}

/* kartta: oyundaki EV, plan ve kalan kolonları */
function evBoxHTML(m){
  const p = planOf(m), g = origEvs(m), rows = STAT_ORDER.filter(s => +g[s.key] || +p?.[s.key]);
  if(!rows.length) return '';
  return `<table><tr><th>EV</th><th>${t('Game')}</th><th>${t('Plan')}</th><th>${t('Left')}</th></tr>${rows.map(s => { const left = evNeed(m, s.key);
    return `<tr class="${evMark(m, s.key)}"><td>${s.label}</td><td>${+g[s.key] || 0}</td><td>${p ? +p[s.key] || 0 : '—'}</td><td class="${left ? 'left' : ''}">${p ? left : '—'}</td></tr>`; }).join('')}</table>`;
}

export function renderGrid(){
  initFilter();
  const order = visible();
  $('#count').textContent = mons.length;
  $('#fcnt').textContent = `${order.length} / ${mons.length}`;
  $('#fdir').textContent = F.dir > 0 ? '↑ Asc' : '↓ Desc';
  fillMsAll();
  const active = [F.nature, F.type, F.hp, F.minIV, F.perfect, F.minLv, F.shiny, F.form, F.onlySel, F.ev, F.sp.size, F.ab.size].filter(Boolean).length; // telefonda gizli filtre sayısı
  $('#ftoggle').textContent = active ? t('Filters · {n}', { n: active }) : 'Filters';
  $('#ftoggle').classList.toggle('on', active > 0);
  const slot = $('#emptySlot'); slot.remove();
  grid.innerHTML = '';
  order.forEach(i => { const m = mons[i];
    const node = $('#tpl-card').content.firstElementChild.cloneNode(true);
    node.dataset.i = i;
    node.classList.toggle('inrel', relUids.has(String(m.uid)));
    node.classList.toggle('inprot', protUids.has(String(m.uid)));
    node.classList.toggle('inev', evOpen(m));
    node.classList.toggle('evdone', evFinished(m));
    node.querySelector('.evbox').innerHTML = evBoxHTML(m);
    node.querySelector('.name').textContent = (m.eff?.label ?? m.name) + (m.loading ? ' ⏳' : '');
    node.querySelector('.lvl').textContent = t('Lv. {l} · {n} Nature', { l: m.view.lvl100 ? 100 : (m.level ?? '?'), n: m.nature });
    node.querySelector('.ability').textContent = m.abName ?? m.ability;
    node.querySelector('.ability').classList.toggle('ab-bad', m.abName === 'Unknown');
    node.querySelector('.iv-sum').textContent = `${tv(m)} / 186`;
    node.querySelector('.ivbadge .tv').textContent = tv(m);
    node.querySelector('.types').innerHTML = typeChips(m.types);
    node.querySelector('.hp-type').innerHTML = hpChip(m);
    fillId(node.querySelector('.idrow'), m);
    if(m.opts?.hasMega) node.querySelector('.tags').innerHTML = isMega(m)
      ? '<span class="tag mega on" title="Showing Mega Evolution">MEGA</span>'
      : '<span class="tag mega" title="This Pokémon has a Mega Evolution">★ Mega available</span>';
    node.querySelector('.ctrl').innerHTML = ctrlHTML(m, i);
    node.classList.toggle('picked', !!m.sel);
    node.querySelector('.sel input').checked = !!m.sel;
    setImg(node.querySelector('img'), m.imgs, m); dbLink(node.querySelector('img'), m);
    node.querySelector('.del').addEventListener('click', e => { e.stopPropagation(); removeMonRef(i); });
    node.querySelector('.lvl').addEventListener('mouseenter', e => showNatureTip(e, m));
    node.querySelector('.lvl').addEventListener('mouseleave', hideTip);
    node.querySelector('.ability').addEventListener('mouseenter', e => showAbilityTip(e, m));
    node.querySelector('.ability').addEventListener('mouseleave', hideTip);
    node.addEventListener('click', e => { if(!e.target.closest('.ctrl,.sel,.del')) openModal(m); });
    grid.appendChild(node);
  });
  grid.appendChild(slot);
  renderToolbar();
}

/* Toplu kontroller + IV toplamları */
function renderToolbar(){
  const n = mons.length, sel = mons.filter(m => m.sel);
  const sum = list => list.reduce((s,m) => s + tv(m), 0);
  $('#totals').innerHTML =
    `<span>List total IV <b>${sum(mons)}</b> <small>${t('/ {a} · {n} Pokémon', { a: n*186, n })}</small></span>` +
    `<span>Selected total IV <b>${sum(sel)}</b> <small>${t('/ {a} · {n} selected', { a: sel.length*186, n: sel.length })}</small></span>`;

  const all = fn => n > 0 && mons.every(fn);
  const lv = all(m => m.view.lvl100) ? '100' : all(m => !m.view.lvl100) ? 'cur' : '';
  const stageOn = s => { const ap = mons.filter(m => stageAvailable(m, s));
    return ap.length > 0 && ap.every(m => effStage(m) === s); };
  const st = ['current','final'].find(stageOn) ?? '';
  const mg = mons.filter(megaAvailable);
  const mgv = !mg.length ? '' : mg.every(isMega) ? 'on' : mg.every(m => !isMega(m)) ? 'off' : '';
  $('#bulk').innerHTML = `<span class="tb-lbl">${sel.length ? 'Selected' : 'All'}:</span>` +
    seg('bulk-lv', [{ v:'cur', t:'Current Lv.' }, { v:'100', t:'Lv. 100' }], lv) +
    seg('bulk-st', [{ v:'current', t:'Current' }, { v:'final', t:'Final' }], st) +
    seg('bulk-mg', [{ v:'off', t:'Normal' }, { v:'on', t:'Mega' }], mgv);
}

/* kart ve modaldaki ortak kontroller (seviye / evrim / mega / form) */
function handleCtrl(m, t){
  if(t.name?.startsWith('lv')) setView(m, { lvl100: t.value === '100' });
  else if(t.name?.startsWith('st')) setView(m, { stage: t.value });
  else if(t.name?.startsWith('mg')) setView(m, { mega: t.value === 'on' });
  else if(t.classList.contains('pk-form'))  setView(m, { form: t.value });
  else if(t.classList.contains('pk-final')) setView(m, { finalPick: t.value });
  else if(t.classList.contains('pk-mega'))  setView(m, { megaPick: t.value });
  else if(t.classList.contains('pk-item'))  setView(m, { item: t.value });
  else if(t.classList.contains('pk-abil'))  setView(m, { abil: t.checked ? 'on' : '' });
}

function initToolbar(){
  $('#btnSelAll').addEventListener('click',  () => selectAll(() => true));
  $('#btnSelNone').addEventListener('click', () => selectAll(() => false));
  $('#btnSelInv').addEventListener('click',  () => selectAll(m => !m.sel));
  $('#bulk').addEventListener('change', e => {
    if(e.target.name === 'bulk-lv') bulkView({ lvl100: e.target.value === '100' });
    else if(e.target.name === 'bulk-st') bulkView({ stage: e.target.value });
    else if(e.target.name === 'bulk-mg') bulkView({ mega: e.target.value === 'on' }); // sadece mega'sı olanlara
  });
  // kart içi kontroller (event delegation; kartlar her çizimde yenilenir)
  grid.addEventListener('change', e => {
    const card = e.target.closest('.card'); if(!card) return;
    const m = mons[+card.dataset.i];
    if(e.target.closest('.sel')) setSel(m, e.target.checked);
    else handleCtrl(m, e.target);
  });
  modal.addEventListener('change', e => {
    if(!modalMon) return;
    if(e.target.classList.contains('evin')){
      const m = modalMon; setEv(m, e.target.dataset.k, e.target.value).then(n => { e.target.value = n; refreshEvUI(m); });
    }else handleCtrl(modalMon, e.target);
  });
  modal.addEventListener('focusin', e => { if(e.target.classList?.contains('evin')) e.target.select(); });
  modal.addEventListener('click', e => { // stat buff/debuff: data-b = stat anahtarı veya 'all', data-d = değişim (0 = sıfırla)
    if(e.target.id === 'evReset' && modalMon && !e.target.disabled){ const m = modalMon; resetEvs(m).then(() => refreshEvUI(m)); return; }
    const b = e.target.closest('[data-b]'); if(!b || !modalMon || b.disabled) return;
    const m = modalMon, d = +b.dataset.d, keys = b.dataset.b === 'all' ? BUFF_KEYS : [b.dataset.b];
    m.buff ??= {};
    keys.forEach(k => { m.buff[k] = d ? Math.max(-6, Math.min(6, (m.buff[k] || 0) + d)) : 0; });
    renderModal(m);
  });
}

/* ---------- modal ---------- */
function openModal(m){
  modalMon = m;
  overlay.classList.add('open');
  renderModal(m);
}

export function closeModal(){ overlay.classList.remove('open'); modalMon = null; }

/* Buff/debuff kademeleri (-6..+6, HP hariç): çarpan (2+n)/2, negatifte 2/(2-n). Yalnızca oturum içi, kaydedilmez. */
const BUFF_KEYS = ['Atk','Def','SpA','SpD','Spe'];
const buffMult = n => n >= 0 ? (2 + n) / 2 : 2 / (2 - n);
const buffBtns = (b, n) => [[-6,'−6'],[-2,'−2'],[-1,'−1'],[1,'+1'],[2,'+2'],[6,'+6']].map(([d,t]) =>
  `<button class="bf${d<0?' neg':''}" data-b="${b}" data-d="${d}"${(d>0 && n>=6) || (d<0 && n<=-6) ? ' disabled' : ''}>${t}</button>`).join('')
  + `<button class="bf rst" data-b="${b}" data-d="0" title="Reset"${n ? '' : ' disabled'}>↺</button>`;

function statVal(m, k){
  const n = stageOf(m, k, m.buff?.[k], m.calc), v = m.calc[k];
  return n ? `<b class="${n>0?'buffed':'debuffed'}">${Math.floor(v * buffMult(n))}</b> <small title="Base value">(${v}, ${n>0?'+':''}${n})</small>` : v;
}

const evInfoHTML = m => `<span class="tb-lbl">EV total</span> <b class="${evTotal(m) > EV_TOTAL ? 'debuffed' : ''}">${evTotal(m)}</b> <small>${t('/ {t} · max {m} each', { t: EV_TOTAL, m: EV_MAX })}</small>`
  + `<button class="mini" id="evReset" title="Restore the EVs this Pokémon was added with"${evsChanged(m) ? '' : ' disabled'}>↺ Reset EVs</button>`;
/** EV değişince modalı yeniden çizmeden (odak kaybolmasın) hesaplanan statları ve toplamı günceller */
function refreshEvUI(m){
  if(modalMon !== m) return;
  const rows = modal.querySelectorAll('#statBody tr');
  STAT_ORDER.forEach((s, i) => { const c = rows[i]?.querySelector('.v100'); if(c && m.calc?.[s.key] != null) c.innerHTML = statVal(m, s.key); });
  modal.querySelectorAll('.evin').forEach(inp => { if(document.activeElement !== inp) inp.value = STATS.get(m.evs, inp.dataset.k); inp.className = `evin ${evMark(m, inp.dataset.k)}`; });
  const info = modal.querySelector('#evInfo'); if(info) info.innerHTML = evInfoHTML(m);
}

function renderModal(m){
  // veri hazır değilse arka planda çekeceğiz; bu render anlık durumu gösterir
  if(m.calc === undefined){
    calcMon(m).then(c => {
      m.calc = c;
      if(modalMon === m) renderModal(m);
    }).catch(() => { m.calc = null; });
  }
  const root = $('#tpl-modal').content.cloneNode(true);

  root.querySelector('.types').innerHTML = typeChips(m.types) || '<span class="na">loading types…</span>';
  root.querySelector('.name').textContent = m.eff?.label ?? m.name;
  root.querySelector('.lvl').textContent = `Lv. ${m.view.lvl100 ? 100 : (m.level ?? '?')}`;
  root.querySelector('.secstats').textContent = t('Stats — Lv.{l} · IV · EV', { l: effLevel(m) });
  root.querySelector('.thlv').textContent = `Lv.${effLevel(m)}`;
  root.querySelector('.m-ctrl').innerHTML = ctrlHTML(m, 'M');
  root.querySelector('.lvl-extra').textContent = m.tera ? 'Tera: ' + m.tera : '';
  setImg(root.querySelector('img'), m.imgs, m); dbLink(root.querySelector('img'), m);
  root.querySelector('.tv').textContent = tv(m);
  root.querySelector('.tvsum').textContent = tv(m);
  root.querySelector('.tvbar').style.width = (tv(m)/186*100).toFixed(1) + '%';

  // Stat dağılımı tablosu
  const ascKey = m.natureInfo?.inc, dscKey = m.natureInfo?.dec;
  const arrow = k => (ascKey && API_STAT[ascKey]===k ? ' <span class="arrow-alert" title="Nature increase">▲</span>'
                  :   dscKey && API_STAT[dscKey]===k ? ' <span class="arrow-down" title="Nature decrease">▼</span>' : '');
  root.querySelector('#statBody').innerHTML = STAT_ORDER.map(s=>`
    <tr>
      <td style="color:${STAT_COLORS[s.key]}">${s.label}${arrow(s.key)}</td>
      <td class="v100">${m.calc?.[s.key]!=null ? statVal(m, s.key) : '<span class="na">…</span>'}</td>
      <td class="iv">${STATS.get(m.ivs,s.key)}</td>
      <td class="na">${+origEvs(m)[s.key] || 0}</td>
      <td class="ev"><input class="evin ${evMark(m, s.key)}" type="number" inputmode="numeric" min="0" max="${EV_MAX}" data-k="${s.key}" aria-label="${s.label} EV" value="${STATS.get(m.evs,s.key)}"></td>
      <td class="bfc">${BUFF_KEYS.includes(s.key) ? buffBtns(s.key, m.buff?.[s.key] || 0) : '<span class="na">—</span>'}</td>
    </tr>`).join('');
  root.querySelector('#evInfo').innerHTML = evInfoHTML(m);
  root.querySelector('#buffAll').innerHTML = '<b>All stats:</b> ' + buffBtns('all', 0).replace(' disabled','');

  // Base stat tablosu (sıra = Stat Dağılımı; renk = değere göre yeşil→kırmızı)
  root.querySelector('#baseBody').innerHTML = m.base
    ? baseTableRows(m) : '<tr><td colspan="2" class="na">loading…</td></tr>';

  // Hamleler (tablo)
  root.querySelector('#movesBody').innerHTML = moveRows(m);

  // Alt orta blok: ability + nature adı/açıklaması (hamleler ve base statların altında, ortalanmış)
  root.querySelector('.fAbility').innerHTML =
    `<b>Ability:</b> <span class="abl${m.abName === 'Unknown' ? ' ab-bad' : ''}">${esc(m.abName ?? m.ability)}</span>${ownAb(m) ? ` <label class="abchk" title="${esc(modText(ABILITIES, ownAb(m)))}"><input type="checkbox" class="pk-abil"${abActive(m) ? ' checked' : ''}> ${esc(modText(ABILITIES, ownAb(m)))}</label>` : ''} — ${m.abDesc != null ? esc(m.abDesc) : 'loading…'}`;
  root.querySelector('.hpv').innerHTML = hpChip(m);
  fillId(root.querySelector('.fId'), m);
  root.querySelector('.fNature').innerHTML =
    `<b>Nature:</b> <b>${esc(m.nature)}</b> — ${m.natDesc != null ? esc(m.natDesc) : 'loading…'}`;

  modal.innerHTML = '';
  modal.appendChild(root);
  modal.querySelector('.close').addEventListener('click', closeModal);

  // Hamle tooltip'leri
  modal.querySelectorAll('.movelink').forEach(el => {
    el.addEventListener('mouseenter', e => showMoveTip(e, el.dataset.move, m));
    el.addEventListener('mouseleave', hideTip);
  });

  // eksik veriyi arka planda çek, gelince tekrar çiz
  fetchModalData(m);
}

/* Hamle tooltip: tür + kategori ikonu + Power/Acc/PP + açıklama */
function showMoveTip(e, mv, m){
  tooltip.innerHTML = `<b>${esc(mv)}</b><br><span class="skel">Loading…</span>`;
  placeTip(e);
  moveMeta(mv).then(d => {
    if(m.moveMeta) m.moveMeta[mv] = d; else m.moveMeta = {[mv]: d};
    const bits = [
      `<span class="type-icon t-${d.type}" style="width:auto;padding:1px 7px">${d.type.toUpperCase()}</span>`,
    ];
    if(CAT_ICON[d.cat]) bits.push(`<img class="caticon" src="${CAT_ICON[d.cat].icon}" width="27" height="18" alt="${CAT_ICON[d.cat].label}" title="${CAT_ICON[d.cat].label}">`);
    bits.push(`Pwr: <b>${d.power ?? '—'}</b>`, `Acc: <b>${d.accuracy != null ? d.accuracy + '%' : '—'}</b>`, `PP: <b>${d.pp ?? '—'}</b>`);
    tooltip.innerHTML = `
      <div style="display:flex;gap:8px;align-items:center;margin-bottom:5px">${bits.join('')}</div>
      <b>${esc(mv)}</b><br>${esc(d.desc || 'No description available.')}`;
  }).catch(() => { tooltip.innerHTML = `<b>${esc(mv)}</b><br><i>Could not load data.</i>`; });
}

// Base statlar: sırada Stat Dağılımı ile aynı; renk Pokémon'un kendi değer sırasına göre (yeşil→kırmızı)
function baseTableRows(m){
  const vals = STAT_ORDER.map(s=>m.base.stats[s.key]);
  const sorted = [...vals].sort((a,b)=>b-a);
  const MAX_BASE = 255; // barın uzunluğu her zaman tür üst sınırına göre
  return STAT_ORDER.map((s,i)=>{
    const v = vals[i];
    const width = Math.min(100, (v/MAX_BASE*100)).toFixed(1);
    return `
    <tr>
      <td style="color:${STAT_COLORS[s.key]}">${s.label}</td>
      <td>
        <div style="display:flex;align-items:center;gap:10px">
          <div style="flex:1;height:9px;background:#1a2230;border-radius:5px;overflow:hidden">
            <div style="width:${width}%;height:100%;background:${colorForValue(v,sorted)};border-radius:5px"></div>
          </div>
          <span style="width:40px;text-align:right;color:#fff">${v}</span>
        </div>
      </td>
    </tr>`;
  }).join('');
}

function moveRows(m){
  const metas = m.moveMeta || {};
  if(!m.moves.length) return '<tr><td colspan="3" class="na">no moves</td></tr>';
  return m.moves.map(mv=>{
    const mt = metas[mv];
    const tdType = mt ? `<td class="c-type"><span class="type-icon t-${mt.type}">${mt.type.toUpperCase()}</span></td>` : '<td class="c-type na">…</td>';
    const tdCat = mt && CAT_ICON[mt.cat]
      ? `<td class="c-cat"><img class="caticon" src="${CAT_ICON[mt.cat].icon}" width="27" height="18" alt="${CAT_ICON[mt.cat].label}" title="${CAT_ICON[mt.cat].label}"></td>`
      : '<td class="c-cat na">…</td>';
    return `<tr>
      ${tdType}${tdCat}
      <td class="c-name"><span class="movelink" data-move="${esc(mv)}">${esc(mv)}</span></td>
    </tr>`;
  }).join('');
}

/* modal verisi yoksa arka planda tek seferlik çek (promise-cache → çift fetch yok) */
function fetchModalData(m){
  if(m.natDesc == null && !m._natTried){
    m._natTried = true;
    natureDesc(m.nature).then(d => { m.natDesc = d; if(modalMon===m) renderModal(m); })
      .catch(() => { if(modalMon===m) renderModal(m); });
  }
  if(!m.base){
    refreshView(m).then(() => { if(modalMon===m) renderModal(m); }).catch(() => {});
  }
}

/* ---------- tooltip ---------- */
function placeTip(e){
  tooltip.style.display = 'block';
  const pos = e.target.getBoundingClientRect();
  tooltip.style.left = Math.min(innerWidth - tooltip.offsetWidth - 10, pos.left) + 'px';
  tooltip.style.top  = (pos.bottom + 8) + 'px';
}
function hideTip(){ tooltip.style.display = 'none'; }

function showAbilityTip(e, m){
  const n = esc(m.abName ?? m.ability);
  tooltip.innerHTML = `<b>${n}</b><br>` + (m.abDesc != null ? esc(m.abDesc) : '<span class="skel">Loading…</span>');
  placeTip(e);
}
function showNatureTip(e, m){
  tooltip.innerHTML = `<b>${esc(t('{n} Nature', { n: m.nature }))}</b><br><span class="skel">Loading…</span>`;
  placeTip(e);
  natureDesc(m.nature).then(d => { tooltip.innerHTML = `<b>${esc(t('{n} Nature', { n: m.nature }))}</b><br>${esc(d)}`; })
    .catch(() => { tooltip.innerHTML = `<b>${esc(t('{n} Nature', { n: m.nature }))}</b><br><i>Could not load description.</i>`; });
}

/* ---------- mesaj / kuyruk göstergesi ---------- */
export function showMessage({type, text}){
  const msg = $('#msg');
  msg.className = 'msg ' + type; msg.textContent = text;
  clearTimeout(msg._t);
  msg._t = setTimeout(()=>msg.className='msg', 5000);
}
export function showQueue(remaining){
  const st = $('#status');
  if(remaining > 0){
    st.textContent = t('⏳ Fetching data for {n} Pokémon in the background…', { n: remaining });
    st.classList.add('show');
  } else st.classList.remove('show');
}

/* ---------- init ---------- */
/* Oyun içi Pokémon ID'si (bottan gelen sayısal uid; 'l…' ile başlayanlar sitenin kendi kimliği, gösterilmez). Kopyala: "uid=9853147" ve "[Poke9853147]" */
export const gameId = m => /^\d+$/.test(m.uid ?? '') ? m.uid : null;
/** ID + kopyala düğmeleri (kart, modal ve karşılaştırma tablosunda ortak) */
export const idHTML = id => `${id} <button class="mini cp" data-cp="uid=${id}" title="Copy uid=${id}">⧉</button><button class="mini cp" data-cp="[Poke${id}]" title="Copy [Poke${id}]">[P]</button>`;
function fillId(row, m){
  const id = gameId(m); row.hidden = !id; if(!id) return;
  row.querySelector('.pid').innerHTML = idHTML(id);
}
document.addEventListener('click', e => {
  const b = e.target.closest('.cp'); if(!b) return;
  e.stopPropagation(); e.preventDefault();
  navigator.clipboard.writeText(b.dataset.cp).then(() => { const o = b.textContent; b.textContent = '✓'; setTimeout(() => { b.textContent = o; }, 900); showMessage({ type:'ok', text:t('Copied: {v}', { v: b.dataset.cp }) }); }, () => showMessage({ type:'err', text:t('✖ Could not copy: {l}', { l: b.dataset.cp }) }));
}, true);

export function initUI({ remove, clearAll }){
  removeMonRef = remove;
  clearAllRef = clearAll;
  $('#btnClear').addEventListener('click', () => {
    if(!mons.length) return;
    confirmBox(t('All Pokémon will be removed from the inventory. Are you sure?'), { ok: 'Clear All', danger: true }).then(y => { if(y) clearAllRef(); });
  });
  overlay.addEventListener('click', e => { if(e.target === overlay) closeModal(); });
  document.addEventListener('keydown', e => { if(e.key === 'Escape') closeModal(); });

  initToolbar();
  initFilterEvents();
  addEventListener('langchange', () => { // dile bağlı üretilmiş metinleri yeniden üret
    mons.forEach(m => { if(m.natureInfo) m.natDesc = natDescOf(m.natureInfo); });
    renderGrid(); if(modalMon) renderModal(modalMon);
  });
  on('grid', renderGrid);   // envanter değişince yeniden çiz
  on('mon',  mon => { if(modalMon === mon) renderModal(mon); }); // kuyruktan veri gelince modal güncellenir
  on('msg',  showMessage);
  on('queue', showQueue);
  renderGrid();
}