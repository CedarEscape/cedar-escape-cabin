// SAMPLE data for previewing the dashboard layout. Only used when OWNER_DEMO=1 is
// set (local dev / preview) AND the request has ?demo=1. Never used in production.
const R = (id, checkIn, checkOut, nights, platform, net, extra = {}) => ({
  id, code: id.toUpperCase(), platform, status: 'accepted', stayType: 'guest_stay', bookingDate: '2026-10-05',
  checkIn, checkOut, nights, guests: 6, guestName: 'Sample G.', netCents: net * 100, taxCents: 0, discountCents: 0, ...extra,
});

export function demoHospitable(today) {
  const reservations = [
    R('s1', '2026-09-12', '2026-09-15', 3, 'airbnb', 2100, { discountCents: 120000 }),
    R('s2', '2026-09-26', '2026-09-28', 2, 'airbnb', 1400),
    R('s3', '2026-10-09', '2026-10-12', 3, 'homeaway', 2300, { taxCents: 21000 }),
    R('s4', '2026-10-23', '2026-10-25', 2, 'airbnb', 1700, { discountCents: 190000 }),
    R('s5', '2026-11-06', '2026-11-08', 2, 'direct', 1900, { taxCents: 15000 }),
    R('s6', '2026-11-13', '2026-11-16', 3, 'airbnb', 2200, { discountCents: 147200 }),
    R('s7', '2026-12-04', '2026-12-06', 2, 'homeaway', 1800, { taxCents: 16000 }),
    R('s8', '2026-12-18', '2026-12-21', 3, 'airbnb', 2600),
    R('j1', '2027-01-02', '2027-01-05', 3, 'airbnb', 2400),
    R('j2', '2027-01-09', '2027-01-12', 3, 'airbnb', 2600),
    R('j3', '2027-01-16', '2027-01-18', 2, 'airbnb', 1500),
    R('j4', '2027-01-22', '2027-01-24', 2, 'homeaway', 1500, { taxCents: 14000 }),
    R('f1', '2027-02-05', '2027-02-07', 2, 'airbnb', 1100),
    R('f2', '2027-02-19', '2027-02-21', 2, 'direct', 1200, { taxCents: 9000 }),
    R('m1', '2027-05-14', '2027-05-17', 3, 'homeaway', 3000, { taxCents: 24000 }),
    R('u1', '2027-06-04', '2027-06-06', 2, 'booking', 1500, { taxCents: 12000 }),
    { ...R('own', '2027-03-10', '2027-03-14', 4, 'direct', 0), stayType: 'owner_stay' },
  ];
  const start = today;
  const calendarDays = [];
  const booked = (i) => i <= 6 || (i >= 20 && i <= 25) || (i >= 33 && i <= 38) || (i >= 52 && i <= 55);
  for (let i = 0; i < 60; i++) {
    const d = new Date(Date.parse(start) + i * 86400000).toISOString().slice(0, 10);
    let st = { reason: 'AVAILABLE', available: true };
    if (booked(i)) st = { reason: 'RESERVED', available: false };
    else if (i === 30) st = { reason: 'BLOCKED', available: false };
    calendarDays.push({ date: d, min_stay: i >= 8 && i <= 9 ? 3 : 2, status: st });
  }
  return {
    fetchedAt: new Date().toISOString(), today, win: {}, reservations, calendarDays,
    reviews: [5, 5, 5, 5].map((rating) => ({ public: { rating } })),
    unsignedAgreements: [{ reservation_id: 'j4', name: 'Rental Agreement', required: true }],
    errors: {},
  };
}

export const demoExpenses = () => [];
export const demoPriceLog = () => [{ logged_on: '2027-01-26', stay_from: '2027-02-05', stay_to: '2027-02-07', my_price_cents: 196900, comp_median_cents: 165000, note: '' }];
