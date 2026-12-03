import React, { useMemo, useState } from 'react';
import { BellRing, BookOpen, Calendar, Clock, Mail, Sparkles, X } from 'lucide-react';
import { Course, ProgramType, TeacherProfile } from '../types.ts';
import { findTeacherEmail } from '../utils/teacherAssignmentEmail.ts';
import {
  CLASS_DAY_OPTIONS,
  ETHIOPIAN_MONTHS_AM,
  ETHIOPIAN_MONTHS_EN,
  ethiopianToIsoGregorian,
  formatIsoDateToDual,
  formatTimeHHMMToDual,
  getCourseScheduleStatus,
  getEthiopianMonthMaxDays,
  gregorianToEthiopian,
  parseIsoDate
} from '../utils/ethiopianCalendar.ts';
import { useLanguage, formatProgram, formatSemester, formatTeacherDisplay } from '../utils/i18n.tsx';

interface CourseModalProps {
  course: Course | null;
  teachers: string[];
  teacherProfiles?: TeacherProfile[];
  onClose: () => void;
  onSave: (courseData: Omit<Course, 'id'> & { id?: string }, notifyInstructor?: boolean) => void;
}

export const CourseModal: React.FC<CourseModalProps> = ({
  course,
  teachers,
  teacherProfiles = [],
  onClose,
  onSave
}) => {
  const { lang, t } = useLanguage();
  const [program, setProgram] = useState<ProgramType>(course ? course.program : 'Degree');
  const [name, setName] = useState(course ? course.name : '');
  const [code, setCode] = useState(course?.code || '');
  const [teacher, setTeacher] = useState(course ? (course.teacher || 'አልተመደበም (—)') : 'አልተመደበም (—)');
  const [schedule, setSchedule] = useState(course ? course.schedule : '');
  const [credits, setCredits] = useState<number>(course ? course.credits : 3);
  const [academicYear, setAcademicYear] = useState(course?.academicYear || '2019');
  const [semester, setSemester] = useState(course?.semester || '1');

  // Structured Ethiopian + Gregorian date & time scheduling fields
  const [startDate, setStartDate] = useState<string>(course?.startDate || '');
  const [endDate, setEndDate] = useState<string>(course?.endDate || '');
  const [classStartTime, setClassStartTime] = useState<string>(course?.classStartTime || '');
  const [classEndTime, setClassEndTime] = useState<string>(course?.classEndTime || '');
  const [classDays, setClassDays] = useState<string[]>(Array.isArray(course?.classDays) ? course.classDays : []);
  const [notifyInstructor, setNotifyInstructor] = useState<boolean>(true);

  const selectedTeacherEmail = findTeacherEmail(teacher, teacherProfiles);

  const normalizedTeachers = useMemo(() => {
    const set = new Set<string>();
    set.add('አልተመደበም (—)');
    teachers.forEach((tr) => {
      if (tr && tr.trim()) set.add(tr);
    });
    return Array.from(set);
  }, [teachers]);

  // Derived Ethiopian parts for interactive Ethiopian date dropdowns (Start & End)
  const defaultEthYear = Number(academicYear) || 2019;
  const startEthParts = useMemo(() => {
    const parsed = parseIsoDate(startDate);
    if (!parsed) return null;
    return gregorianToEthiopian(parsed.year, parsed.month, parsed.day);
  }, [startDate]);

  const endEthParts = useMemo(() => {
    const parsed = parseIsoDate(endDate);
    if (!parsed) return null;
    return gregorianToEthiopian(parsed.year, parsed.month, parsed.day);
  }, [endDate]);

  const startTimeDual = useMemo(() => formatTimeHHMMToDual(classStartTime), [classStartTime]);
  const endTimeDual = useMemo(() => formatTimeHHMMToDual(classEndTime), [classEndTime]);

  const liveScheduleStatus = useMemo(
    () =>
      getCourseScheduleStatus({
        startDate,
        endDate,
        classStartTime,
        classEndTime,
        classDays,
        schedule
      }),
    [startDate, endDate, classStartTime, classEndTime, classDays, schedule]
  );

  const handleEthiopianDateSelect = (
    target: 'start' | 'end',
    nextEthYear: number,
    nextEthMonth: number,
    nextEthDay: number
  ) => {
    const iso = ethiopianToIsoGregorian(nextEthYear, nextEthMonth, nextEthDay);
    if (target === 'start') {
      setStartDate(iso);
    } else {
      setEndDate(iso);
    }
  };

  const toggleClassDay = (dayCode: string) => {
    setClassDays((prev) =>
      prev.includes(dayCode) ? prev.filter((d) => d !== dayCode) : [...prev, dayCode]
    );
  };

  const handleSyncScheduleTextFromDates = () => {
    const startDual = formatIsoDateToDual(startDate);
    const endDual = formatIsoDateToDual(endDate);
    const pieces: string[] = [];
    if (classDays.length > 0) {
      const dayLabels = classDays
        .map((c) => CLASS_DAY_OPTIONS.find((opt) => opt.code === c))
        .filter(Boolean)
        .map((opt) => (lang === 'en' ? opt!.en : opt!.am));
      if (dayLabels.length > 0) pieces.push(dayLabels.join('፣ '));
    }
    if (startDual) {
      if (endDual) {
        const startShort = `${ETHIOPIAN_MONTHS_AM[startDual.ethiopian.month - 1]} ${startDual.ethiopian.day}`;
        const endShort = `${ETHIOPIAN_MONTHS_AM[endDual.ethiopian.month - 1]} ${endDual.ethiopian.day}/${endDual.ethiopian.year}`;
        pieces.push(`${startShort} – ${endShort}`);
      } else {
        pieces.push(`${ETHIOPIAN_MONTHS_AM[startDual.ethiopian.month - 1]} ${startDual.ethiopian.day}/${startDual.ethiopian.year}`);
      }
    }
    if (startTimeDual && endTimeDual) {
      pieces.push(
        lang === 'en'
          ? `${startTimeDual.gregorian}–${endTimeDual.gregorian}`
          : `${startTimeDual.ethiopianAm}–${endTimeDual.ethiopianAm}`
      );
    } else if (startTimeDual) {
      pieces.push(lang === 'en' ? startTimeDual.gregorian : startTimeDual.ethiopianAm);
    }
    if (pieces.length > 0) {
      setSchedule(pieces.join(' | '));
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;

    const autoSummary =
      schedule.trim() ||
      (liveScheduleStatus.hasStructuredSchedule ? liveScheduleStatus.summaryLineAm : 'አልተወሰነም');

    onSave(
      {
        id: course ? course.id : undefined,
        program,
        name: name.trim(),
        code: code.trim() || undefined,
        teacher: teacher || 'አልተመደበም (—)',
        schedule: autoSummary,
        credits: Number(credits) || 3,
        academicYear: academicYear.trim() || undefined,
        semester: semester || undefined,
        startDate: startDate.trim() || undefined,
        endDate: endDate.trim() || undefined,
        classStartTime: classStartTime.trim() || undefined,
        classEndTime: classEndTime.trim() || undefined,
        classDays: classDays.length > 0 ? classDays : undefined,
        oneWeekReminderSentAt:
          course?.oneWeekReminderForDate === startDate.trim() ? course?.oneWeekReminderSentAt : undefined,
        oneWeekReminderForDate:
          course?.oneWeekReminderForDate === startDate.trim() ? course?.oneWeekReminderForDate : undefined,
        assessmentConfig: course?.assessmentConfig,
        remarks: course?.remarks
      },
      notifyInstructor && Boolean(teacher && !teacher.includes('—'))
    );
  };

  return (
    <div className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs z-50 flex items-center justify-center p-2.5 sm:p-4 no-print overflow-y-auto">
      <div className="bg-white rounded-3xl shadow-2xl max-w-xl w-full max-h-[93vh] flex flex-col overflow-hidden border border-slate-200 my-auto">
        <div className="bg-emerald-950 text-white p-4 sm:p-4.5 flex justify-between items-center shrink-0">
          <div className="flex items-center gap-2">
            <BookOpen className="w-4 h-4 text-amber-400 shrink-0" />
            <h3 className="font-bold text-sm">
              {course ? t('የኮርስ መረጃ እና የቀን/ሰዓት ሰሌዳ ማስተካከያ', 'Edit Course & Schedule Details') : t('አዲስ ኮርስ እና የቀን/ሰዓት ሰሌዳ መጨመሪያ', 'Add Course & Schedule Details')}
            </h3>
          </div>
          <button type="button" onClick={onClose} className="text-slate-400 hover:text-white cursor-pointer p-1">
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-4 sm:p-6 space-y-3.5 text-xs overflow-y-auto flex-1">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-bold text-slate-700 mb-1">{t('የትምህርት ፕሮግራም', 'Academic Program')}</label>
              <select
                value={program}
                onChange={(e) => setProgram(e.target.value as ProgramType)}
                className="w-full p-2.5 border rounded-xl bg-slate-50 border-slate-300 font-semibold focus:ring-2 focus:ring-emerald-700 cursor-pointer"
              >
                <option value="Degree">{formatProgram('Degree', lang)} ({t('Degree Program', '3-Year / 2-Year')})</option>
                <option value="Diploma">{formatProgram('Diploma', lang)} ({t('Diploma Program', '2-Year')})</option>
              </select>
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1">{t('የኮርስ ኮድ (አማራጭ)', 'Course Code (Optional)')}</label>
              <input
                type="text"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder={t('ምሳሌ: BTH-101 / DIP-101', 'e.g., BTH-101 / DIP-101')}
                className="w-full p-2.5 border rounded-xl bg-slate-50 border-slate-300 font-mono focus:ring-2 focus:ring-emerald-700"
              />
            </div>
          </div>

          <div>
            <label className="block font-bold text-slate-700 mb-1">{t('የኮርስ ስም', 'Course Title')}</label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={t('ምሳሌ: ሥነ-አፈታት (Hermeneutics)', 'e.g., Biblical Hermeneutics')}
              required
              className="w-full p-2.5 border rounded-xl bg-slate-50 border-slate-300 focus:ring-2 focus:ring-emerald-700 font-medium"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <label className="block font-bold text-slate-700 mb-1">{t('የተመደበ መምህር', 'Assigned Instructor')}</label>
              <select
                value={teacher}
                onChange={(e) => setTeacher(e.target.value)}
                className="w-full p-2.5 border rounded-xl bg-slate-50 border-slate-300 font-medium focus:ring-2 focus:ring-emerald-700 cursor-pointer"
              >
                {normalizedTeachers.map((teacherItem) => (
                  <option key={teacherItem} value={teacherItem}>
                    {formatTeacherDisplay(teacherItem, lang)}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-bold text-slate-700 mb-1">{t('ክሬዲት ሰዓት', 'Credit Hours')}</label>
              <input
                type="number"
                min="1"
                max="6"
                value={credits}
                onChange={(e) => setCredits(parseInt(e.target.value) || 3)}
                className="w-full p-2.5 border rounded-xl bg-slate-50 border-slate-300 font-mono font-bold focus:ring-2 focus:ring-emerald-700"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-bold text-slate-700 mb-1">{t('የትምህርት ዘመን (ዓ.ም)', 'Academic Year (E.C.)')}</label>
              <input
                type="text"
                value={academicYear}
                onChange={(e) => setAcademicYear(e.target.value)}
                placeholder={t('ምሳሌ: 2019', 'e.g., 2019')}
                className="w-full p-2.5 border rounded-xl bg-slate-50 border-slate-300 font-mono focus:ring-2 focus:ring-emerald-700"
              />
            </div>
            <div>
              <label className="block font-bold text-slate-700 mb-1">{t('ሴሚስተር', 'Semester')}</label>
              <select
                value={semester}
                onChange={(e) => setSemester(e.target.value)}
                className="w-full p-2.5 border rounded-xl bg-slate-50 border-slate-300 font-medium focus:ring-2 focus:ring-emerald-700 cursor-pointer"
              >
                <option value="1">{formatSemester('1', lang)}</option>
                <option value="2">{formatSemester('2', lang)}</option>
                <option value="ALL">{t('ሁለቱም / ሁሉም', 'Both / All')}</option>
              </select>
            </div>
          </div>

          {/* Connected Ethiopian & Gregorian Date + Time Section */}
          <div className="rounded-2xl border border-amber-300/90 bg-gradient-to-br from-amber-50/70 via-white to-emerald-50/50 p-3.5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-200/80 pb-2">
              <div className="flex items-center gap-1.5 font-black text-emerald-950">
                <Calendar className="w-4 h-4 text-amber-600 shrink-0" />
                <span>{t('ቀጥታ የቀንና ሰዓት ሰሌዳ (ኢትዮጵያ እና ግሪጎሪያን)', 'Connected Class Dates & Time (Ethiopian & Gregorian)')}</span>
              </div>
              <span className="inline-flex items-center gap-1 text-[10px] font-bold text-amber-900 bg-amber-100 border border-amber-300 px-2 py-0.5 rounded-full">
                <BellRing className="w-3 h-3" />
                <span>{t('1 ሳምንት ሲቀር ራስ-ሰር ኢሜይል', 'Auto 1-Week Email')}</span>
              </span>
            </div>

            {/* Start Date: Gregorian + Interactive Ethiopian Sync */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5 bg-white rounded-xl p-2.5 border border-slate-200">
                <div className="flex items-center justify-between">
                  <label className="font-bold text-slate-800">{t('የመጀመሪያ ቀን (Start Date)', 'Session Start Date')}</label>
                  {startDate && (
                    <button
                      type="button"
                      onClick={() => setStartDate('')}
                      className="text-[10px] text-rose-600 hover:underline font-bold cursor-pointer"
                    >
                      {t('አጽዳ', 'Clear')}
                    </button>
                  )}
                </div>
                <input
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="w-full p-2 border rounded-lg bg-slate-50 border-slate-300 font-mono text-xs focus:ring-2 focus:ring-emerald-700"
                />
                {/* Ethiopian Date Direct Dropdown Picker */}
                <div className="grid grid-cols-3 gap-1 pt-0.5">
                  <select
                    aria-label={t('የኢትዮጵያ ወር', 'Ethiopian Month')}
                    value={startEthParts?.month || 1}
                    onChange={(e) =>
                      handleEthiopianDateSelect(
                        'start',
                        startEthParts?.year || defaultEthYear,
                        Number(e.target.value),
                        startEthParts?.day || 1
                      )
                    }
                    className="p-1.5 border rounded-lg bg-emerald-50/70 border-emerald-200 text-[10px] font-bold text-emerald-950 cursor-pointer"
                  >
                    {ETHIOPIAN_MONTHS_AM.map((mAm, idx) => (
                      <option key={mAm} value={idx + 1}>
                        {lang === 'en' ? ETHIOPIAN_MONTHS_EN[idx] : mAm}
                      </option>
                    ))}
                  </select>
                  <select
                    aria-label={t('ቀን', 'Ethiopian Day')}
                    value={startEthParts?.day || 1}
                    onChange={(e) =>
                      handleEthiopianDateSelect(
                        'start',
                        startEthParts?.year || defaultEthYear,
                        startEthParts?.month || 1,
                        Number(e.target.value)
                      )
                    }
                    className="p-1.5 border rounded-lg bg-emerald-50/70 border-emerald-200 text-[10px] font-mono font-bold text-emerald-950 cursor-pointer"
                  >
                    {Array.from(
                      {
                        length: getEthiopianMonthMaxDays(
                          startEthParts?.year || defaultEthYear,
                          startEthParts?.month || 1
                        )
                      },
                      (_, i) => i + 1
                    ).map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                  <input
                    type="number"
                    aria-label={t('ዓ.ም', 'Ethiopian Year')}
                    min={2015}
                    max={2040}
                    value={startEthParts?.year || defaultEthYear}
                    onChange={(e) =>
                      handleEthiopianDateSelect(
                        'start',
                        Number(e.target.value) || defaultEthYear,
                        startEthParts?.month || 1,
                        startEthParts?.day || 1
                      )
                    }
                    className="p-1.5 border rounded-lg bg-emerald-50/70 border-emerald-200 text-[10px] font-mono font-bold text-emerald-950"
                  />
                </div>
                {liveScheduleStatus.startDualAm && (
                  <p className="text-[10px] font-bold text-emerald-800 leading-snug">
                    🇪🇹 {lang === 'en' ? liveScheduleStatus.startDualEn : liveScheduleStatus.startDualAm}
                  </p>
                )}
              </div>

              {/* End Date */}
              <div className="space-y-1.5 bg-white rounded-xl p-2.5 border border-slate-200">
                <div className="flex items-center justify-between">
                  <label className="font-bold text-slate-800">{t('መጨረሻ ቀን (አማራጭ)', 'Session End Date (Opt.)')}</label>
                  {endDate && (
                    <button
                      type="button"
                      onClick={() => setEndDate('')}
                      className="text-[10px] text-rose-600 hover:underline font-bold cursor-pointer"
                    >
                      {t('አጽዳ', 'Clear')}
                    </button>
                  )}
                </div>
                <input
                  type="date"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="w-full p-2 border rounded-lg bg-slate-50 border-slate-300 font-mono text-xs focus:ring-2 focus:ring-emerald-700"
                />
                <div className="grid grid-cols-3 gap-1 pt-0.5">
                  <select
                    aria-label={t('መጨረሻ የኢትዮጵያ ወር', 'End Ethiopian Month')}
                    value={endEthParts?.month || startEthParts?.month || 1}
                    onChange={(e) =>
                      handleEthiopianDateSelect(
                        'end',
                        endEthParts?.year || startEthParts?.year || defaultEthYear,
                        Number(e.target.value),
                        endEthParts?.day || startEthParts?.day || 1
                      )
                    }
                    className="p-1.5 border rounded-lg bg-indigo-50/70 border-indigo-200 text-[10px] font-bold text-indigo-950 cursor-pointer"
                  >
                    {ETHIOPIAN_MONTHS_AM.map((mAm, idx) => (
                      <option key={mAm} value={idx + 1}>
                        {lang === 'en' ? ETHIOPIAN_MONTHS_EN[idx] : mAm}
                      </option>
                    ))}
                  </select>
                  <select
                    aria-label={t('መጨረሻ ቀን', 'End Ethiopian Day')}
                    value={endEthParts?.day || startEthParts?.day || 1}
                    onChange={(e) =>
                      handleEthiopianDateSelect(
                        'end',
                        endEthParts?.year || startEthParts?.year || defaultEthYear,
                        endEthParts?.month || startEthParts?.month || 1,
                        Number(e.target.value)
                      )
                    }
                    className="p-1.5 border rounded-lg bg-indigo-50/70 border-indigo-200 text-[10px] font-mono font-bold text-indigo-950 cursor-pointer"
                  >
                    {Array.from(
                      {
                        length: getEthiopianMonthMaxDays(
                          endEthParts?.year || startEthParts?.year || defaultEthYear,
                          endEthParts?.month || startEthParts?.month || 1
                        )
                      },
                      (_, i) => i + 1
                    ).map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                  <input
                    type="number"
                    aria-label={t('መጨረሻ ዓ.ም', 'End Ethiopian Year')}
                    min={2015}
                    max={2040}
                    value={endEthParts?.year || startEthParts?.year || defaultEthYear}
                    onChange={(e) =>
                      handleEthiopianDateSelect(
                        'end',
                        Number(e.target.value) || defaultEthYear,
                        endEthParts?.month || startEthParts?.month || 1,
                        endEthParts?.day || startEthParts?.day || 1
                      )
                    }
                    className="p-1.5 border rounded-lg bg-indigo-50/70 border-indigo-200 text-[10px] font-mono font-bold text-indigo-950"
                  />
                </div>
                {liveScheduleStatus.endDualAm && (
                  <p className="text-[10px] font-bold text-indigo-800 leading-snug">
                    🇪🇹 {lang === 'en' ? liveScheduleStatus.endDualEn : liveScheduleStatus.endDualAm}
                  </p>
                )}
              </div>
            </div>

            {/* Class Time Pickers (Ethiopian & Gregorian live display) */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="bg-white rounded-xl p-2.5 border border-slate-200 space-y-1">
                <label className="font-bold text-slate-700 flex items-center gap-1">
                  <Clock className="w-3.5 h-3.5 text-emerald-700" />
                  <span>{t('መግቢያ ሰዓት (Start Time)', 'Class Start Time')}</span>
                </label>
                <input
                  type="time"
                  value={classStartTime}
                  onChange={(e) => setClassStartTime(e.target.value)}
                  className="w-full p-2 border rounded-lg bg-slate-50 border-slate-300 font-mono text-xs"
                />
                {startTimeDual && (
                  <p className="text-[10px] font-bold text-emerald-800">
                    🇪🇹 {lang === 'en' ? startTimeDual.dualEn : startTimeDual.dualAm}
                  </p>
                )}
              </div>

              <div className="bg-white rounded-xl p-2.5 border border-slate-200 space-y-1">
                <label className="font-bold text-slate-700 flex items-center gap-1">
                  <Clock className="w-3.5 h-3.5 text-amber-700" />
                  <span>{t('መውጫ ሰዓት (End Time)', 'Class End Time')}</span>
                </label>
                <input
                  type="time"
                  value={classEndTime}
                  onChange={(e) => setClassEndTime(e.target.value)}
                  className="w-full p-2 border rounded-lg bg-slate-50 border-slate-300 font-mono text-xs"
                />
                {endTimeDual && (
                  <p className="text-[10px] font-bold text-amber-800">
                    🇪🇹 {lang === 'en' ? endTimeDual.dualEn : endTimeDual.dualAm}
                  </p>
                )}
              </div>
            </div>

            {/* Class Weekdays */}
            <div className="space-y-1.5">
              <label className="block font-bold text-slate-700">
                {t('የትምህርት ዕለታት (Class Days)', 'Weekly Class Days')}
              </label>
              <div className="flex flex-wrap gap-1.5">
                {CLASS_DAY_OPTIONS.map((d) => {
                  const active = classDays.includes(d.code);
                  return (
                    <button
                      key={d.code}
                      type="button"
                      onClick={() => toggleClassDay(d.code)}
                      className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold border transition-all cursor-pointer ${
                        active
                          ? 'bg-emerald-800 text-white border-emerald-900 shadow-2xs'
                          : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                      }`}
                    >
                      {lang === 'en' ? d.en : d.am}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Live Countdown Preview & 1-Week Auto Email Notice */}
            {liveScheduleStatus.countdownAm && (
              <div
                className={`rounded-xl px-3 py-2 text-[11px] font-bold flex flex-wrap items-center justify-between gap-2 border ${
                  liveScheduleStatus.isOneWeekWindow
                    ? 'bg-amber-100 text-amber-950 border-amber-300'
                    : 'bg-emerald-100/80 text-emerald-950 border-emerald-300'
                }`}
              >
                <span>{lang === 'en' ? liveScheduleStatus.countdownEn : liveScheduleStatus.countdownAm}</span>
                <span className="text-[10px] font-semibold opacity-85">
                  {t('1 ሳምንት ሲቀር ለመምህሩ በራሱ ኢሜይል ይላካል', 'Auto-reminder triggers 7 days before start')}
                </span>
              </div>
            )}
          </div>

          {/* Display Schedule Label with Sync Button */}
          <div>
            <div className="flex items-center justify-between gap-2 mb-1">
              <label className="block font-bold text-slate-700">{t('የትምህርት ሰሌዳ ጽሑፍ (Display Label)', 'Display Schedule Label')}</label>
              <button
                type="button"
                onClick={handleSyncScheduleTextFromDates}
                className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-800 hover:text-emerald-950 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 px-2 py-0.5 rounded-lg cursor-pointer"
              >
                <Sparkles className="w-3 h-3" />
                <span>{t('ከቀንና ሰዓት አዘጋጅ', 'Auto-fill from Dates')}</span>
              </button>
            </div>
            <input
              type="text"
              value={schedule}
              onChange={(e) => setSchedule(e.target.value)}
              placeholder={t('ምሳሌ: ሰኞ፣ ረቡዕ | መስከረም 11 – 25/2019 | 2:30 ጠዋት', 'e.g., Mon & Wed | Meskerem 11 – 25/2019')}
              className="w-full p-2.5 border rounded-xl bg-slate-50 border-slate-300 focus:ring-2 focus:ring-emerald-700"
            />
          </div>

          {teacher && !teacher.includes('—') && (
            <label
              className={`flex items-start gap-2.5 p-3 rounded-2xl border cursor-pointer transition-colors ${
                selectedTeacherEmail
                  ? 'bg-sky-50 border-sky-200 text-sky-950'
                  : 'bg-amber-50 border-amber-200 text-amber-950'
              }`}
            >
              <input
                type="checkbox"
                checked={notifyInstructor}
                onChange={(e) => setNotifyInstructor(e.target.checked)}
                className="mt-0.5 rounded border-slate-300 text-sky-700 focus:ring-sky-600 cursor-pointer"
              />
              <div className="text-[11px] leading-snug space-y-0.5">
                <div className="font-bold flex items-center gap-1.5">
                  <Mail className="w-3.5 h-3.5 text-sky-700 shrink-0" />
                  <span>
                    {t(
                      'ለመምህሩ የትምህርት ዓይነቱን፣ መርሐ ግብሩን እና ቀንና ሰዓቱን በኢሜይል አሳውቅ',
                      'Email course, program, date & time notice to instructor on save'
                    )}
                  </span>
                </div>
                <p className="opacity-80 font-mono text-[10px]">
                  {selectedTeacherEmail
                    ? `✉️ ${selectedTeacherEmail}`
                    : t(
                        'ኢሜይል በ«የመምህራን ፕሮፋይል» ውስጥ ገና አልተያያዘም',
                        'No email attached yet in Teacher Profiles'
                      )}
                </p>
              </div>
            </label>
          )}

          <div className="sticky bottom-0 bg-white/95 backdrop-blur-xs flex justify-end gap-2 pt-3 pb-1 border-t border-slate-100 shrink-0 z-10">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 min-h-[42px] border rounded-xl hover:bg-slate-100 font-semibold text-slate-700 cursor-pointer"
            >
              {t('ሰርዝ', 'Cancel')}
            </button>
            <button
              type="submit"
              className="px-4 py-2.5 min-h-[42px] bg-emerald-800 hover:bg-emerald-900 text-white font-bold rounded-xl shadow-xs cursor-pointer"
            >
              {t('አስቀምጥ', 'Save')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
