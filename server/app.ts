import express from 'express';
import type { NextFunction, Request, Response } from 'express';
import crypto from 'node:crypto';
import net from 'node:net';
import nodemailer from 'nodemailer';
import dotenv from 'dotenv';
import {
  diagnoseAndTestTelegramStudentBot,
  ensureTelegramStudentBotRunning,
  ensureTelegramWebhookRegistered,
  getTelegramStudentBotStatus,
  getTelegramWebhookSecretToken,
  handleTelegramUpdate,
  isServerlessRuntime
} from './telegramStudentBot.ts';
import { runOneWeekTeacherReminderCheck } from './teacherReminderScheduler.ts';
import { processStudentExamSubmission } from './examGradingService.ts';
import {
  AI_SEARCH_MODEL,
  resolveServerGeminiApiKey,
  runPortalAiSearch,
  type PortalAiHistoryTurn,
  type PortalAiLocalHint,
  type PortalAiRole
} from './aiSearchService.ts';

dotenv.config();

const DEFAULT_ADMIN_ALERT_EMAIL = (process.env.ADMIN_ALERT_EMAIL || 'gela.desta@gmail.com').trim();

function normalizeEthiopianPhone(raw: string): { e164: string; display: string } {
  const cleaned = String(raw || '').replace(/[\s\-().]/g, '');
  if (/^0[79]\d{8}$/.test(cleaned)) {
    return { e164: `+251${cleaned.slice(1)}`, display: cleaned };
  }
  if (/^\+251[79]\d{8}$/.test(cleaned)) {
    return { e164: cleaned, display: `0${cleaned.slice(4)}` };
  }
  if (/^251[79]\d{8}$/.test(cleaned)) {
    return { e164: `+${cleaned}`, display: `0${cleaned.slice(3)}` };
  }
  return { e164: '+251925701628', display: '0925701628' };
}

const ADMIN_ALERT_PHONE = normalizeEthiopianPhone(process.env.ADMIN_ALERT_PHONE || '0925701628');

export const app = express();
app.set('trust proxy', true);

// Stream-safe JSON parser guard: @vercel/node pre-parses application/json bodies and marks
// req.readableEnded = true; calling express.json() unconditionally on an ended stream can hang.
const jsonBodyParser = express.json({ limit: '64kb' });
app.use((req: Request, res: Response, next: NextFunction) => {
  if (req.readableEnded || (req as unknown as { _body?: boolean })._body) {
    next();
    return;
  }
  jsonBodyParser(req, res, next);
});

// Simple in-memory rate limiting for outbound email, SMS, and Telegram alerts
const emailDispatchTimestamps: number[] = [];
const perIpHits = new Map<string, { count: number; resetAt: number }>();

const smsDispatchTimestamps: number[] = [];
const perIpSmsHits = new Map<string, { count: number; resetAt: number }>();

const telegramDispatchTimestamps: number[] = [];
const perIpTelegramHits = new Map<string, { count: number; resetAt: number }>();

const perIpTestHits = new Map<string, { count: number; resetAt: number }>();

function checkTestRateLimit(ipKey: string, channel: 'email' | 'sms' | 'telegram'): boolean {
  const now = Date.now();
  const key = `${channel}:${ipKey}`;
  const entry = perIpTestHits.get(key);
  if (!entry || now > entry.resetAt) {
    perIpTestHits.set(key, { count: 1, resetAt: now + 5 * 60 * 1000 });
    return true;
  }
  if (entry.count >= 12) return false;
  entry.count += 1;
  return true;
}

function checkEmailRateLimit(ipKey: string): boolean {
  const now = Date.now();
  while (emailDispatchTimestamps.length > 0 && now - emailDispatchTimestamps[0] > 5 * 60 * 1000) {
    emailDispatchTimestamps.shift();
  }
  if (emailDispatchTimestamps.length >= 80) {
    return false;
  }

  const entry = perIpHits.get(ipKey);
  if (!entry || now > entry.resetAt) {
    perIpHits.set(ipKey, { count: 1, resetAt: now + 5 * 60 * 1000 });
  } else {
    if (entry.count >= 30) return false;
    entry.count += 1;
  }

  emailDispatchTimestamps.push(now);
  return true;
}

function checkSmsRateLimit(ipKey: string): boolean {
  const now = Date.now();
  while (smsDispatchTimestamps.length > 0 && now - smsDispatchTimestamps[0] > 5 * 60 * 1000) {
    smsDispatchTimestamps.shift();
  }
  if (smsDispatchTimestamps.length >= 40) {
    return false;
  }

  const entry = perIpSmsHits.get(ipKey);
  if (!entry || now > entry.resetAt) {
    perIpSmsHits.set(ipKey, { count: 1, resetAt: now + 5 * 60 * 1000 });
  } else {
    if (entry.count >= 20) return false;
    entry.count += 1;
  }

  smsDispatchTimestamps.push(now);
  return true;
}

function checkTelegramRateLimit(ipKey: string): boolean {
  const now = Date.now();
  while (telegramDispatchTimestamps.length > 0 && now - telegramDispatchTimestamps[0] > 5 * 60 * 1000) {
    telegramDispatchTimestamps.shift();
  }
  if (telegramDispatchTimestamps.length >= 100) {
    return false;
  }

  const entry = perIpTelegramHits.get(ipKey);
  if (!entry || now > entry.resetAt) {
    perIpTelegramHits.set(ipKey, { count: 1, resetAt: now + 5 * 60 * 1000 });
  } else {
    if (entry.count >= 35) return false;
    entry.count += 1;
  }

  telegramDispatchTimestamps.push(now);
  return true;
}

const commsEmailTimestamps: number[] = [];
const perIpCommsHits = new Map<string, { count: number; resetAt: number }>();

function checkCommsRateLimit(ipKey: string): boolean {
  const now = Date.now();
  while (commsEmailTimestamps.length > 0 && now - commsEmailTimestamps[0] > 5 * 60 * 1000) {
    commsEmailTimestamps.shift();
  }
  if (commsEmailTimestamps.length >= 60) {
    return false;
  }

  const entry = perIpCommsHits.get(ipKey);
  if (!entry || now > entry.resetAt) {
    perIpCommsHits.set(ipKey, { count: 1, resetAt: now + 5 * 60 * 1000 });
  } else {
    if (entry.count >= 25) return false;
    entry.count += 1;
  }

  commsEmailTimestamps.push(now);
  return true;
}

const perIpAiSearchHits = new Map<string, { count: number; resetAt: number }>();

function checkAiSearchRateLimit(ipKey: string): boolean {
  const now = Date.now();
  const entry = perIpAiSearchHits.get(ipKey);
  if (!entry || now > entry.resetAt) {
    perIpAiSearchHits.set(ipKey, { count: 1, resetAt: now + 5 * 60 * 1000 });
    return true;
  }
  if (entry.count >= 35) return false;
  entry.count += 1;
  return true;
}

function isValidEmailAddress(raw: unknown): raw is string {
  if (typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  if (trimmed.length < 5 || trimmed.length > 160) return false;
  if (/[\r\n]/.test(trimmed)) return false;
  return /^[^\s@<>()[\]\\,;:\s@"]+@(?:[a-zA-Z0-9-]+\.)+[a-zA-Z]{2,}$/.test(trimmed);
}

function escapeHtml(raw: unknown): string {
  const str = String(raw ?? '');
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function extractClientIp(req: Request): string {
  const xff = req.headers['x-forwarded-for'];
  const rawCandidate = Array.isArray(xff)
    ? xff[0]
    : typeof xff === 'string'
    ? xff.split(',')[0]
    : req.socket?.remoteAddress || (req.socket ? req.ip : '') || '';

  let ip = String(rawCandidate || '').trim();
  if (ip.startsWith('::ffff:')) {
    ip = ip.slice(7);
  }
  if (/^\d{1,3}(\.\d{1,3}){3}:\d+$/.test(ip)) {
    ip = ip.split(':')[0];
  }
  return ip;
}

function isPrivateOrLocalIp(ip: string): boolean {
  if (!ip) return true;
  if (net.isIP(ip) === 0) return true;
  if (ip === '::1' || ip === '::') return true;
  if (ip.toLowerCase().startsWith('fc') || ip.toLowerCase().startsWith('fd') || ip.toLowerCase().startsWith('fe80:')) {
    return true;
  }
  const parts = ip.split('.').map(Number);
  if (parts.length === 4 && parts.every((n) => Number.isInteger(n) && n >= 0 && n <= 255)) {
    const [a, b] = parts;
    if (a === 127 || a === 10 || a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
  }
  return false;
}

function maskIpAddress(ip: string): string {
  if (!ip) return 'Unknown';
  if (ip.includes('.')) {
    const p = ip.split('.');
    if (p.length === 4) return `${p[0]}.${p[1]}.*.*`;
  }
  if (ip.includes(':')) {
    const p = ip.split(':').filter(Boolean);
    return p.length >= 2 ? `${p[0]}:${p[1]}:*:*` : 'IPv6';
  }
  return 'Unknown';
}

interface GeoCacheEntry {
  city: string;
  region: string;
  country: string;
  countryCode: string;
  isp: string;
  locationLabel: string;
  expiresAt: number;
}

const geoCache = new Map<string, GeoCacheEntry>();

async function lookupPublicIpGeo(ip: string): Promise<GeoCacheEntry | null> {
  if (isPrivateOrLocalIp(ip)) return null;

  const cached = geoCache.get(ip);
  if (cached && cached.expiresAt > Date.now()) {
    return cached;
  }

  try {
    const response = await fetch(`https://ipwho.is/${encodeURIComponent(ip)}`, {
      signal: AbortSignal.timeout(2500),
      headers: { Accept: 'application/json' }
    });
    if (!response.ok) return null;
    const data = (await response.json()) as Record<string, unknown>;
    if (data && data.success !== false) {
      const city = String(data.city || '').trim();
      const region = String(data.region || '').trim();
      const country = String(data.country || '').trim();
      const countryCode = String(data.country_code || '').trim();
      const conn = (data.connection as Record<string, unknown> | undefined) || {};
      const isp = String(conn.isp || conn.org || '').trim();

      const parts = [city, region && region !== city ? region : '', country].filter(Boolean);
      const locationLabel = parts.join(', ') || country || 'Unknown Location';

      const entry: GeoCacheEntry = {
        city,
        region,
        country,
        countryCode,
        isp,
        locationLabel,
        expiresAt: Date.now() + 15 * 60 * 1000
      };
      if (geoCache.size > 400) {
        const firstKey = geoCache.keys().next().value;
        if (firstKey) geoCache.delete(firstKey);
      }
      geoCache.set(ip, entry);
      return entry;
    }
  } catch {
    // Non-fatal fallback
  }
  return null;
}

export function getEmailProviderConfig(): {
  configured: boolean;
  provider: 'SMTP' | 'RESEND' | 'NONE';
  targetEmail: string;
} {
  const smtpUser = (process.env.SMTP_USER || '').trim();
  const smtpPass = (process.env.SMTP_PASS || '').trim();
  const resendKey = (process.env.RESEND_API_KEY || '').trim();

  if (smtpUser && smtpPass) {
    return { configured: true, provider: 'SMTP', targetEmail: DEFAULT_ADMIN_ALERT_EMAIL };
  }
  if (resendKey) {
    return { configured: true, provider: 'RESEND', targetEmail: DEFAULT_ADMIN_ALERT_EMAIL };
  }
  return { configured: false, provider: 'NONE', targetEmail: DEFAULT_ADMIN_ALERT_EMAIL };
}

export async function sendServerEmail(params: {
  to: string;
  subject: string;
  html: string;
  text: string;
  fromLabel?: string;
}): Promise<{ delivered: boolean; status: 'SENT' | 'PENDING_CONFIG' | 'FAILED'; provider: string; error?: string }> {
  const smtpUser = (process.env.SMTP_USER || '').trim();
  const smtpPass = (process.env.SMTP_PASS || '').trim();
  const smtpHost = (process.env.SMTP_HOST || '').trim();
  const smtpPort = Number(process.env.SMTP_PORT || 465);
  const defaultLabel = params.fromLabel || 'Birbir Bible School';
  const smtpFrom = (process.env.SMTP_FROM || (smtpUser ? `${defaultLabel} <${smtpUser}>` : `${defaultLabel} <${DEFAULT_ADMIN_ALERT_EMAIL}>`)).trim();
  const resendKey = (process.env.RESEND_API_KEY || '').trim();
  const safeSubject = String(params.subject || '').replace(/[\r\n]+/g, ' ').trim().slice(0, 180);

  let smtpErrorMsg: string | undefined;

  if (smtpUser && smtpPass) {
    try {
      const transporter = smtpHost
        ? nodemailer.createTransport({
            host: smtpHost,
            port: Number.isFinite(smtpPort) ? smtpPort : 465,
            secure: smtpPort === 465,
            auth: { user: smtpUser, pass: smtpPass },
            connectionTimeout: 6000,
            greetingTimeout: 6000,
            socketTimeout: 8000
          })
        : nodemailer.createTransport({
            service: 'gmail',
            auth: { user: smtpUser, pass: smtpPass },
            connectionTimeout: 6000,
            greetingTimeout: 6000,
            socketTimeout: 8000
          });

      await transporter.sendMail({
        from: smtpFrom,
        to: params.to,
        subject: safeSubject,
        text: params.text,
        html: params.html
      });
      return { delivered: true, status: 'SENT', provider: 'SMTP' };
    } catch (err: unknown) {
      smtpErrorMsg = err instanceof Error ? err.message : 'SMTP delivery failed';
      if (!resendKey) {
        return { delivered: false, status: 'FAILED', provider: 'SMTP', error: smtpErrorMsg };
      }
    }
  }

  if (resendKey) {
    try {
      const fromHeader = (process.env.SMTP_FROM || `${defaultLabel} <onboarding@resend.dev>`).trim();
      const resp = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        signal: AbortSignal.timeout(6000),
        headers: {
          Authorization: `Bearer ${resendKey}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          from: fromHeader,
          to: [params.to],
          subject: safeSubject,
          html: params.html,
          text: params.text
        })
      });
      if (!resp.ok) {
        const errBody = await resp.text().catch(() => '');
        const resendErr = `HTTP ${resp.status} ${errBody.slice(0, 120)}`;
        return {
          delivered: false,
          status: 'FAILED',
          provider: smtpErrorMsg ? 'SMTP+RESEND' : 'RESEND',
          error: smtpErrorMsg ? `${smtpErrorMsg}; Resend: ${resendErr}` : resendErr
        };
      }
      return { delivered: true, status: 'SENT', provider: 'RESEND' };
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Resend delivery failed';
      return {
        delivered: false,
        status: 'FAILED',
        provider: smtpErrorMsg ? 'SMTP+RESEND' : 'RESEND',
        error: smtpErrorMsg ? `${smtpErrorMsg}; Resend: ${msg}` : msg
      };
    }
  }

  return { delivered: false, status: 'PENDING_CONFIG', provider: 'NONE' };
}

async function dispatchAdminWarningEmail(params: {
  subject: string;
  html: string;
  text: string;
}): Promise<{ delivered: boolean; status: 'SENT' | 'PENDING_CONFIG' | 'FAILED'; provider: string; error?: string }> {
  return sendServerEmail({
    to: DEFAULT_ADMIN_ALERT_EMAIL,
    subject: params.subject,
    html: params.html,
    text: params.text,
    fromLabel: 'Birbir Bible School Security'
  });
}

function sanitizeSecret(raw: string | undefined): string {
  return String(raw || '')
    .trim()
    .replace(/^['"]+|['"]+$/g, '')
    .trim();
}

function isRealSecret(raw: string | undefined): boolean {
  const val = sanitizeSecret(raw);
  if (!val) return false;
  if (/^(dummy_|MY_|YOUR_|test_|placeholder_|sample_|example_|changeme)/i.test(val)) return false;
  if (/^0+$/.test(val) || /^0{8}-0{4}-0{4}-0{4}-0{12}$/.test(val)) return false;
  if (/^AC0{32}$/i.test(val) || val === '+10000000000') return false;
  return true;
}

function getSmsProviderConfig(): {
  configured: boolean;
  provider: 'AFROMESSAGE' | 'TWILIO' | 'NONE';
  targetPhone: string;
  displayPhone: string;
} {
  const afroToken = sanitizeSecret(process.env.AFROMESSAGE_TOKEN).replace(/^Bearer\s+/i, '').trim();
  const twilioSid = sanitizeSecret(process.env.TWILIO_ACCOUNT_SID);
  const twilioAuth = sanitizeSecret(process.env.TWILIO_AUTH_TOKEN);
  const twilioFrom = sanitizeSecret(process.env.TWILIO_FROM_NUMBER);

  if (isRealSecret(afroToken)) {
    return {
      configured: true,
      provider: 'AFROMESSAGE',
      targetPhone: ADMIN_ALERT_PHONE.e164,
      displayPhone: ADMIN_ALERT_PHONE.display
    };
  }
  if (isRealSecret(twilioSid) && isRealSecret(twilioAuth) && isRealSecret(twilioFrom)) {
    return {
      configured: true,
      provider: 'TWILIO',
      targetPhone: ADMIN_ALERT_PHONE.e164,
      displayPhone: ADMIN_ALERT_PHONE.display
    };
  }
  return {
    configured: false,
    provider: 'NONE',
    targetPhone: ADMIN_ALERT_PHONE.e164,
    displayPhone: ADMIN_ALERT_PHONE.display
  };
}

async function dispatchAdminWarningSms(params: {
  text: string;
}): Promise<{ delivered: boolean; status: 'SENT' | 'PENDING_CONFIG' | 'FAILED'; provider: string; error?: string }> {
  const safeMessage = String(params.text || '').trim().slice(0, 320);
  const afroToken = sanitizeSecret(process.env.AFROMESSAGE_TOKEN).replace(/^Bearer\s+/i, '').trim();
  const afroSender = sanitizeSecret(process.env.AFROMESSAGE_SENDER);
  const afroIdentifierId = sanitizeSecret(process.env.AFROMESSAGE_IDENTIFIER_ID);

  const twilioSid = sanitizeSecret(process.env.TWILIO_ACCOUNT_SID);
  const twilioAuth = sanitizeSecret(process.env.TWILIO_AUTH_TOKEN);
  const twilioFrom = sanitizeSecret(process.env.TWILIO_FROM_NUMBER);
  const hasTwilio = isRealSecret(twilioSid) && isRealSecret(twilioAuth) && isRealSecret(twilioFrom);

  let afroFailure: { delivered: false; status: 'FAILED'; provider: 'AFROMESSAGE'; error: string } | null = null;

  if (isRealSecret(afroToken)) {
    try {
      const payload: Record<string, string> = {
        to: ADMIN_ALERT_PHONE.e164,
        message: safeMessage
      };
      if (isRealSecret(afroSender)) payload.sender = afroSender;
      if (isRealSecret(afroIdentifierId)) payload.from = afroIdentifierId;

      const resp = await fetch('https://api.afromessage.com/api/send', {
        method: 'POST',
        signal: AbortSignal.timeout(3000),
        headers: {
          Authorization: `Bearer ${afroToken}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(payload)
      });
      const json = (await resp.json().catch(() => null)) as Record<string, unknown> | null;
      if (!resp.ok || json?.acknowledge === 'error') {
        const apiDetails =
          json && typeof json.response === 'object' && json.response
            ? JSON.stringify(json.response).slice(0, 120)
            : '';
        const errMsg =
          resp.status === 401 || resp.status === 403
            ? `AfroMessage HTTP ${resp.status} (Invalid AFROMESSAGE_TOKEN)`
            : `AfroMessage ${apiDetails || `HTTP ${resp.status}`}`;
        afroFailure = { delivered: false, status: 'FAILED', provider: 'AFROMESSAGE', error: errMsg };
      } else {
        return { delivered: true, status: 'SENT', provider: 'AFROMESSAGE' };
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'AfroMessage delivery failed';
      afroFailure = { delivered: false, status: 'FAILED', provider: 'AFROMESSAGE', error: msg };
    }
  }

  if (hasTwilio) {
    try {
      const authHeader = Buffer.from(`${twilioSid}:${twilioAuth}`).toString('base64');
      const formBody = new URLSearchParams({
        To: ADMIN_ALERT_PHONE.e164,
        From: twilioFrom,
        Body: safeMessage
      });
      const resp = await fetch(
        `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(twilioSid)}/Messages.json`,
        {
          method: 'POST',
          signal: AbortSignal.timeout(3000),
          headers: {
            Authorization: `Basic ${authHeader}`,
            'Content-Type': 'application/x-www-form-urlencoded'
          },
          body: formBody.toString()
        }
      );
      if (!resp.ok) {
        const errText = await resp.text().catch(() => '');
        const twilioErr =
          resp.status === 401
            ? 'Twilio HTTP 401 (Invalid TWILIO_ACCOUNT_SID/TWILIO_AUTH_TOKEN)'
            : `Twilio HTTP ${resp.status} ${errText.slice(0, 100)}`;
        return {
          delivered: false,
          status: 'FAILED',
          provider: afroFailure ? 'AFROMESSAGE+TWILIO' : 'TWILIO',
          error: afroFailure ? `${afroFailure.error}; ${twilioErr}` : twilioErr
        };
      }
      return { delivered: true, status: 'SENT', provider: 'TWILIO' };
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Twilio delivery failed';
      return {
        delivered: false,
        status: 'FAILED',
        provider: afroFailure ? 'AFROMESSAGE+TWILIO' : 'TWILIO',
        error: afroFailure ? `${afroFailure.error}; Twilio ${msg}` : msg
      };
    }
  }

  if (afroFailure) {
    return afroFailure;
  }

  return { delivered: false, status: 'PENDING_CONFIG', provider: 'NONE' };
}

function getTelegramCredentials(): { botToken: string; chatId: string; maskedChatId: string } {
  const rawToken = sanitizeSecret(process.env.TELEGRAM_BOT_TOKEN).replace(/^bot(?=\d+:)/i, '').trim();
  const rawChatId = sanitizeSecret(process.env.TELEGRAM_CHAT_ID);
  const botToken = isRealSecret(rawToken) ? rawToken : '';
  const chatId = isRealSecret(rawChatId) ? rawChatId : '';
  const maskedChatId = chatId
    ? chatId.length > 4
      ? `***${chatId.slice(-4)}`
      : 'Configured'
    : '';
  return { botToken, chatId, maskedChatId };
}

export function getStudentBotToken(): string {
  const rawStudentToken = sanitizeSecret(process.env.STUDENT_TELEGRAM_BOT_TOKEN || process.env.TELEGRAM_BOT_TOKEN)
    .replace(/^bot(?=\d+:)/i, '')
    .trim();
  return isRealSecret(rawStudentToken) ? rawStudentToken : '';
}

function getTelegramProviderConfig(): {
  configured: boolean;
  provider: 'TELEGRAM' | 'NONE';
  botTokenSet: boolean;
  chatIdSet: boolean;
  maskedChatId: string;
} {
  const { botToken, chatId, maskedChatId } = getTelegramCredentials();
  const configured = Boolean(botToken && chatId);
  return {
    configured,
    provider: configured ? 'TELEGRAM' : 'NONE',
    botTokenSet: Boolean(botToken),
    chatIdSet: Boolean(chatId),
    maskedChatId
  };
}

async function dispatchAdminWarningTelegram(params: {
  htmlText: string;
}): Promise<{ delivered: boolean; status: 'SENT' | 'PENDING_CONFIG' | 'FAILED'; provider: string; error?: string }> {
  const { botToken, chatId } = getTelegramCredentials();
  if (!botToken || !chatId) {
    return { delivered: false, status: 'PENDING_CONFIG', provider: 'NONE' };
  }

  const safeText = String(params.htmlText || '').trim().slice(0, 3800);
  const endpoint = `https://api.telegram.org/bot${encodeURIComponent(botToken)}/sendMessage`;

  for (let attempt = 1; attempt <= 2; attempt += 1) {
    try {
      const resp = await fetch(endpoint, {
        method: 'POST',
        signal: AbortSignal.timeout(5500),
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          chat_id: chatId,
          text: safeText,
          parse_mode: 'HTML',
          disable_web_page_preview: true
        })
      });
      const json = (await resp.json().catch(() => null)) as Record<string, unknown> | null;
      if (resp.ok && json?.ok === true) {
        return { delivered: true, status: 'SENT', provider: 'TELEGRAM' };
      }

      const desc = typeof json?.description === 'string' ? json.description : '';
      const isRetryable = resp.status >= 500 || resp.status === 429;
      if (attempt < 2 && isRetryable) {
        await new Promise((r) => setTimeout(r, 350));
        continue;
      }

      const errMsg =
        resp.status === 401 || resp.status === 404
          ? `Telegram HTTP ${resp.status} (Invalid TELEGRAM_BOT_TOKEN in Secrets)`
          : resp.status === 400
          ? `Telegram HTTP 400 (${desc || 'Invalid TELEGRAM_CHAT_ID or send /start to your bot first'})`
          : `Telegram ${desc || `HTTP ${resp.status}`}`;
      return { delivered: false, status: 'FAILED', provider: 'TELEGRAM', error: errMsg.slice(0, 180) };
    } catch (err: unknown) {
      if (attempt < 2) {
        await new Promise((r) => setTimeout(r, 350));
        continue;
      }
      const msg = err instanceof Error ? err.message : 'Telegram delivery failed';
      return { delivered: false, status: 'FAILED', provider: 'TELEGRAM', error: msg };
    }
  }

  return { delivered: false, status: 'FAILED', provider: 'TELEGRAM', error: 'Telegram delivery failed' };
}

function timingSafeBearerEquals(authHeader: string | undefined, expectedSecret: string): boolean {
  const providedToken = String(authHeader || '').replace(/^Bearer\s+/i, '').trim();
  const expectedBuf = Buffer.from(expectedSecret, 'utf8');
  const providedBuf = Buffer.from(providedToken, 'utf8');
  return expectedBuf.length === providedBuf.length && crypto.timingSafeEqual(expectedBuf, providedBuf);
}

// API: Resolve active user's network location & masked IP
app.get('/api/session-context', async (req: Request, res: Response) => {
  const clientIp = extractClientIp(req);
  const privateIp = isPrivateOrLocalIp(clientIp);
  const geo = privateIp ? null : await lookupPublicIpGeo(clientIp);

  res.json({
    ipMasked: privateIp ? 'Local / Private Network' : maskIpAddress(clientIp),
    isPrivateIp: privateIp,
    city: geo?.city || '',
    region: geo?.region || '',
    country: geo?.country || '',
    countryCode: geo?.countryCode || '',
    isp: geo?.isp || '',
    locationLabel: geo?.locationLabel || ''
  });
});

// API: Check server email configuration status (no secret leakage)
app.get('/api/security/email-status', (_req: Request, res: Response) => {
  res.json(getEmailProviderConfig());
});

// API: Check server SMS configuration status (no secret leakage)
app.get('/api/security/sms-status', (_req: Request, res: Response) => {
  res.json(getSmsProviderConfig());
});

// API: Check server Telegram configuration status (no secret leakage)
app.get('/api/security/telegram-status', (_req: Request, res: Response) => {
  res.json(getTelegramProviderConfig());
});

// API: Liveness Healthcheck & Auto-Healing Bot Supervisor (Serverless Webhook / 24/7 Polling)
app.get('/api/health', async (_req: Request, res: Response) => {
  if (getStudentBotToken()) {
    await ensureTelegramStudentBotRunning(getStudentBotToken).catch(() => null);
  }
  res.json({
    ok: true,
    status: 'UP',
    runtime: isServerlessRuntime() ? 'VERCEL_SERVERLESS' : 'NODE_SERVER',
    uptimeSeconds: Math.floor(process.uptime()),
    timestamp: new Date().toISOString(),
    telegramBot: getTelegramStudentBotStatus()
  });
});

// API: Check Student Grade Lookup Telegram Bot runtime status (no token leakage)
app.get('/api/telegram/bot-status', async (_req: Request, res: Response) => {
  if (getStudentBotToken()) {
    if (isServerlessRuntime()) {
      await ensureTelegramWebhookRegistered(getStudentBotToken, false).catch(() => null);
    } else if (!getTelegramStudentBotStatus().running) {
      void ensureTelegramStudentBotRunning(getStudentBotToken).catch(() => null);
    }
  }
  res.json(getTelegramStudentBotStatus());
});

// API: Register / verify Telegram Webhook on Vercel (GET or POST, rate-limited, no secret leakage)
async function handleSetupWebhook(req: Request, res: Response): Promise<void> {
  const clientIp = extractClientIp(req);
  if (!checkTestRateLimit(clientIp || 'setup-webhook', 'telegram')) {
    res.status(429).json({
      ok: false,
      error: 'Rate limit exceeded'
    });
    return;
  }

  const result = await ensureTelegramWebhookRegistered(getStudentBotToken, true);
  res.status(result.configured ? 200 : 500).json({
    ok: result.webhookRegistered,
    runtime: isServerlessRuntime() ? 'VERCEL_SERVERLESS' : 'NODE_SERVER',
    ...result,
    status: getTelegramStudentBotStatus()
  });
}

app.get('/api/telegram/setup-webhook', (req: Request, res: Response) => {
  void handleSetupWebhook(req, res);
});

app.post('/api/telegram/setup-webhook', (req: Request, res: Response) => {
  void handleSetupWebhook(req, res);
});

// API: Run Student Bot diagnostics, verify Firestore & optionally send test message
app.post('/api/telegram/test-bot', async (req: Request, res: Response) => {
  const clientIp = extractClientIp(req);
  if (!checkTestRateLimit(clientIp || 'test-student-bot', 'telegram')) {
    res.status(429).json({
      ok: false,
      status: getTelegramStudentBotStatus(),
      webhookCleared: false,
      pendingUpdateCount: 0,
      adminTestMessageSent: false,
      error: 'Rate limit exceeded'
    });
    return;
  }

  const { chatId: adminChatId } = getTelegramCredentials();
  const report = await diagnoseAndTestTelegramStudentBot(getStudentBotToken, adminChatId || undefined);
  res.json(report);
});

// API: Telegram Bot Webhook receiver (authenticated via X-Telegram-Bot-Api-Secret-Token)
app.post('/api/telegram/webhook', async (req: Request, res: Response) => {
  const botToken = getStudentBotToken();
  if (!botToken) {
    res.status(404).json({ ok: false, error: 'Telegram bot not configured' });
    return;
  }

  const expectedSecret = getTelegramWebhookSecretToken(botToken);
  const headerSecret = String(req.headers['x-telegram-bot-api-secret-token'] || '');
  const expectedBuf = Buffer.from(expectedSecret, 'utf8');
  const providedBuf = Buffer.from(headerSecret, 'utf8');
  if (
    expectedBuf.length !== providedBuf.length ||
    !crypto.timingSafeEqual(expectedBuf, providedBuf)
  ) {
    res.status(401).json({ ok: false, error: 'Unauthorized webhook signature' });
    return;
  }

  try {
    await handleTelegramUpdate(botToken, req.body);
  } catch (err) {
    console.warn('[Telegram Webhook] Error processing update:', err);
  }
  res.json({ ok: true });
});

// API: Dispatch warning email, SMS, and Telegram on suspicious/critical security events
app.post('/api/security/notify-admin', async (req: Request, res: Response) => {
  const clientIp = extractClientIp(req);
  const ipKey = clientIp || 'unknown';
  const emailAllowed = checkEmailRateLimit(ipKey);
  const smsAllowed = checkSmsRateLimit(ipKey);
  const telegramAllowed = checkTelegramRateLimit(ipKey);

  if (!emailAllowed && !smsAllowed && !telegramAllowed) {
    const tgCfg = getTelegramProviderConfig();
    res.status(429).json({
      ok: false,
      delivered: false,
      status: 'FAILED',
      targetEmail: DEFAULT_ADMIN_ALERT_EMAIL,
      smsDelivered: false,
      smsStatus: 'FAILED',
      targetPhone: ADMIN_ALERT_PHONE.e164,
      displayPhone: ADMIN_ALERT_PHONE.display,
      telegramDelivered: false,
      telegramStatus: 'FAILED',
      telegramTarget: tgCfg.maskedChatId || 'Telegram Admin',
      message: 'Too many alert dispatches in a short period'
    });
    return;
  }

  const body = (req.body || {}) as Record<string, unknown>;
  const severityRaw = String(body.severity || 'HIGH').toUpperCase();
  const severity = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'].includes(severityRaw) ? severityRaw : 'HIGH';
  const role = String(body.role || 'UNKNOWN').slice(0, 32);
  const reason = String(body.reason || 'SUSPICIOUS_ACTIVITY').slice(0, 80);
  const attemptedTarget = String(body.attemptedTarget || 'UNKNOWN').slice(0, 160);
  const maskedKey = String(body.maskedKey || '').slice(0, 64);
  const actorEmail = String(body.actorEmail || 'ያልተገለጸ (Not provided)').slice(0, 160);
  const browserName = String(body.browserName || body.deviceInfo || 'Web Browser').slice(0, 120);
  const browserId = String(body.browserId || '').slice(0, 128);
  const timestampIso = String(body.timestampIso || new Date().toISOString()).slice(0, 64);
  const summaryAm = String(body.summaryAm || '').slice(0, 300);

  const privateIp = isPrivateOrLocalIp(clientIp);
  const serverGeo = privateIp
    ? null
    : await Promise.race([
        lookupPublicIpGeo(clientIp).catch(() => null),
        new Promise<null>((resolve) => setTimeout(() => resolve(null), 1200))
      ]);
  const clientLoc = String(body.locationLabel || '').trim();
  const locationLabel = (
    serverGeo?.locationLabel && clientLoc && !clientLoc.includes(serverGeo.locationLabel)
      ? `${serverGeo.locationLabel} (${clientLoc})`
      : serverGeo?.locationLabel || clientLoc || 'Unknown / Timezone Only'
  ).slice(0, 200);
  const ipMasked = privateIp ? 'Local / Private Network' : maskIpAddress(clientIp);

  const subject = `[${severity}] የደህንነት ማስጠንቀቂያ (Security Alert) — Birbir Bible School (${role})`;

  const text = [
    `BIRBIR CITY KALE HEYWET BIBLE TRAINING SCHOOL — SECURITY WARNING`,
    `Severity: ${severity}`,
    `Time: ${timestampIso}`,
    `Target Role: ${role}`,
    `Attempted Account / Target: ${attemptedTarget}`,
    `Reason: ${reason}`,
    summaryAm ? `Summary: ${summaryAm}` : '',
    `Entered Key (Masked): ${maskedKey || 'N/A'}`,
    `User Email (if entered): ${actorEmail}`,
    `Location: ${locationLabel} (IP: ${ipMasked})`,
    `Browser / Device: ${browserName}`,
    browserId ? `Browser ID: ${browserId}` : '',
    `Action Required: Review Security & Keys in Admin Portal to block or inspect this browser.`
  ]
    .filter(Boolean)
    .join('\n');

  const html = `
    <div style="font-family: Arial, sans-serif; max-width: 620px; margin: 0 auto; border: 1px solid #fecdd3; border-radius: 14px; overflow: hidden;">
      <div style="background: #881337; color: #fff; padding: 16px 20px;">
        <h2 style="margin: 0; font-size: 18px; color: #fde68a;">🚨 የሲስተም ደህንነት ማስጠንቀቂያ (Security Alert)</h2>
        <p style="margin: 4px 0 0; font-size: 12px; color: #ffe4e6;">Birbir City Kale Heywet Church Bible Training School</p>
      </div>
      <div style="padding: 18px 20px; background: #fff; color: #0f172a; font-size: 13px; line-height: 1.6;">
        <p style="margin-top: 0;"><strong>አሳሳቢ እንቅስቃሴ ተመዝግቧል / Suspicious Activity Detected:</strong></p>
        ${summaryAm ? `<p style="background: #fff1f2; border-left: 4px solid #e11d48; padding: 10px 12px; border-radius: 6px;">${escapeHtml(summaryAm)}</p>` : ''}
        <table style="width: 100%; border-collapse: collapse; margin-top: 12px; font-size: 12px;">
          <tr><td style="padding: 6px 8px; border-bottom: 1px solid #e2e8f0; font-weight: bold;">Severity</td><td style="padding: 6px 8px; border-bottom: 1px solid #e2e8f0; color: #be123c; font-weight: bold;">${escapeHtml(severity)}</td></tr>
          <tr><td style="padding: 6px 8px; border-bottom: 1px solid #e2e8f0; font-weight: bold;">Target Role</td><td style="padding: 6px 8px; border-bottom: 1px solid #e2e8f0;">${escapeHtml(role)}</td></tr>
          <tr><td style="padding: 6px 8px; border-bottom: 1px solid #e2e8f0; font-weight: bold;">Target Account</td><td style="padding: 6px 8px; border-bottom: 1px solid #e2e8f0;">${escapeHtml(attemptedTarget)}</td></tr>
          <tr><td style="padding: 6px 8px; border-bottom: 1px solid #e2e8f0; font-weight: bold;">Reason</td><td style="padding: 6px 8px; border-bottom: 1px solid #e2e8f0;">${escapeHtml(reason)}</td></tr>
          <tr><td style="padding: 6px 8px; border-bottom: 1px solid #e2e8f0; font-weight: bold;">Entered Key (Masked)</td><td style="padding: 6px 8px; border-bottom: 1px solid #e2e8f0; font-family: monospace;">${escapeHtml(maskedKey || 'N/A')}</td></tr>
          <tr><td style="padding: 6px 8px; border-bottom: 1px solid #e2e8f0; font-weight: bold;">Email</td><td style="padding: 6px 8px; border-bottom: 1px solid #e2e8f0;">${escapeHtml(actorEmail)}</td></tr>
          <tr><td style="padding: 6px 8px; border-bottom: 1px solid #e2e8f0; font-weight: bold;">Location &amp; IP</td><td style="padding: 6px 8px; border-bottom: 1px solid #e2e8f0;">${escapeHtml(locationLabel)} (${escapeHtml(ipMasked)})</td></tr>
          <tr><td style="padding: 6px 8px; border-bottom: 1px solid #e2e8f0; font-weight: bold;">Browser / Device</td><td style="padding: 6px 8px; border-bottom: 1px solid #e2e8f0;">${escapeHtml(browserName)}</td></tr>
          <tr><td style="padding: 6px 8px; border-bottom: 1px solid #e2e8f0; font-weight: bold;">Browser ID</td><td style="padding: 6px 8px; border-bottom: 1px solid #e2e8f0; font-family: monospace;">${escapeHtml(browserId || 'N/A')}</td></tr>
          <tr><td style="padding: 6px 8px; font-weight: bold;">Timestamp</td><td style="padding: 6px 8px; font-family: monospace;">${escapeHtml(timestampIso)}</td></tr>
        </table>
      </div>
    </div>
  `;

  const smsText = `[Birbir Bible School ${severity}] ማስጠንቀቂያ: ${role} (${attemptedTarget}) በተሳሳተ መረጃ (${reason}, Key: ${maskedKey || 'N/A'}) ሙከራ ተደርጓል! Loc: ${locationLabel} | ${browserName}`.slice(
    0,
    280
  );

  const telegramHtml = [
    `🚨 <b>የሲስተም ደህንነት ማስጠንቀቂያ (Security Alert)</b>`,
    `<i>Birbir City Kale Heywet Bible Training School</i>`,
    ``,
    summaryAm ? `⚠️ <b>${escapeHtml(summaryAm)}</b>` : '',
    `• <b>Severity:</b> ${escapeHtml(severity)}`,
    `• <b>Target Role:</b> ${escapeHtml(role)}`,
    `• <b>Account / Target:</b> <code>${escapeHtml(attemptedTarget)}</code>`,
    `• <b>Reason:</b> ${escapeHtml(reason)}`,
    `• <b>Entered Key (Masked):</b> <code>${escapeHtml(maskedKey || 'N/A')}</code>`,
    `• <b>Location &amp; IP:</b> ${escapeHtml(locationLabel)} (${escapeHtml(ipMasked)})`,
    `• <b>Browser / Device:</b> ${escapeHtml(browserName)}`,
    browserId ? `• <b>Browser ID:</b> <code>${escapeHtml(browserId)}</code>` : '',
    `• <b>Time:</b> <code>${escapeHtml(timestampIso)}</code>`
  ]
    .filter(Boolean)
    .join('\n');

  const tgCfg = getTelegramProviderConfig();
  const smsCfg = getSmsProviderConfig();
  const smsPromise: Promise<{ delivered: boolean; status: 'SENT' | 'PENDING_CONFIG' | 'FAILED'; provider: string; error?: string }> =
    !smsAllowed
      ? Promise.resolve({ delivered: false, status: 'FAILED', provider: 'RATE_LIMITED', error: 'Rate limit exceeded' })
      : !smsCfg.configured
      ? Promise.resolve({ delivered: false, status: 'PENDING_CONFIG', provider: 'NONE' })
      : Promise.race([
          dispatchAdminWarningSms({ text: smsText }),
          new Promise<{ delivered: false; status: 'FAILED'; provider: string; error: string }>((resolve) =>
            setTimeout(
              () =>
                resolve({
                  delivered: false,
                  status: 'FAILED',
                  provider: smsCfg.provider,
                  error: 'SMS gateway timed out'
                }),
              3500
            )
          )
        ]);

  const [emailResult, smsResult, telegramResult] = await Promise.all([
    emailAllowed
      ? dispatchAdminWarningEmail({ subject, text, html })
      : Promise.resolve({ delivered: false, status: 'FAILED' as const, provider: 'RATE_LIMITED', error: 'Rate limit exceeded' }),
    smsPromise,
    telegramAllowed
      ? dispatchAdminWarningTelegram({ htmlText: telegramHtml })
      : Promise.resolve({ delivered: false, status: 'FAILED' as const, provider: 'RATE_LIMITED', error: 'Rate limit exceeded' })
  ]);

  res.json({
    ok: emailResult.delivered || telegramResult.delivered || smsResult.delivered,
    targetEmail: DEFAULT_ADMIN_ALERT_EMAIL,
    ...emailResult,
    smsDelivered: smsResult.delivered,
    smsStatus: smsResult.status,
    smsProvider: smsResult.provider,
    targetPhone: ADMIN_ALERT_PHONE.e164,
    displayPhone: ADMIN_ALERT_PHONE.display,
    smsError: smsResult.error,
    telegramDelivered: telegramResult.delivered,
    telegramStatus: telegramResult.status,
    telegramProvider: telegramResult.provider,
    telegramTarget: tgCfg.maskedChatId || 'Telegram Admin',
    telegramError: telegramResult.error
  });
});

// API: Manual Admin test email endpoint
app.post('/api/security/test-email', async (req: Request, res: Response) => {
  const clientIp = extractClientIp(req);
  if (!checkTestRateLimit(clientIp || 'test', 'email')) {
    res.status(429).json({
      ok: false,
      delivered: false,
      status: 'FAILED',
      targetEmail: DEFAULT_ADMIN_ALERT_EMAIL,
      error: 'Rate limit exceeded'
    });
    return;
  }

  const nowIso = new Date().toISOString();
  const result = await dispatchAdminWarningEmail({
    subject: '✅ የሙከራ የደህንነት ማስጠንቀቂያ (Test Alert) — Birbir Bible School',
    text: `ይህ ከብርብር ከተማ ቃለ ሕይወት መጽሐፍ ቅዱስ ትምህርት ቤት ሲስተም ወደ ዋና አድሚን ኢሜይል (${DEFAULT_ADMIN_ALERT_EMAIL}) የተላከ የሙከራ የደህንነት መልዕክት ነው።\nTime: ${nowIso}`,
    html: `<div style="font-family: Arial, sans-serif; padding: 16px; border: 1px solid #a7f3d0; border-radius: 12px;">
      <h3 style="color: #065f46; margin-top: 0;">✅ የደህንነት ማስጠንቀቂያ ኢሜይል ተገናኝቷል!</h3>
      <p>ማንኛውም አሳሳቢ የሆነ ሙከራ ሲኖር ወደ <strong>${escapeHtml(DEFAULT_ADMIN_ALERT_EMAIL)}</strong> የማስጠንቀቂያ መልዕክት በቀጥታ ይላካል።</p>
      <p style="font-size: 12px; color: #475569;">Time: ${escapeHtml(nowIso)}</p>
    </div>`
  });

  res.json({
    ok: true,
    targetEmail: DEFAULT_ADMIN_ALERT_EMAIL,
    ...result
  });
});

// API: Manual Admin test SMS endpoint (0925701628 / +251925701628)
app.post('/api/security/test-sms', async (req: Request, res: Response) => {
  const clientIp = extractClientIp(req);
  if (!checkTestRateLimit(clientIp || 'test-sms', 'sms')) {
    res.status(429).json({
      ok: false,
      delivered: false,
      status: 'FAILED',
      targetPhone: ADMIN_ALERT_PHONE.e164,
      displayPhone: ADMIN_ALERT_PHONE.display,
      error: 'Rate limit exceeded'
    });
    return;
  }

  const nowIso = new Date().toISOString();
  const result = await dispatchAdminWarningSms({
    text: `✅ Birbir Bible School Security SMS Test: የተሳሳተ መግቢያ ሙከራ ሲኖር ወደ ${ADMIN_ALERT_PHONE.display} መልዕክት ይደርሳል። (${nowIso.slice(0, 19)}Z)`
  });

  res.json({
    ok: true,
    targetPhone: ADMIN_ALERT_PHONE.e164,
    displayPhone: ADMIN_ALERT_PHONE.display,
    ...result
  });
});

// API: Manual Admin test Telegram endpoint
app.post('/api/security/test-telegram', async (req: Request, res: Response) => {
  const clientIp = extractClientIp(req);
  const tgCfg = getTelegramProviderConfig();
  if (!checkTestRateLimit(clientIp || 'test-telegram', 'telegram')) {
    res.status(429).json({
      ok: false,
      delivered: false,
      status: 'FAILED',
      provider: tgCfg.provider,
      maskedChatId: tgCfg.maskedChatId,
      error: 'Rate limit exceeded'
    });
    return;
  }

  const nowIso = new Date().toISOString();
  const result = await dispatchAdminWarningTelegram({
    htmlText: [
      `✅ <b>የቴሌግራም የደህንነት ማስጠንቀቂያ ተገናኝቷል!</b>`,
      `<i>Birbir City Kale Heywet Bible Training School</i>`,
      ``,
      `ማንኛውም ሰው በተሳሳተ የይለፍ ቃል/ቁልፍ ለመግባት ሲሞክር ወዲያውኑ ወደዚህ ቴሌግራም የማስጠንቀቂያ መልዕክት ይደርስዎታል።`,
      `🕒 <code>${escapeHtml(nowIso)}</code>`
    ].join('\n')
  });

  res.json({
    ok: true,
    maskedChatId: tgCfg.maskedChatId,
    ...result
  });
});

// API: Send official school information email to Student(s) or Teacher(s)
app.post('/api/communications/send-email', async (req: Request, res: Response) => {
  const clientIp = extractClientIp(req);
  if (!checkCommsRateLimit(clientIp || 'comms')) {
    res.status(429).json({
      ok: false,
      status: 'FAILED',
      provider: getEmailProviderConfig().provider,
      sentCount: 0,
      failedCount: 0,
      results: [],
      error: 'Too many email dispatches in a short window. Please wait a minute.'
    });
    return;
  }

  const body = (req.body || {}) as Record<string, unknown>;
  const rawRecipients = Array.isArray(body.recipients) ? body.recipients : [];
  if (rawRecipients.length === 0 || rawRecipients.length > 25) {
    res.status(400).json({
      ok: false,
      status: 'FAILED',
      provider: getEmailProviderConfig().provider,
      sentCount: 0,
      failedCount: 0,
      results: [],
      error: rawRecipients.length === 0 ? 'At least 1 recipient is required' : 'Maximum 25 recipients per send request'
    });
    return;
  }

  const subject = String(body.subject || '').replace(/[\r\n]+/g, ' ').trim().slice(0, 160);
  const message = String(body.message || '').trim().slice(0, 4000);
  const senderName = String(body.senderName || 'Administration').replace(/[\r\n]+/g, ' ').trim().slice(0, 120);
  const senderRole = String(body.senderRole || 'ADMIN').replace(/[\r\n]+/g, ' ').trim().slice(0, 40);

  if (!subject || !message) {
    res.status(400).json({
      ok: false,
      status: 'FAILED',
      provider: getEmailProviderConfig().provider,
      sentCount: 0,
      failedCount: 0,
      results: [],
      error: 'Subject and message body are required'
    });
    return;
  }

  const validatedRecipients: Array<{ name: string; email: string; role: 'STUDENT' | 'TEACHER' }> = [];
  const seenEmails = new Set<string>();

  for (const item of rawRecipients) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const rawEmail = String(rec.email || '').trim();
    if (!isValidEmailAddress(rawEmail)) {
      const invalidPreview = String(rec.email || '').trim().slice(0, 60);
      res.status(400).json({
        ok: false,
        status: 'FAILED',
        provider: getEmailProviderConfig().provider,
        sentCount: 0,
        failedCount: 0,
        results: [],
        error: `Invalid recipient email address: ${invalidPreview}`
      });
      return;
    }
    const normalized = rawEmail.toLowerCase();
    if (seenEmails.has(normalized)) continue;
    seenEmails.add(normalized);

    const roleRaw = String(rec.role || 'STUDENT').toUpperCase();
    validatedRecipients.push({
      name: String(rec.name || rawEmail).replace(/[\r\n]+/g, ' ').trim().slice(0, 120),
      email: rawEmail,
      role: roleRaw === 'TEACHER' ? 'TEACHER' : 'STUDENT'
    });
  }

  if (validatedRecipients.length === 0) {
    res.status(400).json({
      ok: false,
      status: 'FAILED',
      provider: getEmailProviderConfig().provider,
      sentCount: 0,
      failedCount: 0,
      results: [],
      error: 'No valid recipient email addresses provided'
    });
    return;
  }

  const emailCfg = getEmailProviderConfig();
  if (!emailCfg.configured) {
    res.json({
      ok: false,
      status: 'PENDING_CONFIG',
      provider: 'NONE',
      sentCount: 0,
      failedCount: validatedRecipients.length,
      results: validatedRecipients.map((r) => ({ email: r.email, delivered: false, status: 'PENDING_CONFIG' as const })),
      error: 'SMTP / Resend email credentials not configured on server'
    });
    return;
  }

  const safeMsgHtml = escapeHtml(message).replace(/\n/g, '<br/>');
  const results = await Promise.all(
    validatedRecipients.map(async (recipient) => {
      const roleAm = recipient.role === 'TEACHER' ? 'መምህር / Instructor' : 'ተማሪ / Student';
      const plainText = [
        `BIRBIR CITY KALE HEYWET CHURCH BIBLE TRAINING SCHOOL`,
        `To: ${recipient.name} (${roleAm})`,
        `From: ${senderName} (${senderRole})`,
        ``,
        message,
        ``,
        `---`,
        `Birbir City Kale Heywet Bible Training School Official Notice`
      ].join('\n');

      const htmlBody = `
        <div style="font-family: Arial, sans-serif; max-width: 620px; margin: 0 auto; border: 1px solid #cbd5e1; border-radius: 14px; overflow: hidden;">
          <div style="background: #064e3b; color: #fff; padding: 16px 20px;">
            <h2 style="margin: 0; font-size: 16px; color: #fde68a;">የብርብር ከተማ ቃለ ሕይወት መጽሐፍ ቅዱስ ትምህርት ቤት</h2>
            <p style="margin: 4px 0 0; font-size: 12px; color: #d1fae5;">Birbir City Kale Heywet Church Bible Training School</p>
          </div>
          <div style="padding: 20px; background: #ffffff; color: #0f172a; font-size: 14px; line-height: 1.65;">
            <p style="margin-top: 0; font-size: 13px; color: #475569;">
              <strong>ለ / To:</strong> ${escapeHtml(recipient.name)} (${escapeHtml(roleAm)})<br/>
              <strong>ከ / From:</strong> ${escapeHtml(senderName)} (${escapeHtml(senderRole)})
            </p>
            <div style="background: #f8fafc; border-left: 4px solid #059669; padding: 14px 16px; border-radius: 8px; margin: 14px 0; color: #1e293b;">
              ${safeMsgHtml}
            </div>
            <p style="margin-bottom: 0; font-size: 11px; color: #64748b;">
              ይህ መልዕክት ከብርብር ከተማ ቃለ ሕይወት መጽሐፍ ቅዱስ ትምህርት ቤት ሲስተም የተላከ ይፋዊ መረጃ ነው።
            </p>
          </div>
        </div>
      `;

      const sendRes = await sendServerEmail({
        to: recipient.email,
        subject,
        text: plainText,
        html: htmlBody,
        fromLabel: 'Birbir City KHC Bible School'
      });
      return {
        email: recipient.email,
        name: recipient.name,
        delivered: sendRes.delivered,
        status: sendRes.status,
        error: sendRes.error
      };
    })
  );

  const sentCount = results.filter((r) => r.delivered).length;
  const failedCount = results.length - sentCount;
  const overallStatus = sentCount > 0 ? 'SENT' : 'FAILED';

  res.json({
    ok: sentCount > 0,
    status: overallStatus,
    provider: emailCfg.provider,
    sentCount,
    failedCount,
    results,
    error: failedCount > 0 ? results.find((r) => r.error)?.error : undefined
  });
});

// API: Inspect upcoming 1-week course reminder window for instructors (safe masked preview)
app.get('/api/reminders/teacher-status', async (_req: Request, res: Response) => {
  try {
    const summary = await runOneWeekTeacherReminderCheck({
      sendServerEmail,
      getEmailProviderConfig,
      dryRun: true
    });
    res.json({ ok: true, ...summary });
  } catch (err: unknown) {
    res.status(500).json({
      ok: false,
      error: err instanceof Error ? err.message : 'Reminder check failed'
    });
  }
});

// API: Manually run 1-week-prior instructor email reminder check now (rate-limited)
app.post('/api/reminders/run-teacher-check', async (req: Request, res: Response) => {
  const clientIp = extractClientIp(req);
  if (!checkTestRateLimit(clientIp || 'reminder-run', 'email')) {
    res.status(429).json({
      ok: false,
      error: 'Too many manual reminder checks. Please wait a few minutes.'
    });
    return;
  }
  try {
    const summary = await runOneWeekTeacherReminderCheck({
      sendServerEmail,
      getEmailProviderConfig,
      dryRun: false
    });
    res.json({ ok: true, ...summary });
  } catch (err: unknown) {
    res.status(500).json({
      ok: false,
      error: err instanceof Error ? err.message : 'Reminder run failed'
    });
  }
});

// API: Vercel Daily Cron handler (teacher course reminders + Telegram webhook check)
app.get('/api/reminders/cron', async (req: Request, res: Response) => {
  const cronSecret = String(process.env.CRON_SECRET || '').trim();
  if (cronSecret && !timingSafeBearerEquals(req.headers.authorization, cronSecret)) {
    res.status(401).json({ ok: false, error: 'Unauthorized cron request' });
    return;
  }

  try {
    const [reminders, telegramWebhook] = await Promise.all([
      runOneWeekTeacherReminderCheck({
        sendServerEmail,
        getEmailProviderConfig,
        dryRun: false
      }),
      getStudentBotToken()
        ? ensureTelegramWebhookRegistered(getStudentBotToken, false)
        : Promise.resolve({ configured: false, webhookRegistered: false })
    ]);

    res.json({
      ok: true,
      executedAt: new Date().toISOString(),
      reminders,
      telegramWebhook
    });
  } catch (err: unknown) {
    res.status(500).json({
      ok: false,
      error: err instanceof Error ? err.message : 'Cron execution failed'
    });
  }
});

// API: Student online exam submission -> server-side answer-key grading -> automatic gradebook fill
app.post('/api/exams/submit', async (req: Request, res: Response) => {
  const clientIp = extractClientIp(req);
  if (!checkCommsRateLimit(clientIp || 'exam-submit')) {
    res.status(429).json({
      ok: false,
      error: 'Too many requests. Please wait a moment and try again.'
    });
    return;
  }

  try {
    const body = (req.body || {}) as Record<string, unknown>;
    const result = await processStudentExamSubmission(body);
    res.status(result.statusCode).json(result);
  } catch (err: unknown) {
    res.status(500).json({
      ok: false,
      error: err instanceof Error ? err.message : 'Exam submission grading failed'
    });
  }
});

// API: Check whether server-side Gemini AI Search is configured (never exposes API keys)
app.get('/api/ai/status', (_req: Request, res: Response) => {
  res.json({
    ok: true,
    configured: Boolean(resolveServerGeminiApiKey()),
    model: AI_SEARCH_MODEL
  });
});

// API: Admin & Dean AI Search over live school data + related external knowledge grounding
app.post('/api/ai/search', async (req: Request, res: Response) => {
  const clientIp = extractClientIp(req);
  if (!checkAiSearchRateLimit(clientIp || 'ai-search')) {
    res.status(429).json({
      ok: false,
      model: AI_SEARCH_MODEL,
      error: 'Too many AI search requests. Please wait a few moments and try again.'
    });
    return;
  }

  try {
    const body = (req.body || {}) as Record<string, unknown>;
    const rawRole = String(body.role || '').trim().toUpperCase();
    const role: PortalAiRole = rawRole === 'ADMIN' ? 'ADMIN' : 'DEAN';
    const lang = body.lang === 'en' ? 'en' : 'am';
    const query = typeof body.query === 'string' ? body.query : '';
    const includeWebGrounding = body.includeWebGrounding !== false;
    const history = Array.isArray(body.history) ? (body.history as PortalAiHistoryTurn[]) : undefined;
    const localSnapshotHint =
      body.localSnapshotHint && typeof body.localSnapshotHint === 'object'
        ? (body.localSnapshotHint as PortalAiLocalHint)
        : undefined;

    const result = await runPortalAiSearch({
      query,
      role,
      lang,
      includeWebGrounding,
      history,
      localSnapshotHint
    });
    res.status(result.statusCode).json(result);
  } catch (err: unknown) {
    res.status(500).json({
      ok: false,
      model: AI_SEARCH_MODEL,
      error: err instanceof Error ? err.message : 'AI search request failed'
    });
  }
});

// Ensure unmatched /api/* endpoints always return JSON rather than falling through to SPA HTML
app.use('/api', (req: Request, res: Response) => {
  res.status(404).json({
    ok: false,
    error: `API endpoint not found: ${req.method} ${req.originalUrl}`
  });
});

export default app;
