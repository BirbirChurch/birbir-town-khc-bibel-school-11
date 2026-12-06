import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Award,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Loader2,
  Send,
  ShieldCheck,
  X,
  XCircle
} from 'lucide-react';
import type {
  CourseExam,
  ExamSubmission,
  GradeBreakdown,
  Student,
  StudentSubmittedAnswer
} from '../types.ts';
import { formatCourseTitle, useLanguage } from '../utils/i18n.tsx';

interface StudentExamRunnerModalProps {
  exam: CourseExam;
  student: Student;
  existingSubmission?: ExamSubmission;
  initialMode: 'TAKE' | 'REVIEW';
  isAdminPreview?: boolean;
  onSubmissionComplete: (
    submission: ExamSubmission,
    gradeKeys: string[],
    updatedBreakdown: GradeBreakdown
  ) => void;
  showNotify: (msg: string, type?: 'success' | 'error' | 'warning' | 'info') => void;
  onClose: () => void;
}

function formatCountdown(secondsLeft: number): string {
  const s = Math.max(0, Math.floor(secondsLeft));
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export const StudentExamRunnerModal: React.FC<StudentExamRunnerModalProps> = ({
  exam,
  student,
  existingSubmission,
  initialMode,
  isAdminPreview = false,
  onSubmissionComplete,
  showNotify,
  onClose
}) => {
  const { lang, t } = useLanguage();
  const [mode, setMode] = useState<'TAKE' | 'RESULT'>(
    initialMode === 'REVIEW' && existingSubmission ? 'RESULT' : 'TAKE'
  );
  const [answers, setAnswers] = useState<Record<string, StudentSubmittedAnswer>>({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [confirmSubmit, setConfirmSubmit] = useState(false);
  const [resultSubmission, setResultSubmission] = useState<ExamSubmission | undefined>(
    existingSubmission
  );

  const startedAtRef = useRef<number>(Date.now());
  const totalTimeSec = (exam.timeLimitMinutes || 0) > 0 ? exam.timeLimitMinutes * 60 : 0;
  const [secondsLeft, setSecondsLeft] = useState<number>(totalTimeSec);
  const autoSubmittedRef = useRef<boolean>(false);

  const answeredCount = useMemo(() => {
    let count = 0;
    for (const q of exam.questions) {
      const a = answers[q.id];
      if (!a) continue;
      if (q.type === 'MCQ' && typeof a.selectedOptionIndex === 'number') count++;
      else if (q.type === 'TRUE_FALSE' && typeof a.selectedBoolean === 'boolean') count++;
      else if (
        q.type === 'MATCHING' &&
        Array.isArray(q.matchPrompts) &&
        q.matchPrompts.length > 0 &&
        Array.isArray(a.matchingIndices) &&
        a.matchingIndices.length >= q.matchPrompts.length &&
        a.matchingIndices
          .slice(0, q.matchPrompts.length)
          .every((idxVal) => typeof idxVal === 'number' && idxVal >= 0)
      ) {
        count++;
      } else if (q.type === 'SHORT_ANSWER' && a.textAnswer && a.textAnswer.trim().length > 0) count++;
    }
    return count;
  }, [answers, exam.questions]);

  const submitExamAnswers = async (isTimerExpired = false) => {
    if (isAdminPreview) {
      showNotify(
        t(
          'በአድሚን እይታ ሁነታ ላይ ስለሆኑ የሙከራ መልስ ወደ ተማሪ መዝገብ አይላክም።',
          'Submission is disabled in Admin preview mode so student records are not altered.'
        ),
        'warning'
      );
      return;
    }
    if (isSubmitting) return;
    setIsSubmitting(true);

    const elapsedSec = Math.max(0, Math.round((Date.now() - startedAtRef.current) / 1000));

    try {
      const resp = await fetch('/api/exams/submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          examId: exam.id,
          studentUid: student.uid,
          studentId: student.id,
          answers,
          durationSeconds: elapsedSec
        })
      });
      const json = (await resp.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        submission?: ExamSubmission;
        gradeKeys?: string[];
        updatedBreakdown?: GradeBreakdown;
      };

      if (!resp.ok || !json.ok || !json.submission) {
        showNotify(
          json.error || t('ፈተናውን መላክ አልተቻለም። እባክዎ እንደገና ይሞክሩ።', 'Could not submit exam. Please retry.'),
          'error'
        );
        setIsSubmitting(false);
        setConfirmSubmit(false);
        return;
      }

      setResultSubmission(json.submission);
      setMode('RESULT');
      onSubmissionComplete(
        json.submission,
        json.gradeKeys || [],
        json.updatedBreakdown || { p1: 0, p2: 0, mid: 0, final: 0, att: 0 }
      );

      showNotify(
        isTimerExpired
          ? t(
              `⏱️ ሰዓቱ ስላለቀ ፈተናዎ በራስ-ሰር ተልኮ በ«${exam.targetCriterionLabel}» ተሞልቷል!`,
              `⏱️ Time expired — exam auto-submitted and graded into "${exam.targetCriterionLabel}"!`
            )
          : t(
              `✅ ፈተናዎ በራስ-ሰር ታርሞ በ«${exam.targetCriterionLabel}» ውጤትዎ ተሞልቷል!`,
              `✅ Exam auto-graded and saved to "${exam.targetCriterionLabel}"!`
            ),
        'success'
      );
    } catch (err: unknown) {
      showNotify(
        err instanceof Error
          ? err.message
          : t('የኔትወርክ ችግር ተከስቷል።', 'Network error while submitting exam.'),
        'error'
      );
    } finally {
      setIsSubmitting(false);
      setConfirmSubmit(false);
    }
  };

  // Optional countdown timer
  useEffect(() => {
    if (mode !== 'TAKE' || totalTimeSec <= 0 || isAdminPreview) return;
    const timer = setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          clearInterval(timer);
          if (!autoSubmittedRef.current) {
            autoSubmittedRef.current = true;
            void submitExamAnswers(true);
          }
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [mode, totalTimeSec, isAdminPreview]);

  return (
    <div className="fixed inset-0 bg-slate-900/70 backdrop-blur-xs z-50 flex items-center justify-center p-2 sm:p-4 overflow-y-auto">
      <div className="bg-white rounded-3xl shadow-2xl border border-slate-200 max-w-3xl w-full max-h-[94vh] flex flex-col overflow-hidden animate-in fade-in zoom-in-95 duration-200">
        {/* Header */}
        <div className="bg-gradient-to-r from-emerald-950 via-emerald-900 to-teal-900 text-white px-4 sm:px-6 py-4 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="p-2.5 rounded-2xl bg-amber-400 text-slate-950 shrink-0 shadow-sm">
              <ClipboardCheck className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-black truncate">{exam.title}</h3>
              <p className="text-[11px] text-emerald-100 truncate">
                {formatCourseTitle(exam.courseName, lang)} · {exam.targetCriterionLabel} (
                {exam.targetCriterionMax}%)
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {mode === 'TAKE' && totalTimeSec > 0 && (
              <span
                className={`px-3 py-1 rounded-xl text-xs font-mono font-black flex items-center gap-1.5 ${
                  secondsLeft <= 60
                    ? 'bg-rose-600 text-white animate-pulse'
                    : 'bg-amber-400 text-slate-950'
                }`}
              >
                <Clock className="w-3.5 h-3.5" />
                <span>{formatCountdown(secondsLeft)}</span>
              </span>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white cursor-pointer"
              title={t('ዝጋ', 'Close')}
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="p-4 sm:p-6 overflow-y-auto flex-1 space-y-5">
          {mode === 'TAKE' ? (
            <>
              {isAdminPreview && (
                <div className="bg-amber-50 border border-amber-300 text-amber-950 p-3 rounded-2xl text-xs font-semibold flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
                  <span>
                    {t(
                      'ይህ የአድሚን እይታ (Preview) ነው። የተማሪውን መልስ ላለመቀየር መላክ ታግዷል።',
                      'Admin Preview Mode — exam submission is disabled to protect student records.'
                    )}
                  </span>
                </div>
              )}

              {exam.instructions && (
                <div className="bg-sky-50 border border-sky-200 rounded-2xl p-3.5 text-xs text-sky-950 leading-relaxed">
                  <strong className="block text-sky-900 mb-0.5">
                    📌 {t('የመምህሩ መመሪያ:', 'Instructor Instructions:')}
                  </strong>
                  <span>{exam.instructions}</span>
                </div>
              )}

              {/* Progress bar */}
              <div className="bg-slate-50 border border-slate-200 rounded-2xl p-3 flex items-center justify-between gap-3">
                <span className="text-xs font-bold text-slate-700">
                  {t('የተመለሱ ጥያቄዎች:', 'Progress:')}{' '}
                  <strong className="font-mono text-emerald-800">
                    {answeredCount} / {exam.questions.length}
                  </strong>
                </span>
                <div className="flex-1 max-w-xs h-2 bg-slate-200 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-emerald-700 transition-all duration-300"
                    style={{
                      width: `${
                        exam.questions.length > 0
                          ? Math.round((answeredCount / exam.questions.length) * 100)
                          : 0
                      }%`
                    }}
                  />
                </div>
                <span className="text-[11px] font-mono font-bold text-slate-500">
                  {exam.totalPoints} {t('ነጥብ', 'pts')}
                </span>
              </div>

              {/* Questions */}
              <div className="space-y-4">
                {exam.questions.map((q, idx) => {
                  const ans = answers[q.id];
                  return (
                    <div
                      key={q.id}
                      className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs space-y-3"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <h4 className="text-xs sm:text-sm font-black text-slate-900 leading-snug">
                          <span className="inline-block mr-2 px-2 py-0.5 rounded-lg bg-emerald-100 text-emerald-900 font-mono text-xs">
                            {idx + 1}
                          </span>
                          {q.prompt}
                        </h4>
                        <span className="px-2 py-0.5 rounded-lg bg-slate-100 text-slate-700 text-[10px] font-mono font-bold shrink-0">
                          {q.points} {t('ነጥብ', 'pts')}
                        </span>
                      </div>

                      {q.type === 'MCQ' && Array.isArray(q.options) && (
                        <div className="grid grid-cols-1 gap-2">
                          {q.options.map((opt, optIdx) => {
                            const selected = ans?.selectedOptionIndex === optIdx;
                            return (
                              <button
                                key={optIdx}
                                type="button"
                                onClick={() =>
                                  setAnswers((prev) => ({
                                    ...prev,
                                    [q.id]: { questionId: q.id, selectedOptionIndex: optIdx }
                                  }))
                                }
                                className={`min-h-[44px] w-full text-left px-3.5 py-2.5 rounded-xl border text-xs sm:text-sm font-semibold flex items-center gap-3 transition-all cursor-pointer ${
                                  selected
                                    ? 'bg-emerald-50 border-emerald-600 text-emerald-950 ring-2 ring-emerald-500/40'
                                    : 'bg-slate-50/70 hover:bg-slate-100 border-slate-200 text-slate-800'
                                }`}
                              >
                                <span
                                  className={`w-7 h-7 rounded-lg text-xs font-black flex items-center justify-center shrink-0 ${
                                    selected
                                      ? 'bg-emerald-700 text-white'
                                      : 'bg-white border border-slate-300 text-slate-700'
                                  }`}
                                >
                                  {String.fromCharCode(65 + optIdx)}
                                </span>
                                <span className="flex-1">{opt}</span>
                              </button>
                            );
                          })}
                        </div>
                      )}

                      {q.type === 'TRUE_FALSE' && (
                        <div className="grid grid-cols-2 gap-2.5">
                          <button
                            type="button"
                            onClick={() =>
                              setAnswers((prev) => ({
                                ...prev,
                                [q.id]: { questionId: q.id, selectedBoolean: true }
                              }))
                            }
                            className={`min-h-[44px] rounded-xl border text-xs sm:text-sm font-black cursor-pointer transition-all ${
                              ans?.selectedBoolean === true
                                ? 'bg-emerald-700 text-white border-emerald-700 shadow-sm'
                                : 'bg-slate-50 hover:bg-slate-100 text-slate-800 border-slate-300'
                            }`}
                          >
                            ✓ {t('እውነት (True)', 'True')}
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setAnswers((prev) => ({
                                ...prev,
                                [q.id]: { questionId: q.id, selectedBoolean: false }
                              }))
                            }
                            className={`min-h-[44px] rounded-xl border text-xs sm:text-sm font-black cursor-pointer transition-all ${
                              ans?.selectedBoolean === false
                                ? 'bg-emerald-700 text-white border-emerald-700 shadow-sm'
                                : 'bg-slate-50 hover:bg-slate-100 text-slate-800 border-slate-300'
                            }`}
                          >
                            ✕ {t('ሐሰት (False)', 'False')}
                          </button>
                        </div>
                      )}

                      {q.type === 'MATCHING' &&
                        Array.isArray(q.matchPrompts) &&
                        Array.isArray(q.matchChoices) && (
                          <div className="space-y-3 bg-slate-50/80 border border-slate-200 rounded-xl p-3">
                            {/* Column B reference list */}
                            <div className="bg-white border border-indigo-100 rounded-xl p-2.5 space-y-1.5">
                              <span className="block text-[11px] font-black text-indigo-900">
                                {t('ረድፍ «ለ» (የመልስ ምርጫዎች)', 'Column B (Choices)')}
                              </span>
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                                {q.matchChoices.map((choiceText, cIdx) => (
                                  <div
                                    key={cIdx}
                                    className="flex items-start gap-2 text-xs text-slate-800 bg-slate-50 px-2.5 py-1.5 rounded-lg border border-slate-200"
                                  >
                                    <span className="w-5 h-5 rounded-md bg-indigo-700 text-white text-[10px] font-black flex items-center justify-center shrink-0 mt-0.5">
                                      {String.fromCharCode(65 + cIdx)}
                                    </span>
                                    <span className="font-semibold leading-snug">{choiceText}</span>
                                  </div>
                                ))}
                              </div>
                            </div>

                            {/* Column A prompts + match dropdowns */}
                            <div className="space-y-2">
                              <span className="block text-[11px] font-black text-emerald-900">
                                {t('ረድፍ «ሀ» (እያንዳንዱን ከተዛማጁ «ለ» ጋር ይምረጡ)', 'Column A (Select the matching choice from Column B)')}
                              </span>
                              {q.matchPrompts.map((promptItem, pIdx) => {
                                const currentArr = Array.isArray(ans?.matchingIndices)
                                  ? ans.matchingIndices
                                  : [];
                                const selectedChoiceIdx =
                                  typeof currentArr[pIdx] === 'number' ? currentArr[pIdx] : -1;
                                return (
                                  <div
                                    key={pIdx}
                                    className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-white border border-slate-200 rounded-xl p-2.5"
                                  >
                                    <div className="flex items-start gap-2 text-xs font-bold text-slate-900 flex-1">
                                      <span className="px-2 py-0.5 rounded-md bg-emerald-100 text-emerald-900 font-mono text-[11px] shrink-0">
                                        {pIdx + 1}
                                      </span>
                                      <span className="leading-snug pt-0.5">{promptItem}</span>
                                    </div>
                                    <select
                                      value={selectedChoiceIdx >= 0 ? String(selectedChoiceIdx) : ''}
                                      onChange={(e) => {
                                        const valStr = e.target.value;
                                        const nextVal = valStr === '' ? -1 : Number(valStr);
                                        setAnswers((prev) => {
                                          const prevEntry = prev[q.id];
                                          const nextIndices = Array.from(
                                            { length: q.matchPrompts?.length || 0 },
                                            (_, idxPos) =>
                                              Array.isArray(prevEntry?.matchingIndices) &&
                                              typeof prevEntry.matchingIndices[idxPos] === 'number'
                                                ? prevEntry.matchingIndices[idxPos]
                                                : -1
                                          );
                                          nextIndices[pIdx] = nextVal;
                                          return {
                                            ...prev,
                                            [q.id]: {
                                              questionId: q.id,
                                              matchingIndices: nextIndices
                                            }
                                          };
                                        });
                                      }}
                                      className={`sm:w-64 min-h-[40px] px-3 py-1.5 rounded-xl border text-xs font-bold cursor-pointer focus:outline-none focus:ring-2 focus:ring-emerald-700 ${
                                        selectedChoiceIdx >= 0
                                          ? 'bg-emerald-50 border-emerald-500 text-emerald-950'
                                          : 'bg-slate-50 border-slate-300 text-slate-700'
                                      }`}
                                    >
                                      <option value="">
                                        {t('— ተዛማጅ ምረጥ —', '— Select Match —')}
                                      </option>
                                      {q.matchChoices?.map((chTxt, cIdx) => (
                                        <option key={cIdx} value={String(cIdx)}>
                                          {String.fromCharCode(65 + cIdx)}. {chTxt}
                                        </option>
                                      ))}
                                    </select>
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        )}

                      {q.type === 'SHORT_ANSWER' && (
                        <input
                          type="text"
                          value={ans?.textAnswer || ''}
                          onChange={(e) =>
                            setAnswers((prev) => ({
                              ...prev,
                              [q.id]: { questionId: q.id, textAnswer: e.target.value }
                            }))
                          }
                          placeholder={t('መልስዎን እዚህ ይጻፉ...', 'Type your short answer here...')}
                          className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-300 bg-slate-50 focus:bg-white text-xs sm:text-sm font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-700"
                        />
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Submit footer */}
              <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="text-xs text-slate-600">
                  {answeredCount < exam.questions.length ? (
                    <span className="text-amber-800 font-bold">
                      ⚠️{' '}
                      {t(
                        `ገና ${exam.questions.length - answeredCount} ጥያቄ(ዎች) አልተመለሱም።`,
                        `${exam.questions.length - answeredCount} question(s) still unanswered.`
                      )}
                    </span>
                  ) : (
                    <span className="text-emerald-800 font-bold">
                      ✓ {t('ሁሉም ጥያቄዎች ተመልሰዋል!', 'All questions answered!')}
                    </span>
                  )}
                </div>

                {!confirmSubmit ? (
                  <button
                    type="button"
                    disabled={isSubmitting || isAdminPreview}
                    onClick={() => setConfirmSubmit(true)}
                    className="min-h-[44px] inline-flex items-center justify-center gap-2 bg-emerald-800 hover:bg-emerald-900 disabled:opacity-50 text-white text-xs sm:text-sm font-black px-5 py-2.5 rounded-xl shadow-md cursor-pointer"
                  >
                    <Send className="w-4 h-4" />
                    <span>{t('ፈተናውን ጨርሼ ላክ (Submit)', 'Finish & Submit Exam')}</span>
                  </button>
                ) : (
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-black text-rose-800">
                      {t('እርግጠኛ ነዎት?', 'Confirm final submit?')}
                    </span>
                    <button
                      type="button"
                      onClick={() => setConfirmSubmit(false)}
                      className="px-3 py-2 rounded-xl bg-white border border-slate-300 text-xs font-bold text-slate-700 cursor-pointer"
                    >
                      {t('ተመለስ', 'Back')}
                    </button>
                    <button
                      type="button"
                      disabled={isSubmitting}
                      onClick={() => void submitExamAnswers(false)}
                      className="min-h-[40px] inline-flex items-center gap-1.5 bg-amber-500 hover:bg-amber-600 text-slate-950 text-xs font-black px-4 py-2 rounded-xl shadow-sm cursor-pointer"
                    >
                      {isSubmitting ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <CheckCircle2 className="w-4 h-4" />
                      )}
                      <span>{t('አዎ፣ መልሴን ላክና አርም', 'Yes, Submit & Grade')}</span>
                    </button>
                  </div>
                )}
              </div>
            </>
          ) : (
            /* RESULT & AUTO-CORRECTION VIEW */
            resultSubmission && (
              <div className="space-y-5">
                <div className="bg-gradient-to-br from-emerald-900 to-slate-900 text-white rounded-3xl p-5 sm:p-6 shadow-md flex flex-col sm:flex-row items-center justify-between gap-4">
                  <div className="space-y-1 text-center sm:text-left">
                    <div className="inline-flex items-center gap-1.5 text-amber-300 text-xs font-black">
                      <ShieldCheck className="w-4 h-4" />
                      <span>{t('ፈተናው ተመዝግቦ በራስ-ሰር ታርሟል', 'Exam Submitted & Auto-Graded')}</span>
                    </div>
                    <h4 className="text-lg sm:text-xl font-black text-white">
                      {student.name} ({student.id})
                    </h4>
                    <p className="text-xs text-emerald-100">
                      {exam.showScoreAfterSubmit
                        ? t(
                            `ውጤትዎ በ«${resultSubmission.targetCriterionLabel}» (${resultSubmission.targetCriterionMax}%) አምድ ውስጥ በራስ-ሰር ተሞልቷል።`,
                            `Your score has been auto-filled into "${resultSubmission.targetCriterionLabel}" (${resultSubmission.targetCriterionMax}%).`
                          )
                        : t(
                            'መልስዎ በተሳካ ሁኔታ ተመዝግቦ በመምህሩ ውጤት መዝገብ ውስጥ ተሞልቷል።',
                            'Your exam was successfully recorded and auto-filled into the course gradebook.'
                          )}
                    </p>
                  </div>

                  {exam.showScoreAfterSubmit && (
                    <div className="flex items-center gap-3 shrink-0">
                      <div className="bg-white/10 border border-white/15 rounded-2xl px-4 py-3 text-center">
                        <span className="block text-[10px] text-emerald-200 font-bold uppercase">
                          {t('ጥሬ ውጤት', 'Raw Score')}
                        </span>
                        <span className="text-xl font-mono font-black text-white">
                          {resultSubmission.earnedPoints}/{resultSubmission.totalPoints}
                        </span>
                        <span className="block text-[10px] font-mono text-amber-300 font-bold">
                          {resultSubmission.percentage}%
                        </span>
                      </div>

                      <div className="bg-amber-400 text-slate-950 rounded-2xl px-4 py-3 text-center shadow-md">
                        <span className="block text-[10px] font-black uppercase">
                          {resultSubmission.targetCriterionLabel}
                        </span>
                        <span className="text-2xl font-mono font-black">
                          {resultSubmission.scaledScore}
                        </span>
                        <span className="block text-[10px] font-mono font-bold">
                          / {resultSubmission.targetCriterionMax}%
                        </span>
                      </div>
                    </div>
                  )}
                </div>

                {exam.showScoreAfterSubmit ? (
                  <div className="space-y-2.5">
                    <h5 className="text-xs sm:text-sm font-black text-slate-900 flex items-center gap-1.5">
                      <Award className="w-4 h-4 text-emerald-700" />
                      <span>{t('የጥያቄዎች ዝርዝር እርማት (Question-by-Question Corrections)', 'Question-by-Question Review')}</span>
                    </h5>
                    {resultSubmission.gradedItems.map((item, idx) => (
                      <div
                        key={item.questionId || idx}
                        className={`rounded-2xl border p-3.5 text-xs space-y-1.5 ${
                          item.isCorrect
                            ? 'bg-emerald-50/70 border-emerald-200'
                            : 'bg-rose-50/70 border-rose-200'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <p className="font-bold text-slate-900">
                            {idx + 1}. {item.prompt}
                          </p>
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-black shrink-0 ${
                              item.isCorrect
                                ? 'bg-emerald-700 text-white'
                                : 'bg-rose-600 text-white'
                            }`}
                          >
                            {item.isCorrect ? (
                              <CheckCircle2 className="w-3 h-3" />
                            ) : (
                              <XCircle className="w-3 h-3" />
                            )}
                            {item.earnedPoints}/{item.maxPoints}
                          </span>
                        </div>
                        <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px]">
                          <span className="text-slate-700">
                            {t('የእርስዎ መልስ:', 'Your Answer:')}{' '}
                            <strong className={item.isCorrect ? 'text-emerald-900' : 'text-rose-900'}>
                              {item.studentAnswerDisplay}
                            </strong>
                          </span>
                          {item.correctAnswerDisplay && (
                            <span className="text-emerald-900">
                              {t('ትክክለኛ መልስ:', 'Correct Answer:')}{' '}
                              <strong>{item.correctAnswerDisplay}</strong>
                            </span>
                          )}
                        </div>
                        {item.explanation && (
                          <p className="text-[11px] text-slate-600 italic bg-white/80 px-2.5 py-1.5 rounded-xl border border-slate-200">
                            💡 {item.explanation}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="bg-slate-50 border border-slate-200 rounded-2xl p-5 text-center text-xs text-slate-600">
                    {t(
                      'ዝርዝር እርማትና ውጤት በመምህሩ ወይም በአድሚኑ ሲፈቀድ ይታያል።',
                      'Detailed score breakdown and corrections will be shown once released by the instructor.'
                    )}
                  </div>
                )}

                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={onClose}
                    className="px-5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold cursor-pointer"
                  >
                    {t('ወደ ገጼ ተመለስ', 'Back to My Portal')}
                  </button>
                </div>
              </div>
            )
          )}
        </div>
      </div>
    </div>
  );
};
