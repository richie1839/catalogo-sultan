{
// Repositorio por defecto (se puede cambiar en la pantalla de entrada)
const DEFAULT_OWNER = 'richie1839';
const DEFAULT_REPO = 'catalogo-sultan';
const BRANCH = 'main';

const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const slug = s => String(s).normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'') || 'producto';
const store = {get: k => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch {} }};

let cfg = JSON.parse(store.get('sultan-cfg') || 'null') || {owner: DEFAULT_OWNER, repo: DEFAULT_REPO, token: ''};
let C = null, sha = null, sel = null, dirty = false, view = 'product';
const blobs = {}; // ruta -> objectURL (imágenes recién subidas que el sitio aún no publica)
const imgSrc = p => p ? (blobs[p] || (/^https:\/\//.test(p) ? p : '../' + p)) : '';

function msg(text, kind = 'info', ms = 5000) {
  $('msg').innerHTML = text ? `<div class="msg ${kind}">${esc(text)}</div>` : '';
  clearTimeout(msg.t); if (text && ms) msg.t = setTimeout(() => msg(''), ms);
}
function setDirty(v = true) {
  dirty = v; $('dirty').classList.toggle('hidden', !v);
  if (v) store.set('sultan-draft', JSON.stringify({sha, C}));
  else store.set('sultan-draft', null);
}
addEventListener('beforeunload', e => { if (dirty) { e.preventDefault(); e.returnValue = ''; } });

// ---------- GitHub API ----------
const api = async (path, opt = {}) => {
  const r = await fetch(`https://api.github.com/repos/${cfg.owner}/${cfg.repo}/${path}`, {
    ...opt, headers: {Authorization: 'Bearer ' + cfg.token, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', ...(opt.headers || {})}
  });
  if (!r.ok) { const t = await r.text().catch(() => ''); const e = new Error(r.status + ' ' + t.slice(0, 200)); e.status = r.status; throw e; }
  return r.status === 204 ? null : r;
};
const b64utf8 = str => { const b = new TextEncoder().encode(str); let s = ''; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000)); return btoa(s); };
const blobToB64 = blob => new Promise((ok, ko) => { const fr = new FileReader(); fr.onload = () => ok(fr.result.split(',')[1]); fr.onerror = ko; fr.readAsDataURL(blob); });

async function loadCatalog() {
  const meta = await (await api(`contents/catalog.json?ref=${BRANCH}&t=${Date.now()}`)).json();
  sha = meta.sha;
  const raw = await (await api(`contents/catalog.json?ref=${BRANCH}&t=${Date.now()}`, {headers: {Accept: 'application/vnd.github.raw+json'}})).text();
  return JSON.parse(raw);
}
async function putFile(path, b64, message, fileSha) {
  const body = {message, content: b64, branch: BRANCH}; if (fileSha) body.sha = fileSha;
  return (await api(`contents/${path}`, {method: 'PUT', body: JSON.stringify(body)})).json();
}

async function login() {
  cfg = {owner: $('lOwner').value.trim(), repo: $('lRepo').value.trim(), token: $('lToken').value.trim()};
  if (!cfg.owner || !cfg.repo || !cfg.token) return msg('Llena los tres campos.', 'err');
  $('bLogin').disabled = true; msg('Conectando…', 'info', 0);
  try {
    const repo = await (await fetch(`https://api.github.com/repos/${cfg.owner}/${cfg.repo}`, {headers: {Authorization: 'Bearer ' + cfg.token}})).json();
    if (!repo.permissions?.push) throw new Error('Este token no tiene permiso para editar el repositorio.');
    store.set('sultan-cfg', JSON.stringify(cfg));
    await start();
  } catch (e) { msg(e.status === 401 ? 'Token inválido o vencido.' : (e.message || 'No se pudo entrar.'), 'err', 0); }
  $('bLogin').disabled = false;
}
async function start() {
  msg('Cargando catálogo…', 'info', 0);
  try { C = await loadCatalog(); }
  catch (e) { showLogin(); return msg(e.status === 401 ? 'Tu token venció. Entra de nuevo.' : 'No se pudo leer el catálogo: ' + e.message, 'err', 0); }
  const d = JSON.parse(store.get('sultan-draft') || 'null');
  if (d && d.sha === sha && d.C) { C = d.C; setDirty(true); msg('Recuperamos tus cambios sin publicar.', 'info'); } else { store.set('sultan-draft', null); msg(''); }
  C.products.sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  C.categories = C.categories || [];
  $('login').classList.add('hidden'); $('app').classList.remove('hidden');
  for (const b of ['bSave', 'bLogout', 'bSettings']) $(b).classList.remove('hidden');
  renderFilters(); renderList(); sel = null; renderEditor();
}
function showLogin() {
  $('lOwner').value = cfg.owner || DEFAULT_OWNER; $('lRepo').value = cfg.repo || DEFAULT_REPO; $('lToken').value = '';
  $('login').classList.remove('hidden'); $('app').classList.add('hidden');
  for (const b of ['bSave', 'bLogout', 'bSettings']) $(b).classList.add('hidden');
}

async function save() {
  $('bSave').disabled = true; msg('Publicando…', 'info', 0);
  try {
    C.products.forEach((p, i) => p.order = i);
    const r = await putFile('catalog.json', b64utf8(JSON.stringify(C, null, 1)), 'Actualizar catálogo desde el panel', sha);
    sha = r.content.sha; setDirty(false);
    msg('¡Publicado! El sitio de clientes se actualiza en 1 a 2 minutos.', 'ok', 8000);
  } catch (e) {
    msg(e.status === 409 ? 'Alguien más publicó cambios. Recarga la página para traer la versión nueva (tus cambios siguen guardados aquí).' : 'No se pudo publicar: ' + e.message, 'err', 0);
  }
  $('bSave').disabled = false;
}

// ---------- imágenes ----------
async function resize(file, max = 1400) {
  const bmp = await createImageBitmap(file);
  const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas'); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
  const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(bmp, 0, 0, c.width, c.height);
  return new Promise(ok => c.toBlob(ok, 'image/jpeg', 0.86));
}
function pickImage(baseName) {
  return new Promise(ok => {
    const f = $('file'); f.value = '';
    f.onchange = async () => {
      const file = f.files[0]; if (!file) return ok(null);
      msg('Subiendo imagen…', 'info', 0);
      try {
        const blob = await resize(file);
        const path = `img/${slug(baseName)}-${Date.now().toString(36)}.jpg`;
        await putFile(path, await blobToB64(blob), 'Subir imagen ' + path);
        blobs[path] = URL.createObjectURL(blob);
        msg('Imagen subida.', 'ok'); ok(path);
      } catch (e) { msg('No se pudo subir la imagen: ' + e.message, 'err', 0); ok(null); }
    };
    f.click();
  });
}

// ---------- lista ----------
function renderFilters() {
  const v = $('fcat').value;
  $('fcat').innerHTML = `<option value="">Todas las categorías</option>` + C.categories.map(c => `<option>${esc(c)}</option>`).join('');
  $('fcat').value = v;
}
const ST = {visible: 'Visible', soon: 'Soon', hidden: 'Oculto'};
function renderList() {
  const q = slug($('fq').value), fc = $('fcat').value, fs = $('fst').value;
  const items = C.products.filter(p => (!fc || p.category === fc) && (!fs || p.status === fs) && (!q || q === 'producto' || slug(p.name).includes(q)));
  let html = '', last = null;
  for (const p of items) {
    if (p.category !== last) { html += `<div class="cathead">${esc(p.category || 'Sin categoría')}</div>`; last = p.category; }
    html += `<div class="pitem${sel === p.id ? ' sel' : ''}" data-id="${esc(p.id)}">${p.image ? `<img src="${esc(imgSrc(p.image))}" alt="" loading="lazy">` : '<img alt="">'}<div class="t">${esc(p.name)}<small>${p.colors?.length || 0} colores</small></div><span class="pill ${esc(p.status)}">${ST[p.status] || ''}</span></div>`;
  }
  $('plist').innerHTML = html || '<p style="padding:12px;color:var(--mute)">Sin resultados.</p>';
}

// ---------- editor ----------
const cur = () => C.products.find(p => p.id === sel);
function renderEditor() {
  if (view === 'settings') return renderSettings();
  const p = cur();
  if (!p) { $('editor').innerHTML = `<div class="card"><h3>Elige un producto</h3><p class="hint">Selecciona un producto de la lista para editarlo, o agrega uno nuevo. Cuando termines, presiona <b>Publicar cambios</b>.</p><p class="hint">${C.products.length} productos · ${C.products.filter(p => p.status === 'visible').length} visibles · ${C.products.filter(p => p.status === 'soon').length} soon · ${C.products.filter(p => p.status === 'hidden').length} ocultos</p></div>`; return; }
  const catOpts = C.categories.map(c => `<option${c === p.category ? ' selected' : ''}>${esc(c)}</option>`).join('');
  $('editor').innerHTML = `
  <div class="card">
    <div class="actions" style="justify-content:space-between;margin-bottom:14px">
      <div class="seg" id="eStatus">${Object.entries(ST).map(([k, l]) => `<button data-s="${k}" class="${p.status === k ? 'on' : ''}">${l}</button>`).join('')}</div>
      <div class="actions"><button class="btn sm" id="eUp">↑ Subir</button><button class="btn sm" id="eDown">↓ Bajar</button><button class="btn sm" id="eDup">Duplicar</button><button class="btn sm dng" id="eDel">Eliminar</button></div>
    </div>
    <div class="row"><div style="grid-column:span 2"><label for="eName">Nombre</label><input id="eName" value="${esc(p.name)}"></div>
    <div><label for="eCat">Categoría</label><select id="eCat">${catOpts}</select></div></div>
    <div class="row"><div><label for="eBadge">Letrero (ej. Nuevo, Soon, Oferta)</label><input id="eBadge" value="${esc(p.badge)}" placeholder="Opcional"></div>
    <div><label for="eComp">Composición / material</label><input id="eComp" value="${esc(p.composition)}"></div></div>
    <div class="row"><div><label for="eInc">Incluye</label><input id="eInc" value="${esc(p.includes)}"></div></div>
    <div><label for="eDesc">Descripción (opcional)</label><textarea id="eDesc">${esc(p.description)}</textarea></div>
    <p class="hint">“Soon” muestra el producto con letrero de Próximamente. “Oculto” lo quita del sitio de clientes sin borrarlo.</p>
  </div>
  <div class="card"><h3>Foto principal</h3>
    <div class="imgbox"><div class="prev">${p.image ? `<img src="${esc(imgSrc(p.image))}" alt="">` : 'Sin foto'}</div>
    <div class="actions"><button class="btn pri" id="eImg">${p.image ? 'Cambiar foto' : 'Subir foto'}</button>${p.image ? '<button class="btn dng" id="eImgDel">Quitar</button>' : ''}</div></div>
  </div>
  <div class="card"><h3>Precios por volumen (sin IVA)</h3>
    <table><tbody id="eTiers">${(p.tiers || []).map((t, i) => `<tr data-i="${i}"><td><input data-k="name" value="${esc(t.name)}" aria-label="Lista"></td><td><input data-k="qty" value="${esc(t.qty)}" aria-label="Piezas"></td><td><input data-k="price" type="number" min="0" step="0.01" value="${t.price ?? ''}" aria-label="Precio"></td><td><button class="btn sm dng" data-del="${i}" aria-label="Quitar">×</button></td></tr>`).join('')}</tbody></table>
    <button class="btn sm" id="eTierAdd" style="margin-top:8px">+ Agregar nivel</button>
    <p class="hint">Deja el precio vacío para mostrar “Cotizar”.</p>
  </div>
  <div class="card"><h3>Colores (${p.colors?.length || 0})</h3>
    <div class="colors" id="eColors">${(p.colors || []).map((c, i) => `<div class="crow" data-i="${i}">
      <div class="sw" data-img="${i}" title="Cambiar foto del color" style="${c.img ? `background-image:url('${esc(imgSrc(c.img))}')` : `background:${esc(/^#[0-9a-f]{3,8}$/i.test(c.hex) ? c.hex : '#fff')}`}">${c.img ? '' : 'Subir foto'}</div>
      <input data-k="name" value="${esc(c.name)}" placeholder="Nombre del color" aria-label="Nombre del color">
      <input data-k="hex" type="color" value="${/^#[0-9a-f]{6}$/i.test(c.hex) ? c.hex : '#ffffff'}" aria-label="Tono" title="Tono (si no hay foto)">
      <div class="acts"><button class="btn sm" data-mv="-1" aria-label="Subir">↑</button><button class="btn sm" data-mv="1" aria-label="Bajar">↓</button>${c.img ? '<button class="btn sm" data-noimg="1">Sin foto</button>' : ''}<button class="btn sm dng" data-cdel="1" aria-label="Quitar color">×</button></div></div>`).join('')}</div>
    <button class="btn sm" id="eColAdd" style="margin-top:10px">+ Agregar color</button>
  </div>`;
}
function renderSettings() {
  const s = C.settings || (C.settings = {});
  const f = [['brand', 'Nombre de la marca'], ['collection', 'Colección'], ['contact', 'Contacto'], ['email', 'Correo'], ['whatsapp', 'WhatsApp (con lada, solo números, ej. 523322545649)'], ['whatsappLabel', 'WhatsApp como se muestra'], ['instagram', 'Instagram'], ['tiktok', 'TikTok'], ['facebook', 'Facebook']];
  $('editor').innerHTML = `<div class="card"><h3>Datos del sitio</h3><div class="row">${f.map(([k, l]) => `<div><label for="s_${k}">${l}</label><input id="s_${k}" data-s="${k}" value="${esc(s[k])}"></div>`).join('')}</div>
    <div class="row"><div><label for="s_stores">Tiendas (separadas por coma)</label><input id="s_stores" value="${esc((s.stores || []).join(', '))}"></div></div>
    <div><label for="s_note">Nota de precios</label><textarea id="s_note" data-s="note">${esc(s.note)}</textarea></div></div>
    <div class="card"><h3>Categorías</h3><div class="colors" id="sCats">${C.categories.map((c, i) => `<div class="crow" style="grid-template-columns:minmax(0,1fr) auto" data-i="${i}"><input value="${esc(c)}" aria-label="Categoría"><div class="acts"><button class="btn sm" data-mv="-1">↑</button><button class="btn sm" data-mv="1">↓</button><button class="btn sm dng" data-cdel="1">×</button></div></div>`).join('')}</div>
    <button class="btn sm" id="sCatAdd" style="margin-top:10px">+ Agregar categoría</button>
    <p class="hint">Solo se puede eliminar una categoría vacía. Al renombrar, sus productos se mueven solos.</p></div>
    <button class="btn" id="sBack">← Volver a productos</button>`;
}

// ---------- eventos ----------
$('bLogin').onclick = login;
$('lToken').addEventListener('keydown', e => { if (e.key === 'Enter') login(); });
$('bSave').onclick = save;
$('bLogout').onclick = () => { if (dirty && !$('bLogout').dataset.c) { $('bLogout').dataset.c = 1; $('bLogout').textContent = '¿Salir sin publicar?'; return; } cfg.token = ''; store.set('sultan-cfg', JSON.stringify(cfg)); location.reload(); };
$('bSettings').onclick = () => { view = 'settings'; sel = null; renderList(); renderEditor(); };
for (const id of ['fq', 'fcat', 'fst']) $(id).addEventListener('input', renderList);
$('plist').onclick = e => { const it = e.target.closest('.pitem'); if (!it) return; view = 'product'; sel = it.dataset.id; renderList(); renderEditor(); if (innerWidth < 820) $('editor').scrollIntoView({block: 'start'}); };
$('bNew').onclick = () => {
  let id = 'nuevo-' + Date.now().toString(36);
  const fc = $('fcat').value || C.categories[0] || 'General';
  if (!C.categories.includes(fc)) C.categories.push(fc);
  const p = {id, name: 'Producto nuevo', category: fc, image: '', composition: '', includes: '', description: '', tiers: [{name: 'Menudeo', qty: 'Mínimo 10', price: null}, {name: 'Mayoreo', qty: '+50', price: null}, {name: 'Empresarial', qty: '+500', price: null}], colors: [], badge: '', status: 'hidden'};
  const lastIdx = C.products.map(x => x.category).lastIndexOf(fc);
  C.products.splice(lastIdx + 1, 0, p);
  view = 'product'; sel = id; setDirty(); renderList(); renderEditor(); $('eName').select();
  msg('Producto creado como “Oculto”. Cámbialo a Visible cuando esté listo.', 'info');
};

const ed = $('editor');
ed.addEventListener('input', e => {
  const t = e.target;
  if (view === 'settings') {
    const s = C.settings;
    if (t.dataset.s) s[t.dataset.s] = t.value;
    else if (t.id === 's_stores') s.stores = t.value.split(',').map(x => x.trim()).filter(Boolean);
    else if (t.closest('#sCats')) { const i = +t.closest('.crow').dataset.i, old = C.categories[i]; C.categories[i] = t.value; C.products.forEach(p => { if (p.category === old) p.category = t.value; }); renderFilters(); }
    return setDirty();
  }
  const p = cur(); if (!p) return;
  const map = {eName: 'name', eBadge: 'badge', eComp: 'composition', eInc: 'includes', eDesc: 'description', eCat: 'category'};
  if (map[t.id]) { p[map[t.id]] = t.value; if (t.id === 'eCat') sortByCat(); if (t.id === 'eName' || t.id === 'eCat') renderList(); }
  else if (t.closest('#eTiers')) { const tr = p.tiers[+t.closest('tr').dataset.i], k = t.dataset.k; tr[k] = k === 'price' ? (t.value === '' ? null : +t.value) : t.value; }
  else if (t.closest('#eColors')) { const c = p.colors[+t.closest('.crow').dataset.i]; c[t.dataset.k] = t.value; if (t.dataset.k === 'hex' && !c.img) t.closest('.crow').querySelector('.sw').style.background = t.value; }
  setDirty();
});
ed.addEventListener('click', async e => {
  const b = e.target.closest('button,.sw'); if (!b) return;
  if (view === 'settings') {
    if (b.id === 'sBack') { view = 'product'; return renderEditor(); }
    if (b.id === 'sCatAdd') { C.categories.push('Nueva categoría'); }
    const row = b.closest('.crow');
    if (row) {
      const i = +row.dataset.i;
      if (b.dataset.mv) { const j = i + +b.dataset.mv; if (j < 0 || j >= C.categories.length) return; [C.categories[i], C.categories[j]] = [C.categories[j], C.categories[i]]; sortByCat(); }
      if (b.dataset.cdel) { if (C.products.some(p => p.category === C.categories[i])) return msg('Esa categoría tiene productos. Muévelos primero.', 'err'); C.categories.splice(i, 1); }
    }
    setDirty(); renderFilters(); renderList(); return renderSettings();
  }
  const p = cur(); if (!p) return;
  if (b.dataset.s) { p.status = b.dataset.s; }
  else if (b.id === 'eUp' || b.id === 'eDown') { const i = C.products.indexOf(p), j = i + (b.id === 'eUp' ? -1 : 1); if (j < 0 || j >= C.products.length) return; [C.products[i], C.products[j]] = [C.products[j], C.products[i]]; if (C.products[i].category !== C.products[j].category) p.category = C.products[i].category; }
  else if (b.id === 'eDup') { const q = JSON.parse(JSON.stringify(p)); q.id = slug(p.name) + '-' + Date.now().toString(36); q.name = p.name + ' (copia)'; q.status = 'hidden'; C.products.splice(C.products.indexOf(p) + 1, 0, q); sel = q.id; }
  else if (b.id === 'eDel') { if (!b.dataset.c) { b.dataset.c = 1; b.textContent = '¿Seguro? Toca otra vez'; return; } C.products.splice(C.products.indexOf(p), 1); sel = null; }
  else if (b.id === 'eImg') { const path = await pickImage(p.name); if (!path) return; p.image = path; }
  else if (b.id === 'eImgDel') { p.image = ''; }
  else if (b.id === 'eTierAdd') { (p.tiers ||= []).push({name: '', qty: '', price: null}); }
  else if (b.dataset.del) { p.tiers.splice(+b.dataset.del, 1); }
  else if (b.id === 'eColAdd') { (p.colors ||= []).push({name: '', img: '', hex: '#ffffff'}); }
  else if (b.closest('.crow')) {
    const i = +b.closest('.crow').dataset.i, c = p.colors[i];
    if (b.dataset.img) { const path = await pickImage(p.name + '-' + (c.name || 'color')); if (!path) return; c.img = path; }
    else if (b.dataset.mv) { const j = i + +b.dataset.mv; if (j < 0 || j >= p.colors.length) return; [p.colors[i], p.colors[j]] = [p.colors[j], p.colors[i]]; }
    else if (b.dataset.noimg) { c.img = ''; }
    else if (b.dataset.cdel) { p.colors.splice(i, 1); }
    else return;
  } else return;
  setDirty(); renderList(); renderEditor();
});
function sortByCat() { const o = c => { const i = C.categories.indexOf(c); return i < 0 ? 999 : i; }; C.products = C.products.map((p, i) => [p, i]).sort((a, b) => o(a[0].category) - o(b[0].category) || a[1] - b[1]).map(x => x[0]); }

if (cfg.token && cfg.owner && cfg.repo) start(); else showLogin();
}
