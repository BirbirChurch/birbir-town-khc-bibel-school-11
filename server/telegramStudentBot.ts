import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type {
  AnnouncementCategory,
  Course,
  GradeBreakdown,
  SchoolAnnouncement,
  SemesterReleaseConfig,
  Student,
  StudentFeePayment
} from '../src/types.ts';
import { getDefaultSemesterFee } from '../src/types.ts';
import { PRELOADED_COURSES, PRELOADED_STUDENTS } from '../src/data/initialData.ts';
import { getInitial2018HistoricalCourses } from '../src/data/curriculumCourses.ts';
import {
  getCourseAssessmentItems,
  getEffectiveGradeValues,
  getStudentPerformanceStats,
  is2018DiplomaEntrant,
  isStudentEnrolledInCourse,
  normalizeCourseAliasId,
  resolveGradeBreakdown
} from '../src/utils/gradeCalculations.ts';
import {
  doesFirstNameMatchStudent,
  doesFullNameMatchStudent,
  normalizeStudentIdentityRecord,
  stripProgramPrefixFromId
} from '../src/utils/studentIdentity.ts';

const PRELOADED_STUDENTS_BY_UID = new Map<string, Student>(PRELOADED_STUDENTS.map((s) => [s.uid, s]));

interface FirebaseAppletConfig {
  projectId: string;
  apiKey: string;
  firestoreDatabaseId?: string;
}

interface BotMetaState {
  systemLocked: boolean;
  gradePublished: boolean;
  semesterRelease?: SemesterReleaseConfig;
  individualGradeRelease?: Record<string, boolean>;
  currentYear: string;
  currentSemester: string;
}

interface SystemDataSnapshot {
  meta: BotMetaState;
  students: Student[];
  courses: Course[];
  grades: Record<string, GradeBreakdown>;
  feePayments: StudentFeePayment[];
  announcements: SchoolAnnouncement[];
  loadedAtMs: number;
}

export interface TelegramStudentBotStatus {
  configured: boolean;
  running: boolean;
  mode: 'POLLING' | 'WEBHOOK' | 'NONE';
  botUsername?: string;
  botFirstName?: string;
  botLink?: string;
  lastError?: string;
  pollCount?: number;
  lastPollAt?: string;
  lastUpdateAt?: string;
  totalUpdatesProcessed?: number;
  lastReplyAt?: string;
  lastReplyOk?: boolean;
  firestoreStats?: {
    students: number;
    courses: number;
    gradesKeys: number;
    announcements: number;
    feePayments: number;
    lastLoadedAt?: string;
    lastFirestoreError?: string;
  };
}

interface TelegramInlineButton {
  text: string;
  callback_data: string;
}

interface TelegramUpdate {
  update_id: number;
  message?: {
    message_id: number;
    text?: string;
    chat: {
      id: number;
      type?: string;
    };
    from?: {
      id: number;
      first_name?: string;
      username?: string;
    };
  };
  callback_query?: {
    id: string;
    data?: string;
    from: {
      id: number;
      first_name?: string;
      username?: string;
    };
    message?: {
      message_id: number;
      chat: {
        id: number;
      };
    };
  };
}

let cachedFirebaseConfig: FirebaseAppletConfig | null | undefined;
let cachedSnapshot: SystemDataSnapshot | null = null;
const SNAPSHOT_TTL_MS = 5_000;

const perChatHits = new Map<string, { count: number; resetAt: number }>();

interface PendingIdVerification {
  candidates: Student[];
  rawQuery: string;
  needsFullName?: boolean;
  attempts: number;
  expiresAt: number;
}

const PENDING_VERIFICATION_TTL_MS = 5 * 60_000;
const pendingIdVerifications = new Map<number, PendingIdVerification>();

function getActivePendingVerification(chatId: number): PendingIdVerification | undefined {
  const entry = pendingIdVerifications.get(chatId);
  if (!entry) return undefined;
  if (Date.now() > entry.expiresAt) {
    pendingIdVerifications.delete(chatId);
    return undefined;
  }
  return entry;
}

function setPendingVerification(chatId: number, entry: PendingIdVerification): void {
  if (pendingIdVerifications.size > 1000) {
    const oldest = pendingIdVerifications.keys().next().value;
    if (oldest !== undefined) pendingIdVerifications.delete(oldest);
  }
  pendingIdVerifications.set(chatId, entry);
}

function checkChatRateLimit(chatId: number): boolean {
  const now = Date.now();
  const key = String(chatId);
  const entry = perChatHits.get(key);
  if (!entry || now > entry.resetAt) {
    perChatHits.set(key, { count: 1, resetAt: now + 60_000 });
    if (perChatHits.size > 1000) {
      const oldest = perChatHits.keys().next().value;
      if (oldest) perChatHits.delete(oldest);
    }
    return true;
  }
  if (entry.count >= 30) return false;
  entry.count += 1;
  return true;
}

function escapeHtml(raw: unknown): string {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function readFirebaseConfig(): FirebaseAppletConfig | null {
  if (cachedFirebaseConfig !== undefined) return cachedFirebaseConfig;
  try {
    const cfgPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    if (!fs.existsSync(cfgPath)) {
      cachedFirebaseConfig = null;
      return null;
    }
    const raw = fs.readFileSync(cfgPath, 'utf8');
    const parsed = JSON.parse(raw) as Partial<FirebaseAppletConfig>;
    if (parsed.projectId && parsed.apiKey) {
      cachedFirebaseConfig = {
        projectId: parsed.projectId,
        apiKey: parsed.apiKey,
        firestoreDatabaseId: parsed.firestoreDatabaseId || '(default)'
      };
      return cachedFirebaseConfig;
    }
  } catch {
    // Non-fatal fallback to preloaded data
  }
  cachedFirebaseConfig = null;
  return null;
}

function decodeFirestoreValue(val: unknown): unknown {
  if (!val || typeof val !== 'object') return undefined;
  const v = val as Record<string, unknown>;
  if ('nullValue' in v) return null;
  if ('booleanValue' in v) return Boolean(v.booleanValue);
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return Number(v.doubleValue);
  if ('stringValue' in v) return String(v.stringValue ?? '');
  if ('timestampValue' in v) return String(v.timestampValue ?? '');
  if ('arrayValue' in v) {
    const arr = v.arrayValue as { values?: unknown[] } | undefined;
    return Array.isArray(arr?.values) ? arr.values.map(decodeFirestoreValue) : [];
  }
  if ('mapValue' in v) {
    const map = v.mapValue as { fields?: Record<string, unknown> } | undefined;
    return decodeFirestoreFields(map?.fields);
  }
  return undefined;
}

function decodeFirestoreFields(fields?: Record<string, unknown>): Record<string, unknown> {
  if (!fields || typeof fields !== 'object') return {};
  const out: Record<string, unknown> = {};
  for (const [k, rawVal] of Object.entries(fields)) {
    out[k] = decodeFirestoreValue(rawVal);
  }
  return out;
}

async function fetchFirestoreDocument(
  cfg: FirebaseAppletConfig,
  collectionName: string,
  docId: string
): Promise<{ ok: boolean; data: Record<string, unknown> | null; error?: string }> {
  const dbId = cfg.firestoreDatabaseId || '(default)';
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(cfg.projectId)}/databases/${encodeURIComponent(dbId)}/documents/${encodeURIComponent(collectionName)}/${encodeURIComponent(docId)}?key=${encodeURIComponent(cfg.apiKey)}`;
  try {
    const resp = await fetch(url, {
      signal: AbortSignal.timeout(15_000),
      headers: { Accept: 'application/json' }
    });
    if (!resp.ok) {
      return { ok: false, data: null, error: `Firestore ${collectionName}/${docId} HTTP ${resp.status}` };
    }
    const json = (await resp.json()) as { fields?: Record<string, unknown> };
    return { ok: true, data: decodeFirestoreFields(json.fields) };
  } catch (err: unknown) {
    return {
      ok: false,
      data: null,
      error: err instanceof Error ? err.message : `Firestore ${collectionName}/${docId} fetch failed`
    };
  }
}

async function listFirestoreCollection(
  cfg: FirebaseAppletConfig,
  collectionName: string,
  pageSize = 200
): Promise<{ ok: boolean; items: Array<Record<string, unknown>>; error?: string }> {
  const dbId = cfg.firestoreDatabaseId || '(default)';
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(cfg.projectId)}/databases/${encodeURIComponent(dbId)}/documents:runQuery?key=${encodeURIComponent(cfg.apiKey)}`;
  try {
    const resp = await fetch(url, {
      method: 'POST',
      signal: AbortSignal.timeout(10_000),
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json'
      },
      body: JSON.stringify({
        structuredQuery: {
          from: [{ collectionId: collectionName }],
          limit: pageSize
        }
      })
    });
    if (!resp.ok) {
      return { ok: false, items: [], error: `Firestore ${collectionName} HTTP ${resp.status}` };
    }
    const rows = (await resp.json()) as Array<{ document?: { fields?: Record<string, unknown> } }>;
    if (!Array.isArray(rows)) return { ok: true, items: [] };
    const items: Array<Record<string, unknown>> = [];
    for (const row of rows) {
      if (row?.document?.fields) {
        items.push(decodeFirestoreFields(row.document.fields));
      }
    }
    return { ok: true, items };
  } catch (err: unknown) {
    return {
      ok: false,
      items: [],
      error: err instanceof Error ? err.message : `Firestore ${collectionName} list failed`
    };
  }
}

function mergeStudentsWithPreloaded(remoteStudents?: Student[]): Student[] {
  const map = new Map<string, Student>();
  PRELOADED_STUDENTS.forEach((s) => {
    const normalized = normalizeStudentIdentityRecord(s, PRELOADED_STUDENTS_BY_UID);
    map.set(normalized.uid, normalized);
  });
  if (Array.isArray(remoteStudents)) {
    remoteStudents.forEach((s) => {
      if (s && s.uid) {
        const normalized = normalizeStudentIdentityRecord(s, PRELOADED_STUDENTS_BY_UID);
        map.set(normalized.uid, normalized);
      }
    });
  }
  return Array.from(map.values());
}

function mergeCoursesWithPreloaded(remoteCourses?: Course[]): Course[] {
  const map = new Map<string, Course>();
  PRELOADED_COURSES.forEach((c) => map.set(c.id, c));
  getInitial2018HistoricalCourses().forEach((c) => {
    if (!map.has(c.id)) map.set(c.id, c);
  });
  if (Array.isArray(remoteCourses)) {
    remoteCourses.forEach((c) => {
      if (c && c.id) {
        const existing = map.get(c.id);
        const teacher = String(c.teacher || '').trim() || existing?.teacher || '';
        map.set(c.id, { ...c, teacher });
      }
    });
  }
  return Array.from(map.values());
}

async function loadSystemDataSnapshot(forceRefresh = false): Promise<SystemDataSnapshot> {
  const now = Date.now();
  if (!forceRefresh && cachedSnapshot && now - cachedSnapshot.loadedAtMs < SNAPSHOT_TTL_MS) {
    return cachedSnapshot;
  }

  const prev = cachedSnapshot;
  const defaultMeta: BotMetaState = prev?.meta || {
    systemLocked: false,
    gradePublished: true,
    currentYear: '2019',
    currentSemester: '1'
  };

  const cfg = readFirebaseConfig();
  if (!cfg) {
    cachedSnapshot = {
      meta: defaultMeta,
      students: prev?.students || mergeStudentsWithPreloaded(),
      courses: prev?.courses || mergeCoursesWithPreloaded(),
      grades: prev?.grades || {},
      feePayments: prev?.feePayments || [],
      announcements: prev?.announcements || [],
      loadedAtMs: now
    };
    botRuntimeState.firestoreStats = {
      students: cachedSnapshot.students.length,
      courses: cachedSnapshot.courses.length,
      gradesKeys: Object.keys(cachedSnapshot.grades).length,
      announcements: cachedSnapshot.announcements.length,
      feePayments: cachedSnapshot.feePayments.length,
      lastLoadedAt: new Date(now).toISOString(),
      lastFirestoreError: 'firebase-applet-config.json not found'
    };
    return cachedSnapshot;
  }

  const [metaRes, studentsRes, coursesRes, gradesRes, feeRes, annRes] = await Promise.all([
    fetchFirestoreDocument(cfg, 'system_state', 'meta'),
    fetchFirestoreDocument(cfg, 'system_state', 'students'),
    fetchFirestoreDocument(cfg, 'system_state', 'courses'),
    fetchFirestoreDocument(cfg, 'system_state', 'grades'),
    listFirestoreCollection(cfg, 'student_fee_payments', 300),
    listFirestoreCollection(cfg, 'school_announcements', 100)
  ]);

  const errors = [metaRes.error, studentsRes.error, coursesRes.error, gradesRes.error, feeRes.error, annRes.error].filter(Boolean);
  const metaDoc = metaRes.data;
  const studentsDoc = studentsRes.data;
  const coursesDoc = coursesRes.data;
  const gradesDoc = gradesRes.data;

  const meta: BotMetaState = metaDoc
    ? {
        systemLocked: typeof metaDoc.systemLocked === 'boolean' ? metaDoc.systemLocked : false,
        gradePublished: typeof metaDoc.gradePublished === 'boolean' ? metaDoc.gradePublished : true,
        semesterRelease:
          metaDoc.semesterRelease && typeof metaDoc.semesterRelease === 'object'
            ? (metaDoc.semesterRelease as SemesterReleaseConfig)
            : undefined,
        individualGradeRelease:
          metaDoc.individualGradeRelease && typeof metaDoc.individualGradeRelease === 'object'
            ? (metaDoc.individualGradeRelease as Record<string, boolean>)
            : undefined,
        currentYear: typeof metaDoc.currentYear === 'string' && metaDoc.currentYear ? metaDoc.currentYear : '2019',
        currentSemester:
          typeof metaDoc.currentSemester === 'string' && metaDoc.currentSemester ? metaDoc.currentSemester : '1'
      }
    : defaultMeta;

  const remoteStudents =
    studentsRes.ok && Array.isArray(studentsDoc?.list) ? (studentsDoc.list as Student[]) : undefined;
  const remoteCourses =
    coursesRes.ok && Array.isArray(coursesDoc?.list) ? (coursesDoc.list as Course[]) : undefined;
  const remoteGrades =
    gradesRes.ok && gradesDoc?.data && typeof gradesDoc.data === 'object'
      ? (gradesDoc.data as Record<string, GradeBreakdown>)
      : prev?.grades || {};

  cachedSnapshot = {
    meta,
    students: remoteStudents ? mergeStudentsWithPreloaded(remoteStudents) : prev?.students || mergeStudentsWithPreloaded(),
    courses: remoteCourses ? mergeCoursesWithPreloaded(remoteCourses) : prev?.courses || mergeCoursesWithPreloaded(),
    grades: remoteGrades,
    feePayments: feeRes.ok ? (feeRes.items as unknown as StudentFeePayment[]) : prev?.feePayments || [],
    announcements: annRes.ok ? (annRes.items as unknown as SchoolAnnouncement[]) : prev?.announcements || [],
    loadedAtMs: now
  };

  botRuntimeState.firestoreStats = {
    students: cachedSnapshot.students.length,
    courses: cachedSnapshot.courses.length,
    gradesKeys: Object.keys(cachedSnapshot.grades).length,
    announcements: cachedSnapshot.announcements.length,
    feePayments: cachedSnapshot.feePayments.length,
    lastLoadedAt: new Date(now).toISOString(),
    ...(errors.length > 0 ? { lastFirestoreError: errors.join('; ').slice(0, 200) } : {})
  };

  return cachedSnapshot;
}

interface TermDescriptor {
  id: string;
  year: string;
  sem: string;
  shortLabel: string;
  fullLabel: string;
  isCumulative: boolean;
}

function getAvailableTermsForStudent(student: Student, meta: BotMetaState, courses: Course[]): TermDescriptor[] {
  if (student.studyMode === 'SELECTIVE') {
    const map = new Map<string, Course>();
    courses.forEach((c) => {
      const alias = normalizeCourseAliasId(c.id);
      if (!map.has(alias)) map.set(alias, c);
    });
    getInitial2018HistoricalCourses().forEach((c) => {
      const alias = normalizeCourseAliasId(c.id);
      if (!map.has(alias)) map.set(alias, c);
    });

    const termMap = new Map<string, TermDescriptor>();
    Array.from(map.values()).forEach((c) => {
      if (!isStudentEnrolledInCourse(student, c, true)) return;
      const cYear = c.academicYear || (c.schedule && c.schedule.includes('2018') ? '2018' : '2019');
      const cSem = c.semester || (c.schedule && c.schedule.includes('2ኛ') ? '2' : '1');
      const id = `${cYear}_${cSem}`;
      if (!termMap.has(id)) {
        termMap.set(id, {
          id,
          year: cYear,
          sem: cSem,
          shortLabel: `${cYear} ${cSem}ኛ`,
          fullLabel: `${cYear} ዓ/ም — ${cSem}ኛ ሴሚስተር (Selective)`,
          isCumulative: false
        });
      }
    });

    const sorted = Array.from(termMap.values()).sort((a, b) => a.id.localeCompare(b.id));
    if (sorted.length === 0) {
      sorted.push({
        id: '2019_1',
        year: '2019',
        sem: '1',
        shortLabel: '2019 1ኛ',
        fullLabel: '2019 ዓ/ም — 1ኛ ሴሚስተር (Selective)',
        isCumulative: false
      });
    }
    return sorted;
  }

  const is2018Dip = is2018DiplomaEntrant(student);
  if (is2018Dip) {
    return [
      {
        id: '2018_1',
        year: '2018',
        sem: '1',
        shortLabel: '2018 1ኛ',
        fullLabel: '2018 ዓ/ም — 1ኛ ሴሚስተር (2018 E.C. Sem 1)',
        isCumulative: false
      },
      {
        id: '2018_2',
        year: '2018',
        sem: '2',
        shortLabel: '2018 2ኛ',
        fullLabel: '2018 ዓ/ም — 2ኛ ሴሚስተር (2018 E.C. Sem 2)',
        isCumulative: false
      },
      {
        id: '2019_1',
        year: '2019',
        sem: '1',
        shortLabel: '2019 1ኛ',
        fullLabel: '2019 ዓ/ም — 1ኛ ሴሚስተር (2019 E.C. Sem 1)',
        isCumulative: false
      },
      {
        id: '2019_2',
        year: '2019',
        sem: '2',
        shortLabel: '2019 2ኛ',
        fullLabel: '2019 ዓ/ም — 2ኛ ሴሚስተር (2019 E.C. Sem 2)',
        isCumulative: false
      },
      {
        id: 'cumulative',
        year: 'ALL',
        sem: 'ALL',
        shortLabel: '📊 4-ሴሚስተር ጥምር',
        fullLabel: 'የ4 ሴሚስተር ጥምር ውጤት (Cumulative 4-Sem)',
        isCumulative: true
      }
    ];
  }

  const terms: TermDescriptor[] = [
    {
      id: '2019_1',
      year: '2019',
      sem: '1',
      shortLabel: '2019 1ኛ',
      fullLabel: '2019 ዓ/ም — 1ኛ ሴሚስተር (2019 E.C. Sem 1)',
      isCumulative: false
    }
  ];

  const isSem2Enabled = meta.currentSemester === '2' || meta.semesterRelease?.['2019_2'] === true;
  if (isSem2Enabled) {
    terms.push({
      id: '2019_2',
      year: '2019',
      sem: '2',
      shortLabel: '2019 2ኛ',
      fullLabel: '2019 ዓ/ም — 2ኛ ሴሚስተር (2019 E.C. Sem 2)',
      isCumulative: false
    });
  }

  // Support custom future academic years if courses exist for currentYear
  if (meta.currentYear && Number(meta.currentYear) > 2019) {
    const activeTermId = `${meta.currentYear}_${meta.currentSemester || '1'}`;
    const hasYearCourses = courses.some(
      (c) => c.program === student.program && (c.academicYear || '2019') === meta.currentYear
    );
    if (hasYearCourses && !terms.some((t) => t.id === activeTermId)) {
      terms.push({
        id: activeTermId,
        year: meta.currentYear,
        sem: meta.currentSemester || '1',
        shortLabel: `${meta.currentYear} ${meta.currentSemester || '1'}ኛ`,
        fullLabel: `${meta.currentYear} ዓ/ም — ${meta.currentSemester || '1'}ኛ ሴሚስተር`,
        isCumulative: false
      });
    }
  }

  return terms;
}

function getCoursesForStudentTerm(
  student: Student,
  allCourses: Course[],
  grades: Record<string, GradeBreakdown>,
  year: string,
  sem: string
): Course[] {
  const getCourseYear = (c: Course) =>
    c.academicYear || (c.schedule && c.schedule.includes('2018') ? '2018' : '2019');
  const getCourseSem = (c: Course) =>
    c.semester || (c.schedule && c.schedule.includes('2ኛ') ? '2' : '1');

  if (student.studyMode === 'SELECTIVE') {
    const map = new Map<string, Course>();
    allCourses.forEach((c) => {
      const alias = normalizeCourseAliasId(c.id);
      if (!map.has(alias)) map.set(alias, c);
    });
    getInitial2018HistoricalCourses().forEach((c) => {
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
    const historical = getInitial2018HistoricalCourses();
    const inCourses = allCourses.filter(
      (c) => c.program === student.program && is2018Course(c) && getCourseSem(c) === sem
    );
    const map = new Map<string, Course>();
    const seenNames = new Set<string>();
    const addIfNew = (c: Course) => {
      const aliasKey = normalizeCourseAliasId(c.id);
      const nameKey = c.name.trim();
      if (map.has(aliasKey) || seenNames.has(nameKey)) return;
      map.set(aliasKey, c);
      seenNames.add(nameKey);
    };
    inCourses.forEach(addIfNew);
    if (student.program === 'Diploma') {
      historical
        .filter((c) => (c.program === 'Diploma' || !c.program) && getCourseSem(c) === sem)
        .forEach(addIfNew);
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
    const cYear = getCourseYear(c);
    const cSem = getCourseSem(c);
    const cAlias = normalizeCourseAliasId(c.id);
    if (cYear === year && cSem === sem && !result.some((item) => normalizeCourseAliasId(item.id) === cAlias)) {
      const bd = resolveGradeBreakdown(grades, student.uid, c.id, cYear, cSem, student.id);
      const eff = getEffectiveGradeValues(bd, getCourseAssessmentItems(c));
      if (eff.hasAny) result.push(c);
    }
  });

  return result;
}

function isTermReleasedForStudent(student: Student, term: TermDescriptor, meta: BotMetaState): boolean {
  const individual = meta.individualGradeRelease?.[student.uid];
  const isStudentReleased = (individual !== undefined ? individual : meta.gradePublished) === true;
  if (!isStudentReleased) return false;
  if (!meta.semesterRelease) return meta.gradePublished;
  if (meta.semesterRelease.all) return true;
  if (term.isCumulative) {
    return meta.semesterRelease.cumulative !== undefined ? meta.semesterRelease.cumulative : true;
  }
  if (meta.semesterRelease[term.id] !== undefined) {
    return Boolean(meta.semesterRelease[term.id]);
  }
  return meta.gradePublished;
}

function buildStudentGradeMessage(
  student: Student,
  snapshot: SystemDataSnapshot,
  requestedTermId?: string
): { htmlText: string; keyboard: TelegramInlineButton[][] } {
  const { meta, courses, grades, feePayments } = snapshot;
  const programAm = student.program === 'Degree' ? 'ዲግሪ (Degree)' : 'ዲፕሎማ (Diploma)';

  if (meta.systemLocked) {
    return {
      htmlText: [
        `🏫 <b>የብርብር ከተማ ቃለ ሕይወት መጽሐፍ ቅዱስ ትምህርት ቤት</b>`,
        ``,
        `🔒 <b>ሲስተሙ በጥገና ሁነታ ላይ ነው</b>`,
        `በአሁኑ ሰዓት የሲስተሙ ውጤት መመልከቻ በዋና አድሚን ለጊዜው ተዘግቷል። እባክዎ ቆይተው ይሞክሩ።`
      ].join('\n'),
      keyboard: [[{ text: '📢 ማሳወቂያዎች (Notices)', callback_data: `sn:${student.program}` }]]
    };
  }

  const availableTerms = getAvailableTermsForStudent(student, meta, courses);
  const currentActiveTermId = `${meta.currentYear}_${meta.currentSemester}`;
  const selectedTerm =
    (requestedTermId ? availableTerms.find((t) => t.id === requestedTermId) : undefined) ||
    availableTerms.find((t) => t.id === currentActiveTermId) ||
    availableTerms[availableTerms.length - 1] ||
    availableTerms[0];

  const termButtons: TelegramInlineButton[] = availableTerms.map((t) => ({
    text: t.id === selectedTerm.id ? `✅ ${t.shortLabel}` : t.shortLabel,
    callback_data: `sg:${student.uid.slice(0, 44)}:${t.id}`
  }));

  const keyboard: TelegramInlineButton[][] = [];
  for (let i = 0; i < termButtons.length; i += 2) {
    keyboard.push(termButtons.slice(i, i + 2));
  }
  keyboard.push([
    { text: '📢 ማሳወቂያዎች (Notices)', callback_data: `sn:${student.program}` },
    { text: '❓ ሌላ ID መፈለግ', callback_data: 'sh:help' }
  ]);

  const studentNameDisplay = student.nameEn
    ? `${escapeHtml(student.name)} (${escapeHtml(student.nameEn)})`
    : escapeHtml(student.name);

  const statusHeaderLines: string[] = [];
  if (student.studyMode === 'SELECTIVE') {
    statusHeaderLines.push(`🎯 <b>የትምህርት ሁኔታ:</b> ኮርስ መርጦ የሚወስድ (Selective)`);
  }
  if (student.graduationStatus === 'DROPPED_OUT') {
    const dropInfo = [student.droppedOutDate, student.droppedOutReason].filter(Boolean).join(' — ');
    statusHeaderLines.push(
      `⚠️ <b>ሁኔታ:</b> ትምህርት ያቋረጠ (Dropped Out${dropInfo ? `: ${escapeHtml(dropInfo)}` : ''})`
    );
  }

  const released = isTermReleasedForStudent(student, selectedTerm, meta);
  if (!released) {
    return {
      htmlText: [
        `🏫 <b>የብርብር ከተማ ቃለ ሕይወት መጽሐፍ ቅዱስ ትምህርት ቤት</b>`,
        `━━━━━━━━━━━━━━━━━━━━`,
        `👤 <b>ተማሪ:</b> ${studentNameDisplay}`,
        `🆔 <b>መለያ ቁጥር:</b> <code>${escapeHtml(student.id)}</code>`,
        `🎓 <b>መርሐ ግብር:</b> ${escapeHtml(programAm)}`,
        ...statusHeaderLines,
        `📅 <b>ሴሚስተር:</b> ${escapeHtml(selectedTerm.fullLabel)}`,
        ``,
        `🔒 <b>ውጤቱ ለጊዜው አልተለቀቀም / ታግዷል</b>`,
        `የዚህ ሴሚስተር ውጤት በኃላፊነት ባላቸው አካላት (አድሚን / ዲን / ሪጅስተራል) ተረጋግጦ እስኪለቀቅ ድረስ ተሰውሯል።`
      ].join('\n'),
      keyboard
    };
  }

  if (selectedTerm.isCumulative) {
    const semDefs = [
      { year: '2018', sem: '1', label: '1ኛ ዓመት 1ኛ ሴሚስተር (2018 ዓ.ም)' },
      { year: '2018', sem: '2', label: '1ኛ ዓመት 2ኛ ሴሚስተር (2018 ዓ.ም)' },
      { year: '2019', sem: '1', label: '2ኛ ዓመት 1ኛ ሴሚስተር (2019 ዓ.ም)' },
      { year: '2019', sem: '2', label: '2ኛ ዓመት 2ኛ ሴሚስተር (2019 ዓ.ም)' }
    ];

    let totalQuality = 0;
    let totalCredits = 0;
    let totalGraded = 0;

    const semLines: string[] = [];
    for (const sd of semDefs) {
      const termCourses = getCoursesForStudentTerm(student, courses, grades, sd.year, sd.sem);
      const stats = getStudentPerformanceStats(student, termCourses, grades, sd.year, sd.sem);
      if (stats.totalCredits > 0) {
        totalQuality += stats.rawGpa * stats.totalCredits;
        totalCredits += stats.totalCredits;
        totalGraded += stats.gradedCourseCount;
      }
      semLines.push(
        `• <b>${escapeHtml(sd.label)}</b>\n  GPA: <code>${stats.gpaStr}</code> | ኮርሶች: ${stats.gradedCourseCount}/${termCourses.length} | ክሬዲት: ${stats.totalCredits}`
      );
    }

    const cgpa = totalCredits > 0 ? (totalQuality / totalCredits).toFixed(2) : '0.00';

    return {
      htmlText: [
        `🏫 <b>የብርብር ከተማ ቃለ ሕይወት መጽሐፍ ቅዱስ ትምህርት ቤት</b>`,
        `━━━━━━━━━━━━━━━━━━━━`,
        `👤 <b>ተማሪ:</b> ${studentNameDisplay}`,
        `🆔 <b>መለያ ቁጥር:</b> <code>${escapeHtml(student.id)}</code>`,
        `🎓 <b>መርሐ ግብር:</b> ${escapeHtml(programAm)}`,
        ...statusHeaderLines,
        `📊 <b>${escapeHtml(selectedTerm.fullLabel)}</b>`,
        ``,
        ...semLines,
        ``,
        `━━━━━━━━━━━━━━━━━━━━`,
        `🏆 <b>ጠቅላላ ጥምር CGPA:</b> <code>${cgpa}</code>`,
        `📚 <b>ጠቅላላ የተጠናቀቁ ኮርሶች:</b> ${totalGraded} | <b>ክሬዲት:</b> ${totalCredits}`
      ].join('\n'),
      keyboard
    };
  }

  // Single semester detailed course-by-course results
  const termCourses = getCoursesForStudentTerm(student, courses, grades, selectedTerm.year, selectedTerm.sem);
  const stats = getStudentPerformanceStats(student, termCourses, grades, selectedTerm.year, selectedTerm.sem);

  const formatCourseLine = (course: Course, idx: number, compactTeacher = false): string => {
    const bd = resolveGradeBreakdown(grades, student.uid, course.id, selectedTerm.year, selectedTerm.sem, student.id);
    const eff = getEffectiveGradeValues(bd, getCourseAssessmentItems(course));
    const credits = course.credits || 3;
    const teacherName = String(course.teacher || '').trim();
    const teacherCompact = teacherName ? ` · 👨‍🏫 ${escapeHtml(teacherName)}` : '';
    const teacherFull = teacherName ? `\n   👨‍🏫 መምህር: ${escapeHtml(teacherName)}` : '';

    if (eff.hasAny) {
      return `${idx + 1}. <b>${escapeHtml(course.name)}</b> (${credits} Cr${compactTeacher ? teacherCompact : ''})\n   ውጤት: <code>${eff.total.toFixed(1)}%</code> | <b>${escapeHtml(eff.letter)}</b> (${eff.points.toFixed(2)}) — ${escapeHtml(eff.desc)}${compactTeacher ? '' : teacherFull}`;
    }
    return `${idx + 1}. <b>${escapeHtml(course.name)}</b> (${credits} Cr${compactTeacher ? teacherCompact : ''})\n   ውጤት: <i>አልተሞላም (Pending)</i>${compactTeacher ? '' : teacherFull}`;
  };

  let courseLines: string[] = termCourses.map((course, idx) => formatCourseLine(course, idx, false));

  if (courseLines.length === 0) {
    courseLines.push(`<i>በዚህ ሴሚስተር የተመዘገቡ የትምህርት ዓይነቶች የሉም።</i>`);
  }

  // Check semester tuition status
  const expectedDefault = getDefaultSemesterFee(student.program);
  const feeRecord = feePayments.find(
    (p) =>
      (p.studentUid === student.uid || p.studentId === student.id) &&
      p.academicYear === selectedTerm.year &&
      p.semester === selectedTerm.sem
  );
  const expectedFee = feeRecord?.expectedFee ?? expectedDefault;
  const amountPaid = feeRecord?.amountPaid ?? 0;
  const balance = Math.max(0, expectedFee - amountPaid);
  const feeStatusLabel =
    amountPaid >= expectedFee
      ? '✅ ሙሉ ተከፍሏል (Paid)'
      : amountPaid > 0
      ? `⏳ በከፊል ተከፍሏል (ቀሪ: ${balance.toLocaleString('en-US')} ብር)`
      : `💳 አልተከፈለም (${expectedFee.toLocaleString('en-US')} ብር)`;

  const headerLines = [
    `🏫 <b>የብርብር ከተማ ቃለ ሕይወት መጽሐፍ ቅዱስ ትምህርት ቤት</b>`,
    `━━━━━━━━━━━━━━━━━━━━`,
    `👤 <b>ተማሪ:</b> ${studentNameDisplay}`,
    `🆔 <b>መለያ ቁጥር:</b> <code>${escapeHtml(student.id)}</code>`,
    `🎓 <b>መርሐ ግብር:</b> ${escapeHtml(programAm)}`,
    ...statusHeaderLines,
    `📅 <b>ሴሚስተር:</b> ${escapeHtml(selectedTerm.fullLabel)}`,
    ``
  ];

  const footerLines = [
    ``,
    `━━━━━━━━━━━━━━━━━━━━`,
    `📊 <b>የሴሚስተሩ GPA:</b> <code>${stats.gpaStr}</code>`,
    `📚 <b>ውጤት የተሞላባቸው ኮርሶች:</b> ${stats.gradedCourseCount}/${termCourses.length} | <b>ክሬዲት:</b> ${stats.totalCredits}`,
    `💰 <b>የሴሚስተር ክፍያ:</b> ${escapeHtml(feeStatusLabel)}`
  ];

  let fullText = [...headerLines, ...courseLines, ...footerLines].join('\n');

  if (fullText.length > 3850 && termCourses.length > 0) {
    courseLines = termCourses.map((course, idx) => formatCourseLine(course, idx, true));
    fullText = [...headerLines, ...courseLines, ...footerLines].join('\n');
  }

  if (fullText.length > 3850 && courseLines.length > 1) {
    while (courseLines.length > 1) {
      courseLines.pop();
      const candidate = [...headerLines, ...courseLines, '<i>...</i>', ...footerLines].join('\n');
      if (candidate.length <= 3850) {
        fullText = candidate;
        break;
      }
    }
  }

  return { htmlText: fullText, keyboard };
}

function buildAnnouncementsMessage(
  snapshot: SystemDataSnapshot,
  programFilter: 'ALL' | 'Degree' | 'Diploma' = 'ALL'
): { htmlText: string; keyboard: TelegramInlineButton[][] } {
  const categoryLabels: Record<AnnouncementCategory, string> = {
    REGISTRATION: '📝 የመመዘገቢያ ወቅት',
    TUITION_PAYMENT: '💰 የክፍያ ጊዜ',
    CLASS_START: '📅 ትምህርት የሚጀመርበት ጊዜ',
    GENERAL: '📢 ልዩ ማሳወቂያ'
  };

  const active = snapshot.announcements
    .filter((a) => a.active && (programFilter === 'ALL' || a.targetProgram === 'ALL' || a.targetProgram === programFilter))
    .sort((a, b) => {
      if (Boolean(a.pinned) !== Boolean(b.pinned)) return a.pinned ? -1 : 1;
      return (b.updatedAtMs || b.createdAtMs || 0) - (a.updatedAtMs || a.createdAtMs || 0);
    })
    .slice(0, 8);

  const lines: string[] = [
    `📢 <b>የትምህርት ቤቱ ይፋዊ ማሳወቂያዎች</b>`,
    `<i>Birbir City Kale Heywet Bible Training School</i>`,
    ``
  ];

  if (active.length === 0) {
    lines.push(`በአሁኑ ጊዜ የተለጠፈ አዲስ ማሳወቂያ የለም።`);
    lines.push(`ውጤትዎን ለማየት የተማሪ መለያ ቁጥርዎን (ለምሳሌ <code>dep201801</code> ወይም <code>deg201901</code>) ይጻፉ።`);
  } else {
    active.forEach((ann, idx) => {
      const catLabel = categoryLabels[ann.category] || '📢 ማሳወቂያ';
      const targetAm =
        ann.targetProgram === 'ALL' ? 'ሁሉም ተማሪዎች' : ann.targetProgram === 'Degree' ? 'ዲግሪ (Degree)' : 'ዲፕሎማ (Diploma)';
      lines.push(
        `${idx + 1}. <b>${escapeHtml(catLabel)}</b> — <i>${escapeHtml(targetAm)}</i>`,
        `   📌 <b>${escapeHtml(ann.title)}</b>`,
        ann.dateRangeLabel ? `   🗓 ${escapeHtml(ann.dateRangeLabel)}` : '',
        `   ${escapeHtml(ann.message.slice(0, 320))}${ann.message.length > 320 ? '...' : ''}`,
        ``
      );
    });
  }

  let text = lines.filter((l) => l !== '').join('\n');
  if (text.length > 3800) text = `${text.slice(0, 3760)}\n...`;

  return {
    htmlText: text,
    keyboard: [[{ text: '❓ ውጤት ለማየት (Help)', callback_data: 'sh:help' }]]
  };
}

function buildWelcomeMessage(): { htmlText: string; keyboard: TelegramInlineButton[][] } {
  return {
    htmlText: [
      `🏫 <b>እንኳን ወደ ብርብር ከተማ ቃለ ሕይወት መጽሐፍ ቅዱስ ትምህርት ቤት የቴሌግራም ቦት በደህና መጡ!</b>`,
      ``,
      `📊 <b>ውጤትዎን በቀጥታ ለማየት፦</b>`,
      `1️⃣ መጀመሪያ የተማሪ መለያ ቁጥርዎን (<b>Student ID</b>) ይጻፉና ይላኩ።`,
      `2️⃣ ቦቱ የመጀመሪያ ስምዎን ሲጠይቅዎት በ<b>አማርኛ</b> ወይም በ<b>እንግሊዝኛ</b> ይጻፉ።`,
      ``,
      `📌 <b>የመለያ ቁጥር ምሳሌዎች (Examples):</b>`,
      `• <b>ዲፕሎማ (Diploma):</b> <code>dep201801</code> ወይም <code>dep201901</code>`,
      `• <b>ዲግሪ (Degree):</b> <code>deg201901</code>`,
      ``,
      `📢 የምዝገባ፣ የክፍያ እና ትምህርት የሚጀመርበትን ቀን ለማየት /notices ይጻፉ ወይም ከታች ያለውን ቁልፍ ይጫኑ።`
    ].join('\n'),
    keyboard: [[{ text: '📢 የትምህርት ቤቱ ማሳወቂያዎች (Notices)', callback_data: 'sn:ALL' }]]
  };
}

function normalizeStudentQueryInput(rawText: string): string {
  return rawText
    .trim()
    .replace(/^\/(grade|result|score|id)(?:@[a-z0-9_]+)?\b/i, '')
    .replace(/^(id|student\s*id|መለያ)\s*[:#=-]?\s*/i, '')
    .trim();
}

function looksLikeStudentIdQuery(rawText: string): boolean {
  const normalized = normalizeStudentQueryInput(rawText);
  if (!normalized || normalized.length > 64) return false;
  const compact = normalized.replace(/[\s\-/]+/g, '').toLowerCase();
  if (/^(dep|deg|dip)?_?\d{4,}$/i.test(compact)) return true;
  return /^(dep|deg|dip)[_\-]?\d+[a-z0-9]*$/i.test(compact);
}

function findMatchingStudents(students: Student[], queryText: string): Student[] {
  const rawNormalized = normalizeStudentQueryInput(queryText);
  if (!rawNormalized || rawNormalized.length > 64) return [];

  const compact = rawNormalized.replace(/\s+/g, '');
  const low = compact.toLowerCase();
  const normalizedUidQuery = rawNormalized
    .toLowerCase()
    .replace(/^(deg|dip|dep)[\s\-_/]+/i, (_, p) => `${p === 'dep' ? 'dip' : p}_`);
  const normalizedNoSep = low.replace(/[-/_]/g, '');

  // 1. Exact UID match (supports deg_201901, dip_201901, deg-201901, deg 201901)
  const uidMatch = students.filter((s) => {
    const suid = s.uid.trim().toLowerCase();
    return suid === low || suid === normalizedUidQuery || suid.replace(/[-/_]/g, '') === normalizedNoSep;
  });
  if (uidMatch.length > 0) return uidMatch;

  // 2. Exact Student ID match (supports dep201801, dep201901, deg201901, dep-201901)
  const exactIdMatch = students.filter((s) => {
    const sid = s.id.trim().toLowerCase();
    return sid === low || sid.replace(/[-/_]/g, '') === normalizedNoSep;
  });
  if (exactIdMatch.length > 0) return exactIdMatch;

  // 3. Bare core/numeric ID match (e.g. 201801, 201901) -> resolved via first-name verification
  const bareQuery = stripProgramPrefixFromId(normalizedNoSep).toLowerCase();
  if (!bareQuery || !/^\d{4,}$/.test(bareQuery)) return [];
  return students.filter((s) => {
    const coreId = stripProgramPrefixFromId(s.id).replace(/[-/_]/g, '').toLowerCase();
    const coreUid = stripProgramPrefixFromId(s.uid).replace(/[-/_]/g, '').toLowerCase();
    return coreId === bareQuery || coreUid === bareQuery;
  });
}

async function callTelegramApi(
  botToken: string,
  method: string,
  payload?: Record<string, unknown>,
  timeoutMs = 8000
): Promise<{ ok: boolean; status: number; result?: unknown; description?: string }> {
  const url = `https://api.telegram.org/bot${encodeURIComponent(botToken)}/${method}`;
  try {
    const resp = await fetch(url, {
      method: 'POST',
      signal: AbortSignal.timeout(timeoutMs),
      headers: { 'Content-Type': 'application/json' },
      body: payload ? JSON.stringify(payload) : '{}'
    });
    const json = (await resp.json().catch(() => null)) as {
      ok?: boolean;
      result?: unknown;
      description?: string;
    } | null;
    return {
      ok: Boolean(resp.ok && json?.ok),
      status: resp.status,
      result: json?.result,
      description: json?.description
    };
  } catch (err: unknown) {
    return {
      ok: false,
      status: 0,
      description: err instanceof Error ? err.message : 'Network error'
    };
  }
}

function stripHtmlTags(html: string): string {
  return html
    .replace(/<\/?(?:b|strong|i|em|code|pre|u|s|a)(?:\s+[^>]*)?>/gi, '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}

async function sendTelegramReply(
  botToken: string,
  chatId: number,
  htmlText: string,
  keyboard?: TelegramInlineButton[][]
): Promise<boolean> {
  const res = await callTelegramApi(botToken, 'sendMessage', {
    chat_id: chatId,
    text: htmlText,
    parse_mode: 'HTML',
    disable_web_page_preview: true,
    ...(keyboard && keyboard.length > 0 ? { reply_markup: { inline_keyboard: keyboard } } : {})
  });
  if (res.ok) {
    botRuntimeState.lastReplyAt = new Date().toISOString();
    botRuntimeState.lastReplyOk = true;
    return true;
  }

  // Fallback to plain text if Telegram rejects HTML entities
  if (res.status === 400 && /parse entities|entity/i.test(res.description || '')) {
    const plainRes = await callTelegramApi(botToken, 'sendMessage', {
      chat_id: chatId,
      text: stripHtmlTags(htmlText),
      disable_web_page_preview: true,
      ...(keyboard && keyboard.length > 0 ? { reply_markup: { inline_keyboard: keyboard } } : {})
    });
    botRuntimeState.lastReplyAt = new Date().toISOString();
    botRuntimeState.lastReplyOk = plainRes.ok;
    if (!plainRes.ok) {
      botRuntimeState.lastError = plainRes.description || `sendMessage HTTP ${plainRes.status}`;
      console.warn('[Telegram Student Bot] sendMessage fallback failed:', botRuntimeState.lastError);
    }
    return plainRes.ok;
  }

  botRuntimeState.lastReplyAt = new Date().toISOString();
  botRuntimeState.lastReplyOk = false;
  botRuntimeState.lastError = res.description || `sendMessage HTTP ${res.status}`;
  console.warn('[Telegram Student Bot] sendMessage failed:', botRuntimeState.lastError);
  return false;
}

async function editTelegramReply(
  botToken: string,
  chatId: number,
  messageId: number,
  htmlText: string,
  keyboard?: TelegramInlineButton[][]
): Promise<boolean> {
  const res = await callTelegramApi(botToken, 'editMessageText', {
    chat_id: chatId,
    message_id: messageId,
    text: htmlText,
    parse_mode: 'HTML',
    disable_web_page_preview: true,
    ...(keyboard && keyboard.length > 0 ? { reply_markup: { inline_keyboard: keyboard } } : {})
  });
  if (res.ok) {
    botRuntimeState.lastReplyAt = new Date().toISOString();
    botRuntimeState.lastReplyOk = true;
  }
  return res.ok;
}

export function getTelegramWebhookSecretToken(botToken: string): string {
  return crypto.createHmac('sha256', botToken).update('birbir-tg-webhook-v1').digest('hex').slice(0, 48);
}

export async function handleTelegramUpdate(botToken: string, update: TelegramUpdate): Promise<void> {
  if (!update || typeof update !== 'object') return;

  // Handle inline keyboard button taps
  if (update.callback_query) {
    const cq = update.callback_query;
    const chatId = cq.message?.chat?.id ?? cq.from.id;
    const msgId = cq.message?.message_id;
    const data = String(cq.data || '').trim();

    // Stop spinner immediately
    void callTelegramApi(botToken, 'answerCallbackQuery', { callback_query_id: cq.id });

    if (!checkChatRateLimit(chatId)) {
      await sendTelegramReply(botToken, chatId, '⏳ እባክዎ ትንሽ ቆይተው እንደገና ይሞክሩ (Too many requests).');
      return;
    }

    if (data === 'sh:help') {
      pendingIdVerifications.delete(chatId);
      const welcome = buildWelcomeMessage();
      await sendTelegramReply(botToken, chatId, welcome.htmlText, welcome.keyboard);
      return;
    }

    if (data.startsWith('sn:')) {
      pendingIdVerifications.delete(chatId);
      const progRaw = data.slice(3);
      const prog: 'ALL' | 'Degree' | 'Diploma' =
        progRaw === 'Degree' ? 'Degree' : progRaw === 'Diploma' ? 'Diploma' : 'ALL';
      const snapshot = await loadSystemDataSnapshot();
      const noticeReply = buildAnnouncementsMessage(snapshot, prog);
      await sendTelegramReply(botToken, chatId, noticeReply.htmlText, noticeReply.keyboard);
      return;
    }

    if (data.startsWith('sg:')) {
      const rest = data.slice(3);
      const lastColon = rest.lastIndexOf(':');
      const uidPrefix = lastColon >= 0 ? rest.slice(0, lastColon) : rest;
      const termId = lastColon >= 0 ? rest.slice(lastColon + 1) : undefined;

      const snapshot = await loadSystemDataSnapshot();
      const student =
        snapshot.students.find((s) => s.uid === uidPrefix) ||
        snapshot.students.find((s) => s.uid.startsWith(uidPrefix));

      if (!student) {
        await sendTelegramReply(
          botToken,
          chatId,
          '⚠️ የተማሪ መረጃ አልተገኘም። እባክዎ የተማሪ መለያ ቁጥርዎን እንደገና ይጻፉ (ምሳሌ: <code>dep201801</code> ወይም <code>deg201901</code>)።'
        );
        return;
      }

      const card = buildStudentGradeMessage(student, snapshot, termId);
      if (msgId) {
        const edited = await editTelegramReply(botToken, chatId, msgId, card.htmlText, card.keyboard);
        if (edited) return;
      }
      await sendTelegramReply(botToken, chatId, card.htmlText, card.keyboard);
      return;
    }
    return;
  }

  // Handle regular text messages
  const msg = update.message;
  if (!msg || typeof msg.text !== 'string') return;
  const chatId = msg.chat.id;
  const rawText = msg.text.trim();
  if (!rawText) return;

  if (!checkChatRateLimit(chatId)) {
    await sendTelegramReply(botToken, chatId, '⏳ እባክዎ ትንሽ ቆይተው እንደገና ይሞክሩ (Rate limit).');
    return;
  }

  const lower = rawText.toLowerCase();
  const commandToken = lower.split(/\s+/)[0].replace(/@[a-z0-9_]+$/i, '');

  if (
    commandToken === '/start' ||
    commandToken === '/help' ||
    lower === 'help' ||
    lower === 'እገዛ' ||
    lower === 'hi' ||
    lower === 'hello' ||
    lower === 'ሰላም'
  ) {
    pendingIdVerifications.delete(chatId);
    const welcome = buildWelcomeMessage();
    await sendTelegramReply(botToken, chatId, welcome.htmlText, welcome.keyboard);
    return;
  }

  if (commandToken === '/cancel' || lower === 'cancel' || lower === 'ሰርዝ' || lower === 'ተው') {
    pendingIdVerifications.delete(chatId);
    await sendTelegramReply(
      botToken,
      chatId,
      [
        `✅ ሂደቱ ተሰርዟል።`,
        `ውጤትዎን ለማየት አዲስ የተማሪ መለያ ቁጥርዎን ይጻፉ (ምሳሌ፦ <code>dep201801</code>፣ <code>dep201901</code> ወይም <code>deg201901</code>)።`
      ].join('\n'),
      [[{ text: '📢 ማሳወቂያዎች (Notices)', callback_data: 'sn:ALL' }]]
    );
    return;
  }

  if (commandToken === '/notices' || commandToken === '/notice' || lower === 'ማሳወቂያ' || lower === 'ማሳወቂያዎች') {
    pendingIdVerifications.delete(chatId);
    const snapshot = await loadSystemDataSnapshot(true);
    const notices = buildAnnouncementsMessage(snapshot, 'ALL');
    await sendTelegramReply(botToken, chatId, notices.htmlText, notices.keyboard);
    return;
  }

  const snapshot = await loadSystemDataSnapshot();
  const activePending = getActivePendingVerification(chatId);
  const isIdInput = looksLikeStudentIdQuery(rawText);

  if (!activePending || isIdInput) {
    const matches = findMatchingStudents(snapshot.students, rawText);
    if (matches.length === 0) {
      pendingIdVerifications.delete(chatId);
      await sendTelegramReply(
        botToken,
        chatId,
        [
          `❌ በዚህ መለያ ቁጥር (<code>${escapeHtml(rawText.slice(0, 40))}</code>) የተመዘገበ ተማሪ አልተገኘም።`,
          ``,
          `እባክዎ ትክክለኛውን የተማሪ መለያ ቁጥርዎን (Student ID) ያስገቡ፦`,
          `• ዲፕሎማ (Diploma): <code>dep201801</code> ወይም <code>dep201901</code>`,
          `• ዲግሪ (Degree): <code>deg201901</code>`
        ].join('\n'),
        [[{ text: '📢 ማሳወቂያዎች (Notices)', callback_data: 'sn:ALL' }]]
      );
      return;
    }

    const displayId = matches.length === 1 ? matches[0].id : normalizeStudentQueryInput(rawText);
    setPendingVerification(chatId, {
      candidates: matches,
      rawQuery: displayId,
      needsFullName: false,
      attempts: 0,
      expiresAt: Date.now() + PENDING_VERIFICATION_TTL_MS
    });

    await sendTelegramReply(
      botToken,
      chatId,
      [
        `🔐 <b>ለደህንነት ማረጋገጫ (Identity Verification)</b>`,
        `🆔 መለያ ቁጥር: <code>${escapeHtml(displayId)}</code>`,
        ``,
        `እባክዎ የመጀመሪያ ስምዎን በ<b>አማርኛ</b> ወይም በ<b>እንግሊዝኛ</b> ይጻፉ (ምሳሌ፦ <i>አስራት</i> ወይም <i>Asrat</i>)።`,
        ``,
        `<i>ለመሰረዝ /cancel ይጻፉ።</i>`
      ].join('\n')
    );
    return;
  }

  // Step 2: Verify the student's first name (or full name when needed) in Amharic OR English
  const verifiedMatches = activePending.candidates.filter((s) =>
    activePending.needsFullName ? doesFullNameMatchStudent(rawText, s) : doesFirstNameMatchStudent(rawText, s)
  );

  if (verifiedMatches.length === 1) {
    pendingIdVerifications.delete(chatId);
    const card = buildStudentGradeMessage(verifiedMatches[0], snapshot);
    await sendTelegramReply(botToken, chatId, card.htmlText, card.keyboard);
    return;
  }

  if (verifiedMatches.length > 1) {
    setPendingVerification(chatId, {
      candidates: verifiedMatches,
      rawQuery: activePending.rawQuery,
      needsFullName: true,
      attempts: activePending.attempts,
      expiresAt: Date.now() + PENDING_VERIFICATION_TTL_MS
    });
    await sendTelegramReply(
      botToken,
      chatId,
      [
        `🔐 <b>ተጨማሪ ማረጋገጫ (Full Name Confirmation)</b>`,
        `እባክዎ ሙሉ ስምዎን (የመጀመሪያ ስም እና የአባት ስም) በ<b>አማርኛ</b> ወይም በ<b>እንግሊዝኛ</b> ይጻፉ።`,
        `<i>ለምሳሌ፦ አስራት ባባሞ ወይም Asrat Babamo</i>`
      ].join('\n')
    );
    return;
  }

  const nextAttempts = activePending.attempts + 1;
  if (nextAttempts >= 5) {
    pendingIdVerifications.delete(chatId);
    await sendTelegramReply(
      botToken,
      chatId,
      [
        `⚠️ ተደጋጋሚ የተሳሳተ ስም ስላስገቡ ሂደቱ ተሰርዟል።`,
        `እባክዎ እንደገና ለመጀመር የተማሪ መለያ ቁጥርዎን ይጻፉ (ምሳሌ፦ <code>dep201801</code> ወይም <code>deg201901</code>)።`
      ].join('\n')
    );
    return;
  }

  setPendingVerification(chatId, {
    ...activePending,
    attempts: nextAttempts,
    expiresAt: Date.now() + PENDING_VERIFICATION_TTL_MS
  });

  await sendTelegramReply(
    botToken,
    chatId,
    [
      `❌ ያስገቡት ${activePending.needsFullName ? 'ሙሉ ስም' : 'የመጀመሪያ ስም'} ከመለያ ቁጥር <code>${escapeHtml(activePending.rawQuery)}</code> ጋር አልተዛመደም።`,
      ``,
      `እባክዎ ${activePending.needsFullName ? 'ሙሉ ስምዎን' : 'የመጀመሪያ ስምዎን'} በ<b>አማርኛ</b> ወይም በ<b>እንግሊዝኛ</b> ትክክለኛውን ይጻፉ (ሙከራ ${nextAttempts}/5)።`,
      `<i>አዲስ መለያ ቁጥር ለማስገባት ቁጥሩን ብቻ ይጻፉ ወይም /cancel ይበሉ።</i>`
    ].join('\n')
  );
}

let botRuntimeState: TelegramStudentBotStatus = {
  configured: false,
  running: false,
  mode: 'NONE',
  pollCount: 0,
  totalUpdatesProcessed: 0
};

let pollingAbortController: AbortController | null = null;
let pollingTimer: ReturnType<typeof setTimeout> | null = null;
let activeBotTokenGetter: (() => string) | null = null;

export function getTelegramStudentBotStatus(): TelegramStudentBotStatus {
  return {
    ...botRuntimeState,
    ...(botRuntimeState.firestoreStats ? { firestoreStats: { ...botRuntimeState.firestoreStats } } : {})
  };
}

export async function diagnoseAndTestTelegramStudentBot(
  getBotToken: () => string,
  adminChatId?: string
): Promise<{
  ok: boolean;
  status: TelegramStudentBotStatus;
  webhookCleared: boolean;
  pendingUpdateCount: number;
  adminTestMessageSent: boolean;
  error?: string;
}> {
  const botToken = getBotToken();
  if (!botToken) {
    return {
      ok: false,
      status: getTelegramStudentBotStatus(),
      webhookCleared: false,
      pendingUpdateCount: 0,
      adminTestMessageSent: false,
      error: 'STUDENT_TELEGRAM_BOT_TOKEN / TELEGRAM_BOT_TOKEN is not configured'
    };
  }

  const me = await callTelegramApi(botToken, 'getMe');
  if (me.ok && me.result && typeof me.result === 'object') {
    const info = me.result as { username?: string; first_name?: string };
    botRuntimeState.botUsername = info.username;
    botRuntimeState.botFirstName = info.first_name;
    botRuntimeState.botLink = info.username ? `https://t.me/${info.username}` : undefined;
    botRuntimeState.configured = true;
  } else {
    botRuntimeState.lastError = me.description || 'Could not reach Telegram getMe';
    return {
      ok: false,
      status: getTelegramStudentBotStatus(),
      webhookCleared: false,
      pendingUpdateCount: 0,
      adminTestMessageSent: false,
      error: botRuntimeState.lastError
    };
  }

  // Check if Telegram has a conflicting/stale webhook blocking getUpdates
  let webhookCleared = false;
  let pendingUpdateCount = 0;
  const whInfo = await callTelegramApi(botToken, 'getWebhookInfo');
  if (whInfo.ok && whInfo.result && typeof whInfo.result === 'object') {
    const wh = whInfo.result as { url?: string; pending_update_count?: number; last_error_message?: string };
    pendingUpdateCount = typeof wh.pending_update_count === 'number' ? wh.pending_update_count : 0;
    if (wh.url && botRuntimeState.mode !== 'WEBHOOK') {
      const del = await callTelegramApi(botToken, 'deleteWebhook', { drop_pending_updates: false });
      webhookCleared = del.ok;
    }
    if (wh.last_error_message && botRuntimeState.mode === 'WEBHOOK') {
      botRuntimeState.lastError = `Webhook error: ${wh.last_error_message}`;
    }
  }

  // Force-reload Firestore snapshot to prove DB -> Bot pipeline works
  const snapshot = await loadSystemDataSnapshot(true);

  let adminTestMessageSent = false;
  let adminTestNote: string | undefined;
  if (adminChatId && /^-?\d+$/.test(adminChatId.trim())) {
    const stats = botRuntimeState.firestoreStats;
    const msg = [
      `✅ <b>የተማሪዎች ውጤት መመልከቻ ቦት ምርመራ (Bot Diagnostic)</b>`,
      `🤖 <b>Bot:</b> @${escapeHtml(botRuntimeState.botUsername || 'bot')} (${escapeHtml(botRuntimeState.mode)})`,
      `📚 <b>Firestore Data:</b> ${stats?.students ?? snapshot.students.length} ተማሪዎች · ${stats?.courses ?? snapshot.courses.length} ኮርሶች · ${stats?.gradesKeys ?? Object.keys(snapshot.grades).length} ውጤቶች`,
      `📢 <b>Notices &amp; Fees:</b> ${stats?.announcements ?? snapshot.announcements.length} ማሳወቂያዎች · ${stats?.feePayments ?? snapshot.feePayments.length} ክፍያዎች`,
      `📬 <b>Pending Telegram Updates:</b> ${pendingUpdateCount}`,
      ``,
      `ተማሪዎች አሁን መለያ ቁጥራቸውን (ለምሳሌ <code>dep201801</code>፣ <code>dep201901</code> ወይም <code>deg201901</code>) በመጻፍና የመጀመሪያ ስማቸውን በአማርኛ ወይም በእንግሊዝኛ በማረጋገጥ ቀጥታ ውጤታቸውን ማየት ይችላሉ።`
    ].join('\n');
    const sendRes = await callTelegramApi(botToken, 'sendMessage', {
      chat_id: Number(adminChatId.trim()),
      text: msg,
      parse_mode: 'HTML',
      disable_web_page_preview: true
    });
    adminTestMessageSent = sendRes.ok;
    if (!sendRes.ok && sendRes.description) {
      adminTestNote = /chat not found/i.test(sendRes.description)
        ? `ለሙከራ መልዕክት መቀበል መጀመሪያ @${botRuntimeState.botUsername || 'bkhcResultBot'} ላይ /start ይላኩ`
        : sendRes.description;
    }
  }

  return {
    ok: !botRuntimeState.firestoreStats?.lastFirestoreError,
    status: getTelegramStudentBotStatus(),
    webhookCleared,
    pendingUpdateCount,
    adminTestMessageSent,
    error: botRuntimeState.lastError || botRuntimeState.firestoreStats?.lastFirestoreError || adminTestNote
  };
}

export async function startTelegramStudentBot(getBotToken: () => string): Promise<void> {
  activeBotTokenGetter = getBotToken;
  const botToken = getBotToken();
  if (!botToken) {
    botRuntimeState = { configured: false, running: false, mode: 'NONE', pollCount: 0, totalUpdatesProcessed: 0 };
    return;
  }

  botRuntimeState = {
    configured: true,
    running: false,
    mode: 'NONE',
    pollCount: 0,
    totalUpdatesProcessed: 0
  };

  // Query bot profile (getMe) & warm Firestore snapshot immediately
  const [me] = await Promise.all([
    callTelegramApi(botToken, 'getMe'),
    loadSystemDataSnapshot(true).catch(() => null)
  ]);

  if (me.ok && me.result && typeof me.result === 'object') {
    const info = me.result as { username?: string; first_name?: string };
    botRuntimeState.botUsername = info.username;
    botRuntimeState.botFirstName = info.first_name;
    botRuntimeState.botLink = info.username ? `https://t.me/${info.username}` : undefined;
  } else {
    botRuntimeState.lastError = me.description || 'Could not reach Telegram getMe';
  }

  // Only register a webhook when an explicitly verified public webhook URL is opted in;
  // AI Studio *.run.app preview/shared URLs may sit behind an auth redirect (HTTP 302),
  // which blocks Telegram webhook POSTs, so long-polling is the reliable default.
  const explicitWebhookBase = String(process.env.TELEGRAM_WEBHOOK_BASE_URL || '').trim();
  const webhookOptIn = String(process.env.TELEGRAM_ENABLE_WEBHOOK || '').trim().toLowerCase() === 'true';
  const hasExplicitWebhookUrl =
    process.env.NODE_ENV === 'production' &&
    webhookOptIn &&
    /^https:\/\/[a-z0-9.-]+/i.test(explicitWebhookBase) &&
    !explicitWebhookBase.includes('MY_APP_URL');

  if (hasExplicitWebhookUrl) {
    const webhookUrl = `${explicitWebhookBase.replace(/\/+$/, '')}/api/telegram/webhook`;
    const secretToken = getTelegramWebhookSecretToken(botToken);
    const setRes = await callTelegramApi(botToken, 'setWebhook', {
      url: webhookUrl,
      secret_token: secretToken,
      allowed_updates: ['message', 'callback_query'],
      drop_pending_updates: false
    });
    if (setRes.ok) {
      botRuntimeState.mode = 'WEBHOOK';
      botRuntimeState.running = true;
      botRuntimeState.lastError = undefined;
      console.log(`[Telegram Student Bot] Webhook active for @${botRuntimeState.botUsername || 'bot'}`);
      return;
    }
    botRuntimeState.lastError = setRes.description || 'Webhook registration failed; falling back to polling';
  }

  // Clear any stale webhook so getUpdates long-polling receives all student messages
  await callTelegramApi(botToken, 'deleteWebhook', { drop_pending_updates: false });

  botRuntimeState.mode = 'POLLING';
  botRuntimeState.running = true;
  console.log(`[Telegram Student Bot] Long-polling active for @${botRuntimeState.botUsername || 'bot'}`);

  let offset = 0;
  let stopped = false;

  const pollOnce = async () => {
    if (stopped) return;
    const currentToken = (activeBotTokenGetter ? activeBotTokenGetter() : botToken) || botToken;
    pollingAbortController = new AbortController();
    try {
      const url = `https://api.telegram.org/bot${encodeURIComponent(currentToken)}/getUpdates`;
      const resp = await fetch(url, {
        method: 'POST',
        signal: AbortSignal.any([pollingAbortController.signal, AbortSignal.timeout(28_000)]),
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          offset,
          timeout: 20,
          limit: 25,
          allowed_updates: ['message', 'callback_query']
        })
      });
      const json = (await resp.json().catch(() => null)) as {
        ok?: boolean;
        result?: TelegramUpdate[];
        description?: string;
      } | null;

      botRuntimeState.pollCount = (botRuntimeState.pollCount || 0) + 1;
      botRuntimeState.lastPollAt = new Date().toISOString();

      if (resp.ok && json?.ok && Array.isArray(json.result)) {
        botRuntimeState.lastError = undefined;
        for (const upd of json.result) {
          if (typeof upd.update_id === 'number' && upd.update_id >= offset) {
            offset = upd.update_id + 1;
          }
          botRuntimeState.totalUpdatesProcessed = (botRuntimeState.totalUpdatesProcessed || 0) + 1;
          botRuntimeState.lastUpdateAt = new Date().toISOString();
          try {
            await handleTelegramUpdate(currentToken, upd);
          } catch (err) {
            const msg = err instanceof Error ? err.message : 'Update handling error';
            botRuntimeState.lastError = msg;
            console.warn('[Telegram Student Bot] Update handling note:', err);
          }
        }
        pollingTimer = setTimeout(() => void pollOnce(), 150);
        return;
      }

      const desc = json?.description || `HTTP ${resp.status}`;
      botRuntimeState.lastError = desc;
      if (resp.status === 409 && /webhook/i.test(desc)) {
        await callTelegramApi(currentToken, 'deleteWebhook', { drop_pending_updates: false });
      }
      const delayMs = resp.status === 409 ? 8_000 : 3_500;
      pollingTimer = setTimeout(() => void pollOnce(), delayMs);
    } catch (err: unknown) {
      if (stopped) return;
      const msg = err instanceof Error ? err.message : 'Polling error';
      if (!msg.includes('AbortError')) {
        botRuntimeState.lastError = msg;
      }
      pollingTimer = setTimeout(() => void pollOnce(), 3_500);
    }
  };

  void pollOnce();

  const stopBot = () => {
    stopped = true;
    botRuntimeState.running = false;
    if (pollingTimer) clearTimeout(pollingTimer);
    try {
      pollingAbortController?.abort();
    } catch {
      // ignore
    }
  };

  process.once('SIGINT', stopBot);
  process.once('SIGTERM', stopBot);
}
