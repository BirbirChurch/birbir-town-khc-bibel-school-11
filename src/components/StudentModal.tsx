import React, { useState, useEffect, useMemo } from 'react';
import { UserPlus, Edit3, X, Mail, Phone, Search, AlertTriangle, CheckSquare, Square, ListChecks } from 'lucide-react';
import { Course, GraduationStatus, ProgramType, Student, StudentStudyMode } from '../types.ts';
import { getInitial2018HistoricalCourses } from '../data/curriculumCourses.ts';
import { normalizeCourseAliasId } from '../utils/gradeCalculations.ts';
import { useLanguage, formatProgram, formatGender, formatYearLevel, formatCourseTitle, formatCalendarYear, formatSemester } from '../utils/i18n.tsx';
import {
  buildCanonicalStudentUid,
  formatProgramPrefixedStudentId,
  transliterateAmharicNameToEnglish
} from '../utils/studentIdentity.ts';

interface StudentModalProps {
  existingUids: string[];
  studentToEdit?: Student | null;
  courses?: Course[];
  defaultStudyMode?: StudentStudyMode;
  onClose: () => void;
  onSave: (student: Student) => void;
  showNotify: (msg: string, type?: 'success' | 'error' | 'warning' | 'info') => void;
}

export const StudentModal: React.FC<StudentModalProps> = ({
  existingUids,
  studentToEdit,
  courses = [],
  defaultStudyMode,
  onClose,
  onSave,
  showNotify
}) => {
  const { lang, t } = useLanguage();
  const isEdit = !!studentToEdit;

  const [id, setId] = useState(
    studentToEdit?.id ? formatProgramPrefixedStudentId(studentToEdit.id, studentToEdit.program) : ''
  );
  const [name, setName] = useState(studentToEdit?.name || '');
  const [nameEn, setNameEn] = useState(
    studentToEdit?.nameEn || (studentToEdit?.name ? transliterateAmharicNameToEnglish(studentToEdit.name) : '')
  );
  const [nameEnTouched, setNameEnTouched] = useState<boolean>(Boolean(studentToEdit?.nameEn));
  const [gender, setGender] = useState<'ወንድ' | 'ሴት'>(studentToEdit?.gender || 'ወንድ');
  const [program, setProgram] = useState<ProgramType>(studentToEdit?.program || 'Degree');
  const [admissionYear, setAdmissionYear] = useState(studentToEdit?.admissionYear || '2019');
  const [currentStudyYear, setCurrentStudyYear] = useState<number>(studentToEdit?.currentStudyYear || 1);
  const [degreeTrack, setDegreeTrack] = useState<'2_YEAR' | '3_YEAR'>(studentToEdit?.degreeTrack || '3_YEAR');
  const [priorDiploma, setPriorDiploma] = useState(studentToEdit?.priorDiploma || false);
  const [graduationStatus, setGraduationStatus] = useState<GraduationStatus>(
    studentToEdit?.graduationStatus || 'ACTIVE'
  );
  const [droppedOutDate, setDroppedOutDate] = useState(studentToEdit?.droppedOutDate || '');
  const [droppedOutReason, setDroppedOutReason] = useState(studentToEdit?.droppedOutReason || '');
  const [studyMode, setStudyMode] = useState<StudentStudyMode>(
    studentToEdit?.studyMode || defaultStudyMode || 'REGULAR'
  );
  const [selectedCourseIds, setSelectedCourseIds] = useState<string[]>(
    studentToEdit?.selectedCourseIds || []
  );
  const [courseSearch, setCourseSearch] = useState('');
  const [courseProgramFilter, setCourseProgramFilter] = useState<'ALL' | ProgramType>('ALL');
  const [email, setEmail] = useState(studentToEdit?.email || '');
  const [phone, setPhone] = useState(studentToEdit?.phone || '');

  useEffect(() => {
    if (studentToEdit) {
      setId(formatProgramPrefixedStudentId(studentToEdit.id || '', studentToEdit.program));
      setName(studentToEdit.name || '');
      setNameEn(studentToEdit.nameEn || transliterateAmharicNameToEnglish(studentToEdit.name || ''));
      setNameEnTouched(Boolean(studentToEdit.nameEn));
      setGender(studentToEdit.gender || 'ወንድ');
      setProgram(studentToEdit.program || 'Degree');
      setAdmissionYear(studentToEdit.admissionYear || '2019');
      setCurrentStudyYear(studentToEdit.currentStudyYear || 1);
      setDegreeTrack(studentToEdit.degreeTrack || '3_YEAR');
      setPriorDiploma(studentToEdit.priorDiploma || false);
      setGraduationStatus(studentToEdit.graduationStatus || 'ACTIVE');
      setDroppedOutDate(studentToEdit.droppedOutDate || '');
      setDroppedOutReason(studentToEdit.droppedOutReason || '');
      setStudyMode(studentToEdit.studyMode || 'REGULAR');
      setSelectedCourseIds(studentToEdit.selectedCourseIds || []);
      setEmail(studentToEdit.email || '');
      setPhone(studentToEdit.phone || '');
    } else if (defaultStudyMode) {
      setStudyMode(defaultStudyMode);
    }
  }, [studentToEdit, defaultStudyMode]);

  const allAvailableCourses = useMemo(() => {
    const map = new Map<string, Course>();
    [...courses, ...getInitial2018HistoricalCourses()].forEach((c) => {
      const key = normalizeCourseAliasId(c.id);
      if (!map.has(key)) {
        map.set(key, c);
      }
    });
    return Array.from(map.values()).sort((a, b) => {
      if (a.academicYear !== b.academicYear) return (b.academicYear || '').localeCompare(a.academicYear || '');
      if ((a.semester || '') !== (b.semester || '')) return (a.semester || '').localeCompare(b.semester || '');
      return (a.code || '').localeCompare(b.code || '');
    });
  }, [courses]);

  const selectedNormalizedSet = useMemo(() => {
    return new Set(selectedCourseIds.map((cid) => normalizeCourseAliasId(cid)));
  }, [selectedCourseIds]);

  const filteredCatalogCourses = useMemo(() => {
    const q = courseSearch.trim().toLowerCase();
    return allAvailableCourses.filter((c) => {
      if (courseProgramFilter !== 'ALL' && c.program !== courseProgramFilter) return false;
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        (c.code || '').toLowerCase().includes(q) ||
        (c.teacher || '').toLowerCase().includes(q)
      );
    });
  }, [allAvailableCourses, courseSearch, courseProgramFilter]);

  const toggleCourseSelection = (courseId: string) => {
    const norm = normalizeCourseAliasId(courseId);
    setSelectedCourseIds((prev) => {
      const has = prev.some((x) => normalizeCourseAliasId(x) === norm);
      if (has) {
        return prev.filter((x) => normalizeCourseAliasId(x) !== norm);
      }
      return [...prev, courseId];
    });
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const rawId = id.trim();
    const cleanName = name.trim();

    if (!rawId || !cleanName) {
      showNotify(t('እባክዎ ሙሉ መረጃዎችን ያስገቡ!', 'Please fill in all required fields!'), 'error');
      return;
    }

    const prefixedId = formatProgramPrefixedStudentId(rawId, program);
    const cleanNameEn = nameEn.trim() || transliterateAmharicNameToEnglish(cleanName);
    const targetUid = isEdit ? studentToEdit.uid : buildCanonicalStudentUid(prefixedId, program);

    if (!isEdit && existingUids.includes(targetUid)) {
      showNotify(
        t(
          `ይህ የተማሪ መለያ ቁጥር (${prefixedId}) በ${program} ፕሮግራም አስቀድሞ ተመዝግቧል!`,
          `Student ID (${prefixedId}) is already registered in the ${program} program!`
        ),
        'error'
      );
      return;
    }

    const cleanEmail = email.trim();
    const cleanPhone = phone.trim();
    if (cleanEmail && !/^[^\s@<>()[\]\\,;:\s@"]+@(?:[a-zA-Z0-9-]+\.)+[a-zA-Z]{2,}$/.test(cleanEmail)) {
      showNotify(t('እባክዎ ትክክለኛ የኢሜይል አድራሻ ያስገቡ!', 'Please enter a valid email address!'), 'error');
      return;
    }

    onSave({
      ...(studentToEdit || {}),
      uid: targetUid,
      id: prefixedId,
      name: cleanName,
      nameEn: cleanNameEn || undefined,
      gender,
      program,
      admissionYear,
      currentStudyYear,
      degreeTrack: program === 'Degree' ? degreeTrack : undefined,
      priorDiploma: program === 'Degree' ? priorDiploma : false,
      graduationStatus,
      droppedOutDate: graduationStatus === 'DROPPED_OUT' ? (droppedOutDate.trim() || undefined) : undefined,
      droppedOutReason: graduationStatus === 'DROPPED_OUT' ? (droppedOutReason.trim() || undefined) : undefined,
      studyMode,
      selectedCourseIds: studyMode === 'SELECTIVE' ? selectedCourseIds : undefined,
      email: cleanEmail || undefined,
      phone: cleanPhone || undefined
    });
  };

  return (
    <div className="fixed inset-0 bg-slate-950/70 backdrop-blur-xs z-50 flex items-center justify-center p-3 sm:p-4 no-print overflow-y-auto">
      <div className="bg-white rounded-3xl shadow-2xl max-w-lg w-full overflow-hidden border border-slate-200 max-h-[92vh] flex flex-col my-auto">
        <div className="bg-emerald-950 text-white p-4.5 flex justify-between items-center shrink-0">
          <div className="flex items-center gap-2">
            {isEdit ? <Edit3 className="w-4.5 h-4.5 text-amber-400" /> : <UserPlus className="w-4.5 h-4.5 text-amber-400" />}
            <h3 className="font-bold text-sm">
              {isEdit
                ? t(`የተማሪ መረጃ ማስተካከያ - ${studentToEdit.name}`, `Edit Student — ${studentToEdit.nameEn || studentToEdit.name}`)
                : studyMode === 'SELECTIVE'
                  ? t('ኮርስ መርጦ የሚወስድ አዲስ ተማሪ መመዝገቢያ', 'Register New Selective Course Student')
                  : t('አዲስ ተማሪ መመዝገቢያ (Register Student)', 'Register New Student')}
            </h3>
          </div>
          <button onClick={onClose} className="text-slate-400 hover:text-white cursor-pointer p-1">
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 sm:p-6 space-y-3.5 text-xs overflow-y-auto flex-1">
          <div>
            <label className="block font-bold text-slate-700 mb-1">{t('የትምህርት ፕሮግራም', 'Academic Program')}</label>
            <select
              value={program}
              onChange={(e) => {
                const p = e.target.value as ProgramType;
                setProgram(p);
                if (id.trim()) {
                  setId(formatProgramPrefixedStudentId(id, p));
                }
                if (p === 'Diploma') {
                  setDegreeTrack('2_YEAR');
                  setPriorDiploma(false);
                }
              }}
              className="w-full p-2.5 border rounded-xl bg-slate-50 border-slate-300 font-semibold focus:ring-2 focus:ring-emerald-700"
            >
              <option value="Degree">{formatProgram('Degree', lang)} ({t('Degree Program — deg', 'Bachelor of Theology — deg')})</option>
              <option value="Diploma">{formatProgram('Diploma', lang)} ({t('2 ዓመት — dep', '2 Years — dep')})</option>
            </select>
          </div>

          {/* Study Mode Selection: Regular vs Selective Course */}
          <div className="p-3 bg-violet-50/70 border border-violet-200 rounded-xl space-y-2">
            <label className="block font-bold text-violet-950">{t('የትምህርት አወሳሰድ ሁኔታ (Study Mode)', 'Study Mode (Course Enrollment)')}</label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <label
                className={`flex items-start gap-2 p-2.5 rounded-xl border cursor-pointer transition ${
                  studyMode === 'REGULAR'
                    ? 'bg-white border-emerald-500 ring-2 ring-emerald-500/20 text-emerald-950'
                    : 'bg-white/60 border-slate-200 text-slate-700 hover:bg-white'
                }`}
              >
                <input
                  type="radio"
                  name="studyMode"
                  checked={studyMode === 'REGULAR'}
                  onChange={() => setStudyMode('REGULAR')}
                  className="mt-0.5 text-emerald-700 focus:ring-emerald-600"
                />
                <div>
                  <div className="font-bold">{t('መደበኛ ተማሪ (Regular)', 'Regular Full Program')}</div>
                  <div className="text-[10px] text-slate-500">{t('ሁሉንም የፕሮግራሙን ኮርሶች ይወስዳል', 'Enrolled in all program courses')}</div>
                </div>
              </label>
              <label
                className={`flex items-start gap-2 p-2.5 rounded-xl border cursor-pointer transition ${
                  studyMode === 'SELECTIVE'
                    ? 'bg-white border-violet-600 ring-2 ring-violet-500/20 text-violet-950'
                    : 'bg-white/60 border-slate-200 text-slate-700 hover:bg-white'
                }`}
              >
                <input
                  type="radio"
                  name="studyMode"
                  checked={studyMode === 'SELECTIVE'}
                  onChange={() => setStudyMode('SELECTIVE')}
                  className="mt-0.5 text-violet-700 focus:ring-violet-600"
                />
                <div>
                  <div className="font-bold">{t('ኮርስ መርጦ የሚወስድ (Selective)', 'Selective Course Student')}</div>
                  <div className="text-[10px] text-slate-500">{t('የተመረጡ ኮርሶችን ብቻ ይወስዳል', 'Takes only selected courses')}</div>
                </div>
              </label>
            </div>
          </div>

          {/* Inline Course Checklist when Selective Mode is Active */}
          {studyMode === 'SELECTIVE' && (
            <div className="p-3 bg-violet-50/40 border border-violet-300/80 rounded-2xl space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-violet-950 flex items-center gap-1.5">
                  <ListChecks className="w-4 h-4 text-violet-700" />
                  {t(`የተመረጡ ኮርሶች (${selectedCourseIds.length})`, `Selected Courses (${selectedCourseIds.length})`)}
                </span>
                <select
                  value={courseProgramFilter}
                  onChange={(e) => setCourseProgramFilter(e.target.value as 'ALL' | ProgramType)}
                  className="px-2 py-1 border border-violet-200 rounded-lg bg-white text-[11px] font-semibold text-slate-700"
                >
                  <option value="ALL">{t('ሁሉም ፕሮግራም', 'All Programs')}</option>
                  <option value="Degree">{formatProgram('Degree', lang)}</option>
                  <option value="Diploma">{formatProgram('Diploma', lang)}</option>
                </select>
              </div>
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
                <input
                  type="text"
                  value={courseSearch}
                  onChange={(e) => setCourseSearch(e.target.value)}
                  placeholder={t('ኮርስ ወይም መምህር ይፈልጉ...', 'Search course or teacher...')}
                  className="w-full pl-8 pr-3 py-1.5 bg-white border border-violet-200 rounded-xl text-[11px] focus:outline-none focus:ring-2 focus:ring-violet-500"
                />
              </div>
              <div className="max-h-44 overflow-y-auto space-y-1 pr-1">
                {filteredCatalogCourses.length === 0 ? (
                  <p className="text-[11px] text-slate-500 text-center py-3">{t('ኮርስ አልተገኘም', 'No courses found')}</p>
                ) : (
                  filteredCatalogCourses.map((c) => {
                    const checked = selectedNormalizedSet.has(normalizeCourseAliasId(c.id));
                    return (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => toggleCourseSelection(c.id)}
                        className={`w-full flex items-center justify-between gap-2 p-2 rounded-xl border text-left transition cursor-pointer ${
                          checked
                            ? 'bg-violet-100/90 border-violet-400 text-violet-950'
                            : 'bg-white border-slate-200 hover:bg-slate-50 text-slate-800'
                        }`}
                      >
                        <div className="flex items-start gap-2 min-w-0">
                          {checked ? (
                            <CheckSquare className="w-4 h-4 text-violet-700 shrink-0 mt-0.5" />
                          ) : (
                            <Square className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                          )}
                          <div className="min-w-0">
                            <div className="font-bold truncate">{formatCourseTitle(c.name, lang)}</div>
                            <div className="text-[10px] text-slate-500 truncate">
                              {c.code || '—'} · {formatProgram(c.program, lang)} · {formatCalendarYear(c.academicYear || '2019', lang)} · {formatSemester(c.semester || '1', lang)}
                            </div>
                          </div>
                        </div>
                        <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 shrink-0">
                          {c.credits} Cr
                        </span>
                      </button>
                    );
                  })
                )}
              </div>
              {selectedCourseIds.length === 0 && (
                <p className="text-[10px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2 py-1">
                  {t(
                    'ማሳሰቢያ፡ ኮርሶችን አሁን መምረጥ ወይም በኋላ ከ"ኮርስ መራጮች" ገጽ ማስተካከል ይችላሉ።',
                    'Note: You can select courses now or later from the Selective Courses manager tab.'
                  )}
                </p>
              )}
            </div>
          )}

          {/* Degree Track Options */}
          {program === 'Degree' && (
            <div className="p-3 bg-indigo-50/70 border border-indigo-200 rounded-xl space-y-2">
              <label className="block font-bold text-indigo-950">{t('የድግሪ ትምህርት ዝግጅት / መንገድ፦', 'Degree Track:')}</label>
              <div className="space-y-1.5">
                <label className="flex items-center gap-2 cursor-pointer font-medium text-slate-800">
                  <input
                    type="radio"
                    name="degreeTrack"
                    checked={degreeTrack === '2_YEAR'}
                    onChange={() => {
                      setDegreeTrack('2_YEAR');
                      setPriorDiploma(true);
                    }}
                    className="text-indigo-600 focus:ring-indigo-500"
                  />
                  <span>{t('የ2 ዓመት ድግሪ (ቀድሞ የመጽሐፍ ቅዱስ ዲፕሎማ ያላቸው - 4 ሴሚስተር)', '2-Year Degree (Prior Bible Diploma — 4 Semesters)')}</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer font-medium text-slate-800">
                  <input
                    type="radio"
                    name="degreeTrack"
                    checked={degreeTrack === '3_YEAR'}
                    onChange={() => {
                      setDegreeTrack('3_YEAR');
                      setPriorDiploma(false);
                    }}
                    className="text-indigo-600 focus:ring-indigo-500"
                  />
                  <span>{t('መደበኛ የ3 ዓመት ድግሪ (5 ወይም 6 ሴሚስተር)', 'Regular 3-Year Degree (5–6 Semesters)')}</span>
                </label>
              </div>
            </div>
          )}

          <div>
            <label className="block font-bold text-slate-700 mb-1">
              {t('የመለያ ኮድ (Student ID No)', 'Student ID No.')}{' '}
              <span className="font-mono text-[10px] text-emerald-700">
                ({program === 'Degree' ? 'deg...' : 'dep...'})
              </span>
            </label>
            <input
              type="text"
              value={id}
              onChange={(e) => setId(e.target.value)}
              placeholder={program === 'Degree' ? t('ምሳሌ: deg201936', 'e.g., deg201936') : t('ምሳሌ: dep201929', 'e.g., dep201929')}
              required
              className="w-full p-2.5 border rounded-xl bg-slate-50 border-slate-300 font-mono font-bold focus:ring-2 focus:ring-emerald-700"
            />
            <p className="text-[10px] text-slate-500 mt-1">
              {t(
                `ለዲፕሎማ "dep"፣ ለድግሪ "deg" በራስ-ሰር ይጨመራል (ውጤት: ${id.trim() ? formatProgramPrefixedStudentId(id, program) : program === 'Degree' ? 'deg201936' : 'dep201929'})።`,
                `Diploma IDs auto-prefix with "dep" and Degree IDs with "deg" (Preview: ${id.trim() ? formatProgramPrefixedStudentId(id, program) : program === 'Degree' ? 'deg201936' : 'dep201929'}).`
              )}
            </p>
          </div>

          <div>
            <label className="block font-bold text-slate-700 mb-1">{t('የተማሪው ሙሉ ስም በአማርኛ (Amharic Full Name)', 'Student Full Name (Amharic)')}</label>
            <input
              type="text"
              value={name}
              onChange={(e) => {
                const nextAm = e.target.value;
                setName(nextAm);
                if (!nameEnTouched) {
                  setNameEn(transliterateAmharicNameToEnglish(nextAm));
                }
              }}
              placeholder={t('የተማሪውን ሙሉ ስም በአማርኛ ይጻፉ...', 'Enter student full name in Amharic...')}
              required
              className="w-full p-2.5 border rounded-xl bg-slate-50 border-slate-300 focus:ring-2 focus:ring-emerald-700 font-medium text-sm"
            />
          </div>

          <div>
            <label className="block font-bold text-slate-700 mb-1">{t('የተማሪው ሙሉ ስም በእንግሊዝኛ (English Full Name)', 'Student Full Name (English)')}</label>
            <input
              type="text"
              value={nameEn}
              onChange={(e) => {
                setNameEnTouched(true);
                setNameEn(e.target.value);
              }}
              placeholder={t('ምሳሌ: Asrat Daniel', 'e.g., Asrat Daniel')}
              className="w-full p-2.5 border rounded-xl bg-slate-50 border-slate-300 focus:ring-2 focus:ring-emerald-700 font-medium text-sm"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-bold text-slate-700 mb-1">{t('ጾታ', 'Gender')}</label>
              <select
                value={gender}
                onChange={(e) => setGender(e.target.value as 'ወንድ' | 'ሴት')}
                className="w-full p-2.5 border rounded-xl bg-slate-50 border-slate-300 font-semibold focus:ring-2 focus:ring-emerald-700"
              >
                <option value="ወንድ">{formatGender('ወንድ', lang)}</option>
                <option value="ሴት">{formatGender('ሴት', lang)}</option>
              </select>
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1">{t('የትምህርት ደረጃ', 'Study Year')}</label>
              <select
                value={currentStudyYear}
                onChange={(e) => setCurrentStudyYear(Number(e.target.value))}
                className="w-full p-2.5 border rounded-xl bg-slate-50 border-slate-300 font-semibold focus:ring-2 focus:ring-emerald-700"
              >
                <option value={1}>{formatYearLevel(1, lang)}</option>
                <option value={2}>{formatYearLevel(2, lang)}</option>
                {program === 'Degree' && <option value={3}>{formatYearLevel(3, lang)}</option>}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-bold text-slate-700 mb-1">{t('የገቡበት ዓ.ም (ኢ.ዘ.አ)', 'Admission Year (E.C.)')}</label>
              <input
                type="text"
                value={admissionYear}
                onChange={(e) => setAdmissionYear(e.target.value)}
                placeholder={t('ምሳሌ: 2018 ወይም 2019', 'e.g., 2018 or 2019')}
                required
                className="w-full p-2.5 border rounded-xl bg-slate-50 border-slate-300 font-mono font-bold focus:ring-2 focus:ring-emerald-700"
              />
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1">{t('የተማሪነት ሁኔታ', 'Enrollment Status')}</label>
              <select
                value={graduationStatus}
                onChange={(e) => setGraduationStatus(e.target.value as GraduationStatus)}
                className={`w-full p-2.5 border rounded-xl font-semibold focus:ring-2 focus:ring-emerald-700 ${
                  graduationStatus === 'DROPPED_OUT'
                    ? 'bg-rose-50 border-rose-400 text-rose-900'
                    : 'bg-slate-50 border-slate-300'
                }`}
              >
                <option value="ACTIVE">{t('በመማር ላይ (Active)', 'Active Student')}</option>
                <option value="CANDIDATE">{t('ተማራቂ (Graduation Candidate)', 'Graduating Candidate')}</option>
                <option value="GRADUATED">{t('የተመረቀ (Graduated)', 'Graduated')}</option>
                <option value="DROPPED_OUT">{t('⚠️ ያቋረጠ (Dropped Out)', '⚠️ Dropped Out')}</option>
              </select>
            </div>
          </div>

          {/* Dropout Details when DROPPED_OUT selected */}
          {graduationStatus === 'DROPPED_OUT' && (
            <div className="p-3 bg-rose-50/80 border border-rose-300 rounded-2xl space-y-2.5">
              <div className="flex items-center gap-1.5 text-rose-900 font-bold">
                <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
                <span>{t('ያቋረጠ ተማሪ መለያ ዝርዝር (Dropout Record)', 'Dropout Identification Details')}</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block font-bold text-rose-900 mb-1">{t('ያቋረጠበት ቀን / ዓ.ም', 'Dropout Date / Term')}</label>
                  <input
                    type="text"
                    value={droppedOutDate}
                    onChange={(e) => setDroppedOutDate(e.target.value)}
                    placeholder={t('ምሳሌ: 2019 ዓ.ም (ሴም 1)', 'e.g., 2019 E.C. Sem 1')}
                    className="w-full p-2 border rounded-xl bg-white border-rose-200 focus:ring-2 focus:ring-rose-500 font-medium"
                  />
                </div>
                <div>
                  <label className="block font-bold text-rose-900 mb-1">{t('ምክንያት (አማራጭ)', 'Reason (Optional)')}</label>
                  <input
                    type="text"
                    value={droppedOutReason}
                    onChange={(e) => setDroppedOutReason(e.target.value)}
                    placeholder={t('ምሳሌ: በግል ምክንያት / በዝውውር', 'e.g., Personal / Transfer')}
                    className="w-full p-2 border rounded-xl bg-white border-rose-200 focus:ring-2 focus:ring-rose-500 font-medium"
                  />
                </div>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 bg-emerald-50/60 border border-emerald-200/80 rounded-2xl">
            <div>
              <label className="font-bold text-emerald-950 mb-1 flex items-center gap-1.5">
                <Mail className="w-3.5 h-3.5 text-emerald-700" />
                <span>{t('የተማሪ ኢሜይል (Email)', 'Student Email')}</span>
              </label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="student@example.com"
                className="w-full p-2.5 border rounded-xl bg-white border-emerald-300/80 focus:ring-2 focus:ring-emerald-700 font-medium"
              />
              <p className="text-[10px] text-emerald-800/80 mt-1">
                {t('መረጃዎችን በቀጥታ ለመላክ ያገለግላል', 'Used to send official school info directly')}
              </p>
            </div>

            <div>
              <label className="font-bold text-emerald-950 mb-1 flex items-center gap-1.5">
                <Phone className="w-3.5 h-3.5 text-emerald-700" />
                <span>{t('ስልክ ቁጥር (አማራጭ)', 'Phone (Optional)')}</span>
              </label>
              <input
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="09xxxxxxxx"
                className="w-full p-2.5 border rounded-xl bg-white border-emerald-300/80 focus:ring-2 focus:ring-emerald-700 font-mono"
              />
            </div>
          </div>

          <div className="sticky bottom-0 bg-white/95 backdrop-blur-xs pt-3 pb-1 border-t border-slate-100 flex justify-end gap-2 shrink-0 z-10">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 min-h-[42px] border rounded-xl hover:bg-slate-100 font-semibold text-slate-700 cursor-pointer"
            >
              {t('ሰርዝ', 'Cancel')}
            </button>
            <button
              type="submit"
              className="px-4 py-2.5 min-h-[42px] bg-emerald-800 hover:bg-emerald-900 text-white font-bold rounded-xl shadow-xs cursor-pointer flex items-center gap-1.5"
            >
              <span>{isEdit ? t('ለውጦችን አስቀምጥ', 'Save Changes') : t('መዝግብ', 'Register')}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
