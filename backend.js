// Chicken Roll Ratings: connects the app to Supabase (database, sign-in, photos).
// The app was first built as a claude.ai artifact, so this file provides the same
// small window.claude interface it expects (db, user, assets, downloads).
(function () {
  "use strict";
  const SUPABASE_URL = "https://tcsudsvikirbjhnmakxj.supabase.co";
  // The publishable key is meant to be public. Access is controlled by the
  // row-level security rules in supabase/setup.sql.
  const SUPABASE_KEY = "sb_publishable_M2kYiZk-zj9LQRy2wm-HPg_msiX8YX9";
  const BUCKET = "photos";

  const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
  });
  window.PHOTO_BASE = SUPABASE_URL + "/storage/v1/object/public/" + BUCKET + "/";

  // ---------- Session ----------
  let session = null, inited = false, recovering = false, busy = false;
  const ready = sb.auth.getSession().then(r => { session = r.data.session; inited = true; }, () => { inited = true; });
  sb.auth.onAuthStateChange((ev, s) => {
    const was = session && session.user.id;
    session = s;
    if (ev === "PASSWORD_RECOVERY") { recovering = true; setTimeout(() => openAuth("reset"), 0); return; }
    const now = s && s.user.id;
    // Signing in or out: reload so every part of the app starts fresh as that person.
    if (inited && !recovering && !busy && was !== now) setTimeout(() => location.reload(), 50);
  });
  const uidNow = () => (session ? session.user.id : null);

  const errOf = (e, fallback) => {
    const m = (e && (e.message || e.error_description)) || "";
    if (e && e.code === "23514") return { code: "quota_exceeded", message: "That's too much to save in one go." };
    if (e && e.code === "42501" || /row-level security/i.test(m)) return { code: "not_allowed", message: "You can only change your own posts." };
    if (/jwt|not authenticated/i.test(m)) return { code: "no_user", message: "Please sign in again." };
    return { code: fallback || "failed", message: m || "Something went wrong." };
  };

  // ---------- Database ----------
  const subs = {};
  function sub(coll) {
    if (subs[coll]) return subs[coll];
    const s = subs[coll] = { rows: {}, loaded: false, cbs: [] };
    s.emit = () => {
      const docs = Object.entries(s.rows).map(([id, items]) => ({ id, data: () => ({ items }) }));
      s.cbs.forEach(([cb]) => { try { cb({ metadata: { fromCache: false }, docs }); } catch (e) { console.error(e); } });
    };
    s.load = async () => {
      const out = {};
      for (let from = 0; ; from += 1000) {
        const { data, error } = await sb.from("docs").select("uid,items").eq("coll", coll).range(from, from + 999);
        if (error) { if (!s.loaded) s.cbs.forEach(([, e]) => e && e(errOf(error))); return; }
        data.forEach(r => { out[r.uid] = r.items; });
        if (data.length < 1000) break;
      }
      s.rows = out; s.loaded = true; s.emit();
    };
    let joined = false;
    sb.channel("docs-" + coll)
      .on("postgres_changes", { event: "*", schema: "public", table: "docs", filter: "coll=eq." + coll }, p => {
        if (p.eventType === "DELETE") { s.load(); return; }
        if (p.new && typeof p.new.uid === "string") { s.rows[p.new.uid] = p.new.items || {}; s.emit(); }
      })
      .subscribe(status => {
        // Catch up on anything missed while the live connection was down.
        if (status === "SUBSCRIBED") { if (joined) s.load(); joined = true; }
      });
    s.load();
    return s;
  }
  let lastLoad = Date.now();
  const refreshAll = () => { lastLoad = Date.now(); Object.values(subs).forEach(s => s.load()); };
  document.addEventListener("visibilitychange", () => { if (!document.hidden && Date.now() - lastLoad > 15000) refreshAll(); });
  setInterval(() => { if (!document.hidden) refreshAll(); }, 120000);

  const db = {
    collection(coll) {
      return {
        onSnapshot(cb, err) { const s = sub(coll); s.cbs.push([cb, err]); if (s.loaded) s.emit(); return () => {}; },
        doc(uid) {
          return {
            async set(data) {
              await ready;
              if (!uidNow()) throw { code: "no_user", message: "Sign in first." };
              const items = (data && data.items) || {};
              const { error } = await sb.from("docs").upsert({ coll, uid, items });
              if (error) throw errOf(error);
              const s = sub(coll); s.rows[uid] = items; s.emit();
            }
          };
        }
      };
    }
  };

  // ---------- People ----------
  const nameCache = {};
  const user = {
    async id() { await ready; return uidNow(); },
    async me() {
      await ready; if (!session) return null;
      const { data } = await sb.from("profiles").select("name").eq("id", session.user.id).maybeSingle();
      return { name: (data && data.name) || (session.user.user_metadata && session.user.user_metadata.name) || "" };
    },
    async isOwner() {
      await ready; if (!session) return false;
      const { data, error } = await sb.rpc("is_admin");
      return !error && data === true;
    },
    async profiles(ids) {
      await ready;
      const me = uidNow(), out = {};
      const need = [...new Set(ids)].filter(id => typeof id === "string" && !(id in nameCache));
      for (let i = 0; i < need.length; i += 100) {
        const { data, error } = await sb.from("profiles").select("id,name").in("id", need.slice(i, i + 100));
        if (error) break;
        (data || []).forEach(p => { nameCache[p.id] = p.name; });
      }
      ids.forEach(id => { out[id] = { name: nameCache[id] || "", isMe: id === me }; });
      return out;
    }
  };

  // ---------- Photos ----------
  const hex32 = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, "0")).join("");
  const assets = {
    async upload(blob) {
      await ready;
      if (!uidNow()) throw { code: "no_user", message: "Sign in first." };
      const id = hex32();
      const { error } = await sb.storage.from(BUCKET).upload(id, blob, {
        contentType: blob.type || "image/jpeg", cacheControl: "31536000", upsert: false
      });
      if (error) throw errOf(error, /size|exceed|quota|large/i.test(error.message || "") ? "quota_or_state" : "upload_failed");
      return { id };
    },
    async delete(id) {
      const { data, error } = await sb.storage.from(BUCKET).remove([id]);
      if (error) throw errOf(error);
      return { deleted: !!(data && data.length) };
    },
    async list() {
      const all = [];
      for (let offset = 0; ; offset += 1000) {
        const { data, error } = await sb.storage.from(BUCKET).list("", { limit: 1000, offset, sortBy: { column: "created_at", order: "asc" } });
        if (error) throw errOf(error);
        all.push(...data);
        if (data.length < 1000) break;
      }
      const list = all.filter(o => o.id).map(o => ({
        id: o.name, createdAt: o.created_at,
        sizeBytes: (o.metadata && o.metadata.size) || 0,
        contentType: (o.metadata && o.metadata.mimetype) || "image/jpeg"
      }));
      // Supabase's free plan includes 1 GB of file storage.
      return { assets: list, usage: { files: list.length, bytes: list.reduce((a, x) => a + x.sizeBytes, 0), maxBytes: 1073741824 } };
    }
  };

  // ---------- Saving files (roll cards) ----------
  const downloads = {
    async save({ filename, data }) {
      try {
        const f = new File([data], filename, { type: data.type || "image/png" });
        if (navigator.canShare && navigator.canShare({ files: [f] }) && /iPhone|iPad|Android/i.test(navigator.userAgent)) {
          await navigator.share({ files: [f] }); return { ok: true };
        }
      } catch (e) { if (e && e.name === "AbortError") return { ok: false }; }
      const a = document.createElement("a");
      a.href = URL.createObjectURL(data); a.download = filename;
      document.body.append(a); a.click();
      setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
      return { ok: true };
    }
  };

  const caps = { db, user, assets, downloads };
  window.claude = { use: name => Promise.resolve(caps[name] || null) };

  // ---------- Sign-in screen ----------
  const $ = id => document.getElementById(id);
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  let mode = "in";
  function dialog() {
    let d = $("authdlg");
    if (d) return d;
    d = document.createElement("div");
    d.className = "modal"; d.id = "authdlg"; d.hidden = true;
    d.setAttribute("role", "dialog"); d.setAttribute("aria-modal", "true"); d.setAttribute("aria-labelledby", "authh");
    d.innerHTML = `<div class="mbox authbox"><button type="button" class="x" id="authx" aria-label="Close">×</button>
      <h2 id="authh">Sign in</h2><p class="meta" id="authsub"></p>
      <div class="mode" role="group" aria-label="Sign in or create an account" id="authmode">
        <button type="button" data-m="in" aria-pressed="true">Sign in</button><button type="button" data-m="up" aria-pressed="false">Create account</button></div>
      <form id="authform" novalidate>
        <div class="f" id="authnamef"><label for="authname">Your name</label><input id="authname" type="text" maxlength="40" autocomplete="nickname" placeholder="What friends will see"></div>
        <div class="f" id="authemailf"><label for="authemail">Email</label><input id="authemail" type="email" autocomplete="email" inputmode="email"></div>
        <div class="f" id="authpassf"><label for="authpass">Password</label><input id="authpass" type="password" minlength="8" autocomplete="current-password"></div>
        <div class="btns"><button class="go" type="submit" id="authgo">Sign in</button><button type="button" class="linkbtn" id="authforgot">Forgot password?</button></div>
        <p class="msg" id="authmsg" role="status"></p>
        <p class="meta authfine">Your email is only used to sign you in. Other people see your name, never your email.</p>
      </form></div>`;
    document.body.append(d);
    $("authx").onclick = closeAuth;
    d.addEventListener("click", e => { if (e.target === d) closeAuth(); });
    d.addEventListener("keydown", e => { if (e.key === "Escape") closeAuth(); });
    $("authmode").addEventListener("click", e => { const b = e.target.closest("[data-m]"); if (b) setMode(b.dataset.m); });
    $("authforgot").onclick = () => setMode("forgot");
    $("authform").addEventListener("submit", submit);
    return d;
  }
  function setMode(m) {
    mode = m; dialog();
    const show = (id, on) => { $(id).hidden = !on; };
    const T = { in: ["Sign in", "Welcome back. Sign in to rate rolls, chat and add friends.", "Sign in"],
      up: ["Create account", "Pick the name your friends will see. You can rate a roll straight after.", "Create account"],
      forgot: ["Reset password", "We'll email you a link to set a new password.", "Send reset link"],
      reset: ["Set a new password", "Choose a new password for your account.", "Save password"],
      name: ["Choose your name", "This is what friends will see next to your reviews.", "Save"] }[m];
    $("authh").textContent = T[0]; $("authsub").textContent = T[1]; $("authgo").textContent = T[2];
    $("authmode").hidden = !(m === "in" || m === "up");
    $("authmode").querySelectorAll("button").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.m === m)));
    show("authnamef", m === "up" || m === "name");
    show("authemailf", m === "in" || m === "up" || m === "forgot");
    show("authpassf", m === "in" || m === "up" || m === "reset");
    show("authforgot", m === "in");
    $("authpass").autocomplete = m === "in" ? "current-password" : "new-password";
    $("authmsg").textContent = "";
  }
  let lastFocus = null;
  function openAuth(m) {
    const d = dialog(); setMode(m || "in");
    lastFocus = document.activeElement; d.hidden = false;
    const first = [...d.querySelectorAll("input")].find(i => !i.closest("[hidden]"));
    setTimeout(() => (first || $("authgo")).focus(), 30);
  }
  function closeAuth() { const d = $("authdlg"); if (d) d.hidden = true; if (lastFocus && lastFocus.focus) lastFocus.focus(); }
  window.openAuth = openAuth;

  async function saveName(name) {
    const { error } = await sb.from("profiles").upsert({ id: uidNow(), name });
    if (error) throw error;
    nameCache[uidNow()] = name;
  }
  async function submit(e) {
    e.preventDefault();
    const msg = $("authmsg"), go = $("authgo");
    const name = $("authname").value.trim(), email = $("authemail").value.trim(), pass = $("authpass").value;
    const say = t => { msg.textContent = t; };
    if ((mode === "up" || mode === "name") && !name) return say("Add your name first.");
    if ((mode === "in" || mode === "up" || mode === "forgot") && !/^\S+@\S+\.\S+$/.test(email)) return say("Check your email address.");
    if ((mode === "up" || mode === "reset") && pass.length < 8) return say("Use at least 8 characters for your password.");
    if (mode === "in" && !pass) return say("Enter your password.");
    go.disabled = true; busy = true; say("One moment…");
    try {
      if (mode === "in") {
        const { error } = await sb.auth.signInWithPassword({ email, password: pass });
        if (error) throw error;
        say("Signed in. Loading…"); setTimeout(() => location.reload(), 200);
      } else if (mode === "up") {
        const { data, error } = await sb.auth.signUp({ email, password: pass, options: { data: { name }, emailRedirectTo: location.origin + location.pathname } });
        if (error) throw error;
        if (data.session) { session = data.session; await saveName(name).catch(() => {}); say("Account made. Loading…"); setTimeout(() => location.reload(), 200); }
        else say("Check your email for a link to confirm your account, then come back and sign in.");
      } else if (mode === "forgot") {
        const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: location.origin + location.pathname });
        if (error) throw error;
        say("If that email has an account, a reset link is on its way.");
      } else if (mode === "reset") {
        const { error } = await sb.auth.updateUser({ password: pass });
        if (error) throw error;
        recovering = false; say("Password saved."); setTimeout(() => location.replace(location.pathname), 600);
      } else if (mode === "name") {
        await saveName(name); say("Saved."); setTimeout(() => location.reload(), 300);
      }
    } catch (err) {
      const m = (err && err.message) || "";
      say(/invalid login/i.test(m) ? "That email and password don't match." :
        /already registered|already exists/i.test(m) ? "There's already an account with that email. Try signing in." :
        /rate limit|too many/i.test(m) ? "Too many tries just now. Wait a few minutes and try again." :
        /not confirmed/i.test(m) ? "Confirm your email first. Check your inbox for the link." :
        m || "Something went wrong. Try again.");
    } finally { go.disabled = false; busy = false; }
  }

  // ---------- Header account button ----------
  async function header() {
    await ready;
    const wrap = document.querySelector("header.top .wrap");
    if (!wrap) return;
    const box = document.createElement("div");
    box.className = "acct"; box.id = "acct";
    wrap.prepend(box);
    if (!session) {
      box.innerHTML = `<button type="button" class="acctbtn" id="acctin">Sign in</button>`;
      $("acctin").onclick = () => openAuth("in");
      return;
    }
    let me = await user.me();
    // First visit after confirming an email: save the name given at sign-up.
    try {
      const { data } = await sb.from("profiles").select("id").eq("id", session.user.id).maybeSingle();
      if (!data && me && me.name) await saveName(me.name.slice(0, 40));
    } catch (e) {}
    box.innerHTML = `<span class="acctname">${esc(me && me.name ? me.name : "Signed in")}</span><button type="button" class="acctbtn" id="acctout">Sign out</button>`;
    $("acctout").onclick = async () => { await sb.auth.signOut(); location.reload(); };
    if (!me || !me.name) { openAuth("name"); }
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", header); else header();
})();
