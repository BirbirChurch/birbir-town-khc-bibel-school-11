import React, { useState, useMemo } from 'react';
import {
  BookOpen,
  Users,
  AlertTriangle,
  CheckCircle2,
  Plus,
  Edit,
  Trash2,
  Search,
  Filter,
  Download,
  Calendar,
  Layers,
  Sparkles,
  ArrowRightLeft,
  X,
  UserCheck,
  UserX,
  CheckSquare,
  Square,
  Trash,
  Mail,
  Send,
  MoveRight,
  BellRing,
  Clock
} from 'lucide-react';
import { Course, ProgramType, TeacherProfile } from '../types.ts';
import { SchoolEmailRecipient, sendSchoolEmailNotification } from '../utils/clientContext.ts';
import { InstructorAssignmentEmailModal } from './InstructorAssignmentEmailModal.tsx';
import { CourseSemesterPromoteModal } from './CourseSemesterPromoteModal.tsx';
import { getCourseScheduleStatus } from '../utils/ethiopianCalendar.ts';
import {
  buildTeacherScheduleSummaryEmail,
  findTeacherEmail
} from '../utils/teacherAssignmentEmail.ts';
import {
  useLanguage,
  formatProgram,
  formatCourseTitle,
  formatTeacherDisplay,
  formatCalendarYear,
  formatSemester,
  formatSchedule
} from '../utils/i18n.tsx';

interface TeacherAllocationManagerProps {
  courses: Course[];
  teachers: string[];
  onUpdateCourseTeacher: (courseId: string, newTeacher: string) => void;
  onOpenAddCourse: () => void;
  onOpenEditCourse: (course: Course) => void;
  onDeleteCourse: (courseId: string) => void;
  onBatchDeleteCourses?: (courseIds: string[]) => void;
  onSaveCourses?: (updatedCourses: Course[]) => void;
  onSwitchSemester?: (semester: string) => void;
  onOpenAddTeacher?: () => void;
  onDownloadCourseGrades?: (course: Course) => void;
  showNotify: (msg: string, type?: 'success' | 'error' | 'warning' | 'info') => void;
  currentYear?: string;
  currentSemester?: string;
  availableYears?: string[];
  allowEditDelete?: boolean;
  teacherProfiles?: TeacherProfile[];
  senderName?: string;
  senderRole?: 'ADMIN' | 'DEAN' | 'REGISTRAR';
}

export const TeacherAllocationManager: React.FC<TeacherAllocationManagerProps> = ({
  courses,
  teachers,
  onUpdateCourseTeacher,
  onOpenAddCourse,
  onOpenEditCourse,
  onDeleteCourse,
  onBatchDeleteCourses,
  onSaveCourses,
  onSwitchSemester,
  onOpenAddTeacher,
  onDownloadCourseGrades,
  showNotify,
  currentYear = '2019',
  currentSemester = '1',
  availableYears = ['2018', '2019', '2020', '2021', '2022', '2023', '2024', '2025'],
  allowEditDelete = true,
  teacherProfiles = [],
  senderName = 'Academic Office',
  senderRole = 'ADMIN'
}) => {
  const { lang, t } = useLanguage();
  const [viewMode, setViewMode] = useState<'courses' | 'teachers' | 'unassigned'>('courses');
  const [searchTerm, setSearchTerm] = useState('');
  const [programFilter, setProgramFilter] = useState<'ALL' | ProgramType>('ALL');
  const [yearFilter, setYearFilter] = useState<string>(currentYear || '2019');
  const [semesterFilter, setSemesterFilter] = useState<string>('ALL');
  const [teacherFilter, setTeacherFilter] = useState<string>('ALL');

  // Multi-selection state
  const [selectedCourseIds, setSelectedCourseIds] = useState<string[]>([]);
  const [batchTeacherSelection, setBatchTeacherSelection] = useState<string>('');

  // Course & schedule email notification state
  const [autoNotifyOnAssign, setAutoNotifyOnAssign] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('bk_auto_notify_teacher_assign');
      return saved === null ? true : saved === 'true';
    } catch {
      return true;
    }
  });
  const [isBatchNotifying, setIsBatchNotifying] = useState<boolean>(false);
  const [selectiveEmailState, setSelectiveEmailState] = useState<{
    initialTeacher?: string;
    initialCourseId?: string;
    initialYearFilter?: string;
    initialSemesterFilter?: string;
  } | null>(null);
  const [isPromoteModalOpen, setIsPromoteModalOpen] = useState<boolean>(false);
  const [promotePreselectedIds, setPromotePreselectedIds] = useState<string[]>([]);
  const [isCheckingOneWeekReminders, setIsCheckingOneWeekReminders] = useState<boolean>(false);
  const [lastReminderCheckNote, setLastReminderCheckNote] = useState<string>('');

  const dueOneWeekCourses = useMemo(() => {
    return courses.filter((c) => {
      if (!c.teacher || c.teacher.includes('—') || !c.startDate) return false;
      return getCourseScheduleStatus(c).isOneWeekWindow;
    });
  }, [courses]);

  const handleRunOneWeekReminderCheckNow = async () => {
    setIsCheckingOneWeekReminders(true);
    try {
      const resp = await fetch('/api/reminders/run-teacher-check', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' }
      });
      const json = (await resp.json().catch(() => null)) as {
        ok?: boolean;
        sentCount?: number;
        alreadyRemindedCount?: number;
        missingEmailCount?: number;
        pendingConfigCount?: number;
        dueThisWeekCount?: number;
        emailConfigured?: boolean;
        error?: string;
      } | null;

      if (!resp.ok || !json?.ok) {
        showNotify(
          t(
            `የ1-ሳምንት ማስታወሻ ፍተሻ አልተሳካም፦ ${json?.error || `HTTP ${resp.status}`}`,
            `1-week reminder check failed: ${json?.error || `HTTP ${resp.status}`}`
          ),
          'warning'
        );
        return;
      }

      if ((json.sentCount || 0) > 0) {
        const msg = t(
          `⏰ ትምህርት ሊጀመር 1 ሳምንት (≤7 ቀን) የቀራቸው ${json.sentCount} መምህራን ኢሜይል ተልኳል!`,
          `⏰ Dispatched ${json.sentCount} one-week reminder email(s) to instructors!`
        );
        setLastReminderCheckNote(msg);
        showNotify(msg, 'success');
      } else if (!json.emailConfigured && (json.pendingConfigCount || 0) > 0) {
        const msg = t(
          `በ1 ሳምንት ውስጥ የሚጀምሩ ${json.dueThisWeekCount || 0} ኮርሶች አሉ፤ ነገር ግን የሰርቨር SMTP/Resend ኢሜይል አልተዋቀረም።`,
          `${json.dueThisWeekCount || 0} course(s) start within 1 week, but server SMTP/Resend email is not configured.`
        );
        setLastReminderCheckNote(msg);
        showNotify(msg, 'warning');
      } else if ((json.dueThisWeekCount || 0) === 0) {
        const msg = t(
          '✓ በቀጣዮቹ 7 ቀናት ውስጥ የሚጀምሩ የተመደቡ ኮርሶች የሉም።',
          '✓ No assigned courses are scheduled to start in the next 7 days.'
        );
        setLastReminderCheckNote(msg);
        showNotify(msg, 'info');
      } else {
        const msg = t(
          `✓ በ1 ሳምንት ውስጥ የሚጀምሩ ${json.dueThisWeekCount} ኮርሶች ተፈትሸዋል (${json.alreadyRemindedCount || 0} ቀደም ብለው ተልከዋል፣ ${json.missingEmailCount || 0} ኢሜይል የላቸውም)።`,
          `✓ Checked ${json.dueThisWeekCount} course(s) due within 1 week (${json.alreadyRemindedCount || 0} already reminded, ${json.missingEmailCount || 0} missing email).`
        );
        setLastReminderCheckNote(msg);
        showNotify(msg, 'info');
      }
    } catch {
      showNotify(
        t('ከሰርቨር ጋር መገናኘት አልተቻለም።', 'Could not reach server reminder endpoint.'),
        'warning'
      );
    } finally {
      setIsCheckingOneWeekReminders(false);
    }
  };

  const toggleAutoNotifyOnAssign = () => {
    setAutoNotifyOnAssign((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('bk_auto_notify_teacher_assign', String(next));
      } catch (_) {}
      return next;
    });
  };

  const dispatchAutoAssignmentEmail = async (teacherName: string, assignedCourses: Course[]) => {
    if (!autoNotifyOnAssign || !teacherName || teacherName.includes('—') || assignedCourses.length === 0) return;
    const email = findTeacherEmail(teacherName, teacherProfiles);
    if (!email) {
      showNotify(
        t(
          `ማሳሰቢያ፦ ለ"${teacherName}" ኢሜይል በ«የመምህራን ፕሮፋይል» ውስጥ ስላልተመዘገበ የምደባ ኢሜይል አልተላከም።`,
          `Note: No email attached for "${teacherName}" in Teacher Profiles yet, so schedule email was skipped.`
        ),
        'warning'
      );
      return;
    }
    const { subject, message } = buildTeacherScheduleSummaryEmail({
      teacherName,
      courses: assignedCourses,
      fallbackYear: currentYear,
      fallbackSemester: currentSemester,
      lang
    });
    const resp = await sendSchoolEmailNotification({
      recipients: [{ name: teacherName, email, role: 'TEACHER' }],
      subject,
      message,
      senderName,
      senderRole
    });
    if (resp.ok && resp.sentCount > 0) {
      showNotify(
        t(
          `✉️ ለመምህር "${teacherName}" (${email}) የትምህርት ዓይነት፣ መርሐ ግብር እና የቀን ማሳወቂያ በኢሜይል ተልኳል!`,
          `✉️ Course, program & schedule notice emailed to ${teacherName} (${email})!`
        ),
        'success'
      );
    } else if (resp.status === 'PENDING_CONFIG') {
      showNotify(
        t(
          `የሰርቨር ኢሜይል አልተዋቀረም፤ ለ"${teacherName}" በኢሜይል መተግበሪያ ለመላክ የ✉️ ቁልፍን ይጫኑ።`,
          `Server SMTP not configured; click the ✉️ icon to notify ${teacherName} via your Mail App.`
        ),
        'info'
      );
    } else {
      showNotify(
        t(
          `ለ"${teacherName}" የምደባ ኢሜይል መላክ አልተቻለም፦ ${resp.error || 'Delivery failed'}`,
          `Could not auto-email ${teacherName}: ${resp.error || 'Delivery failed'}`
        ),
        'warning'
      );
    }
  };

  const handleTeacherSelectChange = (courseId: string, newTeacher: string) => {
    onUpdateCourseTeacher(courseId, newTeacher);
    const course = courses.find((c) => c.id === courseId);
    if (course && newTeacher && !newTeacher.includes('—')) {
      void dispatchAutoAssignmentEmail(newTeacher, [{ ...course, teacher: newTeacher }]);
    }
  };

  // Normalized list of teachers ensuring unassigned option is available
  const normalizedTeachers = useMemo(() => {
    const list = teachers.filter((t) => t && t.trim() !== '');
    if (!list.includes('አልተመደበም (—)')) {
      return ['አልተመደበም (—)', ...list];
    }
    return list;
  }, [teachers]);

  const activeTeachers = useMemo(() => {
    return normalizedTeachers.filter((t) => !t.includes('—'));
  }, [normalizedTeachers]);

  // Derive helper to check semester matching on a course
  const courseMatchesSemester = (c: Course, sem: string) => {
    if (sem === 'ALL') return true;
    if (c.semester) return c.semester === sem;

    // Fallback logic for schedule text or historical course naming
    const sched = c.schedule || '';
    if (sem === '1') {
      return (
        sched.includes('1ኛ') ||
        sched.includes('መስከረም') ||
        sched.includes('ጥቅምት') ||
        sched.includes('ህዳር') ||
        sched.includes('ታህሳስ') ||
        sched.includes('ጥር') ||
        c.id.includes('c1') ||
        c.id.includes('c2') ||
        c.id.includes('sem1') ||
        c.id.includes('sem3')
      );
    }
    if (sem === '2') {
      return (
        sched.includes('2ኛ') ||
        sched.includes('የካቲት') ||
        sched.includes('መጋቢት') ||
        sched.includes('ሚያዝያ') ||
        sched.includes('ግንቦት') ||
        sched.includes('ሰኔ') ||
        sched.includes('ሐምሌ') ||
        c.id.includes('sem2') ||
        c.id.includes('sem4')
      );
    }
    return sem === '1';
  };

  const courseMatchesYear = (c: Course, yr: string) => {
    if (yr === 'ALL') return true;
    if (c.academicYear) return c.academicYear === yr;
    const sched = c.schedule || '';
    if (sched.includes(yr)) return true;
    if (c.id.startsWith('dip_sem1') || c.id.startsWith('dip_sem2')) return yr === '2018';
    // Default fallback to 2019 if unassigned
    return yr === '2019';
  };

  // Filtered courses for Course view
  const filteredCourses = useMemo(() => {
    return courses.filter((c) => {
      const matchesSearch =
        c.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
        (c.code && c.code.toLowerCase().includes(searchTerm.toLowerCase())) ||
        c.teacher.toLowerCase().includes(searchTerm.toLowerCase()) ||
        (c.schedule && c.schedule.toLowerCase().includes(searchTerm.toLowerCase()));

      const matchesProgram = programFilter === 'ALL' || c.program === programFilter;
      const matchesYear = courseMatchesYear(c, yearFilter);
      const matchesSemester = courseMatchesSemester(c, semesterFilter);

      const matchesTeacher =
        teacherFilter === 'ALL' ||
        (teacherFilter === 'UNASSIGNED' ? (!c.teacher || c.teacher.includes('—')) : c.teacher === teacherFilter);

      return matchesSearch && matchesProgram && matchesYear && matchesSemester && matchesTeacher;
    });
  }, [courses, searchTerm, programFilter, yearFilter, semesterFilter, teacherFilter]);

  // Courses specifically for 2nd semester in selected year
  const secondSemesterCourses = useMemo(() => {
    return courses.filter((c) => courseMatchesYear(c, yearFilter) && courseMatchesSemester(c, '2'));
  }, [courses, yearFilter]);

  // Derived stats
  const totalCourses = courses.length;
  const unassignedCourses = useMemo(() => {
    return courses.filter((c) => {
      const isUnassigned = !c.teacher || c.teacher === 'አልተመደበም (—)' || c.teacher.trim() === '';
      const matchesYear = courseMatchesYear(c, yearFilter);
      const matchesSemester = courseMatchesSemester(c, semesterFilter);
      const matchesProgram = programFilter === 'ALL' || c.program === programFilter;
      return isUnassigned && matchesYear && matchesSemester && matchesProgram;
    });
  }, [courses, yearFilter, semesterFilter, programFilter]);

  const totalUnassignedAll = useMemo(() => {
    return courses.filter((c) => !c.teacher || c.teacher === 'አልተመደበም (—)' || c.teacher.trim() === '').length;
  }, [courses]);

  const assignedCoursesCount = totalCourses - totalUnassignedAll;

  const teachersWithCourseCounts = useMemo(() => {
    const map = new Map<string, { courses: Course[]; totalCredits: number }>();
    activeTeachers.forEach((t) => {
      map.set(t, { courses: [], totalCredits: 0 });
    });

    courses.forEach((c) => {
      if (c.teacher && !c.teacher.includes('—')) {
        const matchesYear = courseMatchesYear(c, yearFilter);
        const matchesSemester = courseMatchesSemester(c, semesterFilter);
        if (matchesYear && matchesSemester) {
          const entry = map.get(c.teacher) || { courses: [], totalCredits: 0 };
          entry.courses.push(c);
          entry.totalCredits += Number(c.credits) || 0;
          map.set(c.teacher, entry);
        }
      }
    });

    return map;
  }, [courses, activeTeachers, yearFilter, semesterFilter]);

  // Selection handlers
  const handleToggleSelectCourse = (id: string) => {
    setSelectedCourseIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleSelectAllFiltered = () => {
    const allFilteredIds = filteredCourses.map((c) => c.id);
    if (selectedCourseIds.length === allFilteredIds.length && allFilteredIds.length > 0) {
      setSelectedCourseIds([]);
    } else {
      setSelectedCourseIds(allFilteredIds);
    }
  };

  const handleBatchDeleteSelected = () => {
    if (selectedCourseIds.length === 0) return;
    if (onBatchDeleteCourses) {
      onBatchDeleteCourses(selectedCourseIds);
      setSelectedCourseIds([]);
    } else {
      if (
        window.confirm(
          t(
            `እርግጠኛ ነዎት የተመረጡትን ${selectedCourseIds.length} ኮርሶች ማሰረዝ ይፈልጋሉ?`,
            `Are you sure you want to delete the ${selectedCourseIds.length} selected courses?`
          )
        )
      ) {
        selectedCourseIds.forEach((id) => onDeleteCourse(id));
        setSelectedCourseIds([]);
      }
    }
  };

  const handleBatchAssignTeacherSubmit = () => {
    if (selectedCourseIds.length === 0 || !batchTeacherSelection) return;
    selectedCourseIds.forEach((id) => {
      onUpdateCourseTeacher(id, batchTeacherSelection);
    });
    showNotify(
      t(
        `ለ${selectedCourseIds.length} ኮርሶች መምህር "${batchTeacherSelection}" በስኬት ተመድቧል!`,
        `Instructor "${formatTeacherDisplay(batchTeacherSelection, lang)}" assigned to ${selectedCourseIds.length} courses!`
      ),
      'success'
    );
    const assignedCourses = courses
      .filter((c) => selectedCourseIds.includes(c.id))
      .map((c) => ({ ...c, teacher: batchTeacherSelection }));
    if (batchTeacherSelection && !batchTeacherSelection.includes('—')) {
      void dispatchAutoAssignmentEmail(batchTeacherSelection, assignedCourses);
    }
    setSelectedCourseIds([]);
    setBatchTeacherSelection('');
  };

  const handleOpenCourseAssignmentEmail = (course: Course) => {
    const tName = (course.teacher || '').trim();
    if (!tName || tName.includes('—')) {
      showNotify(t('መጀመሪያ ለዚህ ኮርስ መምህር ይመድቡ!', 'Assign an instructor to this course first!'), 'warning');
      return;
    }
    setSelectiveEmailState({
      initialTeacher: tName,
      initialCourseId: course.id,
      initialYearFilter: course.academicYear || yearFilter,
      initialSemesterFilter: course.semester || semesterFilter
    });
  };

  const handleOpenInstructorScheduleEmail = (teacherName: string, assignedList: Course[]) => {
    if (assignedList.length === 0) {
      showNotify(t('ለዚህ መምህር የተመደበ ኮርስ የለም!', 'This instructor has no assigned courses in the current filter!'), 'warning');
      return;
    }
    setSelectiveEmailState({
      initialTeacher: teacherName,
      initialYearFilter: yearFilter,
      initialSemesterFilter: semesterFilter
    });
  };

  const handleNotifyAllAssignedInstructors = async () => {
    const targets: Array<{ teacherName: string; email: string; courses: Course[] }> = [];
    const missingEmails: string[] = [];

    teachersWithCourseCounts.forEach((entry, teacherName) => {
      if (entry.courses.length === 0) return;
      const email = findTeacherEmail(teacherName, teacherProfiles);
      if (email) {
        targets.push({ teacherName, email, courses: entry.courses });
      } else {
        missingEmails.push(teacherName);
      }
    });

    if (targets.length === 0) {
      showNotify(
        t(
          'ኢሜይል ያላቸውና ኮርስ የተመደበላቸው መምህራን አልተገኙም፤ በ«የመምህራን ፕሮፋይል» ኢሜይል ያስገቡ።',
          'No instructors with both assigned courses and an email address were found. Add emails in Teacher Profiles.'
        ),
        'warning'
      );
      return;
    }

    setIsBatchNotifying(true);
    let sentTotal = 0;
    let pendingConfig = false;
    let failedTotal = 0;
    try {
      for (const item of targets) {
        const { subject, message } = buildTeacherScheduleSummaryEmail({
          teacherName: item.teacherName,
          courses: item.courses,
          fallbackYear: currentYear,
          fallbackSemester: currentSemester,
          lang
        });
        const resp = await sendSchoolEmailNotification({
          recipients: [{ name: item.teacherName, email: item.email, role: 'TEACHER' }],
          subject,
          message,
          senderName,
          senderRole
        });
        if (resp.ok && resp.sentCount > 0) {
          sentTotal += 1;
        } else if (resp.status === 'PENDING_CONFIG') {
          pendingConfig = true;
          break;
        } else {
          failedTotal += 1;
        }
      }

      if (pendingConfig) {
        showNotify(
          t(
            'የሰርቨር ኢሜይል መላኪያ አልተዋቀረም፤ በየመምህሩ/በየኮርሱ ያለውን የ✉️ ቁልፍ በመጫን በኢሜይል መተግበሪያ መላክ ይችላሉ።',
            'Server email is not configured; click the ✉️ icon on any course or instructor card to open in your Mail App.'
          ),
          'warning'
        );
      } else if (sentTotal > 0) {
        const missingNote =
          missingEmails.length > 0
            ? t(` (${missingEmails.length} መምህራን ኢሜይል ስለሌላቸው ታልፈዋል)`, ` (${missingEmails.length} skipped — no email)`)
            : '';
        showNotify(
          t(
            `✉️ የትምህርት ዓይነት፣ መርሐ ግብር እና የቀን ማሳወቂያ ለ${sentTotal} መምህራን በስኬት ተልኳል!${missingNote}`,
            `✉️ Course, program & schedule notice emailed to ${sentTotal} instructor(s)!${missingNote}`
          ),
          failedTotal > 0 ? 'warning' : 'success'
        );
      } else {
        showNotify(t('ማሳወቂያ መላክ አልተቻለም።', 'Failed to deliver instructor schedule emails.'), 'error');
      }
    } finally {
      setIsBatchNotifying(false);
    }
  };

  const handleClearSemesterCourses = (semToClear: string) => {
    const targetCourses = courses.filter(
      (c) => courseMatchesYear(c, yearFilter) && courseMatchesSemester(c, semToClear)
    );
    if (targetCourses.length === 0) {
      showNotify(
        t(
          `በ${yearFilter} ዓ/ም በ${semToClear}ኛ ሴሚስተር ምንም የሚጠፋ ኮርስ የለም!`,
          `No courses found to delete for ${formatCalendarYear(yearFilter, lang)} ${formatSemester(semToClear, lang)}!`
        ),
        'info'
      );
      return;
    }

    const semLabel = formatSemester(semToClear, lang);
    if (
      window.confirm(
        t(
          `እርግጠኛ ነዎት በ${yearFilter} ዓ/ም በ${semLabel} የሚገኙትን ሁሉንም ${targetCourses.length} የትምህርት ዓይነቶች ከሲስተሙ ማሰረዝ ይፈልጋሉ?`,
          `Are you sure you want to delete all ${targetCourses.length} courses in ${formatCalendarYear(yearFilter, lang)} (${semLabel})?`
        )
      )
    ) {
      const idsToDel = targetCourses.map((c) => c.id);
      if (onBatchDeleteCourses) {
        onBatchDeleteCourses(idsToDel);
      } else {
        idsToDel.forEach((id) => onDeleteCourse(id));
      }
      showNotify(
        t(
          `በ${yearFilter} ዓ/ም የ${semLabel} ${targetCourses.length} ኮርሶች በሙሉ ተሰርዘዋል!`,
          `All ${targetCourses.length} courses in ${formatCalendarYear(yearFilter, lang)} (${semLabel}) have been deleted!`
        ),
        'success'
      );
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Banner & Allocation Summary */}
      <div className="bg-gradient-to-r from-emerald-950 via-slate-900 to-indigo-950 text-white rounded-3xl p-4 sm:p-6 shadow-md border border-emerald-800/60 relative overflow-hidden">
        <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-4 relative z-10">
          <div className="min-w-0">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-amber-400/20 text-amber-300 text-[11px] sm:text-xs font-bold border border-amber-400/30 mb-2 max-w-full">
              <ArrowRightLeft className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{t('የመምህራንና የትምህርት ዓይነት መደልደያ ማዕከል', 'Course & Instructor Allocation Center')}</span>
            </div>
            <h3 className="text-lg sm:text-2xl font-black text-white flex items-center gap-2.5">
              <BookOpen className="w-5 h-5 sm:w-6 sm:h-6 text-amber-400 shrink-0" />
              <span>{t('የትምህርት ዓይነትና መምህራን መደልደያ', 'Course & Instructor Allocation')}</span>
            </h3>
            <p className="text-xs sm:text-sm text-emerald-100/90 mt-1 max-w-2xl leading-relaxed">
              {t(
                'የትምህርት ዓይነቶችን (ኮርሶችን) በዓመትና በሴሚስተር ለይተው ለመምህራን ይመድቡ፣ የተመደቡትን ያርሙ ወይም የማይፈለጉ ኮርሶችን በጥቅል ይሰርዙ',
                'Filter courses by academic year and semester, assign instructors, edit details, or manage course allocations in bulk.'
              )}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 w-full lg:w-auto">
            <button
              type="button"
              onClick={() =>
                setSelectiveEmailState({
                  initialYearFilter: yearFilter,
                  initialSemesterFilter: semesterFilter
                })
              }
              className="inline-flex items-center justify-center gap-1.5 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-black px-3.5 py-2.5 min-h-[42px] rounded-xl shadow-md transition-all cursor-pointer flex-1 sm:flex-initial border border-indigo-400/40"
              title={t('የትምህርት ዘመንና የትምህርት ዓይነት መርጠው ለመምህሩ በኢሜይል ይላኩ', 'Select academic year & specific course(s) to email an instructor')}
            >
              <Mail className="w-4 h-4 text-amber-300 shrink-0" />
              <span>{t('ዘመንና ኮርስ መርጠው ይላኩ', 'Selective Email (Year & Course)')}</span>
            </button>

            <button
              type="button"
              disabled={isBatchNotifying}
              onClick={handleNotifyAllAssignedInstructors}
              className="inline-flex items-center justify-center gap-1.5 bg-sky-500 hover:bg-sky-600 disabled:opacity-60 text-white text-xs font-black px-3.5 py-2.5 min-h-[42px] rounded-xl shadow-md transition-all cursor-pointer flex-1 sm:flex-initial"
              title={t('ለተመደቡ መምህራን የትምህርት ዓይነቱን፣ መርሐ ግብሩን እና ቀኑን በኢሜይል ላክ', 'Email assigned course, program & schedule to all instructors')}
            >
              <Send className="w-4 h-4 shrink-0" />
              <span>
                {isBatchNotifying
                  ? t('በመላክ ላይ...', 'Sending...')
                  : t('ለመምህራን የቀንና መርሐ ግብር ኢሜይል ላክ', 'Email Schedule to Instructors')}
              </span>
            </button>

            {onOpenAddTeacher && (
              <button
                type="button"
                onClick={onOpenAddTeacher}
                className="inline-flex items-center justify-center gap-1.5 bg-white/10 hover:bg-white/20 text-white text-xs font-bold px-3.5 py-2.5 min-h-[42px] rounded-xl border border-white/20 backdrop-blur-xs transition-colors cursor-pointer flex-1 sm:flex-initial"
              >
                <Users className="w-4 h-4 text-emerald-300 shrink-0" />
                <span>{t('አዲስ መምህር ጨምር', 'Add Instructor')}</span>
              </button>
            )}

            {allowEditDelete && onSaveCourses && (
              <button
                type="button"
                onClick={() => {
                  setPromotePreselectedIds(selectedCourseIds);
                  setIsPromoteModalOpen(true);
                }}
                className="inline-flex items-center justify-center gap-1.5 bg-gradient-to-r from-teal-500 to-emerald-500 hover:from-teal-600 hover:to-emerald-600 text-white text-xs font-black px-3.5 py-2.5 min-h-[42px] rounded-xl shadow-md transition-all cursor-pointer flex-1 sm:flex-initial border border-emerald-300/40"
                title={t('ኮርሶችን ወደ 2ኛ ሴሚስተር ያሻግሩ ወይም ከሥርዓተ-ትምህርት ያስገቡ', 'Promote or carry over courses to 2nd semester')}
              >
                <MoveRight className="w-4 h-4 text-amber-200 shrink-0" />
                <span>{t('ወደ 2ኛ ሴሚስተር አሻግር', 'Promote to 2nd Sem')}</span>
              </button>
            )}

            {allowEditDelete && (
              <button
                type="button"
                onClick={onOpenAddCourse}
                className="inline-flex items-center justify-center gap-1.5 bg-amber-500 hover:bg-amber-600 text-slate-950 text-xs font-black px-4 py-2.5 min-h-[42px] rounded-xl shadow-md transition-all cursor-pointer flex-1 sm:flex-initial"
              >
                <Plus className="w-4 h-4 text-slate-950 shrink-0" />
                <span>{t('አዲስ የትምህርት ዓይነት ጨምር', 'Add Course')}</span>
              </button>
            )}
          </div>
        </div>

        {/* Dynamic Metric Badges */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-3 mt-5 sm:mt-6 pt-4 sm:pt-5 border-t border-white/10">
          <div className="bg-white/10 rounded-2xl p-3 border border-white/10">
            <span className="text-[11px] text-emerald-300 block">{t('ጠቅላላ የትምህርት ዓይነቶች', 'Total Courses')}</span>
            <span className="text-lg sm:text-xl font-black text-white tabular-nums">{totalCourses}</span>
          </div>
          <div className="bg-white/10 rounded-2xl p-3 border border-white/10">
            <span className="text-[11px] text-emerald-300 block">{t('መምህር የተመደበላቸው', 'Assigned Courses')}</span>
            <span className="text-lg sm:text-xl font-black text-emerald-400 tabular-nums">{assignedCoursesCount}</span>
          </div>
          <div
            onClick={() => setViewMode('unassigned')}
            className={`rounded-2xl p-3 border transition-all cursor-pointer ${
              unassignedCourses.length > 0
                ? 'bg-amber-500/20 border-amber-400/50 hover:bg-amber-500/30'
                : 'bg-white/10 border-white/10'
            }`}
          >
            <span className="text-[11px] text-amber-300 flex items-center gap-1">
              {unassignedCourses.length > 0 && <AlertTriangle className="w-3 h-3 text-amber-400 shrink-0" />}
              <span className="truncate">
                {t('ያልተመደቡ', 'Unassigned')} ({yearFilter === 'ALL' ? t('ሁሉም', 'All') : formatCalendarYear(yearFilter, lang)})
              </span>
            </span>
            <span className="text-lg sm:text-xl font-black text-amber-300 tabular-nums">
              {unassignedCourses.length} {unassignedCourses.length > 0 ? t('ኮርሶች', 'Courses') : '✓'}
            </span>
          </div>
          <div className="bg-white/10 rounded-2xl p-3 border border-white/10">
            <span className="text-[11px] text-indigo-200 block">{t('ተመዳቢ መምህራን', 'Active Instructors')}</span>
            <span className="text-lg sm:text-xl font-black text-white tabular-nums">{activeTeachers.length}</span>
          </div>
        </div>
      </div>

      {/* View Switcher Tabs & Academic Calendar Filters Bar */}
      <div className="bg-white rounded-3xl p-4 sm:p-5 shadow-sm border border-slate-200/80 space-y-4">
        <div className="flex flex-col lg:flex-row justify-between items-stretch lg:items-center gap-3 sm:gap-4">
          {/* Main View Mode Selector */}
          <div className="flex bg-slate-100 p-1.5 rounded-2xl border border-slate-200 text-xs font-bold gap-1 overflow-x-auto no-scrollbar">
            <button
              type="button"
              onClick={() => setViewMode('courses')}
              className={`px-3.5 py-2 min-h-[40px] rounded-xl transition-all cursor-pointer flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                viewMode === 'courses'
                  ? 'bg-white text-emerald-950 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <BookOpen className="w-4 h-4 text-emerald-700 shrink-0" />
              <span>{t('በየትምህርት ዓይነት', 'By Course')} ({filteredCourses.length})</span>
            </button>

            <button
              type="button"
              onClick={() => setViewMode('teachers')}
              className={`px-3.5 py-2 min-h-[40px] rounded-xl transition-all cursor-pointer flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                viewMode === 'teachers'
                  ? 'bg-white text-indigo-950 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Users className="w-4 h-4 text-indigo-700 shrink-0" />
              <span>{t('በመምህራን', 'By Instructor')} ({activeTeachers.length})</span>
            </button>

            <button
              type="button"
              onClick={() => setViewMode('unassigned')}
              className={`px-3.5 py-2 min-h-[40px] rounded-xl transition-all cursor-pointer flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                viewMode === 'unassigned'
                  ? 'bg-amber-500 text-slate-950 shadow-xs'
                  : 'text-amber-800 hover:text-amber-950'
              }`}
            >
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{t('ያልተመደቡ', 'Unassigned')} ({unassignedCourses.length})</span>
            </button>
          </div>

          {/* Academic Year, Semester & Program Filters Bar */}
          <div className="flex flex-wrap items-center gap-2">
            {/* Year filter */}
            <div className="flex items-center gap-1.5 bg-amber-50/80 border border-amber-300 rounded-xl px-3 py-1.5 shadow-2xs">
              <Calendar className="w-3.5 h-3.5 text-amber-700" />
              <label className="text-xs font-bold text-amber-900">{t('ት/ዘመን:', 'Year:')}</label>
              <select
                value={yearFilter}
                onChange={(e) => setYearFilter(e.target.value)}
                className="text-xs font-bold bg-transparent text-amber-900 focus:outline-none cursor-pointer"
              >
                <option value="ALL">{t('ሁሉም ዓመታት (All)', 'All Years')}</option>
                {Array.from(new Set([currentYear, ...availableYears, '2018', '2019', '2020'])).map((y) => (
                  <option key={y} value={y} className="text-slate-800">
                    {formatCalendarYear(y, lang)}
                  </option>
                ))}
              </select>
            </div>

            {/* Semester filter */}
            <div className="flex items-center gap-1.5 bg-indigo-50/80 border border-indigo-200 rounded-xl px-3 py-1.5 shadow-2xs">
              <label className="text-xs font-bold text-indigo-900">{t('ሴሚስተር:', 'Semester:')}</label>
              <select
                value={semesterFilter}
                onChange={(e) => setSemesterFilter(e.target.value)}
                className="text-xs font-bold bg-transparent text-indigo-900 focus:outline-none cursor-pointer"
              >
                <option value="ALL">{t('ሁሉም ሴሚስተሮች', 'All Semesters')}</option>
                <option value="1">{formatSemester('1', lang)}</option>
                <option value="2">{formatSemester('2', lang)}</option>
              </select>
            </div>

            {/* Program filter */}
            <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl text-xs font-semibold">
              <button
                type="button"
                onClick={() => setProgramFilter('ALL')}
                className={`px-2.5 py-1 rounded-lg transition-colors cursor-pointer ${
                  programFilter === 'ALL' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600'
                }`}
              >
                {t('ሁሉም', 'All')}
              </button>
              <button
                type="button"
                onClick={() => setProgramFilter('Degree')}
                className={`px-2.5 py-1 rounded-lg transition-colors cursor-pointer ${
                  programFilter === 'Degree' ? 'bg-indigo-600 text-white shadow-2xs' : 'text-slate-600'
                }`}
              >
                {formatProgram('Degree', lang)}
              </button>
              <button
                type="button"
                onClick={() => setProgramFilter('Diploma')}
                className={`px-2.5 py-1 rounded-lg transition-colors cursor-pointer ${
                  programFilter === 'Diploma' ? 'bg-emerald-700 text-white shadow-2xs' : 'text-slate-600'
                }`}
              >
                {formatProgram('Diploma', lang)}
              </button>
            </div>
          </div>
        </div>

        {/* Search bar & Teacher filter */}
        <div className="flex flex-col sm:flex-row gap-3 pt-2 border-t border-slate-100">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-3 pointer-events-none" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder={t('የትምህርት ዓይነት ስም፣ መለያ ወይም መምህር ፈልግ...', 'Search by course name, code, or instructor...')}
              className="w-full pl-9 pr-3.5 py-2 text-xs rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:ring-2 focus:ring-emerald-700 font-medium"
            />
          </div>

          <div className="flex items-center gap-2">
            <label className="text-xs font-bold text-slate-600 whitespace-nowrap">{t('የመምህር ማጣሪያ:', 'Instructor Filter:')}</label>
            <select
              value={teacherFilter}
              onChange={(e) => setTeacherFilter(e.target.value)}
              className="p-2 text-xs font-bold rounded-xl border border-slate-300 bg-slate-50 text-slate-800 focus:ring-2 focus:ring-emerald-700 cursor-pointer"
            >
              <option value="ALL">{t('ሁሉም መምህራን', 'All Instructors')}</option>
              <option value="UNASSIGNED">{t('ያልተመደቡ ብቻ (ክፍት ቦታ)', 'Unassigned Only (Open)')}</option>
              {activeTeachers.map((tName) => (
                <option key={tName} value={tName}>
                  {tName}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Automatic 1-Week Teacher Email Reminder Status Strip */}
        <div className="p-3 bg-gradient-to-r from-amber-50 via-white to-emerald-50 rounded-2xl border border-amber-200 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-2.5 text-xs">
          <div className="flex items-start sm:items-center gap-2 text-slate-800">
            <BellRing className={`w-4 h-4 shrink-0 mt-0.5 sm:mt-0 ${dueOneWeekCourses.length > 0 ? 'text-amber-600' : 'text-emerald-700'}`} />
            <div>
              <p className="font-bold text-slate-900">
                {t(
                  '⏰ ትምህርት ሊጀመር 1 ሳምንት ሲቀር ራስ-ሰር የመምህራን ኢሜይል ማስታወሻ',
                  '⏰ Automated 1-Week-Prior Instructor Email Reminders'
                )}{' '}
                <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-black bg-amber-100 text-amber-950 border border-amber-300 ml-1">
                  {dueOneWeekCourses.length} {t('በ7 ቀን ውስጥ', 'in 7 days')}
                </span>
              </p>
              <p className="text-[11px] text-slate-600 mt-0.5">
                {lastReminderCheckNote ||
                  t(
                    'ሲስተሙ በየ30 ደቂቃው የኮርሶችን መጀመሪያ ቀን በመፈተሽ 1–7 ቀን ሲቀራቸው ለተመደበው መምህር በራሱ ኢሜይል ይልካል።',
                    'The server checks course start dates every 30 minutes and automatically emails instructors when 1–7 days remain.'
                  )}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={isCheckingOneWeekReminders}
            onClick={() => void handleRunOneWeekReminderCheckNow()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-600 disabled:opacity-60 text-slate-950 text-[11px] font-black shadow-2xs cursor-pointer whitespace-nowrap shrink-0"
          >
            <BellRing className="w-3.5 h-3.5" />
            <span>
              {isCheckingOneWeekReminders
                ? t('በመፈተሽ ላይ...', 'Checking...')
                : t('የ1-ሳምንት ኢሜይል አሁን ፈትሽ', 'Run 1-Week Check Now')}
            </span>
          </button>
        </div>

        {/* 2nd Semester Purge Banner when explicitly filtering 2nd semester */}
        {semesterFilter === '2' && secondSemesterCourses.length > 0 && allowEditDelete && (
          <div className="p-3 bg-rose-50 rounded-2xl border border-rose-200 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-2 text-xs">
            <div className="flex items-center gap-2 text-rose-900 font-bold">
              <AlertTriangle className="w-4 h-4 text-rose-600 flex-shrink-0" />
              <span>
                {lang === 'en' ? (
                  <>
                    There are <strong>{secondSemesterCourses.length}</strong> 2nd Semester courses in{' '}
                    {formatCalendarYear(yearFilter === 'ALL' ? '2019' : yearFilter, 'en')}. You can delete all of them in one click:
                  </>
                ) : (
                  <>
                    በ{yearFilter === 'ALL' ? '2019' : yearFilter} ዓ/ም 2ኛ ሴሚስተር <strong>{secondSemesterCourses.length}</strong> ኮርሶች ይገኛሉ። 2ኛ ሴሚስተር እንዲኖር ካልፈለጉ በአንድ ጠቅታ ማጥፋት ይችላሉ፦
                  </>
                )}
              </span>
            </div>
            <button
              type="button"
              onClick={() => handleClearSemesterCourses('2')}
              className="bg-rose-600 hover:bg-rose-700 text-white font-bold text-[11px] px-3.5 py-1.5 rounded-xl shadow-xs transition-colors flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>{t('የ2ኛ ሴሚስተር ኮርሶችን በሙሉ ሰርዝ', 'Delete All 2nd Semester Courses')}</span>
            </button>
          </div>
        )}
      </div>

      {/* Batch Action Toolbar when items are checked */}
      {selectedCourseIds.length > 0 && (
        <div className="bg-amber-50 border-2 border-amber-400 p-4 rounded-3xl shadow-md flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 animate-fadeIn">
          <div className="flex items-center gap-2">
            <CheckSquare className="w-5 h-5 text-amber-700" />
            <span className="text-xs font-black text-amber-950">
              {t(`${selectedCourseIds.length} የትምህርት ዓይነቶች ተመርጠዋል`, `${selectedCourseIds.length} courses selected`)}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
            {/* Batch assign teacher */}
            <div className="flex items-center gap-1.5 bg-white p-1 rounded-xl border border-amber-300">
              <select
                value={batchTeacherSelection}
                onChange={(e) => setBatchTeacherSelection(e.target.value)}
                className="text-xs font-bold bg-transparent text-slate-800 focus:outline-none p-1 cursor-pointer"
              >
                <option value="">{t('ለተመረጡት መምህር ይምረጡ...', 'Select instructor for selected...')}</option>
                <option value="አልተመደበም (—)">{formatTeacherDisplay('አልተመደበም (—)', lang)}</option>
                {activeTeachers.map((tName) => (
                  <option key={tName} value={tName}>
                    {tName}
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={!batchTeacherSelection}
                onClick={handleBatchAssignTeacherSubmit}
                className="bg-emerald-700 hover:bg-emerald-800 disabled:bg-slate-300 text-white text-[11px] font-bold px-3 py-1 rounded-lg transition-colors cursor-pointer"
              >
                {t('መድብ', 'Assign')}
              </button>
            </div>

            {allowEditDelete && onSaveCourses && (
              <button
                type="button"
                onClick={() => {
                  setPromotePreselectedIds(selectedCourseIds);
                  setIsPromoteModalOpen(true);
                }}
                className="bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold px-3.5 py-2 rounded-xl shadow-xs transition-colors flex items-center gap-1.5 cursor-pointer"
              >
                <MoveRight className="w-4 h-4 text-amber-300" />
                <span>{t('ወደ 2ኛ ሴሚስተር አሻግር', 'Promote to 2nd Sem')} ({selectedCourseIds.length})</span>
              </button>
            )}

            {allowEditDelete && (
              <button
                type="button"
                onClick={handleBatchDeleteSelected}
                className="bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold px-3.5 py-2 rounded-xl shadow-xs transition-colors flex items-center gap-1.5 cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
                <span>{t('የተመረጡትን ሰርዝ', 'Delete Selected')} ({selectedCourseIds.length})</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setSelectedCourseIds([])}
              className="p-1.5 text-slate-500 hover:text-slate-800 cursor-pointer"
              title={t('ምርጫውን ሰርዝ', 'Clear selection')}
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>
      )}

      {/* VIEW 1: BY COURSE ALLOCATION */}
      {viewMode === 'courses' && (
        <div className="bg-white rounded-3xl shadow-sm border border-slate-200/80 p-4 sm:p-6 space-y-4">
          <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
            <div>
              <h4 className="text-sm sm:text-base font-bold text-slate-800 flex items-center gap-2">
                <BookOpen className="w-5 h-5 text-emerald-800 shrink-0" />
                <span>{t('የትምህርት ዓይነቶች ሰሌዳና የተመደቡ መምህራን', 'Courses Schedule & Assigned Instructors')} ({filteredCourses.length})</span>
              </h4>
              <p className="text-xs text-slate-500 mt-0.5">
                {t(
                  'ከዚህ በታች ከሚታየው ዝርዝር በቀጥታ የመምህሩን ስም በመምረጥ ኮርሶችን መደልደል፣ ማስተካከል (Edit) ወይም መደለት (Delete) ይችላሉ',
                  'Select an instructor directly from the dropdown below to assign, or edit/delete courses.'
                )}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={toggleAutoNotifyOnAssign}
                className={`text-[11px] font-bold px-3 py-2 min-h-[38px] rounded-xl border transition-colors cursor-pointer inline-flex items-center gap-1.5 ${
                  autoNotifyOnAssign
                    ? 'bg-sky-50 text-sky-900 border-sky-300'
                    : 'bg-slate-50 text-slate-600 border-slate-200'
                }`}
                title={t('መምህር ሲመደብ በቀጥታ በኢሜይል የትምህርት ዓይነቱን፣ መርሐ ግብሩን እና ቀኑን ያሳውቅ', 'Automatically email course, program & schedule when assigning an instructor')}
              >
                <Mail className={`w-3.5 h-3.5 ${autoNotifyOnAssign ? 'text-sky-700' : 'text-slate-400'}`} />
                <span>
                  {autoNotifyOnAssign
                    ? t('ሲመደቡ በቀጥታ በኢሜይል አሳውቅ ✓', 'Auto-Email on Assign ✓')
                    : t('ራስ-ሰር ኢሜይል ጠፍቷል', 'Auto-Email Off')}
                </span>
              </button>

              <button
                type="button"
                onClick={handleSelectAllFiltered}
                className="text-xs font-bold text-indigo-700 hover:bg-indigo-50 px-3 py-2 min-h-[38px] rounded-xl border border-indigo-200 transition-colors cursor-pointer"
              >
                {selectedCourseIds.length === filteredCourses.length && filteredCourses.length > 0
                  ? t('ምርጫውን ሰርዝ', 'Clear Selection')
                  : t('ሁሉንም መምረጥ', 'Select All')}
              </button>
            </div>
          </div>

          {/* Mobile Course Allocation Cards (md:hidden) */}
          <div className="md:hidden space-y-3">
            {filteredCourses.length === 0 ? (
              <div className="p-8 text-center space-y-3 border border-slate-200 rounded-2xl bg-slate-50">
                <BookOpen className="w-10 h-10 text-slate-300 mx-auto" />
                <p className="text-xs text-slate-500 font-bold">
                  {t(
                    `በተመረጠው ማጣሪያ (ዓመት: ${yearFilter}፣ ሴሚስተር: ${semesterFilter}) ምንም የትምህርት ዓይነት አልተገኘም።`,
                    `No courses found for selected filter (Year: ${yearFilter}, Semester: ${semesterFilter}).`
                  )}
                </p>
                {semesterFilter === '2' && allowEditDelete && onSaveCourses && (
                  <button
                    type="button"
                    onClick={() => {
                      setPromotePreselectedIds([]);
                      setIsPromoteModalOpen(true);
                    }}
                    className="inline-flex items-center gap-1.5 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold px-4 py-2 rounded-xl shadow-xs cursor-pointer"
                  >
                    <MoveRight className="w-4 h-4 text-amber-300" />
                    <span>{t('ኮርሶችን ወደ 2ኛ ሴሚስተር አሻግር', 'Promote Courses to 2nd Semester')}</span>
                  </button>
                )}
              </div>
            ) : (
              filteredCourses.map((c, idx) => {
                const isUnassigned = !c.teacher || c.teacher === 'አልተመደበም (—)' || c.teacher.trim() === '';
                const isChecked = selectedCourseIds.includes(c.id);
                const schedStatus = getCourseScheduleStatus(c);
                return (
                  <div
                    key={c.id}
                    className={`rounded-2xl border p-3.5 space-y-3 shadow-2xs transition-colors ${
                      isChecked ? 'bg-amber-50/70 border-amber-300' : 'bg-white border-slate-200'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-start gap-2.5 min-w-0 flex-1">
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={() => handleToggleSelectCourse(c.id)}
                          className="mt-1 w-4 h-4 rounded border-slate-300 text-emerald-700 focus:ring-emerald-700 cursor-pointer shrink-0"
                        />
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap mb-1">
                            <span className="text-[11px] font-mono text-slate-400">#{idx + 1}</span>
                            <span
                              className={`px-2 py-0.5 rounded-md text-[10px] font-bold ${
                                c.program === 'Degree' ? 'bg-indigo-100 text-indigo-800' : 'bg-emerald-100 text-emerald-800'
                              }`}
                            >
                              {formatProgram(c.program, lang)}
                            </span>
                            <span className="text-[11px] font-mono font-bold text-amber-800 bg-amber-50 px-2 py-0.5 rounded-md border border-amber-200">
                              {c.credits || 3} {t('ክሬዲት', 'Cr')}
                            </span>
                          </div>
                          <h5 className="font-bold text-slate-900 text-sm leading-snug">{formatCourseTitle(c.name, lang)}</h5>
                          <p className="text-[11px] text-slate-600 mt-0.5">
                            {c.code ? `${c.code} • ` : ''}
                            {schedStatus.hasStructuredSchedule
                              ? lang === 'en'
                                ? schedStatus.summaryLineEn
                                : schedStatus.summaryLineAm
                              : c.schedule
                              ? formatSchedule(c.schedule, lang)
                              : t('ቀን/ሰሌዳ አልተወሰነም', 'Schedule TBD')}
                          </p>
                          {schedStatus.countdownAm && (
                            <span
                              className={`inline-flex items-center gap-1 mt-1 px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                                schedStatus.isOneWeekWindow
                                  ? 'bg-amber-100 text-amber-950 border-amber-300'
                                  : schedStatus.phase === 'TODAY'
                                  ? 'bg-rose-100 text-rose-900 border-rose-300'
                                  : 'bg-emerald-50 text-emerald-800 border-emerald-200'
                              }`}
                            >
                              {lang === 'en' ? schedStatus.countdownEn : schedStatus.countdownAm}
                            </span>
                          )}
                        </div>
                      </div>
                      {isUnassigned ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-900 border border-amber-300 shrink-0">
                          {t('ክፍት ቦታ', 'Open')}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200 shrink-0">
                          {t('ተመድቧል', 'Assigned')}
                        </span>
                      )}
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 mb-1">{t('የተመደበ መምህር', 'Assigned Instructor')}</label>
                      <select
                        value={c.teacher || 'አልተመደበም (—)'}
                        onChange={(e) => handleTeacherSelectChange(c.id, e.target.value)}
                        className={`w-full p-2.5 min-h-[42px] text-sm font-bold rounded-xl border transition-all cursor-pointer shadow-2xs ${
                          isUnassigned
                            ? 'bg-amber-50/90 border-amber-300 text-amber-950'
                            : 'bg-slate-50 border-slate-300 text-slate-800'
                        }`}
                      >
                        <option value="አልተመደበም (—)">{formatTeacherDisplay('አልተመደበም (—)', lang)}</option>
                        {activeTeachers.map((tName) => (
                          <option key={tName} value={tName}>
                            {tName}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-slate-100">
                      {!isUnassigned && (
                        <button
                          type="button"
                          onClick={() => handleOpenCourseAssignmentEmail(c)}
                          className="px-3 py-2 min-h-[38px] rounded-xl text-xs font-bold text-sky-700 bg-sky-50 border border-sky-200 flex items-center gap-1 cursor-pointer"
                        >
                          <Mail className="w-3.5 h-3.5" />
                          <span>{t('ለመምህር አሳውቅ', 'Notify')}</span>
                        </button>
                      )}
                      {allowEditDelete && (
                        <>
                          {onDownloadCourseGrades && (
                            <button
                              type="button"
                              onClick={() => onDownloadCourseGrades(c)}
                              className="px-3 py-2 min-h-[38px] rounded-xl text-xs font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 flex items-center gap-1 cursor-pointer"
                            >
                              <Download className="w-3.5 h-3.5" />
                              <span>CSV</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => onOpenEditCourse(c)}
                            className="px-3 py-2 min-h-[38px] rounded-xl text-xs font-bold text-blue-700 bg-blue-50 border border-blue-200 flex items-center gap-1 cursor-pointer"
                          >
                            <Edit className="w-3.5 h-3.5" />
                            <span>{t('አስተካክል', 'Edit')}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteCourse(c.id)}
                            className="px-3 py-2 min-h-[38px] rounded-xl text-xs font-bold text-rose-700 bg-rose-50 border border-rose-200 flex items-center gap-1 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>{t('ሰርዝ', 'Delete')}</span>
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>

          <div className="hidden md:block overflow-x-auto rounded-2xl border border-slate-200">
            <table className="w-full text-left text-xs text-slate-600">
              <thead className="bg-slate-50 text-slate-700 font-bold uppercase text-[11px] border-b border-slate-200">
                <tr>
                  <th className="p-3 text-center">
                    <input
                      type="checkbox"
                      checked={
                        filteredCourses.length > 0 &&
                        filteredCourses.every((c) => selectedCourseIds.includes(c.id))
                      }
                      onChange={handleSelectAllFiltered}
                      className="rounded border-slate-300 text-emerald-700 focus:ring-emerald-700 cursor-pointer"
                    />
                  </th>
                  <th className="p-3">{t('ተ.ቁ', 'No.')}</th>
                  <th className="p-3">{t('ፕሮግራም', 'Program')}</th>
                  <th className="p-3">{t('የትምህርት ዓይነት', 'Course Title')}</th>
                  <th className="p-3">{t('ቀን / ሰሌዳ', 'Schedule')}</th>
                  <th className="p-3 text-center">{t('ክሬዲት', 'Credits')}</th>
                  <th className="p-3 min-w-[220px]">{t('የተመደበ መምህር (መምህር ምረጥ)', 'Assigned Instructor')}</th>
                  <th className="p-3 text-center">{t('ሁኔታ', 'Status')}</th>
                  <th className="p-3 text-right">{allowEditDelete ? t('ተግባር (Email / Edit / Delete)', 'Actions') : t('ማሳወቂያ', 'Notify')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredCourses.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="p-10 text-center space-y-2">
                      <BookOpen className="w-10 h-10 text-slate-300 mx-auto" />
                      <p className="text-xs text-slate-500 font-bold">
                        {t(
                          `በተመረጠው ማጣሪያ (ዓመት: ${yearFilter}፣ ሴሚስተር: ${semesterFilter}) ምንም የትምህርት ዓይነት አልተገኘም።`,
                          `No courses found for selected filter (Year: ${yearFilter}, Semester: ${semesterFilter}).`
                        )}
                      </p>
                      {semesterFilter === '2' && (
                        <div className="space-y-2 pt-1">
                          <p className="text-[11px] text-emerald-700 font-semibold">
                            {t(
                              '✓ በ2ኛ ሴሚስተር ምንም የትምህርት ዓይነት አልተመዘገበም (ባዶ ነው)።',
                              '✓ No courses registered in 2nd Semester yet.'
                            )}
                          </p>
                          {allowEditDelete && onSaveCourses && (
                            <button
                              type="button"
                              onClick={() => {
                                setPromotePreselectedIds([]);
                                setIsPromoteModalOpen(true);
                              }}
                              className="inline-flex items-center gap-1.5 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold px-4 py-2 rounded-xl shadow-xs cursor-pointer transition-colors"
                            >
                              <MoveRight className="w-4 h-4 text-amber-300" />
                              <span>{t('ከ1ኛ ሴሚስተር ወይም ከሥርዓተ-ትምህርት ወደ 2ኛ ሴሚስተር አሻግር', 'Promote / Import Courses into 2nd Semester')}</span>
                            </button>
                          )}
                        </div>
                      )}
                    </td>
                  </tr>
                ) : (
                  filteredCourses.map((c, idx) => {
                    const isUnassigned = !c.teacher || c.teacher === 'አልተመደበም (—)' || c.teacher.trim() === '';
                    const isChecked = selectedCourseIds.includes(c.id);

                    return (
                      <tr
                        key={c.id}
                        className={`transition-colors ${
                          isChecked ? 'bg-amber-50/60' : 'hover:bg-slate-50/80'
                        }`}
                      >
                        <td className="p-3 text-center">
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={() => handleToggleSelectCourse(c.id)}
                            className="rounded border-slate-300 text-emerald-700 focus:ring-emerald-700 cursor-pointer"
                          />
                        </td>
                        <td className="p-3 font-mono font-bold text-slate-400">{idx + 1}</td>
                        <td className="p-3 font-semibold">
                          <span
                            className={`px-2.5 py-1 rounded-md text-[10px] font-bold ${
                              c.program === 'Degree'
                                ? 'bg-indigo-100 text-indigo-800'
                                : 'bg-emerald-100 text-emerald-800'
                            }`}
                          >
                            {formatProgram(c.program, lang)}
                          </span>
                        </td>
                        <td className="p-3 font-bold text-slate-900">
                          <div>
                            <span>{formatCourseTitle(c.name, lang)}</span>
                            {c.code && (
                              <span className="block text-[10px] text-slate-400 font-mono mt-0.5">
                                {c.code}
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="p-3 font-semibold text-amber-950 bg-amber-50/40 rounded max-w-[260px]">
                          {(() => {
                            const st = getCourseScheduleStatus(c);
                            return (
                              <div className="space-y-1">
                                <div className="leading-snug">
                                  {st.hasStructuredSchedule
                                    ? lang === 'en'
                                      ? st.summaryLineEn
                                      : st.summaryLineAm
                                    : c.schedule
                                    ? formatSchedule(c.schedule, lang)
                                    : t('አልተወሰነም', 'TBD')}
                                </div>
                                {st.timeDualAm && !st.summaryLineAm.includes(st.timeDualAm) && (
                                  <div className="text-[10px] text-slate-600 flex items-center gap-1">
                                    <Clock className="w-3 h-3 shrink-0" />
                                    <span>{lang === 'en' ? st.timeDualEn : st.timeDualAm}</span>
                                  </div>
                                )}
                                {st.countdownAm && (
                                  <span
                                    className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                                      st.isOneWeekWindow
                                        ? 'bg-amber-100 text-amber-950 border-amber-300'
                                        : st.phase === 'TODAY'
                                        ? 'bg-rose-100 text-rose-900 border-rose-300'
                                        : 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                    }`}
                                  >
                                    {lang === 'en' ? st.countdownEn : st.countdownAm}
                                  </span>
                                )}
                              </div>
                            );
                          })()}
                        </td>
                        <td className="p-3 text-center font-black text-amber-700 font-mono text-sm">
                          {c.credits || 3}
                        </td>
                        {/* Interactive Teacher Dropdown */}
                        <td className="p-3">
                          <select
                            value={c.teacher || 'አልተመደበም (—)'}
                            onChange={(e) => handleTeacherSelectChange(c.id, e.target.value)}
                            className={`w-full p-2 text-xs font-bold rounded-xl border transition-all cursor-pointer shadow-2xs ${
                              isUnassigned
                                ? 'bg-amber-50/90 border-amber-300 text-amber-950 focus:ring-2 focus:ring-amber-500'
                                : 'bg-slate-50 border-slate-300 text-slate-800 focus:ring-2 focus:ring-emerald-700'
                            }`}
                          >
                            <option value="አልተመደበም (—)">{formatTeacherDisplay('አልተመደበም (—)', lang)}</option>
                            {activeTeachers.map((tName) => (
                              <option key={tName} value={tName}>
                                {tName}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="p-3 text-center">
                          {isUnassigned ? (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-bold bg-amber-100 text-amber-900 border border-amber-300">
                              <AlertTriangle className="w-3 h-3 text-amber-600" />
                              <span>{t('ክፍት ቦታ', 'Unassigned')}</span>
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200">
                              <CheckCircle2 className="w-3 h-3 text-emerald-700" />
                              <span>{t('ተመድቧል', 'Assigned')}</span>
                            </span>
                          )}
                        </td>
                        <td className="p-3 text-right space-x-1 space-x-reverse whitespace-nowrap">
                          {!isUnassigned && (
                            <button
                              type="button"
                              onClick={() => handleOpenCourseAssignmentEmail(c)}
                              className="p-1.5 rounded-lg text-sky-700 hover:text-sky-900 hover:bg-sky-50 transition-colors cursor-pointer"
                              title={t('የትምህርቱን፣ መርሐ ግብሩን እና ቀኑን በኢሜይል ለመምህሩ ላክ', 'Email Course, Program & Schedule to Instructor')}
                            >
                              <Mail className="w-4 h-4 inline" />
                            </button>
                          )}
                          {allowEditDelete && (
                            <>
                              {onDownloadCourseGrades && (
                                <button
                                  type="button"
                                  onClick={() => onDownloadCourseGrades(c)}
                                  className="p-1.5 rounded-lg text-emerald-700 hover:text-emerald-900 hover:bg-emerald-50 transition-colors cursor-pointer"
                                  title={t('ውጤት አውርድ (CSV)', 'Download Grades (CSV)')}
                                >
                                  <Download className="w-4 h-4 inline" />
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => onOpenEditCourse(c)}
                                className="p-1.5 rounded-lg text-blue-600 hover:text-blue-800 hover:bg-blue-50 transition-colors cursor-pointer"
                                title={t('የኮርስ መረጃ አስተካክል (Edit)', 'Edit Course')}
                              >
                                <Edit className="w-4 h-4 inline" />
                              </button>
                              <button
                                type="button"
                                onClick={() => onDeleteCourse(c.id)}
                                className="p-1.5 rounded-lg text-rose-600 hover:text-rose-800 hover:bg-rose-50 transition-colors cursor-pointer"
                                title={t('ኮርስ ሰርዝ (Delete)', 'Delete Course')}
                              >
                                <Trash2 className="w-4 h-4 inline" />
                              </button>
                            </>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* VIEW 2: BY TEACHER ALLOCATION */}
      {viewMode === 'teachers' && (
        <div className="space-y-4">
          <div className="bg-white rounded-3xl shadow-sm border border-slate-200/80 p-6">
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 border-b pb-4 mb-5">
              <div>
                <h4 className="text-base font-bold text-slate-800 flex items-center gap-2">
                  <Users className="w-5 h-5 text-indigo-700" />
                  <span>
                    {t('የመምህራን የትምህርት ሸክምና የተመደቡ ኮርሶች', 'Instructor Workload & Assigned Courses')} ({activeTeachers.length}) —{' '}
                    {yearFilter === 'ALL' ? t('ሁሉም ዓመታት', 'All Years') : formatCalendarYear(yearFilter, lang)} (
                    {semesterFilter === 'ALL' ? t('ሁሉም ሴሚስተሮች', 'All Semesters') : formatSemester(semesterFilter, lang)})
                  </span>
                </h4>
                <p className="text-xs text-slate-500 mt-0.5">
                  {t(
                    'እያንዳንዱ መምህር የሚያስተምራቸውን ኮርሶች በቀጥታ መመልከት፣ አዳዲስ ኮርሶችን መደልደል፣ ማስተካከል ወይም ማስነሳት',
                    'View assigned courses per instructor, add new course assignments, edit, or unassign courses.'
                  )}
                </p>
              </div>

              {onOpenAddTeacher && (
                <button
                  type="button"
                  onClick={onOpenAddTeacher}
                  className="bg-emerald-800 hover:bg-emerald-900 text-white text-xs px-3.5 py-2 rounded-xl font-bold flex items-center gap-1.5 shadow-sm cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>{t('አዲስ መምህር መዝግብ', 'Register Instructor')}</span>
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {activeTeachers.map((teacher, idx) => {
                const info = teachersWithCourseCounts.get(teacher) || { courses: [], totalCredits: 0 };
                const assignedList = info.courses;
                const totalCredits = info.totalCredits;

                const assignableCourses = courses.filter(
                  (c) => c.teacher !== teacher && courseMatchesYear(c, yearFilter) && courseMatchesSemester(c, semesterFilter)
                );

                return (
                  <div
                    key={teacher}
                    className="p-5 rounded-2xl bg-slate-50 border border-slate-200 hover:border-indigo-300 transition-all space-y-4"
                  >
                    <div className="flex justify-between items-start gap-2">
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-2xl bg-indigo-100 text-indigo-800 font-black flex items-center justify-center text-sm shadow-2xs">
                          {idx + 1}
                        </div>
                        <div>
                          <h5 className="font-extrabold text-slate-900 text-sm flex items-center gap-2">
                            <span>{teacher}</span>
                          </h5>
                          <p className="text-[11px] text-slate-500 mt-0.5">
                            {t('የተመደቡ ኮርሶች:', 'Assigned Courses:')} <strong className="text-slate-800">{assignedList.length}</strong> |{' '}
                            {t('ጠቅላላ ክሬዲት:', 'Total Credits:')}{' '}
                            <strong className="text-amber-800 font-mono">{totalCredits}</strong>
                          </p>
                          <p className="text-[10px] mt-0.5 font-mono">
                            {findTeacherEmail(teacher, teacherProfiles) ? (
                              <span className="text-sky-700 font-semibold">✉️ {findTeacherEmail(teacher, teacherProfiles)}</span>
                            ) : (
                              <span className="text-slate-400">{t('ኢሜይል አልተመዘገበም', 'No email attached')}</span>
                            )}
                          </p>
                        </div>
                      </div>

                      <div className="flex flex-col items-end gap-1.5">
                        <span
                          className={`px-2.5 py-1 rounded-full text-[10px] font-bold ${
                            assignedList.length > 0
                              ? 'bg-emerald-100 text-emerald-900 border border-emerald-300'
                              : 'bg-amber-100 text-amber-900 border border-amber-300'
                          }`}
                        >
                          {assignedList.length > 0 ? `${assignedList.length} ${t('ኮርሶች', 'Courses')}` : t('ምንም አልተመደበም', 'None Assigned')}
                        </span>

                        {assignedList.length > 0 && (
                          <button
                            type="button"
                            onClick={() => handleOpenInstructorScheduleEmail(teacher, assignedList)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-[10px] font-bold cursor-pointer shadow-2xs"
                            title={t('የተመደቡ ኮርሶችን፣ መርሐ ግብርና ቀን በኢሜይል ላክ', 'Email assigned courses, program & schedule')}
                          >
                            <Send className="w-3 h-3" />
                            <span>{t('የቀንና መርሐ ግብር ላክ', 'Email Schedule')}</span>
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Assigned Courses Roster */}
                    <div className="space-y-1.5 pt-2 border-t border-slate-200">
                      <p className="text-[11px] font-bold text-slate-700 uppercase tracking-wider">
                        {t('የተመደቡባቸው የትምህርት ዓይነቶች:', 'Assigned Courses:')}
                      </p>

                      {assignedList.length === 0 ? (
                        <p className="text-xs text-slate-400 italic py-2">
                          {t(
                            'በአሁኑ ወቅት ለዚህ መምህር የተመደበ ኮርስ የለም። ከታች ካለው አማራጭ ኮርስ መምረጥ ይችላሉ።',
                            'No courses currently assigned to this instructor. Choose a course below to assign.'
                          )}
                        </p>
                      ) : (
                        <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
                          {assignedList.map((c) => {
                            const st = getCourseScheduleStatus(c);
                            return (
                              <div
                                key={c.id}
                                className="flex justify-between items-center bg-white p-2.5 rounded-xl border border-slate-200 shadow-2xs text-xs gap-2"
                              >
                                <div className="min-w-0 flex-1 space-y-0.5">
                                  <div className="flex items-center gap-2 min-w-0">
                                    <span
                                      className={`px-1.5 py-0.5 rounded text-[9px] font-bold shrink-0 ${
                                        c.program === 'Degree'
                                          ? 'bg-indigo-100 text-indigo-800'
                                          : 'bg-emerald-100 text-emerald-800'
                                      }`}
                                    >
                                      {formatProgram(c.program, lang)}
                                    </span>
                                    <span className="font-bold text-slate-800 truncate">{formatCourseTitle(c.name, lang)}</span>
                                    <span className="text-[10px] text-amber-800 font-mono font-bold whitespace-nowrap shrink-0">
                                      ({c.credits || 3} {t('ክሬዲት', 'Cr')})
                                    </span>
                                  </div>
                                  <div className="flex flex-wrap items-center gap-1.5 text-[10px] text-slate-500">
                                    <span className="truncate">
                                      🗓 {st.hasStructuredSchedule ? (lang === 'en' ? st.summaryLineEn : st.summaryLineAm) : c.schedule ? formatSchedule(c.schedule, lang) : t('ቀን አልተወሰነም', 'Schedule TBD')}
                                    </span>
                                    {st.countdownAm && (
                                      <span className={`px-1.5 py-0.2 rounded font-bold ${st.isOneWeekWindow ? 'bg-amber-100 text-amber-900' : 'bg-emerald-50 text-emerald-800'}`}>
                                        {lang === 'en' ? st.countdownEn : st.countdownAm}
                                      </span>
                                    )}
                                  </div>
                                </div>

                                <div className="flex items-center gap-1 shrink-0">
                                  <button
                                    type="button"
                                    onClick={() => onOpenEditCourse(c)}
                                    className="p-1 text-blue-600 hover:bg-blue-50 rounded cursor-pointer"
                                    title={t('ኮርስ አስተካክል', 'Edit course')}
                                  >
                                    <Edit className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleTeacherSelectChange(c.id, 'አልተመደበም (—)')}
                                    className="ml-1 px-2 py-1 text-[10px] font-bold text-rose-700 hover:bg-rose-50 rounded-lg transition-colors cursor-pointer border border-rose-200 whitespace-nowrap"
                                    title={t('ይህን ኮርስ ከመምህሩ አስነሳ', 'Unassign this course')}
                                  >
                                    {t('ከኮርስ አስነሳ', 'Unassign')}
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>

                    {/* Quick Add Course to this Teacher */}
                    <div className="pt-2 border-t border-slate-200 flex items-center gap-2">
                      <label className="text-[11px] font-bold text-slate-600 whitespace-nowrap">
                        {t('➕ አዲስ ኮርስ መድብ:', '➕ Assign Course:')}
                      </label>
                      <select
                        defaultValue=""
                        onChange={(e) => {
                          if (e.target.value) {
                            handleTeacherSelectChange(e.target.value, teacher);
                            e.target.value = '';
                          }
                        }}
                        className="w-full p-2 text-xs font-semibold rounded-xl border border-indigo-200 bg-white text-slate-800 focus:ring-2 focus:ring-indigo-600 cursor-pointer shadow-2xs"
                      >
                        <option value="" disabled>
                          {t('ኮርስ ይምረጡ...', 'Select course...')}
                        </option>
                        {assignableCourses.map((c) => (
                          <option key={c.id} value={c.id}>
                            [{formatProgram(c.program, lang)}] {formatCourseTitle(c.name, lang)} ({c.credits || 3} {t('ክሬዲት', 'Cr')}) {c.teacher ? `— ${t('አሁን:', 'Current:')} ${formatTeacherDisplay(c.teacher, lang)}` : ''}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* VIEW 3: UNASSIGNED VACANT COURSES */}
      {viewMode === 'unassigned' && (
        <div className="bg-white rounded-3xl shadow-sm border border-slate-200/80 p-6 space-y-4">
          <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 border-b pb-4">
            <div>
              <h4 className="text-base font-bold text-slate-800 flex items-center gap-2">
                <AlertTriangle className="w-5 h-5 text-amber-600" />
                <span>
                  {t('ያልተመደቡ ክፍት የትምህርት ዓይነቶች', 'Unassigned Open Courses')} ({unassignedCourses.length}) —{' '}
                  {yearFilter === 'ALL' ? t('ሁሉም ዓመታት', 'All Years') : formatCalendarYear(yearFilter, lang)} (
                  {semesterFilter === 'ALL' ? t('ሁሉም ሴሚስተሮች', 'All Semesters') : formatSemester(semesterFilter, lang)})
                </span>
              </h4>
              <p className="text-xs text-slate-500 mt-0.5">
                {t(
                  'እነዚህ ኮርሶች በአሁኑ ሰዓት መምህር አልተመደበላቸውም። እባክዎ ከታች መምህር ይምረጡላቸው ወይም ማስተካከያ ያድርጉ',
                  'These courses do not currently have an instructor assigned. Select an instructor below or edit details.'
                )}
              </p>
            </div>

            {unassignedCourses.length === 0 && (
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold bg-emerald-100 text-emerald-900 border border-emerald-300">
                <CheckCircle2 className="w-4 h-4 text-emerald-700" />
                <span>{t('ምንም ያልተመደበ ክፍት ኮርስ የለም!', 'No unassigned courses!')}</span>
              </span>
            )}
          </div>

          {unassignedCourses.length === 0 ? (
            <div className="p-12 text-center space-y-3 bg-emerald-50/50 rounded-2xl border border-emerald-200">
              <CheckCircle2 className="w-12 h-12 text-emerald-600 mx-auto" />
              <h5 className="font-extrabold text-slate-900 text-sm">
                {lang === 'en'
                  ? `No unassigned courses in ${yearFilter === 'ALL' ? 'All Years' : formatCalendarYear(yearFilter, 'en')} ${semesterFilter === 'ALL' ? '' : formatSemester(semesterFilter, 'en')}!`
                  : `በ${yearFilter} ዓ/ም ${semesterFilter === 'ALL' ? '' : `${semesterFilter}ኛ ሴሚስተር`} ምንም ያልተመደበ ክፍት ኮርስ የለም!`}
              </h5>
              <p className="text-xs text-slate-600 max-w-md mx-auto">
                {t(
                  'ሁሉም የትምህርት ዓይነቶች መምህር ተመድቦላቸዋል ወይም ምንም ክፍት ቦታ የለም።',
                  'All courses have instructors assigned or there are no open slots.'
                )}
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {unassignedCourses.map((c) => (
                <div
                  key={c.id}
                  className="p-4 rounded-2xl bg-amber-50/70 border border-amber-300 space-y-3"
                >
                  <div className="flex justify-between items-start gap-2">
                    <div>
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                          c.program === 'Degree'
                            ? 'bg-indigo-100 text-indigo-800'
                            : 'bg-emerald-100 text-emerald-800'
                        }`}
                      >
                        {formatProgram(c.program, lang)}
                      </span>
                      <h5 className="font-black text-slate-900 text-sm mt-1">{formatCourseTitle(c.name, lang)}</h5>
                      <p className="text-xs text-amber-900 font-semibold mt-0.5">
                        {t('ቀን/ሰሌዳ:', 'Schedule:')} {c.schedule ? formatSchedule(c.schedule, lang) : t('አልተወሰነም', 'TBD')} |{' '}
                        {t('ክሬዲት:', 'Credits:')} {c.credits || 3}
                      </p>
                    </div>

                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => onOpenEditCourse(c)}
                        className="p-1.5 text-blue-700 hover:bg-blue-100 rounded-lg cursor-pointer"
                        title={t('አስተካክል (Edit)', 'Edit')}
                      >
                        <Edit className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteCourse(c.id)}
                        className="p-1.5 text-rose-700 hover:bg-rose-100 rounded-lg cursor-pointer"
                        title={t('ሰርዝ (Delete)', 'Delete')}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  <div className="pt-2 border-t border-amber-200 flex items-center gap-2">
                    <label className="text-xs font-bold text-amber-950 whitespace-nowrap">
                      {t('መምህር ምረጥ:', 'Select Instructor:')}
                    </label>
                    <select
                      value="አልተመደበም (—)"
                      onChange={(e) => {
                        if (e.target.value && e.target.value !== 'አልተመደበም (—)') {
                          handleTeacherSelectChange(c.id, e.target.value);
                        }
                      }}
                      className="w-full p-2 text-xs font-bold rounded-xl border border-amber-400 bg-white text-slate-800 focus:ring-2 focus:ring-emerald-700 cursor-pointer shadow-2xs"
                    >
                      <option value="አልተመደበም (—)">{t('መምህር ይምረጡ...', 'Choose instructor...')}</option>
                      {activeTeachers.map((tName) => (
                        <option key={tName} value={tName}>
                          {tName}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Selective Instructor Assignment Email Modal (choose Academic Year, Semester & Course(s)) */}
      {selectiveEmailState && (
        <InstructorAssignmentEmailModal
          teachers={teachers}
          courses={courses}
          teacherProfiles={teacherProfiles}
          availableYears={availableYears}
          currentYear={currentYear}
          currentSemester={currentSemester}
          initialTeacher={selectiveEmailState.initialTeacher}
          initialCourseId={selectiveEmailState.initialCourseId}
          initialYearFilter={selectiveEmailState.initialYearFilter}
          initialSemesterFilter={selectiveEmailState.initialSemesterFilter}
          senderName={senderName}
          senderRole={senderRole}
          onClose={() => setSelectiveEmailState(null)}
          showNotify={showNotify}
        />
      )}

      {/* Course Promotion / Transition to 2nd Semester Modal */}
      {onSaveCourses && (
        <CourseSemesterPromoteModal
          isOpen={isPromoteModalOpen}
          onClose={() => setIsPromoteModalOpen(false)}
          courses={courses}
          preselectedCourseIds={promotePreselectedIds}
          currentYear={currentYear}
          currentSemester={currentSemester}
          availableYears={availableYears}
          initialSourceYear={yearFilter}
          initialSourceSemester={semesterFilter === '2' ? '1' : semesterFilter}
          onSaveCourses={onSaveCourses}
          onSwitchSemester={onSwitchSemester}
          onPromotionComplete={(targetYr, targetSem) => {
            setYearFilter(targetYr);
            setSemesterFilter(targetSem);
            setSelectedCourseIds([]);
          }}
          showNotify={showNotify}
        />
      )}
    </div>
  );
};
