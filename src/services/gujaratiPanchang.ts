export interface GujaratiPanchangDay {
  ymd: string;
  vikramSamvat: number;
  gujaratiMonth: string;
  gujaratiMonthEn: string;
  pakshaGuj: 'સુદ' | 'વદ';
  pakshaEn: 'Shukla' | 'Krishna';
  tithiNumber: number; // 1..30
  tithiInPaksha: number; // 1..15
  tithiNameGuj: string;
  tithiNameEn: string;
  shortBadge: string; // e.g. "સુદ ૧૧", "પૂનમ", "અમાસ"
  vaarGuj: string;
  vaarEn: string;
  nakshatraGuj: string;
  nakshatraEn: string;
  festivals: string[];
  publicHolidays: string[];
  isAuspicious: boolean;
  fullGujaratiLabel: string;
  fullEnglishLabel: string;
}

const DEG_TO_RAD = Math.PI / 180;

const GUJ_DIGITS = ['૦', '૧', '૨', '૩', '૪', '૫', '૬', '૭', '૮', '૯'];

function toGujDigits(n: number): string {
  return String(n)
    .split('')
    .map((ch) => (ch >= '0' && ch <= '9' ? GUJ_DIGITS[Number(ch)] : ch))
    .join('');
}

const VAAR_GUJ = ['રવિવાર', 'સોમવાર', 'મંગળવાર', 'બુધવાર', 'ગુરુવાર', 'શુક્રવાર', 'શનિવાર'];
const VAAR_EN = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

const GUJ_MONTHS: { guj: string; en: string }[] = [
  { guj: 'ચૈત્ર', en: 'Chaitra' }, // index 0: Sun in Meena (~330..360) before Amavasya -> Mesha
  { guj: 'વૈશાખ', en: 'Vaishakh' },
  { guj: 'જેઠ', en: 'Jeth' },
  { guj: 'અષાઢ', en: 'Ashadh' },
  { guj: 'શ્રાવણ', en: 'Shravan' },
  { guj: 'ભાદરવો', en: 'Bhadarvo' },
  { guj: 'આસો', en: 'Aso' },
  { guj: 'કારતક', en: 'Kartak' },
  { guj: 'માગશર', en: 'Magshar' },
  { guj: 'પોષ', en: 'Posh' },
  { guj: 'મહા', en: 'Maha' },
  { guj: 'ફાગણ', en: 'Fagan' },
];

const TITHI_NAMES_GUJ = [
  'એકમ',
  'બીજ',
  'ત્રીજ',
  'ચોથ',
  'પાંચમ',
  'છઠ્ઠ',
  'સાતમ',
  'આઠમ',
  'નોમ',
  'દશમ',
  'અગિયારસ',
  'બારસ',
  'તેરસ',
  'ચૌદશ',
  'પૂનમ',
];

const TITHI_NAMES_EN = [
  'Ekam (Pratipada)',
  'Beej (Dwitiya)',
  'Trij (Tritiya)',
  'Choth (Chaturthi)',
  'Pancham (Panchami)',
  'Chhath (Shashthi)',
  'Satam (Saptami)',
  'Aatham (Ashtami)',
  'Nom (Navami)',
  'Dasham (Dashami)',
  'Ekadashi',
  'Baras (Dwadashi)',
  'Teras (Trayodashi)',
  'Chaudash (Chaturdashi)',
  'Poonam (Purnima)',
];

const NAKSHATRA_LIST: [string, string][] = [
  ['અશ્વિની', 'Ashwini'],
  ['ભરણી', 'Bharani'],
  ['કૃત્તિકા', 'Krittika'],
  ['રોહિણી', 'Rohini'],
  ['મૃગશીર્ષ', 'Mrigashira'],
  ['આર્દ્રા', 'Ardra'],
  ['પુનર્વસુ', 'Punarvasu'],
  ['પુષ્ય', 'Pushya'],
  ['આશ્લેષા', 'Ashlesha'],
  ['મઘા', 'Magha'],
  ['પૂર્વા ફાલ્ગુની', 'Purva Phalguni'],
  ['ઉત્તરા ફાલ્ગુની', 'Uttara Phalguni'],
  ['હસ્ત', 'Hasta'],
  ['ચિત્રા', 'Chitra'],
  ['સ્વાતિ', 'Swati'],
  ['વિશાખા', 'Vishakha'],
  ['અનુરાધા', 'Anuradha'],
  ['જ્યેષ્ઠા', 'Jyeshtha'],
  ['મૂળ', 'Mula'],
  ['પૂર્વાષાઢા', 'Purva Ashadha'],
  ['ઉત્તરાષાઢા', 'Uttara Ashadha'],
  ['શ્રવણ', 'Shravana'],
  ['ધનિષ્ઠા', 'Dhanishta'],
  ['શતભિષા', 'Shatabhisha'],
  ['પૂર્વા ભાદ્રપદ', 'Purva Bhadrapada'],
  ['ઉત્તરા ભાદ્રપદ', 'Uttara Bhadrapada'],
  ['રેવતી', 'Revati'],
];

function norm360(deg: number): number {
  const x = deg % 360;
  return x < 0 ? x + 360 : x;
}

/**
 * Julian Day at 01:00 UTC (~06:30 AM IST sunrise) for given Gregorian Y-M-D.
 */
function toJulianDaySunriseIST(year: number, month: number, day: number): number {
  let y = year;
  let m = month;
  if (m <= 2) {
    y -= 1;
    m += 12;
  }
  const A = Math.floor(y / 100);
  const B = 2 - A + Math.floor(A / 4);
  // + 0.54167 gives ~01:00 UTC (6:30 AM IST) from noon JD integer shift
  return Math.floor(365.25 * (y + 4716)) + Math.floor(30.6001 * (m + 1)) + day + B - 1524.5 + 1 / 24;
}

function getLahiriAyanamsa(jd: number): number {
  const T = (jd - 2451545.0) / 36525.0;
  return 23.853 + 1.39604 * T;
}

function getSolarLongitude(jd: number): number {
  const T = (jd - 2451545.0) / 36525.0;
  const L0 = norm360(280.46646 + 36000.76983 * T + 0.0003032 * T * T);
  const M = norm360(357.52911 + 35999.05029 * T - 0.0001537 * T * T);
  const Mrad = M * DEG_TO_RAD;
  const C =
    (1.914602 - 0.004817 * T - 0.000014 * T * T) * Math.sin(Mrad) +
    (0.019993 - 0.000101 * T) * Math.sin(2 * Mrad) +
    0.000289 * Math.sin(3 * Mrad);
  return norm360(L0 + C);
}

function getLunarLongitude(jd: number): number {
  const T = (jd - 2451545.0) / 36525.0;
  const Lp = norm360(218.3164477 + 481267.88123421 * T - 0.0015786 * T * T);
  const D = norm360(297.8501921 + 445267.1114034 * T - 0.0018819 * T * T);
  const M = norm360(357.5291092 + 35999.0502909 * T - 0.0001536 * T * T);
  const Mp = norm360(134.9633964 + 477198.8675055 * T + 0.0087414 * T * T);
  const F = norm360(93.272095 + 483202.0175233 * T - 0.0036539 * T * T);

  const Dr = D * DEG_TO_RAD;
  const Mr = M * DEG_TO_RAD;
  const Mpr = Mp * DEG_TO_RAD;
  const Fr = F * DEG_TO_RAD;

  const corr =
    6.288774 * Math.sin(Mpr) +
    1.274027 * Math.sin(2 * Dr - Mpr) +
    0.658314 * Math.sin(2 * Dr) +
    0.213618 * Math.sin(2 * Mpr) -
    0.185116 * Math.sin(Mr) -
    0.114332 * Math.sin(2 * Fr) +
    0.058793 * Math.sin(2 * Dr - 2 * Mpr) +
    0.057066 * Math.sin(2 * Dr - Mr - Mpr) +
    0.053322 * Math.sin(2 * Dr + Mpr) +
    0.045758 * Math.sin(2 * Dr - Mr) -
    0.040923 * Math.sin(Mr - Mpr);

  return norm360(Lp + corr);
}

function getFestivalsAndHolidaysForDay(params: {
  monthIndex: number; // 0=Chaitra..11=Fagan
  pakshaEn: 'Shukla' | 'Krishna';
  tithiInPaksha: number;
  gregorianMonth: number;
  gregorianDay: number;
  dayOfWeek: number;
}): { festivals: string[]; publicHolidays: string[] } {
  const { monthIndex, pakshaEn, tithiInPaksha, gregorianMonth, gregorianDay, dayOfWeek } = params;
  const items: string[] = [];
  const holidays: string[] = [];

  // Recurring monthly devotional observances
  if (pakshaEn === 'Shukla' && tithiInPaksha === 2) items.push('રામાપીર બીજ');
  if (tithiInPaksha === 11) {
    if (monthIndex === 7 && pakshaEn === 'Krishna') items.push('ઉત્પત્તિ એકાદશી');
    else if (monthIndex === 8 && pakshaEn === 'Shukla') items.push('મોક્ષદા એકાદશી / ગીતા જયંતી');
    else items.push('એકાદશી (Ekadashi)');
  }
  if (pakshaEn === 'Shukla' && tithiInPaksha === 15) items.push('પૂનમ (Poonam)');
  if (pakshaEn === 'Krishna' && tithiInPaksha === 15) items.push('અમાસ (Amavasya)');
  if (pakshaEn === 'Shukla' && tithiInPaksha === 4) items.push('વિનાયક ચોથ');
  if (pakshaEn === 'Krishna' && tithiInPaksha === 4) items.push('સંકષ્ટ ચતુર્થી');
  if (tithiInPaksha === 13) {
    if (dayOfWeek === 0) items.push('રવિ પ્રદોષ');
    else if (dayOfWeek === 1) items.push('સોમ પ્રદોષ');
    else items.push('પ્રદોષ વ્રત');
  }
  if (pakshaEn === 'Krishna' && tithiInPaksha === 14) items.push('શિવરાત્રિ');
  if (monthIndex === 7 && pakshaEn === 'Krishna' && tithiInPaksha === 8) items.push('કાળ ભૈરવ જયંતી');
  if (monthIndex === 8 && pakshaEn === 'Shukla' && tithiInPaksha === 15) items.push('શ્રી દત્તાત્રેય જયંતી');

  // Major Annual Gujarati & Hindu Festivals (Amanta monthIndex: 0=Chaitra..11=Fagan)
  if (monthIndex === 0 && pakshaEn === 'Shukla' && tithiInPaksha === 1) items.push('ચૈત્રી નવરાત્રિ પ્રારંભ');
  if (monthIndex === 0 && pakshaEn === 'Shukla' && tithiInPaksha === 9) {
    items.push('શ્રી રામ નવમી (Ram Navami)');
    holidays.push('શ્રી રામ નવમી રજા');
  }
  if (monthIndex === 0 && pakshaEn === 'Shukla' && tithiInPaksha === 15) items.push('હનુમાન જયંતી');
  if (monthIndex === 1 && pakshaEn === 'Shukla' && tithiInPaksha === 3) items.push('અખાત્રીજ (Akshaya Tritiya)');
  if (monthIndex === 3 && pakshaEn === 'Shukla' && tithiInPaksha === 15) items.push('ગુરુ પૂર્ણિમા (Guru Purnima)');
  if (monthIndex === 4 && pakshaEn === 'Shukla' && tithiInPaksha === 15) {
    items.push('રક્ષાબંધન (Raksha Bandhan)');
    holidays.push('રક્ષાબંધન રજા');
  }
  if (monthIndex === 4 && pakshaEn === 'Krishna' && tithiInPaksha === 8) {
    items.push('જન્માષ્ટમી (Janmashtami)');
    holidays.push('જન્માષ્ટમી જાહેર રજા');
  }
  if (monthIndex === 5 && pakshaEn === 'Shukla' && tithiInPaksha === 4) items.push('ગણેશ ચતુર્થી');
  if (monthIndex === 5 && pakshaEn === 'Shukla' && tithiInPaksha === 10) items.push('બાબા રામદેવપીર દશમ');
  if (monthIndex === 6 && pakshaEn === 'Shukla' && tithiInPaksha === 1) items.push('નવરાત્રિ પ્રારંભ (Navratri)');
  if (monthIndex === 6 && pakshaEn === 'Shukla' && tithiInPaksha === 8) items.push('મહાઅષ્ટમી');
  if (monthIndex === 6 && pakshaEn === 'Shukla' && tithiInPaksha === 10) {
    items.push('દશેરા / વિજયાદશમી');
    holidays.push('દશેરા જાહેર રજા');
  }
  if (monthIndex === 6 && pakshaEn === 'Shukla' && tithiInPaksha === 15) items.push('શરદ પૂનમ (Sharad Purnima)');
  if (monthIndex === 6 && pakshaEn === 'Krishna' && tithiInPaksha === 13) items.push('ધનતેરસ (Dhanteras)');
  if (monthIndex === 6 && pakshaEn === 'Krishna' && tithiInPaksha === 15) {
    items.push('દિવાળી (Diwali)');
    holidays.push('દિવાળી જાહેર રજા');
  }
  if (monthIndex === 7 && pakshaEn === 'Shukla' && tithiInPaksha === 1) {
    items.push('બેસતું વર્ષ / નૂતન વર્ષાભિનંદન');
    holidays.push('બેસતું વર્ષ રજા');
  }
  if (monthIndex === 7 && pakshaEn === 'Shukla' && tithiInPaksha === 2) {
    items.push('ભાઈબીજ');
    holidays.push('ભાઈબીજ રજા');
  }
  if (monthIndex === 7 && pakshaEn === 'Shukla' && tithiInPaksha === 5) items.push('લાભ પાંચમ');
  if (monthIndex === 7 && pakshaEn === 'Shukla' && tithiInPaksha === 11) items.push('દેવ દિવાળી / તુલસી વિવાહ');
  if (monthIndex === 10 && pakshaEn === 'Shukla' && tithiInPaksha === 5) items.push('વસંત પંચમી');
  if (monthIndex === 10 && pakshaEn === 'Krishna' && tithiInPaksha === 14) {
    items.push('મહાશિવરાત્રિ (Maha Shivratri)');
    holidays.push('મહાશિવરાત્રિ રજા');
  }
  if (monthIndex === 11 && pakshaEn === 'Shukla' && tithiInPaksha === 15) items.push('હોળી (Holi)');
  if (monthIndex === 11 && pakshaEn === 'Krishna' && tithiInPaksha === 1) {
    items.push('ધૂળેટી');
    holidays.push('ધૂળેટી જાહેર રજા');
  }

  // Fixed solar & national/bank holidays
  if (gregorianMonth === 1 && gregorianDay === 14) {
    items.push('ઉત્તરાયણ / મકર સંક્રાંતિ');
    holidays.push('ઉત્તરાયણ જાહેર રજા');
  }
  if (gregorianMonth === 1 && gregorianDay === 26) {
    items.push('પ્રજાસત્તાક દિન');
    holidays.push('પ્રજાસત્તાક દિન (26 Jan)');
  }
  if (gregorianMonth === 5 && gregorianDay === 1) {
    items.push('ગુજરાત સ્થાપના દિન');
    holidays.push('ગુજરાત સ્થાપના દિન રજા');
  }
  if (gregorianMonth === 8 && gregorianDay === 15) {
    items.push('સ્વાતંત્ર્ય દિન');
    holidays.push('સ્વાતંત્ર્ય દિન (15 Aug)');
  }
  if (gregorianMonth === 10 && gregorianDay === 2) {
    items.push('ગાંધી જયંતી');
    holidays.push('ગાંધી જયંતી (2 Oct)');
  }
  if (gregorianMonth === 12 && gregorianDay === 25) {
    items.push('નાતાલ (Christmas)');
    holidays.push('નાતાલ જાહેર રજા');
  }

  if (dayOfWeek === 6) {
    const satOrdinal = Math.ceil(gregorianDay / 7);
    if (satOrdinal === 2) holidays.push('મહિનાનો બીજો શનિવાર');
    else if (satOrdinal === 4) holidays.push('મહિનાનો ચોથો શનિવાર');
  }

  return { festivals: items, publicHolidays: holidays };
}

export function getGujaratiPanchangForYmd(ymd: string): GujaratiPanchangDay {
  const parts = ymd.split('-').map(Number);
  const year = parts[0] || new Date().getFullYear();
  const month = parts[1] || 1;
  const day = parts[2] || 1;

  const jd = toJulianDaySunriseIST(year, month, day);
  const ayanamsa = getLahiriAyanamsa(jd);
  const sunTrop = getSolarLongitude(jd);
  const moonTrop = getLunarLongitude(jd);

  const sunSidereal = norm360(sunTrop - ayanamsa);
  const moonSidereal = norm360(moonTrop - ayanamsa);

  const diff = norm360(moonTrop - sunTrop);
  const tithiNumber = Math.min(30, Math.max(1, Math.floor(diff / 12) + 1));
  const isShukla = tithiNumber <= 15;
  const pakshaEn: 'Shukla' | 'Krishna' = isShukla ? 'Shukla' : 'Krishna';
  const pakshaGuj: 'સુદ' | 'વદ' = isShukla ? 'સુદ' : 'વદ';
  const tithiInPaksha = isShukla ? tithiNumber : tithiNumber - 15;

  const tithiNameGuj =
    tithiNumber === 30
      ? 'અમાસ'
      : tithiNumber === 15
        ? 'પૂનમ'
        : TITHI_NAMES_GUJ[tithiInPaksha - 1];
  const tithiNameEn =
    tithiNumber === 30
      ? 'Amas (Amavasya)'
      : tithiNumber === 15
        ? 'Poonam (Purnima)'
        : TITHI_NAMES_EN[tithiInPaksha - 1];

  const shortBadge =
    tithiNumber === 15
      ? 'પૂનમ'
      : tithiNumber === 30
        ? 'અમાસ'
        : `${pakshaGuj} ${toGujDigits(tithiInPaksha)}`;

  // Approximate Amanta Gujarati Lunar Month from Solar Rashi at the start of this lunar month
  // Subtracting lunar phase progress in days (~diff / 12.19 deg/day)
  const lunarAgeDeg = diff;
  const sunAtNewMoon = norm360(sunSidereal - lunarAgeDeg / 12.37);
  // Sun in Meena (330..360) -> Chaitra (0); Mesha (0..30) -> Vaishakh (1); etc.
  const sunRashi = Math.floor(sunAtNewMoon / 30); // 0=Mesha..11=Meena
  const gujMonthIdx = (sunRashi + 1) % 12; // 0=Chaitra..11=Fagan
  const monthMeta = GUJ_MONTHS[gujMonthIdx] || GUJ_MONTHS[0];

  // Gujarati Vikram Samvat rolls over on Kartak Sud 1 (gujMonthIdx === 7)
  // For Kartak(7), Magshar(8), Posh(9) in late Gregorian year -> year + 57
  // For Posh(9), Maha(10), Fagan(11), Chaitra(0)..Aso(6) in early Gregorian year -> year + 56
  const vikramSamvat = month >= 9 && gujMonthIdx >= 7 && gujMonthIdx <= 10 ? year + 57 : year + 56;

  const nakIdx = Math.min(26, Math.max(0, Math.floor(moonSidereal / (360 / 27))));
  const [nakshatraGuj, nakshatraEn] = NAKSHATRA_LIST[nakIdx];

  const dateObj = new Date(year, month - 1, day);
  const dow = dateObj.getDay();
  const vaarGuj = VAAR_GUJ[dow];
  const vaarEn = VAAR_EN[dow];

  const { festivals, publicHolidays } = getFestivalsAndHolidaysForDay({
    monthIndex: gujMonthIdx,
    pakshaEn,
    tithiInPaksha,
    gregorianMonth: month,
    gregorianDay: day,
    dayOfWeek: dow,
  });

  const isAuspicious =
    tithiInPaksha === 11 ||
    tithiInPaksha === 15 ||
    (pakshaEn === 'Shukla' && (tithiInPaksha === 2 || tithiInPaksha === 5)) ||
    festivals.length > 0;

  return {
    ymd,
    vikramSamvat,
    gujaratiMonth: monthMeta.guj,
    gujaratiMonthEn: monthMeta.en,
    pakshaGuj,
    pakshaEn,
    tithiNumber,
    tithiInPaksha,
    tithiNameGuj,
    tithiNameEn,
    shortBadge,
    vaarGuj,
    vaarEn,
    nakshatraGuj,
    nakshatraEn,
    festivals,
    publicHolidays,
    isAuspicious,
    fullGujaratiLabel: `વિ.સં. ${toGujDigits(vikramSamvat)} • ${monthMeta.guj} ${pakshaGuj} ${tithiNameGuj} • ${vaarGuj}`,
    fullEnglishLabel: `VS ${vikramSamvat} • ${monthMeta.en} ${pakshaEn} ${tithiNameEn} • ${nakshatraEn}`,
  };
}

export interface MonthObservanceItem {
  ymd: string;
  day: number;
  kind: 'festival' | 'holiday';
  label: string;
}

export function getMonthFestivalsAndHolidays(year: number, monthIndex0to11: number): MonthObservanceItem[] {
  const monthNum = monthIndex0to11 + 1;
  const daysInMonth = new Date(year, monthNum, 0).getDate();
  const out: MonthObservanceItem[] = [];
  for (let d = 1; d <= daysInMonth; d++) {
    const ymd = `${year}-${String(monthNum).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    const p = getGujaratiPanchangForYmd(ymd);
    for (const h of p.publicHolidays) {
      out.push({ ymd, day: d, kind: 'holiday', label: h });
    }
    for (const f of p.festivals) {
      out.push({ ymd, day: d, kind: 'festival', label: f });
    }
  }
  return out;
}
