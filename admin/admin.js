/**
 * MSR Finance – Admin Dashboard JS
 */
(function () {
  'use strict';

  // ── Config ──────────────────────────────────────────────
  const SUPABASE_URL  = 'https://devxhnhmlgdnrtjkznuj.supabase.co/rest/v1/';
  const SUPABASE_ANON = 'sb_publishable_n-9VEnkIUwBTYXUh0VZKtQ_9fq0CWmB';
  const ADMIN_EMAIL_DEMO = 'admin@msrfinance.nl';
  const ADMIN_PASS_DEMO  = 'msr2024!';

  // ── State ───────────────────────────────────────────────
  let supabaseClient = null;
  let allBookings    = [];
  let workingHours   = null;
  let currentModalBooking = null;
  let calYear = null, calMonth = null;

  const DEFAULT_HOURS = {
    0: null,
    1: { open: '09:00', close: '17:30' },
    2: { open: '09:00', close: '17:30' },
    3: { open: '09:00', close: '17:30' },
    4: { open: '09:00', close: '17:30' },
    5: { open: '09:00', close: '17:30' },
    6: { open: '10:00', close: '14:00' },
  };

  const DAY_NAMES = ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
  const MONTH_NAMES = ['January','February','March','April','May','June','July','August','September','October','November','December'];

  // ── Utils ────────────────────────────────────────────────
  const $ = id => document.getElementById(id);
  const show = el => { if (el) el.style.display = ''; };
  const hide = el => { if (el) el.style.display = 'none'; };

  function showToast(msg, type = '') {
    const t = $('adminToast');
    if (!t) return;
    t.textContent = msg;
    t.className = 'toast show ' + type;
    setTimeout(() => { t.className = 'toast'; }, 3000);
  }

  function formatDate(str) {
    if (!str) return '';
    const [y, m, d] = str.split('-').map(Number);
    return `${d} ${MONTH_NAMES[m-1]} ${y}`;
  }

  function timeRange(slot) {
    if (!slot) return '';
    const [h, m] = slot.split(':').map(Number);
    const end = h * 60 + m + 30;
    const eh = Math.floor(end / 60), em = end % 60;
    return `${slot} – ${String(eh).padStart(2,'0')}:${String(em).padStart(2,'0')}`;
  }

  // ── Supabase / Demo Data ─────────────────────────────────
  function initSupabase() {
    try {
      if (typeof supabase !== 'undefined' && supabase.createClient && SUPABASE_URL.includes('supabase.co') && !SUPABASE_URL.includes('YOUR_PROJECT')) {
        supabaseClient = supabase.createClient(SUPABASE_URL, SUPABASE_ANON);
        return 'supabase';
      }
    } catch (e) {}
    return 'demo';
  }

  function getMockBookings() {
    return [
      { id: 'BK001', client_name: 'Ahmed Mansour', client_email: 'ahmed@test.nl', client_phone: '+316 1234 5678', topic: 'Mortgage Advisory', message: 'Looking for a first-time buyer mortgage.', date: getTodayOffset(1), time_slot: '10:00', status: 'pending', channel: 'whatsapp', created_at: new Date().toISOString() },
      { id: 'BK002', client_name: 'Sophie van Dijk', client_email: 'sophie@test.nl', client_phone: '+316 9876 5432', topic: 'Tax Advisory', message: 'Need help with annual tax return.', date: getTodayOffset(2), time_slot: '14:00', status: 'accepted', channel: 'email', created_at: new Date(Date.now() - 86400000).toISOString() },
      { id: 'BK003', client_name: 'Rania Al-Farsi', client_email: 'rania@test.nl', client_phone: '+316 5555 1234', topic: 'Insurance', message: 'Interested in disability insurance (AOV).', date: getTodayOffset(3), time_slot: '11:30', status: 'rejected', channel: 'email', created_at: new Date(Date.now() - 2*86400000).toISOString() },
      { id: 'BK004', client_name: 'Mark de Boer', client_email: 'mark@test.nl', client_phone: '+316 7777 8888', topic: 'Financial Planning', message: 'Want to plan for retirement.', date: getTodayOffset(5), time_slot: '15:30', status: 'pending', channel: 'whatsapp', created_at: new Date(Date.now() - 3*86400000).toISOString() },
      { id: 'BK005', client_name: 'Fatima Al-Khalil', client_email: 'fatima@test.nl', client_phone: '+316 2345 6789', topic: 'Business Finance', message: 'Starting a ZZP and need guidance.', date: getTodayOffset(7), time_slot: '09:00', status: 'pending', channel: 'whatsapp', created_at: new Date(Date.now() - 4*86400000).toISOString() },
    ];
  }

  function getTodayOffset(days) {
    const d = new Date();
    d.setDate(d.getDate() + days);
    return d.toISOString().split('T')[0];
  }

  async function loadBookings() {
    if (!supabaseClient) return getMockBookings();
    const { data, error } = await supabaseClient
      .from('bookings')
      .select('*')
      .order('created_at', { ascending: false });
    if (error) return getMockBookings();
    return data || [];
  }

  async function updateStatus(id, status) {
    if (supabaseClient) {
      await supabaseClient
        .from('bookings')
        .update({ status, updated_at: new Date().toISOString() })
        .eq('id', id);
    }
    // Update local state
    allBookings = allBookings.map(b => b.id === id ? { ...b, status } : b);
  }

  async function loadWorkingHours() {
    if (supabaseClient) {
      const { data } = await supabaseClient
        .from('settings')
        .select('*')
        .eq('key', 'working_hours')
        .single();
      if (data) return JSON.parse(data.value);
    }
    return { ...DEFAULT_HOURS };
  }

  async function saveWorkingHours(hours) {
    if (supabaseClient) {
      await supabaseClient
        .from('settings')
        .upsert({ key: 'working_hours', value: JSON.stringify(hours) });
    }
    workingHours = hours;
  }

  // ── LOGIN ────────────────────────────────────────────────
  $('loginForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = $('loginBtn');
    btn?.classList.add('loading');
    const errorEl = $('loginError');

    const email = $('adminEmail')?.value || '';
    const pass  = $('adminPassword')?.value || '';

    try {
      let success = false;

      if (supabaseClient) {
        const { error } = await supabaseClient.auth.signInWithPassword({ email, password: pass });
        if (!error) success = true;
        else if (email === ADMIN_EMAIL_DEMO && pass === ADMIN_PASS_DEMO) success = true;
      } else {
        // Demo mode
        await new Promise(r => setTimeout(r, 600));
        success = (email === ADMIN_EMAIL_DEMO && pass === ADMIN_PASS_DEMO);
      }

      if (success) {
        sessionStorage.setItem('msr_admin', '1');
        sessionStorage.setItem('msr_admin_email', email);
        startDashboard();
      } else {
        if (errorEl) { errorEl.textContent = 'Invalid email or password.'; errorEl.classList.add('show'); }
      }
    } catch (err) {
      if (errorEl) { errorEl.textContent = err.message; errorEl.classList.add('show'); }
    } finally {
      btn?.classList.remove('loading');
    }
  });

  $('pwToggle')?.addEventListener('click', () => {
    const input = $('adminPassword');
    if (input) input.type = input.type === 'password' ? 'text' : 'password';
  });

  // ── DASHBOARD INIT ───────────────────────────────────────
  function startDashboard() {
    hide($('adminLogin'));
    show($('adminApp'));
    $('adminApp').style.display = 'flex';

    const email = sessionStorage.getItem('msr_admin_email') || 'Admin';
    const badge = $('adminBadge');
    if (badge) badge.textContent = email.split('@')[0];

    // DB status
    const dbStatus = $('dbStatus');
    if (dbStatus) {
      if (supabaseClient && SUPABASE_URL.includes('supabase.co') && !SUPABASE_URL.includes('YOUR_PROJECT')) {
        dbStatus.innerHTML = '<div class="status-dot status-dot--connected"></div><span>Connected to Supabase</span>';
      } else {
        dbStatus.innerHTML = '<div class="status-dot status-dot--demo"></div><span>Demo mode – configure Supabase to connect</span>';
      }
    }

    loadAllData();
    initAdminCalendar();
    initSettings();
  }

  async function loadAllData() {
    allBookings = await loadBookings();
    renderDashboard();
    renderBookingsTable(allBookings);
  }

  // ── DASHBOARD PANEL ──────────────────────────────────────
  function renderDashboard() {
    const total    = allBookings.length;
    const pending  = allBookings.filter(b => b.status === 'pending').length;
    const accepted = allBookings.filter(b => b.status === 'accepted').length;
    const rejected = allBookings.filter(b => b.status === 'rejected').length;

    if ($('statTotal'))    $('statTotal').textContent    = total;
    if ($('statPending'))  $('statPending').textContent  = pending;
    if ($('statAccepted')) $('statAccepted').textContent = accepted;
    if ($('statRejected')) $('statRejected').textContent = rejected;

    // Recent bookings (last 5)
    const recent = [...allBookings].slice(0, 5);
    const rEl = $('recentBookings');
    if (rEl) rEl.innerHTML = renderTable(recent, true);

    // Quick stats
    const qs = $('quickStats');
    if (qs) {
      const topicCounts = {};
      allBookings.forEach(b => { topicCounts[b.topic] = (topicCounts[b.topic] || 0) + 1; });
      const topTopic = Object.entries(topicCounts).sort((a,b) => b[1]-a[1])[0];
      qs.innerHTML = `
        <div class="qs-item"><span class="qs-item__label">Total this month</span><span class="qs-item__val">${allBookings.filter(b => b.created_at && b.created_at.startsWith(new Date().toISOString().slice(0,7))).length}</span></div>
        <div class="qs-item"><span class="qs-item__label">Most requested service</span><span class="qs-item__val">${topTopic ? topTopic[0] : '–'}</span></div>
        <div class="qs-item"><span class="qs-item__label">Acceptance rate</span><span class="qs-item__val">${total > 0 ? Math.round(accepted/total*100) : 0}%</span></div>
        <div class="qs-item"><span class="qs-item__label">Avg. response needed</span><span class="qs-item__val">${pending} pending</span></div>
      `;
    }

    // Attach row click events
    attachTableClicks('recentBookings');
  }

  // ── BOOKINGS TABLE ───────────────────────────────────────
  function renderTable(bookings, compact = false) {
    if (!bookings.length) return '<div class="empty-state">No bookings found</div>';
    return `<table class="admin-table">
      <thead>
        <tr>
          <th>Ref</th>
          <th>Name</th>
          <th>Topic</th>
          <th>Date</th>
          <th>Time</th>
          ${compact ? '' : '<th>Email</th><th>Channel</th>'}
          <th>Status</th>
        </tr>
      </thead>
      <tbody>
        ${bookings.map(b => `
          <tr data-id="${b.id}">
            <td><code style="font-size:.78rem">${String(b.id).slice(0,8)}</code></td>
            <td><strong>${esc(b.client_name)}</strong></td>
            <td>${esc(b.topic)}</td>
            <td>${formatDate(b.date)}</td>
            <td>${timeRange(b.time_slot)}</td>
            ${compact ? '' : `<td>${esc(b.client_email)}</td><td>${esc(b.channel || '–')}</td>`}
            <td><span class="badge badge--${b.status}">${b.status}</span></td>
          </tr>
        `).join('')}
      </tbody>
    </table>`;
  }

  function esc(str) {
    return String(str || '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
  }

  function renderBookingsTable(bookings) {
    const el = $('bookingsTable');
    if (!el) return;
    el.innerHTML = renderTable(bookings);
    attachTableClicks('bookingsTable');
    const info = $('filterInfo');
    if (info) info.textContent = `${bookings.length} booking${bookings.length !== 1 ? 's' : ''} shown`;
  }

  function attachTableClicks(containerId) {
    document.querySelectorAll(`#${containerId} .admin-table tr[data-id]`).forEach(row => {
      row.addEventListener('click', () => openBookingModal(row.dataset.id));
    });
  }

  // Filtering
  $('filterStatus')?.addEventListener('change', applyFilters);
  $('searchBooking')?.addEventListener('input', applyFilters);

  function applyFilters() {
    const status = $('filterStatus')?.value || '';
    const search = ($('searchBooking')?.value || '').toLowerCase();
    const filtered = allBookings.filter(b => {
      const matchStatus = !status || b.status === status;
      const matchSearch = !search || (b.client_name || '').toLowerCase().includes(search) || (b.client_email || '').toLowerCase().includes(search);
      return matchStatus && matchSearch;
    });
    renderBookingsTable(filtered);
  }

  // ── MODAL ────────────────────────────────────────────────
  function openBookingModal(id) {
    const booking = allBookings.find(b => String(b.id) === String(id));
    if (!booking) return;
    currentModalBooking = booking;

    const body = $('modalBody');
    if (body) {
      body.innerHTML = `
        <div class="modal-field"><span class="modal-label">Name</span><span class="modal-value">${esc(booking.client_name)}</span></div>
        <div class="modal-field"><span class="modal-label">Email</span><span class="modal-value">${esc(booking.client_email)}</span></div>
        <div class="modal-field"><span class="modal-label">Phone</span><span class="modal-value">${esc(booking.client_phone)}</span></div>
        <div class="modal-field"><span class="modal-label">Topic</span><span class="modal-value">${esc(booking.topic)}</span></div>
        <div class="modal-field"><span class="modal-label">Date</span><span class="modal-value">${formatDate(booking.date)}</span></div>
        <div class="modal-field"><span class="modal-label">Time</span><span class="modal-value">${timeRange(booking.time_slot)}</span></div>
        <div class="modal-field"><span class="modal-label">Channel</span><span class="modal-value">${esc(booking.channel || '–')}</span></div>
        <div class="modal-field"><span class="modal-label">Status</span><span class="modal-value"><span class="badge badge--${booking.status}">${booking.status}</span></span></div>
        ${booking.message ? `<div class="modal-field"><span class="modal-label">Message</span><span class="modal-value">${esc(booking.message)}</span></div>` : ''}
        <div class="modal-field"><span class="modal-label">Ref</span><span class="modal-value"><code>${esc(String(booking.id))}</code></span></div>
      `;
    }

    // Show/hide action buttons
    const acc = $('modalAccept'), rej = $('modalReject');
    if (acc) acc.style.display = booking.status === 'accepted' ? 'none' : '';
    if (rej) rej.style.display = booking.status === 'rejected' ? 'none' : '';

    $('bookingModal')?.classList.add('open');
  }

  $('modalClose')?.addEventListener('click', closeModal);
  $('bookingModal')?.addEventListener('click', e => {
    if (e.target === $('bookingModal')) closeModal();
  });

  function closeModal() {
    $('bookingModal')?.classList.remove('open');
    currentModalBooking = null;
  }

  $('modalAccept')?.addEventListener('click', async () => {
    if (!currentModalBooking) return;
    await updateStatus(currentModalBooking.id, 'accepted');
    sendDecisionWhatsApp(currentModalBooking, 'accepted');
    showToast('✓ Booking accepted', 'success');
    closeModal();
    renderDashboard();
    applyFilters();
    renderAdminCalendar(calYear, calMonth);
  });

  $('modalReject')?.addEventListener('click', async () => {
    if (!currentModalBooking) return;
    await updateStatus(currentModalBooking.id, 'rejected');
    sendDecisionWhatsApp(currentModalBooking, 'rejected');
    showToast('Booking rejected', 'error');
    closeModal();
    renderDashboard();
    applyFilters();
    renderAdminCalendar(calYear, calMonth);
  });

  $('modalWhatsApp')?.addEventListener('click', () => {
    if (!currentModalBooking) return;
    openWhatsApp(currentModalBooking);
  });

  $('modalEmail')?.addEventListener('click', () => {
    if (!currentModalBooking) return;
    openEmail(currentModalBooking);
  });

  function sendDecisionWhatsApp(booking, decision) {
    const phone = booking.client_phone?.replace(/\D/g, '');
    if (!phone) return;
    const msg = encodeURIComponent(
      `Dear ${booking.client_name},\n\n` +
      `Your appointment request with MSR Finance has been ${decision}.\n` +
      `📅 Date: ${formatDate(booking.date)}\n` +
      `🕐 Time: ${timeRange(booking.time_slot)}\n\n` +
      (decision === 'accepted' ? 'We look forward to meeting you! Please feel free to reach out if you have any questions.' : 'We apologize for any inconvenience. Please feel free to book another appointment at your convenience.') +
      '\n\nBest regards,\nMSR Finance\n+316 2223 8329'
    );
    if (booking.channel === 'whatsapp') {
      window.open(`https://wa.me/${phone}?text=${msg}`, '_blank');
    }
  }

  function openWhatsApp(booking) {
    const phone = booking.client_phone?.replace(/\D/g, '');
    if (!phone) return;
    const msg = encodeURIComponent(`Hello ${booking.client_name}, this is MSR Finance regarding your appointment on ${formatDate(booking.date)} at ${booking.time_slot}.`);
    window.open(`https://wa.me/${phone}?text=${msg}`, '_blank');
  }

  function openEmail(booking) {
    const subject = encodeURIComponent(`Re: Appointment Request – MSR Finance`);
    const body = encodeURIComponent(`Dear ${booking.client_name},\n\nThank you for contacting MSR Finance.\n\nBest regards,\nMSR Finance Team\ninfo@msrfinance.nl`);
    window.location.href = `mailto:${booking.client_email}?subject=${subject}&body=${body}`;
  }

  // ── ADMIN CALENDAR ───────────────────────────────────────
  function initAdminCalendar() {
    const now = new Date();
    renderAdminCalendar(now.getFullYear(), now.getMonth());

    $('adminCalPrev')?.addEventListener('click', () => {
      let m = calMonth - 1, y = calYear;
      if (m < 0) { m = 11; y--; }
      renderAdminCalendar(y, m);
    });
    $('adminCalNext')?.addEventListener('click', () => {
      let m = calMonth + 1, y = calYear;
      if (m > 11) { m = 0; y++; }
      renderAdminCalendar(y, m);
    });
  }

  function renderAdminCalendar(year, month) {
    calYear = year; calMonth = month;

    const title = $('adminCalTitle');
    if (title) title.textContent = MONTH_NAMES[month] + ' ' + year;

    const wd = $('adminCalWeekdays');
    if (wd) {
      wd.innerHTML = ['Mo','Tu','We','Th','Fr','Sa','Su']
        .map(d => `<div class="cal-weekday">${d}</div>`).join('');
    }

    const container = $('adminCalDays');
    if (!container) return;

    const firstDay = new Date(year, month, 1).getDay();
    const offset   = (firstDay + 6) % 7;
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const today    = new Date(); today.setHours(0,0,0,0);

    // Map date → bookings
    const bookingsByDate = {};
    allBookings.forEach(b => {
      if (b.status === 'rejected') return;
      if (!bookingsByDate[b.date]) bookingsByDate[b.date] = [];
      bookingsByDate[b.date].push(b);
    });

    let html = '';
    for (let i = 0; i < offset; i++) html += '<div class="cal-day cal-day--empty"></div>';

    for (let d = 1; d <= daysInMonth; d++) {
      const date = new Date(year, month, d);
      date.setHours(0,0,0,0);
      const dateStr = `${year}-${String(month+1).padStart(2,'0')}-${String(d).padStart(2,'0')}`;
      const isPast  = date < today;
      const isToday = date.getTime() === today.getTime();
      const hasBookings = !!bookingsByDate[dateStr]?.length;
      const count   = bookingsByDate[dateStr]?.length || 0;

      let cls = 'cal-day';
      if (isPast) cls += ' cal-day--past';
      if (isToday) cls += ' cal-day--today';
      if (hasBookings) cls += ' cal-day--has-bookings';

      html += `<div class="${cls}" data-date="${dateStr}" title="${count} appointment${count !== 1 ? 's' : ''}">${d}${count ? `<small style="font-size:.6rem;position:absolute;top:1px;right:1px;background:var(--orange);color:#fff;border-radius:50%;width:14px;height:14px;display:flex;align-items:center;justify-content:center;">${count}</small>` : ''}</div>`;
    }

    container.innerHTML = html;

    container.querySelectorAll('.cal-day[data-date]').forEach(el => {
      el.addEventListener('click', () => renderDayView(el.dataset.date));
    });
  }

  function renderDayView(dateStr) {
    const dayView = $('adminDayView');
    if (!dayView) return;

    const dayBookings = allBookings
      .filter(b => b.date === dateStr && b.status !== 'rejected')
      .sort((a, b) => a.time_slot.localeCompare(b.time_slot));

    const [y, m, d] = dateStr.split('-').map(Number);
    const dateObj = new Date(y, m-1, d);
    const dateLabel = dateObj.toLocaleDateString('en-NL', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });

    if (!dayBookings.length) {
      dayView.innerHTML = `<div class="day-view-placeholder"><strong>${dateLabel}</strong><br><br>No appointments on this day.</div>`;
      return;
    }

    dayView.innerHTML = `
      <h4 style="font-weight:700;color:var(--navy);margin-bottom:1rem">${dateLabel} – ${dayBookings.length} appointment${dayBookings.length !== 1 ? 's' : ''}</h4>
      ${dayBookings.map(b => `
        <div class="day-booking-card" data-id="${b.id}">
          <div class="day-booking-time">${b.time_slot}</div>
          <div class="day-booking-info">
            <div class="day-booking-name">${esc(b.client_name)}</div>
            <div class="day-booking-topic">${esc(b.topic)} · <span class="badge badge--${b.status}" style="font-size:.7rem">${b.status}</span></div>
          </div>
        </div>
      `).join('')}
    `;

    dayView.querySelectorAll('.day-booking-card').forEach(card => {
      card.addEventListener('click', () => openBookingModal(card.dataset.id));
    });
  }

  // ── SETTINGS ─────────────────────────────────────────────
  async function initSettings() {
    workingHours = await loadWorkingHours();
    renderHoursEditor();
  }

  function renderHoursEditor() {
    const container = $('hoursEditor');
    if (!container) return;

    const hours = workingHours || DEFAULT_HOURS;
    const days = [
      { idx: 1, name: 'Monday' }, { idx: 2, name: 'Tuesday' },
      { idx: 3, name: 'Wednesday' }, { idx: 4, name: 'Thursday' },
      { idx: 5, name: 'Friday' }, { idx: 6, name: 'Saturday' },
      { idx: 0, name: 'Sunday' },
    ];

    container.innerHTML = days.map(({ idx, name }) => {
      const h = hours[idx];
      return `<div class="hours-row">
        <input type="checkbox" class="hours-toggle" id="day${idx}" data-day="${idx}" ${h ? 'checked' : ''} />
        <label class="hours-row-day" for="day${idx}">${name}</label>
        <div class="hours-inputs" id="hours-inputs-${idx}" style="${h ? '' : 'opacity:.4;pointer-events:none'}">
          <input type="time" id="open${idx}" value="${h ? h.open : '09:00'}" />
          <span>to</span>
          <input type="time" id="close${idx}" value="${h ? h.close : '17:30'}" />
        </div>
      </div>`;
    }).join('');

    // Toggle inputs on checkbox change
    container.querySelectorAll('.hours-toggle').forEach(cb => {
      cb.addEventListener('change', () => {
        const inp = $(`hours-inputs-${cb.dataset.day}`);
        if (inp) { inp.style.opacity = cb.checked ? '1' : '.4'; inp.style.pointerEvents = cb.checked ? '' : 'none'; }
      });
    });
  }

  $('hoursForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = e.target.querySelector('button[type="submit"]');
    btn?.classList.add('loading');

    const days = [0,1,2,3,4,5,6];
    const newHours = {};
    days.forEach(idx => {
      const cb = document.getElementById(`day${idx}`);
      if (cb?.checked) {
        newHours[idx] = {
          open:  document.getElementById(`open${idx}`)?.value || '09:00',
          close: document.getElementById(`close${idx}`)?.value || '17:30',
        };
      } else {
        newHours[idx] = null;
      }
    });

    await saveWorkingHours(newHours);
    btn?.classList.remove('loading');
    showToast('✓ Working hours saved', 'success');
  });

  // ── NAVIGATION ───────────────────────────────────────────
  document.querySelectorAll('.sidebar__link[data-panel]').forEach(link => {
    link.addEventListener('click', (e) => {
      e.preventDefault();
      const panelId = link.dataset.panel;
      switchPanel(panelId);
    });
  });

  // Also from dashboard "View all" link
  document.querySelectorAll('.link[data-panel]').forEach(link => {
    link.addEventListener('click', (e) => {
      e.preventDefault();
      switchPanel(link.dataset.panel);
    });
  });

  function switchPanel(panelId) {
    document.querySelectorAll('.panel').forEach(p => p.classList.remove('active'));
    document.querySelectorAll('.sidebar__link').forEach(l => l.classList.remove('active'));

    const panel = $('panel-' + panelId);
    const link  = document.querySelector(`.sidebar__link[data-panel="${panelId}"]`);
    if (panel) panel.classList.add('active');
    if (link)  link.classList.add('active');

    const titles = { dashboard: 'Dashboard', bookings: 'Bookings', calendar: 'Calendar', settings: 'Settings' };
    const titleEl = $('panelTitle');
    if (titleEl) titleEl.textContent = titles[panelId] || panelId;

    // Close mobile sidebar
    $('sidebar')?.classList.remove('open');
  }

  // ── SIDEBAR TOGGLE (MOBILE) ──────────────────────────────
  $('sidebarToggle')?.addEventListener('click', () => {
    $('sidebar')?.classList.toggle('open');
  });

  // ── REFRESH ──────────────────────────────────────────────
  $('refreshBtn')?.addEventListener('click', () => {
    loadAllData();
    showToast('↻ Data refreshed');
  });

  // ── LOGOUT ───────────────────────────────────────────────
  $('logoutBtn')?.addEventListener('click', async () => {
    sessionStorage.removeItem('msr_admin');
    sessionStorage.removeItem('msr_admin_email');
    if (supabaseClient) await supabaseClient.auth.signOut();
    hide($('adminApp'));
    show($('adminLogin'));
  });

  // ── BOOT ─────────────────────────────────────────────────
  const mode = initSupabase();

  if (sessionStorage.getItem('msr_admin') === '1') {
    startDashboard();
  }

  // Keyboard shortcut: Escape closes modal
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') closeModal();
  });

})();
