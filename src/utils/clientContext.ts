import { FailedLoginReason, UserRole } from '../types.ts';

export interface ClientContextInfo {
  browserName: string;
  osName: string;
  deviceType: 'Mobile' | 'Tablet' | 'Desktop';
  deviceInfo: string;
  timezone: string;
  locationLabel: string;
  countryCode: string;
  ipMasked: string;
}

export interface EmailProviderStatus {
  configured: boolean;
  provider: 'SMTP' | 'RESEND' | 'NONE';
  targetEmail: string;
}

export interface EmailDispatchResponse {
  ok: boolean;
  delivered: boolean;
  status: 'SENT' | 'PENDING_CONFIG' | 'FAILED';
  provider?: string;
  targetEmail: string;
  error?: string;
  smsDelivered?: boolean;
  smsStatus?: 'SENT' | 'PENDING_CONFIG' | 'FAILED';
  smsProvider?: string;
  targetPhone?: string;
  displayPhone?: string;
  smsError?: string;
  telegramDelivered?: boolean;
  telegramStatus?: 'SENT' | 'PENDING_CONFIG' | 'FAILED';
  telegramProvider?: string;
  telegramTarget?: string;
  telegramError?: string;
}

export interface SmsProviderStatus {
  configured: boolean;
  provider: 'AFROMESSAGE' | 'TWILIO' | 'NONE';
  targetPhone: string;
  displayPhone: string;
}

export interface SmsDispatchResponse {
  ok: boolean;
  delivered: boolean;
  status: 'SENT' | 'PENDING_CONFIG' | 'FAILED';
  provider?: string;
  targetPhone: string;
  displayPhone: string;
  error?: string;
}

export interface TelegramProviderStatus {
  configured: boolean;
  provider: 'TELEGRAM' | 'NONE';
  botTokenSet: boolean;
  chatIdSet: boolean;
  maskedChatId: string;
}

export interface TelegramDispatchResponse {
  ok: boolean;
  delivered: boolean;
  status: 'SENT' | 'PENDING_CONFIG' | 'FAILED';
  provider?: string;
  maskedChatId?: string;
  error?: string;
}

const CONTEXT_CACHE_KEY = 'bk_client_context_cache_v1';
const CONTEXT_CACHE_TTL_MS = 10 * 60 * 1000;

export function parseUserAgentDetails(): {
  browserName: string;
  osName: string;
  deviceType: 'Mobile' | 'Tablet' | 'Desktop';
  deviceInfo: string;
} {
  if (typeof navigator === 'undefined') {
    return {
      browserName: 'Web Browser',
      osName: 'Unknown OS',
      deviceType: 'Desktop',
      deviceInfo: 'Desktop • Web Browser'
    };
  }

  const ua = navigator.userAgent || '';

  let deviceType: 'Mobile' | 'Tablet' | 'Desktop' = 'Desktop';
  if (/iPad|Tablet|PlayBook|Silk/i.test(ua) || (/Android/i.test(ua) && !/Mobile/i.test(ua))) {
    deviceType = 'Tablet';
  } else if (/Mobi|Android|iPhone|iPod|BlackBerry|IEMobile|Opera Mini/i.test(ua)) {
    deviceType = 'Mobile';
  }

  let browserName = 'Web Browser';
  if (/EdgA|EdgiOS|Edg\//i.test(ua)) browserName = 'Microsoft Edge';
  else if (/OPR\/|Opera/i.test(ua)) browserName = 'Opera';
  else if (/SamsungBrowser/i.test(ua)) browserName = 'Samsung Internet';
  else if (/Firefox|FxiOS/i.test(ua)) browserName = 'Mozilla Firefox';
  else if (/CriOS|Chrome/i.test(ua)) browserName = 'Google Chrome';
  else if (/Safari/i.test(ua)) browserName = 'Apple Safari';

  let osName = 'Unknown OS';
  if (/Android/i.test(ua)) osName = 'Android';
  else if (/iPhone|iPad|iPod/i.test(ua)) osName = 'iOS';
  else if (/Windows NT/i.test(ua)) osName = 'Windows';
  else if (/Mac OS X|Macintosh/i.test(ua)) osName = 'macOS';
  else if (/CrOS/i.test(ua)) osName = 'ChromeOS';
  else if (/Linux/i.test(ua)) osName = 'Linux';

  const deviceInfo = `${deviceType} • ${browserName} (${osName})`;
  return { browserName, osName, deviceType, deviceInfo };
}

const TIMEZONE_CITY_MAP: Record<string, { label: string; cc: string }> = {
  'Africa/Addis_Ababa': { label: 'Addis Ababa, Ethiopia', cc: 'ET' },
  'Africa/Nairobi': { label: 'Nairobi, Kenya', cc: 'KE' },
  'Africa/Cairo': { label: 'Cairo, Egypt', cc: 'EG' },
  'Africa/Johannesburg': { label: 'Johannesburg, South Africa', cc: 'ZA' },
  'Europe/London': { label: 'London, United Kingdom', cc: 'GB' },
  'Europe/Berlin': { label: 'Berlin, Germany', cc: 'DE' },
  'Europe/Stockholm': { label: 'Stockholm, Sweden', cc: 'SE' },
  'Europe/Oslo': { label: 'Oslo, Norway', cc: 'NO' },
  'America/New_York': { label: 'Eastern US (New York)', cc: 'US' },
  'America/Chicago': { label: 'Central US (Chicago)', cc: 'US' },
  'America/Denver': { label: 'Mountain US (Denver)', cc: 'US' },
  'America/Los_Angeles': { label: 'Pacific US (Los Angeles)', cc: 'US' },
  'America/Toronto': { label: 'Toronto, Canada', cc: 'CA' },
  'Asia/Dubai': { label: 'Dubai, UAE', cc: 'AE' },
  'Asia/Riyadh': { label: 'Riyadh, Saudi Arabia', cc: 'SA' },
  'Asia/Jerusalem': { label: 'Jerusalem, Israel', cc: 'IL' },
  'Australia/Sydney': { label: 'Sydney, Australia', cc: 'AU' }
};

export function getTimezoneDetails(): { timezone: string; fallbackLabel: string; fallbackCountryCode: string } {
  let tz = 'UTC';
  try {
    tz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    tz = 'UTC';
  }
  const mapped = TIMEZONE_CITY_MAP[tz];
  if (mapped) {
    return { timezone: tz, fallbackLabel: `${mapped.label} (${tz})`, fallbackCountryCode: mapped.cc };
  }
  const cityPart = tz.includes('/') ? tz.split('/').slice(-1)[0].replace(/_/g, ' ') : tz;
  return { timezone: tz, fallbackLabel: `${cityPart} (${tz})`, fallbackCountryCode: '' };
}

let inFlightContextPromise: Promise<ClientContextInfo> | null = null;

export async function resolveClientContext(forceRefresh = false): Promise<ClientContextInfo> {
  const uaDetails = parseUserAgentDetails();
  const tzDetails = getTimezoneDetails();

  if (!forceRefresh) {
    try {
      const raw = sessionStorage.getItem(CONTEXT_CACHE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as { savedAt: number; data: ClientContextInfo };
        if (parsed && Date.now() - parsed.savedAt < CONTEXT_CACHE_TTL_MS && parsed.data) {
          return {
            ...parsed.data,
            ...uaDetails,
            timezone: tzDetails.timezone
          };
        }
      }
    } catch (_) {}
  }

  if (inFlightContextPromise && !forceRefresh) {
    return inFlightContextPromise;
  }

  inFlightContextPromise = (async () => {
    let locationLabel = tzDetails.fallbackLabel;
    let countryCode = tzDetails.fallbackCountryCode;
    let ipMasked = 'Unknown';

    try {
      const resp = await fetch('/api/session-context', {
        method: 'GET',
        signal: AbortSignal.timeout(3000)
      });
      if (resp.ok) {
        const data = (await resp.json()) as {
          ipMasked?: string;
          isPrivateIp?: boolean;
          locationLabel?: string;
          countryCode?: string;
        };
        if (data.ipMasked) ipMasked = data.ipMasked;
        if (data.locationLabel) locationLabel = data.locationLabel;
        if (data.countryCode) countryCode = data.countryCode;

        // If server sees loopback/private proxy IP (e.g. local dev), try public client-side ipwho.is lookup non-blockingly
        if (data.isPrivateIp && !data.locationLabel) {
          try {
            const pubResp = await fetch('https://ipwho.is/', {
              signal: AbortSignal.timeout(2200),
              headers: { Accept: 'application/json' }
            });
            if (pubResp.ok) {
              const pub = (await pubResp.json()) as Record<string, unknown>;
              if (pub && pub.success !== false) {
                const city = String(pub.city || '').trim();
                const region = String(pub.region || '').trim();
                const country = String(pub.country || '').trim();
                const cc = String(pub.country_code || '').trim();
                const ip = String(pub.ip || '').trim();
                const parts = [city, region && region !== city ? region : '', country].filter(Boolean);
                if (parts.length > 0) locationLabel = parts.join(', ');
                if (cc) countryCode = cc;
                if (ip && ip.includes('.')) {
                  const segs = ip.split('.');
                  if (segs.length === 4) ipMasked = `${segs[0]}.${segs[1]}.*.*`;
                }
              }
            }
          } catch (_) {
            // Fall back smoothly to timezone location label
          }
        }
      }
    } catch (_) {
      // Offline or endpoint unavailable -> keep timezone fallback
    }

    const result: ClientContextInfo = {
      ...uaDetails,
      timezone: tzDetails.timezone,
      locationLabel,
      countryCode,
      ipMasked
    };

    try {
      sessionStorage.setItem(CONTEXT_CACHE_KEY, JSON.stringify({ savedAt: Date.now(), data: result }));
    } catch (_) {}

    return result;
  })();

  try {
    return await inFlightContextPromise;
  } finally {
    inFlightContextPromise = null;
  }
}

export async function fetchAdminEmailStatus(): Promise<EmailProviderStatus> {
  try {
    const resp = await fetch('/api/security/email-status', {
      method: 'GET',
      signal: AbortSignal.timeout(4000)
    });
    if (resp.ok) {
      return (await resp.json()) as EmailProviderStatus;
    }
  } catch (_) {}
  return { configured: false, provider: 'NONE', targetEmail: 'gela.desta@gmail.com' };
}

export async function dispatchAdminSecurityEmailNotification(payload: {
  severity: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  role: UserRole;
  reason: FailedLoginReason;
  attemptedTarget: string;
  maskedKey: string;
  actorEmail?: string;
  browserName?: string;
  deviceInfo?: string;
  browserId?: string;
  locationLabel?: string;
  timestampIso: string;
  summaryAm?: string;
}): Promise<EmailDispatchResponse> {
  try {
    const resp = await fetch('/api/security/notify-admin', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      keepalive: true,
      signal: AbortSignal.timeout(20000),
      body: JSON.stringify(payload)
    });
    if (resp.ok || resp.status === 429) {
      return (await resp.json()) as EmailDispatchResponse;
    }
    return {
      ok: false,
      delivered: false,
      status: 'FAILED',
      targetEmail: 'gela.desta@gmail.com',
      telegramDelivered: false,
      telegramStatus: 'FAILED',
      error: `HTTP ${resp.status}`,
      telegramError: `HTTP ${resp.status}`
    };
  } catch (err: unknown) {
    const errMsg = err instanceof Error ? err.message : 'Network error';
    return {
      ok: false,
      delivered: false,
      status: 'FAILED',
      targetEmail: 'gela.desta@gmail.com',
      telegramDelivered: false,
      telegramStatus: 'FAILED',
      error: errMsg,
      telegramError: errMsg
    };
  }
}

export async function sendAdminTestEmail(): Promise<EmailDispatchResponse> {
  try {
    const resp = await fetch('/api/security/test-email', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(10000)
    });
    return (await resp.json()) as EmailDispatchResponse;
  } catch (err: unknown) {
    return {
      ok: false,
      delivered: false,
      status: 'FAILED',
      targetEmail: 'gela.desta@gmail.com',
      error: err instanceof Error ? err.message : 'Network error'
    };
  }
}

export async function fetchAdminSmsStatus(): Promise<SmsProviderStatus> {
  try {
    const resp = await fetch('/api/security/sms-status', {
      method: 'GET',
      signal: AbortSignal.timeout(4000)
    });
    if (resp.ok) {
      return (await resp.json()) as SmsProviderStatus;
    }
  } catch (_) {}
  return {
    configured: false,
    provider: 'NONE',
    targetPhone: '+251925701628',
    displayPhone: '0925701628'
  };
}

export async function sendAdminTestSms(): Promise<SmsDispatchResponse> {
  try {
    const resp = await fetch('/api/security/test-sms', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(10000)
    });
    return (await resp.json()) as SmsDispatchResponse;
  } catch (err: unknown) {
    return {
      ok: false,
      delivered: false,
      status: 'FAILED',
      targetPhone: '+251925701628',
      displayPhone: '0925701628',
      error: err instanceof Error ? err.message : 'Network error'
    };
  }
}

export async function fetchAdminTelegramStatus(): Promise<TelegramProviderStatus> {
  try {
    const resp = await fetch('/api/security/telegram-status', {
      method: 'GET',
      signal: AbortSignal.timeout(4000)
    });
    if (resp.ok) {
      return (await resp.json()) as TelegramProviderStatus;
    }
  } catch (_) {}
  return {
    configured: false,
    provider: 'NONE',
    botTokenSet: false,
    chatIdSet: false,
    maskedChatId: ''
  };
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

export interface TelegramStudentBotTestResponse {
  ok: boolean;
  status: TelegramStudentBotStatus;
  webhookCleared: boolean;
  pendingUpdateCount: number;
  adminTestMessageSent: boolean;
  error?: string;
}

export async function fetchTelegramStudentBotStatus(): Promise<TelegramStudentBotStatus> {
  try {
    const resp = await fetch('/api/telegram/bot-status', {
      method: 'GET',
      signal: AbortSignal.timeout(4000)
    });
    if (resp.ok) {
      return (await resp.json()) as TelegramStudentBotStatus;
    }
  } catch (_) {}
  return {
    configured: false,
    running: false,
    mode: 'NONE'
  };
}

export async function testTelegramStudentBot(): Promise<TelegramStudentBotTestResponse> {
  try {
    const resp = await fetch('/api/telegram/test-bot', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(18000)
    });
    return (await resp.json()) as TelegramStudentBotTestResponse;
  } catch (err: unknown) {
    return {
      ok: false,
      status: { configured: false, running: false, mode: 'NONE' },
      webhookCleared: false,
      pendingUpdateCount: 0,
      adminTestMessageSent: false,
      error: err instanceof Error ? err.message : 'Network error'
    };
  }
}

export async function sendAdminTestTelegram(): Promise<TelegramDispatchResponse> {
  try {
    const resp = await fetch('/api/security/test-telegram', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(10000)
    });
    return (await resp.json()) as TelegramDispatchResponse;
  } catch (err: unknown) {
    return {
      ok: false,
      delivered: false,
      status: 'FAILED',
      error: err instanceof Error ? err.message : 'Network error'
    };
  }
}

export interface SchoolEmailRecipient {
  name: string;
  email: string;
  role: 'STUDENT' | 'TEACHER';
}

export interface SchoolEmailDispatchResponse {
  ok: boolean;
  status: 'SENT' | 'PENDING_CONFIG' | 'FAILED';
  provider?: string;
  sentCount: number;
  failedCount: number;
  results?: Array<{
    email: string;
    name?: string;
    delivered: boolean;
    status: 'SENT' | 'PENDING_CONFIG' | 'FAILED';
    error?: string;
  }>;
  error?: string;
}

export async function sendSchoolEmailNotification(payload: {
  recipients: SchoolEmailRecipient[];
  subject: string;
  message: string;
  senderName?: string;
  senderRole?: string;
}): Promise<SchoolEmailDispatchResponse> {
  try {
    const resp = await fetch('/api/communications/send-email', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(15000),
      body: JSON.stringify(payload)
    });
    return (await resp.json()) as SchoolEmailDispatchResponse;
  } catch (err: unknown) {
    return {
      ok: false,
      status: 'FAILED',
      sentCount: 0,
      failedCount: payload.recipients.length,
      error: err instanceof Error ? err.message : 'Network error'
    };
  }
}

export async function sendSchoolEmailInBatches(payload: {
  recipients: SchoolEmailRecipient[];
  subject: string;
  message: string;
  senderName?: string;
  senderRole?: string;
}): Promise<SchoolEmailDispatchResponse> {
  const valid = payload.recipients.filter((r) => Boolean(r.email && r.email.trim()));
  if (valid.length === 0) {
    return {
      ok: false,
      status: 'FAILED',
      sentCount: 0,
      failedCount: 0,
      error: 'No valid recipient email addresses'
    };
  }
  if (valid.length <= 25) {
    return sendSchoolEmailNotification({ ...payload, recipients: valid });
  }

  let totalSent = 0;
  let totalFailed = 0;
  let lastError: string | undefined;
  let lastStatus: 'SENT' | 'PENDING_CONFIG' | 'FAILED' = 'SENT';
  let lastProvider: string | undefined;

  for (let i = 0; i < valid.length; i += 25) {
    const chunk = valid.slice(i, i + 25);
    const resp = await sendSchoolEmailNotification({
      ...payload,
      recipients: chunk
    });
    totalSent += resp.sentCount || 0;
    totalFailed += resp.failedCount || 0;
    if (resp.provider) lastProvider = resp.provider;
    if (resp.status === 'PENDING_CONFIG') {
      lastStatus = 'PENDING_CONFIG';
      lastError = resp.error;
      break;
    }
    if (!resp.ok && resp.error) {
      lastError = resp.error;
      if (totalSent === 0) lastStatus = 'FAILED';
    }
  }

  return {
    ok: totalSent > 0,
    status: lastStatus === 'PENDING_CONFIG' ? 'PENDING_CONFIG' : totalSent > 0 ? 'SENT' : 'FAILED',
    provider: lastProvider,
    sentCount: totalSent,
    failedCount: totalFailed,
    error: lastError
  };
}

export interface PortalAiGroundingSource {
  title: string;
  uri: string;
}

export interface PortalAiMatchedStudent {
  uid: string;
  id: string;
  name: string;
  nameEn?: string;
  program: 'Degree' | 'Diploma';
  studyMode?: 'REGULAR' | 'SELECTIVE';
  graduationStatus?: string;
  gpaStr: string;
  feeStatusLabel: string;
}

export interface PortalAiMatchedCourse {
  id: string;
  code: string;
  name: string;
  program: 'Degree' | 'Diploma';
  teacher: string;
  academicYear: string;
  semester: string;
  schedule: string;
}

export interface PortalAiMatchedTeacher {
  name: string;
  courseCount: number;
  qualification?: string;
}

export interface PortalAiSearchResult {
  ok: boolean;
  model?: string;
  answer?: string;
  webGroundingUsed?: boolean;
  sources?: PortalAiGroundingSource[];
  matchedRecords?: {
    students: PortalAiMatchedStudent[];
    courses: PortalAiMatchedCourse[];
    teachers: PortalAiMatchedTeacher[];
  };
  contextSummary?: {
    studentsTotal: number;
    coursesTotal: number;
    teachersTotal: number;
    currentYear: string;
    currentSemester: string;
    loadedAtIso: string;
  };
  error?: string;
}

export async function queryPortalAiSearch(payload: {
  query: string;
  role: 'ADMIN' | 'DEAN';
  lang: 'am' | 'en';
  includeWebGrounding?: boolean;
  history?: Array<{ role: 'user' | 'model'; text: string }>;
  localSnapshotHint?: {
    currentYear?: string;
    currentSemester?: string;
    gradePublished?: boolean;
    studentCount?: number;
    courseCount?: number;
  };
}): Promise<PortalAiSearchResult> {
  try {
    const resp = await fetch('/api/ai/search', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json'
      },
      signal: AbortSignal.timeout(40000),
      body: JSON.stringify(payload)
    });
    const rawText = await resp.text();
    const contentType = resp.headers.get('content-type') || '';
    if (!contentType.includes('application/json') && rawText.trim().startsWith('<')) {
      return {
        ok: false,
        error:
          payload.lang === 'en'
            ? `AI Search API returned an unexpected HTML page (HTTP ${resp.status}). Please refresh or ensure the backend server is running.`
            : `የAI ፍለጋ ሰርቨር መልስ (HTTP ${resp.status}) በJSON ፋንታ HTML መልሷል። እባክዎ ገጹን ያድሱ ወይም ሰርቨሩ መጀመሩን ያረጋግጡ።`
      };
    }
    try {
      return JSON.parse(rawText) as PortalAiSearchResult;
    } catch {
      return {
        ok: false,
        error: `Invalid response from AI Search endpoint (HTTP ${resp.status})`
      };
    }
  } catch (err: unknown) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Network error connecting to AI Search'
    };
  }
}



