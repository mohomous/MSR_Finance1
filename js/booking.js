/**
 * MSR Finance – نظام الحجز الكامل
 * - تقويم تفاعلي (يمنع الأيام المحجوزة والعطل)
 * - 3 خطوات + شاشة نجاح
 * - إرسال حقيقي عبر واتساب أو إيميل
 * - حفظ في Supabase أو localStorage في الوضع التجريبي
 */
(function () {
  'use strict';

  /* ═══════════════════════════════════════════════
     إعدادات MSR Finance
  ═══════════════════════════════════════════════ */
  const MSR_WHATSAPP  = '31622238329';          // رقم واتساب الشركة (بدون +)
  const MSR_EMAIL     = 'info@msrfinance.nl';   // إيميل الشركة

  /* ═══════════════════════════════════════════════
     الحالة الداخلية
  ═══════════════════════════════════════════════ */
  const state = {
    step:          1,
    selectedDate:  null,    // Date object
    selectedSlot:  null,    // '10:00'
    bookedSlots:   [],      // slots already booked on selected date
    workingHours:  null,
    calYear:       null,
    calMonth:      null,
    payload:       null,    // يُحفظ عند الإرسال
  };

  /* ═══════════════════════════════════════════════
     ساعات العمل الافتراضية
  ═══════════════════════════════════════════════ */
  const DEFAULT_HOURS = {
    0: null,                                      // الأحد مغلق
    1: { open: '09:00', close: '17:30' },         // الإثنين
    2: { open: '09:00', close: '17:30' },
    3: { open: '09:00', close: '17:30' },
    4: { open: '09:00', close: '17:30' },
    5: { open: '09:00', close: '17:30' },         // الجمعة
    6: { open: '10:00', close: '14:00' },         // السبت
  };

  /* ═══════════════════════════════════════════════
     أسماء الأشهر بالثلاث لغات
  ═══════════════════════════════════════════════ */
  const MONTHS = {
    en: ['January','February','March','April','May','June',
         'July','August','September','October','November','December'],
    nl: ['Januari','Februari','Maart','April','Mei','Juni',
         'Juli','Augustus','September','Oktober','November','December'],
    ar: ['يناير','فبراير','مارس','أبريل','مايو','يونيو',
         'يوليو','أغسطس','سبتمبر','أكتوبر','نوفمبر','ديسمبر'],
  };

  /* ═══════════════════════════════════════════════
     مساعدات صغيرة
  ═══════════════════════════════════════════════ */
  const $   = id  => document.getElementById(id);
  const $$  = sel => document.querySelectorAll(sel);
  const getLang = () => (window.MSR_LANG ? window.MSR_LANG() : 'en');
  const t   = key => (window.MSR_T ? window.MSR_T(key) : key);

  /** تحويل '10:30' → 630 دقيقة */
  function toMins(str) {
    const [h, m] = str.split(':').map(Number);
    return h * 60 + m;
  }

  /** 630 → '10:30' */
  function fromMins(mins) {
    return String(Math.floor(mins / 60)).padStart(2, '0') + ':' +
           String(mins % 60).padStart(2, '0');
  }

  /** توليد ريفرنس فريد */
  function genRef() {
    return 'MSR-' + Date.now().toString(36).toUpperCase().slice(-5) +
           Math.random().toString(36).toUpperCase().slice(2, 5);
  }

  /** عرض تاريخ بالصيغة المناسبة للغة */
  function dateDisplay(d) {
    if (!d) return '';
    const lang = getLang();
    return d.toLocaleDateString(
      lang === 'ar' ? 'ar-EG' : lang === 'nl' ? 'nl-NL' : 'en-NL',
      { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }
    );
  }

  function dateDisplayFromString(dateStr) {
    if (!dateStr) return '';
    const [y, m, d] = dateStr.split('-').map(Number);
    return dateDisplay(new Date(y, m - 1, d));
  }

  /** 'YYYY-MM-DD' from a Date (local calendar date) */
  function dateKey(d) {
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  /** Localized topic label for a topic key from the form */
  function topicLabel(key) {
    const labels = {
      'mortgage':           t('form_topic_mortgage')  || 'Mortgage Advisory',
      'financial-planning': t('form_topic_planning')  || 'Financial Planning',
      'tax':                t('form_topic_tax')        || 'Tax Advisory',
      'insurance':          t('form_topic_insurance')  || 'Insurance',
      'business':           t('form_topic_business')   || 'Business Finance',
      'other':              t('form_topic_other')      || 'Other',
    };
    return labels[key] || key;
  }

  /** Current date and minute in the Netherlands (the firm's timezone) */
  function amsterdamNow() {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Europe/Amsterdam', year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
    }).formatToParts(new Date());
    const v = type => parts.find(p => p.type === type).value;
    return { date: `${v('year')}-${v('month')}-${v('day')}`, mins: Number(v('hour')) * 60 + Number(v('minute')) };
  }

  /** فترة 30 دقيقة كـ '10:00 – 10:30' */
  function slotRange(slot) {
    if (!slot) return '';
    return slot + ' – ' + fromMins(toMins(slot) + 30);
  }

  /** إظهار Toast */
  function toast(msg, type = '') {
    const el = $('toast');
    if (!el) return;
    el.textContent = msg;
    el.className = 'toast show ' + type;
    clearTimeout(el._t);
    el._t = setTimeout(() => { el.className = 'toast'; }, 4000);
  }

  /* ═══════════════════════════════════════════════
     توليد مواعيد متاحة من ساعات العمل
  ═══════════════════════════════════════════════ */
  function generateSlots(open, close) {
    const slots = [];
    let cur = toMins(open);
    const end = toMins(close);
    while (cur + 30 <= end) {
      slots.push(fromMins(cur));
      cur += 30;
    }
    return slots;
  }

  /* ═══════════════════════════════════════════════
     التنقل بين الخطوات
  ═══════════════════════════════════════════════ */
  const formSteps = () => $$('.form-step');
  const stepDots  = () => $$('.booking-step');

  function showStep(n) {
    state.step = n;
    formSteps().forEach((s, i) => s.classList.toggle('active', i === n - 1));
    stepDots().forEach((dot, i) => {
      dot.classList.toggle('active', i === n - 1);
      dot.classList.toggle('done',   i < n - 1);
    });
    // تمرير للأعلى إلى قسم الحجز
    const bookingSec = document.getElementById('booking');
    if (bookingSec) bookingSec.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  /* ═══════════════════════════════════════════════
     التحقق من الخطوة الأولى
  ═══════════════════════════════════════════════ */
  function validateStep1() {
    const required = ['clientName', 'clientEmail', 'clientPhone', 'clientTopic'];
    let ok = true;

    required.forEach(id => {
      const el = $(id);
      if (!el) return;
      const empty = !el.value.trim();
      el.classList.toggle('invalid', empty);
      if (empty) ok = false;
    });

    // تحقق تنسيق الإيميل
    const emailEl = $('clientEmail');
    if (emailEl && emailEl.value && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailEl.value)) {
      emailEl.classList.add('invalid');
      ok = false;
    }

    // تحقق تنسيق الهاتف (يقبل + والمسافات والأرقام)
    const phoneEl = $('clientPhone');
    if (phoneEl && phoneEl.value && phoneEl.value.replace(/[\s+\-().]/g, '').length < 7) {
      phoneEl.classList.add('invalid');
      ok = false;
    }

    if (!ok) toast('⚠ ' + t('form_fill_required'), 'error');
    return ok;
  }

  /* ═══════════════════════════════════════════════
     رسم التقويم
  ═══════════════════════════════════════════════ */
  function renderCalendar(year, month) {
    state.calYear  = year;
    state.calMonth = month;

    const lang    = getLang();
    const title   = $('calTitle');
    if (title) title.textContent =
      (MONTHS[lang]?.[month] ?? MONTHS.en[month]) + ' ' + year;

    // أيام الأسبوع
    const wdKeys = ['cal_mon','cal_tue','cal_wed','cal_thu','cal_fri','cal_sat','cal_sun'];
    const wdEl = $('calWeekdays');
    if (wdEl) wdEl.innerHTML = wdKeys.map(k => `<div class="cal-weekday">${t(k)}</div>`).join('');

    const hours    = state.workingHours || DEFAULT_HOURS;
    const container = $('calDays');
    if (!container) return;

    const firstDay    = new Date(year, month, 1).getDay();  // 0=أحد
    const offset      = (firstDay + 6) % 7;                 // Mon-based
    const daysInMonth = new Date(year, month + 1, 0).getDate();

    const today = new Date();
    today.setHours(0, 0, 0, 0);

    let html = '';
    for (let i = 0; i < offset; i++) html += '<div class="cal-day cal-day--empty"></div>';

    for (let d = 1; d <= daysInMonth; d++) {
      const date = new Date(year, month, d);
      date.setHours(0, 0, 0, 0);

      const dow        = date.getDay();
      const isPast     = date < today;
      const isToday    = date.getTime() === today.getTime();
      const isOpen     = !!hours[dow];
      const isSelected = state.selectedDate &&
                         date.getTime() === state.selectedDate.getTime();

      const dateStr = `${year}-${String(month+1).padStart(2,'0')}-${String(d).padStart(2,'0')}`;

      let cls = 'cal-day';
      if (isPast)        cls += ' cal-day--past';
      else if (!isOpen)  cls += ' cal-day--unavailable';
      else               cls += ' cal-day--available';
      if (isToday)       cls += ' cal-day--today';
      if (isSelected)    cls += ' cal-day--selected';

      html += `<div class="${cls}" data-date="${dateStr}">${d}</div>`;
    }

    container.innerHTML = html;

    container.querySelectorAll('.cal-day--available').forEach(el =>
      el.addEventListener('click', () => onDatePick(el.dataset.date))
    );
  }

  /* ═══════════════════════════════════════════════
     اختيار يوم من التقويم
  ═══════════════════════════════════════════════ */
  async function onDatePick(dateStr) {
    const [y, m, d] = dateStr.split('-').map(Number);
    state.selectedDate = new Date(y, m - 1, d);
    state.selectedSlot = null;

    const nextBtn = $('nextStep2');
    if (nextBtn) nextBtn.disabled = true;

    // تحديث التقويم لعرض الاختيار
    renderCalendar(state.calYear, state.calMonth);

    // جلب المواعيد المحجوزة
    const slotsEl = $('bookingSlots');
    if (slotsEl) slotsEl.innerHTML = '<div class="slots-placeholder">⏳ جارٍ التحميل…</div>';

    try {
      state.bookedSlots = window.MSR_DB
        ? await window.MSR_DB.getBookedSlots(dateStr)
        : getLocalBookedSlots(dateStr);
      renderSlots(state.selectedDate, dateStr);
    } catch (err) {
      console.error('[MSR Availability Error]', err);
      state.bookedSlots = [];
      if (slotsEl) slotsEl.innerHTML = '<div class="slots-placeholder">Could not load availability. Please refresh and try again.</div>';
      toast('تعذر تحميل المواعيد المتاحة. حاول مرة أخرى.', 'error');
    }
  }

  /* جلب المواعيد المحجوزة من localStorage (الوضع التجريبي) */
  function getLocalBookedSlots(dateStr) {
    try {
      const all = JSON.parse(localStorage.getItem('msr_bookings') || '[]');
      return all
        .filter(b => b.date === dateStr && b.status !== 'rejected')
        .map(b => b.timeSlot);
    } catch { return []; }
  }

  /* ═══════════════════════════════════════════════
     رسم الأوقات المتاحة
  ═══════════════════════════════════════════════ */
  function renderSlots(date, dateStr) {
    const container = $('bookingSlots');
    if (!container) return;

    const hours    = state.workingHours || DEFAULT_HOURS;
    const dayHours = hours[date.getDay()];

    if (!dayHours) {
      container.innerHTML = `<div class="slots-placeholder">🚫 ${t('hours_closed')}</div>`;
      return;
    }

    const allSlots = generateSlots(dayHours.open, dayHours.close);
    const booked   = new Set(state.bookedSlots);
    const label    = dateDisplay(date);
    // For today, slots whose start time has already passed (Dutch time) cannot be booked
    const nowNL    = amsterdamNow();
    const isToday  = dateStr === nowNL.date;

    let html = `<div class="slot-date-label">📅 ${label}</div><div class="slots-grid">`;
    allSlots.forEach(slot => {
      const taken = booked.has(slot) || (isToday && toMins(slot) <= nowNL.mins);
      html += `<button type="button"
        class="slot-btn${state.selectedSlot === slot ? ' selected' : ''}${taken ? ' taken' : ''}"
        data-slot="${slot}"
        ${taken ? 'disabled' : ''}>
        ${slot}${taken ? ' ✕' : ''}
      </button>`;
    });
    html += '</div>';
    container.innerHTML = html;

    container.querySelectorAll('.slot-btn:not(:disabled)').forEach(btn => {
      btn.addEventListener('click', () => {
        state.selectedSlot = btn.dataset.slot;
        container.querySelectorAll('.slot-btn').forEach(b => b.classList.remove('selected'));
        btn.classList.add('selected');
        const nextBtn = $('nextStep2');
        if (nextBtn) nextBtn.disabled = false;
      });
    });
  }

  /* ═══════════════════════════════════════════════
     ملء ملخص الحجز (الخطوة 3)
  ═══════════════════════════════════════════════ */
  function fillSummary() {
    const topicLabels = {
      'mortgage':           t('form_topic_mortgage')  || 'Mortgage Advisory',
      'financial-planning': t('form_topic_planning')  || 'Financial Planning',
      'tax':                t('form_topic_tax')        || 'Tax Advisory',
      'insurance':          t('form_topic_insurance')  || 'Insurance',
      'business':           t('form_topic_business')   || 'Business Finance',
      'other':              t('form_topic_other')       || 'Other',
    };

    const name    = $('clientName')?.value  || '';
    const email   = $('clientEmail')?.value || '';
    const phone   = $('clientPhone')?.value || '';
    const topicV  = $('clientTopic')?.value || '';
    const topicL  = topicLabels[topicV] || topicV;
    const dateL   = dateDisplay(state.selectedDate);
    const timeL   = slotRange(state.selectedSlot);

    const set = (id, val) => { const el = $(id); if (el) el.textContent = val; };
    set('summaryName',     name);
    set('summaryEmail',    email);
    set('summaryPhone',    phone);
    set('summaryTopic',    topicL);
    set('summaryDateTime', dateL + ' · ' + timeL);
  }

  /* ═══════════════════════════════════════════════
     حفظ الحجز محلياً (Supabase غير متصل)
  ═══════════════════════════════════════════════ */
  function saveLocal(payload) {
    try {
      const all = JSON.parse(localStorage.getItem('msr_bookings') || '[]');
      all.unshift({ ...payload, status: 'pending', createdAt: new Date().toISOString() });
      localStorage.setItem('msr_bookings', JSON.stringify(all));
    } catch {}
  }

  /* ═══════════════════════════════════════════════
     إرسال عبر واتساب ← الوظيفة الرئيسية
  ═══════════════════════════════════════════════ */
  function sendWhatsApp(payload) {
    const lang = getLang();
    const dateText = dateDisplayFromString(payload.date);
    const timeText = slotRange(payload.timeSlot);
    let msg;

    if (lang === 'ar') {
      msg =
        `🗓 *طلب حجز موعد – MSR Finance*\n\n` +
        `👤 الاسم: ${payload.name}\n` +
        `📧 البريد: ${payload.email}\n` +
        `📱 الهاتف: ${payload.phone}\n` +
        `📌 الموضوع: ${payload.topic}\n` +
        `📅 التاريخ: ${dateText}\n` +
        `🕐 الوقت: ${timeText}\n` +
        `🔖 المرجع: ${payload.ref}\n` +
        (payload.message ? `\n💬 ملاحظات: ${payload.message}` : '') +
        `\n\n_يرجى تأكيد الموعد._`;
    } else if (lang === 'nl') {
      msg =
        `🗓 *Afspraakaanvraag – MSR Finance*\n\n` +
        `👤 Naam: ${payload.name}\n` +
        `📧 E-mail: ${payload.email}\n` +
        `📱 Telefoon: ${payload.phone}\n` +
        `📌 Onderwerp: ${payload.topic}\n` +
        `📅 Datum: ${dateText}\n` +
        `🕐 Tijd: ${timeText}\n` +
        `🔖 Referentie: ${payload.ref}\n` +
        (payload.message ? `\n💬 Bericht: ${payload.message}` : '') +
        `\n\n_Gelieve de afspraak te bevestigen._`;
    } else {
      msg =
        `🗓 *Booking Request – MSR Finance*\n\n` +
        `👤 Name: ${payload.name}\n` +
        `📧 Email: ${payload.email}\n` +
        `📱 Phone: ${payload.phone}\n` +
        `📌 Topic: ${payload.topic}\n` +
        `📅 Date: ${dateText}\n` +
        `🕐 Time: ${timeText}\n` +
        `🔖 Reference: ${payload.ref}\n` +
        (payload.message ? `\n💬 Message: ${payload.message}` : '') +
        `\n\n_Please confirm the appointment._`;
    }

    const url = `https://wa.me/${MSR_WHATSAPP}?text=${encodeURIComponent(msg)}`;
    // This function is called directly from a user click to avoid popup blockers.
    const opened = window.open(url, '_blank');
    if (!opened) toast('اسمح بفتح النوافذ المنبثقة لإكمال الإرسال عبر WhatsApp.', 'error');
  }

  /* ═══════════════════════════════════════════════
     إرسال عبر إيميل ← يفتح تطبيق البريد
  ═══════════════════════════════════════════════ */
  function sendEmail(payload) {
    const lang = getLang();
    const dateText = dateDisplayFromString(payload.date);
    const timeText = slotRange(payload.timeSlot);
    let subject, body;

    if (lang === 'ar') {
      subject = `طلب حجز موعد – MSR Finance [${payload.ref}]`;
      body =
        `السادة MSR Finance،\n\n` +
        `أود حجز موعد استشارة وفق التفاصيل التالية:\n\n` +
        `الاسم: ${payload.name}\nالبريد: ${payload.email}\nالهاتف: ${payload.phone}\n` +
        `الموضوع: ${payload.topic}\nالتاريخ: ${dateText}\nالوقت: ${timeText}\nالمرجع: ${payload.ref}\n` +
        (payload.message ? `\nملاحظات: ${payload.message}\n` : '') +
        `\nأرجو التأكيد في أقرب وقت.\n\nمع التحية،\n${payload.name}`;
    } else if (lang === 'nl') {
      subject = `Afspraakaanvraag – MSR Finance [${payload.ref}]`;
      body =
        `Geachte MSR Finance,\n\nIk wil graag een afspraak maken met de volgende gegevens:\n\n` +
        `Naam: ${payload.name}\nE-mail: ${payload.email}\nTelefoon: ${payload.phone}\n` +
        `Onderwerp: ${payload.topic}\nDatum: ${dateText}\nTijd: ${timeText}\nReferentie: ${payload.ref}\n` +
        (payload.message ? `\nBericht: ${payload.message}\n` : '') +
        `\nMet vriendelijke groet,\n${payload.name}`;
    } else {
      subject = `Booking Request – MSR Finance [${payload.ref}]`;
      body =
        `Dear MSR Finance,\n\nI would like to book a consultation appointment with the following details:\n\n` +
        `Name: ${payload.name}\nEmail: ${payload.email}\nPhone: ${payload.phone}\n` +
        `Topic: ${payload.topic}\nDate: ${dateText}\nTime: ${timeText}\nReference: ${payload.ref}\n` +
        (payload.message ? `\nAdditional info: ${payload.message}\n` : '') +
        `\nKind regards,\n${payload.name}`;
    }

    const mailtoLink = `mailto:${MSR_EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
    // Called directly from a user click. The email app handles the final Send action.
    window.location.href = mailtoLink;
  }

  /* ═══════════════════════════════════════════════
     Submit the booking. The server saves it and sends it to
     WhatsApp and email automatically (Edge Function: create-booking).
  ═══════════════════════════════════════════════ */
  async function handleSubmit(e) {
    e.preventDefault();

    // Pressing Enter in steps 1–2 must not submit an incomplete booking
    if (state.step !== 3) return;

    if (!state.selectedDate || !state.selectedSlot) {
      toast('⚠ ' + t('form_pick_slot'), 'error');
      showStep(2);
      return;
    }

    const submitBtn = $('submitBooking');
    const topicKey  = $('clientTopic')?.value || '';

    const payload = {
      name:     $('clientName')?.value.trim()  || '',
      email:    $('clientEmail')?.value.trim() || '',
      phone:    $('clientPhone')?.value.trim() || '',
      topicKey,
      topic:    topicLabel(topicKey),          // shown on screen, in the current language
      message:  $('clientMessage')?.value.trim() || '',
      date:     dateKey(state.selectedDate),
      timeSlot: state.selectedSlot,
      channel:  document.querySelector('input[name="bookingChannel"]:checked')?.value || 'email',
      lang:     getLang(),
    };

    // Disable the button while sending so one click cannot create two requests
    if (submitBtn) { submitBtn.classList.add('loading'); submitBtn.disabled = true; }

    try {
      if (!window.MSR_DB || !window.MSR_DB.isConfigured()) {
        toast('❌ ' + t('booking_not_configured'), 'error');
        return;
      }

      const { data, error } = await window.MSR_DB.submitBooking(payload);

      if (error) {
        const slotProblem = ['SLOT_TAKEN', 'CLOSED', 'INVALID_SLOT', 'PAST'].includes(error.code);

        if (error.code === 'SLOT_TAKEN') {
          toast('⚠ ' + t('slot_taken'), 'error');
        } else if (slotProblem) {
          toast('⚠ ' + t('slot_unavailable'), 'error');
        } else if (error.code === 'INVALID_INPUT') {
          toast('⚠ ' + (error.message || t('form_fill_required')), 'error');
        } else {
          console.error('[MSR Booking Error]', error);
          toast('❌ ' + t('booking_failed'), 'error');
        }

        // Time is gone or no longer valid: reload availability and let the customer pick again
        if (slotProblem) {
          await onDatePick(payload.date);
          showStep(2);
        }
        return;
      }

      // Saved, and the server has notified the company
      payload.ref = data.ref || '';
      state.payload = payload;

      const refEl = $('bookingRef');
      if (refEl) refEl.textContent = payload.ref;

      const set = (id, v) => { const el = $(id); if (el) el.textContent = v; };
      set('successName',    payload.name);
      set('successTopic',   payload.topic);
      set('successDate',    dateDisplay(state.selectedDate));
      set('successTime',    slotRange(payload.timeSlot));
      set('successChannel', payload.channel === 'whatsapp' ? 'WhatsApp' : 'Email');

      showStep(4);
      toast('✅ ' + t('success_title'), 'success');

    } catch (err) {
      console.error('[MSR Booking Error]', err);
      toast('❌ ' + t('booking_failed'), 'error');
    } finally {
      if (submitBtn) { submitBtn.classList.remove('loading'); submitBtn.disabled = false; }
    }
  }

  /* ═══════════════════════════════════════════════
     زرّا "أرسل الآن" في شاشة النجاح
  ═══════════════════════════════════════════════ */
  function bindSuccessButtons() {
    // زر إعادة إرسال واتساب من شاشة النجاح
    const btnWA = $('resendWhatsApp');
    if (btnWA) {
      btnWA.addEventListener('click', () => {
        if (state.payload) sendWhatsApp(state.payload);
      });
    }

    // زر إعادة إرسال إيميل من شاشة النجاح
    const btnEM = $('resendEmail');
    if (btnEM) {
      btnEM.addEventListener('click', () => {
        if (state.payload) sendEmail(state.payload);
      });
    }

    // زر "حجز آخر"
    const newBtn = $('newBooking');
    if (newBtn) {
      newBtn.addEventListener('click', resetForm);
    }
  }

  /* ═══════════════════════════════════════════════
     إعادة ضبط النموذج
  ═══════════════════════════════════════════════ */
  function resetForm() {
    const form = document.getElementById('bookingForm');
    if (form) form.reset();
    state.selectedDate = null;
    state.selectedSlot = null;
    state.payload      = null;

    const slotsEl = $('bookingSlots');
    if (slotsEl) slotsEl.innerHTML =
      `<div class="slots-placeholder">${t('slots_placeholder') || '← اختر تاريخاً'}</div>`;

    const nextBtn = $('nextStep2');
    if (nextBtn) nextBtn.disabled = true;

    const now = new Date();
    renderCalendar(now.getFullYear(), now.getMonth());
    showStep(1);
  }

  /* ═══════════════════════════════════════════════
     تهيئة التقويم + الأزرار
  ═══════════════════════════════════════════════ */
  function initCalendar() {
    const now = new Date();
    renderCalendar(now.getFullYear(), now.getMonth());

    $('calPrev')?.addEventListener('click', () => {
      let m = state.calMonth - 1, y = state.calYear;
      if (m < 0) { m = 11; y--; }
      const now = new Date();
      if (y < now.getFullYear() || (y === now.getFullYear() && m < now.getMonth())) return;
      renderCalendar(y, m);
    });

    $('calNext')?.addEventListener('click', () => {
      let m = state.calMonth + 1, y = state.calYear;
      if (m > 11) { m = 0; y++; }
      renderCalendar(y, m);
    });
  }

  /* ═══════════════════════════════════════════════
     نقطة البداية
  ═══════════════════════════════════════════════ */
  document.addEventListener('DOMContentLoaded', async () => {
    const form = document.getElementById('bookingForm');
    if (!form) return;

    /* تحميل ساعات العمل */
    state.workingHours = window.MSR_DB
      ? await window.MSR_DB.getWorkingHours()
      : DEFAULT_HOURS;

    initCalendar();
    bindSuccessButtons();

    /* ── الخطوة 1 → 2 ── */
    $('nextStep1')?.addEventListener('click', () => {
      if (!validateStep1()) return;
      showStep(2);
    });

    /* ── رجوع 2 ← 1 ── */
    $('prevStep2')?.addEventListener('click', () => showStep(1));

    /* ── الخطوة 2 → 3 ── */
    $('nextStep2')?.addEventListener('click', () => {
      if (!state.selectedDate || !state.selectedSlot) {
        toast('⚠ ' + (t('slots_placeholder') || 'اختر تاريخاً ووقتاً'), 'error');
        return;
      }
      fillSummary();
      showStep(3);
    });

    /* ── رجوع 3 ← 2 ── */
    $('prevStep3')?.addEventListener('click', () => showStep(2));

    /* ── إرسال النموذج (الخطوة 3) ── */
    form.addEventListener('submit', handleSubmit);

    /* ── إعادة رسم التقويم عند تغيير اللغة ── */
    document.addEventListener('langchange', () => {
      renderCalendar(state.calYear, state.calMonth);
      if (state.selectedDate) {
        const ds = `${state.selectedDate.getFullYear()}-` +
          `${String(state.selectedDate.getMonth()+1).padStart(2,'0')}-` +
          `${String(state.selectedDate.getDate()).padStart(2,'0')}`;
        renderSlots(state.selectedDate, ds);
      }
    });

    /* مسح علامة "invalid" عند الكتابة */
    ['clientName','clientEmail','clientPhone','clientTopic'].forEach(id => {
      $(id)?.addEventListener('input', () => $(id)?.classList.remove('invalid'));
    });
  });

  /* تصدير للاستخدام الخارجي إن احتجنا */
  window.MSR_BOOKING = { sendWhatsApp, sendEmail, resetForm };

})();
