/**
 * MSR Finance – Supabase Client
 * All interactions with the database go through this module.
 * Keys are injected via config object (never hardcoded).
 *
 * HOW TO CONFIGURE:
 * 1. Create your Supabase project at https://supabase.com
 * 2. Run the SQL in api/schema.sql to create tables
 * 3. Replace the placeholder values below with your project URL and anon key
 *    (anon key is safe to expose in frontend)
 * 4. Set your service_role key ONLY in Edge Functions (never in this file)
 */

(function () {
  'use strict';

  // ── CONFIG ────────────────────────────────────────────────
  // Replace these with your Supabase project credentials
  const SUPABASE_URL  = 'https://devxhnhmlgdnrtjkznuj.supabase.co';
  const SUPABASE_ANON = 'sb_publishable_n-9VEnkIUwBTYXUh0VZKtQ_9fq0CWmB';
  // ─────────────────────────────────────────────────────────

  let _client = null;

  function isConfigured() {
  return /^https:\/\/[^/]+\.supabase\.co$/.test(SUPABASE_URL) &&
    !!SUPABASE_ANON &&
    !SUPABASE_ANON.includes('YOUR_ANON_KEY');
}

  function getClient() {
    if (_client) return _client;
    if (!isConfigured()) {
      console.error('[MSR] Supabase is not configured. Add the project URL and anon key in js/supabase-client.js.');
      return null;
    }
    if (typeof supabase === 'undefined' || !supabase.createClient) {
      console.error('[MSR] Supabase SDK failed to load.');
      return null;
    }
    _client = supabase.createClient(SUPABASE_URL, SUPABASE_ANON);
    return _client;
  }

  // ── BOOKINGS ──────────────────────────────────────────────

  /**
   * Submit a booking. The Edge Function "create-booking" validates it, saves it
   * (the database refuses a second booking for the same date and time) and sends
   * the booking to the company by email and WhatsApp.
   * Returns { data: { id, ref, notified }, error: { code, message } }
   * Error codes: SLOT_TAKEN, CLOSED, INVALID_SLOT, PAST, INVALID_INPUT,
   *              SAVE_FAILED, SERVER_NOT_CONFIGURED, NETWORK, NOT_CONFIGURED
   */
  async function submitBooking(payload) {
    if (!isConfigured()) {
      return { data: null, error: { code: 'NOT_CONFIGURED', message: 'Booking is not configured.' } };
    }

    let res;
    try {
      res = await fetch(`${SUPABASE_URL}/functions/v1/create-booking`, {
        method: 'POST',
        headers: {
          'Content-Type':  'application/json',
          'apikey':        SUPABASE_ANON,
          'Authorization': `Bearer ${SUPABASE_ANON}`,
        },
        body: JSON.stringify({
          name:     payload.name,
          email:    payload.email,
          phone:    payload.phone,
          topic:    payload.topicKey,
          message:  payload.message,
          date:     payload.date,
          timeSlot: payload.timeSlot,
          channel:  payload.channel,
          lang:     payload.lang,
        }),
      });
    } catch (err) {
      return { data: null, error: { code: 'NETWORK', message: err.message } };
    }

    let body = {};
    try { body = await res.json(); } catch (_) { /* empty or non-JSON body */ }

    if (!res.ok) {
      const code = body.error === 'slot_taken'
        ? 'SLOT_TAKEN'
        : String(body.error || 'SERVER_ERROR').toUpperCase();
      return { data: null, error: { code, message: body.message || body.error || res.statusText } };
    }
    return { data: body, error: null };
  }

  /**
   * Get all booked slots for a given date (YYYY-MM-DD).
   * Returns array of time strings like '09:00'
   */
  async function getBookedSlots(date) {
    const client = getClient();
    if (!client) return [];

    const { data, error } = await client
      .from('bookings')
      .select('time_slot')
      .eq('date', date);

    if (error) throw error;
    return (data || []).map(r => String(r.time_slot).slice(0, 5));
  }

  /**
   * Get all bookings (admin use only — secured by RLS policies).
   */
  async function getAllBookings() {
    const client = getClient();
    if (!client) {
      return { data: getMockBookings(), error: null };
    }
    const { data, error } = await client
      .from('bookings')
      .select('*')
      .order('date', { ascending: false });
    return { data, error };
  }

  /**
   * Update booking status (admin).
   */
  async function updateBookingStatus(id, status) {
    const client = getClient();
    if (!client) {
      return { data: { id, status }, error: null };
    }
    const { data, error } = await client
      .from('bookings')
      .update({ status, updated_at: new Date().toISOString() })
      .eq('id', id)
      .select()
      .single();
    return { data, error };
  }

  /**
   * Get working hours settings.
   */
  async function getWorkingHours() {
    const client = getClient();
    if (!client) return getDefaultWorkingHours();

    const { data, error } = await client
      .from('settings')
      .select('*')
      .eq('key', 'working_hours')
      .single();

    if (error || !data) return getDefaultWorkingHours();
    return JSON.parse(data.value);
  }

  /**
   * Save working hours settings (admin).
   */
  async function saveWorkingHours(hours) {
    const client = getClient();
    if (!client) return { error: null };

    const { error } = await client
      .from('settings')
      .upsert({ key: 'working_hours', value: JSON.stringify(hours) });
    return { error };
  }

  // ── CONTACT ───────────────────────────────────────────────

  async function submitContactMessage(payload) {
    const client = getClient();
    if (!client) {
      await sleep(500);
      return { error: null };
    }
    const { error } = await client
      .from('contact_messages')
      .insert([{
        name:    payload.name,
        email:   payload.email,
        subject: payload.subject,
        message: payload.message,
        created_at: new Date().toISOString(),
      }]);
    return { error };
  }

  // ── ADMIN AUTH ────────────────────────────────────────────

  async function adminSignIn(email, password) {
    const client = getClient();
    if (!client) {
      if (email === 'admin@msrfinance.nl' && password === 'msr2024!') {
        sessionStorage.setItem('msr_admin', '1');
        return { data: { user: { email } }, error: null };
      }
      return { data: null, error: { message: 'Invalid credentials' } };
    }
    const { data, error } = await client.auth.signInWithPassword({ email, password });
    if (!error) sessionStorage.setItem('msr_admin', '1');
    return { data, error };
  }

  async function adminSignOut() {
    sessionStorage.removeItem('msr_admin');
    const client = getClient();
    if (client) await client.auth.signOut();
  }

  function isAdminLoggedIn() {
    return !!sessionStorage.getItem('msr_admin');
  }

  // ── HELPERS ───────────────────────────────────────────────

  function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

  function getDefaultWorkingHours() {
    return {
      0: null,  // Sunday
      1: { open: '09:00', close: '17:30' }, // Monday
      2: { open: '09:00', close: '17:30' },
      3: { open: '09:00', close: '17:30' },
      4: { open: '09:00', close: '17:30' },
      5: { open: '09:00', close: '17:30' },
      6: { open: '10:00', close: '14:00' }, // Saturday
    };
  }

  function getMockBookings() {
    return [
      { id: 'BK001', client_name: 'Ahmed Mansour', client_email: 'ahmed@test.nl', client_phone: '+316 1234 5678', topic: 'mortgage', date: '2026-12-02', time_slot: '10:00', status: 'pending', created_at: '2026-11-28T10:00:00Z' },
      { id: 'BK002', client_name: 'Sophie van Dijk', client_email: 'sophie@test.nl', client_phone: '+316 9876 5432', topic: 'tax', date: '2026-12-03', time_slot: '14:00', status: 'accepted', created_at: '2026-11-27T14:30:00Z' },
      { id: 'BK003', client_name: 'Rania Al-Farsi', client_email: 'rania@test.nl', client_phone: '+316 5555 1234', topic: 'insurance', date: '2026-12-04', time_slot: '11:30', status: 'rejected', created_at: '2026-11-26T09:15:00Z' },
      { id: 'BK004', client_name: 'Mark de Boer', client_email: 'mark@test.nl', client_phone: '+316 7777 8888', topic: 'financial-planning', date: '2026-12-05', time_slot: '15:30', status: 'pending', created_at: '2026-11-25T16:00:00Z' },
    ];
  }

  // ── EXPORTS ───────────────────────────────────────────────

  window.MSR_DB = {
    isConfigured,
    getClient,
    submitBooking,
    getBookedSlots,
    getAllBookings,
    updateBookingStatus,
    getWorkingHours,
    saveWorkingHours,
    submitContactMessage,
    adminSignIn,
    adminSignOut,
    isAdminLoggedIn,
    getDefaultWorkingHours,
  };

})();
