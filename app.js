/* The Enchanted Library — virtual bookshelf
   Data:   books.json (both libraries) + covers/ (slugify(title)-slugify(author).jpg)
   Edits:  everything you change (ratings, thoughts, TBR / Want to Buy, edits, added and
           removed books, uploaded covers) is kept per library. When the site is served by
           server.py it is shared through /api/edits, so every device sees the same shelves;
           localStorage keeps a copy for offline use and for plain static hosting. */

(() => {
  "use strict";

  const STORAGE_KEY = "enchanted-library:v2";
  const LEGACY_KEY = "enchanted-library:v1";
  const LAST_LIBRARY_KEY = "enchanted-library:current";
  const COVERS_DIR = "covers/";
  const SYNC_URL = "api/edits";
  const SYNCED_KEY = "enchanted-library:synced";   // set once this browser's own edits were shared
  const PASSCODE_KEY = "enchanted-library:passcode"; // lets this device save to the shared shelves
const SUPABASE_URL = "https://coizytslggcmguvalbze.supabase.co";
  const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_T6bsZiPBBzGq2DMfM1ZT_g_uNmV5Xde"; // paste your publishable key here
  const sb = window.supabase?.createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY);

  let isEditor = false;
  let currentUserEmail = null;

  async function refreshEditorAccess() {
    isEditor = false;
    currentUserEmail = null;
    if (!sb) { applyEditorMode(); return; }
    try {
      const { data: { session } } = await sb.auth.getSession();
      const email = session?.user?.email?.trim().toLowerCase();
      if (!email) { applyEditorMode(); return; }
      currentUserEmail = email;
      const { data, error } = await sb
        .from("allowed_editors")
        .select("email")
        .ilike("email", email)
        .limit(1);
      isEditor = !error && Array.isArray(data) && data.length > 0;
    } catch {
      isEditor = false;
    }
    applyEditorMode();
  }

  function applyEditorMode() {
    document.body.classList.toggle("is-editor", isEditor);
    const hideForViewers = ["#addBtn", "#removeBtn", "#removeFromScroll", "#submitScroll"];
    for (const sel of hideForViewers) {
      const el = $(sel);
      if (el) el.hidden = !isEditor;
    }
    if (!isEditor && state.removing) setRemoving(false);
    const controls = form?.querySelectorAll("input, textarea, select");
    controls?.forEach((ctrl) => {
      if (ctrl.name === "status") {
        ctrl.disabled = !isEditor;
      } else if (ctrl.type === "file") {
        ctrl.disabled = !isEditor;
      } else {
        ctrl.readOnly = !isEditor;
      }
    });updateAuthButtonLabel();
  }

  async function sendEditorMagicLink(email) {
    if (!sb) return toast("Supabase client isn't loaded.");
    const clean = String(email || "").trim();
    if (!clean) return toast("Enter your editor email first.");
    const { error } = await sb.auth.signInWithOtp({
      email: clean,
      options: { emailRedirectTo: window.location.origin },
    });
    if (error) toast(`Couldn't send link: ${escapeHtml(error.message)}`);
    else toast(`Magic sign-in link sent to <em>${escapeHtml(clean)}</em>.`);
  }

  async function signOutEditor() {
    if (!sb) return;
    await sb.auth.signOut();
    await refreshEditorAccess();
    toast("Signed out of editor mode.");
  }function mapDbRowToBook(row) {
    return {
      id: row.id,
      title: row.title || "",
      author: row.author || "",
      genre: row.genre || "Uncategorized",
      rating: clampRating(row.rating),
      thought: row.review || "",
      cover: row.cover_url || null,
      status: null,
    };
  }

  function mapBookToDbRow(book, shelfId) {
    return {
      id: book.id,
      shelf: shelfId,
      title: book.title,
      author: book.author,
      genre: book.genre,
      rating: book.rating ?? null,
      review: book.thought || null,
      cover_url: book.cover || null,
      updated_by: currentUserEmail || null,
    };
  }

  async function loadBooksFromSupabase() {
    if (!sb || !state.libraries.length) return;
    const { data, error } = await sb.from("books").select("*");
    if (error || !Array.isArray(data) || !data.length) return;

    const byShelf = new Map();
    for (const row of data) {
      const shelfId = row.shelf || state.libraries[0].id;
      if (!byShelf.has(shelfId)) byShelf.set(shelfId, []);
      byShelf.get(shelfId).push(mapDbRowToBook(row));
    }

    for (const lib of state.libraries) {
      if (byShelf.has(lib.id)) {
        lib.books = byShelf.get(lib.id);
      }
    }
  }

  async function upsertBookToSupabase(book, shelfId = state.current) {
    if (!sb || !isEditor || !book) return;
    const { error } = await sb
      .from("books")
      .upsert(mapBookToDbRow(book, shelfId), { onConflict: "id" });
    if (error) {
      console.error(error);
      toast(`Supabase save failed: ${escapeHtml(error.message)}`);
    }
  }

  async function deleteBookFromSupabase(id) {
    if (!sb || !isEditor || !id) return;
    const { error } = await sb.from("books").delete().eq("id", id);
    if (error) {
      console.error(error);
      toast(`Supabase delete failed: ${escapeHtml(error.message)}`);
    }
  }

  function updateAuthButtonLabel() {
    const btn = $("#editorAuthBtn");
    if (!btn) return;
    const label = $(".btn__label", btn) || btn;
    label.textContent = isEditor
      ? `Signed in (${currentUserEmail || "Editor"}) · Sign out`
      : "Editor sign in";
  }
  const STATUS_LABEL = { tbr: "TBR", want: "Want to Buy", reading: "Currently Reading", read: "Read" };

  // Order of genre groups along the shelf; anything else goes last, A–Z.
  const GENRE_ORDER = [
    "Classics", "Literary Fiction", "Contemporary Fiction", "Indian Writing", "East Asian Fiction",
    "Romance", "Fantasy", "Fantasy & Sci-Fi", "Mythology & Epics", "Mystery & Thriller",
    "Children's", "Philosophy & Poetry", "Spirituality & Philosophy", "Nonfiction", "Nonfiction & Memoir",
  ];

  const BINDINGS = [
    "#6b1f24", "#2f4a3a", "#1f3550", "#5a3a1e", "#3b2a4a", "#7a5a2a", "#22302e",
    "#8a3b2a", "#2c2c34", "#4a5a3a", "#7c6a52", "#1d2a3a", "#5e2a3e", "#a08458",
  ];
  const TEXTURES = ["cloth", "leather", "paper", "linen", "gilt"];

  const STAR_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 2.6l2.9 6.1 6.6.8-4.9 4.6 1.3 6.6L12 17.4l-5.9 3.3 1.3-6.6L2.5 9.5l6.6-.8z"/></svg>';

  // ---------- helpers ----------

  const $ = (sel, root = document) => root.querySelector(sel);
  const slugify = (t) => String(t).toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  const reducedMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
  // sound.js (optional): silent unless the visitor has turned sound on
  const sfx = (name, opts) => window.librarySound?.play(name, opts);

  function hash(str) {
    let h = 2166136261;
    for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }
  const rand = (id, salt) => (hash(id + "|" + salt) % 10000) / 10000;

  function escapeHtml(s) {
    return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  }

  function surname(author) {
    const parts = String(author).trim().split(/\s+/);
    return parts.length > 1 && !/^(DK|Amar|The)$/i.test(parts[0]) ? parts[parts.length - 1] : author;
  }

  const clampRating = (v) => {
    const n = Math.round(Number(v) * 2) / 2;
    return Number.isFinite(n) && n > 0 ? Math.min(5, n) : null;
  };
  const starsText = (r) => (r ? "★".repeat(Math.floor(r)) + (r % 1 ? "½" : "") : "");

  // ---------- state & persistence ----------

  const state = {
    libraries: [],
    current: null,
    filter: { type: "all", value: null },   // all | genre | status
    query: "",                              // search box text
    removing: false,
    coverFiles: null,                       // Set of filenames in covers/ (null = listing unavailable)
    edits: loadEdits(),                     // { [libId]: { added: Book[], removed: id[], overrides: {id: partial} } }
  };

  function loadEdits() {
    try {
      const v2 = JSON.parse(localStorage.getItem(STORAGE_KEY));
      if (v2) return v2;
      // carry over books added / removed with the first version of the app
      const v1 = JSON.parse(localStorage.getItem(LEGACY_KEY));
      if (!v1) return {};
      const out = {};
      for (const [lib, e] of Object.entries(v1)) {
        out[lib] = {
          added: (e.added || []).map((b) => ({ ...b, id: `${slugify(b.title)}-${slugify(b.author)}`, status: null, rating: null, thought: "" })),
          removed: e.removed || [],
          overrides: {},
        };
      }
      return out;
    } catch { return {}; }
  }

  function saveEdits() {
    if (sync.on) {                         // the shared copy on the server is the real save
      cacheLocally();
      schedulePush();
      return true;
    }
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state.edits));
      return true;
    } catch (err) {
      console.error(err);
      toast("Couldn't save: browser storage is full. Try a smaller cover image.");
      return false;
    }
  }

  // ---------- sharing changes between devices (server.py) ----------

  const sync = { on: false, version: 0, base: {}, dirty: false, pushing: false, timer: 0, localOnly: false };
  const clone = (o) => JSON.parse(JSON.stringify(o ?? {}));
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

  function cacheLocally() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state.edits)); } catch { /* full: the server still has it */ }
  }

  /** Applies what changed on this device (base → mine) on top of the server's copy (theirs). */
  function mergeEdits(theirs, base, mine) {
    const out = clone(theirs);
    for (const lib of new Set([...Object.keys(base || {}), ...Object.keys(mine || {})])) {
      const b = base?.[lib] || {}, m = mine?.[lib] || {};
      const o = (out[lib] ||= {});
      o.added ||= []; o.removed ||= []; o.overrides ||= {};
      // added books, by id
      const bAdded = new Map((b.added || []).map((x) => [x.id, x]));
      const mAdded = new Map((m.added || []).map((x) => [x.id, x]));
      for (const [id, book] of mAdded) {
        if (same(book, bAdded.get(id))) continue;
        const i = o.added.findIndex((x) => x.id === id);
        if (i === -1) o.added.push(book); else o.added[i] = book;
      }
      for (const id of bAdded.keys()) if (!mAdded.has(id)) o.added = o.added.filter((x) => x.id !== id);
      // removed books
      const bRem = new Set(b.removed || []), mRem = new Set(m.removed || []);
      const rem = new Set(o.removed);
      for (const id of mRem) if (!bRem.has(id)) rem.add(id);
      for (const id of bRem) if (!mRem.has(id)) rem.delete(id);
      o.removed = [...rem];
      // changes to the original books, field by field
      const bo = b.overrides || {}, mo = m.overrides || {};
      for (const id of new Set([...Object.keys(bo), ...Object.keys(mo)])) {
        if (!(id in mo)) { delete o.overrides[id]; continue; }
        const t = (o.overrides[id] ||= {});
        for (const k of new Set([...Object.keys(bo[id] || {}), ...Object.keys(mo[id])])) {
          if (same(mo[id][k], bo[id]?.[k])) continue;
          if (k in mo[id]) t[k] = mo[id][k]; else delete t[k];
        }
      }
    }
    return out;
  }

  /** On start: use the shared copy, folding in anything this browser saved before sharing existed. */
  async function startSync() {
    let store;
    try {
      const r = await fetch(SYNC_URL, { cache: "no-store" });
      if (!r.ok) return;                       // plain static hosting: stay with this browser's copy
      store = await r.json();
    } catch { return; }
    sync.on = true;
    sync.version = store.version;
    sync.base = clone(store.edits);
    if (!localStorage.getItem(SYNCED_KEY) && Object.keys(state.edits).length) {
      state.edits = mergeEdits(store.edits, {}, state.edits);   // first time on this browser
      sync.dirty = true;
      await push();
    } else {
      state.edits = clone(store.edits);
    }
    try { localStorage.setItem(SYNCED_KEY, "1"); } catch {}
    cacheLocally();
  }

  function schedulePush() {
    sync.dirty = true;
    if (sync.localOnly) return;
    clearTimeout(sync.timer);
    sync.timer = setTimeout(push, 250);
  }

  async function push() {
    if (sync.pushing || !sync.dirty) return;
    sync.pushing = true;
    try {
      for (let tries = 0; sync.dirty && tries < 5; tries++) {
        const sending = clone(state.edits);
        sync.dirty = false;
        const r = await fetch(SYNC_URL, {
          method: "PUT",
          headers: { "Content-Type": "application/json", "X-Edit-Key": localStorage.getItem(PASSCODE_KEY) || "" },
          body: JSON.stringify({ base: sync.version, edits: sending }),
        });
        if (r.status === 401) {
          // first save on this device (or a changed passcode): ask once, then try again
          sync.dirty = true;
          const code = prompt("Enter your library passcode to save this change to all your devices.\n(You'll only be asked once on this device.)");
          if (code) { try { localStorage.setItem(PASSCODE_KEY, code.trim()); } catch {} continue; }
          sync.localOnly = true;
          toast("Saved on this device only. Reload the page to enter the passcode and share your changes.");
          break;
        }
        if (r.ok) {
          sync.version = (await r.json()).version;
          sync.base = sending;
        } else if (r.status === 409) {
          // another device saved first: keep both sets of changes
          const store = await r.json();
          state.edits = mergeEdits(store.edits, sync.base, state.edits);
          sync.version = store.version;
          sync.base = clone(store.edits);
          sync.dirty = true;
          cacheLocally();
          refreshView();
        } else {
          sync.dirty = true;
          if (r.status === 413) toast("Couldn't save: that cover image is too large. Try a smaller one.");
          break;
        }
      }
    } catch {
      sync.dirty = true;                       // offline: try again on the next check
    } finally {
      sync.pushing = false;
    }
  }

  /** Picks up changes made on another device: every few seconds, and as soon as the page comes back into view. */
  async function pull() {
    if (!sync.on || document.hidden) return;
    if (sync.dirty) return sync.localOnly ? undefined : push();
    try {
      const r = await fetch(`${SYNC_URL}?since=${sync.version}`, { cache: "no-store" });
      if (!r.ok) return;
      const store = await r.json();
      if (store.unchanged || store.version === sync.version || sync.dirty || sync.pushing) return;
      if (store.version < sync.version) {
        // the shared copy was reset (e.g. the file deleted): put this device's shelves back, don't wipe them
        sync.version = store.version;
        sync.base = clone(store.edits);
        state.edits = mergeEdits(store.edits, {}, state.edits);
        return schedulePush();
      }
      state.edits = mergeEdits(store.edits, sync.base, state.edits);
      sync.version = store.version;
      sync.base = clone(store.edits);
      cacheLocally();
      refreshView();
    } catch { /* offline */ }
  }

  /** Re-draws the shelf with new data. If a book is open, closing it re-draws the shelf anyway. */
  function refreshView() {
    if (state.current && reader.hidden) render({ keepScroll: true });
  }

  function editsFor(libId) {
    const e = (state.edits[libId] ||= {});
    e.added ||= []; e.removed ||= []; e.overrides ||= {};
    return e;
  }

  const library = () => state.libraries.find((l) => l.id === state.current);

  /** All books on the current shelf, with local edits applied. */
  function shelfBooks(lib) {
    const ed = editsFor(lib.id);
    const removed = new Set(ed.removed);
    const base = lib.books
      .filter((b) => !removed.has(b.id))
      .map((b) => ({ ...b, ...(ed.overrides[b.id] || {}) }));
    const added = ed.added.filter((b) => !removed.has(b.id)).map((b) => ({ ...b, added: true }));
    return [...base, ...added];
  }

  /** Saves changes to one book (original books → overrides, added books → in place). */
  function updateBook(id, patch) {
    const ed = editsFor(state.current);
    const added = ed.added.find((b) => b.id === id);
    if (added) Object.assign(added, patch);
    else ed.overrides[id] = { ...(ed.overrides[id] || {}), ...patch };
    const ok = saveEdits();
if (ok) {
  const updated = shelfBooks(library()).find((b) => b.id === id);
  if (updated) upsertBookToSupabase(updated, state.current);
}
return ok;;
  }

  const genreRank = (g) => { const i = GENRE_ORDER.indexOf(g); return i === -1 ? GENRE_ORDER.length : i; };

  function sortBooks(books) {
    return [...books].sort((a, b) =>
      genreRank(a.genre) - genreRank(b.genre) ||
      a.genre.localeCompare(b.genre) ||
      surname(a.author).localeCompare(surname(b.author)) ||
      a.author.localeCompare(b.author) ||
      (a.seriesIndex ?? 99) - (b.seriesIndex ?? 99) ||
      a.title.localeCompare(b.title)
    );
  }

  /** Cover: uploaded / chosen one, the one in books.json, or a covers/ match by title-author. */
  function coverFor(book) {
    if (book.cover) {
      const file = book.cover.startsWith(COVERS_DIR) ? decodeURIComponent(book.cover.slice(COVERS_DIR.length)) : null;
      if (!file || !state.coverFiles || state.coverFiles.has(file)) return book.cover;
    }
    const file = `${slugify(book.title)}-${slugify(book.author)}.jpg`;
    if (state.coverFiles && !state.coverFiles.has(file)) return null;
    return COVERS_DIR + encodeURIComponent(file);
  }

  // ---------- covers/ scan ----------

  async function scanCovers() {
    try {
      const res = await fetch(COVERS_DIR, { cache: "no-store" });
      if (!res.ok) return null;
      const html = await res.text();
      const files = [...html.matchAll(/href="([^"]+?\.(?:jpe?g|png|webp))"/gi)]
        .map((m) => decodeURIComponent(m[1]).split("/").pop());
      return files.length ? new Set(files) : null;
    } catch { return null; }
  }

  // ---------- binding colour from cover art ----------

  const colourCache = new Map();
  const sampler = Object.assign(document.createElement("canvas"), { width: 12, height: 18 });
  const sctx = sampler.getContext("2d", { willReadFrequently: true });

  function sampleColour(src) {
    if (!src) return Promise.resolve(null);
    if (colourCache.has(src)) return colourCache.get(src);
    const p = new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        try {
          sctx.drawImage(img, 0, 0, sampler.width, sampler.height);
          const { data } = sctx.getImageData(0, 0, sampler.width, sampler.height);
          let r = 0, g = 0, b = 0, n = 0;
          for (let i = 0; i < data.length; i += 4) { r += data[i]; g += data[i + 1]; b += data[i + 2]; n++; }
          resolve(toBinding([r / n, g / n, b / n]));
        } catch { resolve(null); }
      };
      img.onerror = () => resolve(null);
      img.src = src;
    });
    colourCache.set(src, p);
    return p;
  }

  function toBinding([r, g, b]) {
    const k = 0.82;
    const c = [r * k, g * k, b * k].map((v) => Math.round(Math.max(12, Math.min(235, v))));
    const lum = (0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]) / 255;
    return { bg: `rgb(${c.join(",")})`, ink: lum > 0.55 ? "#2a1c10" : "#f6ecd8", lum };
  }

  function applyBinding(el, binding) {
    if (!el || !binding) return;
    el.style.setProperty("--c", binding.bg);
    // gilt lettering only on darker bindings; pale ones get ink so titles stay legible
    if (!el.classList.contains("spine--gilt") || binding.lum > 0.42) el.style.setProperty("--t", binding.ink);
  }

  const colourObserver = new IntersectionObserver((entries) => {
    for (const e of entries) {
      if (!e.isIntersecting) continue;
      colourObserver.unobserve(e.target);
      sampleColour(e.target.dataset.cover).then((b) => applyBinding(e.target, b));
    }
  }, { root: document.getElementById("shelfScroller"), rootMargin: "0px 800px" });

  // ---------- rendering ----------

  let currentBooks = [];
  const findBook = (id) => currentBooks.find((b) => b.id === id);

  function matchesFilter(b, f = state.filter) {
    if (f.type === "genre") return b.genre === f.value;
    if (f.type === "status") return b.status === f.value;
    return true;
  }

  // ---------- search ----------

  // lower-case, no accents or punctuation, so "suite francaise" finds "Suite Française"
  const fold = (s) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  function matchesSearch(b, q = state.query) {
    if (!q) return true;
    const hay = fold(`${b.title} ${b.author}`);
    return fold(q).split(" ").every((word) => hay.includes(word));
  }
  const isShown = (b) => matchesFilter(b) && matchesSearch(b);

  function setQuery(q) {
    state.query = q;
    const input = $("#search");
    if (input.value !== q) input.value = q;
    renderShelf();
  }

  function renderTabs() {
    $("#libraryTabs").innerHTML = state.libraries.map((l) => `
      <button class="tab" role="tab" type="button" data-lib="${l.id}" aria-selected="${l.id === state.current}">
        ${escapeHtml(l.name)}
      </button>`).join("");
  }

  function renderHero() {
    const lib = library();
    $("#heading").textContent = lib.heading;
    $("#volumeCount").textContent = `${currentBooks.length} volumes`;
    const SITE = "Sunayana's Library";
    document.title = lib.id === "sunayana" ? SITE : `${lib.name}'s Shelf · ${SITE}`;

    const genreCounts = new Map();
    const statusCounts = { tbr: 0, want: 0, reading: 0, read: 0 };
    for (const b of currentBooks) {
      genreCounts.set(b.genre, (genreCounts.get(b.genre) || 0) + 1);
      if (b.status in statusCounts) statusCounts[b.status]++;
    }
    const genres = [...genreCounts.keys()].sort((a, b) => genreRank(a) - genreRank(b) || a.localeCompare(b));
    if (state.filter.type === "genre" && !genreCounts.has(state.filter.value)) state.filter = { type: "all", value: null };

    const f = state.filter;
    const chip = (type, value, label, n, extra = "") => `
      <button class="chip ${extra}" type="button" data-type="${type}" data-value="${escapeHtml(value ?? "")}"
              aria-pressed="${f.type === type && (type === "all" || f.value === value)}">
        ${escapeHtml(label)}${n == null ? "" : `<span class="chip__n">${n}</span>`}
      </button>`;

    $("#filters").innerHTML =
      chip("all", null, "All") +
      genres.map((g) => chip("genre", g, g, genreCounts.get(g))).join("") +
      `<span class="filters__rule" aria-hidden="true"></span>` +
      chip("status", "tbr", "TBR", statusCounts.tbr, "chip--status chip--tbr") +
      chip("status", "want", "Want to Buy", statusCounts.want, "chip--status chip--want") +
      chip("status", "reading", "Currently Reading", statusCounts.reading, "chip--status chip--reading") +
      chip("status", "read", "Read", statusCounts.read, "chip--status chip--read");

    $("#genreList").innerHTML = genres.map((g) => `<option value="${escapeHtml(g)}">`).join("");
  }

  // Long titles get a taller spine (up to SPINE_MAX_H) rather than tiny or cut-off text;
  // only below SPINE_MIN_FS does the font shrink, and only if even the tallest spine can't hold it.
  const SPINE_MAX_H = 360, SPINE_MIN_FS = 13;
  const spineFit = new Map();   // id + title → { height, fs } measured on the shelf (see fitSpines)

  function spineMetrics(book) {
    const key = book.id;
    const width = Math.round(30 + Math.min(book.title.length, 44) * 0.42 + rand(key, "w") * 12);
    let height = Math.round(212 + rand(key, "h") * 78);
    let fs = Math.min(17, width * 0.4);
    const need = (f) => book.title.length * f * 0.52 + 70;        // rough estimate before measuring
    if (need(fs) > height) {
      fs = Math.max(SPINE_MIN_FS, Math.min(fs, (height - 70) / (book.title.length * 0.52)));
      height = Math.min(SPINE_MAX_H, Math.max(height, Math.ceil(need(fs))));
      if (need(fs) > height) fs = Math.max(10, (height - 70) / (book.title.length * 0.52));
    }
    const fit = spineFit.get(key + "|" + book.title);
    if (fit) ({ height, fs } = fit);
    return {
      width, height, fs,
      texture: TEXTURES[hash(key + "tex") % TEXTURES.length],
      colour: BINDINGS[hash(key + "col") % BINDINGS.length],
    };
  }

  function spineHtml(book, { tag = "button" } = {}) {
    const m = spineMetrics(book);
    const cover = coverFor(book);
    const style = `--w:${m.width}px;--h:${m.height}px;--c:${m.colour};--fs:${m.fs.toFixed(1)}px`;
    const attrs = tag === "button"
      ? `type="button" aria-label="${escapeHtml(book.title)} by ${escapeHtml(book.author)}${book.status ? ` (${STATUS_LABEL[book.status]})` : ""}"`
      : `aria-hidden="true"`;
    return `
      <${tag} class="spine spine--${m.texture}" ${attrs} style="${style}"
              data-id="${escapeHtml(book.id)}" ${book.status ? `data-status="${book.status}"` : ""}
              ${cover ? `data-cover="${escapeHtml(cover)}"` : ""}>
        ${book.status ? `<span class="spine__ribbon" aria-hidden="true"></span>` : ""}
        <span class="spine__remove" aria-hidden="true">×</span>
        <span class="spine__title">${escapeHtml(book.title)}</span>
        <span class="spine__author">${escapeHtml(surname(book.author))}</span>
      </${tag}>`;
  }

  function renderShelf({ keepScroll = false } = {}) {
    const row = $("#shelfRow");
    const scroller = $("#shelfScroller");
    const prev = scroller.scrollLeft;
    const visible = currentBooks.filter(isShown);
    const count = $("#searchCount");
    if (count) count.textContent = !state.query.trim() ? "" : visible.length === 1 ? "1 book" : `${visible.length} books`;

    if (!visible.length) {
      const f = state.filter;
      if (state.query.trim()) {
        const elsewhere = f.type !== "all" && currentBooks.some((b) => matchesSearch(b));
        row.innerHTML = `<p class="shelf__empty">No book matching “${escapeHtml(state.query.trim())}” ${
          f.type === "all" ? "on this shelf." : `in ${escapeHtml(f.type === "status" ? STATUS_LABEL[f.value] : f.value)}.`}${
          elsewhere ? ` <button type="button" class="link" id="searchAll">Search all books</button>` : ""}</p>`;
        $("#searchAll")?.addEventListener("click", () => { state.filter = { type: "all", value: null }; renderHero(); setQuery(state.query); });
        return;
      }
      row.innerHTML = `<p class="shelf__empty">${
        f.type === "status"
          ? `Nothing marked ${STATUS_LABEL[f.value]} yet. Open any book and mark it on its scroll.`
          : "This shelf is waiting for its first book."}</p>`;
      return;
    }

    const groups = new Map();
    for (const b of visible) {
      if (!groups.has(b.genre)) groups.set(b.genre, []);
      groups.get(b.genre).push(b);
    }
    row.innerHTML = [...groups].map(([genre, list]) => `
      <div class="shelf__group" data-genre="${escapeHtml(genre)}">
        <div class="bookend" title="${escapeHtml(genre)}"><span>${escapeHtml(genre)}</span></div>
        ${list.map((b) => spineHtml(b)).join("")}
      </div>`).join("");

    row.querySelectorAll(".spine[data-cover]").forEach((el) => colourObserver.observe(el));
    fitSpines(row);
    scroller.scrollLeft = keepScroll ? prev : 0;
  }

  /** Measures each spine title in its real font; if it is cut off, the spine grows taller
      (up to SPINE_MAX_H), and only past that does the type get smaller. Results are cached
      so the 3D book's spine matches the shelf. */
  let fitScale = null;   // --spine-scale the cache was measured at (phones use smaller spines)
  function fitSpines(root) {
    const scale = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--spine-scale")) || 1;
    if (scale !== fitScale) { spineFit.clear(); fitScale = scale; }
    // tallest a spine may stand on screen: 360px, or less if the space between the filter pills
    // and the shelf plank is smaller (phones scale spines down, so this is in on-screen px)
    const plankH = $(".shelf__plank")?.offsetHeight || 34;
    const room = innerHeight - plankH - ($("#filters")?.getBoundingClientRect().bottom || 0) - 36;
    const maxH = Math.max(200, Math.min(SPINE_MAX_H, room)) / scale;
    // a few passes: grow the spine first, then (only at the height limit) ease the type down
    for (let pass = 0; pass < 4; pass++) {
      let changed = false;
      for (const el of root.querySelectorAll(".spine")) {
        const title = el.querySelector(".spine__title");
        const over = title.scrollHeight - title.clientHeight;
        if (over <= 1) continue;
        const book = currentBooks.find((b) => b.id === el.dataset.id);
        if (!book) continue;
        const m = spineMetrics(book);
        const height = Math.min(Math.max(maxH, m.height), Math.ceil(m.height + (over + 6) / scale));
        let fs = m.fs;
        const stillOver = over - (height - m.height) * scale;
        if (stillOver > 1) fs = Math.max(9, fs * title.clientHeight / (title.clientHeight + stillOver + 6));
        if (height === m.height && fs === m.fs) continue;
        spineFit.set(book.id + "|" + book.title, { height, fs });
        el.style.setProperty("--h", `${height}px`);
        el.style.setProperty("--fs", `${fs.toFixed(1)}px`);
        changed = true;
      }
      if (!changed) break;
    }
  }
  // the first render can happen before the web fonts arrive: measure again once they have
  document.fonts?.ready.then(() => { if (!currentBooks.length) return; spineFit.clear(); renderShelf({ keepScroll: true }); });
  // rotating a phone or resizing across the phone breakpoint changes the spine scale
  let resizeTimer = 0;
  addEventListener("resize", () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      const scale = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--spine-scale")) || 1;
      if (currentBooks.length && scale !== fitScale) renderShelf({ keepScroll: true });
    }, 200);
  });

  function render(opts) {
    currentBooks = sortBooks(shelfBooks(library()));
    renderTabs();
    renderHero();
    renderShelf(opts);
  }

  const spineEl = (id) => document.querySelector(`#shelfRow .spine[data-id="${CSS.escape(id)}"]`);

  // ---------- backgrounds / library switching ----------

  let bgFront = $("#bgA"), bgBack = $("#bgB");
  function setBackground(lib) {
    bgBack.style.backgroundImage = `url("${lib.background}")`;
    bgBack.dataset.theme = lib.theme || "";
    bgBack.classList.add("is-visible");
    bgFront.classList.remove("is-visible");
    [bgFront, bgBack] = [bgBack, bgFront];
  }

  function switchLibrary(id, { initial = false } = {}) {
    if (!initial && id === state.current) return;
    state.current = id;
    state.filter = { type: "all", value: null };
    state.query = "";
    const input = $("#search");
    if (input) input.value = "";
    localStorage.setItem(LAST_LIBRARY_KEY, id);
    document.body.dataset.library = id;
    setBackground(library());
    hideTooltip();
    render();
  }

  // ---------- tooltip ----------

  const tooltip = $("#tooltip");
  function showTooltip(spine) {
    const book = findBook(spine.dataset.id);
    if (!book) return;
    const meta = [book.genre, book.status && STATUS_LABEL[book.status]].filter(Boolean).join(" · ");
    tooltip.innerHTML = `
      <p class="tooltip__title">${escapeHtml(book.title)}</p>
      <p class="tooltip__author">${escapeHtml(book.author)}</p>
      <p class="tooltip__meta">${escapeHtml(meta)}${state.removing ? " · click to remove" : ""}</p>
      ${book.rating ? `<p class="tooltip__meta"><span class="tooltip__stars">${starsText(book.rating)}</span> ${book.rating.toFixed(1)} / 5</p>` : ""}
      ${book.thought ? `<p class="tooltip__thought">“${escapeHtml(book.thought)}”</p>` : ""}`;
    tooltip.hidden = false;
    const r = spine.getBoundingClientRect();
    const t = tooltip.getBoundingClientRect();
    tooltip.style.left = `${Math.max(12, Math.min(innerWidth - t.width - 12, r.left + r.width / 2 - t.width / 2))}px`;
    tooltip.style.top = `${Math.max(12, r.top - t.height - 16)}px`;
    requestAnimationFrame(() => tooltip.classList.add("is-visible"));
  }
  function hideTooltip() {
    tooltip.classList.remove("is-visible");
    tooltip.hidden = true;
  }

  // ---------- toast ----------

  let toastTimer;
  function toast(html, undo) {
    const el = $("#toast");
    el.innerHTML = `<span>${html}</span>` + (undo ? `<button class="link" type="button">Undo</button>` : "");
    el.hidden = false;
    if (undo) $("button", el).onclick = () => { undo(); el.hidden = true; };
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => (el.hidden = true), 5000);
  }

  // ---------- star rating (half steps) ----------

  const starsEl = $("#stars");
  starsEl.innerHTML = Array.from({ length: 5 }, () =>
    `<span class="star">${STAR_SVG}<span class="star__fill">${STAR_SVG}</span></span>`).join("");
  let ratingValue = null;

  function paintStars(v) {
    [...starsEl.children].forEach((s, i) => {
      s.style.setProperty("--fill", `${Math.max(0, Math.min(1, (v || 0) - i)) * 100}%`);
    });
  }
  function setRating(v, { save = true } = {}) {
    ratingValue = clampRating(v);
    paintStars(ratingValue);
    $("#ratingValue").textContent = ratingValue ? `${ratingValue.toFixed(1)} / 5` : "—";
    starsEl.setAttribute("aria-valuenow", ratingValue || 0);
    starsEl.setAttribute("aria-valuetext", ratingValue ? `${ratingValue} out of 5 stars` : "Not rated");
    if (save) { sfx("rate", { value: ratingValue }); autosave(); }
  }
  function ratingFromPointer(e) {
    const stars = [...starsEl.children];
    for (let i = 0; i < stars.length; i++) {
      const r = stars[i].getBoundingClientRect();
      if (e.clientX <= r.right + 1) return i + (e.clientX < r.left + r.width / 2 ? 0.5 : 1);
    }
    return 5;
  }
  starsEl.addEventListener("pointermove", (e) => paintStars(ratingFromPointer(e)));
  starsEl.addEventListener("pointerleave", () => paintStars(ratingValue));
  starsEl.addEventListener("click", (e) => {
    const v = ratingFromPointer(e);
    setRating(v === ratingValue ? null : v);   // clicking the current value clears it
  });
  starsEl.addEventListener("keydown", (e) => {
    const step = { ArrowRight: 0.5, ArrowUp: 0.5, ArrowLeft: -0.5, ArrowDown: -0.5 }[e.key];
    if (step) { e.preventDefault(); setRating(Math.max(0, Math.min(5, (ratingValue || 0) + step))); }
    else if (e.key === "Home") { e.preventDefault(); setRating(null); }
    else if (e.key === "End") { e.preventDefault(); setRating(5); }
  });
  $("#clearRating").addEventListener("click", () => setRating(null));

  // ---------- the reader: pop-out book + parchment scroll ----------

  const reader = $("#reader");
  const form = $("#scrollForm");
  const book3d = $("#book3d");
  const slot = $("#bookSlot");

  const session = {
    mode: null,        // "edit" | "add"
    id: null,          // book on the scroll
    draftCover: null,  // cover picked while adding
    busy: false,
  };

  const RESTING = "translate3d(0px, 0px, 0px) scale(1) rotateY(16deg)";

  function paintFront(book, cover) {
    const front = $("#bookFront");
    front.innerHTML = cover
      ? `<img src="${escapeHtml(cover)}" alt="">`
      : `<div class="book3d__blank"><strong>${escapeHtml(book.title || "Untitled")}</strong><span>${escapeHtml(book.author || "")}</span></div>`;
    const img = $("img", front);
    if (img) img.onerror = () => paintFront(book, null);
  }

  /** Builds the 3D book: cover on the front, a copy of the shelf spine on its side. */
  function paintBook(book, cover, binding) {
    paintFront(book, cover);

    const face = $("#bookSpineFace");
    face.innerHTML = spineHtml(book, { tag: "div" });
    const inner = $(".spine", face);
    const m = spineMetrics(book);
    const bh = slot.getBoundingClientRect().height || 400;
    const scale = bh / m.height;
    const d = Math.max(22, Math.min(70, m.width * scale));
    inner.style.setProperty("--spine-scale", "1");
    inner.style.width = `${d / scale}px`;
    inner.style.transform = `scale(${scale})`;
    book3d.style.setProperty("--d", `${d}px`);

    const setColours = (b) => {
      book3d.style.setProperty("--c", b?.bg || m.colour);
      book3d.style.setProperty("--t", b?.ink || "#f4e9d4");
      applyBinding(inner, b);
    };
    setColours(binding);
    if (!binding && cover) sampleColour(cover).then((b) => b && setColours(b));
  }

  function sizeBook() {
    const r = slot.getBoundingClientRect();
    book3d.style.setProperty("--bw-px", `${r.width}px`);
    book3d.style.setProperty("--bh-px", `${r.height}px`);
    return r;
  }

  /** Transform that lays the 3D book exactly over a spine, spine facing out. */
  function transformFromSpine(spineRect, slotRect) {
    const s = spineRect.height / slotRect.height;
    const dx = spineRect.left + spineRect.width / 2 - (slotRect.left + slotRect.width / 2);
    const dy = spineRect.top + spineRect.height / 2 - (slotRect.top + slotRect.height / 2);
    return `translate3d(${dx}px, ${dy}px, 0px) scale(${s}) rotateY(90deg)`;
  }

  function midTransform(from) {
    // halfway between shelf and resting place, pulled toward the reader
    const m = from.match(/translate3d\(([-\d.]+)px, ([-\d.]+)px/);
    const dx = m ? m[1] * 0.35 : 0;
    const dy = m ? m[2] * 0.35 - 30 : -30;
    return `translate3d(${dx}px, ${dy}px, 160px) scale(1.06) rotateY(45deg)`;
  }

  function animateBook(from, to, { duration = 820, easing = "cubic-bezier(.2,.75,.2,1)", lift = true } = {}) {
    if (reducedMotion()) { book3d.style.transform = to; return Promise.resolve(); }
    const frames = lift
      ? [{ transform: from }, { transform: midTransform(from.includes("rotateY(90deg)") ? from : to), offset: 0.55 }, { transform: to }]
      : [{ transform: from }, { transform: to }];
    const anim = book3d.animate(frames, { duration, easing, fill: "forwards" });
    // never leave the reader stuck if the browser pauses animations (e.g. a background tab)
    const timeout = new Promise((r) => setTimeout(r, duration + 250));
    return Promise.race([anim.finished, timeout]).then(() => { book3d.style.transform = to; anim.cancel(); });
  }

  function fillForm(book) {
    form.reset();
    form.elements.title.value = book.title || "";
    form.elements.author.value = book.author || "";
    form.elements.genre.value = book.genre || "";
    form.elements.thought.value = book.thought || "";
    form.querySelector(`input[name="status"][value="${book.status || ""}"]`).checked = true;
    setRating(book.rating, { save: false });

    const sel = $("#coverSelect");
    const files = state.coverFiles ? [...state.coverFiles].sort() : [];
    sel.innerHTML = `<option value="">or choose a cover</option>` +
      files.map((f) => `<option value="${escapeHtml(COVERS_DIR + encodeURIComponent(f))}">${escapeHtml(f.replace(/\.(jpe?g|png|webp)$/i, ""))}</option>`).join("");
    sel.hidden = !files.length;

    const lib = library();
    const adding = session.mode === "add";
    $("#scrollEyebrow").textContent = adding ? `A new book for ${lib.name}'s shelf` : `From ${lib.name}'s shelf`;
    $("#removeFromScroll").hidden = adding;
    $("#cancelScroll").hidden = !adding;
    $("#submitScroll").textContent = adding ? "Place on shelf" : "Done";
    $("#savedNote").classList.remove("is-on");
  }

  async function openBook(spine) {
    if (session.busy || !reader.hidden) return;
    const book = findBook(spine.dataset.id);
    if (!book) return;
    session.busy = true;
    Object.assign(session, { mode: "edit", id: book.id, draftCover: null });
    hideTooltip();

    fillForm(book);
    reader.hidden = false;
    const slotRect = sizeBook();
    const cover = coverFor(book);
    paintBook(book, cover, await sampleColour(cover));

    const from = transformFromSpine(spine.getBoundingClientRect(), slotRect);
    book3d.style.transform = from;
    spine.classList.add("is-out");
    sfx("bookOut");
    setTimeout(() => sfx("unroll"), 300);   // the scroll unrolls just after the book lifts out
    requestAnimationFrame(() => reader.classList.add("is-open"));
    await animateBook(from, RESTING);
    session.busy = false;
    // on touch screens, focusing a field would pop the keyboard up just to look at a book
    if (matchMedia("(pointer: coarse)").matches) { form.tabIndex = -1; form.focus({ preventScroll: true }); }
    else form.elements.title.focus({ preventScroll: true });
  }

  async function openAdd() {
    if (!isEditor) { toast("Sign in as editor to add books."); return; }
    if (session.busy || !reader.hidden) return;
    setRemoving(false);
    session.busy = true;
    Object.assign(session, { mode: "add", id: null, draftCover: null });
    const preset = {
      genre: state.filter.type === "genre" ? state.filter.value : "",
      status: state.filter.type === "status" ? state.filter.value : null,
    };
    const draft = { id: "new-book", title: "", author: "", rating: null, thought: "", ...preset };

    fillForm(draft);
    reader.hidden = false;
    sizeBook();
    paintBook(draft, null, null);
    const from = `translate3d(0px, 45vh, -200px) scale(0.5) rotateY(90deg)`;
    sfx("appear");
    setTimeout(() => sfx("unroll"), 300);
    book3d.style.transform = from;
    requestAnimationFrame(() => reader.classList.add("is-open"));
    await animateBook(from, RESTING, { lift: false, duration: 700 });
    session.busy = false;
    form.elements.title.focus({ preventScroll: true });
  }

  /** Roll up the scroll and put the book back on the shelf (or let it drop away). */
  async function closeReader({ dropAway = false } = {}) {
    if (reader.hidden || session.busy) return;
    session.busy = true;
    slot.classList.remove("is-lifted");
    clearTimeout(saveTimer);
    reader.classList.add("is-closing");

    // Re-render the shelf behind the reader so the book returns to its (possibly new) place
    render({ keepScroll: true });
    const target = session.id && !dropAway ? spineEl(session.id) : null;
    if (target) {
      target.classList.add("is-out");
      const r = target.getBoundingClientRect();
      const sc = $("#shelfScroller").getBoundingClientRect();
      if (r.right < sc.left || r.left > sc.right) target.scrollIntoView({ inline: "center", block: "nearest" });
    }
    reader.classList.remove("is-open");
    sfx("rollup");
    if (target) {
      setTimeout(() => sfx("bookBack"), 200);
      const back = transformFromSpine(target.getBoundingClientRect(), slot.getBoundingClientRect());
      await animateBook(RESTING, back, { duration: 640, easing: "cubic-bezier(.5,0,.3,1)", lift: false });
    } else {
      sfx("dropAway");
      await animateBook(RESTING, `translate3d(0px, 50vh, -300px) scale(0.6) rotateY(60deg)`, { duration: 460, easing: "ease-in", lift: false });
    }
    reader.hidden = true;
    reader.classList.remove("is-closing");
    target?.classList.remove("is-out");
    Object.assign(session, { mode: null, id: null, draftCover: null, busy: false });
    target?.focus({ preventScroll: true });
    return target;
  }

  // ----- saving from the scroll -----

  let saveTimer;
  function readForm() {
    const fd = new FormData(form);
    return {
      title: String(fd.get("title") || "").trim(),
      author: String(fd.get("author") || "").trim(),
      genre: String(fd.get("genre") || "").trim(),
      thought: String(fd.get("thought") || "").trim().replace(/\s+/g, " "),
      status: fd.get("status") || null,
      rating: ratingValue,
    };
  }

  function patchFromForm() {
    const v = readForm();
    const patch = { thought: v.thought, status: v.status, rating: v.rating };
    // an emptied name / author / genre keeps its previous value
    if (v.title) patch.title = v.title;
    if (v.author) patch.author = v.author;
    if (v.genre) patch.genre = v.genre;
    return patch;
  }

  function saveNow() {
    clearTimeout(saveTimer);
    if (session.mode !== "edit" || !session.id) return;
    const patch = patchFromForm();
    if (updateBook(session.id, patch)) {
      Object.assign(findBook(session.id) || {}, patch);
      flashSaved();
    }
  }

  /** Every change on the scroll is saved as you make it. */
  function autosave() {
    if (!isEditor) return;
    livePreview();
    if (session.mode !== "edit") return;
    clearTimeout(saveTimer);
    saveTimer = setTimeout(saveNow, 300);
  }

  function livePreview() {
    const blank = $("#bookFront .book3d__blank");
    if (!blank) return;
    const v = readForm();
    $("strong", blank).textContent = v.title || "Untitled";
    $("span", blank).textContent = v.author;
  }

  function flashSaved() {
    const n = $("#savedNote");
    n.textContent = "Saved ✓";
    n.classList.add("is-on");
    clearTimeout(flashSaved.t);
    flashSaved.t = setTimeout(() => n.classList.remove("is-on"), 1400);
  }

  async function submitScroll(e) {
    if (!isEditor) { toast("Sign in as editor to add books."); return; }
    e.preventDefault();
    if (session.busy) return;
    if (session.mode === "edit") { saveNow(); return closeReader(); }

    // --- add a new book ---
    const v = readForm();
    for (const [name, label] of [["title", "the book's name"], ["author", "the author"], ["genre", "a genre"]]) {
      if (!v[name]) { form.elements[name].focus(); toast(`Please add ${label}.`); return; }
    }
    const lib = library();
    const ed = editsFor(lib.id);
    const slug = `${slugify(v.title)}-${slugify(v.author)}`;
    const details = { genre: v.genre, status: v.status, rating: v.rating, thought: v.thought, ...(session.draftCover ? { cover: session.draftCover } : {}) };
    let newId;

    if (lib.books.some((b) => b.id === slug) && ed.removed.includes(slug)) {
      // re-adding a book removed from the original list restores it
      ed.removed = ed.removed.filter((x) => x !== slug);
      ed.overrides[slug] = { ...(ed.overrides[slug] || {}), ...details };
      newId = slug;
    } else if (currentBooks.some((b) => b.id === slug || (b.title.toLowerCase() === v.title.toLowerCase() && b.author.toLowerCase() === v.author.toLowerCase()))) {
      toast(`<em>${escapeHtml(v.title)}</em> is already on this shelf`);
      return;
    } else {
      newId = ed.added.some((b) => b.id === slug) ? `${slug}-${Date.now().toString(36)}` : slug;
      ed.added.push({ id: newId, title: v.title, author: v.author, cover: null, ...details });
    }
    if (!saveEdits()) return;
const created = shelfBooks(lib).find((b) => b.id === newId);
if (created) upsertBookToSupabase(created, lib.id);
    // keep the current filter only if the new book shows up under it
    if (!matchesFilter({ genre: v.genre, status: v.status })) state.filter = { type: "all", value: null };
    session.id = newId;
    const placed = await closeReader();   // the book flies to its new place on the shelf
    placed?.classList.add("is-new");
    sfx("place");
    toast(`Placed <em>${escapeHtml(v.title)}</em> in ${escapeHtml(v.genre)}`);
  }

  // ----- cover upload / selection -----

  function downscale(file, maxW = 360, maxH = 540) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        const k = Math.min(1, maxW / img.width, maxH / img.height);
        const c = Object.assign(document.createElement("canvas"), { width: Math.round(img.width * k), height: Math.round(img.height * k) });
        c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(url);
        resolve(c.toDataURL("image/jpeg", 0.82));
      };
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("That file isn't an image the browser can read.")); };
      img.src = url;
    });
  }

  async function useCover(src) {
    if (!isEditor) return;
    if (!src) return;
    if (session.mode === "edit") {
      if (!updateBook(session.id, { cover: src })) return;
      const b = findBook(session.id);
      if (b) b.cover = src;
      flashSaved();
    } else {
      session.draftCover = src;
    }
    paintFront(readForm(), src);
    const binding = await sampleColour(src);
    if (binding) {
      book3d.style.setProperty("--c", binding.bg);
      book3d.style.setProperty("--t", binding.ink);
      applyBinding($("#bookSpineFace .spine"), binding);
    }
  }

  // ---------- remove ----------

  function removeBook(id, { animate = true } = {}) {
    if (!isEditor) { toast("Sign in as editor to remove books."); return; }
    const lib = library();
    const ed = editsFor(lib.id);
    const book = findBook(id);
    if (!book) return;

    const addedIdx = ed.added.findIndex((b) => b.id === id);
    const addedCopy = addedIdx >= 0 ? ed.added[addedIdx] : null;
    if (addedCopy) ed.added.splice(addedIdx, 1);
    else ed.removed.push(id);
    saveEdits();
    deleteBookFromSupabase(id);
    hideTooltip();
    sfx("remove");

    const spine = animate ? spineEl(id) : null;
    if (spine) { spine.classList.add("is-leaving"); setTimeout(() => render({ keepScroll: true }), 560); }
    else render({ keepScroll: true });

    toast(`Removed <em>${escapeHtml(book.title)}</em>`, () => {
      if (addedCopy) ed.added.splice(addedIdx, 0, addedCopy);
      else ed.removed = ed.removed.filter((x) => x !== id);
      saveEdits();
      render({ keepScroll: true });
      sfx("place");
    });
  }

  function setRemoving(on) {
    if (!isEditor && on) { toast("Sign in as editor to remove books."); return; }
    state.removing = on;
    document.body.classList.toggle("is-removing", on);
    $("#removeBtn").setAttribute("aria-pressed", String(on));
    $("#removeBtn .btn__label").textContent = on ? "Done removing" : "Remove books";
    $("#removeHint").hidden = !on;
  }

  // ---------- events ----------

  function bindEvents() {
    $("#libraryTabs").addEventListener("click", (e) => {
      const tab = e.target.closest(".tab");
      if (tab) switchLibrary(tab.dataset.lib);
    });

    $("#filters").addEventListener("click", (e) => {
      const chip = e.target.closest(".chip");
      if (!chip) return;
      state.filter = { type: chip.dataset.type, value: chip.dataset.value || null };
      renderHero();
      renderShelf();
    });

    const row = $("#shelfRow");
    row.addEventListener("click", (e) => {
      const spine = e.target.closest(".spine");
      if (!spine) return;
      if (state.removing) removeBook(spine.dataset.id);
      else openBook(spine);
    });
    // hover cards are for mouse and pen; on touch a tap opens the book straight away
    row.addEventListener("pointerover", (e) => { if (e.pointerType === "touch") return; const s = e.target.closest(".spine"); if (s) showTooltip(s); });
    row.addEventListener("pointerout", (e) => {
      if (e.target.closest(".spine") && !e.relatedTarget?.closest?.(".spine")) hideTooltip();
    });
    row.addEventListener("focusin", (e) => { const s = e.target.closest(".spine"); if (s) showTooltip(s); });
    row.addEventListener("focusout", hideTooltip);

    const scroller = $("#shelfScroller");
    scroller.addEventListener("wheel", (e) => {
      if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) { scroller.scrollLeft += e.deltaY; e.preventDefault(); }
    }, { passive: false });
    scroller.addEventListener("scroll", hideTooltip, { passive: true });

    // On touch screens a tap lifts the resting book (and a second tap settles it back)
    slot.addEventListener("click", () => {
      if (matchMedia("(hover: none)").matches && reader.classList.contains("is-open")) slot.classList.toggle("is-lifted");
    });

    // Click outside the book and scroll, or press Esc, to put the book back
    reader.addEventListener("pointerdown", (e) => {
      if (!e.target.closest(".parchment") && !e.target.closest(".book3d")) {
        if (session.mode === "edit") saveNow();
        closeReader();
      }
    });
    // search: filters live; Enter opens the first match; Esc clears; "/" jumps to the box
    const search = $("#search");
    search.addEventListener("input", () => setQuery(search.value));
    search.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        $("#shelfRow .spine")?.click();
      } else if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        if (search.value) setQuery(""); else search.blur();
      }
    });
    document.addEventListener("keydown", (e) => {
      if (e.key !== "/" || !reader.hidden || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.target.closest?.("input, textarea, select, [contenteditable]")) return;
      e.preventDefault();
      search.focus();
      search.select();
    });

    document.addEventListener("keydown", (e) => {
      if (e.key !== "Escape") return;
      if (!reader.hidden) {
        e.preventDefault();
        if (session.mode === "edit") saveNow();
        closeReader();
      } else if (state.removing) setRemoving(false);
    });

    form.addEventListener("input", (e) => { if (e.target.type !== "file" && e.target.id !== "coverSelect") autosave(); });
    form.addEventListener("change", (e) => { if (e.target.name === "status") sfx("tag", { tag: e.target.value || null }); });
    form.addEventListener("submit", submitScroll);
    $("#cancelScroll").addEventListener("click", () => closeReader());
    $("#closeScroll").addEventListener("click", () => {
      if (session.mode === "edit") saveNow();
      closeReader();
    });
    $("#removeFromScroll").addEventListener("click", async () => {
      const id = session.id;
      await closeReader({ dropAway: true });
      removeBook(id, { animate: false });
    });

    $("#coverUpload").addEventListener("change", async (e) => {
      const file = e.target.files[0];
      e.target.value = "";
      if (!file) return;
      try { await useCover(await downscale(file)); }
      catch (err) { toast(escapeHtml(err.message)); }
    });
    $("#coverSelect").addEventListener("change", (e) => useCover(e.target.value));

    $("#addBtn").addEventListener("click", openAdd);
    $("#removeBtn").addEventListener("click", () => setRemoving(!state.removing));
    $("#doneRemoving").addEventListener("click", () => setRemoving(false));
$("#editorAuthBtn")?.addEventListener("click", async () => {
  if (isEditor) {
    await signOutEditor();
  } else {
    const email = prompt("Enter your editor email for a magic sign-in link:");
    if (email) await sendEditorMagicLink(email);
  }
});
    addEventListener("resize", () => { if (!reader.hidden) sizeBook(); });
  }

  // ---------- boot ----------

  async function init() {
    const [data, coverFiles] = await Promise.all([
      fetch("books.json", { cache: "no-store" }).then((r) => {
        if (!r.ok) throw new Error(`books.json ${r.status}`);
        return r.json();
      }),
      scanCovers(),
    ]);
    state.libraries = data.libraries;
    state.coverFiles = coverFiles;
    await loadBooksFromSupabase();
      await refreshEditorAccess();
    sb?.auth.onAuthStateChange(() => { refreshEditorAccess(); });
    

    // ?library=swapnil opens a specific library; otherwise reopen the last one viewed
    const wanted = new URLSearchParams(location.search).get("library") || localStorage.getItem(LAST_LIBRARY_KEY);
    const first = state.libraries.some((l) => l.id === wanted) ? wanted : state.libraries[0].id;

    bindEvents();
    switchLibrary(first, { initial: true });
  }

  init().catch((err) => {
    console.error(err);
    $("#shelfRow").innerHTML = `<p class="shelf__empty">Couldn't open the library (${escapeHtml(err.message)}). Serve this folder over http, e.g. <code>python3 -m http.server</code>.</p>`;
  });
})();
