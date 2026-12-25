/* Shared Supabase client and sign-in state. Loaded on every page. */
(() => {
  'use strict';
  const C = window.RL_CONFIG;
  const link = document.getElementById('navAcct');
  const on = !!(C && C.login);
  /* while sign-in is off, its pages send visitors home */
  if (!on && /\/(login|account|admin)(\.html)?$/.test(location.pathname)) location.replace('index.html');
  if (!window.supabase || !C) { window.RLauth = { sb: null, ready: Promise.resolve(null) }; return; }
  const sb = window.supabase.createClient(C.url, C.key, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } });
  window.sb = sb;
  let ownerCache = null, ownerFor = null;

  async function getUser() { if (!on) return null; const { data } = await sb.auth.getSession(); return data.session ? data.session.user : null; }
  async function isOwner() {
    const u = await getUser(); if (!u) return false;
    if (ownerFor === u.id) return ownerCache;
    const { data, error } = await sb.rpc('is_owner');
    ownerFor = u.id; ownerCache = !error && data === true; return ownerCache;
  }
  async function paint() {
    if (!link) return;
    const u = await getUser();
    if (!u) { link.textContent = 'Sign in'; link.href = 'login.html'; return; }
    const o = await isOwner();
    link.textContent = o ? 'Dashboard' : 'Account'; link.href = o ? 'admin.html' : 'account.html';
  }
  async function requireUser(next) {
    const u = await getUser();
    if (!u) { location.replace(on ? 'login.html?next=' + encodeURIComponent(next) : 'index.html'); return null; }
    return u;
  }
  window.RLauth = { sb, getUser, isOwner, requireUser, ready: paint() };
  sb.auth.onAuthStateChange(() => { ownerCache = null; ownerFor = null; paint(); });
})();
