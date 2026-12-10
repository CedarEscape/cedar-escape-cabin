// Owner dashboard: READ-ONLY access to the Hospitable public API.
// Only GET requests are ever made. Nothing here creates, edits or cancels
// anything in Hospitable or on any booking site.

import { addDays, diffDays } from './owner-calc.js';

const API_BASE = 'https://public.api.hospitable.com/v2';

async function apiGet(env, path, params) {
  const url = new URL(`${API_BASE}${path}`);
  for (const [key, value] of Object.entries(params || {})) {
    if (Array.isArray(value)) value.forEach((v) => url.searchParams.append(key, v));
    else if (value !== undefined && value !== null) url.searchParams.set(key, value);
  }
  const res = await fetch(url, { method: 'GET', headers: { Authorization: `Bearer ${env.HOSPITABLE_API_TOKEN}`, Accept: 'application/json' } });
  if (!res.ok) throw new Error(`Hospitable ${path} -> ${res.status}: ${(await res.text()).slice(0, 200)}`);
  return res.json();
}

async function getAllPages(env, path, params) {
  const items = [];
  for (let page = 1; page <= 50; page++) {
    const data = await apiGet(env, path, { ...params, per_page: 100, page });
    items.push(...(data.data || []));
    const meta = data.meta || {};
    if (!meta.has_more_pages && page >= (meta.last_page || 1)) break;
  }
  return items;
}

const sum = (list) => (Array.isArray(list) ? list.reduce((s, x) => s + (x?.amount || 0), 0) : 0);
const localDate = (iso) => (iso || '').slice(0, 10); // Hospitable dates carry the property's local offset

// Reduce a verbose Hospitable reservation to just what the dashboard needs.
export function slimReservation(r) {
  const host = r.financials?.host || {};
  const taxCents = sum(host.taxes);
  const revenue = host.revenue?.amount || 0; // after platform fees, INCLUDES lodging tax
  const checkIn = localDate(r.arrival_date || r.check_in);
  const checkOut = localDate(r.departure_date || r.check_out);
  const g = r.guest || {};
  return {
    id: r.id,
    code: r.code,
    platform: r.platform,
    status: r.status || r.reservation_status?.current?.category,
    stayType: r.stay_type,
    bookingDate: localDate(r.booking_date),
    checkIn,
    checkOut,
    nights: r.nights || diffDays(checkIn, checkOut),
    guests: r.guests?.total || 0,
    guestName: [g.first_name, g.last_name ? `${g.last_name[0]}.` : ''].filter(Boolean).join(' ') || 'Guest',
    netCents: revenue - taxCents, // what you keep: tax is not income
    taxCents,
    discountCents: Math.abs(sum(host.discounts)),
  };
}

export async function fetchHospitableSnapshot(env, { today, windowStart, windowEnd }) {
  const propertyId = env.HOSPITABLE_PROPERTY_ID || '4f05e11c-f631-4f21-9a9f-282819425722';
  const out = { fetchedAt: new Date().toISOString(), reservations: [], calendarDays: [], reviews: [], unsignedAgreements: [], errors: {} };

  const reservations = await getAllPages(env, '/reservations', {
    'properties[]': propertyId, start_date: windowStart, end_date: windowEnd,
    date_query: 'checkin', 'status[]': 'accepted', include: 'financials,guest',
  });
  out.reservations = reservations.map(slimReservation);

  // The rest is best-effort: one failing call must not blank the whole page.
  const tryIt = async (key, fn) => { try { return await fn(); } catch (e) { out.errors[key] = String(e.message || e); return null; } };

  const cal = await tryIt('calendar', () => apiGet(env, `/properties/${propertyId}/calendar`, { start_date: today, end_date: addDays(today, 59) }));
  out.calendarDays = cal?.data?.days || [];

  const reviews = await tryIt('reviews', () => getAllPages(env, `/properties/${propertyId}/reviews`));
  out.reviews = (reviews || []).map((r) => ({ public: { rating: r?.public?.rating } }));

  const agreements = await tryIt('agreements', () => getAllPages(env, '/reservation-agreements', { 'status[]': 'unsigned' }));
  out.unsignedAgreements = (agreements || []).map((a) => ({ reservation_id: a.reservation_id, reservation_code: a.reservation_code, name: a.name, required: a.required !== false, status: a.status }));

  return out;
}

export function reservationWindow(today, settings) {
  const thisYear = +today.slice(0, 4);
  const candidates = [`${settings.goal_year - 1}-01-01`, `${thisYear}-01-01`, settings.channel_since, settings.discount_since];
  const windowStart = candidates.sort()[0];
  const windowEnd = `${Math.max(settings.goal_year, thisYear)}-12-31`;
  return { windowStart, windowEnd };
}
