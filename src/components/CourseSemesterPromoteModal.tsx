import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  ArrowRightLeft,
  BookOpen,
  Calendar,
  CheckCircle2,
  CheckSquare,
  Copy,
  Layers,
  MoveRight,
  Sparkles,
  UserCheck,
  X
} from 'lucide-react';
import { Course, ProgramType } from '../types.ts';
import {
  DEGREE_PRIOR_DIPLOMA_CURRICULUM,
  DIPLOMA_CURRICULUM,
  REGULAR_DEGREE_CURRICULUM
} from '../data/curriculumCourses.ts';
import {
  importCurriculumCoursesToSemester,
  promoteCoursesToSemester,
  resolveCourseAcademicYear,
  resolveCourseSemester
} from '../utils/coursePromotion.ts';
import {
  formatCalendarYear,
  formatCourseTitle,
  formatProgram,
  formatSemester,
  formatTeacherDisplay,
  useLanguage
} from '../utils/i18n.tsx';

interface CourseSemesterPromoteModalProps {
  isOpen: boolean;
  onClose: () => void;
  courses: Course[];
  preselectedCourseIds?: string[];
  currentYear: string;
  currentSemester: string;
  availableYears: string[];
  initialSourceYear?: string;
  initialSourceSemester?: string;
  onSaveCourses: (updatedCourses: Course[]) => void;
  onSwitchSemester?: (semester: string) => void;
  onPromotionComplete?: (targetYear: string, targetSemester: string) => void;
  showNotify: (msg: string, type?: 'success' | 'error' | 'warning' | 'info') => void;
}

type CurriculumTrackKey = 'DIPLOMA' | 'DEGREE_PRIOR' | 'DEGREE_REGULAR';

export const CourseSemesterPromoteModal: React.FC<CourseSemesterPromoteModalProps> = ({
  isOpen,
  onClose,
  courses,
  preselectedCourseIds = [],
  currentYear,
  currentSemester,
  availableYears,
  initialSourceYear,
  initialSourceSemester,
  onSaveCourses,
  onSwitchSemester,
  onPromotionComplete,
  showNotify
}) => {
  const { lang, t } = useLanguage();
  const [activeTab, setActiveTab] = useState<'existing' | 'curriculum'>('existing');

  // Shared target settings
  const defaultYear =
    initialSourceYear && initialSourceYear !== 'ALL' ? initialSourceYear : currentYear || '2019';
  const defaultSourceSem =
    initialSourceSemester && initialSourceSemester !== 'ALL' ? initialSourceSemester : '1';

  const [sourceYear, setSourceYear] = useState<string>(defaultYear);
  const [sourceSemester, setSourceSemester] = useState<string>(defaultSourceSem);
  const [sourceProgram, setSourceProgram] = useState<'ALL' | ProgramType>('ALL');

  const [targetYear, setTargetYear] = useState<string>(defaultYear);
  const [targetSemester, setTargetSemester] = useState<string>('2');
  const [mode, setMode] = useState<'COPY' | 'MOVE'>('COPY');
  const [keepInstructors, setKeepInstructors] = useState<boolean>(true);
  const [skipDuplicates, setSkipDuplicates] = useState<boolean>(true);
  const [customSchedule, setCustomSchedule] = useState<string>(`${defaultYear} ዓ.ም — 2ኛ ሴሚስተር`);
  const [isScheduleCustomEdited, setIsScheduleCustomEdited] = useState<boolean>(false);
  const [switchActiveSemester, setSwitchActiveSemester] = useState<boolean>(false);

  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  // Curriculum tab state
  const [curriculumTrack, setCurriculumTrack] = useState<CurriculumTrackKey>('DIPLOMA');
  const [curriculumSemIndex, setCurriculumSemIndex] = useState<number>(2);
  const [selectedCurriculumCodes, setSelectedCurriculumCodes] = useState<string[]>([]);

  const yearOptions = useMemo(
    () => Array.from(new Set([currentYear, ...availableYears, '2018', '2019', '2020', '2021'])).filter(Boolean),
    [currentYear, availableYears]
  );

  // Reset modal defaults cleanly when opened
  useEffect(() => {
    if (!isOpen) return;
    const yr =
      initialSourceYear && initialSourceYear !== 'ALL' ? initialSourceYear : currentYear || '2019';
    const srcSem =
      initialSourceSemester && initialSourceSemester !== 'ALL' ? initialSourceSemester : '1';
    setSourceYear(yr);
    setSourceSemester(srcSem);
    setSourceProgram('ALL');
    setTargetYear(yr);
    setTargetSemester('2');
    setMode('COPY');
    setKeepInstructors(true);
    setSkipDuplicates(true);
    setIsScheduleCustomEdited(false);
    setCustomSchedule(`${yr} ዓ.ም — 2ኛ ሴሚስተር`);
    setSwitchActiveSemester(false);

    if (preselectedCourseIds.length > 0) {
      setSelectedIds(preselectedCourseIds);
      setActiveTab('existing');
    } else {
      const initialMatching = courses
        .filter(
          (c) =>
            resolveCourseAcademicYear(c, yr) === yr &&
            resolveCourseSemester(c) === srcSem
        )
        .map((c) => c.id);
      setSelectedIds(initialMatching);
    }
  }, [isOpen, initialSourceYear, initialSourceSemester, currentYear, preselectedCourseIds, courses]);

  // Auto-update schedule label when targetYear / targetSemester changes unless manually overridden
  useEffect(() => {
    if (!isScheduleCustomEdited) {
      setCustomSchedule(`${targetYear} ዓ.ም — ${targetSemester}ኛ ሴሚስተር`);
    }
  }, [targetYear, targetSemester, isScheduleCustomEdited]);

  const filteredSourceCourses = useMemo(() => {
    return courses.filter((c) => {
      const yr = resolveCourseAcademicYear(c, currentYear || '2019');
      const sem = resolveCourseSemester(c);
      if (sourceYear !== 'ALL' && yr !== sourceYear) return false;
      if (sourceSemester !== 'ALL' && sem !== sourceSemester) return false;
      if (sourceProgram !== 'ALL' && c.program !== sourceProgram) return false;
      return true;
    });
  }, [courses, sourceYear, sourceSemester, sourceProgram, currentYear]);

  // Track which courses already exist in the target year + semester
  const existingTargetCourseKeys = useMemo(() => {
    const keys = new Set<string>();
    courses.forEach((c) => {
      const yr = resolveCourseAcademicYear(c, targetYear);
      const sem = resolveCourseSemester(c);
      if (yr === targetYear && sem === targetSemester) {
        keys.add(`${c.program}::${c.name.trim().toLowerCase().replace(/\s+/g, ' ')}`);
      }
    });
    return keys;
  }, [courses, targetYear, targetSemester]);

  const handleToggleSourceCourse = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleSelectAllFiltered = () => {
    const visibleIds = filteredSourceCourses.map((c) => c.id);
    const allSelected = visibleIds.length > 0 && visibleIds.every((id) => selectedIds.includes(id));
    if (allSelected) {
      setSelectedIds((prev) => prev.filter((id) => !visibleIds.includes(id)));
    } else {
      setSelectedIds((prev) => Array.from(new Set([...prev, ...visibleIds])));
    }
  };

  // Curriculum track data
  const curriculumData = useMemo(() => {
    if (curriculumTrack === 'DIPLOMA') {
      return { program: 'Diploma' as ProgramType, semesters: DIPLOMA_CURRICULUM };
    }
    if (curriculumTrack === 'DEGREE_PRIOR') {
      return { program: 'Degree' as ProgramType, semesters: DEGREE_PRIOR_DIPLOMA_CURRICULUM };
    }
    return { program: 'Degree' as ProgramType, semesters: REGULAR_DEGREE_CURRICULUM };
  }, [curriculumTrack]);

  const sem2Options = useMemo(
    () => curriculumData.semesters.filter((s) => s.semesterInYear === 2),
    [curriculumData]
  );

  // Ensure valid curriculumSemIndex when switching track
  useEffect(() => {
    if (sem2Options.length > 0 && !sem2Options.some((s) => s.semesterIndex === curriculumSemIndex)) {
      setCurriculumSemIndex(sem2Options[0].semesterIndex);
    }
  }, [sem2Options, curriculumSemIndex]);

  const activeCurriculumSemester = useMemo(
    () =>
      sem2Options.find((s) => s.semesterIndex === curriculumSemIndex) ||
      sem2Options[0],
    [sem2Options, curriculumSemIndex]
  );

  useEffect(() => {
    if (!activeCurriculumSemester) {
      setSelectedCurriculumCodes([]);
      return;
    }
    const availableIds = activeCurriculumSemester.courses
      .filter((c) => {
        const key = `${curriculumData.program}::${c.name.trim().toLowerCase().replace(/\s+/g, ' ')}`;
        return !existingTargetCourseKeys.has(key);
      })
      .map((c) => c.id);
    setSelectedCurriculumCodes(availableIds);
  }, [activeCurriculumSemester, curriculumData.program, existingTargetCourseKeys]);

  if (!isOpen) return null;

  const selectedVisibleCount = filteredSourceCourses.filter((c) => selectedIds.includes(c.id)).length;

  const handleSubmitExisting = () => {
    if (selectedIds.length === 0) {
      showNotify(t('እባክዎ ቢያንስ አንድ የትምህርት ዓይነት ይምረጡ!', 'Please select at least one course!'), 'warning');
      return;
    }

    const result = promoteCoursesToSemester({
      courses,
      sourceCourseIds: selectedIds,
      targetYear,
      targetSemester,
      mode,
      keepInstructors,
      targetSchedule: customSchedule,
      skipDuplicates
    });

    if (result.promotedCourses.length === 0) {
      showNotify(
        t(
          'የተመረጡት ኮርሶች በሙሉ በተመረጠው ዓ.ም እና ሴሚስተር ውስጥ አስቀድመው ስላሉ አዲስ አልተጨመረም።',
          'All selected courses already exist in the target year and semester.'
        ),
        'info'
      );
      return;
    }

    onSaveCourses(result.updatedCourses);
    if (switchActiveSemester && onSwitchSemester) {
      onSwitchSemester(targetSemester);
    }

    const skippedMsg =
      result.skippedCourseNames.length > 0
        ? t(
            ` (${result.skippedCourseNames.length} አስቀድመው የነበሩ ታልፈዋል)`,
            ` (${result.skippedCourseNames.length} duplicate(s) skipped)`
          )
        : '';

    showNotify(
      mode === 'COPY'
        ? t(
            `${result.promotedCourses.length} ኮርሶች በስኬት ወደ ${targetYear} ዓ.ም ${formatSemester(targetSemester, lang)} ተሻግረዋል!${skippedMsg}`,
            `Successfully carried over ${result.promotedCourses.length} course(s) to ${formatCalendarYear(targetYear, 'en')} ${formatSemester(targetSemester, 'en')}!${skippedMsg}`
          )
        : t(
            `${result.promotedCourses.length} ኮርሶች ወደ ${targetYear} ዓ.ም ${formatSemester(targetSemester, lang)} ተዛውረዋል!${skippedMsg}`,
            `Moved ${result.promotedCourses.length} course(s) to ${formatCalendarYear(targetYear, 'en')} ${formatSemester(targetSemester, 'en')}!${skippedMsg}`
          ),
      'success'
    );

    onPromotionComplete?.(targetYear, targetSemester);
    onClose();
  };

  const handleSubmitCurriculum = () => {
    if (!activeCurriculumSemester || selectedCurriculumCodes.length === 0) {
      showNotify(t('እባክዎ የሚገቡ ኮርሶችን ይምረጡ!', 'Please select curriculum courses to import!'), 'warning');
      return;
    }

    const picked = activeCurriculumSemester.courses
      .filter((c) => selectedCurriculumCodes.includes(c.id))
      .map((c) => ({
        code: c.code,
        name: c.name,
        credits: c.credits,
        teacher: c.teacher,
        program: curriculumData.program
      }));

    const result = importCurriculumCoursesToSemester({
      courses,
      items: picked,
      targetYear,
      targetSemester,
      keepCurriculumTeachers: keepInstructors,
      targetSchedule: customSchedule
    });

    if (result.importedCourses.length === 0) {
      showNotify(
        t('የተመረጡት የሥርዓተ-ትምህርት ኮርሶች አስቀድመው በተመረጠው ሴሚስተር ውስጥ ይገኛሉ።', 'Selected curriculum courses already exist in this semester.'),
        'info'
      );
      return;
    }

    onSaveCourses(result.updatedCourses);
    if (switchActiveSemester && onSwitchSemester) {
      onSwitchSemester(targetSemester);
    }

    showNotify(
      t(
        `${result.importedCourses.length} የ2ኛ ሴሚስተር ሥርዓተ-ትምህርት ኮርሶች ወደ ${targetYear} ዓ.ም ${formatSemester(targetSemester, lang)} ተጨምረዋል!`,
        `Imported ${result.importedCourses.length} official curriculum course(s) into ${formatCalendarYear(targetYear, 'en')} ${formatSemester(targetSemester, 'en')}!`
      ),
      'success'
    );

    onPromotionComplete?.(targetYear, targetSemester);
    onClose();
  };

  return (
    <div className="fixed inset-0 bg-slate-950/65 backdrop-blur-xs z-50 flex items-center justify-center p-3 sm:p-4">
      <div className="bg-white rounded-3xl shadow-2xl border border-slate-200 w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden animate-fadeIn">
        {/* Header */}
        <div className="bg-gradient-to-r from-emerald-950 via-teal-900 to-indigo-950 text-white px-5 py-4 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="p-2.5 rounded-2xl bg-amber-400/20 border border-amber-300/30 shrink-0">
              <ArrowRightLeft className="w-5 h-5 text-amber-300" />
            </div>
            <div className="min-w-0">
              <h3 className="text-base sm:text-lg font-black truncate">
                {t('ኮርሶችን ወደ 2ኛ ሴሚስተር ማሻገሪያ', 'Promote & Transition Courses to 2nd Semester')}
              </h3>
              <p className="text-[11px] sm:text-xs text-emerald-100/90 truncate">
                {t(
                  'ነባር ኮርሶችን ወደ 2ኛ ሴሚስተር ያሻግሩ/ያዛውሩ ወይም ከይፋዊ ሥርዓተ-ትምህርት በቀጥታ ያስገቡ',
                  'Carry over existing courses or import official 2nd-semester curriculum courses'
                )}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white transition-colors cursor-pointer shrink-0"
            aria-label="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Mode Tabs */}
        <div className="bg-slate-100 px-5 pt-3 pb-0 border-b border-slate-200 flex gap-2 shrink-0 overflow-x-auto no-scrollbar">
          <button
            type="button"
            onClick={() => setActiveTab('existing')}
            className={`px-4 py-2.5 text-xs font-bold rounded-t-xl border-b-2 transition-all flex items-center gap-2 cursor-pointer whitespace-nowrap ${
              activeTab === 'existing'
                ? 'bg-white border-emerald-700 text-emerald-950 shadow-2xs'
                : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            <Copy className="w-4 h-4 text-emerald-700" />
            <span>{t('ከነባር ኮርሶች ማሻገር', 'Transition Existing Courses')}</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('curriculum')}
            className={`px-4 py-2.5 text-xs font-bold rounded-t-xl border-b-2 transition-all flex items-center gap-2 cursor-pointer whitespace-nowrap ${
              activeTab === 'curriculum'
                ? 'bg-white border-indigo-700 text-indigo-950 shadow-2xs'
                : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            <Layers className="w-4 h-4 text-indigo-700" />
            <span>{t('ከሥርዓተ-ትምህርት የ2ኛ ሴሚስተር ማስገባት', 'Import 2nd Sem Curriculum')}</span>
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5">
          {activeTab === 'existing' ? (
            <>
              {/* Source Filters */}
              <div className="bg-slate-50 border border-slate-200 rounded-2xl p-3.5 sm:p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-black text-slate-800 flex items-center gap-1.5">
                    <BookOpen className="w-4 h-4 text-emerald-700" />
                    <span>{t('1. የሚሻገሩ ነባር ኮርሶችን ይምረጡ (ምንጭ)', '1. Select Source Courses to Transition')}</span>
                  </span>
                  <button
                    type="button"
                    onClick={handleSelectAllFiltered}
                    className="text-xs font-bold text-indigo-700 hover:bg-indigo-50 px-3 py-1.5 rounded-lg border border-indigo-200 bg-white transition-colors cursor-pointer"
                  >
                    {filteredSourceCourses.length > 0 &&
                    filteredSourceCourses.every((c) => selectedIds.includes(c.id))
                      ? t('የተመረጡትን አንሳ', 'Deselect Filtered')
                      : t(`ሁሉንም ምረጥ (${filteredSourceCourses.length})`, `Select All (${filteredSourceCourses.length})`)}
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 mb-1">
                      {t('መነሻ ዓ/ም', 'Source Academic Year')}
                    </label>
                    <select
                      value={sourceYear}
                      onChange={(e) => setSourceYear(e.target.value)}
                      className="w-full p-2 text-xs font-bold rounded-xl border border-slate-300 bg-white text-slate-800 cursor-pointer"
                    >
                      <option value="ALL">{t('ሁሉም ዓመታት', 'All Years')}</option>
                      {yearOptions.map((y) => (
                        <option key={y} value={y}>
                          {formatCalendarYear(y, lang)}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 mb-1">
                      {t('መነሻ ሴሚስተር', 'Source Semester')}
                    </label>
                    <select
                      value={sourceSemester}
                      onChange={(e) => setSourceSemester(e.target.value)}
                      className="w-full p-2 text-xs font-bold rounded-xl border border-slate-300 bg-white text-slate-800 cursor-pointer"
                    >
                      <option value="ALL">{t('ሁሉም ሴሚስተሮች', 'All Semesters')}</option>
                      <option value="1">{formatSemester('1', lang)}</option>
                      <option value="2">{formatSemester('2', lang)}</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 mb-1">
                      {t('ፕሮግራም', 'Program')}
                    </label>
                    <select
                      value={sourceProgram}
                      onChange={(e) => setSourceProgram(e.target.value as 'ALL' | ProgramType)}
                      className="w-full p-2 text-xs font-bold rounded-xl border border-slate-300 bg-white text-slate-800 cursor-pointer"
                    >
                      <option value="ALL">{t('ሁሉም (ዲግሪ እና ዲፕሎማ)', 'All Programs')}</option>
                      <option value="Degree">{formatProgram('Degree', lang)}</option>
                      <option value="Diploma">{formatProgram('Diploma', lang)}</option>
                    </select>
                  </div>
                </div>

                {/* Source Course Checklist */}
                <div className="max-h-52 overflow-y-auto rounded-xl border border-slate-200 bg-white divide-y divide-slate-100">
                  {filteredSourceCourses.length === 0 ? (
                    <div className="p-6 text-center text-xs text-slate-500 font-semibold">
                      {t('በዚህ ማጣሪያ ውስጥ ኮርሶች አልተገኙም።', 'No courses matched the selected source filter.')}
                    </div>
                  ) : (
                    filteredSourceCourses.map((c) => {
                      const isChecked = selectedIds.includes(c.id);
                      const dupKey = `${c.program}::${c.name.trim().toLowerCase().replace(/\s+/g, ' ')}`;
                      const existsInTarget = existingTargetCourseKeys.has(dupKey);
                      return (
                        <label
                          key={c.id}
                          className={`flex items-center justify-between gap-3 px-3.5 py-2.5 text-xs cursor-pointer transition-colors ${
                            isChecked ? 'bg-emerald-50/70' : 'hover:bg-slate-50'
                          }`}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <input
                              type="checkbox"
                              checked={isChecked}
                              onChange={() => handleToggleSourceCourse(c.id)}
                              className="w-4 h-4 rounded border-slate-300 text-emerald-700 focus:ring-emerald-700 shrink-0 cursor-pointer"
                            />
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span
                                  className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                                    c.program === 'Degree'
                                      ? 'bg-indigo-100 text-indigo-800'
                                      : 'bg-emerald-100 text-emerald-800'
                                  }`}
                                >
                                  {formatProgram(c.program, lang)}
                                </span>
                                <span className="font-bold text-slate-900 truncate">
                                  {formatCourseTitle(c.name, lang)}
                                </span>
                                {c.code && (
                                  <span className="text-[10px] font-mono text-slate-400">({c.code})</span>
                                )}
                              </div>
                              <div className="text-[11px] text-slate-500 mt-0.5 flex items-center gap-2 flex-wrap">
                                <span>{formatTeacherDisplay(c.teacher, lang)}</span>
                                <span>•</span>
                                <span>{c.credits || 3} {t('ክሬዲት', 'Cr')}</span>
                              </div>
                            </div>
                          </div>

                          {existsInTarget && (
                            <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-amber-100 text-amber-900 border border-amber-300 shrink-0">
                              {t('በመድረሻው አለ', 'Exists in Target')}
                            </span>
                          )}
                        </label>
                      );
                    })
                  )}
                </div>
              </div>

              {/* Action Mode & Target Configuration */}
              <div className="bg-emerald-50/50 border border-emerald-200 rounded-2xl p-3.5 sm:p-4 space-y-4">
                <span className="text-xs font-black text-emerald-950 flex items-center gap-1.5">
                  <MoveRight className="w-4 h-4 text-emerald-700" />
                  <span>{t('2. የማሻገሪያ ዘዴ እና መድረሻ ሴሚስተር', '2. Transition Mode & Target Semester')}</span>
                </span>

                {/* Copy vs Move selector */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => setMode('COPY')}
                    className={`p-3 rounded-xl border-2 text-left transition-all cursor-pointer ${
                      mode === 'COPY'
                        ? 'bg-white border-emerald-600 shadow-xs'
                        : 'bg-white/60 border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-black text-emerald-950 flex items-center gap-1.5">
                        <Copy className="w-4 h-4 text-emerald-700" />
                        <span>{t('ቅጂ ፍጠር (የተመከረ)', 'Carry Over / Copy (Recommended)')}</span>
                      </span>
                      {mode === 'COPY' && <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />}
                    </div>
                    <p className="text-[11px] text-slate-600 mt-1 leading-relaxed">
                      {t(
                        'የ1ኛ ሴሚስተር ኮርሶችንና ውጤቶችን ሳይነካ ለ2ኛ ሴሚስተር አዲስ ቅጂ ይፈጥራል።',
                        'Keeps 1st semester courses & grades intact and creates fresh 2nd semester records.'
                      )}
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => setMode('MOVE')}
                    className={`p-3 rounded-xl border-2 text-left transition-all cursor-pointer ${
                      mode === 'MOVE'
                        ? 'bg-white border-amber-600 shadow-xs'
                        : 'bg-white/60 border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-black text-amber-950 flex items-center gap-1.5">
                        <ArrowRight className="w-4 h-4 text-amber-600" />
                        <span>{t('ሙሉ በሙሉ አዛውር', 'Move In-Place')}</span>
                      </span>
                      {mode === 'MOVE' && <CheckCircle2 className="w-4 h-4 text-amber-600 shrink-0" />}
                    </div>
                    <p className="text-[11px] text-slate-600 mt-1 leading-relaxed">
                      {t(
                        'ነባሩን ኮርስ ቀጥታ ወደ 2ኛ ሴሚስተር ያዛውራል (ከ1ኛ ሴሚስተር ይወጣል)።',
                        'Moves the selected courses directly into 2nd semester (removes from 1st semester).'
                      )}
                    </p>
                  </button>
                </div>

                {/* Target Year, Target Semester & Schedule */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">
                      {t('መድረሻ ዓ/ም', 'Target Academic Year')}
                    </label>
                    <select
                      value={targetYear}
                      onChange={(e) => setTargetYear(e.target.value)}
                      className="w-full p-2.5 text-xs font-bold rounded-xl border border-slate-300 bg-white text-slate-900 cursor-pointer"
                    >
                      {yearOptions.map((y) => (
                        <option key={y} value={y}>
                          {formatCalendarYear(y, lang)}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">
                      {t('መድረሻ ሴሚስተር', 'Target Semester')}
                    </label>
                    <select
                      value={targetSemester}
                      onChange={(e) => setTargetSemester(e.target.value)}
                      className="w-full p-2.5 text-xs font-bold rounded-xl border border-indigo-300 bg-indigo-50/50 text-indigo-950 cursor-pointer"
                    >
                      <option value="2">{formatSemester('2', lang)}</option>
                      <option value="1">{formatSemester('1', lang)}</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">
                      {t('የ2ኛ ሴሚስተር መርሐ ግብር/ቀን', 'Target Schedule Label')}
                    </label>
                    <input
                      type="text"
                      value={customSchedule}
                      onChange={(e) => {
                        setIsScheduleCustomEdited(true);
                        setCustomSchedule(e.target.value);
                      }}
                      placeholder={`${targetYear} ዓ.ም — ${targetSemester}ኛ ሴሚስተር`}
                      className="w-full p-2.5 text-xs font-semibold rounded-xl border border-slate-300 bg-white text-slate-900"
                    />
                  </div>
                </div>

                {/* Options */}
                <div className="flex flex-col sm:flex-row flex-wrap gap-3 pt-1">
                  <label className="inline-flex items-center gap-2 text-xs font-bold text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={keepInstructors}
                      onChange={(e) => setKeepInstructors(e.target.checked)}
                      className="w-4 h-4 rounded border-slate-300 text-emerald-700 cursor-pointer"
                    />
                    <span>
                      {t(
                        'የተመደቡ መምህራንን አብረው ይሻገሩ (ካልተመረጠ "ክፍት ቦታ" ይሆናል)',
                        'Keep assigned instructors (uncheck to reset to Unassigned)'
                      )}
                    </span>
                  </label>

                  <label className="inline-flex items-center gap-2 text-xs font-bold text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={skipDuplicates}
                      onChange={(e) => setSkipDuplicates(e.target.checked)}
                      className="w-4 h-4 rounded border-slate-300 text-emerald-700 cursor-pointer"
                    />
                    <span>{t('ተደጋጋሚ ኮርሶችን ዝለል', 'Skip duplicates already in target semester')}</span>
                  </label>

                  {onSwitchSemester && currentSemester !== targetSemester && (
                    <label className="inline-flex items-center gap-2 text-xs font-bold text-indigo-900 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={switchActiveSemester}
                        onChange={(e) => setSwitchActiveSemester(e.target.checked)}
                        className="w-4 h-4 rounded border-indigo-400 text-indigo-700 cursor-pointer"
                      />
                      <span>
                        {t(
                          `ወቅታዊውን የሲስተም ሴሚስተር ወደ ${formatSemester(targetSemester, lang)} ቀይር`,
                          `Also switch active system semester to ${formatSemester(targetSemester, lang)}`
                        )}
                      </span>
                    </label>
                  )}
                </div>
              </div>
            </>
          ) : (
            /* TAB 2: IMPORT FROM OFFICIAL CURRICULUM */
            <>
              <div className="bg-indigo-50/50 border border-indigo-200 rounded-2xl p-3.5 sm:p-4 space-y-3.5">
                <span className="text-xs font-black text-indigo-950 flex items-center gap-1.5">
                  <Sparkles className="w-4 h-4 text-indigo-700" />
                  <span>{t('ከይፋዊ ሥርዓተ-ትምህርት የ2ኛ ሴሚስተር ኮርሶችን ይምረጡ', 'Select Official 2nd-Semester Curriculum')}</span>
                </span>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 mb-1">
                      {t('ፕሮግራም / ዘርፍ', 'Curriculum Track')}
                    </label>
                    <select
                      value={curriculumTrack}
                      onChange={(e) => setCurriculumTrack(e.target.value as CurriculumTrackKey)}
                      className="w-full p-2 text-xs font-bold rounded-xl border border-slate-300 bg-white text-slate-800 cursor-pointer"
                    >
                      <option value="DIPLOMA">{t('ዲፕሎማ (2 ዓመት / 4 ሴሚስተር)', 'Diploma (2-Year)')}</option>
                      <option value="DEGREE_PRIOR">{t('ድግሪ (ከዲፕሎማ በኋላ / 2 ዓመት)', 'Degree (Prior Diploma 2-Year)')}</option>
                      <option value="DEGREE_REGULAR">{t('ድግሪ (መደበኛ / 3 ዓመት)', 'Degree (Regular 3-Year)')}</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 mb-1">
                      {t('የሥርዓተ-ትምህርት ሴሚስተር', 'Curriculum Semester')}
                    </label>
                    <select
                      value={activeCurriculumSemester?.semesterIndex || 2}
                      onChange={(e) => setCurriculumSemIndex(Number(e.target.value))}
                      className="w-full p-2 text-xs font-bold rounded-xl border border-slate-300 bg-white text-slate-800 cursor-pointer"
                    >
                      {sem2Options.map((s) => (
                        <option key={s.semesterIndex} value={s.semesterIndex}>
                          {s.semesterLabel}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 mb-1">
                      {t('መድረሻ ዓ/ም', 'Target Academic Year')}
                    </label>
                    <select
                      value={targetYear}
                      onChange={(e) => setTargetYear(e.target.value)}
                      className="w-full p-2 text-xs font-bold rounded-xl border border-slate-300 bg-white text-slate-800 cursor-pointer"
                    >
                      {yearOptions.map((y) => (
                        <option key={y} value={y}>
                          {formatCalendarYear(y, lang)}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Curriculum course checklist */}
                <div className="rounded-xl border border-indigo-200 bg-white divide-y divide-slate-100 max-h-60 overflow-y-auto">
                  {activeCurriculumSemester?.courses.map((c) => {
                    const dupKey = `${curriculumData.program}::${c.name.trim().toLowerCase().replace(/\s+/g, ' ')}`;
                    const alreadyExists = existingTargetCourseKeys.has(dupKey);
                    const isChecked = selectedCurriculumCodes.includes(c.id);
                    return (
                      <label
                        key={c.id}
                        className={`flex items-center justify-between gap-3 px-3.5 py-2.5 text-xs ${
                          alreadyExists
                            ? 'bg-slate-50 opacity-65 cursor-not-allowed'
                            : isChecked
                            ? 'bg-indigo-50/70 cursor-pointer'
                            : 'hover:bg-slate-50 cursor-pointer'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <input
                            type="checkbox"
                            disabled={alreadyExists}
                            checked={!alreadyExists && isChecked}
                            onChange={() =>
                              setSelectedCurriculumCodes((prev) =>
                                prev.includes(c.id) ? prev.filter((id) => id !== c.id) : [...prev, c.id]
                              )
                            }
                            className="w-4 h-4 rounded border-slate-300 text-indigo-700 shrink-0"
                          />
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="text-[10px] font-mono font-bold bg-slate-100 text-slate-700 px-1.5 py-0.5 rounded">
                                {c.code}
                              </span>
                              <span className="font-bold text-slate-900">{c.name}</span>
                            </div>
                            <p className="text-[11px] text-slate-500 mt-0.5">
                              {c.teacher} • {c.credits} {t('ክሬዲት', 'Cr')}
                            </p>
                          </div>
                        </div>
                        {alreadyExists && (
                          <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-100 text-emerald-800 shrink-0">
                            {t('አስቀድሞ ተመዝግቧል ✓', 'Already Added ✓')}
                          </span>
                        )}
                      </label>
                    );
                  })}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">
                      {t('የ2ኛ ሴሚስተር መርሐ ግብር/ቀን', 'Target Schedule Label')}
                    </label>
                    <input
                      type="text"
                      value={customSchedule}
                      onChange={(e) => {
                        setIsScheduleCustomEdited(true);
                        setCustomSchedule(e.target.value);
                      }}
                      className="w-full p-2.5 text-xs font-semibold rounded-xl border border-slate-300 bg-white text-slate-900"
                    />
                  </div>
                  <div className="flex flex-col justify-end gap-2">
                    <label className="inline-flex items-center gap-2 text-xs font-bold text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={keepInstructors}
                        onChange={(e) => setKeepInstructors(e.target.checked)}
                        className="w-4 h-4 rounded border-slate-300 text-indigo-700 cursor-pointer"
                      />
                      <span>{t('ነባር የሥርዓተ-ትምህርት መምህራንን አካትት', 'Include curriculum default instructors')}</span>
                    </label>

                    {onSwitchSemester && currentSemester !== targetSemester && (
                      <label className="inline-flex items-center gap-2 text-xs font-bold text-indigo-900 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={switchActiveSemester}
                          onChange={(e) => setSwitchActiveSemester(e.target.checked)}
                          className="w-4 h-4 rounded border-indigo-400 text-indigo-700 cursor-pointer"
                        />
                        <span>
                          {t(
                            `ወቅታዊውን ሴሚስተር ወደ ${formatSemester(targetSemester, lang)} ቀይር`,
                            `Switch active system semester to ${formatSemester(targetSemester, lang)}`
                          )}
                        </span>
                      </label>
                    )}
                  </div>
                </div>
              </div>
            </>
          )}
        </div>

        {/* Footer */}
        <div className="bg-slate-50 border-t border-slate-200 px-5 py-3.5 flex flex-col sm:flex-row justify-between items-center gap-3 shrink-0">
          <div className="text-xs text-slate-600 font-semibold flex items-center gap-1.5">
            <Calendar className="w-4 h-4 text-emerald-700 shrink-0" />
            {activeTab === 'existing' ? (
              <span>
                {t(
                  `የተመረጡ: ${selectedIds.length} (በዚህ እይታ ${selectedVisibleCount}) → ${targetYear} ዓ.ም ${formatSemester(targetSemester, lang)}`,
                  `Selected: ${selectedIds.length} (${selectedVisibleCount} shown) → ${formatCalendarYear(targetYear, 'en')} ${formatSemester(targetSemester, 'en')}`
                )}
              </span>
            ) : (
              <span>
                {t(
                  `የተመረጡ: ${selectedCurriculumCodes.length} ኮርሶች → ${targetYear} ዓ.ም ${formatSemester(targetSemester, lang)}`,
                  `Selected: ${selectedCurriculumCodes.length} courses → ${formatCalendarYear(targetYear, 'en')} ${formatSemester(targetSemester, 'en')}`
                )}
              </span>
            )}
          </div>

          <div className="flex items-center gap-2.5 w-full sm:w-auto justify-end">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 text-xs font-bold text-slate-700 bg-white hover:bg-slate-100 border border-slate-300 rounded-xl cursor-pointer transition-colors"
            >
              {t('ተመለስ / Cancel', 'Cancel')}
            </button>

            {activeTab === 'existing' ? (
              <button
                type="button"
                disabled={selectedIds.length === 0}
                onClick={handleSubmitExisting}
                className="px-5 py-2.5 text-xs font-black text-white bg-gradient-to-r from-emerald-700 to-teal-700 hover:from-emerald-800 hover:to-teal-800 disabled:opacity-50 rounded-xl shadow-md flex items-center gap-2 cursor-pointer transition-all"
              >
                <CheckSquare className="w-4 h-4 text-amber-300 shrink-0" />
                <span>
                  {mode === 'COPY'
                    ? t(`ወደ ${formatSemester(targetSemester, lang)} አሻግር (${selectedIds.length})`, `Promote to ${formatSemester(targetSemester, 'en')} (${selectedIds.length})`)
                    : t(`ወደ ${formatSemester(targetSemester, lang)} አዛውር (${selectedIds.length})`, `Move to ${formatSemester(targetSemester, 'en')} (${selectedIds.length})`)}
                </span>
              </button>
            ) : (
              <button
                type="button"
                disabled={selectedCurriculumCodes.length === 0}
                onClick={handleSubmitCurriculum}
                className="px-5 py-2.5 text-xs font-black text-white bg-gradient-to-r from-indigo-700 to-emerald-700 hover:from-indigo-800 hover:to-emerald-800 disabled:opacity-50 rounded-xl shadow-md flex items-center gap-2 cursor-pointer transition-all"
              >
                <Sparkles className="w-4 h-4 text-amber-300 shrink-0" />
                <span>
                  {t(
                    `ከሥርዓተ-ትምህርት አስገባ (${selectedCurriculumCodes.length})`,
                    `Import Curriculum (${selectedCurriculumCodes.length})`
                  )}
                </span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
