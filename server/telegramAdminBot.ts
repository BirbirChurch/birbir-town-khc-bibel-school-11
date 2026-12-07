import crypto from 'node:crypto';
import type {
  ActiveSessionRecord,
  BlockedBrowserRecord,
  Course,
  CourseExam,
  ExamSubmission,
  FailedLoginAlert,
  FinancialLedgerEntry,
  GradeBreakdown,
  SchoolAnnouncement,
  SemesterReleaseConfig,
  Student,
  StudentFeePayment,
  TeacherProfile
} from '../src/types.ts';
import { getDefaultSemesterFee } from '../src/types.ts';
import {
  DEFAULT_STUDENT_PASSKEYS,
  DEFAULT_TEACHER_KEYS,
  generateStudentPasskey,
  generateTeacherKey
} from '../src/data/initialData.ts';
import { getInitial2018HistoricalCourses } from '../src/data/curriculumCourses.ts';
import {
  getCourseAssessmentItems,
  getCriterionScore,
  getEffectiveGradeValues,
  getStudentPerformanceStats,
  is2018DiplomaEntrant,
  isStudentEnrolledInCourse,
  normalizeCourseAliasId,
  resolveGradeBreakdown
} from '../src/utils/gradeCalculations.ts';
import { sortStudentsByAmharicName } from '../src/utils/amharicSort.ts';
import {
  normalizeAmharicForComparison,
  normalizeEnglishNamePhonetic,
  stripProgramPrefixFromId,
  transliterateAmharicNameToEnglish
} from '../src/utils/studentIdentity.ts';
import { buildDualCalendarSnapshot, getCourseScheduleStatus } from '../src/utils/ethiopianCalendar.ts';

export interface AdminInlineButton {
  text: string;
  callback_data: string;
}

export interface AdminBotMetaState {
  systemLocked: boolean;
  gradePublished: boolean;
  semesterRelease?: SemesterReleaseConfig;
  individualGradeRelease?: Record<string, boolean>;
  currentYear: string;
  currentSemester: string;
  teachers?: string[];
  autoBlockThreshold?: number;
}

export interface AdminBotSnapshot {
  meta: AdminBotMetaState;
  students: Student[];
  courses: Course[];
  grades: Record<string, GradeBreakdown>;
  feePayments: StudentFeePayment[];
  announcements: SchoolAnnouncement[];
  teachers: string[];
  teacherProfiles: TeacherProfile[];
  userPasswords: Record<string, string>;
  loadedAtMs: number;
}

export interface AdminExtraData {
  securityAlerts: FailedLoginAlert[];
  activeSessions: ActiveSessionRecord[];
  blockedBrowsers: BlockedBrowserRecord[];
  financialLedger: FinancialLedgerEntry[];
  courseExams: CourseExam[];
  examSubmissions: ExamSubmission[];
  loadedAtMs: number;
  errors?: string[];
}

export interface AdminViewReply {
  htmlText: string;
  keyboard: AdminInlineButton[][];
}

const PLACEHOLDER_PASSCODES = new Set([
  'my_admin_telegram_passcode',
  'your_admin_passcode',
  'changeme',
  'placeholder'
]);

const TEACHER_TITLE_RE =
  /^(?:መ\/ር|መምህር|ፓ\/ር|ፓስተር|ዶ\/ር|ዶክተር|ወ\/ሮ|ወ\/ሪት|አቶ|ቀሲስ|ዲያቆን|memhir|teacher|instructor|pastor|pr\.?|dr\.?|mr\.?|mrs\.?|ms\.?|prof\.?|rev\.?)\s+/i;

function stripTitles(input: string): string {
  let out = String(input || '').trim();
  for (let i = 0; i < 3; i++) {
    const next = out.replace(TEACHER_TITLE_RE, '').trim();
    if (next === out) break;
    out = next;
  }
  return out;
}

function esc(raw: unknown): string {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function shortHash(val: string, len = 10): string {
  return crypto.createHash('sha1').update(String(val || '').trim()).digest('hex').slice(0, len);
}

function fmtMoney(num: number): string {
  return Math.round(Number(num) || 0).toLocaleString('en-US');
}

function clipText(lines: string[], maxLen = 3820): string {
  let out = lines.join('\n');
  if (out.length <= maxLen) return out;
  while (lines.length > 3 && out.length > maxLen) {
    lines.pop();
    out = `${lines.join('\n')}\n<i>...ሌሎች መረጃዎች በቀጣይ ገጽ ይታያሉ</i>`;
  }
  return out.length > maxLen ? `${out.slice(0, maxLen - 6)}...` : out;
}

export function resolveExpectedAdminPasscode(snapshot: AdminBotSnapshot): {
  configured: boolean;
  expected: string;
  source: 'ENV' | 'DB_TELEGRAM_PIN' | 'DB_ADMIN' | 'NONE';
} {
  const envRaw = String(process.env.ADMIN_TELEGRAM_PASSCODE || '').trim();
  if (envRaw && !PLACEHOLDER_PASSCODES.has(envRaw.toLowerCase())) {
    return { configured: true, expected: envRaw, source: 'ENV' };
  }
  const dbPin = String(snapshot.userPasswords['_admin_telegram_pin'] || '').trim();
  if (dbPin && !PLACEHOLDER_PASSCODES.has(dbPin.toLowerCase())) {
    return { configured: true, expected: dbPin, source: 'DB_TELEGRAM_PIN' };
  }
  const dbAdmin = String(snapshot.userPasswords['admin'] || '').trim();
  if (dbAdmin && !PLACEHOLDER_PASSCODES.has(dbAdmin.toLowerCase())) {
    return { configured: true, expected: dbAdmin, source: 'DB_ADMIN' };
  }
  return { configured: false, expected: '', source: 'NONE' };
}

export function verifyAdminPasscodeTimingSafe(providedRaw: string, expectedRaw: string): boolean {
  const provided = String(providedRaw || '').trim();
  const expected = String(expectedRaw || '').trim();
  if (!provided || !expected) return false;
  const h1 = crypto.createHmac('sha256', 'bk-super-admin-telegram-auth-v1').update(provided).digest();
  const h2 = crypto.createHmac('sha256', 'bk-super-admin-telegram-auth-v1').update(expected).digest();
  return crypto.timingSafeEqual(h1, h2);
}

export function buildAdminPasscodePromptMessage(requestedSection?: string): AdminViewReply {
  const targetNote =
    requestedSection && requestedSection !== 'adm:home'
      ? `\n🎯 <i>ከተረጋገጠ በኋላ የጠየቁት ክፍል በቀጥታ ይከፈታል።</i>`
      : '';
  return {
    htmlText: [
      `🔐 <b>የዋና አድሚን (Super Admin) የደህንነት ማረጋገጫ</b>`,
      `━━━━━━━━━━━━━━━━━━━━`,
      `ሁሉንም የዋና አድሚን መረጃዎችና አገልግሎቶች ለመመልከት እባክዎ <b>የራስዎን ምስጢር ቁጥር / ኮድ (Secret Passcode)</b> ይላኩ።`,
      targetNote,
      ``,
      `🛡️ <i>ለደህንነት ሲባል የጻፉት ምስጢር ቁጥር ከቻት ታሪክ እንዲጠፋ ይደረጋል። ለመሰረዝ /cancel ይበሉ።</i>`
    ]
      .filter(Boolean)
      .join('\n'),
    keyboard: [[{ text: '❌ ሰርዝ (Cancel)', callback_data: 'adm:cancel' }]]
  };
}

function getCourseYear(c: Course): string {
  return c.academicYear || (c.schedule && c.schedule.includes('2018') ? '2018' : '2019');
}

function getCourseSem(c: Course): string {
  return c.semester || (c.schedule && c.schedule.includes('2ኛ') ? '2' : '1');
}

function getStudentTermsAdmin(student: Student, meta: AdminBotMetaState, courses: Course[]) {
  if (student.studyMode === 'SELECTIVE') {
    const map = new Map<string, Course>();
    [...courses, ...getInitial2018HistoricalCourses()].forEach((c) => {
      const alias = normalizeCourseAliasId(c.id);
      if (!map.has(alias)) map.set(alias, c);
    });
    const terms = new Map<string, { id: string; year: string; sem: string; label: string }>();
    map.forEach((c) => {
      if (!isStudentEnrolledInCourse(student, c, true)) return;
      const year = getCourseYear(c);
      const sem = getCourseSem(c);
      const id = `${year}_${sem}`;
      if (!terms.has(id)) terms.set(id, { id, year, sem, label: `${year} ${sem}ኛ` });
    });
    if (terms.size === 0) terms.set('2019_1', { id: '2019_1', year: '2019', sem: '1', label: '2019 1ኛ' });
    return Array.from(terms.values()).sort((a, b) => a.id.localeCompare(b.id));
  }
  if (is2018DiplomaEntrant(student)) {
    return [
      { id: '2018_1', year: '2018', sem: '1', label: '2018 1ኛ' },
      { id: '2018_2', year: '2018', sem: '2', label: '2018 2ኛ' },
      { id: '2019_1', year: '2019', sem: '1', label: '2019 1ኛ' },
      { id: '2019_2', year: '2019', sem: '2', label: '2019 2ኛ' }
    ];
  }
  const out = [{ id: '2019_1', year: '2019', sem: '1', label: '2019 1ኛ' }];
  if (meta.currentSemester === '2' || meta.semesterRelease?.['2019_2'] || courses.some((c) => getCourseSem(c) === '2' && getCourseYear(c) === '2019')) {
    out.push({ id: '2019_2', year: '2019', sem: '2', label: '2019 2ኛ' });
  }
  if (meta.currentYear && Number(meta.currentYear) > 2019) {
    const id = `${meta.currentYear}_${meta.currentSemester || '1'}`;
    if (!out.some((t) => t.id === id)) {
      out.push({ id, year: meta.currentYear, sem: meta.currentSemester || '1', label: `${meta.currentYear} ${meta.currentSemester || '1'}ኛ` });
    }
  }
  return out;
}

function getCoursesForStudentTermAdmin(
  student: Student,
  allCourses: Course[],
  grades: Record<string, GradeBreakdown>,
  year: string,
  sem: string
): Course[] {
  if (student.studyMode === 'SELECTIVE') {
    const map = new Map<string, Course>();
    [...allCourses, ...getInitial2018HistoricalCourses()].forEach((c) => {
      const alias = normalizeCourseAliasId(c.id);
      if (!map.has(alias)) map.set(alias, c);
    });
    return Array.from(map.values()).filter(
      (c) => isStudentEnrolledInCourse(student, c, true) && getCourseYear(c) === year && getCourseSem(c) === sem
    );
  }
  const is2018Dip = is2018DiplomaEntrant(student);
  const is2019Entrant =
    student.admissionYear === '2019' ||
    (!is2018Dip && student.currentStudyYear === 1 && !student.priorDiploma && student.degreeTrack !== '2_YEAR');
  const is2018Course = (c: Course) =>
    getCourseYear(c) === '2018' ||
    c.id.includes('2018') ||
    c.id.startsWith('dip_sem1') ||
    c.id.startsWith('dip_sem2') ||
    c.id.startsWith('dip_2018_sem') ||
    c.id.startsWith('deg_p');

  let result: Course[] = [];
  if (year === '2018') {
    if (is2019Entrant) return [];
    const map = new Map<string, Course>();
    const seen = new Set<string>();
    const add = (c: Course) => {
      const ak = normalizeCourseAliasId(c.id);
      const nk = c.name.trim();
      if (map.has(ak) || seen.has(nk)) return;
      map.set(ak, c);
      seen.add(nk);
    };
    allCourses.filter((c) => c.program === student.program && is2018Course(c) && getCourseSem(c) === sem).forEach(add);
    if (student.program === 'Diploma') {
      getInitial2018HistoricalCourses()
        .filter((c) => (c.program === 'Diploma' || !c.program) && getCourseSem(c) === sem)
        .forEach(add);
    }
    result = Array.from(map.values());
  } else {
    result = allCourses.filter((c) => {
      if (c.program !== student.program) return false;
      if (year === '2019' && is2018Course(c)) return false;
      if (year !== '2019' && getCourseYear(c) !== year) return false;
      return getCourseSem(c) === sem;
    });
  }

  allCourses.forEach((c) => {
    if (c.program !== student.program) return;
    if (is2019Entrant && is2018Course(c)) return;
    const cy = getCourseYear(c);
    const cs = getCourseSem(c);
    const ca = normalizeCourseAliasId(c.id);
    if (cy === year && cs === sem && !result.some((r) => normalizeCourseAliasId(r.id) === ca)) {
      const bd = resolveGradeBreakdown(grades, student.uid, c.id, cy, cs, student.id);
      if (getEffectiveGradeValues(bd, getCourseAssessmentItems(c)).hasAny) result.push(c);
    }
  });
  return result;
}

function computeFinanceSummary(snapshot: AdminBotSnapshot, extra: AdminExtraData) {
  const yr = snapshot.meta.currentYear || '2019';
  const sem = snapshot.meta.currentSemester || '1';
  const activeStudents = snapshot.students.filter((s) => s.graduationStatus !== 'DROPPED_OUT');
  let expectedTerm = 0;
  let paidTerm = 0;
  let paidCount = 0;
  let partialCount = 0;
  let unpaidCount = 0;
  const unpaidList: Array<{ student: Student; expected: number; paid: number; balance: number }> = [];
  const paidList: StudentFeePayment[] = [];

  activeStudents.forEach((s) => {
    const rec = snapshot.feePayments.find(
      (p) => (p.studentUid === s.uid || p.studentId === s.id) && p.academicYear === yr && p.semester === sem
    );
    const exp = rec?.expectedFee ?? getDefaultSemesterFee(s.program);
    const paid = rec?.amountPaid ?? 0;
    const bal = Math.max(0, exp - paid);
    expectedTerm += exp;
    paidTerm += paid;
    if (paid >= exp && exp > 0) {
      paidCount += 1;
      if (rec) paidList.push(rec);
    } else if (paid > 0) {
      partialCount += 1;
      unpaidList.push({ student: s, expected: exp, paid, balance: bal });
      if (rec) paidList.push(rec);
    } else {
      unpaidCount += 1;
      unpaidList.push({ student: s, expected: exp, paid, balance: bal });
    }
  });

  const allFeePaidTotal = snapshot.feePayments.reduce((sum, p) => sum + (Number(p.amountPaid) || 0), 0);
  let ledgerIncome = 0;
  let ledgerExpense = 0;
  extra.financialLedger.forEach((e) => {
    if (e.type === 'INCOME') ledgerIncome += Number(e.amount) || 0;
    else ledgerExpense += Number(e.amount) || 0;
  });

  return {
    yr,
    sem,
    expectedTerm,
    paidTerm,
    balanceTerm: Math.max(0, expectedTerm - paidTerm),
    paidCount,
    partialCount,
    unpaidCount,
    unpaidList,
    paidList: [...snapshot.feePayments].sort((a, b) => (b.updatedAtMs || 0) - (a.updatedAtMs || 0)),
    allFeePaidTotal,
    ledgerIncome,
    ledgerExpense,
    ledgerNet: ledgerIncome - ledgerExpense
  };
}

const ADMIN_FOOTER_NAV: AdminInlineButton[] = [
  { text: '🏠 ዋና ማውጫ (Admin Hub)', callback_data: 'adm:home' },
  { text: '🔒 ዝጋ (Lock)', callback_data: 'adm:lock' }
];

export function buildAdminHubMessage(
  snapshot: AdminBotSnapshot,
  extra: AdminExtraData,
  now: Date = new Date()
): AdminViewReply {
  const clock = buildDualCalendarSnapshot(now, 'Africa/Addis_Ababa');
  const degCount = snapshot.students.filter((s) => s.program === 'Degree').length;
  const dipCount = snapshot.students.filter((s) => s.program === 'Diploma').length;
  const selCount = snapshot.students.filter((s) => s.studyMode === 'SELECTIVE').length;
  const dropCount = snapshot.students.filter((s) => s.graduationStatus === 'DROPPED_OUT').length;
  const gradCount = snapshot.students.filter((s) => s.graduationStatus === 'GRADUATED').length;
  const lockedTeachers = snapshot.teachers.filter((t) => snapshot.userPasswords[`_locked_${t}`] === 'true').length;

  const fin = computeFinanceSummary(snapshot, extra);
  const unreadAlerts = extra.securityAlerts.filter((a) => !a.read).length;
  const onlineCutoff = Date.now() - 180_000;
  const onlineNow = extra.activeSessions.filter((s) => s.active && s.lastSeenMs >= onlineCutoff).length;
  const blockedCount = extra.blockedBrowsers.filter((b) => b.blocked).length;
  const pubExams = extra.courseExams.filter((e) => e.published).length;
  const activeNotices = snapshot.announcements.filter((a) => a.active).length;

  const lines = [
    `👑 <b>የዋና አድሚን ጠቅላይ መቆጣጠሪያ (Super Admin Hub)</b>`,
    `🏫 <i>ብርብር ከተማ ቃለ ሕይወት መጽሐፍ ቅዱስ ትምህርት ቤት</i>`,
    `🗓 ${esc(clock.ethiopian.dateFormattedAm)} | ⏰ ${esc(clock.ethiopian.timeFormattedAm)}`,
    `━━━━━━━━━━━━━━━━━━━━`,
    `⚙️ <b>ሲስተም:</b> ${snapshot.meta.systemLocked ? '🔒 ተቆልፏል (Locked)' : '🟢 ክፍት ነው (Open)'} | <b>ውጤት:</b> ${snapshot.meta.gradePublished ? '🌐 ተለቋል' : '🔒 ታግዷል'}`,
    `📅 <b>ወቅታዊ ዘመን:</b> ${esc(snapshot.meta.currentYear)} ዓ/ም — ${esc(snapshot.meta.currentSemester)}ኛ ሴሚስተር`,
    ``,
    `🎓 <b>ተማሪዎች (${snapshot.students.length}):</b> ዲግሪ ${degCount} · ዲፕሎማ ${dipCount} · መርጦ ${selCount} · የተመረቁ ${gradCount} · ያቋረጡ ${dropCount}`,
    `👨‍🏫 <b>መምህራን (${snapshot.teachers.length}):</b> ንቁ ${snapshot.teachers.length - lockedTeachers} · የታገዱ ${lockedTeachers} | 📘 <b>ኮርሶች:</b> ${snapshot.courses.length}`,
    `📝 <b>ውጤት እና ፈተና:</b> ${Object.keys(snapshot.grades).length} የውጤት መዝገቦች · ${extra.courseExams.length} ፈተናዎች (${pubExams} ይፋ) · ${extra.examSubmissions.length} የተመለሱ`,
    `💰 <b>ፋይናንስ (${esc(fin.yr)}/${esc(fin.sem)}ኛ):</b> የተሰበሰበ ${fmtMoney(fin.paidTerm)} / ${fmtMoney(fin.expectedTerm)} ብር (ቀሪ ${fmtMoney(fin.balanceTerm)} ብር)`,
    `   📒 <b>መዝገብ (Ledger):</b> ገቢ ${fmtMoney(fin.ledgerIncome)} · ወጪ ${fmtMoney(fin.ledgerExpense)} · <b>ቀሪ ${fmtMoney(fin.ledgerNet)} ብር</b>`,
    `🚨 <b>ደህንነት:</b> ${unreadAlerts} ያልተነበቡ ማስጠንቀቂያዎች (${extra.securityAlerts.length} ጠቅላላ) · 🟢 ${onlineNow} ኦንላይን · 🚫 ${blockedCount} የታገዱ`,
    `📢 <b>ማሳወቂያዎች:</b> ${activeNotices} ንቁ (${snapshot.announcements.length} ጠቅላላ)`,
    ``,
    `🔎 <i>ማንኛውንም የተማሪ ID/ስም፣ የመምህር ስም፣ የኮርስ ስም ወይም ቁልፍ ቃል (ምሳሌ፦ ፋይናንስ፣ ደህንነት፣ ፈተና) መጻፍ ይችላሉ።</i>`
  ];

  return {
    htmlText: lines.join('\n'),
    keyboard: [
      [
        { text: `🎓 ተማሪዎች (${snapshot.students.length})`, callback_data: 'adm:st:all:0' },
        { text: `👨‍🏫 መምህራን (${snapshot.teachers.length})`, callback_data: 'adm:tc:0' }
      ],
      [
        { text: `📘 ኮርሶች እና ውጤት (${snapshot.courses.length})`, callback_data: 'adm:cr:0' },
        { text: `📝 ኦንላይን ፈተናዎች (${extra.courseExams.length})`, callback_data: 'adm:ex:0' }
      ],
      [
        { text: '💰 ፋይናንስ እና ክፍያ', callback_data: 'adm:fn:sum:0' },
        { text: `🚨 ደህንነት (${unreadAlerts} አዲስ)`, callback_data: 'adm:sc:alerts:0' }
      ],
      [
        { text: '🔑 የመግቢያ ቁልፎች', callback_data: 'adm:ky:roles:0' },
        { text: '⚙️ ሲስተም እና ማሳወቂያ', callback_data: 'adm:sy' }
      ],
      [
        { text: '🔄 አድስ (Refresh)', callback_data: 'adm:home' },
        { text: '🔒 ዝጋ (Lock Admin)', callback_data: 'adm:lock' }
      ]
    ]
  };
}

export function buildAdminStudentsListMessage(
  snapshot: AdminBotSnapshot,
  filter: 'all' | 'deg' | 'dip' | 'sel' | 'drop' | 'cand' = 'all',
  page = 0
): AdminViewReply {
  let list = [...snapshot.students];
  if (filter === 'deg') list = list.filter((s) => s.program === 'Degree');
  else if (filter === 'dip') list = list.filter((s) => s.program === 'Diploma');
  else if (filter === 'sel') list = list.filter((s) => s.studyMode === 'SELECTIVE');
  else if (filter === 'drop') list = list.filter((s) => s.graduationStatus === 'DROPPED_OUT');
  else if (filter === 'cand') list = list.filter((s) => s.graduationStatus === 'CANDIDATE' || s.graduationStatus === 'GRADUATED');

  const sorted = sortStudentsByAmharicName(list);
  const pageSize = 10;
  const totalPages = Math.max(1, Math.ceil(sorted.length / pageSize));
  const safePage = Math.max(0, Math.min(totalPages - 1, page));
  const slice = sorted.slice(safePage * pageSize, (safePage + 1) * pageSize);

  const filterLabels: Record<string, string> = {
    all: 'ሁሉም ተማሪዎች',
    deg: 'ዲግሪ (Degree)',
    dip: 'ዲፕሎማ (Diploma)',
    sel: 'ኮርስ መርጦ (Selective)',
    drop: 'ትምህርት ያቋረጡ',
    cand: 'ተማራቂ / የተመረቁ'
  };

  const yr = snapshot.meta.currentYear || '2019';
  const sem = snapshot.meta.currentSemester || '1';

  const lines = [
    `🎓 <b>የተማሪዎች ዝርዝር — ${esc(filterLabels[filter] || filterLabels.all)}</b>`,
    `📊 ብዛት: <b>${sorted.length}</b> | ገጽ <b>${safePage + 1}/${totalPages}</b>`,
    `━━━━━━━━━━━━━━━━━━━━`
  ];

  const itemButtons: AdminInlineButton[][] = [];
  if (slice.length === 0) {
    lines.push(`<i>በዚህ ምድብ ውስጥ ተማሪ አልተገኘም።</i>`);
  } else {
    slice.forEach((s, idx) => {
      const num = safePage * pageSize + idx + 1;
      const prog = s.program === 'Degree' ? 'ዲግሪ' : 'ዲፕሎማ';
      const statusBadge =
        s.graduationStatus === 'DROPPED_OUT'
          ? '⚠️ ያቋረጠ'
          : s.graduationStatus === 'GRADUATED'
          ? '🎓 ተመረቀ'
          : s.studyMode === 'SELECTIVE'
          ? '🎯 መርጦ'
          : '🟢 ንቁ';
      const feeRec = snapshot.feePayments.find(
        (p) => (p.studentUid === s.uid || p.studentId === s.id) && p.academicYear === yr && p.semester === sem
      );
      const exp = feeRec?.expectedFee ?? getDefaultSemesterFee(s.program);
      const paid = feeRec?.amountPaid ?? 0;
      const feeTag = paid >= exp ? '💰✅' : paid > 0 ? '💰🟡' : '💰⏳';

      lines.push(
        `<b>${num}. ${esc(s.name)}</b> (<code>${esc(s.id)}</code>)\n   ${prog} · ${s.currentStudyYear || 1}ኛ ዓመት · ${statusBadge} · ${feeTag}`
      );
    });

    for (let i = 0; i < slice.length; i += 2) {
      const row: AdminInlineButton[] = [
        {
          text: `👤 ${slice[i].id}`,
          callback_data: `adm:stu:${slice[i].uid.slice(0, 44)}`
        }
      ];
      if (slice[i + 1]) {
        row.push({
          text: `👤 ${slice[i + 1].id}`,
          callback_data: `adm:stu:${slice[i + 1].uid.slice(0, 44)}`
        });
      }
      itemButtons.push(row);
    }
  }

  lines.push(``, `🔎 <i>ሙሉ መረጃ ለማየት የተማሪ ID ወይም ስም መጻፍ ወይም ከታች ID መጫን ይችላሉ።</i>`);

  const keyboard: AdminInlineButton[][] = [
    [
      { text: filter === 'all' ? '✅ ሁሉም' : 'ሁሉም', callback_data: 'adm:st:all:0' },
      { text: filter === 'deg' ? '✅ ዲግሪ' : 'ዲግሪ', callback_data: 'adm:st:deg:0' },
      { text: filter === 'dip' ? '✅ ዲፕሎማ' : 'ዲፕሎማ', callback_data: 'adm:st:dip:0' }
    ],
    [
      { text: filter === 'sel' ? '✅ መርጦ' : 'መርጦ', callback_data: 'adm:st:sel:0' },
      { text: filter === 'cand' ? '✅ ተማራቂ' : 'ተማራቂ', callback_data: 'adm:st:cand:0' },
      { text: filter === 'drop' ? '✅ ያቋረጡ' : 'ያቋረጡ', callback_data: 'adm:st:drop:0' }
    ],
    ...itemButtons
  ];

  if (totalPages > 1) {
    const nav: AdminInlineButton[] = [];
    if (safePage > 0) nav.push({ text: '⬅️ ቀዳሚ', callback_data: `adm:st:${filter}:${safePage - 1}` });
    nav.push({ text: `📄 ${safePage + 1}/${totalPages}`, callback_data: `adm:st:${filter}:${safePage}` });
    if (safePage < totalPages - 1) nav.push({ text: 'ቀጣይ ➡️', callback_data: `adm:st:${filter}:${safePage + 1}` });
    keyboard.push(nav);
  }
  keyboard.push(ADMIN_FOOTER_NAV);

  return { htmlText: clipText(lines), keyboard };
}

export function buildAdminStudentDetailMessage(
  student: Student,
  snapshot: AdminBotSnapshot,
  extra: AdminExtraData
): AdminViewReply {
  const progAm = student.program === 'Degree' ? 'ዲግሪ (Degree)' : 'ዲፕሎማ (Diploma)';
  const enName = (student.nameEn && student.nameEn.trim()) || transliterateAmharicNameToEnglish(student.name);
  const passkey = snapshot.userPasswords[student.uid] || DEFAULT_STUDENT_PASSKEYS[student.uid] || generateStudentPasskey(student);

  const terms = getStudentTermsAdmin(student, snapshot.meta, snapshot.courses);
  let totalQ = 0;
  let totalCr = 0;
  const termLines: string[] = [];
  const termButtons: AdminInlineButton[] = [];

  terms.forEach((t) => {
    const tc = getCoursesForStudentTermAdmin(student, snapshot.courses, snapshot.grades, t.year, t.sem);
    const stats = getStudentPerformanceStats(student, tc, snapshot.grades, t.year, t.sem);
    if (stats.totalCredits > 0) {
      totalQ += stats.rawGpa * stats.totalCredits;
      totalCr += stats.totalCredits;
    }
    termLines.push(`• <b>${esc(t.label)}:</b> GPA <code>${stats.gpaStr}</code> (${stats.gradedCourseCount}/${tc.length} ኮርሶች)`);
    termButtons.push({
      text: `📊 ${t.label} (${stats.gpaStr})`,
      callback_data: `adm:stug:${student.uid.slice(0, 36)}:${t.id.slice(0, 12)}`
    });
  });

  const cgpa = totalCr > 0 ? (totalQ / totalCr).toFixed(2) : '0.00';
  const yr = snapshot.meta.currentYear || '2019';
  const sem = snapshot.meta.currentSemester || '1';
  const feeRec = snapshot.feePayments.find(
    (p) => (p.studentUid === student.uid || p.studentId === student.id) && p.academicYear === yr && p.semester === sem
  );
  const exp = feeRec?.expectedFee ?? getDefaultSemesterFee(student.program);
  const paid = feeRec?.amountPaid ?? 0;
  const bal = Math.max(0, exp - paid);

  const studentSubs = extra.examSubmissions.filter((sub) => sub.studentUid === student.uid || sub.studentId === student.id);
  const releasedFlag = snapshot.meta.individualGradeRelease?.[student.uid];
  const releaseLabel =
    releasedFlag === false ? '🔒 በግል ታግዷል' : releasedFlag === true ? '🌐 በግል ተለቋል' : snapshot.meta.gradePublished ? '🌐 አጠቃላይ ክፍት' : '🔒 አጠቃላይ ታግዷል';

  const lines = [
    `👑 <b>የተማሪ ሙሉ የዋና አድሚን መዝገብ</b>`,
    `━━━━━━━━━━━━━━━━━━━━`,
    `👤 <b>ስም:</b> ${esc(student.name)}${enName ? ` (${esc(enName)})` : ''}`,
    `🆔 <b>ID / UID:</b> <code>${esc(student.id)}</code> / <code>${esc(student.uid)}</code>`,
    `🎓 <b>መርሐ ግብር:</b> ${esc(progAm)} · ${student.currentStudyYear || 1}ኛ ዓመት (ገባ: ${esc(student.admissionYear || '—')})`,
    `⚧ <b>ጾታ:</b> ${esc(student.gender)} | <b>ሁኔታ:</b> ${esc(student.graduationStatus || 'ACTIVE')}${student.studyMode === 'SELECTIVE' ? ' (Selective)' : ''}`,
    ...(student.phone || student.email ? [`📞 <b>አድራሻ:</b> ${esc([student.phone, student.email].filter(Boolean).join(' · '))}`] : []),
    `🔑 <b>የተማሪ ፖርታል ቁልፍ (Passkey):</b> <code>${esc(passkey)}</code>`,
    `🔓 <b>የውጤት መልቀቂያ ሁኔታ:</b> ${releaseLabel}`,
    `💰 <b>የሴሚስተር ክፍያ (${esc(yr)}/${esc(sem)}ኛ):</b> የተከፈለ ${fmtMoney(paid)} / ${fmtMoney(exp)} ብር (ቀሪ: ${fmtMoney(bal)} ብር)`,
    `📝 <b>ኦንላይን ፈተናዎች:</b> ${studentSubs.length} የተመለሱ ፈተናዎች`,
    ``,
    `📊 <b>የሴሚስተር ውጤቶች (CGPA: <code>${cgpa}</code> | ክሬዲት: ${totalCr}):</b>`,
    ...termLines
  ];

  const keyboard: AdminInlineButton[][] = [];
  for (let i = 0; i < termButtons.length; i += 2) {
    keyboard.push(termButtons.slice(i, i + 2));
  }
  keyboard.push([
    { text: '🪪 መታወቂያ (ID Card PDF)', callback_data: `sid:${student.uid.slice(0, 56)}` },
    { text: '🎓 የተማሪዎች ዝርዝር', callback_data: 'adm:st:all:0' }
  ]);
  keyboard.push(ADMIN_FOOTER_NAV);

  return { htmlText: clipText(lines), keyboard };
}

export function buildAdminStudentSemesterGradesMessage(
  student: Student,
  snapshot: AdminBotSnapshot,
  termId: string
): AdminViewReply {
  const [year = snapshot.meta.currentYear || '2019', sem = snapshot.meta.currentSemester || '1'] = termId.split('_');
  const tc = getCoursesForStudentTermAdmin(student, snapshot.courses, snapshot.grades, year, sem);
  const stats = getStudentPerformanceStats(student, tc, snapshot.grades, year, sem);

  const lines = [
    `📊 <b>የተማሪ ዝርዝር ውጤት (Admin Full View)</b>`,
    `👤 <b>${esc(student.name)}</b> (<code>${esc(student.id)}</code>)`,
    `📅 <b>ዘመን:</b> ${esc(year)} ዓ/ም — ${esc(sem)}ኛ ሴሚስተር | <b>GPA:</b> <code>${stats.gpaStr}</code> (${stats.gradedCourseCount}/${tc.length})`,
    `━━━━━━━━━━━━━━━━━━━━`
  ];

  if (tc.length === 0) {
    lines.push(`<i>በዚህ ሴሚስተር የተመዘገበ ኮርስ የለም።</i>`);
  } else {
    tc.forEach((c, idx) => {
      const criteria = getCourseAssessmentItems(c);
      const bd = resolveGradeBreakdown(snapshot.grades, student.uid, c.id, year, sem, student.id);
      const eff = getEffectiveGradeValues(bd, criteria);
      lines.push(
        eff.hasAny
          ? `${idx + 1}. <b>${esc(c.name)}</b> (${c.credits || 3} Cr)\n   ውጤት: <code>${eff.total.toFixed(1)}%</code> | <b>${esc(eff.letter)}</b> (${eff.points.toFixed(2)}) — ${esc(eff.desc)}`
          : `${idx + 1}. <b>${esc(c.name)}</b> (${c.credits || 3} Cr)\n   <i>ውጤት አልተሞላም (Pending)</i>`
      );
    });
  }

  return {
    htmlText: clipText(lines),
    keyboard: [
      [
        { text: '⬅️ ወደ ተማሪ መዝገብ', callback_data: `adm:stu:${student.uid.slice(0, 44)}` },
        { text: '🪪 መታወቂያ PDF', callback_data: `sid:${student.uid.slice(0, 56)}` }
      ],
      ADMIN_FOOTER_NAV
    ]
  };
}

export function buildAdminTeachersListMessage(snapshot: AdminBotSnapshot, page = 0): AdminViewReply {
  const list = [...snapshot.teachers];
  const pageSize = 8;
  const totalPages = Math.max(1, Math.ceil(list.length / pageSize));
  const safePage = Math.max(0, Math.min(totalPages - 1, page));
  const slice = list.slice(safePage * pageSize, (safePage + 1) * pageSize);

  const lines = [
    `👨‍🏫 <b>የመምህራን ዝርዝር እና የመግቢያ ቁልፎች</b>`,
    `📊 ጠቅላላ: <b>${list.length}</b> | ገጽ <b>${safePage + 1}/${totalPages}</b>`,
    `━━━━━━━━━━━━━━━━━━━━`
  ];

  const buttons: AdminInlineButton[][] = [];
  slice.forEach((tName, idx) => {
    const num = safePage * pageSize + idx + 1;
    const locked = snapshot.userPasswords[`_locked_${tName}`] === 'true';
    const key = snapshot.userPasswords[tName] || DEFAULT_TEACHER_KEYS[tName] || generateTeacherKey(tName, num);
    const assignedCount = snapshot.courses.filter((c) => c.teacher?.trim() === tName.trim()).length;
    const prof = snapshot.teacherProfiles.find((p) => p.teacherName?.trim() === tName.trim());
    lines.push(
      `<b>${num}. ${esc(tName)}</b> — ${locked ? '🔒 የታገደ' : '🟢 ንቁ'}\n   📘 ኮርሶች: ${assignedCount} | 🔑 ቁልፍ: <code>${esc(key)}</code>${prof?.phone ? ` | 📞 ${esc(prof.phone)}` : ''}`
    );
  });

  for (let i = 0; i < slice.length; i += 2) {
    const row: AdminInlineButton[] = [
      { text: `👨‍🏫 ${slice[i].slice(0, 18)}`, callback_data: `adm:tcd:${shortHash(slice[i], 12)}` }
    ];
    if (slice[i + 1]) {
      row.push({ text: `👨‍🏫 ${slice[i + 1].slice(0, 18)}`, callback_data: `adm:tcd:${shortHash(slice[i + 1], 12)}` });
    }
    buttons.push(row);
  }

  const keyboard: AdminInlineButton[][] = [...buttons];
  if (totalPages > 1) {
    const nav: AdminInlineButton[] = [];
    if (safePage > 0) nav.push({ text: '⬅️ ቀዳሚ', callback_data: `adm:tc:${safePage - 1}` });
    nav.push({ text: `📄 ${safePage + 1}/${totalPages}`, callback_data: `adm:tc:${safePage}` });
    if (safePage < totalPages - 1) nav.push({ text: 'ቀጣይ ➡️', callback_data: `adm:tc:${safePage + 1}` });
    keyboard.push(nav);
  }
  keyboard.push(ADMIN_FOOTER_NAV);
  return { htmlText: clipText(lines), keyboard };
}

export function buildAdminTeacherDetailMessage(teacherName: string, snapshot: AdminBotSnapshot): AdminViewReply {
  const normTarget = normalizeAmharicForComparison(stripTitles(teacherName));
  const assigned = snapshot.courses.filter(
    (c) =>
      c.teacher &&
      (c.teacher.trim() === teacherName.trim() || normalizeAmharicForComparison(stripTitles(c.teacher)) === normTarget)
  );
  const locked = snapshot.userPasswords[`_locked_${teacherName}`] === 'true';
  const idx = Math.max(0, snapshot.teachers.indexOf(teacherName));
  const key = snapshot.userPasswords[teacherName] || DEFAULT_TEACHER_KEYS[teacherName] || generateTeacherKey(teacherName, idx + 1);
  const prof = snapshot.teacherProfiles.find(
    (p) => p.teacherName?.trim() === teacherName.trim() || normalizeAmharicForComparison(stripTitles(p.teacherName || '')) === normTarget
  );

  const lines = [
    `👨‍🏫 <b>የመምህር ሙሉ መረጃ (Admin View)</b>`,
    `━━━━━━━━━━━━━━━━━━━━`,
    `👤 <b>ስም:</b> ${esc(teacherName)}`,
    `🔐 <b>ሁኔታ:</b> ${locked ? '🔒 የታገደ (Locked)' : '🟢 ንቁ (Active)'}`,
    `🔑 <b>የመግቢያ ቁልፍ:</b> <code>${esc(key)}</code>`,
    ...(prof
      ? [
          `🎓 <b>ትምህርት:</b> ${esc([prof.qualification, prof.fieldOfStudy, prof.graduatedSchool].filter(Boolean).join(' · ') || '—')}`,
          `📞 <b>መገናኛ:</b> ${esc([prof.phone, prof.email].filter(Boolean).join(' · ') || '—')} (ሰነዶች: ${prof.documents?.length || 0})`
        ]
      : []),
    ``,
    `📘 <b>የተመደቡ ኮርሶች (${assigned.length}):</b>`
  ];

  const courseBtns: AdminInlineButton[][] = [];
  if (assigned.length === 0) {
    lines.push(`<i>ኮርስ አልተመደበም።</i>`);
  } else {
    assigned.slice(0, 12).forEach((c, i) => {
      const yr = getCourseYear(c);
      const sem = getCourseSem(c);
      const enrolled = snapshot.students.filter((s) => isStudentEnrolledInCourse(s, c));
      const criteria = getCourseAssessmentItems(c);
      let filled = 0;
      enrolled.forEach((s) => {
        const bd = resolveGradeBreakdown(snapshot.grades, s.uid, c.id, yr, sem, s.id);
        if (getEffectiveGradeValues(bd, criteria).hasAny) filled += 1;
      });
      const sched = getCourseScheduleStatus(c);
      lines.push(
        `${i + 1}. <b>${esc(c.name)}</b> (<code>${esc(c.id)}</code>)\n   ${yr}/${sem}ኛ · ተማሪዎች: <b>${filled}/${enrolled.length}</b> ተሞልቷል${sched.startDualAm ? ` · 📅 ${esc(sched.startDualAm)}` : ''}`
      );
      courseBtns.push([
        {
          text: `📝 ${c.name.slice(0, 26)} (${filled}/${enrolled.length})`,
          callback_data: `adm:crg:${shortHash(c.id, 10)}:0`
        }
      ]);
    });
  }

  return {
    htmlText: clipText(lines),
    keyboard: [
      ...courseBtns,
      [{ text: '👨‍🏫 ወደ መምህራን ዝርዝር', callback_data: 'adm:tc:0' }],
      ADMIN_FOOTER_NAV
    ]
  };
}

export function buildAdminCoursesListMessage(snapshot: AdminBotSnapshot, page = 0): AdminViewReply {
  const list = [...snapshot.courses].sort((a, b) =>
    `${getCourseYear(b)}_${getCourseSem(b)}`.localeCompare(`${getCourseYear(a)}_${getCourseSem(a)}`)
  );
  const pageSize = 8;
  const totalPages = Math.max(1, Math.ceil(list.length / pageSize));
  const safePage = Math.max(0, Math.min(totalPages - 1, page));
  const slice = list.slice(safePage * pageSize, (safePage + 1) * pageSize);

  const lines = [
    `📘 <b>ኮርሶች እና የውጤት አሞላል ሁኔታ</b>`,
    `📊 ጠቅላላ: <b>${list.length}</b> | ገጽ <b>${safePage + 1}/${totalPages}</b>`,
    `━━━━━━━━━━━━━━━━━━━━`
  ];

  const buttons: AdminInlineButton[][] = [];
  slice.forEach((c, idx) => {
    const num = safePage * pageSize + idx + 1;
    const yr = getCourseYear(c);
    const sem = getCourseSem(c);
    const enrolled = snapshot.students.filter((s) => isStudentEnrolledInCourse(s, c));
    const criteria = getCourseAssessmentItems(c);
    let filled = 0;
    enrolled.forEach((s) => {
      const bd = resolveGradeBreakdown(snapshot.grades, s.uid, c.id, yr, sem, s.id);
      if (getEffectiveGradeValues(bd, criteria).hasAny) filled += 1;
    });
    const prog = c.program === 'Degree' ? 'ዲግሪ' : 'ዲፕሎማ';
    lines.push(
      `<b>${num}. ${esc(c.name)}</b> (<code>${esc(c.id)}</code>)\n   ${prog} · ${yr}/${sem}ኛ · 👨‍🏫 ${esc(c.teacher || 'አልተመደበም')} · 📝 <b>${filled}/${enrolled.length}</b>`
    );
    buttons.push([
      { text: `📝 ${c.name.slice(0, 26)} (${filled}/${enrolled.length})`, callback_data: `adm:crg:${shortHash(c.id, 10)}:0` }
    ]);
  });

  const keyboard: AdminInlineButton[][] = [...buttons];
  if (totalPages > 1) {
    const nav: AdminInlineButton[] = [];
    if (safePage > 0) nav.push({ text: '⬅️ ቀዳሚ', callback_data: `adm:cr:${safePage - 1}` });
    nav.push({ text: `📄 ${safePage + 1}/${totalPages}`, callback_data: `adm:cr:${safePage}` });
    if (safePage < totalPages - 1) nav.push({ text: 'ቀጣይ ➡️', callback_data: `adm:cr:${safePage + 1}` });
    keyboard.push(nav);
  }
  keyboard.push(ADMIN_FOOTER_NAV);
  return { htmlText: clipText(lines), keyboard };
}

export function buildAdminCourseGradebookMessage(
  course: Course,
  snapshot: AdminBotSnapshot,
  page = 0
): AdminViewReply {
  const yr = getCourseYear(course);
  const sem = getCourseSem(course);
  const cHash = shortHash(course.id, 10);
  const criteria = getCourseAssessmentItems(course);
  const enrolled = sortStudentsByAmharicName(snapshot.students.filter((s) => isStudentEnrolledInCourse(s, course)));

  let filled = 0;
  let sum = 0;
  enrolled.forEach((s) => {
    const bd = resolveGradeBreakdown(snapshot.grades, s.uid, course.id, yr, sem, s.id);
    const eff = getEffectiveGradeValues(bd, criteria);
    if (eff.hasAny) {
      filled += 1;
      sum += eff.total;
    }
  });
  const avg = filled > 0 ? (sum / filled).toFixed(1) : '—';

  const pageSize = 8;
  const totalPages = Math.max(1, Math.ceil(enrolled.length / pageSize));
  const safePage = Math.max(0, Math.min(totalPages - 1, page));
  const slice = enrolled.slice(safePage * pageSize, (safePage + 1) * pageSize);

  const lines = [
    `📝 <b>የኮርስ ሙሉ ውጤት መዝገብ (Admin Sheet)</b>`,
    `📘 <b>${esc(course.name)}</b> (<code>${esc(course.id)}</code>)`,
    `👨‍🏫 ${esc(course.teacher || '—')} | ${yr}/${sem}ኛ | የተሞላ: <b>${filled}/${enrolled.length}</b> | አማካይ: <b>${avg}%</b>`,
    `━━━━━━━━━━━━━━━━━━━━`
  ];

  if (slice.length === 0) {
    lines.push(`<i>የተመዘገበ ተማሪ የለም።</i>`);
  } else {
    slice.forEach((s, idx) => {
      const num = safePage * pageSize + idx + 1;
      const bd = resolveGradeBreakdown(snapshot.grades, s.uid, course.id, yr, sem, s.id);
      const eff = getEffectiveGradeValues(bd, criteria);
      const breakdownStr =
        bd && criteria.some((item, cIdx) => getCriterionScore(bd, item.id, cIdx) > 0)
          ? criteria
              .map((item, cIdx) => `${esc(item.label.slice(0, 8))}:${getCriterionScore(bd, item.id, cIdx)}`)
              .join(' · ')
          : '';
      lines.push(
        `<b>${num}. ${esc(s.name)}</b> (<code>${esc(s.id)}</code>)` +
          (breakdownStr ? `\n   ${breakdownStr}` : '') +
          (eff.hasAny
            ? `\n   ✅ <b>${eff.total.toFixed(1)}%</b> | <b>${esc(eff.letter)}</b> (${eff.points.toFixed(2)})`
            : `\n   ⏳ <i>አልተሞላም</i>`)
      );
    });
  }

  const keyboard: AdminInlineButton[][] = [];
  if (totalPages > 1) {
    const nav: AdminInlineButton[] = [];
    if (safePage > 0) nav.push({ text: '⬅️ ቀዳሚ', callback_data: `adm:crg:${cHash}:${safePage - 1}` });
    nav.push({ text: `📄 ${safePage + 1}/${totalPages}`, callback_data: `adm:crg:${cHash}:${safePage}` });
    if (safePage < totalPages - 1) nav.push({ text: 'ቀጣይ ➡️', callback_data: `adm:crg:${cHash}:${safePage + 1}` });
    keyboard.push(nav);
  }
  keyboard.push([{ text: '📘 ወደ ኮርሶች ዝርዝር', callback_data: 'adm:cr:0' }]);
  keyboard.push(ADMIN_FOOTER_NAV);
  return { htmlText: clipText(lines), keyboard };
}

export function buildAdminExamsListMessage(extra: AdminExtraData, page = 0): AdminViewReply {
  const exams = [...extra.courseExams].sort((a, b) => (b.updatedAtMs || 0) - (a.updatedAtMs || 0));
  const pageSize = 8;
  const totalPages = Math.max(1, Math.ceil(exams.length / pageSize));
  const safePage = Math.max(0, Math.min(totalPages - 1, page));
  const slice = exams.slice(safePage * pageSize, (safePage + 1) * pageSize);

  const lines = [
    `📝 <b>ኦንላይን ፈተናዎች እና የተማሪ መልሶች</b>`,
    `📊 ጠቅላላ ፈተናዎች: <b>${exams.length}</b> | ጠቅላላ መልሶች: <b>${extra.examSubmissions.length}</b> | ገጽ <b>${safePage + 1}/${totalPages}</b>`,
    `━━━━━━━━━━━━━━━━━━━━`
  ];

  const buttons: AdminInlineButton[][] = [];
  if (slice.length === 0) {
    lines.push(`<i>እስካሁን የተፈጠረ ኦንላይን ፈተና የለም።</i>`);
  } else {
    slice.forEach((ex, idx) => {
      const num = safePage * pageSize + idx + 1;
      const subs = extra.examSubmissions.filter((s) => s.examId === ex.id);
      const avgPct =
        subs.length > 0
          ? `${(subs.reduce((s, x) => s + (Number(x.percentage) || 0), 0) / subs.length).toFixed(1)}%`
          : '—';
      lines.push(
        `<b>${num}. ${esc(ex.title)}</b> — ${ex.published ? '🌐 ይፋ' : '📝 ረቂቅ (Draft)'}\n   📘 ${esc(ex.courseName)} | 👨‍🏫 ${esc(ex.teacherName)}\n   ❓ ${ex.questions?.length || 0} ጥያቄ (${ex.totalPoints} ነጥብ) | 📥 መልሶች: <b>${subs.length}</b> (አማካይ: ${avgPct})`
      );
      buttons.push([
        { text: `📋 ${ex.title.slice(0, 24)} (${subs.length})`, callback_data: `adm:exs:${shortHash(ex.id, 10)}:0` }
      ]);
    });
  }

  const keyboard: AdminInlineButton[][] = [...buttons];
  if (totalPages > 1) {
    const nav: AdminInlineButton[] = [];
    if (safePage > 0) nav.push({ text: '⬅️ ቀዳሚ', callback_data: `adm:ex:${safePage - 1}` });
    nav.push({ text: `📄 ${safePage + 1}/${totalPages}`, callback_data: `adm:ex:${safePage}` });
    if (safePage < totalPages - 1) nav.push({ text: 'ቀጣይ ➡️', callback_data: `adm:ex:${safePage + 1}` });
    keyboard.push(nav);
  }
  keyboard.push(ADMIN_FOOTER_NAV);
  return { htmlText: clipText(lines), keyboard };
}

export function buildAdminExamSubmissionsMessage(
  exam: CourseExam,
  extra: AdminExtraData,
  page = 0
): AdminViewReply {
  const subs = extra.examSubmissions
    .filter((s) => s.examId === exam.id)
    .sort((a, b) => (b.submittedAtMs || 0) - (a.submittedAtMs || 0));
  const eHash = shortHash(exam.id, 10);
  const pageSize = 10;
  const totalPages = Math.max(1, Math.ceil(subs.length / pageSize));
  const safePage = Math.max(0, Math.min(totalPages - 1, page));
  const slice = subs.slice(safePage * pageSize, (safePage + 1) * pageSize);

  const lines = [
    `📋 <b>የፈተና ውጤት ዝርዝር</b>`,
    `📝 <b>${esc(exam.title)}</b> — <i>${esc(exam.courseName)}</i>`,
    `👨‍🏫 ${esc(exam.teacherName)} | መልሶች: <b>${subs.length}</b> | ገጽ <b>${safePage + 1}/${totalPages}</b>`,
    `━━━━━━━━━━━━━━━━━━━━`
  ];

  if (slice.length === 0) {
    lines.push(`<i>እስካሁን ይህን ፈተና የወሰደ ተማሪ የለም።</i>`);
  } else {
    slice.forEach((sub, idx) => {
      const num = safePage * pageSize + idx + 1;
      lines.push(
        `${num}. <b>${esc(sub.studentName)}</b> (<code>${esc(sub.studentId)}</code>)\n   ነጥብ: <b>${sub.earnedPoints}/${sub.totalPoints}</b> (${sub.percentage.toFixed(1)}%) · ወደ ውጤት: <code>${sub.scaledScore}/${sub.targetCriterionMax}</code>`
      );
    });
  }

  const keyboard: AdminInlineButton[][] = [];
  if (totalPages > 1) {
    const nav: AdminInlineButton[] = [];
    if (safePage > 0) nav.push({ text: '⬅️ ቀዳሚ', callback_data: `adm:exs:${eHash}:${safePage - 1}` });
    nav.push({ text: `📄 ${safePage + 1}/${totalPages}`, callback_data: `adm:exs:${eHash}:${safePage}` });
    if (safePage < totalPages - 1) nav.push({ text: 'ቀጣይ ➡️', callback_data: `adm:exs:${eHash}:${safePage + 1}` });
    keyboard.push(nav);
  }
  keyboard.push([{ text: '📝 ወደ ፈተናዎች ዝርዝር', callback_data: 'adm:ex:0' }]);
  keyboard.push(ADMIN_FOOTER_NAV);
  return { htmlText: clipText(lines), keyboard };
}

export function buildAdminFinanceMessage(
  snapshot: AdminBotSnapshot,
  extra: AdminExtraData,
  tab: 'sum' | 'unpaid' | 'paid' | 'ledger' = 'sum',
  page = 0
): AdminViewReply {
  const fin = computeFinanceSummary(snapshot, extra);
  const lines: string[] = [
    `💰 <b>የዋና አድሚን ፋይናንስና ክፍያ መቆጣጠሪያ</b>`,
    `📅 ወቅታዊ ሴሚስተር: <b>${esc(fin.yr)} ዓ/ም — ${esc(fin.sem)}ኛ</b>`,
    `━━━━━━━━━━━━━━━━━━━━`
  ];

  const pageSize = 10;
  let totalPages = 1;
  let safePage = 0;

  if (tab === 'sum') {
    const recentLedger = [...extra.financialLedger]
      .sort((a, b) => (b.updatedAtMs || b.createdAtMs || 0) - (a.updatedAtMs || a.createdAtMs || 0))
      .slice(0, 5);
    lines.push(
      `🎓 <b>የተማሪዎች ትምህርት ክፍያ (${esc(fin.yr)}/${esc(fin.sem)}ኛ):</b>`,
      `• የሚጠበቅ ጠቅላላ: <b>${fmtMoney(fin.expectedTerm)} ብር</b>`,
      `• የተሰበሰበ: <b>${fmtMoney(fin.paidTerm)} ብር</b>`,
      `• ቀሪ (ያልተከፈለ): <b>${fmtMoney(fin.balanceTerm)} ብር</b>`,
      `• ሁኔታ: ✅ ሙሉ ${fin.paidCount} | 🟡 ከፊል ${fin.partialCount} | ⏳ ያልከፈሉ ${fin.unpaidCount}`,
      `• ጠቅላላ የተመዘገበ ክፍያ (ሁሉም ዘመን): <b>${fmtMoney(fin.allFeePaidTotal)} ብር</b>`,
      ``,
      `📒 <b>የትምህርት ቤት ገቢና ወጪ መዝገብ (${extra.financialLedger.length} ንጥሎች):</b>`,
      `• ጠቅላላ ገቢ: <b>+${fmtMoney(fin.ledgerIncome)} ብር</b>`,
      `• ጠቅላላ ወጪ: <b>-${fmtMoney(fin.ledgerExpense)} ብር</b>`,
      `• የተጣራ ቀሪ: <b>${fmtMoney(fin.ledgerNet)} ብር</b>`
    );
    if (recentLedger.length > 0) {
      lines.push(``, `🕒 <b>የቅርብ ጊዜ የመዝገብ እንቅስቃሴዎች:</b>`);
      recentLedger.forEach((e) => {
        const sign = e.type === 'INCOME' ? '🟢 +' : '🔴 -';
        lines.push(`• ${sign}${fmtMoney(e.amount)} ብር — ${esc(e.title)} (${esc(e.date)})`);
      });
    }
  } else if (tab === 'unpaid') {
    totalPages = Math.max(1, Math.ceil(fin.unpaidList.length / pageSize));
    safePage = Math.max(0, Math.min(totalPages - 1, page));
    const slice = fin.unpaidList.slice(safePage * pageSize, (safePage + 1) * pageSize);
    lines.push(`⏳ <b>ያልተከፈለ / ቀሪ ክፍያ ያለባቸው ተማሪዎች (${fin.unpaidList.length})</b> — ገጽ ${safePage + 1}/${totalPages}`);
    if (slice.length === 0) lines.push(`<i>ሁሉም ንቁ ተማሪዎች ሙሉ ክፍያ ከፍለዋል!</i>`);
    slice.forEach((item, idx) => {
      lines.push(
        `${safePage * pageSize + idx + 1}. <b>${esc(item.student.name)}</b> (<code>${esc(item.student.id)}</code>)\n   የተከፈለ: ${fmtMoney(item.paid)} / ${fmtMoney(item.expected)} | ቀሪ: <b>${fmtMoney(item.balance)} ብር</b>`
      );
    });
  } else if (tab === 'paid') {
    totalPages = Math.max(1, Math.ceil(fin.paidList.length / pageSize));
    safePage = Math.max(0, Math.min(totalPages - 1, page));
    const slice = fin.paidList.slice(safePage * pageSize, (safePage + 1) * pageSize);
    lines.push(`✅ <b>የተመዘገቡ የተማሪ ክፍያዎች (${fin.paidList.length})</b> — ገጽ ${safePage + 1}/${totalPages}`);
    if (slice.length === 0) lines.push(`<i>የተመዘገበ ክፍያ አልተገኘም።</i>`);
    slice.forEach((p, idx) => {
      lines.push(
        `${safePage * pageSize + idx + 1}. <b>${esc(p.studentName)}</b> (<code>${esc(p.studentId)}</code>) · ${esc(p.academicYear)}/${esc(p.semester)}ኛ\n   <b>${fmtMoney(p.amountPaid)}</b> / ${fmtMoney(p.expectedFee)} ብር (${esc(p.status)}${p.receiptNumber ? ` · #${esc(p.receiptNumber)}` : ''})`
      );
    });
  } else {
    const sorted = [...extra.financialLedger].sort(
      (a, b) => (b.updatedAtMs || b.createdAtMs || 0) - (a.updatedAtMs || a.createdAtMs || 0)
    );
    totalPages = Math.max(1, Math.ceil(sorted.length / pageSize));
    safePage = Math.max(0, Math.min(totalPages - 1, page));
    const slice = sorted.slice(safePage * pageSize, (safePage + 1) * pageSize);
    lines.push(`📒 <b>የገቢና ወጪ መዝገብ (${sorted.length})</b> — ገጽ ${safePage + 1}/${totalPages}`);
    if (slice.length === 0) lines.push(`<i>የመዝገብ ንጥል የለም።</i>`);
    slice.forEach((e, idx) => {
      const sign = e.type === 'INCOME' ? '🟢 ገቢ +' : '🔴 ወጪ -';
      lines.push(
        `${safePage * pageSize + idx + 1}. ${sign}<b>${fmtMoney(e.amount)} ብር</b> — ${esc(e.title)}\n   📅 ${esc(e.date)} | ${esc(e.category)}${e.recordedBy ? ` | ✍️ ${esc(e.recordedBy)}` : ''}`
      );
    });
  }

  const keyboard: AdminInlineButton[][] = [
    [
      { text: tab === 'sum' ? '✅ ማጠቃለያ' : 'ማጠቃለያ', callback_data: 'adm:fn:sum:0' },
      { text: tab === 'unpaid' ? `✅ ቀሪ (${fin.unpaidList.length})` : `ቀሪ (${fin.unpaidList.length})`, callback_data: 'adm:fn:unpaid:0' }
    ],
    [
      { text: tab === 'paid' ? `✅ ክፍያዎች (${fin.paidList.length})` : `ክፍያዎች (${fin.paidList.length})`, callback_data: 'adm:fn:paid:0' },
      { text: tab === 'ledger' ? `✅ መዝገብ (${extra.financialLedger.length})` : `መዝገብ (${extra.financialLedger.length})`, callback_data: 'adm:fn:ledger:0' }
    ]
  ];
  if (totalPages > 1) {
    const nav: AdminInlineButton[] = [];
    if (safePage > 0) nav.push({ text: '⬅️ ቀዳሚ', callback_data: `adm:fn:${tab}:${safePage - 1}` });
    nav.push({ text: `📄 ${safePage + 1}/${totalPages}`, callback_data: `adm:fn:${tab}:${safePage}` });
    if (safePage < totalPages - 1) nav.push({ text: 'ቀጣይ ➡️', callback_data: `adm:fn:${tab}:${safePage + 1}` });
    keyboard.push(nav);
  }
  keyboard.push(ADMIN_FOOTER_NAV);
  return { htmlText: clipText(lines), keyboard };
}

export function buildAdminSecurityMessage(
  snapshot: AdminBotSnapshot,
  extra: AdminExtraData,
  tab: 'alerts' | 'sessions' | 'blocked' = 'alerts',
  page = 0
): AdminViewReply {
  const unread = extra.securityAlerts.filter((a) => !a.read).length;
  const onlineCutoff = Date.now() - 180_000;
  const activeSess = extra.activeSessions
    .filter((s) => s.active)
    .sort((a, b) => (b.lastSeenMs || 0) - (a.lastSeenMs || 0));
  const blocked = extra.blockedBrowsers.filter((b) => b.blocked).sort((a, b) => (b.blockedAtMs || 0) - (a.blockedAtMs || 0));

  const lines = [
    `🚨 <b>የደህንነት ክትትል፣ ክፍለ-ጊዜዎች እና እገዳዎች</b>`,
    `🔔 ማስጠንቀቂያዎች: <b>${extra.securityAlerts.length}</b> (${unread} ያልተነበቡ) | 🟢 ክፍለ-ጊዜ: <b>${activeSess.length}</b> | 🚫 የታገዱ: <b>${blocked.length}</b>`,
    `🛡️ Auto-Block ገደብ: <b>${snapshot.meta.autoBlockThreshold ?? 5}</b> ሙከራዎች`,
    `━━━━━━━━━━━━━━━━━━━━`
  ];

  const pageSize = 8;
  let totalPages = 1;
  let safePage = 0;

  if (tab === 'alerts') {
    const sorted = [...extra.securityAlerts].sort((a, b) => (b.timestampMs || 0) - (a.timestampMs || 0));
    totalPages = Math.max(1, Math.ceil(sorted.length / pageSize));
    safePage = Math.max(0, Math.min(totalPages - 1, page));
    const slice = sorted.slice(safePage * pageSize, (safePage + 1) * pageSize);
    lines.push(`🔔 <b>የደህንነት ማስጠንቀቂያዎች</b> — ገጽ ${safePage + 1}/${totalPages}`);
    if (slice.length === 0) lines.push(`<i>ምንም የደህንነት ማስጠንቀቂያ አልተመዘገበም።</i>`);
    slice.forEach((a, idx) => {
      const sev = a.severity === 'CRITICAL' ? '🔴' : a.severity === 'HIGH' ? '🟠' : '🟡';
      lines.push(
        `${safePage * pageSize + idx + 1}. ${sev} <b>${esc(a.role)}</b> · ${esc(a.reason)} ${a.read ? '' : '🆕'}\n   🎯 ${esc(a.attemptedTarget)} | 🕒 ${esc((a.timestampIso || '').slice(0, 19).replace('T', ' '))}\n   🌐 ${esc([a.browserName, a.locationLabel].filter(Boolean).join(' · ') || '—')}`
      );
    });
  } else if (tab === 'sessions') {
    totalPages = Math.max(1, Math.ceil(activeSess.length / pageSize));
    safePage = Math.max(0, Math.min(totalPages - 1, page));
    const slice = activeSess.slice(safePage * pageSize, (safePage + 1) * pageSize);
    lines.push(`🟢 <b>ንቁ የተጠቃሚ ክፍለ-ጊዜዎች (Sessions)</b> — ገጽ ${safePage + 1}/${totalPages}`);
    if (slice.length === 0) lines.push(`<i>ንቁ ክፍለ-ጊዜ የለም።</i>`);
    slice.forEach((s, idx) => {
      const online = s.lastSeenMs >= onlineCutoff ? '🟢 ኦንላይን' : '⚪ ቅርብ';
      lines.push(
        `${safePage * pageSize + idx + 1}. ${online} <b>${esc(s.userName)}</b> (${esc(s.role)})\n   💻 ${esc([s.deviceType, s.browserName, s.locationLabel].filter(Boolean).join(' · '))}`
      );
    });
  } else {
    totalPages = Math.max(1, Math.ceil(blocked.length / pageSize));
    safePage = Math.max(0, Math.min(totalPages - 1, page));
    const slice = blocked.slice(safePage * pageSize, (safePage + 1) * pageSize);
    lines.push(`🚫 <b>የታገዱ ብራውዘሮች (Blocked Browsers)</b> — ገጽ ${safePage + 1}/${totalPages}`);
    if (slice.length === 0) lines.push(`<i>የታገደ ብራውዘር የለም።</i>`);
    slice.forEach((b, idx) => {
      lines.push(
        `${safePage * pageSize + idx + 1}. 🚫 <code>${esc(b.browserId.slice(0, 20))}</code>\n   ምክንያት: ${esc(b.reason)} | በ: ${esc(b.blockedBy)}`
      );
    });
  }

  const keyboard: AdminInlineButton[][] = [
    [
      { text: tab === 'alerts' ? `✅ ማስጠንቀቂያ (${extra.securityAlerts.length})` : `ማስጠንቀቂያ (${extra.securityAlerts.length})`, callback_data: 'adm:sc:alerts:0' },
      { text: tab === 'sessions' ? `✅ ኦንላይን (${activeSess.length})` : `ኦንላይን (${activeSess.length})`, callback_data: 'adm:sc:sessions:0' },
      { text: tab === 'blocked' ? `✅ የታገዱ (${blocked.length})` : `የታገዱ (${blocked.length})`, callback_data: 'adm:sc:blocked:0' }
    ]
  ];
  if (totalPages > 1) {
    const nav: AdminInlineButton[] = [];
    if (safePage > 0) nav.push({ text: '⬅️ ቀዳሚ', callback_data: `adm:sc:${tab}:${safePage - 1}` });
    nav.push({ text: `📄 ${safePage + 1}/${totalPages}`, callback_data: `adm:sc:${tab}:${safePage}` });
    if (safePage < totalPages - 1) nav.push({ text: 'ቀጣይ ➡️', callback_data: `adm:sc:${tab}:${safePage + 1}` });
    keyboard.push(nav);
  }
  keyboard.push(ADMIN_FOOTER_NAV);
  return { htmlText: clipText(lines), keyboard };
}

export function buildAdminPasskeysMessage(
  snapshot: AdminBotSnapshot,
  tab: 'roles' | 'teachers' | 'students' = 'roles',
  page = 0
): AdminViewReply {
  const lines = [
    `🔑 <b>የመግቢያ ቁልፎች መዝገብ (Passkeys)</b>`,
    `━━━━━━━━━━━━━━━━━━━━`
  ];
  const pageSize = 12;
  let totalPages = 1;
  let safePage = 0;

  if (tab === 'roles') {
    const passcodeCfg = resolveExpectedAdminPasscode(snapshot);
    lines.push(
      `👑 <b>ዋና አድሚን (Admin):</b> <code>••••••</code> <i>(ለደህንነት ተደብቋል)</i>`,
      `🔐 <b>የቴሌግራም አድሚን PIN:</b> ${passcodeCfg.configured ? `ተዘጋጅቷል (<code>${esc(passcodeCfg.source)}</code>)` : '⚠️ አልተዘጋጀም'}`,
      `🎓 <b>ዋና ዲን (dean):</b> <code>${esc(snapshot.userPasswords['dean'] || '---')}</code>`,
      `🗂 <b>ሪጅስተራል (registrar):</b> <code>${esc(snapshot.userPasswords['registrar'] || '---')}</code>`
    );
  } else if (tab === 'teachers') {
    totalPages = Math.max(1, Math.ceil(snapshot.teachers.length / pageSize));
    safePage = Math.max(0, Math.min(totalPages - 1, page));
    const slice = snapshot.teachers.slice(safePage * pageSize, (safePage + 1) * pageSize);
    lines.push(`👨‍🏫 <b>የመምህራን ቁልፎች</b> — ገጽ ${safePage + 1}/${totalPages}`);
    slice.forEach((t, idx) => {
      const locked = snapshot.userPasswords[`_locked_${t}`] === 'true';
      const key = snapshot.userPasswords[t] || DEFAULT_TEACHER_KEYS[t] || generateTeacherKey(t, safePage * pageSize + idx + 1);
      lines.push(`${safePage * pageSize + idx + 1}. ${locked ? '🔒' : '🔑'} <b>${esc(t)}:</b> <code>${esc(key)}</code>`);
    });
  } else {
    const sorted = sortStudentsByAmharicName(snapshot.students);
    totalPages = Math.max(1, Math.ceil(sorted.length / pageSize));
    safePage = Math.max(0, Math.min(totalPages - 1, page));
    const slice = sorted.slice(safePage * pageSize, (safePage + 1) * pageSize);
    lines.push(`🎓 <b>የተማሪዎች ቁልፎች</b> — ገጽ ${safePage + 1}/${totalPages}`);
    slice.forEach((s, idx) => {
      const key = snapshot.userPasswords[s.uid] || DEFAULT_STUDENT_PASSKEYS[s.uid] || generateStudentPasskey(s, idx + 1);
      lines.push(`${safePage * pageSize + idx + 1}. <b>${esc(s.name)}</b> (<code>${esc(s.id)}</code>): <code>${esc(key)}</code>`);
    });
  }

  const keyboard: AdminInlineButton[][] = [
    [
      { text: tab === 'roles' ? '✅ ኃላፊዎች' : 'ኃላፊዎች', callback_data: 'adm:ky:roles:0' },
      { text: tab === 'teachers' ? '✅ መምህራን' : 'መምህራን', callback_data: 'adm:ky:teachers:0' },
      { text: tab === 'students' ? '✅ ተማሪዎች' : 'ተማሪዎች', callback_data: 'adm:ky:students:0' }
    ]
  ];
  if (totalPages > 1) {
    const nav: AdminInlineButton[] = [];
    if (safePage > 0) nav.push({ text: '⬅️ ቀዳሚ', callback_data: `adm:ky:${tab}:${safePage - 1}` });
    nav.push({ text: `📄 ${safePage + 1}/${totalPages}`, callback_data: `adm:ky:${tab}:${safePage}` });
    if (safePage < totalPages - 1) nav.push({ text: 'ቀጣይ ➡️', callback_data: `adm:ky:${tab}:${safePage + 1}` });
    keyboard.push(nav);
  }
  keyboard.push(ADMIN_FOOTER_NAV);
  return { htmlText: clipText(lines), keyboard };
}

export function buildAdminSystemStateMessage(snapshot: AdminBotSnapshot): AdminViewReply {
  const sr = snapshot.meta.semesterRelease;
  const indBlocked = Object.values(snapshot.meta.individualGradeRelease || {}).filter((v) => v === false).length;
  const activeAnn = snapshot.announcements.filter((a) => a.active).length;

  const lines = [
    `⚙️ <b>የሲስተም ሁኔታ እና ውጤት መልቀቂያ ቁጥጥር</b>`,
    `━━━━━━━━━━━━━━━━━━━━`,
    `📅 <b>ወቅታዊ ዘመን:</b> ${esc(snapshot.meta.currentYear)} ዓ/ም — ${esc(snapshot.meta.currentSemester)}ኛ ሴሚስተር`,
    `🔒 <b>የሲስተም ጥገና መቆለፊያ:</b> ${snapshot.meta.systemLocked ? '🔒 ተቆልፏል (Locked)' : '🟢 ክፍት ነው (Open)'}`,
    `🌐 <b>አጠቃላይ ውጤት መልቀቅ:</b> ${snapshot.meta.gradePublished ? '✅ ለሁሉም ክፍት' : '🔒 ታግዷል'}`,
    `👤 <b>በግል የታገዱ ተማሪዎች:</b> ${indBlocked}`,
    ``,
    `📊 <b>የሴሚስተር መልቀቂያ ቅንብር:</b>`,
    `• 2018 1ኛ: ${sr?.['2018_1'] !== false ? '✅' : '🔒'} | 2018 2ኛ: ${sr?.['2018_2'] !== false ? '✅' : '🔒'}`,
    `• 2019 1ኛ: ${sr?.['2019_1'] !== false ? '✅' : '🔒'} | 2019 2ኛ: ${sr?.['2019_2'] ? '✅' : '🔒'}`,
    `• ጥምር (Cumulative): ${sr?.cumulative !== false ? '✅' : '🔒'} | ሁሉም: ${sr?.all ? '✅' : '⚪'}`,
    ``,
    `📢 <b>ማሳወቂያዎች:</b> ${activeAnn} ንቁ / ${snapshot.announcements.length} ጠቅላላ`
  ];

  return {
    htmlText: lines.join('\n'),
    keyboard: [
      [{ text: `📢 ሁሉንም ማሳወቂያዎች እይ (${snapshot.announcements.length})`, callback_data: 'adm:an:0' }],
      ADMIN_FOOTER_NAV
    ]
  };
}

export function buildAdminAnnouncementsListMessage(snapshot: AdminBotSnapshot, page = 0): AdminViewReply {
  const sorted = [...snapshot.announcements].sort(
    (a, b) => (b.updatedAtMs || b.createdAtMs || 0) - (a.updatedAtMs || a.createdAtMs || 0)
  );
  const pageSize = 6;
  const totalPages = Math.max(1, Math.ceil(sorted.length / pageSize));
  const safePage = Math.max(0, Math.min(totalPages - 1, page));
  const slice = sorted.slice(safePage * pageSize, (safePage + 1) * pageSize);

  const lines = [
    `📢 <b>ሁሉም የትምህርት ቤቱ ማሳወቂያዎች</b>`,
    `📊 ጠቅላላ: <b>${sorted.length}</b> | ገጽ <b>${safePage + 1}/${totalPages}</b>`,
    `━━━━━━━━━━━━━━━━━━━━`
  ];

  if (slice.length === 0) {
    lines.push(`<i>ምንም ማሳወቂያ የለም።</i>`);
  } else {
    slice.forEach((a, idx) => {
      lines.push(
        `${safePage * pageSize + idx + 1}. ${a.active ? '🟢 ንቁ' : '⚪ የቆመ'}${a.pinned ? ' 📌' : ''} <b>${esc(a.title)}</b>\n   🎯 ${esc(a.targetAudience || 'STUDENTS')} (${esc(a.targetProgram)})\n   ${esc(a.message.slice(0, 180))}${a.message.length > 180 ? '...' : ''}`
      );
    });
  }

  const keyboard: AdminInlineButton[][] = [];
  if (totalPages > 1) {
    const nav: AdminInlineButton[] = [];
    if (safePage > 0) nav.push({ text: '⬅️ ቀዳሚ', callback_data: `adm:an:${safePage - 1}` });
    nav.push({ text: `📄 ${safePage + 1}/${totalPages}`, callback_data: `adm:an:${safePage}` });
    if (safePage < totalPages - 1) nav.push({ text: 'ቀጣይ ➡️', callback_data: `adm:an:${safePage + 1}` });
    keyboard.push(nav);
  }
  keyboard.push([{ text: '⚙️ ወደ ሲስተም ሁኔታ', callback_data: 'adm:sy' }]);
  keyboard.push(ADMIN_FOOTER_NAV);
  return { htmlText: clipText(lines), keyboard };
}

export function findStudentsForAdminQuery(students: Student[], rawQuery: string): Student[] {
  const q = rawQuery.trim();
  if (!q || q.length < 2 || q.length > 80) return [];
  const low = q.toLowerCase();
  const noSep = low.replace(/[\s\-/_]+/g, '');
  const bare = stripProgramPrefixFromId(noSep).toLowerCase();

  const exactId = students.filter((s) => {
    const sid = s.id.toLowerCase();
    const suid = s.uid.toLowerCase();
    return (
      sid === low ||
      suid === low ||
      sid.replace(/[-/_]/g, '') === noSep ||
      suid.replace(/[-/_]/g, '') === noSep ||
      (bare.length >= 4 && /^\d+$/.test(bare) && stripProgramPrefixFromId(sid).replace(/[-/_]/g, '').toLowerCase() === bare)
    );
  });
  if (exactId.length > 0) return exactId;

  const qNormAm = normalizeAmharicForComparison(q);
  const qPhon = normalizeEnglishNamePhonetic(q);
  return students.filter((s) => {
    const nameAm = normalizeAmharicForComparison(s.name || '');
    const nameEn = (s.nameEn || transliterateAmharicNameToEnglish(s.name || '')).toLowerCase();
    if (qNormAm && nameAm.includes(qNormAm)) return true;
    if (nameEn.includes(low)) return true;
    if (/^[a-z\s.'-]+$/i.test(q) && qPhon.length >= 3) {
      return nameEn
        .split(/\s+/)
        .some((tok) => normalizeEnglishNamePhonetic(tok).includes(qPhon));
    }
    return false;
  });
}

export function findMatchingCoursesForAdmin(courses: Course[], rawQuery: string): Course[] {
  const q = rawQuery.trim().toLowerCase();
  if (q.length < 2) return [];
  const qNorm = normalizeAmharicForComparison(rawQuery);
  return courses.filter(
    (c) =>
      c.id.toLowerCase().includes(q) ||
      (c.code && c.code.toLowerCase().includes(q)) ||
      c.name.toLowerCase().includes(q) ||
      (qNorm.length >= 2 && normalizeAmharicForComparison(c.name).includes(qNorm))
  );
}

export function resolveAdminSectionFromCommand(cmd: string): string | null {
  switch (cmd) {
    case '/admin':
    case '/waana_admin':
    case '/superadmin':
    case '/adm':
      return 'adm:home';
    case '/admin_students':
      return 'adm:st:all:0';
    case '/admin_teachers':
      return 'adm:tc:0';
    case '/admin_courses':
    case '/admin_grades':
      return 'adm:cr:0';
    case '/admin_exams':
      return 'adm:ex:0';
    case '/admin_finance':
      return 'adm:fn:sum:0';
    case '/admin_security':
      return 'adm:sc:alerts:0';
    case '/admin_sessions':
      return 'adm:sc:sessions:0';
    case '/admin_keys':
      return 'adm:ky:roles:0';
    case '/admin_notices':
      return 'adm:an:0';
    case '/admin_system':
      return 'adm:sy';
    default:
      return null;
  }
}

export function resolveAdminKeywordSection(rawText: string): string | null {
  const low = rawText.trim().toLowerCase();
  if (/^(?:ዋና\s*አ[ድዲ]ሚን|አ[ድዲ]ሚን|ማውጫ|ማጠቃለያ|admin|superadmin|super\s*admin|hub|menu|summary)$/i.test(low)) {
    return 'adm:home';
  }
  if (/^(?:ተማሪዎች|ተማሪ|students|student\s*list|dropouts|selective)$/i.test(low)) {
    return low === 'dropouts' ? 'adm:st:drop:0' : low === 'selective' ? 'adm:st:sel:0' : 'adm:st:all:0';
  }
  if (/^(?:መምህራን|መምህር|teachers|instructors)$/i.test(low)) return 'adm:tc:0';
  if (/^(?:ኮርሶች|ኮርስ|ውጤቶች|ውጤት|courses|grades|gradebook)$/i.test(low)) return 'adm:cr:0';
  if (/^(?:ፈተናዎች|ፈተና|exams|exam|submissions)$/i.test(low)) return 'adm:ex:0';
  if (/^(?:ፋይናንስ|ክፍያዎች|ክፍያ|ገንዘብ|finance|fees|ledger|tuition|unpaid)$/i.test(low)) {
    return low === 'unpaid' ? 'adm:fn:unpaid:0' : low === 'ledger' ? 'adm:fn:ledger:0' : 'adm:fn:sum:0';
  }
  if (/^(?:ደህንነት|ማስጠንቀቂያ|security|alerts|sessions|blocked|ክፍለ-ጊዜ)$/i.test(low)) {
    return low === 'sessions' || low === 'ክፍለ-ጊዜ' ? 'adm:sc:sessions:0' : low === 'blocked' ? 'adm:sc:blocked:0' : 'adm:sc:alerts:0';
  }
  if (/^(?:ቁልፎች|ቁልፍ|passkeys|keys|passwords)$/i.test(low)) return 'adm:ky:roles:0';
  if (/^(?:ማሳወቂያዎች|ማሳወቂያ|notices|announcements)$/i.test(low)) return 'adm:an:0';
  if (/^(?:ሲስተም|system|settings|status|release)$/i.test(low)) return 'adm:sy';
  return null;
}

export function renderAdminCallbackSection(
  data: string,
  snapshot: AdminBotSnapshot,
  extra: AdminExtraData
): AdminViewReply {
  const parts = data.split(':');
  const section = parts[1] || 'home';

  if (section === 'home') return buildAdminHubMessage(snapshot, extra);
  if (section === 'sy') return buildAdminSystemStateMessage(snapshot);
  if (section === 'an') return buildAdminAnnouncementsListMessage(snapshot, Number.parseInt(parts[2] || '0', 10) || 0);
  if (section === 'tc') return buildAdminTeachersListMessage(snapshot, Number.parseInt(parts[2] || '0', 10) || 0);
  if (section === 'cr') return buildAdminCoursesListMessage(snapshot, Number.parseInt(parts[2] || '0', 10) || 0);
  if (section === 'ex') return buildAdminExamsListMessage(extra, Number.parseInt(parts[2] || '0', 10) || 0);

  if (section === 'st') {
    const fRaw = parts[2] || 'all';
    const filter = (['all', 'deg', 'dip', 'sel', 'drop', 'cand'].includes(fRaw) ? fRaw : 'all') as
      | 'all'
      | 'deg'
      | 'dip'
      | 'sel'
      | 'drop'
      | 'cand';
    return buildAdminStudentsListMessage(snapshot, filter, Number.parseInt(parts[3] || '0', 10) || 0);
  }

  if (section === 'stu') {
    const uidPrefix = parts[2] || '';
    const student =
      snapshot.students.find((s) => s.uid === uidPrefix) ||
      snapshot.students.find((s) => s.uid.startsWith(uidPrefix));
    if (!student) {
      return { htmlText: '⚠️ የተማሪ መረጃ አልተገኘም።', keyboard: [ADMIN_FOOTER_NAV] };
    }
    return buildAdminStudentDetailMessage(student, snapshot, extra);
  }

  if (section === 'stug') {
    const uidPrefix = parts[2] || '';
    const termId = parts[3] || `${snapshot.meta.currentYear || '2019'}_${snapshot.meta.currentSemester || '1'}`;
    const student =
      snapshot.students.find((s) => s.uid === uidPrefix) ||
      snapshot.students.find((s) => s.uid.startsWith(uidPrefix));
    if (!student) {
      return { htmlText: '⚠️ የተማሪ መረጃ አልተገኘም።', keyboard: [ADMIN_FOOTER_NAV] };
    }
    return buildAdminStudentSemesterGradesMessage(student, snapshot, termId);
  }

  if (section === 'tcd') {
    const tHash = parts[2] || '';
    const teacher = snapshot.teachers.find((t) => shortHash(t, 12) === tHash);
    if (!teacher) {
      return { htmlText: '⚠️ የመምህሩ መረጃ አልተገኘም።', keyboard: [ADMIN_FOOTER_NAV] };
    }
    return buildAdminTeacherDetailMessage(teacher, snapshot);
  }

  if (section === 'crg') {
    const cHash = parts[2] || '';
    const pg = Number.parseInt(parts[3] || '0', 10) || 0;
    const course = snapshot.courses.find((c) => shortHash(c.id, 10) === cHash);
    if (!course) {
      return { htmlText: '⚠️ የኮርሱ መረጃ አልተገኘም።', keyboard: [ADMIN_FOOTER_NAV] };
    }
    return buildAdminCourseGradebookMessage(course, snapshot, pg);
  }

  if (section === 'exs') {
    const eHash = parts[2] || '';
    const pg = Number.parseInt(parts[3] || '0', 10) || 0;
    const exam = extra.courseExams.find((e) => shortHash(e.id, 10) === eHash);
    if (!exam) {
      return { htmlText: '⚠️ የፈተናው መረጃ አልተገኘም።', keyboard: [ADMIN_FOOTER_NAV] };
    }
    return buildAdminExamSubmissionsMessage(exam, extra, pg);
  }

  if (section === 'fn') {
    const tRaw = parts[2] || 'sum';
    const tab = (['sum', 'unpaid', 'paid', 'ledger'].includes(tRaw) ? tRaw : 'sum') as
      | 'sum'
      | 'unpaid'
      | 'paid'
      | 'ledger';
    return buildAdminFinanceMessage(snapshot, extra, tab, Number.parseInt(parts[3] || '0', 10) || 0);
  }

  if (section === 'sc') {
    const tRaw = parts[2] || 'alerts';
    const tab = (['alerts', 'sessions', 'blocked'].includes(tRaw) ? tRaw : 'alerts') as
      | 'alerts'
      | 'sessions'
      | 'blocked';
    return buildAdminSecurityMessage(snapshot, extra, tab, Number.parseInt(parts[3] || '0', 10) || 0);
  }

  if (section === 'ky') {
    const tRaw = parts[2] || 'roles';
    const tab = (['roles', 'teachers', 'students'].includes(tRaw) ? tRaw : 'roles') as
      | 'roles'
      | 'teachers'
      | 'students';
    return buildAdminPasskeysMessage(snapshot, tab, Number.parseInt(parts[3] || '0', 10) || 0);
  }

  return buildAdminHubMessage(snapshot, extra);
}
