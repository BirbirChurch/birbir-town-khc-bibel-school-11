export interface ZonedDateParts {
  year: number;
  month: number; // 1..12
  day: number; // 1..31
  hour24: number; // 0..23
  minute: number; // 0..59
  second: number; // 0..59
  weekday: number; // 0 (Sunday) .. 6 (Saturday)
}

export interface EthiopianDateParts {
  year: number;
  month: number; // 1..13
  day: number; // 1..30 (or 1..6 for Pagume)
}

export interface DualCalendarSnapshot {
  weekdayAm: string;
  weekdayEn: string;
  ethiopian: {
    year: number;
    month: number;
    day: number;
    monthAm: string;
    monthEn: string;
    dateFormattedAm: string;
    dateFormattedEn: string;
    timeFormattedAm: string;
    timeFormattedEn: string;
    hour12: number;
    periodAm: string;
    periodEn: string;
  };
  gregorian: {
    year: number;
    month: number;
    day: number;
    monthAm: string;
    monthEn: string;
    dateFormattedAm: string;
    dateFormattedEn: string;
    timeFormatted: string;
    time24Formatted: string;
  };
}

export const ETHIOPIAN_WEEKDAYS_AM = [
  'እሑድ',
  'ሰኞ',
  'ማክሰኞ',
  'ረቡዕ',
  'ሐሙስ',
  'ዓርብ',
  'ቅዳሜ'
] as const;

export const ETHIOPIAN_WEEKDAYS_EN = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday'
] as const;

export const ETHIOPIAN_MONTHS_AM = [
  'መስከረም',
  'ጥቅምት',
  'ኅዳር',
  'ታኅሣሥ',
  'ጥር',
  'የካቲት',
  'መጋቢት',
  'ሚያዝያ',
  'ግንቦት',
  'ሰኔ',
  'ሐምሌ',
  'ነሐሴ',
  'ጳጉሜን'
] as const;

export const ETHIOPIAN_MONTHS_EN = [
  'Meskerem',
  'Tikimt',
  'Hidar',
  'Tahsas',
  'Tir',
  'Yekatit',
  'Megabit',
  'Miazia',
  'Ginbot',
  'Sene',
  'Hamle',
  'Nehase',
  'Pagume'
] as const;

export const GREGORIAN_MONTHS_AM = [
  'ጃንዋሪ',
  'ፌብሩዋሪ',
  'ማርች',
  'ኤፕሪል',
  'ሜይ',
  'ጁን',
  'ጁላይ',
  'ኦገስት',
  'ሴፕቴምበር',
  'ኦክቶበር',
  'ኖቬምበር',
  'ዲሴምበር'
] as const;

export const GREGORIAN_MONTHS_EN = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December'
] as const;

export function gregorianToJdn(year: number, month: number, day: number): number {
  const a = Math.floor((14 - month) / 12);
  const y = year + 4800 - a;
  const m = month + 12 * a - 3;
  return (
    day +
    Math.floor((153 * m + 2) / 5) +
    365 * y +
    Math.floor(y / 4) -
    Math.floor(y / 100) +
    Math.floor(y / 400) -
    32045
  );
}

export function gregorianToEthiopian(year: number, month: number, day: number): EthiopianDateParts {
  const jdn = gregorianToJdn(year, month, day);
  const r = (jdn - 1723856) % 1461;
  const n = (r % 365) + 365 * Math.floor(r / 1460);
  const ethYear =
    4 * Math.floor((jdn - 1723856) / 1461) +
    Math.floor(r / 365) -
    Math.floor(r / 1460);
  const ethMonth = Math.floor(n / 30) + 1;
  const ethDay = (n % 30) + 1;
  return {
    year: ethYear,
    month: ethMonth,
    day: ethDay
  };
}

export function getEthiopianTimePeriod(hour24: number): { periodAm: string; periodEn: string } {
  if (hour24 === 5) return { periodAm: 'ንጋት', periodEn: 'Dawn' };
  if (hour24 >= 6 && hour24 < 12) return { periodAm: 'ጠዋት', periodEn: 'Morning' };
  if (hour24 >= 12 && hour24 < 15) return { periodAm: 'ቀን', periodEn: 'Midday' };
  if (hour24 >= 15 && hour24 < 18) return { periodAm: 'ከሰዓት', periodEn: 'Afternoon' };
  if (hour24 >= 18 && hour24 < 23) return { periodAm: 'ምሽት', periodEn: 'Evening' };
  return { periodAm: 'ሌሊት', periodEn: 'Night' };
}

export function toEthiopianClockHour(hour24: number): number {
  const shifted = (hour24 + 6) % 12;
  return shifted === 0 ? 12 : shifted;
}

export function getZonedDateParts(date: Date, timeZone?: string): ZonedDateParts {
  if (timeZone) {
    try {
      const formatter = new Intl.DateTimeFormat('en-US', {
        timeZone,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        weekday: 'short',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hourCycle: 'h23'
      });
      const parts = formatter.formatToParts(date);
      const map: Record<string, string> = {};
      parts.forEach((p) => {
        if (p.type !== 'literal') map[p.type] = p.value;
      });
      const weekdayShort = map.weekday || 'Sun';
      const weekdayLookup: Record<string, number> = {
        Sun: 0,
        Mon: 1,
        Tue: 2,
        Wed: 3,
        Thu: 4,
        Fri: 5,
        Sat: 6
      };
      const hourRaw = Number(map.hour);
      const year = Number(map.year);
      const month = Number(map.month);
      const day = Number(map.day);
      const minute = Number(map.minute);
      const second = Number(map.second);
      if (!Number.isNaN(year) && !Number.isNaN(month) && !Number.isNaN(day)) {
        return {
          year,
          month,
          day,
          hour24: Number.isNaN(hourRaw) ? 0 : hourRaw % 24,
          minute: Number.isNaN(minute) ? 0 : minute,
          second: Number.isNaN(second) ? 0 : second,
          weekday: weekdayLookup[weekdayShort] ?? date.getDay()
        };
      }
    } catch {
      // Fallback to local Date getters below
    }
  }

  return {
    year: date.getFullYear(),
    month: date.getMonth() + 1,
    day: date.getDate(),
    hour24: date.getHours(),
    minute: date.getMinutes(),
    second: date.getSeconds(),
    weekday: date.getDay()
  };
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function buildDualCalendarSnapshot(
  date: Date = new Date(),
  timeZone: string = 'Africa/Addis_Ababa'
): DualCalendarSnapshot {
  const parts = getZonedDateParts(date, timeZone);
  const eth = gregorianToEthiopian(parts.year, parts.month, parts.day);

  const weekdayAm = ETHIOPIAN_WEEKDAYS_AM[parts.weekday] || ETHIOPIAN_WEEKDAYS_AM[0];
  const weekdayEn = ETHIOPIAN_WEEKDAYS_EN[parts.weekday] || ETHIOPIAN_WEEKDAYS_EN[0];

  const ethMonthAm = ETHIOPIAN_MONTHS_AM[eth.month - 1] || ETHIOPIAN_MONTHS_AM[0];
  const ethMonthEn = ETHIOPIAN_MONTHS_EN[eth.month - 1] || ETHIOPIAN_MONTHS_EN[0];

  const gregMonthAm = GREGORIAN_MONTHS_AM[parts.month - 1] || GREGORIAN_MONTHS_AM[0];
  const gregMonthEn = GREGORIAN_MONTHS_EN[parts.month - 1] || GREGORIAN_MONTHS_EN[0];

  const mm = pad2(parts.minute);
  const ss = pad2(parts.second);

  const ethHour12 = toEthiopianClockHour(parts.hour24);
  const { periodAm, periodEn } = getEthiopianTimePeriod(parts.hour24);

  const gregHour12 = parts.hour24 % 12 || 12;
  const ampm = parts.hour24 >= 12 ? 'PM' : 'AM';

  return {
    weekdayAm,
    weekdayEn,
    ethiopian: {
      year: eth.year,
      month: eth.month,
      day: eth.day,
      monthAm: ethMonthAm,
      monthEn: ethMonthEn,
      dateFormattedAm: `${weekdayAm}፣ ${ethMonthAm} ${eth.day} ቀን ${eth.year} ዓ.ም`,
      dateFormattedEn: `${weekdayEn}, ${ethMonthEn} ${eth.day}, ${eth.year} E.C.`,
      timeFormattedAm: `${ethHour12}:${mm}:${ss} ${periodAm}`,
      timeFormattedEn: `${ethHour12}:${mm}:${ss} ${periodEn} (LT)`,
      hour12: ethHour12,
      periodAm,
      periodEn
    },
    gregorian: {
      year: parts.year,
      month: parts.month,
      day: parts.day,
      monthAm: gregMonthAm,
      monthEn: gregMonthEn,
      dateFormattedAm: `${weekdayAm}፣ ${gregMonthAm} ${parts.day} ቀን ${parts.year} (እ.ኤ.አ)`,
      dateFormattedEn: `${weekdayEn}, ${gregMonthEn} ${parts.day}, ${parts.year}`,
      timeFormatted: `${gregHour12}:${mm}:${ss} ${ampm}`,
      time24Formatted: `${pad2(parts.hour24)}:${mm}:${ss}`
    }
  };
}

export interface GregorianDateParts {
  year: number;
  month: number; // 1..12
  day: number; // 1..31
}

export const CLASS_DAY_OPTIONS = [
  { code: 'MON', am: 'ሰኞ', en: 'Mon' },
  { code: 'TUE', am: 'ማክሰኞ', en: 'Tue' },
  { code: 'WED', am: 'ረቡዕ', en: 'Wed' },
  { code: 'THU', am: 'ሐሙስ', en: 'Thu' },
  { code: 'FRI', am: 'ዓርብ', en: 'Fri' },
  { code: 'SAT', am: 'ቅዳሜ', en: 'Sat' },
  { code: 'SUN', am: 'እሑድ', en: 'Sun' }
] as const;

export function isEthiopianLeapYear(ethYear: number): boolean {
  return ((ethYear % 4) + 4) % 4 === 3;
}

export function getEthiopianMonthMaxDays(ethYear: number, ethMonth: number): number {
  if (ethMonth === 13) return isEthiopianLeapYear(ethYear) ? 6 : 5;
  return 30;
}

export function ethiopianToJdn(ethYear: number, ethMonth: number, ethDay: number): number {
  return (
    1723856 +
    365 +
    365 * (ethYear - 1) +
    Math.floor(ethYear / 4) +
    30 * (ethMonth - 1) +
    ethDay -
    1
  );
}

export function jdnToGregorian(jdn: number): GregorianDateParts {
  const l = jdn + 68569;
  const n = Math.floor((4 * l) / 146097);
  const l2 = l - Math.floor((146097 * n + 3) / 4);
  const i = Math.floor((4000 * (l2 + 1)) / 1461001);
  const l3 = l2 - Math.floor((1461 * i) / 4) + 31;
  const j = Math.floor((80 * l3) / 2447);
  const day = l3 - Math.floor((2447 * j) / 80);
  const l4 = Math.floor(j / 11);
  const month = j + 2 - 12 * l4;
  const year = 100 * (n - 49) + i + l4;
  return { year, month, day };
}

export function ethiopianToGregorian(
  ethYear: number,
  ethMonth: number,
  ethDay: number
): GregorianDateParts {
  const safeMonth = Math.min(13, Math.max(1, Math.trunc(ethMonth)));
  const maxDay = getEthiopianMonthMaxDays(ethYear, safeMonth);
  const safeDay = Math.min(maxDay, Math.max(1, Math.trunc(ethDay)));
  const jdn = ethiopianToJdn(Math.trunc(ethYear), safeMonth, safeDay);
  return jdnToGregorian(jdn);
}

export function toIsoDateString(year: number, month: number, day: number): string {
  return `${String(year).padStart(4, '0')}-${pad2(month)}-${pad2(day)}`;
}

export function ethiopianToIsoGregorian(ethYear: number, ethMonth: number, ethDay: number): string {
  const g = ethiopianToGregorian(ethYear, ethMonth, ethDay);
  return toIsoDateString(g.year, g.month, g.day);
}

export function parseIsoDate(isoDate?: string | null): GregorianDateParts | null {
  if (!isoDate || typeof isoDate !== 'string') return null;
  const m = isoDate.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  if (
    !Number.isInteger(year) ||
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > 31
  ) {
    return null;
  }
  const verify = new Date(Date.UTC(year, month - 1, day));
  if (
    verify.getUTCFullYear() !== year ||
    verify.getUTCMonth() + 1 !== month ||
    verify.getUTCDate() !== day
  ) {
    return null;
  }
  return { year, month, day };
}

export function getIsoWeekdayIndex(isoDate: string): number | null {
  const parts = parseIsoDate(isoDate);
  if (!parts) return null;
  return new Date(Date.UTC(parts.year, parts.month - 1, parts.day)).getUTCDay();
}

export function formatIsoDateToDual(isoDate?: string | null): {
  valid: boolean;
  isoDate: string;
  weekdayAm: string;
  weekdayEn: string;
  ethiopian: EthiopianDateParts;
  ethiopianDateAm: string;
  ethiopianDateEn: string;
  gregorianDateAm: string;
  gregorianDateEn: string;
  dualLabelAm: string;
  dualLabelEn: string;
} | null {
  const greg = parseIsoDate(isoDate);
  if (!greg) return null;
  const eth = gregorianToEthiopian(greg.year, greg.month, greg.day);
  const weekdayIdx = new Date(Date.UTC(greg.year, greg.month - 1, greg.day)).getUTCDay();
  const weekdayAm = ETHIOPIAN_WEEKDAYS_AM[weekdayIdx] || ETHIOPIAN_WEEKDAYS_AM[0];
  const weekdayEn = ETHIOPIAN_WEEKDAYS_EN[weekdayIdx] || ETHIOPIAN_WEEKDAYS_EN[0];

  const ethMonthAm = ETHIOPIAN_MONTHS_AM[eth.month - 1] || ETHIOPIAN_MONTHS_AM[0];
  const ethMonthEn = ETHIOPIAN_MONTHS_EN[eth.month - 1] || ETHIOPIAN_MONTHS_EN[0];
  const gregMonthAm = GREGORIAN_MONTHS_AM[greg.month - 1] || GREGORIAN_MONTHS_AM[0];
  const gregMonthEn = GREGORIAN_MONTHS_EN[greg.month - 1] || GREGORIAN_MONTHS_EN[0];

  const ethiopianDateAm = `${weekdayAm}፣ ${ethMonthAm} ${eth.day} ቀን ${eth.year} ዓ.ም`;
  const ethiopianDateEn = `${weekdayEn}, ${ethMonthEn} ${eth.day}, ${eth.year} E.C.`;
  const gregorianDateAm = `${gregMonthAm} ${greg.day}, ${greg.year} እ.ኤ.አ`;
  const gregorianDateEn = `${gregMonthEn} ${greg.day}, ${greg.year}`;

  return {
    valid: true,
    isoDate: toIsoDateString(greg.year, greg.month, greg.day),
    weekdayAm,
    weekdayEn,
    ethiopian: eth,
    ethiopianDateAm,
    ethiopianDateEn,
    gregorianDateAm,
    gregorianDateEn,
    dualLabelAm: `${ethiopianDateAm} (${gregorianDateEn})`,
    dualLabelEn: `${ethiopianDateEn} (${gregorianDateEn})`
  };
}

export function formatTimeHHMMToDual(hhmm?: string | null): {
  hour24: number;
  minute: number;
  ethiopianAm: string;
  ethiopianEn: string;
  gregorian: string;
  dualAm: string;
  dualEn: string;
} | null {
  if (!hhmm || typeof hhmm !== 'string') return null;
  const m = hhmm.trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return null;
  const hour24 = Number(m[1]);
  const minute = Number(m[2]);
  if (hour24 < 0 || hour24 > 23 || minute < 0 || minute > 59) return null;

  const ethHour12 = toEthiopianClockHour(hour24);
  const { periodAm, periodEn } = getEthiopianTimePeriod(hour24);
  const mm = pad2(minute);
  const gregHour12 = hour24 % 12 || 12;
  const ampm = hour24 >= 12 ? 'PM' : 'AM';

  const ethiopianAm = `${ethHour12}:${mm} ${periodAm}`;
  const ethiopianEn = `${ethHour12}:${mm} ${periodEn} (LT)`;
  const gregorian = `${gregHour12}:${mm} ${ampm}`;

  return {
    hour24,
    minute,
    ethiopianAm,
    ethiopianEn,
    gregorian,
    dualAm: `${ethiopianAm} (${gregorian})`,
    dualEn: `${ethiopianEn} / ${gregorian}`
  };
}

export function formatClassDaysLabel(days?: string[]): { am: string; en: string } {
  if (!Array.isArray(days) || days.length === 0) return { am: '', en: '' };
  const byCode = new Map<string, (typeof CLASS_DAY_OPTIONS)[number]>(
    CLASS_DAY_OPTIONS.map((d) => [d.code, d])
  );
  const amParts: string[] = [];
  const enParts: string[] = [];
  days.forEach((code) => {
    const item = byCode.get(String(code).toUpperCase());
    if (item) {
      amParts.push(item.am);
      enParts.push(item.en);
    }
  });
  return {
    am: amParts.join('፣ '),
    en: enParts.join(', ')
  };
}

export interface CourseScheduleStatus {
  hasStructuredSchedule: boolean;
  daysUntilStart: number | null;
  daysUntilEnd: number | null;
  isOneWeekWindow: boolean;
  phase: 'ONE_WEEK_ALERT' | 'UPCOMING' | 'TODAY' | 'ONGOING' | 'COMPLETED' | 'UNSCHEDULED';
  countdownAm: string;
  countdownEn: string;
  startDualAm: string;
  startDualEn: string;
  endDualAm: string;
  endDualEn: string;
  timeDualAm: string;
  timeDualEn: string;
  daysLabelAm: string;
  daysLabelEn: string;
  summaryLineAm: string;
  summaryLineEn: string;
}

export function getCourseScheduleStatus(
  course: {
    startDate?: string;
    endDate?: string;
    classStartTime?: string;
    classEndTime?: string;
    classDays?: string[];
    schedule?: string;
  },
  now: Date = new Date(),
  timeZone: string = 'Africa/Addis_Ababa'
): CourseScheduleStatus {
  const startDual = formatIsoDateToDual(course.startDate);
  const endDual = formatIsoDateToDual(course.endDate);
  const startTimeDual = formatTimeHHMMToDual(course.classStartTime);
  const endTimeDual = formatTimeHHMMToDual(course.classEndTime);
  const daysLabel = formatClassDaysLabel(course.classDays);

  let timeDualAm = '';
  let timeDualEn = '';
  if (startTimeDual && endTimeDual) {
    timeDualAm = `ከ${startTimeDual.ethiopianAm} – ${endTimeDual.ethiopianAm} (${startTimeDual.gregorian}–${endTimeDual.gregorian})`;
    timeDualEn = `${startTimeDual.ethiopianEn} – ${endTimeDual.ethiopianEn} (${startTimeDual.gregorian}–${endTimeDual.gregorian})`;
  } else if (startTimeDual) {
    timeDualAm = startTimeDual.dualAm;
    timeDualEn = startTimeDual.dualEn;
  }

  const todayParts = getZonedDateParts(now, timeZone);
  const todayJdn = gregorianToJdn(todayParts.year, todayParts.month, todayParts.day);

  const startGreg = parseIsoDate(course.startDate);
  const endGreg = parseIsoDate(course.endDate);
  const daysUntilStart = startGreg
    ? gregorianToJdn(startGreg.year, startGreg.month, startGreg.day) - todayJdn
    : null;
  const daysUntilEnd = endGreg
    ? gregorianToJdn(endGreg.year, endGreg.month, endGreg.day) - todayJdn
    : null;

  const isOneWeekWindow = daysUntilStart !== null && daysUntilStart >= 1 && daysUntilStart <= 7;

  let phase: CourseScheduleStatus['phase'] = 'UNSCHEDULED';
  let countdownAm = '';
  let countdownEn = '';

  if (daysUntilStart !== null) {
    if (daysUntilStart === 0) {
      phase = 'TODAY';
      countdownAm = '🔔 ዛሬ ይጀምራል!';
      countdownEn = '🔔 Starts Today!';
    } else if (isOneWeekWindow) {
      phase = 'ONE_WEEK_ALERT';
      countdownAm =
        daysUntilStart === 7
          ? '⏳ 1 ሳምንት (7 ቀን) ቀረው!'
          : daysUntilStart === 1
          ? '⏳ ነገ (1 ቀን) ይጀምራል!'
          : `⏳ ${daysUntilStart} ቀን ቀረው (1 ሳምንት ውስጥ)`;
      countdownEn =
        daysUntilStart === 7
          ? '⏳ 1 Week (7 Days) Left!'
          : daysUntilStart === 1
          ? '⏳ Starts Tomorrow (1 Day Left)!'
          : `⏳ Starts in ${daysUntilStart} Days (< 1 Week)`;
    } else if (daysUntilStart > 7) {
      phase = 'UPCOMING';
      countdownAm = `📅 በ${daysUntilStart} ቀን ይጀምራል`;
      countdownEn = `📅 Starts in ${daysUntilStart} days`;
    } else if (daysUntilEnd !== null && daysUntilEnd >= 0) {
      phase = 'ONGOING';
      countdownAm = `📘 በመካሄድ ላይ (${daysUntilEnd === 0 ? 'ዛሬ ይጠናቀቃል' : `${daysUntilEnd} ቀን ቀረው`})`;
      countdownEn = `📘 Active (${daysUntilEnd === 0 ? 'Ends today' : `${daysUntilEnd} days left`})`;
    } else if (daysUntilEnd !== null && daysUntilEnd < 0) {
      phase = 'COMPLETED';
      countdownAm = '✓ ክፍለ ጊዜው ተጠናቋል';
      countdownEn = '✓ Session Completed';
    } else {
      phase = 'ONGOING';
      countdownAm = `📘 ከ${Math.abs(daysUntilStart)} ቀን በፊት ተጀምሯል`;
      countdownEn = `📘 Started ${Math.abs(daysUntilStart)} day(s) ago`;
    }
  }

  const partsAm = [
    daysLabel.am,
    startDual ? (endDual ? `${startDual.ethiopianDateAm} – ${endDual.ethiopianDateAm}` : startDual.dualLabelAm) : '',
    timeDualAm
  ].filter(Boolean);
  const partsEn = [
    daysLabel.en,
    startDual ? (endDual ? `${startDual.ethiopianDateEn} – ${endDual.ethiopianDateEn}` : startDual.dualLabelEn) : '',
    timeDualEn
  ].filter(Boolean);

  const fallbackSched = (course.schedule || '').trim();

  return {
    hasStructuredSchedule: Boolean(startDual || endDual || startTimeDual || daysLabel.am),
    daysUntilStart,
    daysUntilEnd,
    isOneWeekWindow,
    phase,
    countdownAm,
    countdownEn,
    startDualAm: startDual?.dualLabelAm || '',
    startDualEn: startDual?.dualLabelEn || '',
    endDualAm: endDual?.dualLabelAm || '',
    endDualEn: endDual?.dualLabelEn || '',
    timeDualAm,
    timeDualEn,
    daysLabelAm: daysLabel.am,
    daysLabelEn: daysLabel.en,
    summaryLineAm: partsAm.length > 0 ? partsAm.join(' | ') : fallbackSched || 'ቀንና ሰዓት አልተወሰነም',
    summaryLineEn: partsEn.length > 0 ? partsEn.join(' | ') : fallbackSched || 'Schedule TBD'
  };
}

