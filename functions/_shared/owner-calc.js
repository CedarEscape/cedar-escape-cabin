// Owner dashboard calculations. Pure functions only (no network, no DB) so they
// can be unit-tested in Node. Money is handled in CENTS until the final summary.
//
// Input "slim reservations" come from owner-hospitable.js:
//   { id, code, platform, status, stayType, bookingDate, checkIn, checkOut,
//     nights, guests, guestName, netCents, taxCents, discountCents }
// where checkIn / checkOut are local 'YYYY-MM-DD' strings and
// netCents = Hospitable host revenue MINUS lodging tax (tax isn't income).

export const DEFAULTS = {
  goal_year: 2027,
  goal: 100000,
  stretch: 125000,
  targets: [9000, 10000, 7000, 6000, 7500, 10000, 11000, 9500, 6000, 8500, 7500, 8000],
  comp_threshold_pct: 10, // flag when my price is this % above the comp median
  channel_since: '2026-09-01',
  discount_since: '2026-09-01',
  cleaning_cost: 0, // dollars per completed turnover; 0 = off
  paperwork_days: 14,
  checkin_days: 14,
  links: {
    calendar: 'https://my.hospitable.com/calendar',
    pricing: 'https://my.hospitable.com/calendar',
    discounts: 'https://www.airbnb.com/hosting/listings',
  },
};

export const EXPENSE_CATEGORIES = [
  'Mortgage', 'HOA', 'Utilities / Internet', 'Insurance', 'Cleaning',
  'Supplies', 'Repairs / Hot Tub Service', 'Software', 'Taxes & Fees', 'Other',
];

const PLATFORM_LABELS = {
  airbnb: 'Airbnb', homeaway: 'Vrbo', vrbo: 'Vrbo', booking: 'Booking.com',
  direct: 'Direct', manual: 'Direct',
};
export const platformLabel = (p) => PLATFORM_LABELS[String(p || '').toLowerCase()] || 'Other';

// ---- tiny date helpers (UTC arithmetic on 'YYYY-MM-DD' strings) -----------
const toUtc = (s) => Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10));
export const addDays = (s, n) => new Date(toUtc(s) + n * 86400000).toISOString().slice(0, 10);
export const diffDays = (a, b) => Math.round((toUtc(b) - toUtc(a)) / 86400000);
const monthIndex = (s) => +s.slice(5, 7) - 1;

export function todayEastern(now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(now);
  return parts; // en-CA gives YYYY-MM-DD
}

// Spread each stay's net revenue evenly across its nights ("split by night").
function* eachNight(r) {
  const n = Math.max(1, r.nights || diffDays(r.checkIn, r.checkOut) || 1);
  const per = (r.netCents || 0) / n;
  for (let i = 0; i < n; i++) yield { date: addDays(r.checkIn, i), cents: per };
}

const isGuest = (r) => r.status === 'accepted' && r.stayType === 'guest_stay';

// Typical share of a month's target that should already be booked, by how many
// days away the month starts. Future months are NEVER flagged just for being
// empty: far-out months expect (almost) nothing.
const PACE_CURVE = [[0, 0.85], [30, 0.7], [60, 0.5], [90, 0.3]];
export function expectedFraction(daysOut) {
  if (daysOut > 90) return 0; // 3+ months out: never flagged just for being unfilled
  for (const [d, f] of PACE_CURVE) if (daysOut <= d) return f;
  return 0;
}

export function revenuePace(reservations, settings, today) {
  const year = settings.goal_year;
  const byMonth = new Array(12).fill(0);
  let bookedNights = 0;
  for (const r of reservations.filter(isGuest)) {
    for (const n of eachNight(r)) {
      if (+n.date.slice(0, 4) !== year) continue;
      byMonth[monthIndex(n.date)] += n.cents;
      bookedNights += 1;
    }
  }
  const months = byMonth.map((cents, i) => {
    const start = `${year}-${String(i + 1).padStart(2, '0')}-01`;
    const nextStart = i === 11 ? `${year + 1}-01-01` : `${year}-${String(i + 2).padStart(2, '0')}-01`;
    const end = addDays(nextStart, -1);
    const target = Number(settings.targets[i]) || 0;
    const booked = Math.round(cents / 100);
    let status; // 'past' | 'current' | 'future'
    if (end < today) status = 'past';
    else if (start <= today) status = 'current';
    else status = 'future';
    const daysOut = Math.max(0, diffDays(today, start));
    const expected = status === 'past' ? 1 : expectedFraction(daysOut);
    const behind = target > 0 && booked < target * expected && (status === 'past' || expected > 0);
    return { month: i + 1, target, booked, status, expectedFraction: expected, behind };
  });
  const totalBooked = months.reduce((s, m) => s + m.booked, 0);
  return { year, months, totalBooked, bookedNights, behindMonths: months.filter((m) => m.behind).map((m) => m.month) };
}

// Next-N-days calendar: Booked / Open / Unbookable (min-stay gaps + blocked).
export function calendarOutlook(days) {
  const out = { total: days.length, booked: 0, open: 0, unbookable: 0, gapNights: 0, blockedNights: 0, gaps: [] };
  let run = [];
  const flush = (touchesEnd) => {
    if (!run.length) return;
    const minStay = Math.max(1, run[0].min_stay || 1);
    if (run.length >= minStay || touchesEnd) out.open += run.length;
    else {
      out.unbookable += run.length;
      out.gapNights += run.length;
      out.gaps.push({ from: run[0].date, nights: run.length, minStay });
    }
    run = [];
  };
  for (const d of days) {
    const st = d.status || {};
    if (st.reason === 'RESERVED') { flush(false); out.booked += 1; }
    else if (st.available) run.push(d);
    else { flush(false); out.unbookable += 1; out.blockedNights += 1; }
  }
  flush(true); // a run reaching the end of the window continues past it
  return out;
}

export function pricingWatch(latest, settings) {
  if (!latest) return null;
  const mine = latest.my_price_cents, comp = latest.comp_median_cents;
  if (!mine || !comp) return null;
  const diff = mine - comp;
  const pct = Math.round((diff / comp) * 100);
  return {
    stayFrom: latest.stay_from, stayTo: latest.stay_to, loggedOn: latest.logged_on,
    mine: Math.round(mine / 100), comp: Math.round(comp / 100),
    diff: Math.round(diff / 100), pct,
    over: pct >= settings.comp_threshold_pct,
    under: pct <= -settings.comp_threshold_pct,
  };
}

export function channelMix(reservations, since) {
  const counts = {};
  for (const r of reservations.filter(isGuest)) {
    if (r.checkIn < since) continue;
    const l = platformLabel(r.platform);
    counts[l] = (counts[l] || 0) + 1;
  }
  const order = ['Airbnb', 'Vrbo', 'Direct', 'Booking.com', 'Other'];
  return order.filter((k) => counts[k]).map((k) => ({ channel: k, stays: counts[k] }));
}

export function discountAudit(reservations, since) {
  let cents = 0, count = 0;
  const byPlatform = {};
  for (const r of reservations.filter(isGuest)) {
    if ((r.bookingDate || '') < since || !r.discountCents) continue;
    cents += r.discountCents; count += 1;
    const l = platformLabel(r.platform);
    byPlatform[l] = (byPlatform[l] || 0) + r.discountCents;
  }
  let top = null;
  for (const [k, v] of Object.entries(byPlatform)) if (!top || v > top[1]) top = [k, v];
  const topShare = top && cents ? top[1] / cents : 0;
  return { total: Math.round(cents / 100), count, topPlatform: topShare > 0.5 ? top[0] : null };
}

export function ratingSummary(reviews) {
  const rated = reviews.map((r) => Number(r?.public?.rating)).filter((n) => n > 0);
  if (!rated.length) return { avg: null, count: 0 };
  return { avg: Math.round((rated.reduce((a, b) => a + b, 0) / rated.length) * 10) / 10, count: rated.length };
}

// New bookings made in the last 7 days (by booking date), for the Monday recap.
export function weeklyRecap(reservations, today) {
  const from = addDays(today, -7);
  const fresh = reservations.filter((r) => isGuest(r) && r.bookingDate && r.bookingDate >= from && r.bookingDate <= today);
  return { from, bookings: fresh.length, nights: fresh.reduce((a, r) => a + r.nights, 0), net: Math.round(fresh.reduce((a, r) => a + r.netCents, 0) / 100),
    stays: fresh.map((r) => ({ guest: r.guestName, checkIn: r.checkIn, nights: r.nights, channel: platformLabel(r.platform) })).sort((a, b) => a.checkIn.localeCompare(b.checkIn)) };
}

export function upcomingCheckIns(reservations, today, days) {
  const end = addDays(today, days);
  return reservations
    .filter((r) => isGuest(r) && r.checkIn >= today && r.checkIn <= end)
    .sort((a, b) => a.checkIn.localeCompare(b.checkIn))
    .map((r) => ({ code: r.code, guest: r.guestName, checkIn: r.checkIn, nights: r.nights, guests: r.guests, channel: platformLabel(r.platform) }));
}

export function missingPaperwork(unsignedAgreements, reservations, today, days) {
  const byId = new Map(reservations.map((r) => [r.id, r]));
  const end = addDays(today, days);
  const rows = [];
  for (const a of unsignedAgreements) {
    if (!a.required) continue;
    const r = byId.get(a.reservation_id);
    if (!r || !isGuest(r) || r.checkIn < today || r.checkIn > end) continue;
    rows.push({ code: r.code, guest: r.guestName, checkIn: r.checkIn, doc: a.name || 'Agreement', channel: platformLabel(r.platform) });
  }
  return rows.sort((a, b) => a.checkIn.localeCompare(b.checkIn));
}

export function taxSummary(reservations, year, today) {
  const remitPlatforms = new Set(['direct', 'manual', 'homeaway', 'vrbo', 'booking']);
  const rows = [];
  const byChannel = {};
  let rentalDays = 0, personalDays = 0;
  for (const r of reservations) {
    if (r.status !== 'accepted') continue;
    const inYear = (d) => +d.slice(0, 4) === year;
    // Count nights falling inside the year.
    let nightsInYear = 0;
    for (let i = 0; i < Math.max(1, r.nights); i++) if (inYear(addDays(r.checkIn, i))) nightsInYear += 1;
    if (r.stayType === 'guest_stay') rentalDays += nightsInYear;
    else personalDays += nightsInYear;
    if (r.stayType !== 'guest_stay' || !inYear(r.checkIn)) continue;
    if (!remitPlatforms.has(String(r.platform).toLowerCase())) continue;
    const label = platformLabel(r.platform);
    byChannel[label] = (byChannel[label] || 0) + (r.taxCents || 0);
    rows.push({ checkIn: r.checkIn, checkOut: r.checkOut, nights: r.nights, channel: label, code: r.code, guest: r.guestName, net: (r.netCents || 0) / 100, tax: (r.taxCents || 0) / 100 });
  }
  const limit = Math.max(14, Math.floor(rentalDays * 0.1));
  return {
    year,
    collected: Math.round(Object.values(byChannel).reduce((a, b) => a + b, 0)) / 100,
    byChannel: Object.entries(byChannel).map(([channel, c]) => ({ channel, collected: Math.round(c) / 100 })),
    personalDays, rentalDays, personalLimit: limit,
    personalPct: Math.min(100, Math.round((personalDays / limit) * 100)),
    rows: rows.sort((a, b) => a.checkIn.localeCompare(b.checkIn)),
  };
}

// ---- expenses ----------------------------------------------------------------
// Recurring entries expand on the fly: no rows are written, so editing a
// recurring entry instantly corrects past and future months.
export function expandRecurring(recurring, from, to) {
  const out = [];
  for (const rec of recurring) {
    if (!rec.active) continue;
    const startYear = +from.slice(0, 4), endYear = +to.slice(0, 4);
    for (let y = startYear; y <= endYear; y++) {
      for (let m = 1; m <= 12; m++) {
        if (rec.frequency === 'annual' && m !== rec.month) continue;
        const day = Math.min(rec.day_of_month || 1, 28);
        const date = `${y}-${String(m).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
        if (date < from || date > to) continue;
        if (rec.start_date && date < rec.start_date) continue;
        if (rec.end_date && date > rec.end_date) continue;
        out.push({ date, category: rec.category, description: rec.description || '', amount_cents: rec.amount_cents, recurring_id: rec.id });
      }
    }
  }
  return out;
}

// Month-by-month: what you keep from bookings vs. the bills due that month (goal year).
export function cashflow(reservations, expenses, recurring, settings, pace, today) {
  const year = pace.year, cleaning = Number(settings.cleaning_cost) || 0;
  const guest = reservations.filter(isGuest);
  const row = (y, mo, booked, target, status, lead) => {
    const start = `${y}-${String(mo).padStart(2, '0')}-01`;
    const end = addDays(mo === 12 ? `${y + 1}-01-01` : `${y}-${String(mo + 1).padStart(2, '0')}-01`, -1);
    const items = [...expenses.filter((e) => e.date >= start && e.date <= end), ...expandRecurring(recurring, start, end)];
    const turns = guest.filter((r) => r.checkOut >= start && r.checkOut <= end).length;
    if (cleaning > 0 && turns > 0) items.push({ category: 'Cleaning', description: `${turns} turnovers`, amount_cents: Math.round(cleaning * 100) * turns });
    const byCat = {};
    for (const e of items) { const k = (e.description && !e.description.startsWith('Auto:') ? e.description : e.category).replace(/ \(about\)$/, ''); byCat[k] = (byCat[k] || 0) + e.amount_cents; }
    const lines = Object.entries(byCat).map(([category, c]) => ({ category, amount: Math.round(c) / 100 })).sort((a, b) => b.amount - a.amount);
    const bills = lines.reduce((a, l) => a + l.amount, 0);
    return { year: y, month: mo, lead: !!lead, status, booked, target, bills: Math.round(bills * 100) / 100, left: Math.round((booked - bills) * 100) / 100, coverage: bills > 0 ? Math.round((booked / bills) * 100) : null, lines };
  };
  const months = pace.months.map((m) => row(year, m.month, m.booked, m.target, m.status, false));
  // If today is before the goal year, also show the current month so "this month" is visible now.
  const ty = +today.slice(0, 4), tm = +today.slice(5, 7);
  const lead = [];
  if (ty < year) {
    let cents = 0;
    for (const r of guest) for (const n of eachNight(r)) if (+n.date.slice(0, 4) === ty && +n.date.slice(5, 7) === tm) cents += n.cents;
    lead.push(row(ty, tm, Math.round(cents / 100), 0, 'current', true));
  }
  const sum = (k) => Math.round(months.reduce((a, m) => a + m[k], 0));
  return { year, months: [...lead, ...months], totals: { booked: sum('booked'), bills: sum('bills'), left: sum('left') }, hasBills: [...lead, ...months].some((m) => m.bills > 0) };
}

export function profitSnapshot(reservations, expenses, recurring, settings, today) {
  const year = +today.slice(0, 4);
  const from = `${year}-01-01`;
  let earned = 0;
  let turnovers = 0;
  for (const r of reservations.filter(isGuest)) {
    for (const n of eachNight(r)) if (n.date >= from && n.date <= today) earned += n.cents;
    if (r.checkOut >= from && r.checkOut <= today) turnovers += 1;
  }
  const all = [
    ...expenses.filter((e) => e.date >= from && e.date <= today),
    ...expandRecurring(recurring, from, today),
  ];
  const cleaning = Number(settings.cleaning_cost) || 0;
  if (cleaning > 0 && turnovers > 0) {
    all.push({ date: today, category: 'Cleaning', description: `Auto: ${turnovers} turnovers x $${cleaning}`, amount_cents: Math.round(cleaning * 100) * turnovers, auto: true });
  }
  const byCategory = {};
  for (const e of all) byCategory[e.category] = (byCategory[e.category] || 0) + e.amount_cents;
  const categories = EXPENSE_CATEGORIES.map((c) => ({ category: c, total: Math.round((byCategory[c] || 0)) / 100 }));
  for (const c of Object.keys(byCategory)) if (!EXPENSE_CATEGORIES.includes(c)) categories.push({ category: c, total: byCategory[c] / 100 });
  const expenseTotal = Object.values(byCategory).reduce((a, b) => a + b, 0) / 100;
  const hasExpenses = all.length > 0;
  return {
    year, revenueYtd: Math.round(earned / 100), turnovers, categories, expenseTotal,
    hasExpenses, realProfit: hasExpenses ? Math.round(earned / 100 - expenseTotal) : null,
  };
}

export function buildSummary({ reservations, calendarDays, reviews, unsignedAgreements, settings, expenses, recurring, priceLog, today, fetchedAt }) {
  const s = { ...DEFAULTS, ...settings, links: { ...DEFAULTS.links, ...(settings.links || {}) } };
  const pace = revenuePace(reservations, s, today);
  const outlook = calendarOutlook(calendarDays);
  const pricing = pricingWatch(priceLog[0], s);
  const discounts = discountAudit(reservations, s.discount_since);
  const rating = ratingSummary(reviews);
  const goalPct = s.goal ? Math.round((pace.totalBooked / s.goal) * 100) : 0;
  const avgKept = pace.bookedNights ? Math.round((pace.months.reduce((a, m) => a + m.booked, 0)) / pace.bookedNights) : 0;
  const paperwork = missingPaperwork(unsignedAgreements, reservations, today, s.paperwork_days);
  const checkins = upcomingCheckIns(reservations, today, s.checkin_days);

  const actions = [];
  if (pricing && pricing.over) actions.push({ id: 'pricing', title: 'Review pricing', pricing, link: s.links.pricing });
  if (outlook.open > 0) actions.push({ id: 'open', title: 'Fill open nights', open: outlook.open, link: s.links.calendar });
  if (outlook.unbookable > 0) actions.push({ id: 'gaps', title: 'Fix unbookable gaps', nights: outlook.unbookable, gapNights: outlook.gapNights, blockedNights: outlook.blockedNights, link: s.links.calendar });
  if (discounts.total > 0) actions.push({ id: 'discounts', title: 'Audit discounts', discounts, since: s.discount_since, link: s.links.discounts });

  const behindList = pace.months.filter((m) => m.behind);
  return {
    today, fetchedAt,
    settings: { goal_year: s.goal_year, goal: s.goal, stretch: s.stretch, targets: s.targets, comp_threshold_pct: s.comp_threshold_pct, cleaning_cost: s.cleaning_cost, channel_since: s.channel_since, discount_since: s.discount_since, links: s.links },
    actions,
    kpis: {
      booked: pace.totalBooked, goal: s.goal, stretch: s.stretch, goalPct, avgKept,
      rating, next60: { booked: outlook.booked, open: outlook.open, unbookable: outlook.unbookable, total: outlook.total },
    },
    pace: { ...pace, behindLabel: behindList.length ? `Behind target: ${behindList.map((m) => MONTH_NAMES[m.month - 1]).join(', ')}.` : null },
    pricing, outlook, channels: channelMix(reservations, s.channel_since),
    profit: profitSnapshot(reservations, expenses, recurring, s, today),
    watchlist: { paperwork, checkins, discountReview: { total: discounts.total, count: discounts.count } },
    taxes: taxSummary(reservations, +today.slice(0, 4), today),
    recap: weeklyRecap(reservations, today),
    cashflow: cashflow(reservations, expenses, recurring, s, pace, today),
  };
}

const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
