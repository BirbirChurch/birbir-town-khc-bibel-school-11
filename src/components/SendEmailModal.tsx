import React, { useState } from 'react';
import { Mail, Send, X, ExternalLink, CheckCircle2, AlertTriangle, Users } from 'lucide-react';
import { SchoolEmailRecipient, sendSchoolEmailNotification } from '../utils/clientContext.ts';
import { useLanguage } from '../utils/i18n.tsx';

interface SendEmailModalProps {
  recipients: SchoolEmailRecipient[];
  senderName: string;
  senderRole: 'ADMIN' | 'DEAN' | 'REGISTRAR';
  initialSubject?: string;
  initialMessage?: string;
  onClose: () => void;
  showNotify: (msg: string, type?: 'success' | 'error' | 'warning' | 'info') => void;
}

export const SendEmailModal: React.FC<SendEmailModalProps> = ({
  recipients,
  senderName,
  senderRole,
  initialSubject = '',
  initialMessage = '',
  onClose,
  showNotify
}) => {
  const { t } = useLanguage();
  const [subject, setSubject] = useState(
    initialSubject || t('ከብርብር ከተማ ቃለ ሕይወት መጽሐፍ ቅዱስ ትምህርት ቤት የተላከ መረጃ', 'Official Information — Birbir City KHC Bible School')
  );
  const [message, setMessage] = useState(initialMessage);
  const [sending, setSending] = useState(false);
  const [lastResult, setLastResult] = useState<{ status: string; detail: string } | null>(null);

  const validRecipients = recipients.filter((r) => Boolean(r.email && r.email.trim()));
  const targetBatch = validRecipients.slice(0, 25);

  const buildMailtoHref = () => {
    const toList = targetBatch.map((r) => r.email.trim()).join(',');
    return `mailto:${encodeURIComponent(toList).replace(/%2C/g, ',')}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(message)}`;
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (targetBatch.length === 0) {
      showNotify(t('የተቀባዩ ኢሜይል አልተመዘገበም!', 'No recipient email address is configured!'), 'error');
      return;
    }
    if (!subject.trim() || !message.trim()) {
      showNotify(t('እባክዎ ርዕስ እና መልዕክት ይጻፉ!', 'Please enter both a subject and a message!'), 'error');
      return;
    }

    setSending(true);
    setLastResult(null);
    try {
      const resp = await sendSchoolEmailNotification({
        recipients: targetBatch,
        subject: subject.trim(),
        message: message.trim(),
        senderName,
        senderRole
      });

      if (resp.ok && resp.sentCount > 0) {
        const msg = t(
          `መልዕክቱ ወደ ${resp.sentCount} ኢሜይል አድራሻ(ዎች) በስኬት ተልኳል!`,
          `Information email delivered to ${resp.sentCount} recipient(s)!`
        );
        setLastResult({ status: 'SENT', detail: msg });
        showNotify(msg, 'success');
      } else if (resp.status === 'PENDING_CONFIG') {
        const msg = t(
          'የሰርቨር ኢሜይል መላኪያ ገና አልተዋቀረም፤ ከታች "በኢሜይል መተግበሪያ ክፈት" የሚለውን መጠቀም ይችላሉ።',
          'Server email is not configured yet; you can use "Open in Mail App" below.'
        );
        setLastResult({ status: 'PENDING_CONFIG', detail: msg });
        showNotify(msg, 'warning');
      } else {
        const msg = t(
          `መላክ አልተቻለም፦ ${resp.error || 'Delivery failed'}`,
          `Failed to send email: ${resp.error || 'Delivery failed'}`
        );
        setLastResult({ status: 'FAILED', detail: msg });
        showNotify(msg, 'error');
      }
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-slate-950/70 backdrop-blur-xs z-50 flex items-center justify-center p-3 sm:p-4 no-print overflow-y-auto">
      <div className="bg-white rounded-3xl shadow-2xl max-w-lg w-full overflow-hidden border border-slate-200 max-h-[92vh] flex flex-col my-auto">
        <div className="bg-gradient-to-r from-emerald-950 to-teal-900 text-white p-4.5 flex justify-between items-center shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="p-2 rounded-xl bg-amber-400/20 border border-amber-400/40 shrink-0">
              <Mail className="w-4.5 h-4.5 text-amber-300" />
            </div>
            <div className="min-w-0">
              <h3 className="font-bold text-sm truncate">
                {t('መረጃ በኢሜይል መላኪያ (Send Official Info)', 'Send School Info via Email')}
              </h3>
              <p className="text-[11px] text-emerald-200 truncate">
                {targetBatch.length === 1
                  ? `${targetBatch[0].name} • ${targetBatch[0].email}`
                  : t(`${targetBatch.length} ተቀባዮች ተመርጠዋል`, `${targetBatch.length} recipient(s) selected`)}
              </p>
            </div>
          </div>
          <button onClick={onClose} className="text-slate-300 hover:text-white cursor-pointer p-1">
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSend} className="p-5 space-y-4 text-xs overflow-y-auto flex-1">
          {/* Recipients chips */}
          <div className="bg-slate-50 border border-slate-200 rounded-2xl p-3 space-y-2">
            <div className="flex items-center justify-between text-[11px] font-bold text-slate-700">
              <span className="flex items-center gap-1.5">
                <Users className="w-3.5 h-3.5 text-emerald-700" />
                {t('ተቀባይ (Recipients):', 'Recipients:')}
              </span>
              <span className="font-mono text-emerald-800">{targetBatch.length} / 25 max</span>
            </div>
            <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto">
              {targetBatch.map((r) => (
                <span
                  key={r.email}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white border border-emerald-200 text-[11px] text-slate-800 shadow-2xs"
                >
                  <span className="font-bold">{r.name}</span>
                  <span className="text-emerald-700 font-mono">({r.email})</span>
                </span>
              ))}
            </div>
            {recipients.length > 25 && (
              <p className="text-[10px] text-amber-700 font-semibold">
                {t(
                  `ማሳሰቢያ፦ በአንድ ጊዜ እስከ 25 ተቀባዮች ይላካል። የመጀመሪያዎቹ 25 ተመርጠዋል።`,
                  'Note: Up to 25 recipients per batch are supported. First 25 selected.'
                )}
              </p>
            )}
          </div>

          <div>
            <label className="block font-bold text-slate-700 mb-1">
              {t('የመልዕክቱ ርዕስ (Subject)', 'Subject')}
            </label>
            <input
              type="text"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              maxLength={160}
              required
              className="w-full p-2.5 border rounded-xl bg-slate-50 border-slate-300 focus:bg-white focus:ring-2 focus:ring-emerald-700 font-semibold"
            />
          </div>

          <div>
            <label className="block font-bold text-slate-700 mb-1">
              {t('የሚላከው መረጃ / መልዕክት (Message)', 'Message Content')}
            </label>
            <textarea
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              rows={5}
              maxLength={4000}
              required
              placeholder={t(
                'የትምህርት ቤት ማስታወቂያ፣ የክፍለ ጊዜ መረጃ፣ ወይም የግል መልዕክት እዚህ ይጻፉ...',
                'Write schedule updates, academic notice, or direct message here...'
              )}
              className="w-full p-3 border rounded-xl bg-slate-50 border-slate-300 focus:bg-white focus:ring-2 focus:ring-emerald-700 leading-relaxed"
            />
          </div>

          {lastResult && (
            <div
              className={`p-3 rounded-xl border text-xs flex items-start gap-2 ${
                lastResult.status === 'SENT'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  : 'bg-amber-50 border-amber-200 text-amber-900'
              }`}
            >
              {lastResult.status === 'SENT' ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
              ) : (
                <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
              )}
              <span>{lastResult.detail}</span>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
            <a
              href={buildMailtoHref()}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-300 bg-slate-50 hover:bg-slate-100 text-slate-700 font-bold text-[11px] min-h-[40px]"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>{t('በኢሜይል መተግበሪያ ክፈት', 'Open in Mail App')}</span>
            </a>

            <div className="flex items-center gap-2 ml-auto">
              <button
                type="button"
                onClick={onClose}
                className="px-3.5 py-2 border rounded-xl hover:bg-slate-100 font-semibold text-slate-700 cursor-pointer min-h-[40px]"
              >
                {t('ዝጋ', 'Close')}
              </button>
              <button
                type="submit"
                disabled={sending || targetBatch.length === 0}
                className="px-4 py-2 bg-emerald-800 hover:bg-emerald-900 disabled:opacity-50 text-white font-bold rounded-xl shadow-xs cursor-pointer inline-flex items-center gap-1.5 min-h-[40px]"
              >
                <Send className="w-3.5 h-3.5" />
                <span>{sending ? t('በመላክ ላይ...', 'Sending...') : t('በቀጥታ ላክ', 'Send Email Now')}</span>
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
