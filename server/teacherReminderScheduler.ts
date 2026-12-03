import fs from 'node:fs';
import path from 'node:path';
import type { Course, TeacherProfile } from '../src/types.ts';
import { getCourseScheduleStatus } from '../src/utils/ethiopianCalendar.ts';
import { buildOneWeekCourseReminderEmail } from '../src/utils/courseReminderEmail.ts';

interface FirebaseAppletConfig {
  projectId: string;
  apiKey: string;
  firestoreDatabaseId?: string;
}

export interface SendServerEmailFn {
  (params: {
    to: string;
    subject: string;
    html: string;
    text: string;
    fromLabel?: string;
  }): Promise<{ delivered: boolean; status: 'SENT' | 'PENDING_CONFIG' | 'FAILED'; provider: string; error?: string }>;
}

export interface GetEmailConfigFn {
  (): { configured: boolean; provider: 'SMTP' | 'RESEND' | 'NONE'; targetEmail: string };
}

export interface DueCourseReminderItem {
  courseId: string;
  courseName: string;
  program: string;
  teacher: string;
  startDate: string;
  startDualAm: string;
  timeDualAm: string;
  daysUntilStart: number;
  status: 'SENT' | 'ALREADY_SENT' | 'NO_EMAIL' | 'PENDING_CONFIG' | 'FAILED' | 'READY';
  emailMasked?: string;
  sentAtIso?: string;
  error?: string;
}

export interface TeacherReminderRunSummary {
  checkedAtIso: string;
  emailConfigured: boolean;
  provider: string;
  totalScheduledCourses: number;
  dueThisWeekCount: number;
  sentCount: number;
  alreadyRemindedCount: number;
  missingEmailCount: number;
  pendingConfigCount: number;
  failedCount: number;
  dueCourses: DueCourseReminderItem[];
  lastError?: string;
}

let cachedFirebaseConfig: FirebaseAppletConfig | null | undefined;
const sentReceiptsMemory = new Map<string, string>();
let lastReminderSummary: TeacherReminderRunSummary | null = null;
let reminderIntervalHandle: ReturnType<typeof setInterval> | null = null;
let reminderCheckInFlight: Promise<TeacherReminderRunSummary> | null = null;

function readFirebaseConfig(): FirebaseAppletConfig | null {
  if (cachedFirebaseConfig !== undefined) return cachedFirebaseConfig;
  try {
    const cfgPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    if (!fs.existsSync(cfgPath)) {
      cachedFirebaseConfig = null;
      return null;
    }
    const parsed = JSON.parse(fs.readFileSync(cfgPath, 'utf8')) as Partial<FirebaseAppletConfig>;
    if (parsed.projectId && parsed.apiKey) {
      cachedFirebaseConfig = {
        projectId: parsed.projectId,
        apiKey: parsed.apiKey,
        firestoreDatabaseId: parsed.firestoreDatabaseId || '(default)'
      };
      return cachedFirebaseConfig;
    }
  } catch {
    // non-fatal
  }
  cachedFirebaseConfig = null;
  return null;
}

function escapeHtml(raw: unknown): string {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function maskEmailAddress(email: string): string {
  const trimmed = String(email || '').trim();
  const at = trimmed.indexOf('@');
  if (at <= 1) return '***';
  const local = trimmed.slice(0, at);
  const domain = trimmed.slice(at);
  return `${local.slice(0, 2)}***${domain}`;
}

function isValidEmail(email: string): boolean {
  const trimmed = String(email || '').trim();
  if (trimmed.length < 5 || trimmed.length > 160 || /[\r\n]/.test(trimmed)) return false;
  return /^[^\s@<>()[\]\\,;:\s@"]+@(?:[a-zA-Z0-9-]+\.)+[a-zA-Z]{2,}$/.test(trimmed);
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
): Promise<{ ok: boolean; status: number; data: Record<string, unknown> | null; error?: string }> {
  const dbId = cfg.firestoreDatabaseId || '(default)';
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(cfg.projectId)}/databases/${encodeURIComponent(dbId)}/documents/${encodeURIComponent(collectionName)}/${encodeURIComponent(docId)}?key=${encodeURIComponent(cfg.apiKey)}`;
  try {
    const resp = await fetch(url, {
      signal: AbortSignal.timeout(12_000),
      headers: { Accept: 'application/json' }
    });
    if (resp.status === 404) {
      return { ok: true, status: 404, data: null };
    }
    if (!resp.ok) {
      return { ok: false, status: resp.status, data: null, error: `Firestore ${collectionName}/${docId} HTTP ${resp.status}` };
    }
    const json = (await resp.json()) as { fields?: Record<string, unknown> };
    return { ok: true, status: resp.status, data: decodeFirestoreFields(json.fields) };
  } catch (err: unknown) {
    return {
      ok: false,
      status: 0,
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
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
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

async function persistReminderReceiptsToFirestore(
  cfg: FirebaseAppletConfig,
  receipts: Record<string, string>
): Promise<void> {
  const dbId = cfg.firestoreDatabaseId || '(default)';
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(cfg.projectId)}/databases/${encodeURIComponent(dbId)}/documents/_system_settings/teacher_course_reminders?key=${encodeURIComponent(cfg.apiKey)}`;
  const mapFields: Record<string, { stringValue: string }> = {};
  const entries = Object.entries(receipts).slice(-500);
  for (const [k, v] of entries) {
    mapFields[k] = { stringValue: String(v).slice(0, 64) };
  }
  try {
    await fetch(url, {
      method: 'PATCH',
      signal: AbortSignal.timeout(10_000),
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fields: {
          sentReceipts: { mapValue: { fields: mapFields } },
          updatedAtIso: { stringValue: new Date().toISOString() }
        }
      })
    });
  } catch {
    // Non-fatal; in-memory receipts prevent duplicate dispatches during process lifetime
  }
}

function makeReminderReceiptKey(courseId: string, startDate: string): string {
  return `${String(courseId || '').trim()}::${String(startDate || '').trim()}`;
}

export function normalizeTeacherLookupKey(name: string): string {
  return String(name || '')
    .trim()
    .toLowerCase()
    .replace(/^(መ\/ር|ፓ\/ር|ወ\/ሮ|ወ\/ሪት|አቶ|ዶ\/ር|memhir|pastor|teacher|dr\.?|mr\.?|mrs\.?)\s+/i, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function findTeacherEmailFromProfiles(teacherName: string, profiles: TeacherProfile[]): string {
  const clean = (teacherName || '').trim();
  if (!clean || clean.includes('—')) return '';
  const exact = profiles.find((p) => (p.teacherName || '').trim() === clean && isValidEmail(p.email || ''));
  if (exact?.email) return exact.email.trim();
  const normalizedTarget = normalizeTeacherLookupKey(clean);
  if (!normalizedTarget) return '';
  const relaxed = profiles.find(
    (p) => normalizeTeacherLookupKey(p.teacherName || '') === normalizedTarget && isValidEmail(p.email || '')
  );
  return relaxed?.email ? relaxed.email.trim() : '';
}

export async function runOneWeekTeacherReminderCheck(params: {
  sendServerEmail: SendServerEmailFn;
  getEmailProviderConfig: GetEmailConfigFn;
  dryRun?: boolean;
  now?: Date;
}): Promise<TeacherReminderRunSummary> {
  if (reminderCheckInFlight && !params.dryRun) {
    return reminderCheckInFlight;
  }

  const execute = async (): Promise<TeacherReminderRunSummary> => {
    const now = params.now || new Date();
    const checkedAtIso = now.toISOString();
    const emailCfg = params.getEmailProviderConfig();
    const cfg = readFirebaseConfig();

    if (!cfg) {
      const summary: TeacherReminderRunSummary = {
        checkedAtIso,
        emailConfigured: emailCfg.configured,
        provider: emailCfg.provider,
        totalScheduledCourses: 0,
        dueThisWeekCount: 0,
        sentCount: 0,
        alreadyRemindedCount: 0,
        missingEmailCount: 0,
        pendingConfigCount: 0,
        failedCount: 0,
        dueCourses: [],
        lastError: 'firebase-applet-config.json not found'
      };
      lastReminderSummary = summary;
      return summary;
    }

    const [coursesRes, metaRes, profilesRes, receiptsRes] = await Promise.all([
      fetchFirestoreDocument(cfg, 'system_state', 'courses'),
      fetchFirestoreDocument(cfg, 'system_state', 'meta'),
      listFirestoreCollection(cfg, 'teacher_profiles', 200),
      fetchFirestoreDocument(cfg, '_system_settings', 'teacher_course_reminders')
    ]);

    const courses = Array.isArray(coursesRes.data?.list) ? (coursesRes.data.list as Course[]) : [];
    const fallbackYear = typeof metaRes.data?.currentYear === 'string' && metaRes.data.currentYear ? metaRes.data.currentYear : '2019';
    const fallbackSemester = typeof metaRes.data?.currentSemester === 'string' && metaRes.data.currentSemester ? metaRes.data.currentSemester : '1';
    const profiles = (profilesRes.items as unknown as TeacherProfile[]) || [];

    const persistedReceipts: Record<string, string> = {};
    const remoteMap = receiptsRes.data?.sentReceipts;
    if (remoteMap && typeof remoteMap === 'object') {
      for (const [k, v] of Object.entries(remoteMap as Record<string, unknown>)) {
        if (typeof v === 'string' && v) {
          persistedReceipts[k] = v;
          sentReceiptsMemory.set(k, v);
        }
      }
    }
    sentReceiptsMemory.forEach((v, k) => {
      if (!persistedReceipts[k]) persistedReceipts[k] = v;
    });

    const scheduledCourses = courses.filter((c) => Boolean(c && c.startDate));
    const dueCourses: DueCourseReminderItem[] = [];

    let sentCount = 0;
    let alreadyRemindedCount = 0;
    let missingEmailCount = 0;
    let pendingConfigCount = 0;
    let failedCount = 0;
    let receiptsMutated = false;

    for (const course of scheduledCourses) {
      if (!course.teacher || course.teacher.includes('—') || !course.startDate) continue;

      const status = getCourseScheduleStatus(course, now, 'Africa/Addis_Ababa');
      if (!status.isOneWeekWindow || status.daysUntilStart === null) continue;

      const receiptKey = makeReminderReceiptKey(course.id, course.startDate);
      const alreadySentIso =
        persistedReceipts[receiptKey] ||
        (course.oneWeekReminderForDate === course.startDate && course.oneWeekReminderSentAt
          ? course.oneWeekReminderSentAt
          : '');

      const email = findTeacherEmailFromProfiles(course.teacher, profiles);

      if (alreadySentIso) {
        alreadyRemindedCount += 1;
        dueCourses.push({
          courseId: course.id,
          courseName: course.name,
          program: course.program,
          teacher: course.teacher,
          startDate: course.startDate,
          startDualAm: status.startDualAm,
          timeDualAm: status.timeDualAm,
          daysUntilStart: status.daysUntilStart,
          status: 'ALREADY_SENT',
          emailMasked: email ? maskEmailAddress(email) : undefined,
          sentAtIso: alreadySentIso
        });
        continue;
      }

      if (!email) {
        missingEmailCount += 1;
        dueCourses.push({
          courseId: course.id,
          courseName: course.name,
          program: course.program,
          teacher: course.teacher,
          startDate: course.startDate,
          startDualAm: status.startDualAm,
          timeDualAm: status.timeDualAm,
          daysUntilStart: status.daysUntilStart,
          status: 'NO_EMAIL'
        });
        continue;
      }

      if (params.dryRun) {
        dueCourses.push({
          courseId: course.id,
          courseName: course.name,
          program: course.program,
          teacher: course.teacher,
          startDate: course.startDate,
          startDualAm: status.startDualAm,
          timeDualAm: status.timeDualAm,
          daysUntilStart: status.daysUntilStart,
          status: emailCfg.configured ? 'READY' : 'PENDING_CONFIG',
          emailMasked: maskEmailAddress(email)
        });
        if (!emailCfg.configured) pendingConfigCount += 1;
        continue;
      }

      if (!emailCfg.configured) {
        pendingConfigCount += 1;
        dueCourses.push({
          courseId: course.id,
          courseName: course.name,
          program: course.program,
          teacher: course.teacher,
          startDate: course.startDate,
          startDualAm: status.startDualAm,
          timeDualAm: status.timeDualAm,
          daysUntilStart: status.daysUntilStart,
          status: 'PENDING_CONFIG',
          emailMasked: maskEmailAddress(email)
        });
        continue;
      }

      const payload = buildOneWeekCourseReminderEmail({
        teacherName: course.teacher,
        course,
        daysUntilStart: status.daysUntilStart,
        now,
        fallbackYear,
        fallbackSemester
      });

      const htmlBody = `
        <div style="font-family: Arial, sans-serif; max-width: 620px; margin: 0 auto; border: 1px solid #cbd5e1; border-radius: 14px; overflow: hidden;">
          <div style="background: #064e3b; color: #fff; padding: 16px 20px;">
            <h2 style="margin: 0; font-size: 16px; color: #fde68a;">⏰ የትምህርት ክፍለ ጊዜ ቅድመ ማስታወሻ</h2>
            <p style="margin: 4px 0 0; font-size: 12px; color: #d1fae5;">Birbir City Kale Heywet Church Bible Training School</p>
          </div>
          <div style="padding: 20px; background: #ffffff; color: #0f172a; font-size: 14px; line-height: 1.65;">
            <div style="background: #fffbeb; border-left: 4px solid #d97706; padding: 14px 16px; border-radius: 8px; margin-bottom: 14px;">
              ${escapeHtml(payload.text).replace(/\n/g, '<br/>')}
            </div>
          </div>
        </div>
      `;

      const sendRes = await params.sendServerEmail({
        to: email,
        subject: payload.subject,
        text: payload.text,
        html: htmlBody,
        fromLabel: 'Birbir City KHC Bible School'
      });

      if (sendRes.delivered) {
        const sentAtIso = new Date().toISOString();
        sentReceiptsMemory.set(receiptKey, sentAtIso);
        persistedReceipts[receiptKey] = sentAtIso;
        receiptsMutated = true;
        sentCount += 1;
        dueCourses.push({
          courseId: course.id,
          courseName: course.name,
          program: course.program,
          teacher: course.teacher,
          startDate: course.startDate,
          startDualAm: status.startDualAm,
          timeDualAm: status.timeDualAm,
          daysUntilStart: status.daysUntilStart,
          status: 'SENT',
          emailMasked: maskEmailAddress(email),
          sentAtIso
        });
      } else if (sendRes.status === 'PENDING_CONFIG') {
        pendingConfigCount += 1;
        dueCourses.push({
          courseId: course.id,
          courseName: course.name,
          program: course.program,
          teacher: course.teacher,
          startDate: course.startDate,
          startDualAm: status.startDualAm,
          timeDualAm: status.timeDualAm,
          daysUntilStart: status.daysUntilStart,
          status: 'PENDING_CONFIG',
          emailMasked: maskEmailAddress(email)
        });
      } else {
        failedCount += 1;
        dueCourses.push({
          courseId: course.id,
          courseName: course.name,
          program: course.program,
          teacher: course.teacher,
          startDate: course.startDate,
          startDualAm: status.startDualAm,
          timeDualAm: status.timeDualAm,
          daysUntilStart: status.daysUntilStart,
          status: 'FAILED',
          emailMasked: maskEmailAddress(email),
          error: sendRes.error
        });
      }
    }

    if (receiptsMutated) {
      await persistReminderReceiptsToFirestore(cfg, persistedReceipts);
    }

    const errors = [coursesRes.error, metaRes.error, profilesRes.error].filter(Boolean);
    const summary: TeacherReminderRunSummary = {
      checkedAtIso,
      emailConfigured: emailCfg.configured,
      provider: emailCfg.provider,
      totalScheduledCourses: scheduledCourses.length,
      dueThisWeekCount: dueCourses.length,
      sentCount,
      alreadyRemindedCount,
      missingEmailCount,
      pendingConfigCount,
      failedCount,
      dueCourses,
      ...(errors.length > 0 ? { lastError: errors.join('; ').slice(0, 220) } : {})
    };

    lastReminderSummary = summary;
    return summary;
  };

  if (params.dryRun) {
    return execute();
  }

  reminderCheckInFlight = execute().finally(() => {
    reminderCheckInFlight = null;
  });
  return reminderCheckInFlight;
}

export function getLastTeacherReminderSummary(): TeacherReminderRunSummary | null {
  return lastReminderSummary;
}

export function startTeacherReminderScheduler(params: {
  sendServerEmail: SendServerEmailFn;
  getEmailProviderConfig: GetEmailConfigFn;
}): void {
  if (reminderIntervalHandle) return;

  const triggerCheck = () => {
    void runOneWeekTeacherReminderCheck({
      sendServerEmail: params.sendServerEmail,
      getEmailProviderConfig: params.getEmailProviderConfig,
      dryRun: false
    })
      .then((summary) => {
        if (summary.sentCount > 0) {
          console.log(
            `[1-Week Teacher Reminder] Dispatched ${summary.sentCount} automatic course reminder email(s).`
          );
        }
      })
      .catch((err) => {
        console.warn('[1-Week Teacher Reminder] Scheduler check warning:', err);
      });
  };

  setTimeout(triggerCheck, 8_000);
  reminderIntervalHandle = setInterval(triggerCheck, 30 * 60 * 1000);
}
