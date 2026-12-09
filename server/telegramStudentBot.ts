import crypto from 'node:crypto';
import { readServerFirebaseConfig } from './firebaseConfig.ts';
import type { FirebaseAppletConfig } from './firebaseConfig.ts';
import type {
  ActiveSessionRecord,
  AnnouncementCategory,
  BlockedBrowserRecord,
  Course,
  CourseExam,
  ExamSubmission,
  FailedLoginAlert,
  FinancialLedgerEntry,
  GradeBreakdown,
  OfficialSignaturesConfig,
  SchoolAnnouncement,
  SemesterReleaseConfig,
  Student,
  StudentFeePayment,
  TeacherProfile
} from '../src/types.ts';
import { getDefaultSemesterFee } from '../src/types.ts';
import { generateStudentIdCardPdf } from './studentIdCardPdf.ts';
import {
  DEFAULT_STUDENT_PASSKEYS,
  DEFAULT_TEACHER_KEYS,
  PRELOADED_COURSES,
  PRELOADED_STUDENTS,
  PRELOADED_TEACHERS,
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
  doesFirstNameMatchStudent,
  doesFullNameMatchStudent,
  normalizeAmharicForComparison,
  normalizeEnglishNamePhonetic,
  normalizeStudentIdentityRecord,
  stripProgramPrefixFromId,
  transliterateAmharicNameToEnglish
} from '../src/utils/studentIdentity.ts';
import {
  buildDualCalendarSnapshot,
  getCourseScheduleStatus
} from '../src/utils/ethiopianCalendar.ts';
import { getVerseOfTheDay } from '../src/data/dailyVerses.ts';
import {
  buildAdminCourseGradebookMessage,
  buildAdminHubMessage,
  buildAdminPasscodePromptMessage,
  buildAdminStudentDetailMessage,
  buildAdminTeacherDetailMessage,
  findMatchingCoursesForAdmin,
  findStudentsForAdminQuery,
  renderAdminCallbackSection,
  resolveAdminKeywordSection,
  resolveAdminSectionFromCommand,
  resolveExpectedAdminPasscode,
  verifyAdminPasscodeTimingSafe
} from './telegramAdminBot.ts';

const PRELOADED_STUDENTS_BY_UID = new Map<string, Student>(PRELOADED_STUDENTS.map((s) => [s.uid, s]));

interface BotMetaState {
  systemLocked: boolean;
  gradePublished: boolean;
  semesterRelease?: SemesterReleaseConfig;
  individualGradeRelease?: Record<string, boolean>;
  currentYear: string;
  currentSemester: string;
  teachers?: string[];
  autoBlockThreshold?: number;
}

export interface SystemDataSnapshot {
  meta: BotMetaState;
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
  startedAt?: string;
  uptimeSeconds?: number;
  autoRestartCount?: number;
  watchdogActive?: boolean;
  firestoreStats?: {
    students: number;
    courses: number;
    gradesKeys: number;
    announcements: number;
    feePayments: number;
    teachers?: number;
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
const VERIFIED_TEACHER_SESSION_TTL_MS = 30 * 60_000;
const VERIFIED_ADMIN_SESSION_TTL_MS = 30 * 60_000;
const ADMIN_AUTH_LOCKOUT_MS = 5 * 60_000;
const pendingIdVerifications = new Map<number, PendingIdVerification>();

interface PendingTeacherAuth {
  teacherName: string;
  attempts: number;
  expiresAt: number;
  targetCourseHash?: string;
  targetPage?: number;
}

interface VerifiedTeacherSession {
  teacherName: string;
  normTeacher: string;
  expiresAt: number;
}

interface PendingAdminAuth {
  attempts: number;
  expiresAt: number;
  requestedSection?: string;
  telegramUserId?: number;
}

interface VerifiedAdminSession {
  authenticatedAt: number;
  expiresAt: number;
  telegramUserId?: number;
}

const pendingTeacherAuths = new Map<number, PendingTeacherAuth>();
const verifiedTeacherSessions = new Map<number, VerifiedTeacherSession>();
const pendingAdminAuths = new Map<number, PendingAdminAuth>();
const verifiedAdminSessions = new Map<number, VerifiedAdminSession>();
const adminAuthLockouts = new Map<number, number>();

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
  pendingTeacherAuths.delete(chatId);
  pendingAdminAuths.delete(chatId);
  if (pendingIdVerifications.size > 1000) {
    const oldest = pendingIdVerifications.keys().next().value;
    if (oldest !== undefined) pendingIdVerifications.delete(oldest);
  }
  pendingIdVerifications.set(chatId, entry);
}

function getActivePendingTeacherAuth(chatId: number): PendingTeacherAuth | undefined {
  const entry = pendingTeacherAuths.get(chatId);
  if (!entry) return undefined;
  if (Date.now() > entry.expiresAt) {
    pendingTeacherAuths.delete(chatId);
    return undefined;
  }
  return entry;
}

function setPendingTeacherAuth(chatId: number, entry: PendingTeacherAuth): void {
  pendingIdVerifications.delete(chatId);
  pendingAdminAuths.delete(chatId);
  if (pendingTeacherAuths.size > 1000) {
    const oldest = pendingTeacherAuths.keys().next().value;
    if (oldest !== undefined) pendingTeacherAuths.delete(oldest);
  }
  pendingTeacherAuths.set(chatId, entry);
}

function getVerifiedTeacherSession(chatId: number, expectedTeacherName?: string): VerifiedTeacherSession | undefined {
  const entry = verifiedTeacherSessions.get(chatId);
  if (!entry) return undefined;
  if (Date.now() > entry.expiresAt) {
    verifiedTeacherSessions.delete(chatId);
    return undefined;
  }
  if (expectedTeacherName) {
    const normExpected = normalizeAmharicForComparison(stripTeacherTitles(expectedTeacherName));
    if (entry.teacherName.trim() !== expectedTeacherName.trim() && entry.normTeacher !== normExpected) {
      return undefined;
    }
  }
  entry.expiresAt = Date.now() + VERIFIED_TEACHER_SESSION_TTL_MS;
  return entry;
}

function setVerifiedTeacherSession(chatId: number, teacherName: string): void {
  if (verifiedTeacherSessions.size > 1000) {
    const oldest = verifiedTeacherSessions.keys().next().value;
    if (oldest !== undefined) verifiedTeacherSessions.delete(oldest);
  }
  verifiedTeacherSessions.set(chatId, {
    teacherName,
    normTeacher: normalizeAmharicForComparison(stripTeacherTitles(teacherName)),
    expiresAt: Date.now() + VERIFIED_TEACHER_SESSION_TTL_MS
  });
}

function clearTeacherAuthState(chatId: number, clearVerifiedSession = false): void {
  pendingTeacherAuths.delete(chatId);
  if (clearVerifiedSession) {
    verifiedTeacherSessions.delete(chatId);
  }
}

export function getAdminAuthLockoutRemainingMs(chatId: number): number {
  const until = adminAuthLockouts.get(chatId);
  if (!until) return 0;
  const remaining = until - Date.now();
  if (remaining <= 0) {
    adminAuthLockouts.delete(chatId);
    return 0;
  }
  return remaining;
}

function setAdminChatLockout(chatId: number): void {
  if (adminAuthLockouts.size > 1000) {
    const oldest = adminAuthLockouts.keys().next().value;
    if (oldest !== undefined) adminAuthLockouts.delete(oldest);
  }
  adminAuthLockouts.set(chatId, Date.now() + ADMIN_AUTH_LOCKOUT_MS);
}

export function getActivePendingAdminAuth(chatId: number): PendingAdminAuth | undefined {
  const entry = pendingAdminAuths.get(chatId);
  if (!entry) return undefined;
  if (Date.now() > entry.expiresAt) {
    pendingAdminAuths.delete(chatId);
    return undefined;
  }
  return entry;
}

function setPendingAdminAuth(chatId: number, entry: PendingAdminAuth): void {
  pendingIdVerifications.delete(chatId);
  pendingTeacherAuths.delete(chatId);
  if (pendingAdminAuths.size > 1000) {
    const oldest = pendingAdminAuths.keys().next().value;
    if (oldest !== undefined) pendingAdminAuths.delete(oldest);
  }
  pendingAdminAuths.set(chatId, entry);
}

export function getVerifiedAdminSession(chatId: number, telegramUserId?: number): VerifiedAdminSession | undefined {
  const entry = verifiedAdminSessions.get(chatId);
  if (!entry) return undefined;
  if (Date.now() > entry.expiresAt) {
    verifiedAdminSessions.delete(chatId);
    return undefined;
  }
  if (
    entry.telegramUserId !== undefined &&
    telegramUserId !== undefined &&
    entry.telegramUserId !== telegramUserId
  ) {
    return undefined;
  }
  entry.expiresAt = Date.now() + VERIFIED_ADMIN_SESSION_TTL_MS;
  return entry;
}

function setVerifiedAdminSession(chatId: number, telegramUserId?: number): void {
  if (verifiedAdminSessions.size > 500) {
    const oldest = verifiedAdminSessions.keys().next().value;
    if (oldest !== undefined) verifiedAdminSessions.delete(oldest);
  }
  const now = Date.now();
  verifiedAdminSessions.set(chatId, {
    authenticatedAt: now,
    expiresAt: now + VERIFIED_ADMIN_SESSION_TTL_MS,
    ...(telegramUserId !== undefined ? { telegramUserId } : {})
  });
}

export function clearAdminAuthState(chatId: number, clearVerifiedSession = false): void {
  pendingAdminAuths.delete(chatId);
  if (clearVerifiedSession) {
    verifiedAdminSessions.delete(chatId);
  }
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
  collectionName: string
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
          from: [{ collectionId: collectionName }]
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

const UNASSIGNED_TEACHER_MARKERS = new Set(['አልተመደበም (—)', 'አልተመደበም', 'unassigned', 'none', '—', '-']);

function collectAllTeacherNames(
  metaTeachers?: string[],
  courses?: Course[],
  profiles?: TeacherProfile[]
): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  const add = (raw?: string | null) => {
    const clean = String(raw || '').trim();
    if (!clean) return;
    if (UNASSIGNED_TEACHER_MARKERS.has(clean.toLowerCase()) || clean.includes('አልተመደበም')) return;
    const key = clean.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      out.push(clean);
    }
  };
  if (Array.isArray(metaTeachers)) metaTeachers.forEach(add);
  PRELOADED_TEACHERS.forEach(add);
  if (Array.isArray(profiles)) profiles.forEach((p) => add(p?.teacherName));
  if (Array.isArray(courses)) courses.forEach((c) => add(c?.teacher));
  return out;
}

export async function loadSystemDataSnapshot(forceRefresh = false): Promise<SystemDataSnapshot> {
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

  const cfg = readServerFirebaseConfig();
  if (!cfg) {
    const fallbackCourses = prev?.courses || mergeCoursesWithPreloaded();
    const fallbackProfiles = prev?.teacherProfiles || [];
    const fallbackTeachers = prev?.teachers || collectAllTeacherNames(defaultMeta.teachers, fallbackCourses, fallbackProfiles);
    cachedSnapshot = {
      meta: defaultMeta,
      students: prev?.students || mergeStudentsWithPreloaded(),
      courses: fallbackCourses,
      grades: prev?.grades || {},
      feePayments: prev?.feePayments || [],
      announcements: prev?.announcements || [],
      teachers: fallbackTeachers,
      teacherProfiles: fallbackProfiles,
      userPasswords: prev?.userPasswords || { ...DEFAULT_TEACHER_KEYS },
      loadedAtMs: now
    };
    botRuntimeState.firestoreStats = {
      students: cachedSnapshot.students.length,
      courses: cachedSnapshot.courses.length,
      gradesKeys: Object.keys(cachedSnapshot.grades).length,
      announcements: cachedSnapshot.announcements.length,
      feePayments: cachedSnapshot.feePayments.length,
      teachers: cachedSnapshot.teachers.length,
      lastLoadedAt: new Date(now).toISOString(),
      lastFirestoreError: 'firebase-applet-config.json not found'
    };
    return cachedSnapshot;
  }

  const [metaRes, studentsRes, coursesRes, gradesRes, passwordsRes, feeRes, annRes, teacherProfilesRes] = await Promise.all([
    fetchFirestoreDocument(cfg, 'system_state', 'meta'),
    fetchFirestoreDocument(cfg, 'system_state', 'students'),
    fetchFirestoreDocument(cfg, 'system_state', 'courses'),
    fetchFirestoreDocument(cfg, 'system_state', 'grades'),
    fetchFirestoreDocument(cfg, 'system_state', 'passwords'),
    listFirestoreCollection(cfg, 'student_fee_payments'),
    listFirestoreCollection(cfg, 'school_announcements'),
    listFirestoreCollection(cfg, 'teacher_profiles')
  ]);

  const errors = [
    metaRes.error,
    studentsRes.error,
    coursesRes.error,
    gradesRes.error,
    passwordsRes.error,
    feeRes.error,
    annRes.error,
    teacherProfilesRes.error
  ].filter(Boolean);
  const metaDoc = metaRes.data;
  const studentsDoc = studentsRes.data;
  const coursesDoc = coursesRes.data;
  const gradesDoc = gradesRes.data;
  const passwordsDoc = passwordsRes.data;

  const metaTeachers = Array.isArray(metaDoc?.teachers)
    ? (metaDoc.teachers as unknown[]).filter((t): t is string => typeof t === 'string' && t.trim().length > 0)
    : undefined;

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
          typeof metaDoc.currentSemester === 'string' && metaDoc.currentSemester ? metaDoc.currentSemester : '1',
        teachers: metaTeachers,
        autoBlockThreshold: typeof metaDoc.autoBlockThreshold === 'number' ? metaDoc.autoBlockThreshold : undefined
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
  const remotePasswords =
    passwordsRes.ok && passwordsDoc?.data && typeof passwordsDoc.data === 'object'
      ? (passwordsDoc.data as Record<string, string>)
      : prev?.userPasswords || {};

  const mergedCourses = remoteCourses
    ? mergeCoursesWithPreloaded(remoteCourses)
    : prev?.courses || mergeCoursesWithPreloaded();
  const teacherProfiles = teacherProfilesRes.ok
    ? (teacherProfilesRes.items as unknown as TeacherProfile[])
    : prev?.teacherProfiles || [];
  const mergedTeachers = collectAllTeacherNames(meta.teachers, mergedCourses, teacherProfiles);

  cachedSnapshot = {
    meta,
    students: remoteStudents ? mergeStudentsWithPreloaded(remoteStudents) : prev?.students || mergeStudentsWithPreloaded(),
    courses: mergedCourses,
    grades: remoteGrades,
    feePayments: feeRes.ok ? (feeRes.items as unknown as StudentFeePayment[]) : prev?.feePayments || [],
    announcements: annRes.ok ? (annRes.items as unknown as SchoolAnnouncement[]) : prev?.announcements || [],
    teachers: mergedTeachers,
    teacherProfiles,
    userPasswords: { ...DEFAULT_TEACHER_KEYS, ...remotePasswords },
    loadedAtMs: now
  };

  botRuntimeState.firestoreStats = {
    students: cachedSnapshot.students.length,
    courses: cachedSnapshot.courses.length,
    gradesKeys: Object.keys(cachedSnapshot.grades).length,
    announcements: cachedSnapshot.announcements.length,
    feePayments: cachedSnapshot.feePayments.length,
    teachers: cachedSnapshot.teachers.length,
    lastLoadedAt: new Date(now).toISOString(),
    ...(errors.length > 0 ? { lastFirestoreError: errors.join('; ').slice(0, 200) } : {})
  };

  return cachedSnapshot;
}

export interface AdminExtraSnapshot {
  securityAlerts: FailedLoginAlert[];
  activeSessions: ActiveSessionRecord[];
  blockedBrowsers: BlockedBrowserRecord[];
  financialLedger: FinancialLedgerEntry[];
  courseExams: CourseExam[];
  examSubmissions: ExamSubmission[];
  loadedAtMs: number;
  errors?: string[];
}

let cachedAdminExtra: AdminExtraSnapshot | null = null;
const ADMIN_EXTRA_TTL_MS = 10_000;

export async function loadAdminExtraSnapshot(forceRefresh = false): Promise<AdminExtraSnapshot> {
  const now = Date.now();
  if (!forceRefresh && cachedAdminExtra && now - cachedAdminExtra.loadedAtMs < ADMIN_EXTRA_TTL_MS) {
    return cachedAdminExtra;
  }

  const prev = cachedAdminExtra;
  const cfg = readServerFirebaseConfig();
  if (!cfg) {
    cachedAdminExtra = {
      securityAlerts: prev?.securityAlerts || [],
      activeSessions: prev?.activeSessions || [],
      blockedBrowsers: prev?.blockedBrowsers || [],
      financialLedger: prev?.financialLedger || [],
      courseExams: prev?.courseExams || [],
      examSubmissions: prev?.examSubmissions || [],
      loadedAtMs: now,
      errors: ['firebase-applet-config.json not found']
    };
    return cachedAdminExtra;
  }

  const [alertsRes, sessionsRes, blockedRes, ledgerRes, examsRes, submissionsRes] = await Promise.all([
    listFirestoreCollection(cfg, 'security_alerts'),
    listFirestoreCollection(cfg, 'active_sessions'),
    listFirestoreCollection(cfg, 'blocked_browsers'),
    listFirestoreCollection(cfg, 'financial_ledger'),
    listFirestoreCollection(cfg, 'course_exams'),
    listFirestoreCollection(cfg, 'exam_submissions')
  ]);

  const errors = [
    alertsRes.error,
    sessionsRes.error,
    blockedRes.error,
    ledgerRes.error,
    examsRes.error,
    submissionsRes.error
  ].filter((e): e is string => Boolean(e));

  cachedAdminExtra = {
    securityAlerts: alertsRes.ok
      ? (alertsRes.items as unknown as FailedLoginAlert[])
      : prev?.securityAlerts || [],
    activeSessions: sessionsRes.ok
      ? (sessionsRes.items as unknown as ActiveSessionRecord[])
      : prev?.activeSessions || [],
    blockedBrowsers: blockedRes.ok
      ? (blockedRes.items as unknown as BlockedBrowserRecord[])
      : prev?.blockedBrowsers || [],
    financialLedger: ledgerRes.ok
      ? (ledgerRes.items as unknown as FinancialLedgerEntry[])
      : prev?.financialLedger || [],
    courseExams: examsRes.ok
      ? (examsRes.items as unknown as CourseExam[])
      : prev?.courseExams || [],
    examSubmissions: submissionsRes.ok
      ? (submissionsRes.items as unknown as ExamSubmission[])
      : prev?.examSubmissions || [],
    loadedAtMs: now,
    ...(errors.length > 0 ? { errors } : {})
  };

  return cachedAdminExtra;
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
    { text: '🪪 መታወቂያ (ID Card PDF)', callback_data: `sid:${student.uid.slice(0, 56)}` }
  ]);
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

export function getTeacherCallbackKey(teacherName: string): string {
  return crypto.createHash('sha1').update(teacherName.trim()).digest('hex').slice(0, 12);
}

const TEACHER_TITLE_PREFIX_REGEX =
  /^(?:መ\/ር|መምህር|ፓ\/ር|ፓስተር|ዶ\/ር|ዶክተር|ወ\/ሮ|ወ\/ሪት|አቶ|ቀሲስ|ዲያቆን|memhir|teacher|instructor|pastor|pr\.?|dr\.?|mr\.?|mrs\.?|ms\.?|prof\.?|rev\.?)\s+/i;

function stripTeacherTitles(input: string): string {
  let out = String(input || '')
    .trim()
    .replace(/^\/(teacher|instructor|staff|schedule)(?:@[a-z0-9_]+)?\b/i, '')
    .trim();
  for (let i = 0; i < 3; i++) {
    const next = out.replace(TEACHER_TITLE_PREFIX_REGEX, '').trim();
    if (next === out) break;
    out = next;
  }
  return out;
}

export function transliterateAmharicToLatin(input: string): string {
  return transliterateAmharicNameToEnglish(input);
}

const TEACHER_NAME_VARIATIONS: Record<string, string[]> = {
  ሰሎሞን: ['solomon', 'selomon', 'salomon'],
  መስፍን: ['mesfin', 'mesfen'],
  ሕዝቅኤል: ['hizkiel', 'hizkel', 'hezekiel', 'ezekiel', 'izkiel'],
  ህዝቅኤል: ['hizkiel', 'hizkel', 'hezekiel', 'ezekiel', 'izkiel'],
  አሸናፊ: ['ashenafi', 'ashenafe'],
  ታዴዎስ: ['tadewos', 'tadeos', 'tadios', 'thaddeus'],
  አስራት: ['asrat', 'asirat', 'aserat'],
  አየለ: ['ayele', 'ayale'],
  ገላቲያ: ['gelatiya', 'galatiya', 'gelatia', 'galatia'],
  ጉጃ: ['guja', 'gujja'],
  ፋኖስ: ['fanos', 'phanos']
};

export function findMatchingTeachers(
  teachers: string[],
  courses: Course[],
  teacherProfiles: TeacherProfile[],
  rawQuery: string
): string[] {
  const allTeachers = collectAllTeacherNames(teachers, courses, teacherProfiles);
  if (allTeachers.length === 0) return [];

  const cleanedRaw = String(rawQuery || '')
    .trim()
    .replace(/^\/(teacher|instructor|staff|schedule)(?:@[a-z0-9_]+)?\b/i, '')
    .trim();
  if (!cleanedRaw || cleanedRaw.length < 2 || cleanedRaw.length > 80) return [];

  const strippedQuery = stripTeacherTitles(cleanedRaw);
  const queryNormAm = normalizeAmharicForComparison(strippedQuery);
  const queryLower = strippedQuery.toLowerCase();
  const isLatinQuery = /^[a-zA-Z\s.\-']+$/.test(strippedQuery);
  const queryTokens = (isLatinQuery ? queryLower : queryNormAm)
    .split(/\s+/)
    .map((t) => t.replace(/[.,'"!?]+/g, '').trim())
    .filter((t) => t.length >= 2);

  if (queryTokens.length === 0) return [];

  const exactMatches: string[] = [];
  const partialMatches: string[] = [];

  for (const tName of allTeachers) {
    const strippedTeacher = stripTeacherTitles(tName);
    const tNormAm = normalizeAmharicForComparison(strippedTeacher);
    const tFullNormAm = normalizeAmharicForComparison(tName);
    const tEn = transliterateAmharicNameToEnglish(strippedTeacher).toLowerCase();
    const tEnTokens = tEn.split(/\s+/).filter(Boolean);
    const tAmTokens = tNormAm.split(/\s+/).filter(Boolean);

    // Collect known English aliases for Amharic words in this instructor's name
    const aliasTokens: string[] = [];
    tAmTokens.forEach((tok) => {
      const variants = TEACHER_NAME_VARIATIONS[tok];
      if (variants) aliasTokens.push(...variants);
    });

    if (!isLatinQuery) {
      if (
        tFullNormAm === normalizeAmharicForComparison(cleanedRaw) ||
        tNormAm === queryNormAm
      ) {
        exactMatches.push(tName);
        continue;
      }
      if (
        tNormAm.includes(queryNormAm) ||
        queryTokens.every((qt) =>
          tAmTokens.some((tt) => tt === qt || (qt.length >= 3 && tt.startsWith(qt)))
        )
      ) {
        partialMatches.push(tName);
      }
      continue;
    }

    // Latin / English matching
    const allLatinForms = Array.from(new Set([...tEnTokens, ...aliasTokens]));
    const fullPhoneticMatch =
      queryTokens.length >= 2 &&
      queryTokens.every((qt) => {
        const qPhon = normalizeEnglishNamePhonetic(qt);
        return allLatinForms.some(
          (lt) => lt === qt || normalizeEnglishNamePhonetic(lt) === qPhon
        );
      });

    if (fullPhoneticMatch || tEn === queryLower) {
      exactMatches.push(tName);
      continue;
    }

    const tokenMatched = queryTokens.every((qt) => {
      const qPhon = normalizeEnglishNamePhonetic(qt);
      return allLatinForms.some(
        (lt) =>
          lt === qt ||
          normalizeEnglishNamePhonetic(lt) === qPhon ||
          (qt.length >= 3 && (lt.startsWith(qt) || normalizeEnglishNamePhonetic(lt).startsWith(qPhon)))
      );
    });

    if (tokenMatched) {
      partialMatches.push(tName);
    }
  }

  return exactMatches.length > 0 ? exactMatches : partialMatches;
}

export function buildTeacherScheduleMessage(
  teacherName: string,
  snapshot: SystemDataSnapshot,
  now: Date = new Date()
): { htmlText: string; keyboard: TelegramInlineButton[][] } {
  const clock = buildDualCalendarSnapshot(now, 'Africa/Addis_Ababa');
  const normTarget = normalizeAmharicForComparison(stripTeacherTitles(teacherName));

  // Deduplicate courses by ID while matching teacher robustly
  const assignedCourses = snapshot.courses
    .filter((c) => {
      if (!c.teacher) return false;
      const tClean = c.teacher.trim();
      return (
        tClean === teacherName.trim() ||
        normalizeAmharicForComparison(stripTeacherTitles(tClean)) === normTarget
      );
    })
    .sort((a, b) => {
      const sa = getCourseScheduleStatus(a, now);
      const sb = getCourseScheduleStatus(b, now);
      const phaseRank = (p: ReturnType<typeof getCourseScheduleStatus>['phase']) => {
        if (p === 'TODAY' || p === 'ONE_WEEK_ALERT') return 0;
        if (p === 'ONGOING') return 1;
        if (p === 'UPCOMING') return 2;
        if (p === 'UNSCHEDULED') return 3;
        return 4;
      };
      const pr = phaseRank(sa.phase) - phaseRank(sb.phase);
      if (pr !== 0) return pr;
      return `${b.academicYear || '2019'}_${b.semester || '1'}`.localeCompare(
        `${a.academicYear || '2019'}_${a.semester || '1'}`
      );
    });

  const teacherEn = transliterateAmharicNameToEnglish(stripTeacherTitles(teacherName));
  const teacherNoticeCount = snapshot.announcements.filter(
    (a) => a.active && (a.targetAudience === 'TEACHERS' || a.targetAudience === 'BOTH')
  ).length;

  const profile = snapshot.teacherProfiles.find(
    (p) =>
      p.teacherName?.trim() === teacherName.trim() ||
      normalizeAmharicForComparison(stripTeacherTitles(p.teacherName || '')) === normTarget
  );

  const headerLines = [
    `🏫 <b>የብርብር ከተማ ቃለ ሕይወት መጽሐፍ ቅዱስ ትምህርት ቤት</b>`,
    `━━━━━━━━━━━━━━━━━━━━`,
    `👨‍🏫 <b>መምህር:</b> ${escapeHtml(teacherName)}${teacherEn ? ` (${escapeHtml(teacherEn)})` : ''}`,
    ...(profile?.qualification || profile?.fieldOfStudy
      ? [`🎓 <b>መረጃ:</b> ${escapeHtml([profile.qualification, profile.fieldOfStudy].filter(Boolean).join(' · '))}`]
      : []),
    `🗓 <b>የዛሬ ቀን (ኢትዮጵያ):</b> ${escapeHtml(clock.ethiopian.dateFormattedAm)}`,
    `🌍 <b>Gregorian:</b> ${escapeHtml(clock.gregorian.dateFormattedEn)}`,
    `⏰ <b>ሰዓት:</b> ${escapeHtml(clock.ethiopian.timeFormattedAm)} (${escapeHtml(clock.gregorian.timeFormatted)})`,
    `━━━━━━━━━━━━━━━━━━━━`
  ];

  const courseLines: string[] = [];
  if (assignedCourses.length === 0) {
    courseLines.push(
      `📚 <i>በአሁኑ ወቅት ለዚህ መምህር የተመደበ ኮርስ አልተገኘም።</i>`
    );
  } else {
    assignedCourses.forEach((c, idx) => {
      const sched = getCourseScheduleStatus(c, now);
      const yr = c.academicYear || (c.schedule && c.schedule.includes('2018') ? '2018' : '2019');
      const sem = c.semester || (c.schedule && c.schedule.includes('2ኛ') ? '2' : '1');
      const progAm = c.program === 'Degree' ? 'ዲግሪ (Degree)' : 'ዲፕሎማ (Diploma)';

      const lines = [
        `${idx + 1}. <b>${escapeHtml(c.name)}</b> — <i>${escapeHtml(progAm)}</i>`,
        `   🔖 <code>${escapeHtml(c.id)}</code> · ${escapeHtml(yr)} ዓ/ም (${escapeHtml(sem)}ኛ ሴሚስተር) · ${c.credits || 3} Cr`
      ];

      if (sched.hasStructuredSchedule) {
        if (sched.startDualAm) {
          lines.push(`   📅 <b>መጀመሪያ:</b> ${escapeHtml(sched.startDualAm)}`);
        }
        if (sched.endDualAm) {
          lines.push(`   🏁 <b>መጨረሻ:</b> ${escapeHtml(sched.endDualAm)}`);
        }
        if (sched.daysLabelAm || sched.timeDualAm) {
          lines.push(
            `   🕒 <b>ቀንና ሰዓት:</b> ${escapeHtml([sched.daysLabelAm, sched.timeDualAm].filter(Boolean).join(' | '))}`
          );
        }
        if (sched.countdownAm) {
          lines.push(`   ${escapeHtml(sched.countdownAm)}`);
        }
      } else if (c.schedule) {
        lines.push(`   🗓 <b>ክፍለ ጊዜ:</b> ${escapeHtml(c.schedule)}`);
      } else {
        lines.push(`   🗓 <b>ክፍለ ጊዜ:</b> <i>ቀንና ሰዓት ገና አልተወሰነም</i>`);
      }

      courseLines.push(lines.join('\n'));
    });
  }

  const footerLines = [
    ``,
    `━━━━━━━━━━━━━━━━━━━━`,
    `📚 <b>ጠቅላላ የተመደቡ ኮርሶች:</b> ${assignedCourses.length}`,
    teacherNoticeCount > 0
      ? `📢 <b>ለመምህራን የተለጠፉ ማስታወቂያዎች:</b> ${teacherNoticeCount} ንቁ ማስታወቂያ (ከታች ያለውን ቁልፍ ይጫኑ)`
      : `📢 ለመምህራን የተለጠፈ ማስታወቂያ የለም።`
  ];

  let fullText = [...headerLines, ...courseLines, ...footerLines].join('\n');
  if (fullText.length > 3850 && courseLines.length > 1) {
    while (courseLines.length > 1) {
      courseLines.pop();
      const candidate = [...headerLines, ...courseLines, '<i>...ሌሎች ኮርሶች ተጠቃለዋል</i>', ...footerLines].join('\n');
      if (candidate.length <= 3850) {
        fullText = candidate;
        break;
      }
    }
  }

  const cbKey = getTeacherCallbackKey(teacherName);
  return {
    htmlText: fullText,
    keyboard: [
      [{ text: '📝 የራሴ ውጤት መሙያ (My Gradebook)', callback_data: `tg:${cbKey}` }],
      [{ text: `📢 የመምህራን ማስታወቂያዎች${teacherNoticeCount > 0 ? ` (${teacherNoticeCount})` : ''}`, callback_data: 'tn:TEACHERS' }],
      [
        { text: '🔄 አድስ (Refresh)', callback_data: `tc:${cbKey}` },
        { text: '🏠 ዋና መግቢያ', callback_data: 'sh:help' }
      ]
    ]
  };
}

export function getCourseCallbackKey(courseId: string): string {
  return crypto.createHash('sha1').update(String(courseId || '').trim()).digest('hex').slice(0, 10);
}

function getCoursesAssignedToTeacher(teacherName: string, courses: Course[], now: Date = new Date()): Course[] {
  const normTarget = normalizeAmharicForComparison(stripTeacherTitles(teacherName));
  return courses
    .filter((c) => {
      if (!c.teacher) return false;
      const tClean = c.teacher.trim();
      return (
        tClean === teacherName.trim() ||
        normalizeAmharicForComparison(stripTeacherTitles(tClean)) === normTarget
      );
    })
    .sort((a, b) => {
      const sa = getCourseScheduleStatus(a, now);
      const sb = getCourseScheduleStatus(b, now);
      const phaseRank = (p: ReturnType<typeof getCourseScheduleStatus>['phase']) => {
        if (p === 'TODAY' || p === 'ONE_WEEK_ALERT') return 0;
        if (p === 'ONGOING') return 1;
        if (p === 'UPCOMING') return 2;
        if (p === 'UNSCHEDULED') return 3;
        return 4;
      };
      const pr = phaseRank(sa.phase) - phaseRank(sb.phase);
      if (pr !== 0) return pr;
      return `${b.academicYear || '2019'}_${b.semester || '1'}`.localeCompare(
        `${a.academicYear || '2019'}_${a.semester || '1'}`
      );
    });
}

function resolveTeacherPasskey(teacherName: string, userPasswords: Record<string, string>): string {
  const normTarget = normalizeAmharicForComparison(stripTeacherTitles(teacherName));
  const direct = String(userPasswords[teacherName] || '').trim();
  if (direct && direct !== 'teacher123') return direct;

  for (const [k, v] of Object.entries(userPasswords)) {
    if (k.startsWith('_locked_') || !v || v === 'teacher123') continue;
    if (
      k.trim() === teacherName.trim() ||
      normalizeAmharicForComparison(stripTeacherTitles(k)) === normTarget
    ) {
      return String(v).trim();
    }
  }

  const defaultKey = String(DEFAULT_TEACHER_KEYS[teacherName] || '').trim();
  if (defaultKey) return defaultKey;
  for (const [k, v] of Object.entries(DEFAULT_TEACHER_KEYS)) {
    if (normalizeAmharicForComparison(stripTeacherTitles(k)) === normTarget) {
      return String(v).trim();
    }
  }
  return '';
}

function isTeacherAccountLocked(teacherName: string, userPasswords: Record<string, string>): boolean {
  if (userPasswords[`_locked_${teacherName}`] === 'true') return true;
  const normTarget = normalizeAmharicForComparison(stripTeacherTitles(teacherName));
  for (const [k, v] of Object.entries(userPasswords)) {
    if (!k.startsWith('_locked_')) continue;
    const lockedName = k.slice('_locked_'.length);
    if (normalizeAmharicForComparison(stripTeacherTitles(lockedName)) === normTarget && v === 'true') {
      return true;
    }
  }
  return false;
}

function verifyTeacherPasskeyTimingSafe(providedRaw: string, expectedRaw: string): boolean {
  const provided = String(providedRaw || '').trim().toLowerCase();
  const expected = String(expectedRaw || '').trim().toLowerCase();
  if (!provided || !expected) return false;
  const h1 = crypto.createHmac('sha256', 'bk-teacher-auth').update(provided).digest();
  const h2 = crypto.createHmac('sha256', 'bk-teacher-auth').update(expected).digest();
  return crypto.timingSafeEqual(h1, h2);
}

function buildTeacherPasskeyPromptMessage(teacherName: string): { htmlText: string; keyboard: TelegramInlineButton[][] } {
  const cbKey = getTeacherCallbackKey(teacherName);
  return {
    htmlText: [
      `🔐 <b>የመምህር ውጤት መሙያ ማረጋገጫ</b>`,
      `👨‍🏫 <b>መምህር:</b> ${escapeHtml(teacherName)}`,
      ``,
      `የራስዎን ውጤት መሙያ (Gradebook) ለመመልከት እባክዎ የመምህር የግል መግቢያ ቁልፍዎን (Passkey) ይጻፉ።`,
      ``,
      `<i>ለመሰረዝ /cancel ይጻፉ።</i>`
    ].join('\n'),
    keyboard: [[{ text: '⬅️ ወደ ምደባ ተመለስ', callback_data: `tc:${cbKey}` }]]
  };
}

export function buildTeacherGradebookCourseListMessage(
  teacherName: string,
  snapshot: SystemDataSnapshot,
  now: Date = new Date()
): { htmlText: string; keyboard: TelegramInlineButton[][] } {
  const assignedCourses = getCoursesAssignedToTeacher(teacherName, snapshot.courses, now);
  const cbKey = getTeacherCallbackKey(teacherName);
  const clock = buildDualCalendarSnapshot(now, 'Africa/Addis_Ababa');

  const lines: string[] = [
    `🏫 <b>የብርብር ከተማ ቃለ ሕይወት መጽሐፍ ቅዱስ ትምህርት ቤት</b>`,
    `📝 <b>የመምህር ውጤት መሙያ (Gradebook)</b>`,
    `━━━━━━━━━━━━━━━━━━━━`,
    `👨‍🏫 <b>መምህር:</b> ${escapeHtml(teacherName)}`,
    `🗓 <i>${escapeHtml(clock.ethiopian.dateFormattedAm)}</i>`,
    ``
  ];

  const keyboard: TelegramInlineButton[][] = [];

  if (assignedCourses.length === 0) {
    lines.push(`📚 በአሁኑ ወቅት ለእርስዎ የተመደበ ኮርስ የለም።`);
  } else {
    lines.push(`የተማሪዎችን ውጤት መሙያ ለመመልከት ከታች ያለውን ኮርስ ይምረጡ፦`);
    lines.push(``);

    assignedCourses.slice(0, 12).forEach((course, idx) => {
      const yr = course.academicYear || (course.schedule && course.schedule.includes('2018') ? '2018' : snapshot.meta.currentYear || '2019');
      const sem = course.semester || (course.schedule && course.schedule.includes('2ኛ') ? '2' : snapshot.meta.currentSemester || '1');
      const enrolled = snapshot.students.filter((s) => isStudentEnrolledInCourse(s, course));
      const criteria = getCourseAssessmentItems(course);
      let filledCount = 0;
      enrolled.forEach((s) => {
        const bd = resolveGradeBreakdown(snapshot.grades, s.uid, course.id, yr, sem, s.id);
        const eff = getEffectiveGradeValues(bd, criteria);
        if (eff.hasAny) filledCount += 1;
      });
      const progAm = course.program === 'Degree' ? 'ዲግሪ' : 'ዲፕሎማ';
      const statusBadge = enrolled.length > 0 && filledCount === enrolled.length ? '✅' : filledCount > 0 ? '🟡' : '⏳';
      lines.push(
        `${idx + 1}. <b>${escapeHtml(course.name)}</b> (${escapeHtml(progAm)} · ${escapeHtml(yr)}/${escapeHtml(sem)}ኛ)\n   ${statusBadge} ተማሪዎች: <b>${filledCount}/${enrolled.length}</b> ተሞልቷል`
      );
      const shortName = course.name.length > 26 ? `${course.name.slice(0, 24)}…` : course.name;
      keyboard.push([
        {
          text: `📝 ${shortName} (${filledCount}/${enrolled.length})`,
          callback_data: `tgc:${cbKey}:${getCourseCallbackKey(course.id)}:0`
        }
      ]);
    });
  }

  keyboard.push([
    { text: '📅 የትምህርት ምደባ', callback_data: `tc:${cbKey}` },
    { text: '🔒 ዝጋ (Lock)', callback_data: `tgl:${cbKey}` }
  ]);

  return {
    htmlText: lines.join('\n'),
    keyboard
  };
}

export function buildTeacherCourseGradebookSheetMessage(
  teacherName: string,
  course: Course,
  snapshot: SystemDataSnapshot,
  requestedPage = 0,
  now: Date = new Date()
): { htmlText: string; keyboard: TelegramInlineButton[][] } {
  const cbKey = getTeacherCallbackKey(teacherName);
  const cKey = getCourseCallbackKey(course.id);
  const assignedCourses = getCoursesAssignedToTeacher(teacherName, snapshot.courses, now);

  const yr = course.academicYear || (course.schedule && course.schedule.includes('2018') ? '2018' : snapshot.meta.currentYear || '2019');
  const sem = course.semester || (course.schedule && course.schedule.includes('2ኛ') ? '2' : snapshot.meta.currentSemester || '1');
  const progAm = course.program === 'Degree' ? 'ዲግሪ (Degree)' : 'ዲፕሎማ (Diploma)';
  const criteria = getCourseAssessmentItems(course);
  const enrolled = sortStudentsByAmharicName(
    snapshot.students.filter((s) => isStudentEnrolledInCourse(s, course))
  );

  let filledCount = 0;
  let scoreSum = 0;
  enrolled.forEach((s) => {
    const bd = resolveGradeBreakdown(snapshot.grades, s.uid, course.id, yr, sem, s.id);
    const eff = getEffectiveGradeValues(bd, criteria);
    if (eff.hasAny) {
      filledCount += 1;
      scoreSum += eff.total;
    }
  });
  const avgStr = filledCount > 0 ? (scoreSum / filledCount).toFixed(1) : '';
  const criteriaSummary = criteria.map((c) => `${c.label}(${c.max})`).join(' · ');

  const pageSize = criteria.length >= 6 ? 6 : 8;
  const totalPages = Math.max(1, Math.ceil(enrolled.length / pageSize));
  const safePage = Math.max(0, Math.min(totalPages - 1, Math.floor(requestedPage) || 0));
  const startIdx = safePage * pageSize;
  const pageStudents = enrolled.slice(startIdx, startIdx + pageSize);

  const headerLines = [
    `🏫 <b>የብርብር ከተማ ቃለ ሕይወት መጽሐፍ ቅዱስ ትምህርት ቤት</b>`,
    `📝 <b>የመምህር ውጤት መሙያ (Gradebook Sheet)</b>`,
    `━━━━━━━━━━━━━━━━━━━━`,
    `👨‍🏫 <b>መምህር:</b> ${escapeHtml(teacherName)}`,
    `📘 <b>ኮርስ:</b> ${escapeHtml(course.name)} (<code>${escapeHtml(course.id)}</code>)`,
    `📅 <b>ዘመን:</b> ${escapeHtml(yr)} ዓ/ም — ${escapeHtml(sem)}ኛ ሴሚስተር · ${escapeHtml(progAm)}`,
    `📊 <b>ምዘና:</b> <i>${escapeHtml(criteriaSummary)}</i>`,
    `✅ <b>የተሞሉ:</b> ${filledCount}/${enrolled.length} | ⏳ <b>ቀሪ:</b> ${enrolled.length - filledCount}${avgStr ? ` | 📈 <b>አማካይ:</b> ${avgStr}%` : ''}`,
    enrolled.length > 0
      ? `📄 <b>ገጽ:</b> ${safePage + 1}/${totalPages} (ተማሪ ${startIdx + 1}–${startIdx + pageStudents.length} ከ${enrolled.length})`
      : '',
    `━━━━━━━━━━━━━━━━━━━━`
  ].filter(Boolean);

  const rowBlocks: string[] = [];
  if (enrolled.length === 0) {
    rowBlocks.push(`<i>በዚህ ኮርስ ውስጥ የተመዘገበ ተማሪ የለም።</i>`);
  } else {
    pageStudents.forEach((student, offset) => {
      const num = startIdx + offset + 1;
      const bd = resolveGradeBreakdown(snapshot.grades, student.uid, course.id, yr, sem, student.id);
      const eff = getEffectiveGradeValues(bd, criteria);
      const selectiveTag = student.studyMode === 'SELECTIVE' ? ' <i>[መርጦ]</i>' : '';
      const hasCriterionBreakdown =
        Boolean(bd) &&
        criteria.some((item, cIdx) => getCriterionScore(bd, item.id, cIdx) > 0);

      const lines = [
        `<b>${num}. ${escapeHtml(student.name)}</b> (<code>${escapeHtml(student.id)}</code>)${selectiveTag}`
      ];

      if (hasCriterionBreakdown) {
        const parts = criteria.map((item, cIdx) => {
          const val = getCriterionScore(bd, item.id, cIdx);
          const shortLabel = item.label.length > 10 ? `${item.label.slice(0, 9)}…` : item.label;
          return `${escapeHtml(shortLabel)}: <code>${val}/${item.max}</code>`;
        });
        lines.push(`   ${parts.join(' · ')}`);
      }

      if (eff.hasAny) {
        lines.push(
          `   ✅ <b>ድምር:</b> <code>${eff.total.toFixed(1)}%</code> | <b>${escapeHtml(eff.letter)}</b> (${eff.points.toFixed(2)})`
        );
      } else {
        lines.push(`   ⏳ <i>ውጤት አልተሞላም (Pending)</i>`);
      }
      rowBlocks.push(lines.join('\n'));
    });
  }

  let fullText = [...headerLines, ...rowBlocks].join('\n');
  while (fullText.length > 3850 && rowBlocks.length > 1) {
    rowBlocks.pop();
    fullText = [...headerLines, ...rowBlocks, '<i>...ቀጣዮቹን ተማሪዎች በቀጣይ ገጽ ይመልከቱ</i>'].join('\n');
  }

  const keyboard: TelegramInlineButton[][] = [];
  if (totalPages > 1) {
    const navRow: TelegramInlineButton[] = [];
    if (safePage > 0) {
      navRow.push({ text: '⬅️ ቀዳሚ', callback_data: `tgc:${cbKey}:${cKey}:${safePage - 1}` });
    }
    navRow.push({ text: `📄 ${safePage + 1}/${totalPages}`, callback_data: `tgc:${cbKey}:${cKey}:${safePage}` });
    if (safePage < totalPages - 1) {
      navRow.push({ text: 'ቀጣይ ➡️', callback_data: `tgc:${cbKey}:${cKey}:${safePage + 1}` });
    }
    keyboard.push(navRow);
  }

  keyboard.push([
    { text: '🔄 አድስ', callback_data: `tgc:${cbKey}:${cKey}:${safePage}` },
    { text: `📚 ኮርሶች (${assignedCourses.length})`, callback_data: `tg:${cbKey}` }
  ]);
  keyboard.push([
    { text: '📅 የትምህርት ምደባ', callback_data: `tc:${cbKey}` },
    { text: '🔒 ዝጋ (Lock)', callback_data: `tgl:${cbKey}` }
  ]);

  return {
    htmlText: fullText,
    keyboard
  };
}

export function buildTeacherAnnouncementsMessage(
  snapshot: SystemDataSnapshot,
  now: Date = new Date()
): { htmlText: string; keyboard: TelegramInlineButton[][] } {
  const clock = buildDualCalendarSnapshot(now, 'Africa/Addis_Ababa');
  const categoryLabels: Record<AnnouncementCategory, string> = {
    REGISTRATION: '📝 የምዝገባ መመሪያ',
    TUITION_PAYMENT: '💰 የክፍያ / በጀት መረጃ',
    CLASS_START: '📅 የክፍለ ጊዜ እና ትምህርት ሰሌዳ',
    GENERAL: '📢 የመምህራን ልዩ ማሳወቂያ'
  };

  const active = snapshot.announcements
    .filter((a) => a.active && (a.targetAudience === 'TEACHERS' || a.targetAudience === 'BOTH'))
    .sort((a, b) => {
      if (Boolean(a.pinned) !== Boolean(b.pinned)) return a.pinned ? -1 : 1;
      return (b.updatedAtMs || b.createdAtMs || 0) - (a.updatedAtMs || a.createdAtMs || 0);
    })
    .slice(0, 10);

  const lines: string[] = [
    `👨‍🏫 <b>ለመምህራን የተቀመጡ ይፋዊ ማስታወቂያዎች</b>`,
    `<i>Instructor Notices — Birbir City Bible Training School</i>`,
    `🗓 ${escapeHtml(clock.ethiopian.dateFormattedAm)} (${escapeHtml(clock.gregorian.dateFormattedEn)})`,
    ``
  ];

  if (active.length === 0) {
    lines.push(`በአሁኑ ጊዜ ለመምህራን የተለጠፈ አዲስ ማስታወቂያ የለም።`);
  } else {
    active.forEach((ann, idx) => {
      const catLabel = categoryLabels[ann.category] || '📢 ማሳወቂያ';
      const audLabel =
        ann.targetAudience === 'BOTH' ? 'ለመምህራን እና ተማሪዎች' : 'ለመምህራን ብቻ';
      lines.push(
        `${idx + 1}. <b>${escapeHtml(catLabel)}</b> — <i>${escapeHtml(audLabel)}</i>`,
        `   📌 <b>${escapeHtml(ann.title)}</b>`,
        ann.dateRangeLabel ? `   🗓 ${escapeHtml(ann.dateRangeLabel)}` : '',
        `   ${escapeHtml(ann.message.slice(0, 320))}${ann.message.length > 320 ? '...' : ''}`,
        ann.publishedBy ? `   ✍️ <i>— ${escapeHtml(ann.publishedBy)}</i>` : '',
        ``
      );
    });
  }

  let text = lines.filter((l) => l !== '').join('\n');
  if (text.length > 3800) text = `${text.slice(0, 3760)}\n...`;

  return {
    htmlText: text,
    keyboard: [
      [
        { text: '📢 የተማሪ ማሳወቂያዎች', callback_data: 'sn:ALL' },
        { text: '🏠 ዋና መግቢያ (Help)', callback_data: 'sh:help' }
      ]
    ]
  };
}

export function buildAnnouncementsMessage(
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
    .filter(
      (a) =>
        a.active &&
        (!a.targetAudience || a.targetAudience === 'STUDENTS' || a.targetAudience === 'BOTH') &&
        (programFilter === 'ALL' || a.targetProgram === 'ALL' || a.targetProgram === programFilter)
    )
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
    keyboard: [
      [
        { text: '👨‍🏫 የመምህራን ማስታወቂያዎች', callback_data: 'tn:TEACHERS' },
        { text: '❓ ውጤት ለማየት (Help)', callback_data: 'sh:help' }
      ]
    ]
  };
}

function getEthiopiaLocalDateForVerse(now: Date = new Date()): Date {
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: 'Africa/Addis_Ababa',
      year: 'numeric',
      month: 'numeric',
      day: 'numeric'
    }).formatToParts(now);
    const y = Number(parts.find((p) => p.type === 'year')?.value || now.getFullYear());
    const m = Number(parts.find((p) => p.type === 'month')?.value || now.getMonth() + 1);
    const d = Number(parts.find((p) => p.type === 'day')?.value || now.getDate());
    return new Date(y, m - 1, d);
  } catch {
    return now;
  }
}

function buildWelcomeMessage(): { htmlText: string; keyboard: TelegramInlineButton[][] } {
  const now = new Date();
  const clock = buildDualCalendarSnapshot(now, 'Africa/Addis_Ababa');
  const dailyVerse = getVerseOfTheDay(getEthiopiaLocalDateForVerse(now));
  return {
    htmlText: [
      `🏫 <b>ብርብር ከተማ ቃለ ሕይወት መጽሐፍ ቅዱስ ትምህርት ቤት</b>`,
      `<i>Birbir City Kale Heywet Bible Training School</i>`,
      `🙌 <b>እንኳን በደህና መጣችሁ!</b>`,
      `🗓 <i>${escapeHtml(clock.ethiopian.dateFormattedAm)} | ${escapeHtml(clock.gregorian.dateFormattedEn)}</i>`,
      ``,
      `📖 <b>የዕለቱ ጥቅስ (${escapeHtml(dailyVerse.theme)})፦</b>`,
      `«${escapeHtml(dailyVerse.text)}»`,
      `— <i>${escapeHtml(dailyVerse.reference)}</i>`
    ].join('\n'),
    keyboard: [
      [{ text: '📢 የተማሪ ማሳወቂያዎች (Notices)', callback_data: 'sn:ALL' }],
      [{ text: '👨‍🏫 የመምህራን ማስታወቂያዎች (Teacher Notices)', callback_data: 'tn:TEACHERS' }]
    ]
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
    return true;
  }
  if (res.status === 400 && /message is not modified/i.test(res.description || '')) {
    return true;
  }
  return false;
}

async function fetchStudentIdCardAssets(studentUid: string): Promise<{
  photoDataUrl?: string;
  churchLogoDataUrl?: string;
  officialConfig?: OfficialSignaturesConfig;
}> {
  const cfg = readServerFirebaseConfig();
  if (!cfg) return {};

  const [sigRes, sysBrandRes, stateBrandRes, photosRes] = await Promise.all([
    fetchFirestoreDocument(cfg, 'system_state', 'official_signatures'),
    fetchFirestoreDocument(cfg, '_system_settings', 'branding'),
    fetchFirestoreDocument(cfg, 'system_state', 'branding'),
    fetchFirestoreDocument(cfg, 'system_state', 'photos')
  ]);

  const rawOfficial = sigRes.ok && sigRes.data ? sigRes.data : undefined;
  const officialConfig: OfficialSignaturesConfig | undefined = rawOfficial
    ? {
        showStamp: Boolean(rawOfficial.showStamp),
        stampImage: typeof rawOfficial.stampImage === 'string' ? rawOfficial.stampImage : undefined,
        useChurchLogoAsStamp:
          rawOfficial.useChurchLogoAsStamp !== undefined ? Boolean(rawOfficial.useChurchLogoAsStamp) : true,
        showDeanSignature:
          rawOfficial.showDeanSignature !== undefined ? Boolean(rawOfficial.showDeanSignature) : true,
        deanSignatureImage:
          typeof rawOfficial.deanSignatureImage === 'string' ? rawOfficial.deanSignatureImage : undefined,
        deanName: typeof rawOfficial.deanName === 'string' ? rawOfficial.deanName : 'መ/ር ገላቲያ ድስታ',
        deanNameEn:
          typeof rawOfficial.deanNameEn === 'string' ? rawOfficial.deanNameEn : 'Mr. Gelatiya Desta',
        deanTitle:
          typeof rawOfficial.deanTitle === 'string'
            ? rawOfficial.deanTitle
            : 'የዋና ዲን ስምና ፊርማ (Academic Dean Signature)',
        showRegistrarSignature: Boolean(rawOfficial.showRegistrarSignature),
        registrarSignatureImage:
          typeof rawOfficial.registrarSignatureImage === 'string'
            ? rawOfficial.registrarSignatureImage
            : undefined,
        registrarName:
          typeof rawOfficial.registrarName === 'string' ? rawOfficial.registrarName : 'መ/ር አስራት አማኑኤል',
        registrarTitle:
          typeof rawOfficial.registrarTitle === 'string'
            ? rawOfficial.registrarTitle
            : 'የሪጅስተራል ስምና ፊርማ (Registrar Signature)',
        showPrincipalSignature:
          rawOfficial.showPrincipalSignature !== undefined
            ? Boolean(rawOfficial.showPrincipalSignature)
            : true,
        principalSignatureImage:
          typeof rawOfficial.principalSignatureImage === 'string'
            ? rawOfficial.principalSignatureImage
            : undefined,
        principalName:
          typeof rawOfficial.principalName === 'string' ? rawOfficial.principalName : 'ፓ/ር / ፕርንሲፓል',
        principalNameEn:
          typeof rawOfficial.principalNameEn === 'string' ? rawOfficial.principalNameEn : 'School Principal',
        principalTitle:
          typeof rawOfficial.principalTitle === 'string'
            ? rawOfficial.principalTitle
            : 'የፕርንሲፓል ስምና ፊርማ (Principal Signature)'
      }
    : undefined;

  const churchLogoDataUrl =
    (stateBrandRes.ok && typeof stateBrandRes.data?.churchLogo === 'string' && stateBrandRes.data.churchLogo) ||
    (sysBrandRes.ok && typeof sysBrandRes.data?.churchLogo === 'string' && sysBrandRes.data.churchLogo) ||
    undefined;

  const photosMap =
    photosRes.ok && photosRes.data?.data && typeof photosRes.data.data === 'object'
      ? (photosRes.data.data as Record<string, unknown>)
      : undefined;
  const photoRaw = photosMap?.[studentUid];
  const photoDataUrl = typeof photoRaw === 'string' && photoRaw.startsWith('data:image/') ? photoRaw : undefined;

  return { photoDataUrl, churchLogoDataUrl, officialConfig };
}

async function sendTelegramDocument(
  botToken: string,
  chatId: number,
  fileBuffer: Uint8Array,
  fileName: string,
  captionHtml: string,
  keyboard?: TelegramInlineButton[][]
): Promise<boolean> {
  try {
    const form = new FormData();
    form.append('chat_id', String(chatId));
    form.append('caption', captionHtml);
    form.append('parse_mode', 'HTML');
    if (keyboard && keyboard.length > 0) {
      form.append('reply_markup', JSON.stringify({ inline_keyboard: keyboard }));
    }
    const copy = new Uint8Array(fileBuffer);
    form.append('document', new Blob([copy], { type: 'application/pdf' }), fileName);

    const resp = await fetch(`https://api.telegram.org/bot${botToken}/sendDocument`, {
      method: 'POST',
      body: form,
      signal: AbortSignal.timeout(20_000)
    });
    const json = (await resp.json().catch(() => null)) as { ok?: boolean; description?: string } | null;
    const ok = Boolean(resp.ok && json?.ok);
    botRuntimeState.lastReplyAt = new Date().toISOString();
    botRuntimeState.lastReplyOk = ok;
    if (!ok) {
      botRuntimeState.lastError = json?.description || `sendDocument HTTP ${resp.status}`;
      console.warn('[Telegram Student Bot] sendDocument failed:', botRuntimeState.lastError);
    }
    return ok;
  } catch (err: unknown) {
    botRuntimeState.lastReplyAt = new Date().toISOString();
    botRuntimeState.lastReplyOk = false;
    botRuntimeState.lastError = err instanceof Error ? err.message : 'sendDocument failed';
    console.warn('[Telegram Student Bot] sendDocument exception:', botRuntimeState.lastError);
    return false;
  }
}

export function getTelegramWebhookSecretToken(botToken: string): string {
  return crypto.createHmac('sha256', botToken).update('birbir-tg-webhook-v1').digest('hex').slice(0, 48);
}

async function initiateAdminPasscodePrompt(
  botToken: string,
  chatId: number,
  requestedSection: string,
  telegramUserId?: number
): Promise<void> {
  const lockRemainingMs = getAdminAuthLockoutRemainingMs(chatId);
  if (lockRemainingMs > 0) {
    const mins = Math.max(1, Math.ceil(lockRemainingMs / 60_000));
    await sendTelegramReply(
      botToken,
      chatId,
      `⏳ ተደጋጋሚ የተሳሳተ የዋና አድሚን ምስጢር ቁጥር ስለገባ ለጊዜው ታግዷል። እባክዎ ከ${mins} ደቂቃ በኋላ እንደገና ይሞክሩ።`
    );
    return;
  }

  const snapshot = await loadSystemDataSnapshot(true);
  const passcodeCfg = resolveExpectedAdminPasscode(snapshot);
  if (!passcodeCfg.configured) {
    await sendTelegramReply(
      botToken,
      chatId,
      '⚠️ የዋና አድሚን ቴሌግራም ምስጢር ቁጥር ገና አልተዘጋጀም። እባክዎ በአድሚን ፖርታል (Security Tab) ወይም በServer Secrets (ADMIN_TELEGRAM_PASSCODE) ውስጥ ያስቀምጡ።'
    );
    return;
  }

  setPendingAdminAuth(chatId, {
    attempts: 0,
    expiresAt: Date.now() + PENDING_VERIFICATION_TTL_MS,
    requestedSection,
    telegramUserId
  });
  const prompt = buildAdminPasscodePromptMessage(requestedSection);
  await sendTelegramReply(botToken, chatId, prompt.htmlText, prompt.keyboard);
}

export async function handleTelegramUpdate(botToken: string, update: TelegramUpdate): Promise<void> {
  if (!update || typeof update !== 'object') return;
  botRuntimeState.configured = true;
  botRuntimeState.totalUpdatesProcessed = (botRuntimeState.totalUpdatesProcessed || 0) + 1;
  botRuntimeState.lastUpdateAt = new Date().toISOString();
  if (isServerlessRuntime()) {
    botRuntimeState.running = true;
    botRuntimeState.mode = 'WEBHOOK';
    botRuntimeState.watchdogActive = false;
  }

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

    if (data.startsWith('adm:')) {
      pendingIdVerifications.delete(chatId);
      clearTeacherAuthState(chatId);

      if (data === 'adm:cancel') {
        clearAdminAuthState(chatId, false);
        const cancelledText = '✅ የዋና አድሚን መግቢያ ጥያቄ ተሰርዟል።';
        if (msgId) {
          const edited = await editTelegramReply(botToken, chatId, msgId, cancelledText);
          if (edited) return;
        }
        await sendTelegramReply(botToken, chatId, cancelledText);
        return;
      }

      if (data === 'adm:lock') {
        clearAdminAuthState(chatId, true);
        const lockedText =
          '🔒 <b>የዋና አድሚን መቆጣጠሪያ ክፍለ-ጊዜ ተዘግቷል።</b>\nእንደገና ለመክፈት /admin በመላክ ምስጢር ቁጥርዎን ያስገቡ።';
        if (msgId) {
          const edited = await editTelegramReply(botToken, chatId, msgId, lockedText);
          if (edited) return;
        }
        await sendTelegramReply(botToken, chatId, lockedText);
        return;
      }

      const adminSession = getVerifiedAdminSession(chatId, cq.from.id);
      if (!adminSession) {
        clearAdminAuthState(chatId, true);
        await initiateAdminPasscodePrompt(botToken, chatId, data, cq.from.id);
        return;
      }

      const forceRefresh = data === 'adm:home';
      const [snapshot, extra] = await Promise.all([
        loadSystemDataSnapshot(forceRefresh),
        loadAdminExtraSnapshot(forceRefresh)
      ]);
      const reply = renderAdminCallbackSection(data, snapshot, extra);
      if (msgId) {
        const edited = await editTelegramReply(botToken, chatId, msgId, reply.htmlText, reply.keyboard);
        if (edited) return;
      }
      await sendTelegramReply(botToken, chatId, reply.htmlText, reply.keyboard);
      return;
    }

    if (data === 'sh:help') {
      pendingIdVerifications.delete(chatId);
      clearTeacherAuthState(chatId);
      clearAdminAuthState(chatId, false);
      const welcome = buildWelcomeMessage();
      await sendTelegramReply(botToken, chatId, welcome.htmlText, welcome.keyboard);
      return;
    }

    if (data.startsWith('sn:')) {
      pendingIdVerifications.delete(chatId);
      clearTeacherAuthState(chatId);
      const progRaw = data.slice(3);
      const prog: 'ALL' | 'Degree' | 'Diploma' =
        progRaw === 'Degree' ? 'Degree' : progRaw === 'Diploma' ? 'Diploma' : 'ALL';
      const snapshot = await loadSystemDataSnapshot();
      const noticeReply = buildAnnouncementsMessage(snapshot, prog);
      await sendTelegramReply(botToken, chatId, noticeReply.htmlText, noticeReply.keyboard);
      return;
    }

    if (data === 'tn:TEACHERS') {
      pendingIdVerifications.delete(chatId);
      clearTeacherAuthState(chatId);
      const snapshot = await loadSystemDataSnapshot(true);
      const teacherNoticeReply = buildTeacherAnnouncementsMessage(snapshot);
      await sendTelegramReply(botToken, chatId, teacherNoticeReply.htmlText, teacherNoticeReply.keyboard);
      return;
    }

    if (data.startsWith('tgl:')) {
      pendingIdVerifications.delete(chatId);
      clearTeacherAuthState(chatId, true);
      const keyHash = data.slice(4);
      const lockMsg = '🔒 <b>የውጤት መሙያ መስኮቱ ተቆልፏል።</b>\nእንደገና ለመክፈት የመምህር መግቢያ ቁልፍዎን ማስገባት ያስፈልጋል።';
      const kb = [[{ text: '📅 ወደ መምህር ምደባ', callback_data: `tc:${keyHash}` }]];
      if (msgId) {
        const edited = await editTelegramReply(botToken, chatId, msgId, lockMsg, kb);
        if (edited) return;
      }
      await sendTelegramReply(botToken, chatId, lockMsg, kb);
      return;
    }

    if (data.startsWith('tg:') || data.startsWith('tgc:')) {
      pendingIdVerifications.delete(chatId);
      const parts = data.split(':');
      const isCourseSheet = parts[0] === 'tgc';
      const keyHash = parts[1] || '';
      const courseHash = isCourseSheet ? parts[2] || '' : '';
      const pageNum = isCourseSheet ? Math.max(0, Number.parseInt(parts[3] || '0', 10) || 0) : 0;

      const snapshot = await loadSystemDataSnapshot(true);
      if (snapshot.meta.systemLocked) {
        clearTeacherAuthState(chatId, true);
        await sendTelegramReply(botToken, chatId, '🔒 ሲስተሙ በዋና አድሚን ለጊዜው ተቆልፏል።');
        return;
      }

      const allTeachers = collectAllTeacherNames(snapshot.teachers, snapshot.courses, snapshot.teacherProfiles);
      const matchedTeacher = allTeachers.find((name) => getTeacherCallbackKey(name) === keyHash);
      if (!matchedTeacher) {
        await sendTelegramReply(
          botToken,
          chatId,
          '⚠️ የመምህሩ ስም አልተገኘም። እባክዎ የመምህሩን ስም በአማርኛ ወይም በእንግሊዝኛ እንደገና ይጻፉ።'
        );
        return;
      }

      if (isTeacherAccountLocked(matchedTeacher, snapshot.userPasswords)) {
        clearTeacherAuthState(chatId, true);
        await sendTelegramReply(
          botToken,
          chatId,
          '🔒 ይህ የመምህር መለያ በዋና አድሚን ለጊዜው ታግዷል። እባክዎ አስተዳደሩን ያነጋግሩ።'
        );
        return;
      }

      const verifiedSession = getVerifiedTeacherSession(chatId, matchedTeacher);
      if (!verifiedSession) {
        setPendingTeacherAuth(chatId, {
          teacherName: matchedTeacher,
          attempts: 0,
          expiresAt: Date.now() + PENDING_VERIFICATION_TTL_MS,
          ...(courseHash ? { targetCourseHash: courseHash, targetPage: pageNum } : {})
        });
        const prompt = buildTeacherPasskeyPromptMessage(matchedTeacher);
        await sendTelegramReply(botToken, chatId, prompt.htmlText, prompt.keyboard);
        return;
      }

      const assigned = getCoursesAssignedToTeacher(matchedTeacher, snapshot.courses);
      let reply: { htmlText: string; keyboard: TelegramInlineButton[][] };
      if (isCourseSheet && courseHash) {
        const course = assigned.find((c) => getCourseCallbackKey(c.id) === courseHash);
        reply = course
          ? buildTeacherCourseGradebookSheetMessage(matchedTeacher, course, snapshot, pageNum)
          : buildTeacherGradebookCourseListMessage(matchedTeacher, snapshot);
      } else {
        reply = buildTeacherGradebookCourseListMessage(matchedTeacher, snapshot);
      }

      if (msgId) {
        const edited = await editTelegramReply(botToken, chatId, msgId, reply.htmlText, reply.keyboard);
        if (edited) return;
      }
      await sendTelegramReply(botToken, chatId, reply.htmlText, reply.keyboard);
      return;
    }

    if (data.startsWith('tc:')) {
      pendingIdVerifications.delete(chatId);
      clearTeacherAuthState(chatId);
      const keyHash = data.slice(3);
      const snapshot = await loadSystemDataSnapshot(true);
      const allTeachers = collectAllTeacherNames(snapshot.teachers, snapshot.courses, snapshot.teacherProfiles);
      const matchedTeacher = allTeachers.find((name) => getTeacherCallbackKey(name) === keyHash);
      if (!matchedTeacher) {
        await sendTelegramReply(
          botToken,
          chatId,
          '⚠️ የመምህሩ ስም አልተገኘም። እባክዎ የመምህሩን ስም በአማርኛ ወይም በእንግሊዝኛ እንደገና ይጻፉ።'
        );
        return;
      }
      const reply = buildTeacherScheduleMessage(matchedTeacher, snapshot);
      if (msgId) {
        const edited = await editTelegramReply(botToken, chatId, msgId, reply.htmlText, reply.keyboard);
        if (edited) return;
      }
      await sendTelegramReply(botToken, chatId, reply.htmlText, reply.keyboard);
      return;
    }

    if (data.startsWith('sg:')) {
      clearTeacherAuthState(chatId);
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
          '⚠️ የተማሪ መረጃ አልተገኘም።'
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

    if (data.startsWith('sid:')) {
      clearTeacherAuthState(chatId);
      const isVerifiedAdmin = Boolean(getVerifiedAdminSession(chatId, cq.from.id));
      const uidPrefix = data.slice(4);
      const snapshot = await loadSystemDataSnapshot();
      if (snapshot.meta.systemLocked && !isVerifiedAdmin) {
        await sendTelegramReply(
          botToken,
          chatId,
          '🔒 ሲስተሙ በዋና አድሚን ለጊዜው ተቆልፏል። እባክዎ ቆይተው ይሞክሩ።'
        );
        return;
      }

      const student =
        snapshot.students.find((s) => s.uid === uidPrefix) ||
        snapshot.students.find((s) => s.uid.startsWith(uidPrefix));

      if (!student) {
        await sendTelegramReply(botToken, chatId, '⚠️ የተማሪ መረጃ አልተገኘም።');
        return;
      }

      void callTelegramApi(botToken, 'sendChatAction', { chat_id: chatId, action: 'upload_document' });

      try {
        const assets = await fetchStudentIdCardAssets(student.uid);
        const pdfBytes = await generateStudentIdCardPdf({
          student,
          academicYear: snapshot.meta.currentYear || '2019',
          photoDataUrl: assets.photoDataUrl,
          churchLogoDataUrl: assets.churchLogoDataUrl,
          officialConfig: assets.officialConfig
        });

        const safeId = (student.id || student.uid || 'student').replace(/[^a-zA-Z0-9_-]/g, '_');
        const englishName =
          (student.nameEn && student.nameEn.trim()) ||
          transliterateAmharicNameToEnglish(student.name) ||
          student.name;

        const caption = [
          `🪪 <b>የተማሪ መታወቂያ ካርድ (Student Identity Card)</b>`,
          `👤 ${escapeHtml(student.name)} (${escapeHtml(englishName)})`,
          `🆔 <code>${escapeHtml(student.id)}</code>`
        ].join('\n');

        const backButton = isVerifiedAdmin
          ? { text: '👑 ወደ ተማሪ አድሚን መዝገብ', callback_data: `adm:stu:${student.uid.slice(0, 44)}` }
          : {
              text: '📊 ወደ ውጤት ገጽ ተመለስ',
              callback_data: `sg:${student.uid.slice(0, 44)}:${snapshot.meta.currentYear || '2019'}_${snapshot.meta.currentSemester || '1'}`
            };

        const sent = await sendTelegramDocument(
          botToken,
          chatId,
          pdfBytes,
          `Student_ID_Card_${safeId}.pdf`,
          caption,
          [[backButton]]
        );

        if (!sent) {
          await sendTelegramReply(
            botToken,
            chatId,
            '⚠️ የመታወቂያ PDF መላክ አልተቻለም። እባክዎ ትንሽ ቆይተው እንደገና ይሞክሩ።'
          );
        }
      } catch (err: unknown) {
        console.warn('[Telegram Student Bot] ID card PDF generation failed:', err);
        await sendTelegramReply(
          botToken,
          chatId,
          '⚠️ የመታወቂያ PDF በማዘጋጀት ላይ ስህተት አጋጥሟል። እባክዎ ትንሽ ቆይተው ይሞክሩ።'
        );
      }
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
  const normalizedGreeting = lower.replace(/[!.,?]+$/g, '').trim();
  const commandToken = lower.split(/\s+/)[0].replace(/@[a-z0-9_]+$/i, '');

  const fromUserId = msg.from?.id;

  if (
    commandToken === '/start' ||
    commandToken === '/help' ||
    normalizedGreeting === 'help' ||
    normalizedGreeting === 'እገዛ' ||
    normalizedGreeting === 'hi' ||
    normalizedGreeting === 'hello' ||
    normalizedGreeting === 'hey' ||
    normalizedGreeting === 'ሰላም'
  ) {
    pendingIdVerifications.delete(chatId);
    clearTeacherAuthState(chatId);
    clearAdminAuthState(chatId, false);
    const welcome = buildWelcomeMessage();
    await sendTelegramReply(botToken, chatId, welcome.htmlText, welcome.keyboard);
    return;
  }

  if (commandToken === '/cancel' || lower === 'cancel' || lower === 'ሰርዝ' || lower === 'ተው') {
    pendingIdVerifications.delete(chatId);
    clearTeacherAuthState(chatId);
    clearAdminAuthState(chatId, false);
    await sendTelegramReply(
      botToken,
      chatId,
      `✅ ሂደቱ ተሰርዟል።`,
      [
        [{ text: '📢 የተማሪ ማሳወቂያዎች', callback_data: 'sn:ALL' }],
        [{ text: '👨‍🏫 የመምህራን ማስታወቂያዎች', callback_data: 'tn:TEACHERS' }]
      ]
    );
    return;
  }

  if (
    commandToken === '/admin_lock' ||
    commandToken === '/lock' ||
    commandToken === '/logout'
  ) {
    pendingIdVerifications.delete(chatId);
    clearTeacherAuthState(chatId, true);
    clearAdminAuthState(chatId, true);
    await sendTelegramReply(
      botToken,
      chatId,
      '🔒 <b>የዋና አድሚን እና የመምህር ክፍለ-ጊዜዎች ተዘግተዋል።</b>'
    );
    return;
  }

  // Pending Super Admin Secret Passcode check (must verify before exposing any Admin view)
  const activeAdminAuth = getActivePendingAdminAuth(chatId);
  if (activeAdminAuth && !rawText.startsWith('/')) {
    // Best-effort removal of secret passcode message from Telegram chat history
    void callTelegramApi(botToken, 'deleteMessage', {
      chat_id: chatId,
      message_id: msg.message_id
    }).catch(() => null);

    if (
      activeAdminAuth.telegramUserId !== undefined &&
      fromUserId !== undefined &&
      activeAdminAuth.telegramUserId !== fromUserId
    ) {
      await sendTelegramReply(botToken, chatId, '⚠️ እባክዎ ማረጋገጫውን የጀመረው ተጠቃሚ ብቻ ምስጢር ቁጥሩን ይላክ።');
      return;
    }

    const lockRemainingMs = getAdminAuthLockoutRemainingMs(chatId);
    if (lockRemainingMs > 0) {
      clearAdminAuthState(chatId, true);
      const mins = Math.max(1, Math.ceil(lockRemainingMs / 60_000));
      await sendTelegramReply(
        botToken,
        chatId,
        `⏳ ተደጋጋሚ የተሳሳተ ምስጢር ቁጥር ስለገባ ለ${mins} ደቂቃ ታግዷል።`
      );
      return;
    }

    const freshSnapshot = await loadSystemDataSnapshot(true);
    const passcodeCfg = resolveExpectedAdminPasscode(freshSnapshot);
    if (!passcodeCfg.configured) {
      clearAdminAuthState(chatId, true);
      await sendTelegramReply(
        botToken,
        chatId,
        '⚠️ የዋና አድሚን ቴሌግራም ምስጢር ቁጥር አልተዘጋጀም። እባክዎ በአድሚን ፖርታል ወይም በServer Secrets ውስጥ ያስቀምጡ።'
      );
      return;
    }

    if (verifyAdminPasscodeTimingSafe(rawText, passcodeCfg.expected)) {
      const targetSection = activeAdminAuth.requestedSection || 'adm:home';
      clearAdminAuthState(chatId, false);
      adminAuthLockouts.delete(chatId);
      setVerifiedAdminSession(chatId, fromUserId);

      const extra = await loadAdminExtraSnapshot(true);
      const reply = renderAdminCallbackSection(targetSection, freshSnapshot, extra);
      await sendTelegramReply(botToken, chatId, reply.htmlText, reply.keyboard);
      return;
    }

    const nextAttempts = activeAdminAuth.attempts + 1;
    if (nextAttempts >= 5) {
      clearAdminAuthState(chatId, true);
      setAdminChatLockout(chatId);
      console.warn(`[Telegram Admin Auth] 5 failed Admin passcode attempts in chat ${chatId}; locked for 5m.`);
      await sendTelegramReply(
        botToken,
        chatId,
        '⚠️ ተደጋጋሚ የተሳሳተ የዋና አድሚን ምስጢር ቁጥር ስላስገቡ ለ5 ደቂቃ ተቆልፏል።'
      );
      return;
    }

    setPendingAdminAuth(chatId, {
      ...activeAdminAuth,
      attempts: nextAttempts,
      expiresAt: Date.now() + PENDING_VERIFICATION_TTL_MS
    });
    await sendTelegramReply(
      botToken,
      chatId,
      `❌ ያስገቡት የዋና አድሚን ምስጢር ቁጥር ትክክል አይደለም (ሙከራ ${nextAttempts}/5)።\nእባክዎ ትክክለኛውን ምስጢር ቁጥር ይላኩ ወይም /cancel ይበሉ።`
    );
    return;
  }

  // Explicit Super Admin entry commands or phrases
  const adminCmdSection = resolveAdminSectionFromCommand(commandToken);
  const isAdminPhrase =
    normalizedGreeting === 'ዋና አድሚን' ||
    normalizedGreeting === 'ዋና አዲሚን' ||
    normalizedGreeting === 'አድሚን' ||
    normalizedGreeting === 'አዲሚን' ||
    normalizedGreeting === 'admin' ||
    normalizedGreeting === 'super admin' ||
    normalizedGreeting === 'superadmin';

  if (adminCmdSection || isAdminPhrase) {
    pendingIdVerifications.delete(chatId);
    clearTeacherAuthState(chatId);
    const targetSection = adminCmdSection || 'adm:home';
    const verifiedAdmin = getVerifiedAdminSession(chatId, fromUserId);
    if (!verifiedAdmin) {
      await initiateAdminPasscodePrompt(botToken, chatId, targetSection, fromUserId);
      return;
    }

    const [snapshot, extra] = await Promise.all([loadSystemDataSnapshot(true), loadAdminExtraSnapshot(true)]);
    const reply = renderAdminCallbackSection(targetSection, snapshot, extra);
    await sendTelegramReply(botToken, chatId, reply.htmlText, reply.keyboard);
    return;
  }

  // Authenticated Super Admin interactive query mode (shortcuts, student/teacher/course search)
  const activeAdminSession = getVerifiedAdminSession(chatId, fromUserId);
  if (
    activeAdminSession &&
    !rawText.startsWith('/teacher') &&
    !rawText.startsWith('/instructor') &&
    !rawText.startsWith('/schedule') &&
    !rawText.startsWith('/gradebook') &&
    !rawText.startsWith('/gradesheet') &&
    !rawText.startsWith('/marklist') &&
    !rawText.startsWith('/notices') &&
    !rawText.startsWith('/notice') &&
    !rawText.startsWith('/teacher_notices')
  ) {
    if (lower === 'ዝጋ' || lower === 'ውጣ' || lower === 'lock' || lower === 'logout') {
      clearAdminAuthState(chatId, true);
      await sendTelegramReply(botToken, chatId, '🔒 <b>የዋና አድሚን ክፍለ-ጊዜ ተዘግቷል።</b>');
      return;
    }

    const [snapshot, extra] = await Promise.all([loadSystemDataSnapshot(true), loadAdminExtraSnapshot(true)]);
    const kwSection = resolveAdminKeywordSection(rawText);
    if (kwSection) {
      const reply = renderAdminCallbackSection(kwSection, snapshot, extra);
      await sendTelegramReply(botToken, chatId, reply.htmlText, reply.keyboard);
      return;
    }

    const stuMatches = findStudentsForAdminQuery(snapshot.students, rawText);
    if (stuMatches.length === 1) {
      const reply = buildAdminStudentDetailMessage(stuMatches[0], snapshot, extra);
      await sendTelegramReply(botToken, chatId, reply.htmlText, reply.keyboard);
      return;
    }
    if (stuMatches.length > 1) {
      const btns = stuMatches.slice(0, 10).map((s) => [
        { text: `👤 ${s.name} (${s.id})`, callback_data: `adm:stu:${s.uid.slice(0, 44)}` }
      ]);
      btns.push([{ text: '🏠 ዋና ማውጫ (Admin Hub)', callback_data: 'adm:home' }]);
      await sendTelegramReply(
        botToken,
        chatId,
        `🎓 ከጥያቄዎ ጋር የሚመሳሰሉ <b>${stuMatches.length}</b> ተማሪዎች ተገኝተዋል። ይምረጡ፦`,
        btns
      );
      return;
    }

    const tMatches = findMatchingTeachers(snapshot.teachers, snapshot.courses, snapshot.teacherProfiles, rawText);
    if (tMatches.length === 1) {
      const reply = buildAdminTeacherDetailMessage(tMatches[0], snapshot);
      await sendTelegramReply(botToken, chatId, reply.htmlText, reply.keyboard);
      return;
    }
    if (tMatches.length > 1) {
      const btns = tMatches.slice(0, 8).map((t) => [
        {
          text: `👨‍🏫 ${t}`,
          callback_data: `adm:tcd:${crypto.createHash('sha1').update(t.trim()).digest('hex').slice(0, 12)}`
        }
      ]);
      btns.push([{ text: '🏠 ዋና ማውጫ (Admin Hub)', callback_data: 'adm:home' }]);
      await sendTelegramReply(
        botToken,
        chatId,
        `👨‍🏫 ከጥያቄዎ ጋር የሚመሳሰሉ <b>${tMatches.length}</b> መምህራን ተገኝተዋል። ይምረጡ፦`,
        btns
      );
      return;
    }

    const cMatches = findMatchingCoursesForAdmin(snapshot.courses, rawText);
    if (cMatches.length === 1) {
      const reply = buildAdminCourseGradebookMessage(cMatches[0], snapshot, 0);
      await sendTelegramReply(botToken, chatId, reply.htmlText, reply.keyboard);
      return;
    }
    if (cMatches.length > 1) {
      const btns = cMatches.slice(0, 8).map((c) => [
        {
          text: `📘 ${c.name.slice(0, 28)} (${c.id})`,
          callback_data: `adm:crg:${crypto.createHash('sha1').update(c.id.trim()).digest('hex').slice(0, 10)}:0`
        }
      ]);
      btns.push([{ text: '🏠 ዋና ማውጫ (Admin Hub)', callback_data: 'adm:home' }]);
      await sendTelegramReply(
        botToken,
        chatId,
        `📘 ከጥያቄዎ ጋር የሚመሳሰሉ <b>${cMatches.length}</b> ኮርሶች ተገኝተዋል። ይምረጡ፦`,
        btns
      );
      return;
    }

    const hub = buildAdminHubMessage(snapshot, extra);
    await sendTelegramReply(
      botToken,
      chatId,
      `⚠️ በዚህ መረጃ (<code>${escapeHtml(rawText.slice(0, 40))}</code>) የተገኘ ተማሪ/መምህር/ኮርስ የለም።\n\n${hub.htmlText}`,
      hub.keyboard
    );
    return;
  }

  if (
    commandToken === '/teacher_notices' ||
    commandToken === '/teachernotices' ||
    commandToken === '/staff_notices' ||
    lower === 'የመምህራን ማስታወቂያ' ||
    lower === 'የመምህር ማስታወቂያ' ||
    lower === 'ለመምህራን ማስታወቂያ' ||
    lower === 'teacher notices' ||
    lower === 'teacher notice'
  ) {
    pendingIdVerifications.delete(chatId);
    clearTeacherAuthState(chatId);
    const snapshot = await loadSystemDataSnapshot(true);
    const teacherNotices = buildTeacherAnnouncementsMessage(snapshot);
    await sendTelegramReply(botToken, chatId, teacherNotices.htmlText, teacherNotices.keyboard);
    return;
  }

  if (commandToken === '/notices' || commandToken === '/notice' || lower === 'ማሳወቂያ' || lower === 'ማሳወቂያዎች') {
    pendingIdVerifications.delete(chatId);
    clearTeacherAuthState(chatId);
    const snapshot = await loadSystemDataSnapshot(true);
    const notices = buildAnnouncementsMessage(snapshot, 'ALL');
    await sendTelegramReply(botToken, chatId, notices.htmlText, notices.keyboard);
    return;
  }

  if (
    commandToken === '/gradebook' ||
    commandToken === '/gradesheet' ||
    commandToken === '/marklist' ||
    lower === 'ውጤት መሙያ' ||
    lower === 'የራሴ ውጤት መሙያ'
  ) {
    pendingIdVerifications.delete(chatId);
    clearTeacherAuthState(chatId);
    const snapshot = await loadSystemDataSnapshot(true);
    if (snapshot.meta.systemLocked) {
      await sendTelegramReply(botToken, chatId, '🔒 ሲስተሙ በዋና አድሚን ለጊዜው ተቆልፏል።');
      return;
    }

    const argName = rawText
      .replace(/^\/(?:gradebook|gradesheet|marklist)(?:@[a-z0-9_]+)?\b/i, '')
      .replace(/^(?:የራሴ\s*)?ውጤት\s*መሙያ\b/i, '')
      .trim();

    if (argName.length >= 2) {
      const matched = findMatchingTeachers(snapshot.teachers, snapshot.courses, snapshot.teacherProfiles, argName);
      if (matched.length === 1) {
        const tName = matched[0];
        if (isTeacherAccountLocked(tName, snapshot.userPasswords)) {
          await sendTelegramReply(botToken, chatId, '🔒 ይህ የመምህር መለያ በዋና አድሚን ለጊዜው ታግዷል።');
          return;
        }
        if (getVerifiedTeacherSession(chatId, tName)) {
          const listReply = buildTeacherGradebookCourseListMessage(tName, snapshot);
          await sendTelegramReply(botToken, chatId, listReply.htmlText, listReply.keyboard);
          return;
        }
        setPendingTeacherAuth(chatId, {
          teacherName: tName,
          attempts: 0,
          expiresAt: Date.now() + PENDING_VERIFICATION_TTL_MS
        });
        const prompt = buildTeacherPasskeyPromptMessage(tName);
        await sendTelegramReply(botToken, chatId, prompt.htmlText, prompt.keyboard);
        return;
      }
      if (matched.length > 1) {
        const buttons = matched.slice(0, 8).map((name) => [
          { text: `📝 ${name}`, callback_data: `tg:${getTeacherCallbackKey(name)}` }
        ]);
        await sendTelegramReply(
          botToken,
          chatId,
          `👨‍🏫 ከስምዎ ጋር የሚመሳሰሉ <b>${matched.length}</b> መምህራን ተገኝተዋል። እባክዎ ትክክለኛውን ስም ይምረጡ፦`,
          buttons
        );
        return;
      }
    }

    const activeSession = getVerifiedTeacherSession(chatId);
    if (activeSession) {
      if (isTeacherAccountLocked(activeSession.teacherName, snapshot.userPasswords)) {
        clearTeacherAuthState(chatId, true);
        await sendTelegramReply(botToken, chatId, '🔒 ይህ የመምህር መለያ በዋና አድሚን ለጊዜው ታግዷል።');
        return;
      }
      const listReply = buildTeacherGradebookCourseListMessage(activeSession.teacherName, snapshot);
      await sendTelegramReply(botToken, chatId, listReply.htmlText, listReply.keyboard);
      return;
    }

    await sendTelegramReply(
      botToken,
      chatId,
      '👨‍🏫 የራስዎን ውጤት መሙያ ለመመልከት መጀመሪያ ስምዎን ይጻፉ።'
    );
    return;
  }

  const activeTeacherAuth = getActivePendingTeacherAuth(chatId);
  if (activeTeacherAuth && !rawText.startsWith('/')) {
    const freshSnapshot = await loadSystemDataSnapshot(true);
    if (freshSnapshot.meta.systemLocked) {
      clearTeacherAuthState(chatId, true);
      await sendTelegramReply(botToken, chatId, '🔒 ሲስተሙ በዋና አድሚን ለጊዜው ተቆልፏል።');
      return;
    }
    if (isTeacherAccountLocked(activeTeacherAuth.teacherName, freshSnapshot.userPasswords)) {
      clearTeacherAuthState(chatId, true);
      await sendTelegramReply(
        botToken,
        chatId,
        '🔒 ይህ የመምህር መለያ በዋና አድሚን ለጊዜው ታግዷል። እባክዎ አስተዳደሩን ያነጋግሩ።'
      );
      return;
    }

    const expectedKey = resolveTeacherPasskey(activeTeacherAuth.teacherName, freshSnapshot.userPasswords);
    if (verifyTeacherPasskeyTimingSafe(rawText, expectedKey)) {
      clearTeacherAuthState(chatId);
      setVerifiedTeacherSession(chatId, activeTeacherAuth.teacherName);

      const assigned = getCoursesAssignedToTeacher(activeTeacherAuth.teacherName, freshSnapshot.courses);
      if (activeTeacherAuth.targetCourseHash) {
        const targetCourse = assigned.find((c) => getCourseCallbackKey(c.id) === activeTeacherAuth.targetCourseHash);
        if (targetCourse) {
          const sheetReply = buildTeacherCourseGradebookSheetMessage(
            activeTeacherAuth.teacherName,
            targetCourse,
            freshSnapshot,
            activeTeacherAuth.targetPage || 0
          );
          await sendTelegramReply(botToken, chatId, sheetReply.htmlText, sheetReply.keyboard);
          return;
        }
      }

      if (assigned.length === 1) {
        const sheetReply = buildTeacherCourseGradebookSheetMessage(
          activeTeacherAuth.teacherName,
          assigned[0],
          freshSnapshot,
          0
        );
        await sendTelegramReply(botToken, chatId, sheetReply.htmlText, sheetReply.keyboard);
        return;
      }

      const listReply = buildTeacherGradebookCourseListMessage(activeTeacherAuth.teacherName, freshSnapshot);
      await sendTelegramReply(botToken, chatId, listReply.htmlText, listReply.keyboard);
      return;
    }

    const nextAttempts = activeTeacherAuth.attempts + 1;
    if (nextAttempts >= 5) {
      clearTeacherAuthState(chatId);
      await sendTelegramReply(
        botToken,
        chatId,
        '⚠️ ተደጋጋሚ የተሳሳተ የመግቢያ ቁልፍ ስላስገቡ ሂደቱ ተሰርዟል።'
      );
      return;
    }

    setPendingTeacherAuth(chatId, {
      ...activeTeacherAuth,
      attempts: nextAttempts,
      expiresAt: Date.now() + PENDING_VERIFICATION_TTL_MS
    });
    await sendTelegramReply(
      botToken,
      chatId,
      `❌ ያስገቡት የመምህር መግቢያ ቁልፍ ትክክል አይደለም (ሙከራ ${nextAttempts}/5)።\nእባክዎ ትክክለኛውን የመግቢያ ቁልፍ ይጻፉ ወይም ለመሰረዝ /cancel ይበሉ።`
    );
    return;
  }

  const snapshot = await loadSystemDataSnapshot();
  const activePending = getActivePendingVerification(chatId);
  const isIdInput = looksLikeStudentIdQuery(rawText);
  const isExplicitTeacherCommand =
    commandToken === '/teacher' || commandToken === '/instructor' || commandToken === '/schedule';

  if (isExplicitTeacherCommand) {
    pendingIdVerifications.delete(chatId);
    clearTeacherAuthState(chatId);
    const matchedTeachers = findMatchingTeachers(
      snapshot.teachers,
      snapshot.courses,
      snapshot.teacherProfiles,
      rawText
    );
    if (matchedTeachers.length === 1) {
      const reply = buildTeacherScheduleMessage(matchedTeachers[0], snapshot);
      await sendTelegramReply(botToken, chatId, reply.htmlText, reply.keyboard);
      return;
    }
    if (matchedTeachers.length > 1) {
      const buttons = matchedTeachers.slice(0, 8).map((name) => [
        { text: `👨‍🏫 ${name}`, callback_data: `tc:${getTeacherCallbackKey(name)}` }
      ]);
      buttons.push([{ text: '📢 የመምህራን ማስታወቂያዎች', callback_data: 'tn:TEACHERS' }]);
      await sendTelegramReply(
        botToken,
        chatId,
        `👨‍🏫 ከስምዎ ጋር የሚመሳሰሉ <b>${matchedTeachers.length}</b> መምህራን ተገኝተዋል። እባክዎ ትክክለኛውን ስም ይምረጡ፦`,
        buttons
      );
      return;
    }
    await sendTelegramReply(
      botToken,
      chatId,
      `❌ በዚህ ስም (<code>${escapeHtml(rawText.slice(0, 40))}</code>) የተመዘገበ መምህር አልተገኘም።`,
      [[{ text: '👨‍🏫 የመምህራን ማስታወቂያዎች', callback_data: 'tn:TEACHERS' }]]
    );
    return;
  }

  if (!activePending || isIdInput) {
    const matches = findMatchingStudents(snapshot.students, rawText);
    if (matches.length === 0) {
      // Check if the sender is an instructor typing their name in Amharic or English
      const matchedTeachers = findMatchingTeachers(
        snapshot.teachers,
        snapshot.courses,
        snapshot.teacherProfiles,
        rawText
      );
      if (matchedTeachers.length === 1) {
        pendingIdVerifications.delete(chatId);
        const reply = buildTeacherScheduleMessage(matchedTeachers[0], snapshot);
        await sendTelegramReply(botToken, chatId, reply.htmlText, reply.keyboard);
        return;
      }
      if (matchedTeachers.length > 1) {
        pendingIdVerifications.delete(chatId);
        const buttons = matchedTeachers.slice(0, 8).map((name) => [
          { text: `👨‍🏫 ${name}`, callback_data: `tc:${getTeacherCallbackKey(name)}` }
        ]);
        buttons.push([{ text: '📢 የመምህራን ማስታወቂያዎች', callback_data: 'tn:TEACHERS' }]);
        await sendTelegramReply(
          botToken,
          chatId,
          `👨‍🏫 ከዚህ ስም ጋር የሚዛመዱ <b>${matchedTeachers.length}</b> መምህራን ተገኝተዋል። እባክዎ ትክክለኛውን ስም ይምረጡ፦`,
          buttons
        );
        return;
      }

      pendingIdVerifications.delete(chatId);
      await sendTelegramReply(
        botToken,
        chatId,
        `❌ በዚህ መረጃ (<code>${escapeHtml(rawText.slice(0, 40))}</code>) የተመዘገበ መረጃ አልተገኘም።`,
        [
          [{ text: '📢 የተማሪ ማሳወቂያዎች', callback_data: 'sn:ALL' }],
          [{ text: '👨‍🏫 የመምህራን ማስታወቂያዎች', callback_data: 'tn:TEACHERS' }]
        ]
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
        `እባክዎ የመጀመሪያ ስምዎን በ<b>አማርኛ</b> ወይም በ<b>እንግሊዝኛ</b> ይጻፉ።`,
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
        `እባክዎ ሙሉ ስምዎን (የመጀመሪያ ስም እና የአባት ስም) በ<b>አማርኛ</b> ወይም በ<b>እንግሊዝኛ</b> ይጻፉ።`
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
      `⚠️ ተደጋጋሚ የተሳሳተ ስም ስላስገቡ ሂደቱ ተሰርዟል።`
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
  totalUpdatesProcessed: 0,
  autoRestartCount: 0,
  watchdogActive: false
};

let pollingAbortController: AbortController | null = null;
let pollingTimer: ReturnType<typeof setTimeout> | null = null;
let watchdogTimer: ReturnType<typeof setInterval> | null = null;
let activeBotTokenGetter: (() => string) | null = null;
let startInFlightPromise: Promise<void> | null = null;
let webhookEnsurePromise: Promise<TelegramWebhookSetupResult> | null = null;
let activeLoopId = 0;
let currentOffset = 0;
let isShuttingDown = false;
let shutdownHookRegistered = false;
let botStartedAtMs = 0;
let lastPollAttemptAtMs = 0;
let lastWebhookHealthCheckAtMs = 0;
let consecutivePollFailures = 0;

export interface TelegramWebhookSetupResult {
  configured: boolean;
  webhookRegistered: boolean;
  webhookUrl?: string;
  botUsername?: string;
  botLink?: string;
  pendingUpdateCount?: number;
  lastError?: string;
  skippedReason?: string;
}

export function isServerlessRuntime(): boolean {
  return Boolean(
    process.env.VERCEL === '1' ||
      process.env.VERCEL ||
      process.env.VERCEL_ENV ||
      process.env.VERCEL_URL ||
      process.env.AWS_LAMBDA_FUNCTION_NAME ||
      process.env.NETLIFY
  );
}

function normalizeCandidateHttpsBase(raw: string | undefined): string {
  const trimmed = String(raw || '').trim().replace(/\/+$/, '');
  if (!trimmed) return '';
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `https://${trimmed}`;
}

export function isValidPublicHttpsWebhookBase(candidateBase: string): boolean {
  return (
    /^https:\/\/[a-z0-9.-]+(?::\d+)?$/i.test(candidateBase) &&
    !candidateBase.includes('MY_APP_URL') &&
    !/^https:\/\/(localhost|127\.0\.0\.1)(?::\d+)?$/i.test(candidateBase) &&
    !/^https:\/\/ais-(dev|pre)-/i.test(candidateBase)
  );
}

export function resolveWebhookBaseUrl(): string {
  const candidates = [
    normalizeCandidateHttpsBase(process.env.TELEGRAM_WEBHOOK_BASE_URL),
    normalizeCandidateHttpsBase(process.env.VERCEL_PROJECT_PRODUCTION_URL),
    normalizeCandidateHttpsBase(process.env.VERCEL_URL),
    process.env.NODE_ENV === 'production' || isServerlessRuntime()
      ? normalizeCandidateHttpsBase(process.env.APP_URL)
      : ''
  ];
  for (const candidate of candidates) {
    if (candidate && isValidPublicHttpsWebhookBase(candidate)) {
      return candidate;
    }
  }
  return '';
}

export async function ensureTelegramWebhookRegistered(
  getBotToken: () => string,
  forceCheck = false
): Promise<TelegramWebhookSetupResult> {
  if (!forceCheck && webhookEnsurePromise) {
    return webhookEnsurePromise;
  }

  const run = (async (): Promise<TelegramWebhookSetupResult> => {
    activeBotTokenGetter = getBotToken;
    const botToken = getBotToken();
    if (!botToken) {
      botRuntimeState.configured = false;
      botRuntimeState.running = false;
      botRuntimeState.mode = 'NONE';
      botRuntimeState.watchdogActive = false;
      return {
        configured: false,
        webhookRegistered: false,
        lastError: 'STUDENT_TELEGRAM_BOT_TOKEN / TELEGRAM_BOT_TOKEN is not configured'
      };
    }

    if (!botStartedAtMs) botStartedAtMs = Date.now();
    botRuntimeState.configured = true;
    botRuntimeState.startedAt = botRuntimeState.startedAt || new Date(botStartedAtMs).toISOString();

    const rawWebhookToggle = String(process.env.TELEGRAM_ENABLE_WEBHOOK || '').trim().toLowerCase();
    const webhookExplicitlyDisabled = rawWebhookToggle === 'false';
    const candidateBase = resolveWebhookBaseUrl();
    const expectedWebhookUrl = candidateBase ? `${candidateBase}/api/telegram/webhook` : '';

    if (
      !forceCheck &&
      botRuntimeState.mode === 'WEBHOOK' &&
      botRuntimeState.running &&
      lastWebhookHealthCheckAtMs > 0 &&
      Date.now() - lastWebhookHealthCheckAtMs < 10 * 60_000
    ) {
      return {
        configured: true,
        webhookRegistered: true,
        webhookUrl: expectedWebhookUrl || undefined,
        botUsername: botRuntimeState.botUsername,
        botLink: botRuntimeState.botLink,
        lastError: botRuntimeState.lastError
      };
    }

    const [me, whInfo] = await Promise.all([
      callTelegramApi(botToken, 'getMe'),
      callTelegramApi(botToken, 'getWebhookInfo')
    ]);

    if (me.ok && me.result && typeof me.result === 'object') {
      const info = me.result as { username?: string; first_name?: string };
      botRuntimeState.botUsername = info.username;
      botRuntimeState.botFirstName = info.first_name;
      botRuntimeState.botLink = info.username ? `https://t.me/${info.username}` : undefined;
    } else if (me.description) {
      botRuntimeState.lastError = me.description;
    }

    const whResult =
      whInfo.ok && whInfo.result && typeof whInfo.result === 'object'
        ? (whInfo.result as { url?: string; pending_update_count?: number; last_error_message?: string })
        : {};
    const currentWebhookUrl = String(whResult.url || '').trim();
    const pendingUpdateCount =
      typeof whResult.pending_update_count === 'number' ? whResult.pending_update_count : 0;

    if (webhookExplicitlyDisabled) {
      return {
        configured: true,
        webhookRegistered: Boolean(currentWebhookUrl),
        webhookUrl: currentWebhookUrl || undefined,
        botUsername: botRuntimeState.botUsername,
        botLink: botRuntimeState.botLink,
        pendingUpdateCount,
        skippedReason: 'TELEGRAM_ENABLE_WEBHOOK is explicitly set to false'
      };
    }

    if (!expectedWebhookUrl) {
      // Even without explicit base URL, preserve existing active webhook in serverless mode
      const hasExistingWebhook = Boolean(currentWebhookUrl);
      if (hasExistingWebhook) {
        botRuntimeState.mode = 'WEBHOOK';
        botRuntimeState.running = true;
        botRuntimeState.watchdogActive = false;
        lastWebhookHealthCheckAtMs = Date.now();
      }
      return {
        configured: true,
        webhookRegistered: hasExistingWebhook,
        webhookUrl: currentWebhookUrl || undefined,
        botUsername: botRuntimeState.botUsername,
        botLink: botRuntimeState.botLink,
        pendingUpdateCount,
        lastError: hasExistingWebhook
          ? whResult.last_error_message
          : 'TELEGRAM_WEBHOOK_BASE_URL (or VERCEL_PROJECT_PRODUCTION_URL / VERCEL_URL) is not set'
      };
    }

    const needsSetWebhook = forceCheck || currentWebhookUrl !== expectedWebhookUrl;
    if (needsSetWebhook) {
      const secretToken = getTelegramWebhookSecretToken(botToken);
      const setRes = await callTelegramApi(botToken, 'setWebhook', {
        url: expectedWebhookUrl,
        secret_token: secretToken,
        allowed_updates: ['message', 'callback_query'],
        drop_pending_updates: false
      });

      lastWebhookHealthCheckAtMs = Date.now();
      if (setRes.ok) {
        clearPendingPollHandles();
        activeLoopId += 1;
        botRuntimeState.mode = 'WEBHOOK';
        botRuntimeState.running = true;
        botRuntimeState.watchdogActive = false;
        botRuntimeState.lastError = undefined;
        console.log(`[Telegram Student Bot] 24/7 Vercel Webhook active at ${expectedWebhookUrl}`);
        return {
          configured: true,
          webhookRegistered: true,
          webhookUrl: expectedWebhookUrl,
          botUsername: botRuntimeState.botUsername,
          botLink: botRuntimeState.botLink,
          pendingUpdateCount
        };
      }

      botRuntimeState.lastError = setRes.description || 'setWebhook failed';
      return {
        configured: true,
        webhookRegistered: Boolean(currentWebhookUrl),
        webhookUrl: currentWebhookUrl || expectedWebhookUrl,
        botUsername: botRuntimeState.botUsername,
        botLink: botRuntimeState.botLink,
        pendingUpdateCount,
        lastError: botRuntimeState.lastError
      };
    }

    lastWebhookHealthCheckAtMs = Date.now();
    botRuntimeState.mode = 'WEBHOOK';
    botRuntimeState.running = true;
    botRuntimeState.watchdogActive = false;
    if (!whResult.last_error_message) {
      botRuntimeState.lastError = undefined;
    }

    return {
      configured: true,
      webhookRegistered: true,
      webhookUrl: expectedWebhookUrl,
      botUsername: botRuntimeState.botUsername,
      botLink: botRuntimeState.botLink,
      pendingUpdateCount,
      lastError: whResult.last_error_message
    };
  })();

  if (!forceCheck) {
    webhookEnsurePromise = run.finally(() => {
      webhookEnsurePromise = null;
    });
    return webhookEnsurePromise;
  }
  return run;
}

export function getTelegramStudentBotStatus(): TelegramStudentBotStatus {
  const serverless = isServerlessRuntime();
  const hasToken = activeBotTokenGetter ? Boolean(activeBotTokenGetter()) : botRuntimeState.configured;
  const effectiveMode =
    serverless && hasToken && botRuntimeState.mode === 'NONE' ? 'WEBHOOK' : botRuntimeState.mode;
  const effectiveRunning = serverless && hasToken ? true : botRuntimeState.running;
  const liveUptime =
    effectiveRunning && botStartedAtMs > 0
      ? Math.max(0, Math.floor((Date.now() - botStartedAtMs) / 1000))
      : 0;
  return {
    ...botRuntimeState,
    configured: botRuntimeState.configured || hasToken,
    running: effectiveRunning,
    mode: effectiveMode,
    uptimeSeconds: liveUptime,
    watchdogActive: serverless ? false : Boolean(watchdogTimer),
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

  const serverless = isServerlessRuntime();
  if (serverless) {
    await ensureTelegramWebhookRegistered(getBotToken, true);
  } else {
    // Ensure the 24/7 loop is running if it was somehow stopped
    await ensureTelegramStudentBotRunning(getBotToken);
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

  // Check webhook state; NEVER delete webhook in serverless mode
  let webhookCleared = false;
  let pendingUpdateCount = 0;
  const whInfo = await callTelegramApi(botToken, 'getWebhookInfo');
  if (whInfo.ok && whInfo.result && typeof whInfo.result === 'object') {
    const wh = whInfo.result as { url?: string; pending_update_count?: number; last_error_message?: string };
    pendingUpdateCount = typeof wh.pending_update_count === 'number' ? wh.pending_update_count : 0;
    if (!serverless && wh.url && botRuntimeState.mode !== 'WEBHOOK') {
      const del = await callTelegramApi(botToken, 'deleteWebhook', { drop_pending_updates: false });
      webhookCleared = del.ok;
    }
    if (wh.last_error_message && (serverless || botRuntimeState.mode === 'WEBHOOK')) {
      botRuntimeState.lastError = `Webhook error: ${wh.last_error_message}`;
    }
  }

  // Force-reload Firestore snapshot to prove DB -> Bot pipeline works
  const snapshot = await loadSystemDataSnapshot(true);

  let adminTestMessageSent = false;
  let adminTestNote: string | undefined;
  if (adminChatId && /^-?\d+$/.test(adminChatId.trim())) {
    const stats = botRuntimeState.firestoreStats;
    const statusNow = getTelegramStudentBotStatus();
    const modeLabel = serverless
      ? `${statusNow.mode} · Vercel Serverless Active`
      : `${statusNow.mode} · 24/7 Watchdog Active`;
    const msg = [
      `✅ <b>የ24/7 ቴሌግራም ቦት ምርመራ (Bot Diagnostic)</b>`,
      `🤖 <b>Bot:</b> @${escapeHtml(statusNow.botUsername || 'bot')} (${escapeHtml(modeLabel)})`,
      `📚 <b>Firestore Data:</b> ${stats?.students ?? snapshot.students.length} ተማሪዎች · ${stats?.courses ?? snapshot.courses.length} ኮርሶች · ${stats?.teachers ?? snapshot.teachers.length} መምህራን · ${stats?.gradesKeys ?? Object.keys(snapshot.grades).length} ውጤቶች`,
      `📢 <b>Notices &amp; Fees:</b> ${stats?.announcements ?? snapshot.announcements.length} ማሳወቂያዎች · ${stats?.feePayments ?? snapshot.feePayments.length} ክፍያዎች`,
      `📬 <b>Pending Telegram Updates:</b> ${pendingUpdateCount}`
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

function clearPendingPollHandles(): void {
  if (pollingTimer) {
    clearTimeout(pollingTimer);
    pollingTimer = null;
  }
  if (pollingAbortController) {
    try {
      pollingAbortController.abort();
    } catch {
      // ignore
    }
    pollingAbortController = null;
  }
}

async function processUpdateWithTimeout(botToken: string, upd: TelegramUpdate): Promise<void> {
  let timeoutHandle: ReturnType<typeof setTimeout> | null = null;
  try {
    await Promise.race([
      handleTelegramUpdate(botToken, upd),
      new Promise<void>((_, reject) => {
        timeoutHandle = setTimeout(() => reject(new Error('Update processing timed out (25s)')), 25_000);
      })
    ]);
  } finally {
    if (timeoutHandle) clearTimeout(timeoutHandle);
  }
}

async function runPollIteration(loopId: number, fallbackToken: string): Promise<void> {
  if (isShuttingDown || isServerlessRuntime() || loopId !== activeLoopId) return;

  lastPollAttemptAtMs = Date.now();
  const currentToken = (activeBotTokenGetter ? activeBotTokenGetter() : fallbackToken) || fallbackToken;
  if (!currentToken) {
    botRuntimeState.running = false;
    botRuntimeState.mode = 'NONE';
    return;
  }

  const controller = new AbortController();
  pollingAbortController = controller;
  let nextDelayMs = 150;

  try {
    const url = `https://api.telegram.org/bot${encodeURIComponent(currentToken)}/getUpdates`;
    const resp = await fetch(url, {
      method: 'POST',
      signal: AbortSignal.any([controller.signal, AbortSignal.timeout(26_000)]),
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        offset: currentOffset,
        timeout: 20,
        limit: 25,
        allowed_updates: ['message', 'callback_query']
      })
    });

    const json = (await resp.json().catch(() => null)) as {
      ok?: boolean;
      result?: TelegramUpdate[];
      description?: string;
      parameters?: { retry_after?: number };
    } | null;

    if (isShuttingDown || loopId !== activeLoopId) return;

    botRuntimeState.pollCount = (botRuntimeState.pollCount || 0) + 1;
    botRuntimeState.lastPollAt = new Date().toISOString();

    if (resp.ok && json?.ok && Array.isArray(json.result)) {
      consecutivePollFailures = 0;
      botRuntimeState.lastError = undefined;
      botRuntimeState.running = true;
      botRuntimeState.mode = 'POLLING';

      for (const upd of json.result) {
        if (typeof upd.update_id === 'number' && upd.update_id >= currentOffset) {
          currentOffset = upd.update_id + 1;
        }
        try {
          await processUpdateWithTimeout(currentToken, upd);
        } catch (err) {
          const msg = err instanceof Error ? err.message : 'Update handling error';
          botRuntimeState.lastError = msg;
          console.warn('[Telegram Student Bot] Update handling note:', err);
        }
      }
      nextDelayMs = 150;
    } else {
      consecutivePollFailures += 1;
      const desc = json?.description || `HTTP ${resp.status}`;
      botRuntimeState.lastError = desc;

      if (resp.status === 429) {
        const retryAfterSec = Number(json?.parameters?.retry_after || 5);
        nextDelayMs = Math.min(60_000, Math.max(1_500, retryAfterSec * 1000));
      } else if (resp.status === 409) {
        if (/webhook/i.test(desc)) {
          await callTelegramApi(currentToken, 'deleteWebhook', { drop_pending_updates: false });
        }
        nextDelayMs = Math.min(15_000, 4_000 * consecutivePollFailures);
      } else {
        nextDelayMs = Math.min(15_000, 2_000 * Math.pow(2, Math.min(3, consecutivePollFailures - 1)));
      }
    }
  } catch (err: unknown) {
    if (isShuttingDown || loopId !== activeLoopId) return;
    consecutivePollFailures += 1;
    const msg = err instanceof Error ? err.message : 'Polling error';
    if (!msg.includes('AbortError')) {
      botRuntimeState.lastError = msg;
    }
    nextDelayMs = Math.min(15_000, 2_000 * Math.pow(2, Math.min(3, consecutivePollFailures - 1)));
  } finally {
    if (!isShuttingDown && !isServerlessRuntime() && loopId === activeLoopId) {
      if (pollingTimer) clearTimeout(pollingTimer);
      pollingTimer = setTimeout(() => {
        void runPollIteration(loopId, fallbackToken);
      }, nextDelayMs);
    }
  }
}

function ensureWatchdogStarted(): void {
  if (watchdogTimer || isServerlessRuntime()) return;
  watchdogTimer = setInterval(() => {
    if (isShuttingDown || isServerlessRuntime()) return;
    const token = activeBotTokenGetter ? activeBotTokenGetter() : '';
    if (!token) return;

    // 1. Recover if bot became configured late or stopped unexpectedly
    if (!botRuntimeState.running || botRuntimeState.mode === 'NONE') {
      botRuntimeState.autoRestartCount = (botRuntimeState.autoRestartCount || 0) + 1;
      console.warn('[Telegram 24/7 Watchdog] Bot was idle while configured — auto-restarting...');
      void startTelegramStudentBot(activeBotTokenGetter!);
      return;
    }

    // 2. Recover stalled polling loop (no fresh poll cycle in > 42s)
    if (botRuntimeState.mode === 'POLLING') {
      const staleMs = Date.now() - lastPollAttemptAtMs;
      if (lastPollAttemptAtMs > 0 && staleMs > 42_000) {
        botRuntimeState.autoRestartCount = (botRuntimeState.autoRestartCount || 0) + 1;
        console.warn(`[Telegram 24/7 Watchdog] Polling stalled for ${Math.round(staleMs / 1000)}s — restarting poll loop...`);
        clearPendingPollHandles();
        activeLoopId += 1;
        const loopId = activeLoopId;
        lastPollAttemptAtMs = Date.now();
        void runPollIteration(loopId, token);
        return;
      }

      // Periodically clear any accidental webhook conflict if repeated failures accumulate
      if (consecutivePollFailures >= 5 && Date.now() - lastWebhookHealthCheckAtMs > 60_000) {
        lastWebhookHealthCheckAtMs = Date.now();
        void callTelegramApi(token, 'deleteWebhook', { drop_pending_updates: false }).catch(() => null);
      }
      return;
    }

    // 3. In WEBHOOK mode, verify Telegram webhook health every 5 minutes and auto-fallback to polling if broken
    if (botRuntimeState.mode === 'WEBHOOK' && Date.now() - lastWebhookHealthCheckAtMs > 5 * 60_000) {
      lastWebhookHealthCheckAtMs = Date.now();
      void callTelegramApi(token, 'getWebhookInfo')
        .then((res) => {
          if (!res.ok || !res.result || typeof res.result !== 'object') return;
          const wh = res.result as { url?: string; last_error_date?: number; last_error_message?: string; pending_update_count?: number };
          const recentErr = typeof wh.last_error_date === 'number' && Date.now() / 1000 - wh.last_error_date < 600;
          if (!wh.url || (recentErr && (wh.pending_update_count || 0) > 5)) {
            botRuntimeState.autoRestartCount = (botRuntimeState.autoRestartCount || 0) + 1;
            botRuntimeState.lastError = wh.last_error_message || 'Webhook delivery interrupted; switching to 24/7 polling';
            console.warn('[Telegram 24/7 Watchdog] Switching from unhealthy webhook to long-polling');
            void startTelegramStudentBot(activeBotTokenGetter!, { forcePolling: true });
          }
        })
        .catch(() => null);
    }
  }, 25_000);
}

export async function ensureTelegramStudentBotRunning(getBotToken: () => string): Promise<void> {
  if (isShuttingDown) return;
  activeBotTokenGetter = getBotToken;
  const token = getBotToken();
  if (!token) return;

  if (isServerlessRuntime()) {
    await ensureTelegramWebhookRegistered(getBotToken, false);
    return;
  }

  const isHealthyPolling =
    botRuntimeState.running &&
    botRuntimeState.mode === 'POLLING' &&
    lastPollAttemptAtMs > 0 &&
    Date.now() - lastPollAttemptAtMs <= 42_000;
  const isHealthyWebhook = botRuntimeState.running && botRuntimeState.mode === 'WEBHOOK';

  if (isHealthyPolling || isHealthyWebhook) {
    ensureWatchdogStarted();
    return;
  }

  await startTelegramStudentBot(getBotToken);
}

export async function startTelegramStudentBot(
  getBotToken: () => string,
  options?: { forcePolling?: boolean }
): Promise<void> {
  if (isServerlessRuntime()) {
    await Promise.all([
      ensureTelegramWebhookRegistered(getBotToken, true),
      loadSystemDataSnapshot(false).catch(() => null)
    ]);
    return;
  }

  if (startInFlightPromise) {
    return startInFlightPromise;
  }

  startInFlightPromise = (async () => {
    isShuttingDown = false;
    activeBotTokenGetter = getBotToken;
    ensureWatchdogStarted();

    const botToken = getBotToken();
    if (!botToken) {
      clearPendingPollHandles();
      activeLoopId += 1;
      botRuntimeState = {
        configured: false,
        running: false,
        mode: 'NONE',
        pollCount: botRuntimeState.pollCount || 0,
        totalUpdatesProcessed: botRuntimeState.totalUpdatesProcessed || 0,
        autoRestartCount: botRuntimeState.autoRestartCount || 0,
        watchdogActive: Boolean(watchdogTimer)
      };
      return;
    }

    if (!botStartedAtMs) botStartedAtMs = Date.now();
    botRuntimeState = {
      ...botRuntimeState,
      configured: true,
      running: false,
      mode: 'NONE',
      startedAt: new Date(botStartedAtMs).toISOString(),
      watchdogActive: Boolean(watchdogTimer)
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

    // Determine whether we can register a 24/7 public Telegram Webhook.
    // Note: AI Studio preview/shared URLs (ais-dev-* / ais-pre-*) sit behind an HTTP 302 auth proxy,
    // which blocks Telegram webhook POSTs, so we probe /api/health with redirect:'manual' first.
    const rawWebhookToggle = String(process.env.TELEGRAM_ENABLE_WEBHOOK || '').trim().toLowerCase();
    const webhookExplicitlyDisabled = rawWebhookToggle === 'false';
    const webhookExplicitlyEnabled = rawWebhookToggle === 'true';
    const candidateBase = resolveWebhookBaseUrl();

    let canRegisterWebhook = false;
    if (!options?.forcePolling && !webhookExplicitlyDisabled && candidateBase) {
      if (process.env.NODE_ENV === 'production' || webhookExplicitlyEnabled) {
        try {
          const probeResp = await fetch(`${candidateBase}/api/health`, {
            method: 'GET',
            redirect: 'manual',
            signal: AbortSignal.timeout(5_000)
          });
          const ct = String(probeResp.headers.get('content-type') || '').toLowerCase();
          if (probeResp.status === 200 && ct.includes('application/json')) {
            const probeJson = (await probeResp.json().catch(() => null)) as { ok?: boolean } | null;
            if (probeJson?.ok === true) {
              canRegisterWebhook = true;
            }
          }
        } catch {
          canRegisterWebhook = false;
        }
      }
    }

    if (canRegisterWebhook) {
      const webhookUrl = `${candidateBase}/api/telegram/webhook`;
      const secretToken = getTelegramWebhookSecretToken(botToken);
      const setRes = await callTelegramApi(botToken, 'setWebhook', {
        url: webhookUrl,
        secret_token: secretToken,
        allowed_updates: ['message', 'callback_query'],
        drop_pending_updates: false
      });
      if (setRes.ok) {
        clearPendingPollHandles();
        activeLoopId += 1;
        botRuntimeState.mode = 'WEBHOOK';
        botRuntimeState.running = true;
        botRuntimeState.lastError = undefined;
        console.log(`[Telegram Student Bot] 24/7 Webhook active at ${webhookUrl} for @${botRuntimeState.botUsername || 'bot'}`);
        return;
      }
      botRuntimeState.lastError = setRes.description || 'Webhook registration failed; falling back to polling';
    }

    // Clear any stale webhook so getUpdates long-polling receives all updates 24/7
    await callTelegramApi(botToken, 'deleteWebhook', { drop_pending_updates: false });

    clearPendingPollHandles();
    activeLoopId += 1;
    const loopId = activeLoopId;
    consecutivePollFailures = 0;
    lastPollAttemptAtMs = Date.now();

    botRuntimeState.mode = 'POLLING';
    botRuntimeState.running = true;
    console.log(`[Telegram Student Bot] 24/7 Long-polling active for @${botRuntimeState.botUsername || 'bot'}`);

    void runPollIteration(loopId, botToken);

    if (!shutdownHookRegistered) {
      shutdownHookRegistered = true;
      const stopBot = () => {
        isShuttingDown = true;
        botRuntimeState.running = false;
        activeLoopId += 1;
        clearPendingPollHandles();
        if (watchdogTimer) {
          clearInterval(watchdogTimer);
          watchdogTimer = null;
        }
      };
      process.once('SIGINT', stopBot);
      process.once('SIGTERM', stopBot);
    }
  })().finally(() => {
    startInFlightPromise = null;
  });

  return startInFlightPromise;
}
