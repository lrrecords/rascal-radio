// /admin — create/edit shows, resolve links, reorder, publish.
import { api, esc, fmtDur, parseDur, ICONS, SOURCE_LABELS, toast } from './common.js';
import { youTubeDuration } from './yt-duration.js';
import { downloadCard, downloadAllCards } from '/admin/share-card.js';

const $ = (id) => document.getElementById(id);
const form = $('show-form');
const state = { show: null, order: [], dirty: false };

const SOURCE_ICONS = { bandcamp: ICONS.bandcamp, youtube: ICONS.youtube, soundcloud: ICONS.soundcloud };
const PLAYABLE_SOURCES = ['bandcamp', 'youtube', 'soundcloud'];
const LINK_SOURCES = ['bandcamp', 'youtube', 'soundcloud', 'apple_music', 'deezer', 'tidal', 'qobuz', 'audiomack', 'mixcloud', 'beatport', 'other_link'];
const NO_LINK_SOURCES = ['from_my_drive', 'unreleased', 'physical'];
const ALL_SOURCES = [...LINK_SOURCES, ...NO_LINK_SOURCES];

// ---------- show list ----------
async function loadList() {
  const { shows } = await api('/api/admin/shows');
  $('shows').innerHTML = shows.map((s) => `
    <li><a href="?show=${s.id}" data-id="${s.id}" aria-current="${state.show?.id === s.id}">
      ${esc(s.title)}<span class="s">${s.status === 'published' ? '● live' : '○ draft'} · ${s.track_count} tracks${s.air_date ? ` · ${esc(s.air_date)}` : ''}</span>
    </a></li>`).join('') || '<li class="muted small">No shows yet.</li>';
}
$('shows').addEventListener('click', (e) => {
  const a = e.target.closest('a[data-id]');
  if (!a) return;
  e.preventDefault();
  if (!confirmLeave()) return;
  openShow(Number(a.dataset.id));
});
$('new-show').addEventListener('click', () => { if (confirmLeave()) newShow(); });

function confirmLeave() {
  return !state.dirty || confirm('You have unsaved changes. Discard them?');
}
window.addEventListener('beforeunload', (e) => { if (state.dirty) { e.preventDefault(); e.returnValue = ''; } });

function setDirty(v = true) {
  state.dirty = v;
  $('dirty').textContent = v ? 'Unsaved changes' : '';
}

// ---------- editor ----------
function fillForm(show) {
  const s = show || {};
  form.title.value = s.title || '';
  form.slug.value = s.slug || '';
  form.episode_no.value = s.episode_no ?? '';
  form.air_date.value = s.air_date || '';
  form.blast_url.value = s.blast_url || '';
  form.podcast_url.value = s.podcast_url || '';
  form.notes.value = s.notes || '';
  $('ed-title').textContent = s.title || 'New show';
  const live = s.status === 'published';
  $('status-pill').textContent = live ? 'published' : 'draft';
  $('status-pill').classList.toggle('published', live);
  $('publish').textContent = live ? 'Unpublish' : 'Publish';
  $('save').textContent = live ? 'Save' : 'Save draft';
  $('delete').hidden = !s.id;
  $('view').hidden = !live;
  if (live) $('view').href = `/s/${encodeURIComponent(s.slug)}`;
}

function newShow() {
  state.show = null;
  state.order = [];
  fillForm(null);
  renderOrder();
  setDirty(false);
  history.replaceState(null, '', '/admin');
  loadList();
  form.title.focus();
}

async function openShow(id) {
  const { show, tracks } = await api(`/api/admin/shows/${id}`);
  state.show = show;
  state.order = tracks.map((t) => ({ track: t, segment_note: t.segment_note || '' }));
  fillForm(show);
  renderOrder();
  setDirty(false);
  fillYouTubeTimes();
  history.replaceState(null, '', `/admin?show=${id}`);
  loadList();
}

form.addEventListener('input', () => setDirty());
form.addEventListener('submit', (e) => { e.preventDefault(); save(); });

// ---------- YouTube times the server couldn't get ----------
const ytTried = new Set();
async function fillYouTubeTimes() {
  for (const o of state.order) {
    const t = o.track;
    if (t.source !== 'youtube' || t.duration_s || ytTried.has(t.id)) continue;
    ytTried.add(t.id);
    const d = await youTubeDuration(t.embed_id).catch(() => null);
    if (!d) continue;
    try {
      const { track } = await api(`/api/admin/tracks/${t.id}`, { method: 'PUT', body: { duration_s: d } });
      for (const x of state.order) if (x.track.id === track.id) x.track = track;
      renderOrder();
    } catch { /* leave it blank; it can be typed in by hand */ }
  }
}

// ---------- running order ----------
function renderOrder() {
  const total = state.order.reduce((a, o) => a + (o.track.duration_s || 0), 0);
  $('total').textContent = state.order.length ? `${state.order.length} tracks · ${fmtDur(total)}` : '';
  $('cards-all').hidden = !state.order.length;
  $('order').innerHTML = state.order.map((o, i) => {
    const t = o.track;
    const isLinkSource = LINK_SOURCES.includes(t.source);
    const sourceLabel = SOURCE_LABELS[t.source] || t.source;
    const icon = SOURCE_ICONS[t.source] || '';
    return `
    <li class="orow" data-i="${i}">
      <span class="handle" aria-hidden="true" title="Drag to reorder">⠿</span>
      <span class="n">${i + 1}</span>
      ${t.art_url ? `<img src="${esc(t.art_url)}" alt="">` : '<img alt="">'}
      <div class="fields">
        <input aria-label="Title" data-f="title" value="${esc(t.title)}">
        <input aria-label="Artist" data-f="artist" value="${esc(t.artist || '')}" placeholder="Artist">
        <input aria-label="Duration (m:ss)" data-f="duration_s" value="${esc(fmtDur(t.duration_s))}" placeholder="m:ss">
        <input aria-label="Segment note" class="note" data-note value="${esc(o.segment_note || '')}" placeholder="Segment note (optional), e.g. “Interview with the band”">
        
        <div class="track-meta">
          <select aria-label="Source" data-f="source" data-select-source>
            ${ALL_SOURCES.map(s => `<option value="${s}" ${s === t.source ? 'selected' : ''}>${SOURCE_LABELS[s] || s}</option>`).join('')}
          </select>
          
          ${isLinkSource ? `
            <input aria-label="URL" data-f="play_url" value="${esc(t.play_url || '')}" placeholder="https://" type="url" data-url-field>
          ` : `
            <input aria-label="Private link (optional)" data-f="private_url" value="${esc(t.private_url || '')}" placeholder="e.g., Google Drive link" type="url" data-private-url-field>
            <input aria-label="Note (optional)" data-f="source_note" value="${esc(t.source_note || '')}" placeholder="e.g., Test press, Shared by the band" data-source-note-field>
          `}
          
          <input aria-label="Support link (optional)" data-f="support_url" value="${esc(t.support_url || '')}" placeholder="https://" type="url" data-support-url-field>
        </div>
        
        <div class="card-row">
          ${t.play_url ? `<a class="src" href="${esc(t.play_url)}" target="_blank" rel="noopener">${icon}${esc(t.album ? `${t.album} · ` : '')}${esc(t.play_url)}</a>` : `<span class="src muted">${icon}${sourceLabel}</span>`}
          <button type="button" class="btn btn-sm" data-card title="Download a square “Played on Rascal Radio” image for this track">Share card</button>
        </div>
      </div>
      <div class="acts">
        <button type="button" class="btn btn-sm" data-move="-1" aria-label="Move up" ${i === 0 ? 'disabled' : ''}>↑</button>
        <button type="button" class="btn btn-sm" data-move="1" aria-label="Move down" ${i === state.order.length - 1 ? 'disabled' : ''}>↓</button>
        <button type="button" class="btn btn-sm" data-remove aria-label="Remove from show">✕</button>
      </div>
    </li>`;
  }).join('') || '<li class="muted small">No tracks yet. Paste some links above.</li>';
}

$('order').addEventListener('click', (e) => {
  const row = e.target.closest('.orow');
  if (!row) return;
  const i = Number(row.dataset.i);
  const mv = e.target.closest('[data-move]');
  if (mv) {
    const j = i + Number(mv.dataset.move);
    [state.order[i], state.order[j]] = [state.order[j], state.order[i]];
    renderOrder(); setDirty();
    $('order').children[j]?.querySelector(`[data-move="${mv.dataset.move}"]`)?.focus();
  } else if (e.target.closest('[data-remove]')) {
    state.order.splice(i, 1);
    renderOrder(); setDirty();
  } else if (e.target.closest('[data-card]')) {
    shareCard(e.target.closest('[data-card]'), state.order[i].track);
  }
});

// ---------- share cards ("Played on Rascal Radio" PNGs for artists) ----------
// Uses the show title/date as currently typed in the form, so unsaved edits show up too.
function cardData(t) {
  return { artist: t.artist, title: t.title, showTitle: form.title.value, showDate: form.air_date.value, artUrl: t.art_url };
}
async function shareCard(btn, track) {
  btn.disabled = true;
  try {
    const { withArt } = await downloadCard(cardData(track));
    if (track.art_url && !withArt) toast('Card saved without artwork (the image host blocked it)');
  } catch (err) {
    toast(`Card failed: ${err.message}`);
  } finally {
    btn.disabled = false;
  }
}
$('cards-all').addEventListener('click', async () => {
  const btn = $('cards-all');
  const label = btn.textContent;
  btn.disabled = true;
  try {
    const base = (form.title.value.trim() || 'Rascal Radio').replace(/[/\\:*?"<>|\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim();
    await downloadAllCards(state.order.map((o) => cardData(o.track)), `${base} - share cards.zip`,
      (done, n) => { btn.textContent = `Cards ${done}/${n}…`; });
  } catch (err) {
    toast(`Cards failed: ${err.message}`);
  } finally {
    btn.textContent = label;
    btn.disabled = false;
  }
});

$('order').addEventListener('input', (e) => {
  if (e.target.matches('[data-note]')) {
    state.order[Number(e.target.closest('.orow').dataset.i)].segment_note = e.target.value;
    setDirty();
  }
});

// Track metadata edits save immediately (they belong to the track, not the show).
$('order').addEventListener('change', async (e) => {
  const f = e.target.dataset.f;
  if (!f) return;
  const o = state.order[Number(e.target.closest('.orow').dataset.i)];
  let value = e.target.value;
  
  // Special handling for source changes
  if (f === 'source') {
    // When source changes, we might need to clear or populate URL fields
    // If switching from no-link to link source, clear private fields
    // If switching to no-link source, clear play_url
    const newSource = value;
    const isNewLinkSource = LINK_SOURCES.includes(newSource);
    if (!isNewLinkSource) {
      o.track.play_url = '';
    } else {
      o.track.private_url = '';
      o.track.source_note = '';
    }
    renderOrder(); // Re-render to show/hide fields
  } else if (f === 'duration_s') {
    value = parseDur(e.target.value);
  }
  
  try {
    const { track } = await api(`/api/admin/tracks/${o.track.id}`, { method: 'PUT', body: { [f]: value } });
    state.order.forEach((x) => { if (x.track.id === track.id) Object.assign(x.track, track); });
    if (f === 'duration_s' || f === 'source') renderOrder();
    toast('Track saved');
  } catch (err) {
    toast(`Not saved: ${err.message}`);
    renderOrder(); // Revert UI on error
  }
});

// Pointer-based drag (works with mouse and touch).
let drag = null;
$('order').addEventListener('pointerdown', (e) => {
  const h = e.target.closest('.handle');
  if (!h) return;
  e.preventDefault();
  const row = h.closest('.orow');
  drag = { row };
  row.classList.add('dragging');
  h.setPointerCapture(e.pointerId);
});
$('order').addEventListener('pointermove', (e) => {
  if (!drag) return;
  const list = $('order');
  const rows = [...list.querySelectorAll('.orow:not(.dragging)')];
  const after = rows.find((r) => e.clientY < r.getBoundingClientRect().top + r.offsetHeight / 2);
  if (after) list.insertBefore(drag.row, after); else list.append(drag.row);
});
function endDrag() {
  if (!drag) return;
  drag.row.classList.remove('dragging');
  const newOrder = [...$('order').querySelectorAll('.orow')].map((r) => state.order[Number(r.dataset.i)]);
  const changed = newOrder.some((o, k) => o !== state.order[k]);
  state.order = newOrder;
  drag = null;
  renderOrder();
  if (changed) setDirty();
}
$('order').addEventListener('pointerup', endDrag);
$('order').addEventListener('pointercancel', endDrag);

// ---------- resolve links ----------
$('resolve').addEventListener('click', async () => {
  const lines = $('links').value.split(/\s+/).map((s) => s.trim()).filter((s) => /^https?:\/\//i.test(s));
  if (!lines.length) return toast('Paste at least one link');
  const btn = $('resolve');
  btn.disabled = true;
  const log = $('resolve-log');
  log.innerHTML = '';
  const keep = [];
  for (const [idx, url] of lines.entries()) {
    const li = document.createElement('li');
    li.innerHTML = `<span class="wait">…</span><div><div>Resolving</div><div class="u">${esc(url)}</div></div>`;
    log.append(li);
    try {
      const meta = await api('/api/resolve', { method: 'POST', body: { url } });
      if (meta.partial) {
        keep.push(url);
        if (isSoundCloudShortLink(url, meta)) {
          li.innerHTML = `<span class="err">✕</span><div><div class="err">${esc(meta.message)}</div><div class="u">${esc(url)}</div></div>`;
          continue;
        }
        openManual({ ...meta, url });
        li.innerHTML = `<span class="wait">✎</span><div><div>Needs a few details — fill in the form below</div><div class="u">${esc(url)}</div></div>`;
        // One form at a time: the remaining links stay in the box for the next press.
        keep.push(...lines.slice(idx + 1));
        break;
      }
      const { track } = await api('/api/admin/tracks', { method: 'POST', body: meta });
      state.order.push({ track, segment_note: '' });
      renderOrder(); setDirty();
      fillYouTubeTimes();
      li.innerHTML = `${track.art_url ? `<img src="${esc(track.art_url)}" alt="">` : ''}<div><div><span class="ok">✓</span> ${esc(track.title)} — ${esc(track.artist || '')} <span class="muted">${fmtDur(track.duration_s)}</span></div><div class="u">${esc(url)}</div></div>`;
    } catch (err) {
      keep.push(url);
      li.innerHTML = `<span class="err">✕</span><div><div class="err">${esc(err.message)}</div><div class="u">${esc(url)}</div></div>`;
    }
  }
  $('links').value = keep.join('\n');
  btn.disabled = false;
});

// The resolver hands back the short link itself as play_url, but it can't be played or stored.
function isSoundCloudShortLink(url, meta) {
  const host = (u) => { try { return new URL(u).hostname.toLowerCase(); } catch { return ''; } };
  return host(url) === 'on.soundcloud.com' || host(meta.play_url) === 'on.soundcloud.com';
}

// ---------- add a track by hand ----------
const mForm = $('manual-form');
let manualUrl = null; // the pasted link this form came from, so it can be dropped from the textarea on save

mForm.source.innerHTML = Object.entries(SOURCE_LABELS).map(([k, label]) => `<option value="${k}">${esc(label)}</option>`).join('');

function syncManualFields() {
  const isLink = LINK_SOURCES.includes(mForm.source.value);
  for (const el of mForm.querySelectorAll('[data-for="link"]')) el.hidden = !isLink;
  for (const el of mForm.querySelectorAll('[data-for="nolink"]')) el.hidden = isLink;
}
mForm.source.addEventListener('change', syncManualFields);

function setManualMessage(el, text) {
  el.textContent = text || '';
  el.hidden = !text;
}

function openManual({ source = 'from_my_drive', play_url, private_url, title, artist, duration_s, art_url, message, url } = {}) {
  mForm.reset();
  manualUrl = url || null;
  mForm.source.value = ALL_SOURCES.includes(source) ? source : 'from_my_drive';
  mForm.title.value = title || '';
  mForm.artist.value = artist || '';
  mForm.duration.value = fmtDur(duration_s);
  mForm.play_url.value = play_url || '';
  mForm.private_url.value = private_url || '';
  mForm.art_url.value = art_url || '';
  setManualMessage($('manual-msg'), message);
  setManualMessage($('manual-err'), '');
  syncManualFields();
  mForm.hidden = false;
  mForm.title.focus();
}

function closeManual() {
  mForm.reset();
  manualUrl = null;
  setManualMessage($('manual-msg'), '');
  setManualMessage($('manual-err'), '');
  mForm.hidden = true;
}

$('manual-open').addEventListener('click', () => openManual());
$('manual-cancel').addEventListener('click', closeManual);

mForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = mForm;
  const isLink = LINK_SOURCES.includes(f.source.value);
  const title = f.title.value.trim();
  if (!title) { setManualMessage($('manual-err'), 'Title is required'); return f.title.focus(); }
  const body = {
    title,
    artist: f.artist.value.trim(),
    duration_s: parseDur(f.duration.value),
    source: f.source.value,
    support_url: f.support_url.value.trim(),
    art_url: f.art_url.value.trim(),
    ...(isLink
      ? { play_url: f.play_url.value.trim() }
      : { private_url: f.private_url.value.trim(), source_note: f.source_note.value.trim() }),
  };
  const btn = $('manual-save');
  btn.disabled = true;
  setManualMessage($('manual-err'), '');
  try {
    const { track } = await api('/api/admin/tracks', { method: 'POST', body });
    state.order.push({ track, segment_note: '' });
    renderOrder(); setDirty();
    if (manualUrl) {
      $('links').value = $('links').value.split(/\s+/).filter((u) => u && u !== manualUrl).join('\n');
    }
    closeManual();
    toast(`Added “${track.title}”`);
  } catch (err) {
    setManualMessage($('manual-err'), err.message);
  } finally {
    btn.disabled = false;
  }
});

// ---------- save / publish / delete ----------
async function save(status) {
  const body = Object.fromEntries(new FormData(form));
  if (!body.title.trim()) { form.title.focus(); return toast('Title is required'); }
  if (status) body.status = status;
  else body.status = state.show?.status || 'draft';
  if (body.status === 'published' && !state.order.length) return toast('Add at least one track before publishing');
  if (!body.slug) delete body.slug;
  try {
    const { show } = state.show
      ? await api(`/api/admin/shows/${state.show.id}`, { method: 'PUT', body })
      : await api('/api/admin/shows', { method: 'POST', body });
    await api(`/api/admin/shows/${show.id}/tracks`, {
      method: 'PUT',
      body: { items: state.order.map((o) => ({ track_id: o.track.id, segment_note: o.segment_note })) },
    });
    state.show = show;
    fillForm(show);
    setDirty(false);
    history.replaceState(null, '', `/admin?show=${show.id}`);
    await loadList();
    toast(show.status === 'published' ? 'Saved — live' : 'Saved as draft');
  } catch (err) {
    toast(`Save failed: ${err.message}`);
  }
}
$('save').addEventListener('click', () => save());
$('publish').addEventListener('click', () => save(state.show?.status === 'published' ? 'draft' : 'published'));
$('delete').addEventListener('click', async () => {
  if (!state.show || !confirm(`Delete “${state.show.title}”? Tracks stay in the library.`)) return;
  await api(`/api/admin/shows/${state.show.id}`, { method: 'DELETE' });
  setDirty(false);
  newShow();
  toast('Show deleted');
});

// ---------- boot ----------
const initial = Number(new URLSearchParams(location.search).get('show'));
if (initial) openShow(initial).catch(() => newShow()); else newShow();
