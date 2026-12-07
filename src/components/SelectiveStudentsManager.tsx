import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  Check,
  CheckCircle2,
  Edit3,
  Filter,
  ListChecks,
  Plus,
  Printer,
  RotateCcw,
  Search,
  Sparkles,
  UserCheck,
  UserPlus,
  Users,
  UserX,
  X,
  IdCard
} from 'lucide-react';
import { Course, GradeBreakdown, ProgramType, Student } from '../types.ts';
import { sortStudentsByAmharicName } from '../utils/amharicSort.ts';
import { getInitial2018HistoricalCourses } from '../data/curriculumCourses.ts';
import { normalizeCourseAliasId, getStudentPerformanceStats } from '../utils/gradeCalculations.ts';
import {
  useLanguage,
  formatCalendarYear,
  formatCourseTitle,
  formatProgram,
  formatSemester,
  formatStudentName,
  formatTeacherDisplay,
  formatYearLevel,
  formatGradStatus
} from '../utils/i18n.tsx';

interface SelectiveStudentsManagerProps {
  students: Student[];
  courses: Course[];
  grades: Record<string, GradeBreakdown>;
  currentYear: string;
  currentSemester: string;
  onUpdateStudents: (updated: Student[]) => void;
  onOpenAddSelectiveStudent?: () => void;
  onOpenEditStudent?: (student: Student) => void;
  onSelectPrintTranscript?: (student: Student) => void;
  onSelectIdCard?: (student: Student) => void;
  showNotify: (msg: string, type?: 'success' | 'error' | 'warning' | 'info') => void;
}

export const SelectiveStudentsManager: React.FC<SelectiveStudentsManagerProps> = ({
  students,
  courses,
  grades,
  currentYear,
  currentSemester,
  onUpdateStudents,
  onOpenAddSelectiveStudent,
  onOpenEditStudent,
  onSelectPrintTranscript,
  onSelectIdCard,
  showNotify
}) => {
  const { lang, t } = useLanguage();
  const [subTab, setSubTab] = useState<'selective' | 'dropouts'>('selective');

  // Selective students state
  const [selectiveSearch, setSelectiveSearch] = useState('');
  const [selectedStudentUid, setSelectedStudentUid] = useState<string>('');
  const [convertStudentUid, setConvertStudentUid] = useState<string>('');

  // Course picker filters
  const [courseSearch, setCourseSearch] = useState('');
  const [courseProgramFilter, setCourseProgramFilter] = useState<'ALL' | ProgramType>('ALL');
  const [courseYearFilter, setCourseYearFilter] = useState<string>('ALL');
  const [courseSemFilter, setCourseSemFilter] = useState<string>('ALL');

  // Dropout management state
  const [dropoutSearch, setDropoutSearch] = useState('');
  const [markDropStudentUid, setMarkDropStudentUid] = useState<string>('');
  const [markDropDate, setMarkDropDate] = useState<string>(`${currentYear} ዓ.ም — ${currentSemester}ኛ ሴሚስተር`);
  const [markDropReason, setMarkDropReason] = useState<string>('');

  // Merge live courses + 2018 curriculum courses so selective students can pick any course cleanly
  const allCatalogCourses = useMemo(() => {
    const map = new Map<string, Course>();
    courses.forEach((c) => map.set(c.id, c));
    getInitial2018HistoricalCourses().forEach((hc) => {
      const alias = normalizeCourseAliasId(hc.id);
      const alreadyExists = Array.from(map.values()).some(
        (existing) => existing.id === hc.id || normalizeCourseAliasId(existing.id) === alias
      );
      if (!alreadyExists) {
        map.set(hc.id, hc);
      }
    });
    return Array.from(map.values());
  }, [courses]);

  const selectiveStudents = useMemo(
    () =>
      sortStudentsByAmharicName(
        students.filter((s) => s.studyMode === 'SELECTIVE' && s.graduationStatus !== 'DROPPED_OUT')
      ),
    [students]
  );

  const regularStudents = useMemo(
    () =>
      sortStudentsByAmharicName(
        students.filter((s) => s.studyMode !== 'SELECTIVE' && s.graduationStatus !== 'DROPPED_OUT')
      ),
    [students]
  );

  const droppedOutStudents = useMemo(
    () => sortStudentsByAmharicName(students.filter((s) => s.graduationStatus === 'DROPPED_OUT')),
    [students]
  );

  const activeNonDropoutStudents = useMemo(
    () => sortStudentsByAmharicName(students.filter((s) => s.graduationStatus !== 'DROPPED_OUT')),
    [students]
  );

  const filteredSelectiveStudents = useMemo(() => {
    const q = selectiveSearch.trim().toLowerCase();
    if (!q) return selectiveStudents;
    return selectiveStudents.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        (s.nameEn || '').toLowerCase().includes(q) ||
        s.id.toLowerCase().includes(q)
    );
  }, [selectiveStudents, selectiveSearch]);

  const filteredDroppedOutStudents = useMemo(() => {
    const q = dropoutSearch.trim().toLowerCase();
    if (!q) return droppedOutStudents;
    return droppedOutStudents.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        (s.nameEn || '').toLowerCase().includes(q) ||
        s.id.toLowerCase().includes(q) ||
        (s.droppedOutReason || '').toLowerCase().includes(q)
    );
  }, [droppedOutStudents, dropoutSearch]);

  const activeSelectiveStudent = useMemo(
    () =>
      selectiveStudents.find((s) => s.uid === selectedStudentUid) ||
      filteredSelectiveStudents[0] ||
      selectiveStudents[0] ||
      null,
    [selectiveStudents, filteredSelectiveStudents, selectedStudentUid]
  );

  const filteredCatalogCourses = useMemo(() => {
    const q = courseSearch.trim().toLowerCase();
    return allCatalogCourses.filter((c) => {
      if (courseProgramFilter !== 'ALL' && c.program !== courseProgramFilter) return false;
      const cYear = c.academicYear || (c.schedule?.includes('2018') ? '2018' : '2019');
      const cSem = c.semester || (c.schedule?.includes('2ኛ') ? '2' : '1');
      if (courseYearFilter !== 'ALL' && cYear !== courseYearFilter) return false;
      if (courseSemFilter !== 'ALL' && cSem !== courseSemFilter) return false;
      if (q) {
        const matchName =
          c.name.toLowerCase().includes(q) ||
          formatCourseTitle(c.name, 'en').toLowerCase().includes(q) ||
          (c.code || '').toLowerCase().includes(q) ||
          (c.teacher || '').toLowerCase().includes(q);
        if (!matchName) return false;
      }
      return true;
    });
  }, [allCatalogCourses, courseProgramFilter, courseYearFilter, courseSemFilter, courseSearch]);

  const isCourseSelectedForStudent = (student: Student, courseId: string): boolean => {
    const list = student.selectedCourseIds || [];
    const targetAlias = normalizeCourseAliasId(courseId);
    return list.some((cid) => cid === courseId || normalizeCourseAliasId(cid) === targetAlias);
  };

  const handleToggleStudentCourse = (student: Student, course: Course) => {
    const currentIds = Array.isArray(student.selectedCourseIds) ? student.selectedCourseIds : [];
    const targetAlias = normalizeCourseAliasId(course.id);
    const already = currentIds.some((cid) => cid === course.id || normalizeCourseAliasId(cid) === targetAlias);

    const nextIds = already
      ? currentIds.filter((cid) => cid !== course.id && normalizeCourseAliasId(cid) !== targetAlias)
      : [...currentIds, course.id];

    const updated = students.map((s) =>
      s.uid === student.uid
        ? {
            ...s,
            studyMode: 'SELECTIVE' as const,
            selectedCourseIds: nextIds
          }
        : s
    );
    onUpdateStudents(updated);
  };

  const handleSelectAllVisibleCourses = (student: Student) => {
    const currentIds = new Set(student.selectedCourseIds || []);
    filteredCatalogCourses.forEach((c) => {
      const alias = normalizeCourseAliasId(c.id);
      const exists = Array.from(currentIds).some((cid) => cid === c.id || normalizeCourseAliasId(cid) === alias);
      if (!exists) currentIds.add(c.id);
    });
    const updated = students.map((s) =>
      s.uid === student.uid
        ? { ...s, studyMode: 'SELECTIVE' as const, selectedCourseIds: Array.from(currentIds) }
        : s
    );
    onUpdateStudents(updated);
    showNotify(
      t(
        `${filteredCatalogCourses.length} የሚታዩ ኮርሶች ለ${student.name} ተጨምረዋል!`,
        `Added ${filteredCatalogCourses.length} visible courses for ${student.name}!`
      ),
      'success'
    );
  };

  const handleClearVisibleCourses = (student: Student) => {
    const visibleAliases = new Set(filteredCatalogCourses.map((c) => normalizeCourseAliasId(c.id)));
    const nextIds = (student.selectedCourseIds || []).filter(
      (cid) => !visibleAliases.has(normalizeCourseAliasId(cid))
    );
    const updated = students.map((s) =>
      s.uid === student.uid
        ? { ...s, studyMode: 'SELECTIVE' as const, selectedCourseIds: nextIds }
        : s
    );
    onUpdateStudents(updated);
    showNotify(
      t(
        `የተመረጡት ኮርሶች ለ${student.name} ተነስተዋል።`,
        `Cleared visible courses for ${student.name}.`
      ),
      'info'
    );
  };

  const handleConvertToSelective = () => {
    if (!convertStudentUid) {
      showNotify(t('እባክዎ መጀመሪያ ተማሪ ይምረጡ!', 'Please select a student first!'), 'warning');
      return;
    }
    const target = students.find((s) => s.uid === convertStudentUid);
    if (!target) return;

    const updated = students.map((s) =>
      s.uid === convertStudentUid
        ? {
            ...s,
            studyMode: 'SELECTIVE' as const,
            selectedCourseIds: Array.isArray(s.selectedCourseIds) ? s.selectedCourseIds : []
          }
        : s
    );
    onUpdateStudents(updated);
    setSelectedStudentUid(convertStudentUid);
    setConvertStudentUid('');
    showNotify(
      t(
        `${target.name} ወደ «ኮርስ መርጦ የሚወስድ» ተማሪ ተቀይሯል! አሁን የሚወስዳቸውን ኮርሶች ይምረጡ።`,
        `${target.name} switched to Selective Course mode! Now check their courses.`
      ),
      'success'
    );
  };

  const handleReturnToRegularMode = (student: Student) => {
    const updated = students.map((s) =>
      s.uid === student.uid
        ? {
            ...s,
            studyMode: 'REGULAR' as const
          }
        : s
    );
    onUpdateStudents(updated);
    showNotify(
      t(
        `${student.name} ወደ «መደበኛ (ሙሉ ፕሮግራም)» ተማሪነት ተመልሷል።`,
        `${student.name} restored to Regular (Full Program) mode.`
      ),
      'success'
    );
  };

  const handleMarkStudentDroppedOut = (e: React.FormEvent) => {
    e.preventDefault();
    if (!markDropStudentUid) {
      showNotify(t('እባክዎ ትምህርት ያቋረጠውን ተማሪ ይምረጡ!', 'Please select a student to mark as dropped out!'), 'warning');
      return;
    }
    const target = students.find((s) => s.uid === markDropStudentUid);
    if (!target) return;

    const updated = students.map((s) =>
      s.uid === markDropStudentUid
        ? {
            ...s,
            graduationStatus: 'DROPPED_OUT' as const,
            droppedOutDate: markDropDate.trim() || `${currentYear} ዓ.ም`,
            droppedOutReason: markDropReason.trim() || undefined
          }
        : s
    );
    onUpdateStudents(updated);
    setMarkDropStudentUid('');
    setMarkDropReason('');
    showNotify(
      t(
        `ተማሪ ${target.name} «ያቋረጠ (Dropped Out)» ተብሎ በመዝገብ ተለይቷል።`,
        `${target.name} has been marked as Dropped Out.`
      ),
      'info'
    );
  };

  const handleReactivateStudent = (student: Student) => {
    const updated = students.map((s) =>
      s.uid === student.uid
        ? {
            ...s,
            graduationStatus: 'ACTIVE' as const
          }
        : s
    );
    onUpdateStudents(updated);
    showNotify(
      t(
        `ተማሪ ${student.name} በድጋሚ ወደ «በመማር ላይ (Active)» ተመልሷል!`,
        `${student.name} has been reactivated to Active Student status!`
      ),
      'success'
    );
  };

  const availableCourseYears = useMemo(() => {
    const set = new Set<string>();
    allCatalogCourses.forEach((c) => {
      set.add(c.academicYear || (c.schedule?.includes('2018') ? '2018' : '2019'));
    });
    return Array.from(set).sort();
  }, [allCatalogCourses]);

  return (
    <div className="space-y-5">
      {/* Summary Header Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4">
        <div className="bg-gradient-to-br from-violet-900 via-indigo-900 to-slate-900 text-white rounded-2xl p-4 shadow-sm flex items-center justify-between gap-3">
          <div>
            <p className="text-[11px] font-bold text-indigo-200 uppercase tracking-wider">
              {t('ኮርስ መርጠው የሚወስዱ', 'Selective Course Students')}
            </p>
            <h3 className="text-2xl sm:text-3xl font-black font-mono mt-1">{selectiveStudents.length}</h3>
            <p className="text-[11px] text-indigo-200 mt-0.5">
              {t('የተናጠል ኮርስ ምዝገባ', 'Course-by-course enrollment')}
            </p>
          </div>
          <div className="p-3 rounded-2xl bg-white/10 text-amber-300">
            <ListChecks className="w-6 h-6" />
          </div>
        </div>

        <div className="bg-gradient-to-br from-rose-900 via-rose-800 to-slate-900 text-white rounded-2xl p-4 shadow-sm flex items-center justify-between gap-3">
          <div>
            <p className="text-[11px] font-bold text-rose-200 uppercase tracking-wider">
              {t('ትምህርት ያቋረጡ ተማሪዎች', 'Dropped-Out Students')}
            </p>
            <h3 className="text-2xl sm:text-3xl font-black font-mono mt-1">{droppedOutStudents.length}</h3>
            <p className="text-[11px] text-rose-200 mt-0.5">
              {t('ያቋረጠ መለያ የተሰጣቸው', 'Identified as withdrawn')}
            </p>
          </div>
          <div className="p-3 rounded-2xl bg-white/10 text-amber-300">
            <UserX className="w-6 h-6" />
          </div>
        </div>

        <div className="bg-gradient-to-br from-emerald-800 via-teal-900 to-slate-900 text-white rounded-2xl p-4 shadow-sm flex items-center justify-between gap-3">
          <div>
            <p className="text-[11px] font-bold text-emerald-200 uppercase tracking-wider">
              {t('መደበኛ በመማር ላይ ያሉ', 'Active Regular Students')}
            </p>
            <h3 className="text-2xl sm:text-3xl font-black font-mono mt-1">
              {students.filter((s) => s.studyMode !== 'SELECTIVE' && s.graduationStatus !== 'DROPPED_OUT').length}
            </h3>
            <p className="text-[11px] text-emerald-200 mt-0.5">
              {t('ሙሉ የሴሚስተር ኮርሶች', 'Full program bundle')}
            </p>
          </div>
          <div className="p-3 rounded-2xl bg-white/10 text-emerald-300">
            <Users className="w-6 h-6" />
          </div>
        </div>
      </div>

      {/* Sub-tab Switcher & Quick Add */}
      <div className="bg-white rounded-3xl border border-slate-200/80 shadow-sm p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 pb-3.5">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setSubTab('selective')}
              className={`min-h-[42px] px-4 py-2 rounded-xl text-xs font-extrabold transition-all flex items-center gap-2 cursor-pointer ${
                subTab === 'selective'
                  ? 'bg-indigo-700 text-white shadow-sm'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              <ListChecks className="w-4 h-4 shrink-0" />
              <span>
                {t('ኮርስ መርጠው የሚወስዱ ተማሪዎች', 'Selective Course Students')} ({selectiveStudents.length})
              </span>
            </button>

            <button
              type="button"
              onClick={() => setSubTab('dropouts')}
              className={`min-h-[42px] px-4 py-2 rounded-xl text-xs font-extrabold transition-all flex items-center gap-2 cursor-pointer ${
                subTab === 'dropouts'
                  ? 'bg-rose-700 text-white shadow-sm'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              <UserX className="w-4 h-4 shrink-0" />
              <span>
                {t('ያቋረጡ ተማሪዎች መለያ', 'Dropped-Out Students')} ({droppedOutStudents.length})
              </span>
            </button>
          </div>

          {onOpenAddSelectiveStudent && (
            <button
              type="button"
              onClick={onOpenAddSelectiveStudent}
              className="min-h-[42px] px-4 py-2 rounded-xl bg-emerald-800 hover:bg-emerald-900 text-white text-xs font-bold shadow-sm transition-all flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <UserPlus className="w-4 h-4 text-amber-300 shrink-0" />
              <span>{t('አዲስ ኮርስ መራጭ ተማሪ መዝግብ', 'Register Selective Student')}</span>
            </button>
          )}
        </div>

        {/* SUB-TAB 1: Selective Course Students */}
        {subTab === 'selective' && (
          <div className="space-y-5">
            {/* Convert Existing Regular Student -> Selective Student Toolbar */}
            <div className="bg-indigo-50/70 border border-indigo-200 rounded-2xl p-3.5 sm:p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div className="space-y-0.5">
                <h4 className="text-xs font-black text-indigo-950 flex items-center gap-1.5">
                  <Sparkles className="w-4 h-4 text-indigo-700 shrink-0" />
                  <span>{t('ነባር ተማሪን «ኮርስ መርጦ የሚወስድ» አድርጎ መመደብ', 'Assign Existing Student to Selective Course Mode')}</span>
                </h4>
                <p className="text-[11px] text-indigo-800">
                  {t(
                    'ተማሪው ሁሉንም ኮርስ የማይወስድ ከሆነ እዚህ በመምረጥ የሚወስዳቸውን ኮርሶች ብቻ መመደብ ይችላሉ፤ ውጤቱም በተመረጡት ኮርሶች ብቻ ይሰላል።',
                    'Switch any student to Selective Mode and check only the specific courses they take. Their grades, GPA, portal, and Telegram bot will track only those courses.'
                  )}
                </p>
              </div>

              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 lg:min-w-[380px]">
                <select
                  value={convertStudentUid}
                  onChange={(e) => setConvertStudentUid(e.target.value)}
                  className="flex-1 min-h-[40px] px-3 py-2 rounded-xl border border-indigo-300 bg-white text-xs font-bold text-slate-800 focus:ring-2 focus:ring-indigo-600 cursor-pointer"
                >
                  <option value="">{t('-- ተማሪ ይምረጡ --', '-- Select Student to Assign --')}</option>
                  {regularStudents.map((s) => (
                    <option key={s.uid} value={s.uid}>
                      [{s.id}] {formatStudentName(s, lang)} ({formatProgram(s.program, lang)})
                      {s.graduationStatus === 'DROPPED_OUT' ? ` [${t('ያቋረጠ', 'Dropped')}]` : ''}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={handleConvertToSelective}
                  disabled={!convertStudentUid}
                  className="min-h-[40px] px-4 py-2 rounded-xl bg-indigo-700 hover:bg-indigo-800 disabled:bg-slate-300 text-white text-xs font-bold transition-colors cursor-pointer whitespace-nowrap flex items-center justify-center gap-1.5"
                >
                  <Plus className="w-4 h-4" />
                  <span>{t('ወደ ኮርስ መራጭ ቀይር', 'Make Selective')}</span>
                </button>
              </div>
            </div>

            {/* Two-Column Interactive Workspace: Selective Student List + Course Picker */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
              {/* Left Column: Selective Student List */}
              <div className="lg:col-span-5 border border-slate-200 rounded-2xl bg-slate-50/70 p-3 space-y-3">
                <div className="relative">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5 pointer-events-none" />
                  <input
                    type="text"
                    value={selectiveSearch}
                    onChange={(e) => setSelectiveSearch(e.target.value)}
                    placeholder={t('ኮርስ መራጭ ተማሪ ፈልግ...', 'Search selective students...')}
                    className="w-full pl-9 pr-3 py-2 text-xs bg-white border border-slate-300 rounded-xl focus:ring-2 focus:ring-indigo-600"
                  />
                </div>

                {filteredSelectiveStudents.length === 0 ? (
                  <div className="p-6 text-center bg-white rounded-2xl border border-dashed border-slate-300 space-y-2">
                    <ListChecks className="w-8 h-8 text-indigo-300 mx-auto" />
                    <p className="text-xs font-bold text-slate-700">
                      {t('እስካሁን ኮርስ መርጦ የሚወስድ ተማሪ አልተመዘገበም', 'No selective-course students registered yet')}
                    </p>
                    <p className="text-[11px] text-slate-500">
                      {t(
                        'ከላይ ካለው ዝርዝር ተማሪ ይምረጡ ወይም «አዲስ ኮርስ መራጭ ተማሪ መዝግብ» የሚለውን ይጫኑ።',
                        'Pick an existing student above or click "Register Selective Student" to add one.'
                      )}
                    </p>
                  </div>
                ) : (
                  <div className="space-y-2 max-h-[520px] overflow-y-auto pr-0.5">
                    {filteredSelectiveStudents.map((s) => {
                      const isSelected = activeSelectiveStudent?.uid === s.uid;
                      const chosenCount = (s.selectedCourseIds || []).length;
                      const chosenCredits = allCatalogCourses
                        .filter((c) => isCourseSelectedForStudent(s, c.id))
                        .reduce((sum, c) => sum + (Number(c.credits) || 0), 0);
                      const isDropped = s.graduationStatus === 'DROPPED_OUT';

                      return (
                        <div
                          key={s.uid}
                          onClick={() => setSelectedStudentUid(s.uid)}
                          className={`p-3 rounded-2xl border-2 cursor-pointer transition-all space-y-1.5 ${
                            isSelected
                              ? 'border-indigo-600 bg-white shadow-sm ring-2 ring-indigo-500/20'
                              : 'border-slate-200 bg-white hover:border-indigo-300'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <p className="font-bold text-xs sm:text-sm text-slate-900 truncate">
                                {formatStudentName(s, lang)}
                              </p>
                              <p className="text-[11px] font-mono text-slate-500">
                                {s.id} · {formatProgram(s.program, lang)} ({formatYearLevel(s.currentStudyYear || 1, lang)})
                              </p>
                            </div>
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-indigo-100 text-indigo-800 border border-indigo-200 shrink-0">
                              {chosenCount} {t('ኮርስ', 'courses')} · {chosenCredits} Cr
                            </span>
                          </div>

                          <div className="flex flex-wrap items-center justify-between gap-1.5 pt-1">
                            <div className="flex flex-wrap items-center gap-1">
                              {isDropped && (
                                <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-rose-100 text-rose-800 border border-rose-300">
                                  ⚠️ {t('ያቋረጠ', 'Dropped Out')}
                                </span>
                              )}
                            </div>
                            <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                              {onOpenEditStudent && (
                                <button
                                  type="button"
                                  onClick={() => onOpenEditStudent(s)}
                                  className="px-2 py-1 rounded-lg text-[10px] font-bold bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer inline-flex items-center gap-1"
                                >
                                  <Edit3 className="w-3 h-3" />
                                  <span>{t('አርም', 'Edit')}</span>
                                </button>
                              )}
                              {onSelectIdCard && (
                                <button
                                  type="button"
                                  onClick={() => onSelectIdCard(s)}
                                  className="px-2 py-1 rounded-lg text-[10px] font-bold bg-slate-900 hover:bg-slate-800 text-amber-300 cursor-pointer inline-flex items-center gap-1"
                                >
                                  <IdCard className="w-3 h-3" />
                                  <span>{t('መታወቂያ', 'ID Card')}</span>
                                </button>
                              )}
                              {onSelectPrintTranscript && (
                                <button
                                  type="button"
                                  onClick={() => onSelectPrintTranscript(s)}
                                  className="px-2 py-1 rounded-lg text-[10px] font-bold bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 cursor-pointer inline-flex items-center gap-1"
                                >
                                  <Printer className="w-3 h-3" />
                                  <span>{t('ትራንስክሪፕት', 'Transcript')}</span>
                                </button>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Right Column: Interactive Course Assignment Panel */}
              <div className="lg:col-span-7 border border-slate-200 rounded-2xl bg-white p-4 space-y-4">
                {!activeSelectiveStudent ? (
                  <div className="p-10 text-center text-slate-400 space-y-2">
                    <BookOpen className="w-10 h-10 mx-auto text-slate-300" />
                    <p className="text-xs font-bold text-slate-600">
                      {t('ኮርሶችን ለመመደብ ከግራ በኩል ተማሪ ይምረጡ', 'Select a selective student on the left to assign courses')}
                    </p>
                  </div>
                ) : (() => {
                  const selectedCoursesList = allCatalogCourses.filter((c) =>
                    isCourseSelectedForStudent(activeSelectiveStudent, c.id)
                  );
                  const totalSelectedCredits = selectedCoursesList.reduce(
                    (sum, c) => sum + (Number(c.credits) || 0),
                    0
                  );
                  const stats = getStudentPerformanceStats(
                    activeSelectiveStudent,
                    allCatalogCourses,
                    grades,
                    'ALL',
                    'ALL'
                  );

                  return (
                    <>
                      {/* Selected Student Banner */}
                      <div className="bg-slate-900 text-white rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <h4 className="font-black text-sm sm:text-base text-white">
                              {formatStudentName(activeSelectiveStudent, lang)}
                            </h4>
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-indigo-500/30 text-indigo-200 border border-indigo-400/40">
                              🎯 {t('ኮርስ መርጦ የሚወስድ', 'Selective')}
                            </span>
                            {activeSelectiveStudent.graduationStatus === 'DROPPED_OUT' && (
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-rose-500 text-white">
                                ⚠️ {t('ያቋረጠ', 'Dropped Out')}
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-slate-300 font-mono">
                            ID: {activeSelectiveStudent.id} · {formatProgram(activeSelectiveStudent.program, lang)} ·{' '}
                            {t('የተመረጡ ኮርሶች:', 'Chosen Courses:')} <strong className="text-amber-300">{selectedCoursesList.length}</strong> ({totalSelectedCredits} Cr) ·{' '}
                            GPA: <strong className="text-emerald-300">{stats.gpaStr}</strong>
                          </p>
                        </div>

                        <button
                          type="button"
                          onClick={() => handleReturnToRegularMode(activeSelectiveStudent)}
                          className="px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-amber-200 text-[11px] font-bold transition-colors cursor-pointer inline-flex items-center gap-1.5 self-start sm:self-auto"
                          title={t('ተማሪውን ወደ መደበኛ (ሁሉንም የፕሮግራም ኮርሶች የሚወስድ) መልስ', 'Restore to Regular full-program mode')}
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          <span>{t('ወደ መደበኛ መልስ', 'Switch to Regular')}</span>
                        </button>
                      </div>

                      {/* Course Filter Bar */}
                      <div className="grid grid-cols-1 sm:grid-cols-4 gap-2 bg-slate-50 p-3 rounded-2xl border border-slate-200">
                        <div className="relative sm:col-span-2">
                          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5 pointer-events-none" />
                          <input
                            type="text"
                            value={courseSearch}
                            onChange={(e) => setCourseSearch(e.target.value)}
                            placeholder={t('ኮርስ በስም፣ በኮድ ወይም በመምህር ፈልግ...', 'Search courses by title, code, or instructor...')}
                            className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-slate-300 rounded-xl focus:ring-2 focus:ring-indigo-600"
                          />
                        </div>

                        <select
                          value={courseProgramFilter}
                          onChange={(e) => setCourseProgramFilter(e.target.value as any)}
                          className="px-2.5 py-1.5 text-xs font-semibold bg-white border border-slate-300 rounded-xl cursor-pointer"
                        >
                          <option value="ALL">{t('ሁሉም ፕሮግራም', 'All Programs')}</option>
                          <option value="Degree">{formatProgram('Degree', lang)}</option>
                          <option value="Diploma">{formatProgram('Diploma', lang)}</option>
                        </select>

                        <div className="flex gap-1.5">
                          <select
                            value={courseYearFilter}
                            onChange={(e) => setCourseYearFilter(e.target.value)}
                            className="flex-1 px-2 py-1.5 text-xs font-semibold bg-white border border-slate-300 rounded-xl cursor-pointer"
                          >
                            <option value="ALL">{t('ዓመት', 'Year')}</option>
                            {availableCourseYears.map((y) => (
                              <option key={y} value={y}>{formatCalendarYear(y, lang)}</option>
                            ))}
                          </select>
                          <select
                            value={courseSemFilter}
                            onChange={(e) => setCourseSemFilter(e.target.value)}
                            className="flex-1 px-2 py-1.5 text-xs font-semibold bg-white border border-slate-300 rounded-xl cursor-pointer"
                          >
                            <option value="ALL">{t('ሴም', 'Sem')}</option>
                            <option value="1">{formatSemester('1', lang)}</option>
                            <option value="2">{formatSemester('2', lang)}</option>
                          </select>
                        </div>
                      </div>

                      {/* Bulk Select / Clear Buttons */}
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className="text-slate-600 font-semibold">
                          {t('የሚወስዳቸውን ኮርሶች ምልክት ያድርጉ፦', 'Check the courses this student is taking:')}{' '}
                          <span className="font-mono text-slate-400">({filteredCatalogCourses.length})</span>
                        </span>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => handleSelectAllVisibleCourses(activeSelectiveStudent)}
                            className="px-2.5 py-1 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border border-indigo-200 text-[11px] font-bold cursor-pointer"
                          >
                            ✓ {t('የሚታዩትን ሁሉ ምረጥ', 'Select Visible')}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleClearVisibleCourses(activeSelectiveStudent)}
                            className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-300 text-[11px] font-bold cursor-pointer"
                          >
                            {t('የሚታዩትን አንሳ', 'Clear Visible')}
                          </button>
                        </div>
                      </div>

                      {/* Course Checklist */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-[380px] overflow-y-auto pr-1">
                        {filteredCatalogCourses.map((c) => {
                          const checked = isCourseSelectedForStudent(activeSelectiveStudent, c.id);
                          const cYear = c.academicYear || (c.schedule?.includes('2018') ? '2018' : '2019');
                          const cSem = c.semester || (c.schedule?.includes('2ኛ') ? '2' : '1');
                          return (
                            <label
                              key={c.id}
                              className={`p-3 rounded-xl border-2 flex items-start gap-2.5 cursor-pointer transition-all ${
                                checked
                                  ? 'border-emerald-600 bg-emerald-50/70 shadow-2xs'
                                  : 'border-slate-200 bg-white hover:border-slate-300'
                              }`}
                            >
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => handleToggleStudentCourse(activeSelectiveStudent, c)}
                                className="mt-0.5 w-4 h-4 rounded border-slate-300 text-emerald-700 focus:ring-emerald-600 cursor-pointer"
                              />
                              <div className="min-w-0 flex-1">
                                <div className="flex flex-wrap items-center gap-1">
                                  <span
                                    className={`px-1.5 py-0.5 rounded text-[9px] font-black ${
                                      c.program === 'Degree'
                                        ? 'bg-indigo-100 text-indigo-800'
                                        : 'bg-emerald-100 text-emerald-800'
                                    }`}
                                  >
                                    {formatProgram(c.program, lang)}
                                  </span>
                                  <span className="text-[10px] font-mono text-slate-500">
                                    {cYear} S{cSem} · {c.credits}Cr
                                  </span>
                                  {c.code && (
                                    <span className="text-[10px] font-mono font-bold text-slate-600">
                                      [{c.code}]
                                    </span>
                                  )}
                                </div>
                                <p className="text-xs font-bold text-slate-900 mt-0.5 leading-snug">
                                  {formatCourseTitle(c.name, lang)}
                                </p>
                                <p className="text-[10px] text-slate-500 truncate mt-0.5">
                                  {t('መምህር:', 'Instructor:')} {formatTeacherDisplay(c.teacher, lang)}
                                </p>
                              </div>
                            </label>
                          );
                        })}
                      </div>
                    </>
                  );
                })()}
              </div>
            </div>
          </div>
        )}

        {/* SUB-TAB 2: Dropped-Out Students Archive & Controls */}
        {subTab === 'dropouts' && (
          <div className="space-y-5">
            {/* Mark Student Dropped Out Form */}
            <form
              onSubmit={handleMarkStudentDroppedOut}
              className="bg-rose-50/70 border border-rose-200 rounded-2xl p-4 space-y-3"
            >
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="w-5 h-5 text-rose-700 shrink-0 mt-0.5" />
                <div>
                  <h4 className="text-xs sm:text-sm font-black text-rose-950">
                    {t('ትምህርት ያቋረጠ ተማሪ መለያ መስጫ', 'Identify & Mark Dropped-Out Student')}
                  </h4>
                  <p className="text-[11px] text-rose-800">
                    {t(
                      'ያቋረጠ ተማሪ መለያ ሲሰጠው ቀድሞ ያለው ውጤት ሳይጠፋ በሁሉም ዝርዝሮች፣ በውጤት ገጾች እና በቴሌግራም ቦት ላይ «ያቋረጠ» የሚል መለያ ይታያል።',
                      'Marking a student as Dropped Out preserves their past records while displaying a clear Withdrawn/Dropped-Out indicator across rosters, grade entry, and the Telegram bot.'
                    )}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 items-end">
                <div className="md:col-span-4">
                  <label className="block text-[11px] font-bold text-rose-950 mb-1">
                    {t('ተማሪ ይምረጡ', 'Select Student')}
                  </label>
                  <select
                    value={markDropStudentUid}
                    onChange={(e) => setMarkDropStudentUid(e.target.value)}
                    className="w-full min-h-[40px] px-3 py-2 rounded-xl border border-rose-300 bg-white text-xs font-bold text-slate-800 cursor-pointer"
                  >
                    <option value="">{t('-- ተማሪ ይምረጡ --', '-- Select Student --')}</option>
                    {activeNonDropoutStudents.map((s) => (
                      <option key={s.uid} value={s.uid}>
                        [{s.id}] {formatStudentName(s, lang)} ({formatProgram(s.program, lang)})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="md:col-span-3">
                  <label className="block text-[11px] font-bold text-rose-950 mb-1">
                    {t('ያቋረጠበት ወቅት / ቀን', 'Dropout Term / Date')}
                  </label>
                  <input
                    type="text"
                    value={markDropDate}
                    onChange={(e) => setMarkDropDate(e.target.value)}
                    placeholder={t('ምሳሌ: 2019 ዓ.ም 1ኛ ሴሚስተር', 'e.g., 2019 E.C. Sem 1')}
                    className="w-full min-h-[40px] px-3 py-2 rounded-xl border border-rose-300 bg-white text-xs font-medium"
                  />
                </div>

                <div className="md:col-span-3">
                  <label className="block text-[11px] font-bold text-rose-950 mb-1">
                    {t('ምክንያት / ማስታወሻ (አማራጭ)', 'Reason / Note (Optional)')}
                  </label>
                  <input
                    type="text"
                    value={markDropReason}
                    onChange={(e) => setMarkDropReason(e.target.value)}
                    placeholder={t('ምሳሌ: በጤና / በግል ምክንያት', 'e.g., Health / Personal reason')}
                    className="w-full min-h-[40px] px-3 py-2 rounded-xl border border-rose-300 bg-white text-xs font-medium"
                  />
                </div>

                <div className="md:col-span-2">
                  <button
                    type="submit"
                    disabled={!markDropStudentUid}
                    className="w-full min-h-[40px] px-3 py-2 rounded-xl bg-rose-700 hover:bg-rose-800 disabled:bg-slate-300 text-white text-xs font-bold transition-colors cursor-pointer flex items-center justify-center gap-1.5"
                  >
                    <UserX className="w-4 h-4" />
                    <span>{t('ያቋረጠ አድርግ', 'Mark Dropout')}</span>
                  </button>
                </div>
              </div>
            </form>

            {/* Search Dropouts */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <div className="relative flex-1 max-w-md">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5 pointer-events-none" />
                <input
                  type="text"
                  value={dropoutSearch}
                  onChange={(e) => setDropoutSearch(e.target.value)}
                  placeholder={t('ያቋረጡ ተማሪዎችን በስም ወይም በID ፈልግ...', 'Search dropped-out students...')}
                  className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-xl focus:ring-2 focus:ring-rose-600"
                />
              </div>
              <span className="text-xs font-bold text-slate-600">
                {t('ጠቅላላ ያቋረጡ ተማሪዎች:', 'Total Dropped Out:')} <strong>{droppedOutStudents.length}</strong>
              </span>
            </div>

            {filteredDroppedOutStudents.length === 0 ? (
              <div className="p-8 text-center bg-slate-50 rounded-2xl border border-dashed border-slate-300 space-y-1.5">
                <UserCheck className="w-8 h-8 text-emerald-500 mx-auto" />
                <p className="text-xs font-bold text-slate-700">
                  {t('ምንም ያቋረጠ ተማሪ አልተመዘገበም', 'No dropped-out students recorded')}
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto border border-slate-200 rounded-2xl">
                <table className="w-full text-left text-xs text-slate-700">
                  <thead className="bg-rose-50/80 text-[10px] font-bold uppercase text-rose-950 border-b border-rose-200">
                    <tr>
                      <th className="p-3">#</th>
                      <th className="p-3">ID</th>
                      <th className="p-3">{t('የተማሪ ስም', 'Student Name')}</th>
                      <th className="p-3">{t('ፕሮግራም / መንገድ', 'Program / Mode')}</th>
                      <th className="p-3">{t('ያቋረጠበት ወቅት', 'Dropout Date/Term')}</th>
                      <th className="p-3">{t('ምክንያት / ማስታወሻ', 'Reason / Note')}</th>
                      <th className="p-3 text-right">{t('ተግባር', 'Actions')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredDroppedOutStudents.map((s, idx) => (
                      <tr key={s.uid} className="hover:bg-rose-50/30">
                        <td className="p-3 font-mono text-slate-400">{idx + 1}</td>
                        <td className="p-3 font-mono font-bold text-slate-900 whitespace-nowrap">{s.id}</td>
                        <td className="p-3">
                          <span className="font-bold text-slate-900 block">{formatStudentName(s, lang)}</span>
                          <span className="inline-flex items-center gap-1 mt-0.5 px-2 py-0.5 rounded-full text-[10px] font-black bg-rose-100 text-rose-800 border border-rose-300">
                            ⚠️ {formatGradStatus('DROPPED_OUT', lang)}
                          </span>
                        </td>
                        <td className="p-3">
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                              s.program === 'Degree' ? 'bg-indigo-100 text-indigo-800' : 'bg-emerald-100 text-emerald-800'
                            }`}
                          >
                            {formatProgram(s.program, lang)}
                          </span>
                          {s.studyMode === 'SELECTIVE' && (
                            <span className="ml-1 px-2 py-0.5 rounded text-[10px] font-bold bg-violet-100 text-violet-800">
                              🎯 {t('መርጦ የሚወስድ', 'Selective')}
                            </span>
                          )}
                        </td>
                        <td className="p-3 text-xs text-slate-700 font-medium">
                          {s.droppedOutDate || '—'}
                        </td>
                        <td className="p-3 text-xs text-slate-600 max-w-[220px]">
                          {s.droppedOutReason || '—'}
                        </td>
                        <td className="p-3 text-right space-x-1.5 whitespace-nowrap">
                          {onOpenEditStudent && (
                            <button
                              type="button"
                              onClick={() => onOpenEditStudent(s)}
                              className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-[11px] font-bold cursor-pointer inline-flex items-center gap-1"
                            >
                              <Edit3 className="w-3 h-3" />
                              <span>{t('አርም', 'Edit')}</span>
                            </button>
                          )}
                          {onSelectIdCard && (
                            <button
                              type="button"
                              onClick={() => onSelectIdCard(s)}
                              className="px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-amber-300 text-[11px] font-bold cursor-pointer inline-flex items-center gap-1"
                            >
                              <IdCard className="w-3 h-3" />
                              <span>{t('መታወቂያ', 'ID Card')}</span>
                            </button>
                          )}
                          {onSelectPrintTranscript && (
                            <button
                              type="button"
                              onClick={() => onSelectPrintTranscript(s)}
                              className="px-2.5 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 text-[11px] font-bold cursor-pointer inline-flex items-center gap-1"
                            >
                              <Printer className="w-3 h-3" />
                              <span>{t('ትራንስክሪፕት', 'Transcript')}</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handleReactivateStudent(s)}
                            className="px-2.5 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-[11px] font-bold cursor-pointer inline-flex items-center gap-1"
                          >
                            <RotateCcw className="w-3 h-3" />
                            <span>{t('ወደ ትምህርት መልስ', 'Reactivate')}</span>
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
