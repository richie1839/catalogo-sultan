{
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const slug = s => String(s).normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');
const money = n => '$' + Number(n).toLocaleString('es-MX', {maximumFractionDigits: 2});
const safeImg = u => (u && (/^data:image\//i.test(u) || !/^(javascript|data):/i.test(u))) ? u : '';
let C = {categories: [], products: [], settings: {}}, cat = 'all', query = '';

const waLink = (msg) => {
  const n = (C.settings.whatsapp || '').replace(/\D/g, '');
  return n ? `https://wa.me/${n}?text=${encodeURIComponent(msg)}` : '#';
};
const minPrice = p => {
  const v = (p.tiers || []).map(t => t.price).filter(x => x > 0);
  return v.length ? Math.min(...v) : null;
};
const visible = () => C.products.filter(p => p.status !== 'hidden');

function renderShell() {
  const s = C.settings;
  $('coll').textContent = s.collection || '';
  for (const id of ['waTop', 'waHero']) $(id).href = waLink(`Hola ${s.brand || 'Sultán'}, me interesa cotizar productos del catálogo.`);
  $('fContact').innerHTML = [esc(s.contact), s.email ? `<a href="mailto:${esc(s.email)}">${esc(s.email)}</a>` : '', s.whatsappLabel ? `<a href="${esc(waLink('Hola, quiero información.'))}" target="_blank" rel="noopener">WhatsApp ${esc(s.whatsappLabel)}</a>` : ''].filter(Boolean).join('<br>');
  $('fStores').textContent = (s.stores || []).join(' · ');
  const soc = [['Instagram', 'https://instagram.com/', s.instagram], ['TikTok', 'https://tiktok.com/@', s.tiktok], ['Facebook', 'https://facebook.com/', s.facebook]].filter(x => x[2]);
  $('fSocial').innerHTML = soc.map(([n, u, h]) => `<a href="${esc(u + encodeURIComponent(h))}" target="_blank" rel="noopener">${n}: ${esc(h)}</a>`).join('<br>');
  $('fNote').textContent = s.note || '';
  const used = C.categories.filter(c => visible().some(p => p.category === c));
  $('cats').innerHTML = [['all', 'Todo'], ...used.map(c => [c, c])].map(([v, l]) => `<button data-c="${esc(v)}" class="${v === cat ? 'on' : ''}">${esc(l)}</button>`).join('');
  const pics = visible().filter(p => p.status === 'visible' && p.image);
  const pick = [0, 0.2, 0.45, 0.6, 0.75, 0.9].map(f => pics[Math.floor(f * pics.length)]).filter(Boolean);
  $('heroPics').innerHTML = pick.map(p => `<div><img src="${esc(safeImg(p.image))}" alt="" loading="lazy"></div>`).join('');
}

function cardHTML(p) {
  const m = minPrice(p), soon = p.status === 'soon';
  const badge = soon ? (p.badge || 'Próximamente') : p.badge;
  const cols = (p.colors || []);
  const dots = cols.slice(0, 8).map(c => c.img ? `<i style="background-image:url('${esc(safeImg(c.img))}')" title="${esc(c.name)}"></i>` : `<i style="background:${esc(/^#[0-9a-f]{3,8}$/i.test(c.hex) ? c.hex : '#ddd')}" title="${esc(c.name)}"></i>`).join('');
  return `<button class="card${soon ? ' soon' : ''}" data-id="${esc(p.id)}">
    <div class="pic">${p.image ? `<img src="${esc(safeImg(p.image))}" alt="${esc(p.name)}" loading="lazy">` : ''}</div>
    ${badge ? `<span class="badge">${esc(badge)}</span>` : ''}
    <div class="body"><h3>${esc(p.name)}</h3>
    <p class="price">${m ? `Desde <b>${money(m)}</b> + IVA` : 'Precio a cotizar'}</p>
    ${cols.length ? `<div class="dots">${dots}${cols.length > 8 ? `<span>+${cols.length - 8}</span>` : ''}</div>` : ''}</div></button>`;
}

function renderList() {
  const q = slug(query).replace(/-/g, ' ');
  const match = p => !q || slug([p.name, p.category, p.composition, ...(p.colors || []).map(c => c.name)].join(' ')).replace(/-/g, ' ').includes(q);
  const items = visible().filter(p => (cat === 'all' || p.category === cat) && match(p));
  const groups = C.categories.map(c => [c, items.filter(p => p.category === c)]).filter(g => g[1].length);
  $('status').hidden = true;
  $('list').innerHTML = groups.length ? groups.map(([c, ps]) => `<section class="sec" id="cat-${slug(c)}"><h2>${esc(c)}</h2><p class="count">${ps.length} producto${ps.length > 1 ? 's' : ''}</p><div class="grid">${ps.map(cardHTML).join('')}</div></section>`).join('')
    : `<p class="empty">No encontramos productos con “${esc(query)}”.</p>`;
}

let cur = null, lastFocus = null;
function openProduct(id) {
  const p = C.products.find(x => x.id === id && x.status !== 'hidden');
  if (!p) return closeModal(true);
  cur = p; lastFocus = document.activeElement;
  const soon = p.status === 'soon', badge = soon ? (p.badge || 'Próximamente') : p.badge;
  $('mName').textContent = p.name;
  $('mCat').textContent = p.category || '';
  $('mBadge').hidden = !badge; $('mBadge').textContent = badge || '';
  $('mTiers').innerHTML = (p.tiers || []).map(t => `<tr><td>${esc(t.name)}</td><td>${esc(t.qty)}</td><td>${t.price > 0 ? money(t.price) : 'Cotizar'}</td></tr>`).join('');
  $('mNote').textContent = C.settings.note || '';
  const specs = [['Composición', p.composition], ['Incluye', p.includes], ['Detalles', p.description]].filter(x => x[1]);
  $('mSpecs').innerHTML = specs.map(([k, v]) => `<dt>${k}</dt><dd>${esc(v)}</dd>`).join('');
  const cols = p.colors || [];
  $('mSw').innerHTML = cols.map((c, i) => c.img
    ? `<button data-i="${i}" title="${esc(c.name)}" aria-label="${esc(c.name || 'Color ' + (i + 1))}" style="background-image:url('${esc(safeImg(c.img))}')"></button>`
    : `<button class="dot" data-i="${i}" title="${esc(c.name)}" aria-label="${esc(c.name)}" style="background:${esc(/^#[0-9a-f]{3,8}$/i.test(c.hex) ? c.hex : '#ddd')}"></button>`).join('');
  setColor(-1);
  $('modal').hidden = false; document.body.style.overflow = 'hidden';
  $('mClose').focus();
}
function setColor(i) {
  const p = cur, c = p.colors?.[i];
  $('mImg').src = safeImg(c?.img) || safeImg(p.image) || '';
  $('mImg').alt = p.name + (c?.name ? ' ' + c.name : '');
  const n = (p.colors || []).length;
  $('mColorName').innerHTML = c ? `Color: <b>${esc(c.name || '—')}</b>` : (n ? `${n} color${n > 1 ? 'es' : ''} disponible${n > 1 ? 's' : ''}` : '');
  [...$('mSw').children].forEach((b, k) => b.classList.toggle('on', k === i));
  $('mWa').href = waLink(`Hola, me interesa cotizar: ${p.name}${c?.name ? ' en color ' + c.name : ''}. ¿Me pueden dar información?`);
  $('mWa').textContent = p.status === 'soon' ? 'Avísame cuando esté disponible' : 'Cotizar este producto por WhatsApp';
}
function closeModal(fromHash) {
  $('modal').hidden = true; document.body.style.overflow = ''; cur = null;
  if (!fromHash && location.hash.startsWith('#p-')) history.replaceState(null, '', location.pathname + location.search);
  lastFocus?.focus?.();
}
function route() {
  const h = decodeURIComponent(location.hash.slice(1));
  if (h.startsWith('p-')) openProduct(h.slice(2)); else if (!$('modal').hidden) closeModal(true);
}

$('list').addEventListener('click', e => { const b = e.target.closest('.card'); if (b) location.hash = 'p-' + b.dataset.id; });
$('cats').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  cat = b.dataset.c; renderShell(); renderList();
  document.getElementById('catalogo').scrollIntoView({behavior: 'smooth'});
});
$('q').addEventListener('input', e => { query = e.target.value; renderList(); });
$('mSw').addEventListener('click', e => { const b = e.target.closest('button'); if (b) setColor(+b.dataset.i); });
$('mClose').addEventListener('click', () => closeModal());
$('modal').addEventListener('click', e => { if (e.target.id === 'modal') closeModal(); });
addEventListener('keydown', e => { if (e.key === 'Escape' && !$('modal').hidden) closeModal(); });
addEventListener('hashchange', route);

fetch('catalog.json?v=' + Date.now(), {cache: 'no-store'})
  .then(r => { if (!r.ok) throw new Error(r.status); return r.json(); })
  .then(d => { C = d; C.categories = C.categories || []; C.products.sort((a, b) => (a.order ?? 0) - (b.order ?? 0)); renderShell(); renderList(); route(); })
  .catch(() => { $('status').textContent = 'No pudimos cargar el catálogo. Intenta recargar la página.'; });
}
