// "Simpanan bersama" untuk moodboard interaktif.
// Tiap simpanan = 1 dokumen di koleksi Firestore "moodboard", jadi kalian berdua
// bisa melihat, membuka, memperbarui, dan menghapusnya dari perangkat mana saja.
import { createStore, isCloud } from "./store.js?v=20261126";

const COL = "moodboard";
const CUR_KEY = "vf-moodboard-cur"; // simpanan yang sedang dibuka di perangkat ini
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const nameOf = (email) => {
  const e = String(email || "").toLowerCase();
  if (!e || e === "mode-lokal") return "kamu";
  if (e.startsWith("vadit")) return "Vaditya";
  if (e.startsWith("fatih") || e.includes("firda")) return "Firda";
  return e.split("@")[0];
};
const when = (iso) => {
  if (!iso) return "";
  const d = new Date(iso); if (isNaN(d)) return "";
  return d.toLocaleDateString("id-ID", { day: "numeric", month: "short" }) + " " + d.toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" }).replace(".", ":");
};
const DOT_KEYS = ["teal", "ivory", "hijau", "dusty", "blush", "gold"];
const dotsOf = (st) => DOT_KEYS.map((k) => (st && st.palette && st.palette[k]) || "#ddd");
const parse = (doc) => { try { return JSON.parse(doc.data); } catch { return null; } };
const say = (m) => (window.MB ? window.MB.say(m) : console.log(m));

let store, me = null, saves = [], unsub = null, armed = null, armT = 0, pendingOpen = new URLSearchParams(location.search).get("buka");
let cur = (() => { try { return JSON.parse(localStorage.getItem(CUR_KEY) || "null"); } catch { return null; } })();
const setCur = (c) => { cur = c; try { c ? localStorage.setItem(CUR_KEY, JSON.stringify(c)) : localStorage.removeItem(CUR_KEY); } catch {} renderCur(); renderList(); };
const snapshot = () => JSON.stringify(window.MB.get());
const isDirty = () => !!cur && snapshot() !== cur.base;

function renderCur() {
  const box = $("curSave");
  if (!cur || !me) { box.hidden = true; return; }
  const doc = saves.find((d) => d.id === cur.id);
  if (!doc && saves.loaded) {
    // simpanan sudah dihapus (oleh salah satu dari kalian)
    box.hidden = false;
    box.innerHTML = `Simpanan <b>${esc(cur.nama)}</b> sudah dihapus. Tampilan sekarang belum tersimpan, simpan sebagai simpanan baru kalau mau disimpan.<div class="actions"><button class="btn ghost" type="button" data-mb="close">Tutup</button></div>`;
    return;
  }
  const dirty = isDirty();
  const newer = doc && doc.updatedAt && cur.at && doc.updatedAt > cur.at && doc.updatedBy !== me.email;
  box.hidden = false;
  box.innerHTML = `Sedang membuka: <b>${esc(cur.nama)}</b><br>` +
    (newer ? `<span class="dirty">${esc(nameOf(doc.updatedBy))} baru memperbarui simpanan ini (${esc(when(doc.updatedAt))}).</span>`
      : dirty ? `<span class="dirty">Ada perubahan yang belum disimpan.</span>` : `<span class="ok">Semua perubahan sudah tersimpan.</span>`) +
    `<div class="actions">` +
    (doc && dirty ? `<button class="btn" type="button" data-mb="update">Simpan ke "${esc(cur.nama)}"</button>` : "") +
    (newer ? `<button class="btn ghost" type="button" data-mb="reload">Muat versi terbaru</button>` : "") +
    `<button class="btn ghost" type="button" data-mb="close">Tutup</button></div>`;
}

function renderList() {
  const ul = $("saveList");
  if (!me) return;
  const list = [...saves].sort((a, b) => String(b.updatedAt || "").localeCompare(String(a.updatedAt || "")));
  ul.innerHTML = list.length ? list.map((d) => {
    const st = parse(d);
    const by = d.dibuatOleh && d.updatedBy && d.dibuatOleh !== d.updatedBy ? `dibuat ${esc(nameOf(d.dibuatOleh))}, diubah ${esc(nameOf(d.updatedBy))}` : `oleh ${esc(nameOf(d.updatedBy || d.dibuatOleh))}`;
    return `<li class="${cur && cur.id === d.id ? "open" : ""}"><span class="pd" aria-hidden="true">${dotsOf(st).map((c) => `<i style="background:${esc(c)}"></i>`).join("")}</span>
      <div style="min-width:0"><b title="${esc(d.nama)}">${esc(d.nama)}</b><small>${by} · ${esc(when(d.updatedAt))}</small></div>
      <div class="act"><button type="button" data-mb="open" data-id="${esc(d.id)}">${cur && cur.id === d.id ? "Buka ulang" : "Buka"}</button><button type="button" class="ghost ${armed === d.id ? "armed" : ""}" data-mb="del" data-id="${esc(d.id)}">${armed === d.id ? "Yakin?" : "Hapus"}</button></div></li>`;
  }).join("") : `<li class="empty">Belum ada simpanan. Atur warnanya dulu, beri nama, lalu klik "Simpan baru".</li>`;
  $("saveSub").textContent = isCloud
    ? `${list.length} simpanan. Tersimpan online, jadi kalian berdua melihat daftar yang sama.`
    : `${list.length} simpanan. Mode Lokal: simpanan hanya ada di browser ini.`;
}

async function saveNew(nama) {
  const st = window.MB.get();
  const now = new Date().toISOString();
  try {
    const id = await store.put(COL, { nama, data: JSON.stringify(st), palet: dotsOf(st), dibuat: now, dibuatOleh: me.email });
    setCur({ id, nama, base: JSON.stringify(st), at: new Date().toISOString() });
    say(`Tersimpan sebagai "${nama}"`);
    return true;
  } catch (e) { console.error(e); say("Gagal menyimpan: " + (e.code || e.message)); return false; }
}
async function update() {
  const doc = saves.find((d) => d.id === cur.id); if (!doc) return;
  const st = window.MB.get();
  try {
    await store.put(COL, { id: doc.id, nama: doc.nama, data: JSON.stringify(st), palet: dotsOf(st), dibuat: doc.dibuat || "", dibuatOleh: doc.dibuatOleh || me.email });
    setCur({ ...cur, base: JSON.stringify(st), at: new Date().toISOString() });
    say(`"${doc.nama}" diperbarui`);
  } catch (e) { console.error(e); say("Gagal menyimpan: " + (e.code || e.message)); }
}
function openSave(id) {
  const doc = saves.find((d) => d.id === id); if (!doc) { say("Simpanan tidak ditemukan"); return; }
  const st = parse(doc); if (!st) { say("Data simpanan rusak"); return; }
  if (isDirty() && cur.id !== id && !confirmLeave(doc.nama)) return;
  window.MB.load(st);
  setCur({ id, nama: doc.nama, base: snapshot(), at: doc.updatedAt || new Date().toISOString() });
  say(`Membuka "${doc.nama}"`);
}
// Tanpa dialog bawaan browser: klik kedua dalam 4 detik = setuju.
let leaveArm = null;
function confirmLeave(nama) {
  if (leaveArm && leaveArm.nama === nama && Date.now() - leaveArm.t < 4000) { leaveArm = null; return true; }
  leaveArm = { nama, t: Date.now() };
  say(`Perubahan di "${cur.nama}" belum disimpan. Klik Buka sekali lagi untuk tetap membuka.`);
  return false;
}
async function del(id) {
  if (armed !== id || Date.now() - armT > 4000) { armed = id; armT = Date.now(); renderList(); setTimeout(() => { if (armed === id) { armed = null; renderList(); } }, 4000); return; }
  armed = null;
  const doc = saves.find((d) => d.id === id);
  try { await store.remove(COL, id); say(`"${doc ? doc.nama : "Simpanan"}" dihapus`); if (cur && cur.id === id) setCur(null); }
  catch (e) { console.error(e); say("Gagal menghapus: " + (e.code || e.message)); }
}

function bind() {
  $("saveForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const inp = $("saveName"); const nama = inp.value.trim().slice(0, 60);
    if (!nama) { inp.focus(); say("Isi nama simpanannya dulu"); return; }
    if (await saveNew(nama)) inp.value = "";
  });
  $("saveBox").addEventListener("click", (e) => {
    const b = e.target.closest("[data-mb]"); if (!b) return;
    const a = b.dataset.mb;
    if (a === "open") openSave(b.dataset.id);
    else if (a === "del") del(b.dataset.id);
    else if (a === "update") update();
    else if (a === "reload") { const id = cur.id; cur.base = snapshot(); openSave(id); }
    else if (a === "close") setCur(null);
  });
  let t; window.addEventListener("mb-change", () => { clearTimeout(t); t = setTimeout(renderCur, 150); });
  $("mbLogin").addEventListener("submit", async (e) => {
    e.preventDefault(); $("mbErr").textContent = "";
    try { await store.signIn($("mbEmail").value.trim(), $("mbPass").value); }
    catch (err) { $("mbErr").textContent = "Gagal masuk: " + (err.code || err.message).replace("auth/", ""); }
  });
}

async function start() {
  bind();
  try { store = await createStore(); }
  catch (e) { console.error(e); $("saveSub").textContent = "Tidak bisa tersambung ke database. Coba muat ulang halaman."; return; }
  store.onAuth((u) => {
    me = u || null;
    if (unsub) { unsub(); unsub = null; }
    if (!me) {
      $("saveArea").hidden = true; $("curSave").hidden = true; $("mbLogin").hidden = false;
      $("saveSub").textContent = "Masuk dulu (akun yang sama dengan planner) supaya bisa menyimpan dan melihat simpanan berdua.";
      $("whoMb").textContent = ""; return;
    }
    $("mbLogin").hidden = true; $("saveArea").hidden = false;
    $("whoMb").textContent = me.local ? "Mode lokal" : "Masuk sebagai " + nameOf(me.email);
    saves = []; saves.loaded = false;
    unsub = store.subscribe(COL, (arr) => {
      saves = arr; saves.loaded = true;
      if (pendingOpen) { const id = pendingOpen; pendingOpen = null; if (arr.some((d) => d.id === id)) { leaveArm = null; if (cur) cur.base = snapshot(); openSave(id); } history.replaceState(null, "", location.pathname + location.hash); }
      renderList(); renderCur();
    }, (err) => { $("saveSub").textContent = err.code === "permission-denied" ? "Akses ditolak. Pastikan login dengan email yang diizinkan." : "Gagal memuat simpanan: " + (err.code || err.message); });
  });
}
if (window.MB) start(); else window.addEventListener("mb-ready", start, { once: true });
