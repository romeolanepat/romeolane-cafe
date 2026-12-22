/* Account page: profile and my bookings. */
(() => {
  'use strict';
  const { $, esc } = window.RL;
  const A = window.RLauth;
  const fmtDate = d => new Date(d + 'T12:00:00Z').toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
  const fmtTime = t => { const [h, m] = t.split(':').map(Number); return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h >= 12 ? 'PM' : 'AM'}`; };
  const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());

  (async () => {
    if (!A.sb) { $('#bookings').innerHTML = '<p class="err">Accounts are unavailable right now.</p>'; return; }
    const user = await A.requireUser('account.html'); if (!user) return;
    const { data: prof } = await A.sb.from('profiles').select('full_name, phone, email').eq('id', user.id).maybeSingle();
    const name = (prof && prof.full_name) || '';
    $('#hello').textContent = name ? `Hello, ${name.split(' ')[0]}.` : 'Hello.';
    const phone = (prof && prof.phone) || (user.phone ? '+' + user.phone : '');
    $('#who').textContent = phone;
    $('#pName').value = name; $('#pPhone').textContent = phone || '-'; $('#pEmail').value = (prof && prof.email) || '';
    if (await A.isOwner()) $('#dashLink').hidden = false;

    $('#signOut').addEventListener('click', async () => { await A.sb.auth.signOut(); location.href = 'index.html'; });
    $('#profile').addEventListener('submit', async e => {
      e.preventDefault(); $('#errP').textContent = ''; $('#okP').textContent = '';
      const em = $('#pEmail').value.trim().toLowerCase();
      if (em && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(em)) { $('#errP').textContent = 'That email does not look right.'; return; }
      const { error } = await A.sb.from('profiles').update({ full_name: $('#pName').value.trim() || null, email: em || null }).eq('id', user.id);
      if (error) $('#errP').textContent = 'Could not save. Please try again.'; else $('#okP').textContent = 'Saved.';
    });

    async function load() {
      const { data, error } = await A.sb.from('bookings').select('*').eq('user_id', user.id).order('booking_date', { ascending: false }).order('booking_time', { ascending: false });
      const box = $('#bookings');
      if (error) { box.innerHTML = '<p class="err">Could not load your bookings.</p>'; return; }
      if (!data.length) { box.innerHTML = '<p class="hint">No bookings yet. <a class="ul" href="reserve.html">Book a table</a> and it will appear here.</p>'; return; }
      box.innerHTML = data.map(b => {
        const upcoming = b.booking_date >= today() && b.status !== 'cancelled';
        return `<article class="bk"><div><b>${esc(fmtDate(b.booking_date))}, ${esc(fmtTime(b.booking_time))}</b><p>${b.party_size} ${b.party_size === 1 ? 'guest' : 'guests'} · ${esc(b.floor_pref)}${b.occasion ? ' · ' + esc(b.occasion) : ''}</p></div><div class="bk-r"><span class="st ${esc(b.status)}">${esc(b.status)}</span>${upcoming ? `<button class="btn btn-line btn-sm" data-cancel="${esc(b.id)}" type="button">Cancel</button>` : ''}</div></article>`;
      }).join('');
    }
    $('#bookings').addEventListener('click', async e => {
      const id = e.target.dataset && e.target.dataset.cancel; if (!id) return;
      if (!confirm('Cancel this booking?')) return;
      e.target.disabled = true;
      const { error } = await A.sb.rpc('cancel_my_booking', { p_id: id });
      if (error) alert('Could not cancel: ' + error.message);
      load();
    });
    load();
  })();
})();
