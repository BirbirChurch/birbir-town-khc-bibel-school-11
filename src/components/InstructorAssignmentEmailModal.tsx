import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  Calendar,
  CheckCircle2,
  CheckSquare,
  ExternalLink,
  Mail,
  RefreshCw,
  Send,
  Square,
  X
} from 'lucide-react';
import { Course, TeacherProfile } from '../types.ts';
import { sendSchoolEmailNotification } from '../utils/clientContext.ts';
import {
  buildTeacherScheduleSummaryEmail,
  findTeacherEmail
} from '../utils/teacherAssignmentEmail.ts';
import {
  formatCalendarYear,
  formatCourseTitle,
  formatProgram,
  formatSchedule,
  formatSemester,
  useLanguage
} from '../utils/i18n.tsx';

interface InstructorAssignmentEmailModalProps {
  teachers: string[];
  courses: Course[];
  teacherProfiles: TeacherProfile[];
  availableYears: string[];
  currentYear: string;
  currentSemester: string;
  initialTeacher?: string;
  initialCourseId?: string;
  initialYearFilter?: string;
  initialSemesterFilter?: string;
  senderName: string;
  senderRole: 'ADMIN' | 'DEAN' | 'REGISTRAR';
  onClose: () => void;
  showNotify: (msg: string, type?: 'success' | 'error' | 'warning' | 'info') => void;
}

export const InstructorAssignmentEmailModal: React.FC<InstructorAssignmentEmailModalProps> = ({
  teachers,
  courses,
  teacherProfiles,
  availableYears,
  currentYear,
  currentSemester,
  initialTeacher,
  initialCourseId,
  initialYearFilter,
  initialSemesterFilter,
  senderName,
  senderRole,
  onClose,
  showNotify
}) => {
  const { lang, t } = useLanguage();

  const activeTeachers = useMemo(
    () => teachers.filter((item) => item && !item.includes('—')),
    [teachers]
  );

  const initialCourseObj = useMemo(
    () => (initialCourseId ? courses.find((c) => c.id === initialCourseId) : undefined),
    [courses, initialCourseId]
  );

  const [selectedTeacher, setSelectedTeacher] = useState<string>(() => {
    if (initialCourseObj?.teacher && !initialCourseObj.teacher.includes('—')) {
      return initialCourseObj.teacher;
    }
    if (initialTeacher && !initialTeacher.includes('—')) return initialTeacher;
    return activeTeachers[0] || '';
  });

  const getCourseYear = (c: Course): string => {
    if (c.academicYear) return c.academicYear;
    const sched = c.schedule || '';
    const match = sched.match(/20\d{2}/);
    if (match) return match[0];
    if (c.id.startsWith('dip_sem1') || c.id.startsWith('dip_sem2') || c.id.includes('2018')) return '2018';
    return '2019';
  };

  const getCourseSem = (c: Course): string => {
    if (c.semester) return c.semester;
    const sched = c.schedule || '';
    if (sched.includes('2ኛ') || c.id.includes('sem2') || c.id.includes('sem4')) return '2';
    return '1';
  };

  const [selectedYear, setSelectedYear] = useState<string>(() => {
    if (initialCourseObj) return getCourseYear(initialCourseObj);
    if (initialYearFilter) return initialYearFilter;
    return currentYear || 'ALL';
  });

  const [selectedSemester, setSelectedSemester] = useState<string>(() => {
    if (initialCourseObj) return getCourseSem(initialCourseObj);
    if (initialSemesterFilter) return initialSemesterFilter;
    return 'ALL';
  });

  const yearOptions = useMemo(() => {
    const set = new Set<string>([currentYear, ...availableYears, '2018', '2019', '2020']);
    courses.forEach((c) => set.add(getCourseYear(c)));
    return Array.from(set).filter(Boolean).sort();
  }, [availableYears, courses, currentYear]);

  // Courses belonging to the selected instructor filtered by Academic Year & Semester
  const instructorAllCourses = useMemo(
    () => courses.filter((c) => c.teacher === selectedTeacher),
    [courses, selectedTeacher]
  );

  const matchingCourses = useMemo(() => {
    return instructorAllCourses.filter((c) => {
      const yOk = selectedYear === 'ALL' || getCourseYear(c) === selectedYear;
      const sOk = selectedSemester === 'ALL' || getCourseSem(c) === selectedSemester;
      return yOk && sOk;
    });
  }, [instructorAllCourses, selectedYear, selectedSemester]);

  const [selectedCourseIds, setSelectedCourseIds] = useState<string[]>(() => {
    if (initialCourseId) return [initialCourseId];
    return [];
  });

  // Sync selectedCourseIds when teacher, year, or semester changes (unless preserving initialCourseId on first mount)
  const [initializedCourseFlag, setInitializedCourseFlag] = useState<boolean>(Boolean(initialCourseId));

  useEffect(() => {
    if (initializedCourseFlag) {
      setInitializedCourseFlag(false);
      return;
    }
    setSelectedCourseIds(matchingCourses.map((c) => c.id));
  }, [selectedTeacher, selectedYear, selectedSemester, matchingCourses.length]);

  const selectedCoursesList = useMemo(
    () => matchingCourses.filter((c) => selectedCourseIds.includes(c.id)),
    [matchingCourses, selectedCourseIds]
  );

  const teacherEmail = useMemo(
    () => findTeacherEmail(selectedTeacher, teacherProfiles),
    [selectedTeacher, teacherProfiles]
  );

  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [customEdited, setCustomEdited] = useState(false);
  const [sending, setSending] = useState(false);
  const [lastResult, setLastResult] = useState<{ status: string; detail: string } | null>(null);

  const regenerateTemplate = (force = false) => {
    if (customEdited && !force) return;
    if (selectedCoursesList.length === 0) {
      const yrLabel = selectedYear === 'ALL' ? t('ሁሉም ዓመታት', 'All Years') : formatCalendarYear(selectedYear, lang);
      setSubject(
        t(
          `የትምህርት ምደባ ማሳወቂያ — ${selectedTeacher} (${yrLabel})`,
          `Teaching Assignment Notice — ${selectedTeacher} (${yrLabel})`
        )
      );
      setMessage(
        t(
          `ሰላም ${selectedTeacher}፣\n\nበ${yrLabel} የትምህርት ዘመን ስለተመደቡበት ትምህርት እባክዎ ከጽሕፈት ቤት ጋር ይነጋገሩ።`,
          `Dear ${selectedTeacher},\n\nPlease contact the Academic Office regarding your teaching assignment for ${yrLabel}.`
        )
      );
      return;
    }

    const built = buildTeacherScheduleSummaryEmail({
      teacherName: selectedTeacher,
      courses: selectedCoursesList,
      fallbackYear: selectedYear !== 'ALL' ? selectedYear : currentYear,
      fallbackSemester: selectedSemester !== 'ALL' ? selectedSemester : currentSemester,
      lang
    });
    setSubject(built.subject);
    setMessage(built.message);
  };

  useEffect(() => {
    regenerateTemplate(false);
  }, [selectedTeacher, selectedYear, selectedSemester, selectedCourseIds.join(','), lang]);

  const toggleCourseId = (id: string) => {
    setSelectedCourseIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleSelectAllCourses = () => {
    if (selectedCourseIds.length === matchingCourses.length) {
      setSelectedCourseIds([]);
    } else {
      setSelectedCourseIds(matchingCourses.map((c) => c.id));
    }
  };

  const buildMailtoHref = () => {
    if (!teacherEmail) return '#';
    return `mailto:${encodeURIComponent(teacherEmail)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(message)}`;
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!teacherEmail) {
      showNotify(
        t(
          `ለ"${selectedTeacher}" ኢሜይል አልተመዘገበም፤ በ«የመምህራን ፕሮፋይል» ውስጥ ኢሜይላቸውን ያያይዙ።`,
          `No email attached for "${selectedTeacher}". Add their email in Teacher Profiles first.`
        ),
        'error'
      );
      return;
    }
    if (selectedCoursesList.length === 0) {
      showNotify(
        t('እባክዎ ቢያንስ አንድ የትምህርት ዓይነት ይምረጡ!', 'Please select at least one course to include in the notice!'),
        'warning'
      );
      return;
    }
    if (!subject.trim() || !message.trim()) {
      showNotify(t('እባክዎ ርዕስ እና መልዕክት ያስገቡ!', 'Please enter subject and message!'), 'error');
      return;
    }

    setSending(true);
    setLastResult(null);
    try {
      const resp = await sendSchoolEmailNotification({
        recipients: [{ name: selectedTeacher, email: teacherEmail, role: 'TEACHER' }],
        subject: subject.trim(),
        message: message.trim(),
        senderName,
        senderRole
      });

      if (resp.ok && resp.sentCount > 0) {
        const msg = t(
          `✉️ ለመምህር "${selectedTeacher}" (${teacherEmail}) የ${selectedCoursesList.length} ኮርስ ምደባና የቀን ማሳወቂያ ተልኳል!`,
          `✉️ Assignment & schedule notice for ${selectedCoursesList.length} course(s) sent to ${selectedTeacher} (${teacherEmail})!`
        );
        setLastResult({ status: 'SENT', detail: msg });
        showNotify(msg, 'success');
      } else if (resp.status === 'PENDING_CONFIG') {
        const msg = t(
          'የሰርቨር ኢሜይል መላኪያ አልተዋቀረም፤ ከታች «በኢሜይል መተግበሪያ ክፈት» የሚለውን ተጠቅመው መላክ ይችላሉ።',
          'Server email is not configured yet; use "Open in Mail App" below to send.'
        );
        setLastResult({ status: 'PENDING_CONFIG', detail: msg });
        showNotify(msg, 'warning');
      } else {
        const msg = t(
          `መላክ አልተቻለም፦ ${resp.error || 'Delivery failed'}`,
          `Delivery failed: ${resp.error || 'Delivery failed'}`
        );
        setLastResult({ status: 'FAILED', detail: msg });
        showNotify(msg, 'error');
      }
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-slate-950/75 backdrop-blur-xs z-50 flex items-center justify-center p-2.5 sm:p-4 no-print overflow-y-auto">
      <div className="bg-white rounded-3xl shadow-2xl max-w-2xl w-full overflow-hidden border border-slate-200 max-h-[93vh] flex flex-col my-auto">
        {/* Header */}
        <div className="bg-gradient-to-r from-emerald-950 via-slate-900 to-sky-950 text-white p-4.5 flex justify-between items-center shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="p-2 rounded-xl bg-amber-400/20 border border-amber-400/40 shrink-0">
              <Mail className="w-5 h-5 text-amber-300" />
            </div>
            <div className="min-w-0">
              <h3 className="font-bold text-sm sm:text-base truncate">
                {t('ለመምህር የትምህርት ዘመንና ዓይነት ምደባ ኢሜይል መላኪያ', 'Selective Instructor Course & Year Email Notice')}
              </h3>
              <p className="text-[11px] text-emerald-200 truncate">
                {t(
                  'የትምህርት ዘመኑን፣ ሴሚስተሩን እና የሚመደበውን የትምህርት ዓይነት ለይተው ይምረጡ',
                  'Pick the exact Academic Year, Semester, and Course(s) to notify the instructor'
                )}
              </p>
            </div>
          </div>
          <button type="button" onClick={onClose} className="text-slate-300 hover:text-white cursor-pointer p-1">
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSend} className="p-4 sm:p-5 space-y-4 text-xs overflow-y-auto flex-1">
          {/* Step 1: Select Instructor + Academic Year + Semester */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-slate-50 p-3.5 rounded-2xl border border-slate-200">
            <div className="sm:col-span-1">
              <label className="block font-bold text-slate-700 mb-1">
                {t('1. መምህር ይምረጡ', '1. Instructor')}
              </label>
              <select
                value={selectedTeacher}
                onChange={(e) => {
                  setSelectedTeacher(e.target.value);
                  setCustomEdited(false);
                }}
                className="w-full p-2.5 border rounded-xl bg-white border-slate-300 font-bold text-slate-900 focus:ring-2 focus:ring-emerald-700 cursor-pointer"
              >
                {activeTeachers.map((tName) => (
                  <option key={tName} value={tName}>
                    {tName}
                  </option>
                ))}
              </select>
              <p className="text-[10px] mt-1 font-mono truncate">
                {teacherEmail ? (
                  <span className="text-sky-700 font-bold">✉️ {teacherEmail}</span>
                ) : (
                  <span className="text-rose-600 font-bold">
                    {t('⚠️ ኢሜይል አልተመዘገበም', '⚠️ No email attached')}
                  </span>
                )}
              </p>
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1 flex items-center gap-1">
                <Calendar className="w-3.5 h-3.5 text-amber-600" />
                <span>{t('2. የትምህርት ዘመን (ዓ.ም)', '2. Academic Year')}</span>
              </label>
              <select
                value={selectedYear}
                onChange={(e) => {
                  setSelectedYear(e.target.value);
                  setCustomEdited(false);
                }}
                className="w-full p-2.5 border rounded-xl bg-white border-amber-300 font-bold text-amber-950 focus:ring-2 focus:ring-amber-500 cursor-pointer"
              >
                <option value="ALL">{t('ሁሉም ዓመታት (All Years)', 'All Years')}</option>
                {yearOptions.map((y) => (
                  <option key={y} value={y}>
                    {formatCalendarYear(y, lang)}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1">
                {t('3. ሴሚስተር', '3. Semester')}
              </label>
              <select
                value={selectedSemester}
                onChange={(e) => {
                  setSelectedSemester(e.target.value);
                  setCustomEdited(false);
                }}
                className="w-full p-2.5 border rounded-xl bg-white border-indigo-200 font-bold text-indigo-950 focus:ring-2 focus:ring-indigo-500 cursor-pointer"
              >
                <option value="ALL">{t('ሁሉም ሴሚስተሮች', 'All Semesters')}</option>
                <option value="1">{formatSemester('1', lang)}</option>
                <option value="2">{formatSemester('2', lang)}</option>
              </select>
            </div>
          </div>

          {/* Step 2: Select Specific Course(s) */}
          <div className="border border-slate-200 rounded-2xl p-3.5 space-y-2.5 bg-white">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-extrabold text-slate-800 flex items-center gap-1.5">
                <BookOpen className="w-4 h-4 text-emerald-700" />
                <span>
                  {t('4. የሚላኩ የትምህርት ዓይነቶችን ይምረጡ', '4. Select Specific Course(s) to Notify')} ({selectedCoursesList.length}/{matchingCourses.length})
                </span>
              </span>

              {matchingCourses.length > 0 && (
                <button
                  type="button"
                  onClick={handleSelectAllCourses}
                  className="text-[11px] font-bold text-indigo-700 hover:bg-indigo-50 px-2.5 py-1 rounded-lg border border-indigo-200 cursor-pointer"
                >
                  {selectedCourseIds.length === matchingCourses.length
                    ? t('ምርጫውን አጽዳ', 'Unselect All')
                    : t('ሁሉንም ምረጥ', 'Select All')}
                </button>
              )}
            </div>

            {matchingCourses.length === 0 ? (
              <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-center space-y-1">
                <p className="font-bold">
                  {t(
                    `ለመምህር "${selectedTeacher}" በተመረጠው ዓመት/ሴሚስተር የተመደበ ኮርስ አልተገኘም።`,
                    `No courses assigned to "${selectedTeacher}" for the selected Academic Year / Semester.`
                  )}
                </p>
                {instructorAllCourses.length > 0 && (
                  <p className="text-[11px] opacity-85">
                    {t(
                      `ይህ መምህር በሌሎች ዓመታት/ሴሚስተሮች ${instructorAllCourses.length} ኮርስ(ሶች) አሉት — "ሁሉም ዓመታት" ወይም ትክክለኛውን ዓመት ይምረጡ።`,
                      `This instructor has ${instructorAllCourses.length} course(s) in other terms — switch Year/Semester filter above.`
                    )}
                  </p>
                )}
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-1.5 max-h-44 overflow-y-auto pr-1">
                {matchingCourses.map((c) => {
                  const checked = selectedCourseIds.includes(c.id);
                  const cYear = getCourseYear(c);
                  const cSem = getCourseSem(c);
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => {
                        toggleCourseId(c.id);
                        setCustomEdited(false);
                      }}
                      className={`w-full text-left p-2.5 rounded-xl border transition-all flex items-start gap-2.5 cursor-pointer ${
                        checked
                          ? 'bg-emerald-50/90 border-emerald-300 text-emerald-950'
                          : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
                      }`}
                    >
                      {checked ? (
                        <CheckSquare className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                      ) : (
                        <Square className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-bold text-slate-900">{formatCourseTitle(c.name, lang)}</span>
                          <span
                            className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                              c.program === 'Degree'
                                ? 'bg-indigo-100 text-indigo-800'
                                : 'bg-emerald-100 text-emerald-800'
                            }`}
                          >
                            {formatProgram(c.program, lang)}
                          </span>
                          <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 text-[10px] font-mono font-bold">
                            {formatCalendarYear(cYear, lang)} · {formatSemester(cSem, lang)}
                          </span>
                        </div>
                        <p className="text-[11px] opacity-85 mt-0.5">
                          📅 {t('ቀን/ሰሌዳ:', 'Schedule:')} <strong>{c.schedule ? formatSchedule(c.schedule, lang) : t('አልተወሰነም', 'TBD')}</strong> • {c.credits || 3} {t('ክሬዲት', 'Credits')}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Step 3: Subject & Body Preview */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <label className="font-bold text-slate-700">
                {t('የመልዕክቱ ርዕስ (Subject)', 'Email Subject')}
              </label>
              <button
                type="button"
                onClick={() => {
                  setCustomEdited(false);
                  regenerateTemplate(true);
                }}
                className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 hover:text-emerald-900 cursor-pointer"
              >
                <RefreshCw className="w-3 h-3" />
                <span>{t('ቅጹን አድስ', 'Refresh Template')}</span>
              </button>
            </div>
            <input
              type="text"
              value={subject}
              onChange={(e) => {
                setCustomEdited(true);
                setSubject(e.target.value);
              }}
              maxLength={160}
              required
              className="w-full p-2.5 border rounded-xl bg-slate-50 border-slate-300 focus:bg-white focus:ring-2 focus:ring-emerald-700 font-semibold"
            />

            <div>
              <label className="block font-bold text-slate-700 mb-1">
                {t('የኢሜይል መልዕክት (Message Preview)', 'Email Message Content')}
              </label>
              <textarea
                value={message}
                onChange={(e) => {
                  setCustomEdited(true);
                  setMessage(e.target.value);
                }}
                rows={7}
                maxLength={4000}
                required
                className="w-full p-3 border rounded-xl bg-slate-50 border-slate-300 focus:bg-white focus:ring-2 focus:ring-emerald-700 leading-relaxed font-medium"
              />
            </div>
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

          {/* Footer Buttons */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
            {teacherEmail ? (
              <a
                href={buildMailtoHref()}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-300 bg-slate-50 hover:bg-slate-100 text-slate-700 font-bold text-[11px] min-h-[40px]"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>{t('በኢሜይል መተግበሪያ ክፈት', 'Open in Mail App')}</span>
              </a>
            ) : (
              <span className="text-[11px] text-rose-700 font-bold">
                {t('በ«የመምህራን ፕሮፋይል» ኢሜይል ያያይዙ', 'Attach email in Teacher Profiles')}
              </span>
            )}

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
                disabled={sending || !teacherEmail || selectedCoursesList.length === 0}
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
