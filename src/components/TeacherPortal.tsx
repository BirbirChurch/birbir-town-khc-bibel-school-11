import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  GraduationCap,
  Save,
  BookOpen,
  AlertCircle,
  Calendar,
  CheckCircle2,
  SlidersHorizontal,
  RotateCcw,
  X,
  Check,
  Edit3,
  Plus,
  Trash2,
  Sparkles,
  Layers,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  ChevronUp,
  LayoutGrid,
  MoveHorizontal,
  FileSpreadsheet,
  Upload,
  Download,
  Printer,
  FileText,
  Shield,
  Award,
  UserCheck,
  CheckCheck,
  Copy,
  Loader2,
  Cloud,
  Bell,
  Clock,
  Pin,
  ClipboardCheck,
  Library
} from 'lucide-react';
import {
  AssessmentCriterionItem,
  Course,
  CourseAssessmentConfig,
  CourseExam,
  CourseExamAnswerKey,
  ExamSubmission,
  GradeBreakdown,
  LibraryBook,
  LibraryLoan,
  OfficialSignaturesConfig,
  SchoolAnnouncement,
  Student,
  UserRole
} from '../types.ts';
import {
  formatIsoDateToDual,
  getCourseScheduleStatus
} from '../utils/ethiopianCalendar.ts';
import { sortStudentsByAmharicName } from '../utils/amharicSort.ts';

import {
  calculateGradeDetails,
  DEFAULT_ASSESSMENT_CONFIG,
  DEFAULT_ASSESSMENT_ITEMS,
  getCourseAssessmentConfig,
  getCourseAssessmentItems,
  getCriterionScore,
  getEffectiveGradeValues,
  getGradeKey,
  isStudentEnrolledInCourse,
  resolveGradeBreakdown
} from '../utils/gradeCalculations.ts';
import { OFFICIAL_GRADING_SCALE } from '../data/initialData.ts';
import { exportCourseGradesToExcel, downloadCourseGradeTemplateExcel, ExcelApplyMeta } from '../utils/excelUtils.ts';
import { ExcelUploadModal } from './ExcelUploadModal.tsx';
import { CourseGradeReportPdfModal } from './CourseGradeReportPdfModal.tsx';
import { BatchScoreFillModal } from './BatchScoreFillModal.tsx';
import { TeacherExamManagerModal } from './TeacherExamManagerModal.tsx';
import { syncGradesToFirestore } from '../services/firebaseSync.ts';
import { TeacherGradeDesktopRow } from './GradeEntryRows.tsx';
import { LibraryManager } from './LibraryManager.tsx';
import {
  useLanguage,
  formatProgram,
  formatSemester,
  formatCalendarYear,
  formatCriterionLabel,
  formatTeacherDisplay,
  formatCourseTitle,
  formatSchedule
} from '../utils/i18n.tsx';

// Dynamic Color Palette for criteria columns and cards
export const CRITERIA_COLORS = [
  { name: 'emerald', border: 'border-emerald-300', bg: 'bg-emerald-50/80', badge: 'bg-emerald-100 text-emerald-900', text: 'text-emerald-700', headerBorder: 'border-emerald-500', headerBg: 'bg-emerald-50 text-emerald-950', focus: 'focus:ring-emerald-700' },
  { name: 'cyan', border: 'border-cyan-300', bg: 'bg-cyan-50/80', badge: 'bg-cyan-100 text-cyan-900', text: 'text-cyan-700', headerBorder: 'border-cyan-500', headerBg: 'bg-cyan-50 text-cyan-950', focus: 'focus:ring-cyan-700' },
  { name: 'indigo', border: 'border-indigo-300', bg: 'bg-indigo-50/80', badge: 'bg-indigo-100 text-indigo-900', text: 'text-indigo-700', headerBorder: 'border-indigo-500', headerBg: 'bg-indigo-50 text-indigo-950', focus: 'focus:ring-indigo-700' },
  { name: 'amber', border: 'border-amber-300', bg: 'bg-amber-50/80', badge: 'bg-amber-100 text-amber-900', text: 'text-amber-700', headerBorder: 'border-amber-500', headerBg: 'bg-amber-50 text-amber-950', focus: 'focus:ring-amber-700' },
  { name: 'purple', border: 'border-purple-300', bg: 'bg-purple-50/80', badge: 'bg-purple-100 text-purple-900', text: 'text-purple-700', headerBorder: 'border-purple-500', headerBg: 'bg-purple-50 text-purple-950', focus: 'focus:ring-purple-700' },
  { name: 'rose', border: 'border-rose-300', bg: 'bg-rose-50/80', badge: 'bg-rose-100 text-rose-900', text: 'text-rose-700', headerBorder: 'border-rose-500', headerBg: 'bg-rose-50 text-rose-950', focus: 'focus:ring-rose-700' },
  { name: 'teal', border: 'border-teal-300', bg: 'bg-teal-50/80', badge: 'bg-teal-100 text-teal-900', text: 'text-teal-700', headerBorder: 'border-teal-500', headerBg: 'bg-teal-50 text-teal-950', focus: 'focus:ring-teal-700' },
  { name: 'orange', border: 'border-orange-300', bg: 'bg-orange-50/80', badge: 'bg-orange-100 text-orange-900', text: 'text-orange-700', headerBorder: 'border-orange-500', headerBg: 'bg-orange-50 text-orange-950', focus: 'focus:ring-orange-700' }
];

export function getCriterionColor(index: number) {
  return CRITERIA_COLORS[index % CRITERIA_COLORS.length];
}

interface TeacherPortalProps {
  teacherName: string;
  courses: Course[];
  students: Student[];
  grades: Record<string, GradeBreakdown>;
  currentYear: string;
  currentSemester: string;
  onSaveGrades: (updatedGrades: Record<string, GradeBreakdown>) => void;
  showNotify: (msg: string, type?: 'success' | 'error' | 'warning' | 'info') => void;
  onUpdateCourse?: (course: Course) => void;
  userRole?: UserRole;
  teachers?: string[];
  churchLogo?: string;
  officialConfig?: OfficialSignaturesConfig;
  announcements?: SchoolAnnouncement[];
  courseExams?: CourseExam[];
  examKeysByExamId?: Record<string, CourseExamAnswerKey>;
  examSubmissions?: ExamSubmission[];
  onExamSaved?: (exam: CourseExam, answerKey?: CourseExamAnswerKey) => void;
  onExamDeleted?: (examId: string) => void;
  onExamKeysLoaded?: (keys: Record<string, CourseExamAnswerKey>) => void;
  onExamSubmissionUpserted?: (sub: ExamSubmission) => void;
  onExamSubmissionDeleted?: (subId: string) => void;
  libraryBooks?: LibraryBook[];
  libraryLoans?: LibraryLoan[];
  onSaveLibraryBook?: (book: LibraryBook) => Promise<void> | void;
  onBatchImportLibraryBooks?: (books: LibraryBook[]) => Promise<void> | void;
  onDeleteLibraryBook?: (bookId: string) => Promise<void> | void;
  onIssueLibraryLoan?: (loan: LibraryLoan, updatedBook: LibraryBook) => Promise<void> | void;
  onReturnLibraryLoan?: (loan: LibraryLoan, updatedBook?: LibraryBook) => Promise<void> | void;
  onDeleteLibraryLoan?: (loanId: string) => Promise<void> | void;
}

export const TeacherPortal: React.FC<TeacherPortalProps> = ({
  teacherName,
  courses,
  students,
  grades,
  currentYear,
  currentSemester,
  onSaveGrades,
  showNotify,
  onUpdateCourse,
  userRole = 'TEACHER',
  teachers = [],
  churchLogo,
  officialConfig,
  announcements = [],
  courseExams = [],
  examKeysByExamId = {},
  examSubmissions = [],
  onExamSaved,
  onExamDeleted,
  onExamKeysLoaded,
  onExamSubmissionUpserted,
  onExamSubmissionDeleted,
  libraryBooks = [],
  libraryLoans = [],
  onSaveLibraryBook,
  onBatchImportLibraryBooks,
  onDeleteLibraryBook,
  onIssueLibraryLoan,
  onReturnLibraryLoan,
  onDeleteLibraryLoan
}) => {
  const { lang, t } = useLanguage();
  const [teacherMode, setTeacherMode] = useState<'gradebook' | 'library'>('gradebook');
  const isElevatedRole = userRole === 'ADMIN' || userRole === 'DEAN' || userRole === 'REGISTRAR';
  const [selectedAcademicYearFilter, setSelectedAcademicYearFilter] = useState<string>('ALL');
  const [selectedSemesterFilter, setSelectedSemesterFilter] = useState<string>('ALL');
  const [selectedTeacherFilter, setSelectedTeacherFilter] = useState<string>('ALL');
  const [showTeacherNotices, setShowTeacherNotices] = useState(true);

  const teacherAnnouncements = useMemo(() => {
    return announcements
      .filter((a) => a.active && (a.targetAudience === 'TEACHERS' || a.targetAudience === 'BOTH'))
      .sort((a, b) => {
        if (Boolean(a.pinned) !== Boolean(b.pinned)) return a.pinned ? -1 : 1;
        return (b.updatedAtMs || b.createdAtMs || 0) - (a.updatedAtMs || a.createdAtMs || 0);
      });
  }, [announcements]);

  const teacherCourses: Course[] = useMemo(() => {
    return isElevatedRole
      ? selectedTeacherFilter === 'ALL'
        ? courses
        : courses.filter((c: Course) => c.teacher === selectedTeacherFilter)
      : courses.filter((c: Course) => c.teacher === teacherName);
  }, [isElevatedRole, selectedTeacherFilter, courses, teacherName]);

  const accessibleCourses: Course[] = useMemo(() => {
    return teacherCourses.filter((c: Course) => {
      const yr = c.academicYear || (c.schedule && c.schedule.includes('2018') ? '2018' : '2019');
      const sem = c.semester || (c.schedule && c.schedule.includes('2ኛ') ? '2' : '1');

      if (selectedAcademicYearFilter !== 'ALL' && yr !== selectedAcademicYearFilter) {
        return false;
      }
      if (selectedSemesterFilter !== 'ALL' && sem !== selectedSemesterFilter) {
        return false;
      }
      return true;
    });
  }, [teacherCourses, selectedAcademicYearFilter, selectedSemesterFilter]);

  const courseHasGradesMap = useMemo(() => {
    const map: Record<string, boolean> = {};
    accessibleCourses.forEach((c) => {
      const yr = c.academicYear || (c.schedule && c.schedule.includes('2018') ? '2018' : '2019') || currentYear || '2019';
      const sem = c.semester || (c.schedule && c.schedule.includes('2ኛ') ? '2' : '1') || currentSemester || '1';
      map[c.id] = students.some((s) => {
        if (!isStudentEnrolledInCourse(s, c)) return false;
        const bd = resolveGradeBreakdown(grades, s.uid, c.id, yr, sem, s.id);
        return (
          (bd.p1 || 0) + (bd.p2 || 0) + (bd.mid || 0) + (bd.final || 0) + (bd.att || 0) > 0 ||
          typeof bd.customTotal === 'number' ||
          Boolean(bd.customLetter) ||
          (bd.scores && Object.values(bd.scores).some((v) => (v || 0) > 0))
        );
      });
    });
    return map;
  }, [accessibleCourses, students, grades, currentYear, currentSemester]);

  const [selectedCourseId, setSelectedCourseId] = useState<string>(
    accessibleCourses[0]?.id || ''
  );
  const [localGrades, setLocalGrades] = useState<Record<string, GradeBreakdown>>({});
  const [autoSaveStatus, setAutoSaveStatus] = useState<'saved' | 'saving' | 'unsaved'>('saved');
  const [lastSavedTime, setLastSavedTime] = useState<string>('');
  const [editRevision, setEditRevision] = useState(0);
  const isDirtyRef = useRef(false);
  const autoSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const localGradesRef = useRef<Record<string, GradeBreakdown>>({});
  const lastSavedGlobalGradesRef = useRef<Record<string, GradeBreakdown> | null>(null);
  const tbodyRef = useRef<HTMLTableSectionElement | null>(null);
  const gradesRef = useRef(grades);
  gradesRef.current = grades;

  // Keep localGradesRef in sync synchronously on commit
  localGradesRef.current = localGrades;

  // Assessment Scheme & Export/Import & Batch Fill Modal States
  const [isSchemeModalOpen, setIsSchemeModalOpen] = useState(false);
  const [isExcelUploadOpen, setIsExcelUploadOpen] = useState(false);
  const [isBatchFillOpen, setIsBatchFillOpen] = useState(false);
  const [batchInitialCriterionId, setBatchInitialCriterionId] = useState<string | undefined>(undefined);
  const [isPdfModalOpen, setIsPdfModalOpen] = useState(false);
  const [pdfAutoDownload, setPdfAutoDownload] = useState(false);
  const [isExamManagerOpen, setIsExamManagerOpen] = useState(false);
  const [isInlineEditorOpen, setIsInlineEditorOpen] = useState(true);
  const [modalViewMode, setModalViewMode] = useState<'horizontal' | 'grid'>('horizontal');
  const [isSavingGrades, setIsSavingGrades] = useState(false);
  const inlineScrollRef = useRef<HTMLDivElement>(null);
  const modalScrollRef = useRef<HTMLDivElement>(null);

  const handleTriggerDirectPdfDownload = () => {
    if (!activeCourse) return;
    setPdfAutoDownload(true);
    setIsPdfModalOpen(true);
    showNotify(
      t(
        `የ${activeCourse.name} ውጤት ሰነድ በፒዲኤፍ (PDF) በቀጥታ በመውረድ ላይ ነው...`,
        `Downloading PDF grade sheet for ${formatCourseTitle(activeCourse.name, lang)}...`
      ),
      'info'
    );
  };

  const handleOpenPdfPreview = () => {
    setPdfAutoDownload(false);
    setIsPdfModalOpen(true);
  };

  const scrollHorizontal = (ref: React.RefObject<HTMLDivElement | null>, direction: 'left' | 'right') => {
    if (ref.current) {
      const amount = direction === 'left' ? -280 : 280;
      ref.current.scrollBy({ left: amount, behavior: 'smooth' });
    }
  };

  useEffect(() => {
    if (accessibleCourses.length > 0) {
      if (!selectedCourseId || !accessibleCourses.some((c: Course) => c.id === selectedCourseId)) {
        setSelectedCourseId(accessibleCourses[0].id);
      }
    } else {
      setSelectedCourseId('');
    }
  }, [accessibleCourses, selectedCourseId]);

  const activeCourse = useMemo(
    () => accessibleCourses.find((c: Course) => c.id === selectedCourseId) || (accessibleCourses.length > 0 ? accessibleCourses[0] : undefined),
    [accessibleCourses, selectedCourseId]
  );
  const activeItems = useMemo(() => getCourseAssessmentItems(activeCourse), [activeCourse]);

  const enrolledStudents = useMemo(
    () =>
      activeCourse
        ? sortStudentsByAmharicName(students.filter((s) => isStudentEnrolledInCourse(s, activeCourse)))
        : [],
    [activeCourse, students]
  );

  const activeCourseExams = useMemo(
    () => (activeCourse ? courseExams.filter((ex) => ex.courseId === activeCourse.id) : []),
    [courseExams, activeCourse]
  );

  const [editingItems, setEditingItems] = useState<AssessmentCriterionItem[]>(() =>
    getCourseAssessmentItems(activeCourse)
  );

  // Sync scheme edit form when active course changes
  useEffect(() => {
    if (activeCourse) {
      setEditingItems(getCourseAssessmentItems(activeCourse));
    }
  }, [activeCourse?.id, activeCourse?.assessmentConfig]);

  /**
   * Core persistence engine: writes immediately to LocalStorage (0ms),
   * updates global React state, and triggers non-blocking background Firestore sync.
   */
  const performSave = React.useCallback(
    (targetGrades?: Record<string, GradeBreakdown>, isManual: boolean = false) => {
      const gradesToSave = targetGrades || localGradesRef.current;
      if (!activeCourse) return;

      if (autoSaveTimerRef.current) {
        clearTimeout(autoSaveTimerRef.current);
        autoSaveTimerRef.current = null;
      }

      if (isManual) {
        setAutoSaveStatus('saving');
        setIsSavingGrades(true);
      }

      try {
        const targetYear = activeCourse.academicYear || currentYear;
        const targetSem =
          activeCourse.semester || (activeCourse.schedule && activeCourse.schedule.includes('2ኛ') ? '2' : '1');

        const updatedGlobal: Record<string, GradeBreakdown> = { ...gradesRef.current };
        enrolledStudents.forEach((s) => {
          const breakdown = gradesToSave[s.uid];
          if (breakdown) {
            const keyByUid = getGradeKey(s.uid, activeCourse.id, targetYear, targetSem);
            const keyById = getGradeKey(s.id, activeCourse.id, targetYear, targetSem);
            const directKey = `${s.uid}_${activeCourse.id}`;
            const directKeyById = s.id ? `${s.id}_${activeCourse.id}` : '';

            updatedGlobal[keyByUid] = breakdown;
            updatedGlobal[keyById] = breakdown;
            updatedGlobal[directKey] = breakdown;
            if (directKeyById) {
              updatedGlobal[directKeyById] = breakdown;
            }
          }
        });

        // Update parent state cleanly without re-triggering self-hydration loop
        lastSavedGlobalGradesRef.current = updatedGlobal;
        onSaveGrades(updatedGlobal);

        const persistBackground = () => {
          if (userRole !== 'ADMIN' && userRole !== 'DEAN') {
            try {
              localStorage.setItem('bk_grades', JSON.stringify(updatedGlobal));
            } catch (_) {}
            syncGradesToFirestore(updatedGlobal).catch((e) => {
              console.warn('Background sync note:', e);
            });
          } else if (isManual) {
            try {
              localStorage.setItem('bk_grades', JSON.stringify(updatedGlobal));
            } catch (_) {}
            syncGradesToFirestore(updatedGlobal).catch((e) => {
              console.warn('Manual sync note:', e);
            });
          }
        };

        if (isManual) {
          persistBackground();
        } else if (typeof window !== 'undefined' && 'requestIdleCallback' in window) {
          (window as any).requestIdleCallback(persistBackground, { timeout: 600 });
        } else {
          setTimeout(persistBackground, 60);
        }

        isDirtyRef.current = false;
        setAutoSaveStatus('saved');
        const now = new Date();
        const timeStr = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}:${String(now.getSeconds()).padStart(2, '0')}`;
        setLastSavedTime(timeStr);

        if (isManual) {
          showNotify(t('የሁሉም ተማሪዎች ውጤት በስኬት ተመዝግቧል!', 'All student grades saved successfully!'), 'success');
        }
      } catch (err: any) {
        console.error('Save error:', err);
        if (isManual) {
          showNotify(
            t(
              `ውጤት ሲመዘገብ ስህተት ገጥሟል: ${err?.message || 'እባክዎ እንደገና ይሞክሩ'}`,
              `Error saving grades: ${err?.message || 'Please try again'}`
            ),
            'error'
          );
        }
      } finally {
        if (isManual) setIsSavingGrades(false);
      }
    },
    [activeCourse, currentYear, enrolledStudents, onSaveGrades, showNotify, t, userRole]
  );

  // Schedule debounced auto-save safely outside React state updaters whenever editRevision increments
  useEffect(() => {
    if (editRevision === 0 || !isDirtyRef.current) return;
    setAutoSaveStatus('unsaved');

    if (autoSaveTimerRef.current) {
      clearTimeout(autoSaveTimerRef.current);
    }

    autoSaveTimerRef.current = setTimeout(() => {
      autoSaveTimerRef.current = null;
      if (isDirtyRef.current) {
        performSave(localGradesRef.current, false);
      }
    }, 1800);

    return () => {
      if (autoSaveTimerRef.current) {
        clearTimeout(autoSaveTimerRef.current);
        autoSaveTimerRef.current = null;
      }
    };
  }, [editRevision, performSave]);

  /**
   * Change course without losing any pending edits
   */
  const handleSelectCourse = (newCourseId: string) => {
    if (isDirtyRef.current && activeCourse) {
      performSave(localGradesRef.current, false);
    }
    setSelectedCourseId(newCourseId);
  };

  // Sync initial local grades for this course & semester (skip echo from own save)
  useEffect(() => {
    if (isDirtyRef.current || grades === lastSavedGlobalGradesRef.current) return;

    const course = courses.find((c) => c.id === selectedCourseId);
    if (!course) return;

    const targetYear = course.academicYear || currentYear;
    const targetSem = course.semester || (course.schedule && course.schedule.includes('2ኛ') ? '2' : '1');

    const enrolled = students.filter((s) => isStudentEnrolledInCourse(s, course));
    const initial: Record<string, GradeBreakdown> = {};

    enrolled.forEach((s) => {
      const existing = resolveGradeBreakdown(grades, s.uid, course.id, targetYear, targetSem, s.id);
      initial[s.uid] = { ...existing };
    });

    setLocalGrades(initial);
    localGradesRef.current = initial;
  }, [selectedCourseId, courses, students, grades, currentYear, selectedSemesterFilter, currentSemester]);

  // Flush on unmount if pending changes exist
  useEffect(() => {
    return () => {
      if (autoSaveTimerRef.current) {
        clearTimeout(autoSaveTimerRef.current);
      }
      if (isDirtyRef.current) {
        performSave(localGradesRef.current, false);
      }
    };
  }, [performSave]);


  // Excel-like Keyboard Navigation (Arrow Keys / Enter / Tab) for score input grid
  const activeItemsLengthRef = useRef(activeItems.length);
  activeItemsLengthRef.current = activeItems.length;
  const enrolledCountRef = useRef(enrolledStudents.length);
  enrolledCountRef.current = enrolledStudents.length;

  const handleCellKeyDown = React.useCallback(
    (e: React.KeyboardEvent<HTMLElement>, r: number, c: number) => {
      const maxRows = enrolledCountRef.current;
      const maxCols = activeItemsLengthRef.current + 3;

      let nextR = r;
      let nextC = c;

      if (e.key === 'ArrowDown' || e.key === 'Enter') {
        e.preventDefault();
        nextR = Math.min(maxRows - 1, r + 1);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        nextR = Math.max(0, r - 1);
      } else if (e.key === 'ArrowRight') {
        const input = e.currentTarget as HTMLInputElement;
        if (
          input.tagName === 'SELECT' ||
          input.selectionStart === null ||
          input.selectionStart === input.value.length
        ) {
          e.preventDefault();
          nextC = Math.min(maxCols - 1, c + 1);
        }
      } else if (e.key === 'ArrowLeft') {
        const input = e.currentTarget as HTMLInputElement;
        if (
          input.tagName === 'SELECT' ||
          input.selectionStart === null ||
          input.selectionStart === 0
        ) {
          e.preventDefault();
          nextC = Math.max(0, c - 1);
        }
      } else {
        return;
      }

      if (nextR === r && nextC === c) return;

      const rowEl = tbodyRef.current?.rows[nextR];
      const target = rowEl
        ? rowEl.querySelector<HTMLElement>(`[data-cell-c="${nextC}"]`)
        : document.querySelector<HTMLElement>(`[data-cell-r="${nextR}"][data-cell-c="${nextC}"]`);
      if (target) {
        target.focus();
        if (target instanceof HTMLInputElement) {
          target.select();
        }
      }
    },
    []
  );

  // Add new criterion (መመዘኛ ጨምር)
  const handleAddCriterion = (customLabel?: string, customMax?: number) => {
    if (editingItems.length >= 10) {
      showNotify(t('ከ 10 መመዘኛ በላይ ማከል አይቻልም!', 'Cannot add more than 10 assessment criteria!'), 'warning');
      return;
    }
    const nextNum = editingItems.length + 1;
    const newItem: AssessmentCriterionItem = {
      id: 'crit_' + Date.now().toString(36) + '_' + Math.random().toString(36).substring(2, 5),
      label: customLabel || `መመዘኛ ${nextNum}`,
      max: typeof customMax === 'number' ? customMax : 10
    };
    setEditingItems((prev) => [...prev, newItem]);
    showNotify(
      t(
        `አዲስ መመዘኛ (${newItem.label}) ተጨምሯል!`,
        `Added new criterion (${formatCriterionLabel(newItem.label, lang)})!`
      ),
      'info'
    );
  };

  // Remove/decrease criterion (መመዘኛ ቀንስ/አጥፋ)
  const handleRemoveCriterion = (index: number) => {
    if (editingItems.length <= 1) {
      showNotify(t('ቢያንስ 1 የውጤት መመዘኛ መኖር አለበት!', 'At least 1 assessment criterion is required!'), 'warning');
      return;
    }
    const removed = editingItems[index];
    setEditingItems((prev) => prev.filter((_, i) => i !== index));
    showNotify(
      t(
        `መመዘኛ '${removed?.label}' ተቀንሷል!`,
        `Criterion '${formatCriterionLabel(removed?.label, lang)}' removed!`
      ),
      'info'
    );
  };

  // Quick remove last criterion (የመጨረሻውን መመዘኛ ቀንስ)
  const handleRemoveLastCriterion = () => {
    if (editingItems.length <= 1) {
      showNotify(t('ቢያንስ 1 የውጤት መመዘኛ መኖር አለበት!', 'At least 1 assessment criterion is required!'), 'warning');
      return;
    }
    const last = editingItems[editingItems.length - 1];
    setEditingItems((prev) => prev.slice(0, -1));
    showNotify(
      t(
        `የመጨረሻው መመዘኛ '${last.label}' ተቀንሷል!`,
        `Last criterion '${formatCriterionLabel(last.label, lang)}' removed!`
      ),
      'info'
    );
  };

  // Step criterion weight by delta (+5, -5)
  const handleStepCriterionWeight = (index: number, delta: number) => {
    setEditingItems((prev) =>
      prev.map((item, i) => {
        if (i !== index) return item;
        const current = Number(item.max) || 0;
        const next = Math.max(0, Math.min(100, current + delta));
        return { ...item, max: next };
      })
    );
  };

  // Direct remove criterion from main table
  const handleDirectRemoveCriterionFromTable = (criterionId: string, label: string) => {
    if (!activeCourse) return;
    if (activeItems.length <= 1) {
      showNotify(t('ቢያንስ 1 የውጤት መመዘኛ መኖር አለበት!', 'At least 1 assessment criterion is required!'), 'warning');
      return;
    }
    if (
      window.confirm(
        t(
          `እርግጠኛ ነዎት? '${label}' የሚለውን መመዘኛ መቀነስ/ማጥፋት ይፈልጋሉ?`,
          `Are you sure you want to remove criterion '${formatCriterionLabel(label, lang)}'?`
        )
      )
    ) {
      const remaining = activeItems.filter((it) => it.id !== criterionId);
      const updatedCourse: Course = {
        ...activeCourse,
        assessmentConfig: {
          items: remaining,
          p1Label: remaining[0]?.label || 'ክፍል 1',
          p1Max: remaining[0]?.max || 20,
          p2Label: remaining[1]?.label || 'ክፍል 2',
          p2Max: remaining[1]?.max || 20,
          midLabel: remaining[2]?.label || 'ሚድ',
          midMax: remaining[2]?.max || 30,
          finalLabel: remaining[3]?.label || 'ፋይናል',
          finalMax: remaining[3]?.max || 20,
          attLabel: remaining[4]?.label || 'ተሳትፎ',
          attMax: remaining[4]?.max || 10
        }
      };
      if (onUpdateCourse) {
        onUpdateCourse(updatedCourse);
      }
      showNotify(
        t(
          `'${label}' የሚለው መመዘኛ ተቀንሷል!`,
          `Criterion '${formatCriterionLabel(label, lang)}' removed!`
        ),
        'info'
      );
    }
  };

  // Update criterion label or max percentage
  const handleCriterionItemChange = (index: number, field: 'label' | 'max', val: string | number) => {
    setEditingItems((prev) =>
      prev.map((item, i) => {
        if (i !== index) return item;
        if (field === 'max') {
          const num = Math.max(0, Math.min(100, typeof val === 'string' ? parseFloat(val) || 0 : val));
          return { ...item, max: num };
        }
        return { ...item, label: String(val) };
      })
    );
  };

  // Apply quick criteria presets
  const handleApplyPreset = (presetName: '2' | '3' | '4' | '5' | '6') => {
    if (presetName === '2') {
      setEditingItems([
        { id: 'crit_1', label: 'ሚድ ፈተና', max: 40 },
        { id: 'crit_2', label: 'ፋይናል ፈተና', max: 60 }
      ]);
    } else if (presetName === '3') {
      setEditingItems([
        { id: 'crit_1', label: 'አሳይመንት', max: 30 },
        { id: 'crit_2', label: 'ሚድ ፈተና', max: 30 },
        { id: 'crit_3', label: 'ፋይናል ፈተና', max: 40 }
      ]);
    } else if (presetName === '4') {
      setEditingItems([
        { id: 'crit_1', label: 'ክፍል 1', max: 20 },
        { id: 'crit_2', label: 'ክፍል 2', max: 20 },
        { id: 'crit_3', label: 'ሚድ ፈተና', max: 30 },
        { id: 'crit_4', label: 'ፋይናል ፈተና', max: 30 }
      ]);
    } else if (presetName === '5') {
      setEditingItems([
        { id: 'p1', label: 'ክፍል 1', max: 20 },
        { id: 'p2', label: 'ክፍል 2', max: 20 },
        { id: 'mid', label: 'ሚድ', max: 30 },
        { id: 'final', label: 'ፋይናል', max: 20 },
        { id: 'att', label: 'ተሳትፎ', max: 10 }
      ]);
    } else if (presetName === '6') {
      setEditingItems([
        { id: 'crit_1', label: 'አሳይመንት 1', max: 15 },
        { id: 'crit_2', label: 'አሳይመንት 2', max: 15 },
        { id: 'crit_3', label: 'የቡድን ስራ', max: 10 },
        { id: 'crit_4', label: 'ሚድ ፈተና', max: 25 },
        { id: 'crit_5', label: 'ፋይናል ፈተና', max: 25 },
        { id: 'crit_6', label: 'ተሳትፎ', max: 10 }
      ]);
    }
  };

  // Auto-balance criteria weights to 100%
  const handleAutoBalance = () => {
    const currentTotal = editingItems.reduce((acc, it) => acc + (Number(it.max) || 0), 0);
    if (currentTotal === 100) {
      showNotify(t('መቶኛው አስቀድሞ 100% ነው!', 'Total weight is already 100%!'), 'info');
      return;
    }
    const diff = 100 - currentTotal;
    const lastIndex = editingItems.length - 1;
    const lastItem = editingItems[lastIndex];
    if (lastItem && lastItem.max + diff >= 1) {
      setEditingItems((prev) =>
        prev.map((it, i) => (i === lastIndex ? { ...it, max: it.max + diff } : it))
      );
      showNotify(
        t(
          `የመጨረሻው መመዘኛ (${lastItem.label}) ተስተካክሎ ድምሩ 100% ሆኗል!`,
          `Adjusted last criterion (${formatCriterionLabel(lastItem.label, lang)}) so total equals 100%!`
        ),
        'success'
      );
    } else {
      const factor = 100 / (currentTotal || 1);
      let running = 0;
      setEditingItems((prev) =>
        prev.map((it, i) => {
          if (i === prev.length - 1) {
            return { ...it, max: Math.max(1, 100 - running) };
          }
          const m = Math.max(1, Math.round(it.max * factor));
          running += m;
          return { ...it, max: m };
        })
      );
      showNotify(
        t('መቶኛዎቹ በሙሉ ተስተካክለው ድምሩ 100% ሆኗል!', 'All criterion weights balanced to 100%!'),
        'success'
      );
    }
  };

  // Save customized assessment criteria & weights
  const handleSaveEditingScheme = () => {
    if (!activeCourse) return;

    const totalWeight = editingItems.reduce((sum, item) => sum + (Number(item.max) || 0), 0);

    const updatedCourse: Course = {
      ...activeCourse,
      assessmentConfig: {
        items: editingItems.map((it) => ({
          id: it.id,
          label: it.label.trim() || 'መመዘኛ',
          max: Number(it.max) || 10
        })),
        p1Label: editingItems[0]?.label || 'ክፍል 1',
        p1Max: editingItems[0]?.max || 20,
        p2Label: editingItems[1]?.label || 'ክፍል 2',
        p2Max: editingItems[1]?.max || 20,
        midLabel: editingItems[2]?.label || 'ሚድ',
        midMax: editingItems[2]?.max || 30,
        finalLabel: editingItems[3]?.label || 'ፋይናል',
        finalMax: editingItems[3]?.max || 20,
        attLabel: editingItems[4]?.label || 'ተሳትፎ',
        attMax: editingItems[4]?.max || 10
      }
    };

    if (onUpdateCourse) {
      onUpdateCourse(updatedCourse);
    }

    setIsSchemeModalOpen(false);
    showNotify(
      t(
        `የኮርሱ የውጤት መመዘኛዎችና መቶኛዎች በስኬት ተስተካክለዋል! (${editingItems.length} መመዘኛዎች፣ ጠቅላላ መቶኛ፡ ${totalWeight}%)`,
        `Course assessment criteria updated! (${editingItems.length} criteria, total weight: ${totalWeight}%)`
      ),
      'success'
    );
  };

  const handleSaveScheme = (e: React.FormEvent) => {
    e.preventDefault();
    handleSaveEditingScheme();
  };

  const handleResetSchemeToDefault = () => {
    setEditingItems(DEFAULT_ASSESSMENT_ITEMS.map((item) => ({ ...item })));
  };

  // Export grades to Excel (.xlsx)
  const handleExportExcel = () => {
    if (!activeCourse) return;
    exportCourseGradesToExcel(activeCourse, students, localGrades, currentYear, currentSemester);
    showNotify(
      t(
        `የ${activeCourse.name} ውጤት ኤክሴል ሰነድ (.xlsx) በስኬት ወርዷል!`,
        `Excel sheet (.xlsx) for ${formatCourseTitle(activeCourse.name, lang)} downloaded!`
      ),
      'success'
    );
  };

  // Download pre-filled template
  const handleDownloadTemplate = () => {
    if (!activeCourse) return;
    downloadCourseGradeTemplateExcel(activeCourse, students);
    showNotify(
      t(
        `የ${activeCourse.name} የውጤት ማስገቢያ ኤክሴል አብነት ወርዷል!`,
        `Excel template for ${formatCourseTitle(activeCourse.name, lang)} downloaded!`
      ),
      'success'
    );
  };

  // Apply imported scores from ExcelUploadModal with INSTANT PERSISTENCE to database & state
  const handleApplyImportedScores = (
    scoresByUid: Record<string, Record<string, number>>,
    meta?: ExcelApplyMeta
  ) => {
    if (!activeCourse) return;
    const targetYear = activeCourse.academicYear || currentYear;
    const targetSem = activeCourse.semester || (activeCourse.schedule && activeCourse.schedule.includes('2ኛ') ? '2' : '1');

    // Sync detected Excel assessment columns directly into course configuration if requested
    if (
      meta?.applyDetectedCriteriaToCourse &&
      meta.detectedCriteria &&
      meta.detectedCriteria.length > 0 &&
      onUpdateCourse
    ) {
      const nextItems = meta.detectedCriteria.map((it) => ({
        id: it.id,
        label: it.label.trim() || 'መመዘኛ',
        max: Number(it.max) || 10
      }));
      const updatedCourse: Course = {
        ...activeCourse,
        assessmentConfig: {
          items: nextItems,
          p1Label: nextItems[0]?.label || 'ክፍል 1',
          p1Max: nextItems[0]?.max || 20,
          p2Label: nextItems[1]?.label || 'ክፍል 2',
          p2Max: nextItems[1]?.max || 20,
          midLabel: nextItems[2]?.label || 'ሚድ',
          midMax: nextItems[2]?.max || 30,
          finalLabel: nextItems[3]?.label || 'ፋይናል',
          finalMax: nextItems[3]?.max || 20,
          attLabel: nextItems[4]?.label || 'ተሳትፎ',
          attMax: nextItems[4]?.max || 10
        }
      };
      onUpdateCourse(updatedCourse);
    }

    const updatedLocal = { ...localGrades };
    const updatedGlobal = { ...grades };

    Object.entries(scoresByUid).forEach(([uid, newScores]) => {
      const studentObj = students.find((s) => s.uid === uid || s.id === uid);
      const studentId = studentObj?.id || uid;

      const current = updatedLocal[uid] || resolveGradeBreakdown(grades, uid, activeCourse.id, targetYear, targetSem, studentId);
      const currentScores = current.scores ? { ...current.scores } : {};
      Object.entries(newScores).forEach(([itemId, scoreVal]) => {
        currentScores[itemId] = scoreVal;
      });

      const updatedBreakdown: GradeBreakdown = {
        ...current,
        scores: currentScores,
        p1: currentScores['p1'] ?? currentScores['crit_1'] ?? current.p1,
        p2: currentScores['p2'] ?? currentScores['crit_2'] ?? current.p2,
        mid: currentScores['mid'] ?? currentScores['crit_3'] ?? current.mid,
        final: currentScores['final'] ?? currentScores['crit_4'] ?? current.final,
        att: currentScores['att'] ?? currentScores['crit_5'] ?? current.att
      };

      if (meta?.customTotalsByUid && meta.customTotalsByUid[uid] !== undefined) {
        updatedBreakdown.customTotal = meta.customTotalsByUid[uid];
      } else {
        delete updatedBreakdown.customTotal;
      }

      if (meta?.customLettersByUid && meta.customLettersByUid[uid]) {
        updatedBreakdown.customLetter = meta.customLettersByUid[uid];
      } else {
        delete updatedBreakdown.customLetter;
      }

      updatedLocal[uid] = updatedBreakdown;

      // Persist across canonical and fallback keys so student portal and transcripts immediately show it
      const keyByUid = getGradeKey(uid, activeCourse.id, targetYear, targetSem);
      const keyById = getGradeKey(studentId, activeCourse.id, targetYear, targetSem);
      const directKey = `${uid}_${activeCourse.id}`;
      const defaultYearKey = getGradeKey(uid, activeCourse.id, currentYear, currentSemester);

      updatedGlobal[keyByUid] = updatedBreakdown;
      updatedGlobal[keyById] = updatedBreakdown;
      updatedGlobal[directKey] = updatedBreakdown;
      updatedGlobal[defaultYearKey] = updatedBreakdown;
    });

    lastSavedGlobalGradesRef.current = updatedGlobal;
    isDirtyRef.current = false;
    setAutoSaveStatus('saved');
    setLocalGrades(updatedLocal);
    localGradesRef.current = updatedLocal;
    onSaveGrades(updatedGlobal);
    try {
      localStorage.setItem('bk_grades', JSON.stringify(updatedGlobal));
    } catch (_) {}
    syncGradesToFirestore(updatedGlobal).catch((e) => {
      console.warn('Excel import sync note:', e);
    });

    showNotify(
      t(
        `የ${Object.keys(scoresByUid).length} ተማሪዎች ውጤት ወዲያውኑ በስኬት በሲስተሙ ተመዝግቧል!`,
        `Grades for ${Object.keys(scoresByUid).length} students imported and saved immediately!`
      ),
      'success'
    );
  };

  // Apply batch fill scores with instant persistence
  const handleApplyBatchScores = (updatedLocal: Record<string, GradeBreakdown>, summaryMsg: string) => {
    if (!activeCourse) return;
    const targetYear = activeCourse.academicYear || currentYear;
    const targetSem = activeCourse.semester || (activeCourse.schedule && activeCourse.schedule.includes('2ኛ') ? '2' : '1');

    setLocalGrades(updatedLocal);

    // Sync to global grades state & persistence
    const updatedGlobal = { ...grades };
    enrolledStudents.forEach((s) => {
      const breakdown = updatedLocal[s.uid];
      if (breakdown) {
        const keyByUid = getGradeKey(s.uid, activeCourse.id, targetYear, targetSem);
        const keyById = getGradeKey(s.id, activeCourse.id, targetYear, targetSem);
        const directKey = `${s.uid}_${activeCourse.id}`;
        const defaultYearKey = getGradeKey(s.uid, activeCourse.id, currentYear, currentSemester);

        updatedGlobal[keyByUid] = breakdown;
        updatedGlobal[keyById] = breakdown;
        updatedGlobal[directKey] = breakdown;
        updatedGlobal[defaultYearKey] = breakdown;
      }
    });

    onSaveGrades(updatedGlobal);
    try {
      localStorage.setItem('bk_grades', JSON.stringify(updatedGlobal));
    } catch (_) {}

    showNotify(summaryMsg, 'success');
  };

  // Handle changing numeric criterion for a student (stable useCallback -> only changed row re-renders)
  const activeItemsRef = useRef(activeItems);
  activeItemsRef.current = activeItems;

  const handleCriterionScoreChange = React.useCallback(
    (
      studentUid: string,
      itemId: string,
      val: string,
      maxVal: number,
      itemIndex: number
    ) => {
      const clean = val.trim();
      const parsed = clean === '' ? 0 : Math.min(maxVal, Math.max(0, parseFloat(clean) || 0));

      isDirtyRef.current = true;
      setLocalGrades((prev) => {
        const current = prev[studentUid] || { p1: 0, p2: 0, mid: 0, final: 0, att: 0 };
        const currentScores = current.scores ? { ...current.scores } : {};

        activeItemsRef.current.forEach((it, idx) => {
          if (currentScores[it.id] === undefined) {
            currentScores[it.id] = getCriterionScore(current, it.id, idx);
          }
        });

        currentScores[itemId] = parsed;

        const updatedItem: GradeBreakdown = {
          ...current,
          scores: currentScores,
          ...(itemId === 'p1' || itemIndex === 0 ? { p1: parsed } : {}),
          ...(itemId === 'p2' || itemIndex === 1 ? { p2: parsed } : {}),
          ...(itemId === 'mid' || itemIndex === 2 ? { mid: parsed } : {}),
          ...(itemId === 'final' || itemIndex === 3 ? { final: parsed } : {}),
          ...(itemId === 'att' || itemIndex === 4 ? { att: parsed } : {})
        };

        return {
          ...prev,
          [studentUid]: updatedItem
        };
      });
      setEditRevision((r) => r + 1);
    },
    []
  );

  // Handle direct edit of Total (ድምር 100%)
  const handleCustomTotalChange = React.useCallback((studentUid: string, val: string) => {
    const clean = val.trim();
    isDirtyRef.current = true;
    setLocalGrades((prev) => {
      const current = prev[studentUid] || { p1: 0, p2: 0, mid: 0, final: 0, att: 0 };
      let updatedItem: GradeBreakdown;
      if (clean === '') {
        const copy = { ...current };
        delete copy.customTotal;
        updatedItem = copy;
      } else {
        const num = Math.min(100, Math.max(0, parseFloat(clean) || 0));
        updatedItem = {
          ...current,
          customTotal: num
        };
      }

      return {
        ...prev,
        [studentUid]: updatedItem
      };
    });
    setEditRevision((r) => r + 1);
  }, []);

  // Handle direct edit/override of Letter Grade (ፊደል ደረጃ)
  const handleCustomLetterChange = React.useCallback((studentUid: string, letter: string) => {
    isDirtyRef.current = true;
    setLocalGrades((prev) => {
      const current = prev[studentUid] || { p1: 0, p2: 0, mid: 0, final: 0, att: 0 };
      let updatedItem: GradeBreakdown;
      if (!letter) {
        const copy = { ...current };
        delete copy.customLetter;
        updatedItem = copy;
      } else {
        const matched = OFFICIAL_GRADING_SCALE.find((g) => g.letter === letter);
        updatedItem = {
          ...current,
          customLetter: letter,
          customDesc: current.customDesc ?? matched?.desc
        };
      }

      return {
        ...prev,
        [studentUid]: updatedItem
      };
    });
    setEditRevision((r) => r + 1);
  }, []);

  // Handle direct edit of Description / Meaning (ትርጉም)
  const handleCustomDescChange = React.useCallback((studentUid: string, desc: string) => {
    isDirtyRef.current = true;
    setLocalGrades((prev) => {
      const current = prev[studentUid] || { p1: 0, p2: 0, mid: 0, final: 0, att: 0 };
      return {
        ...prev,
        [studentUid]: {
          ...current,
          customDesc: desc
        }
      };
    });
    setEditRevision((r) => r + 1);
  }, []);


  // Clear all course grades to blank
  const handleClearCourse = () => {
    if (
      !window.confirm(
        t(
          'እርግጠኛ ነዎት? የዚህ ኮርስ ውጤቶች በሙሉ ባዶ (0) ይሆናሉ?',
          'Are you sure? All grades for this course will be cleared to zero (0)?'
        )
      )
    )
      return;
    const targetYear = activeCourse?.academicYear || currentYear;
    const targetSem = activeCourse?.semester || (activeCourse?.schedule && activeCourse.schedule.includes('2ኛ') ? '2' : '1');

    const cleared: Record<string, GradeBreakdown> = {};
    enrolledStudents.forEach((s) => {
      cleared[s.uid] = { p1: 0, p2: 0, mid: 0, final: 0, att: 0 };
    });
    setLocalGrades(cleared);

    if (activeCourse) {
      const updated = { ...grades };
      enrolledStudents.forEach((s) => {
        const key = getGradeKey(s.uid, activeCourse.id, targetYear, targetSem);
        const keyId = getGradeKey(s.id, activeCourse.id, targetYear, targetSem);
        const directKey = `${s.uid}_${activeCourse.id}`;
        updated[key] = { p1: 0, p2: 0, mid: 0, final: 0, att: 0 };
        updated[keyId] = { p1: 0, p2: 0, mid: 0, final: 0, att: 0 };
        updated[directKey] = { p1: 0, p2: 0, mid: 0, final: 0, att: 0 };
      });
      onSaveGrades(updated);
      try {
        localStorage.setItem('bk_grades', JSON.stringify(updated));
      } catch (_) {}
    }
    showNotify(t('የኮርሱ ውጤቶች በሙሉ ባዶ ሆነዋል!', 'All course grades have been cleared!'), 'info');
  };

  // Manual save trigger (ውጤቶችን መዝግብ)
  const handleSaveAll = () => {
    performSave(localGradesRef.current, true);
  };

  // Memoized class statistics
  const { gradedCount, classAverage } = useMemo(() => {
    let totalScoreSum = 0;
    let count = 0;
    enrolledStudents.forEach((s) => {
      const g = localGrades[s.uid];
      const eff = getEffectiveGradeValues(g, activeItems);
      if (eff.hasAny) {
        totalScoreSum += eff.total;
        count++;
      }
    });
    return {
      gradedCount: count,
      classAverage: count > 0 ? (totalScoreSum / count).toFixed(1) : '0.0'
    };
  }, [enrolledStudents, localGrades, activeItems]);

  const totalSchemeWeight = editingItems.reduce((acc, it) => acc + (Number(it.max) || 0), 0);
  const totalActiveWeight = activeItems.reduce((acc, it) => acc + (Number(it.max) || 0), 0);

  return (
    <div className="space-y-6 no-print">
      {/* Top Mode Switcher: Gradebook vs Bible School Library */}
      <div className="flex flex-wrap items-center justify-between gap-2 bg-white px-3 py-2 rounded-2xl border border-slate-200/80 shadow-xs">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setTeacherMode('gradebook')}
            className={`min-h-[40px] px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-2 transition-all cursor-pointer ${
              teacherMode === 'gradebook'
                ? 'bg-emerald-800 text-white shadow-xs'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <GraduationCap className="w-4 h-4 shrink-0" />
            <span>{t('ውጤትና ፈተና መቆጣጠሪያ', 'Gradebook & Exams')}</span>
          </button>
          <button
            type="button"
            onClick={() => setTeacherMode('library')}
            className={`min-h-[40px] px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-2 transition-all cursor-pointer ${
              teacherMode === 'library'
                ? 'bg-amber-700 text-white shadow-xs'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <Library className="w-4 h-4 shrink-0" />
            <span>{t('የትምህርት ቤቱ ላይብረሪ', 'Bible School Library')} ({libraryBooks.length})</span>
          </button>
        </div>
        <span className="text-[11px] font-semibold text-slate-500 px-2 hidden sm:inline">
          {t('በመምህራንና ተማሪዎች መጽሐፍት ማውጫ ካታሎግ', 'Seminary Library Catalog & Digital Books')}
        </span>
      </div>

      {teacherMode === 'library' ? (
        <LibraryManager
          books={libraryBooks}
          loans={libraryLoans}
          students={students}
          teachers={teachers}
          canManageLibrary={Boolean(isElevatedRole)}
          currentUserName={teacherName}
          currentBorrowerId={teacherName}
          onSaveBook={onSaveLibraryBook || (() => {})}
          onBatchImportBooks={onBatchImportLibraryBooks || (() => {})}
          onDeleteBook={onDeleteLibraryBook || (() => {})}
          onIssueLoan={onIssueLibraryLoan || (() => {})}
          onReturnLoan={onReturnLibraryLoan || (() => {})}
          onDeleteLoan={onDeleteLibraryLoan || (() => {})}
          showNotify={showNotify}
        />
      ) : (
        <>
      {/* Top Banner */}
      <div className="bg-white p-4 sm:p-6 rounded-3xl shadow-sm border border-slate-200/80 flex flex-col xl:flex-row justify-between items-start xl:items-center gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-lg sm:text-2xl font-bold text-slate-800 flex items-center gap-2">
              <GraduationCap className="w-6 h-6 sm:w-7 sm:h-7 text-emerald-800 shrink-0" />
              <span>{t('የመምህራን ውጤት መሙያ ገጽ', 'Instructor Gradebook & Assessment Portal')}</span>
            </h2>
            {isElevatedRole && (
              <span className="text-[11px] sm:text-xs bg-amber-100 text-amber-950 border border-amber-300 px-2.5 py-1 rounded-full font-bold flex items-center gap-1 shadow-2xs">
                <Shield className="w-3.5 h-3.5 text-amber-700" />
                <span>
                  {userRole === 'ADMIN'
                    ? t('የአድሚን ጠቅላይ ቁጥጥር', 'Super Admin Access')
                    : userRole === 'DEAN'
                    ? t('የዋና ዲን ይፋዊ ቁጥጥር', 'Dean Access')
                    : t('የሬጅስትራር ይፋዊ ቁጥጥር', 'Registrar Access')}
                </span>
              </span>
            )}
          </div>
          <p className="text-xs sm:text-sm text-slate-500 mt-1">
            {t(
              `የትምህርት ዘመን ${currentYear} ዓ.ም (${currentSemester}ኛ ሴሚስተር - እንደ ኢትዮጵያ ዘመን አቆጣጠር)`,
              `Academic Year ${formatCalendarYear(currentYear, lang)} (${formatSemester(currentSemester, lang)} - Ethiopian Calendar)`
            )}{' '}
            {isElevatedRole && t('— ሁሉንም መምህራንና ኮርሶች ማስተዳደር ይችላሉ', '— Manage all instructors & courses')}
          </p>
        </div>

        {/* Teacher & Course selection dropdowns */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:flex lg:flex-wrap items-center gap-2.5 w-full xl:w-auto">
          {/* Teacher selector for Admin/Dean/Registrar */}
          {isElevatedRole && (
            <div className="flex items-center gap-1.5 bg-slate-50 border border-slate-300 rounded-2xl px-3 py-2 text-xs shadow-2xs min-h-[42px]">
              <UserCheck className="w-4 h-4 text-emerald-700 shrink-0" />
              <label className="font-bold text-slate-700 shrink-0">{t('መምህር:', 'Instructor:')}</label>
              <select
                value={selectedTeacherFilter}
                onChange={(e) => setSelectedTeacherFilter(e.target.value)}
                className="font-bold bg-transparent text-slate-900 focus:outline-none cursor-pointer w-full min-w-0"
              >
                <option value="ALL">{t(`ሁሉም መምህራን (${courses.length} ኮርሶች)`, `All Instructors (${courses.length} courses)`)}</option>
                {teachers.map((tName) => (
                  <option key={tName} value={tName}>
                    {formatTeacherDisplay(tName, lang)}
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Academic Year selection dropdown */}
          <div className="flex items-center gap-1.5 bg-blue-50 border border-blue-300 rounded-2xl px-3 py-2 text-xs shadow-2xs min-h-[42px]">
            <Calendar className="w-4 h-4 text-blue-700 shrink-0" />
            <label className="font-bold text-blue-950 shrink-0">{t('ዘመን:', 'Year:')}</label>
            <select
              value={selectedAcademicYearFilter}
              onChange={(e) => setSelectedAcademicYearFilter(e.target.value)}
              className="font-bold bg-transparent text-blue-950 focus:outline-none cursor-pointer w-full min-w-0"
            >
              <option value="ALL">{t('ሁሉም ዓ/ም', 'All Years')}</option>
              <option value="2018">{t('2018 ዓ/ም (የድፕሎማ ተመራቂዎች)', '2018 E.C. (Diploma Graduates)')}</option>
              <option value="2019">{t('2019 ዓ/ም', '2019 E.C.')}</option>
              {Array.from(
                new Set([
                  currentYear,
                  ...courses.map((c) => c.academicYear).filter((y): y is string => Boolean(y))
                ])
              )
                .filter((y) => y && y !== '2018' && y !== '2019')
                .sort()
                .map((y) => (
                  <option key={y} value={y}>
                    {formatCalendarYear(y, lang)}
                  </option>
                ))}
            </select>
          </div>

          {/* Semester selection dropdown */}
          <div className="flex items-center gap-1.5 bg-amber-50 border border-amber-300 rounded-2xl px-3 py-2 text-xs shadow-2xs min-h-[42px]">
            <Calendar className="w-4 h-4 text-amber-700 shrink-0" />
            <label className="font-bold text-amber-950 shrink-0">{t('ሴሚስተር:', 'Semester:')}</label>
            <select
              value={selectedSemesterFilter}
              onChange={(e) => setSelectedSemesterFilter(e.target.value)}
              className="font-bold bg-transparent text-amber-950 focus:outline-none cursor-pointer w-full min-w-0"
            >
              <option value="ALL">{t('ሁሉም ሴሚስተሮች', 'All Semesters')}</option>
              <option value="1">{formatSemester('1', lang)}</option>
              <option value="2">{formatSemester('2', lang)}</option>
            </select>
          </div>

          {/* Course selection dropdown */}
          <div className="flex items-center gap-2 bg-emerald-50 border border-emerald-300 rounded-2xl px-3.5 py-2 shadow-2xs min-h-[42px] sm:col-span-2 lg:col-span-1">
            <BookOpen className="w-4 h-4 text-emerald-800 shrink-0" />
            <label className="text-xs font-bold text-emerald-900 shrink-0">{t('ኮርስ:', 'Course:')}</label>
            <select
              value={selectedCourseId}
              onChange={(e) => handleSelectCourse(e.target.value)}
              className="text-xs font-bold bg-transparent text-emerald-950 focus:outline-none cursor-pointer w-full min-w-0 lg:max-w-[320px] truncate"
            >
              {accessibleCourses.length === 0 ? (
                <option value="">{t('የተመደበ ኮርስ የለም', 'No assigned courses')}</option>
              ) : (
                accessibleCourses.map((c: Course) => {
                  const yr = c.academicYear || (c.schedule && c.schedule.includes('2018') ? '2018' : '2019');
                  const sem = c.semester || (c.schedule && c.schedule.includes('2ኛ') ? '2' : '1');
                  const hasGrades = courseHasGradesMap[c.id] || false;
                  return (
                    <option key={c.id} value={c.id}>
                      [{yr} - {lang === 'en' ? `Sem ${sem}` : `${sem}ኛ`}] [{formatProgram(c.program, lang)}] {formatCourseTitle(c.name, lang)} {hasGrades ? '✓' : ''} {isElevatedRole ? `— (${formatTeacherDisplay(c.teacher, lang)})` : ''}
                    </option>
                  );
                })
              )}
            </select>
          </div>
        </div>
      </div>

      {/* Teacher Notices & Announcements (ለመምህራን የተላለፉ ማስታወቂያዎች) */}
      {teacherAnnouncements.length > 0 && (
        <div className="bg-gradient-to-br from-indigo-50/90 via-white to-amber-50/70 rounded-3xl border border-indigo-200/80 shadow-xs overflow-hidden">
          <button
            type="button"
            onClick={() => setShowTeacherNotices((prev) => !prev)}
            className="w-full px-4 sm:px-5 py-3 flex items-center justify-between gap-3 text-left hover:bg-indigo-50/60 transition-colors cursor-pointer"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-indigo-900 text-amber-300 flex items-center justify-center shrink-0 shadow-2xs">
                <Bell className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <h3 className="text-xs sm:text-sm font-black text-indigo-950 truncate">
                    {t('የመምህራን ማሳወቂያዎች እና መመሪያዎች', 'Instructor Notices & Announcements')}
                  </h3>
                  <span className="bg-indigo-900 text-white text-[10px] font-black px-2 py-0.5 rounded-full">
                    {teacherAnnouncements.length}
                  </span>
                </div>
                <p className="text-[10px] sm:text-[11px] text-slate-600 truncate">
                  {t(
                    'ከአድሚንና ከዋና ዲን ለመምህራን የተላለፉ የትምህርት ሰሌዳና የስብሰባ ማስታወቂያዎች',
                    'Official schedule alerts and staff notices from Admin & Academic Dean'
                  )}
                </p>
              </div>
            </div>
            {showTeacherNotices ? (
              <ChevronUp className="w-4 h-4 text-slate-500 shrink-0" />
            ) : (
              <ChevronDown className="w-4 h-4 text-slate-500 shrink-0" />
            )}
          </button>

          {showTeacherNotices && (
            <div className="px-4 sm:px-5 pb-4 grid grid-cols-1 md:grid-cols-2 gap-2.5">
              {teacherAnnouncements.map((ann) => (
                <div
                  key={ann.id}
                  className={`rounded-2xl p-3.5 border shadow-2xs ${
                    ann.pinned
                      ? 'bg-amber-50/90 border-amber-300'
                      : 'bg-white border-indigo-100'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {ann.pinned && (
                        <span className="inline-flex items-center gap-1 text-[10px] font-black px-2 py-0.5 rounded-full bg-amber-500 text-slate-950">
                          <Pin className="w-2.5 h-2.5" />
                          {t('ዋና', 'Pinned')}
                        </span>
                      )}
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-900">
                        {ann.targetAudience === 'BOTH'
                          ? t('ለመምህራን እና ተማሪዎች', 'Staff & Students')
                          : t('ለመምህራን ብቻ', 'Instructors Only')}
                      </span>
                    </div>
                    {ann.dateRangeLabel && (
                      <span className="text-[10px] font-bold text-slate-500 shrink-0">
                        🗓 {ann.dateRangeLabel}
                      </span>
                    )}
                  </div>
                  <h4 className="text-xs sm:text-sm font-black text-slate-900 mt-1.5">{ann.title}</h4>
                  <p className="text-xs text-slate-700 mt-1 whitespace-pre-line leading-relaxed">{ann.message}</p>
                  {ann.publishedBy && (
                    <p className="text-[10px] text-slate-400 font-semibold mt-2">
                      — {ann.publishedBy}
                    </p>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {accessibleCourses.length === 0 ? (
        <div className="bg-white rounded-3xl p-12 text-center border border-slate-200/80 shadow-xs space-y-2">
          <AlertCircle className="w-12 h-12 text-amber-500 mx-auto mb-2" />
          <h3 className="text-base font-bold text-slate-800">
            {t('ምንም የተመደበ የትምህርት ዓይነት አልተገኘም', 'No Assigned Courses Found')}
          </h3>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            {selectedAcademicYearFilter !== 'ALL' || selectedSemesterFilter !== 'ALL'
              ? t(
                  'የመረጡትን ዓ.ም ወይም ሴሚስተር ማጣሪያ ወደ «ሁሉም» በመቀየር ሌሎች ኮርሶችን መመልከት ይችላሉ።',
                  'Switch the Academic Year or Semester filter to "All" to view other courses.'
                )
              : t(
                  'ዋና ዲን ኮርስ ሲመድቡ በዚህ ገጽ ላይ ተዘርዝረው ይታያሉ።',
                  'Courses will appear here once assigned by the Academic Dean.'
                )}
          </p>
        </div>
      ) : (
        <>
          {/* Top 4 Colorful Academic Summary Cards */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-4">
            <div className="bg-gradient-to-br from-emerald-800 to-teal-950 text-white rounded-2xl sm:rounded-3xl p-3.5 sm:p-5 shadow-sm relative overflow-hidden">
              <div className="flex justify-between items-start gap-2">
                <div className="min-w-0">
                  <p className="text-[10px] sm:text-[11px] font-bold text-emerald-200 uppercase tracking-wider truncate">{t('የኮርሱ ተማሪዎች', 'Course Students')}</p>
                  <h3 className="text-xl sm:text-3xl font-black font-mono text-white mt-1">{enrolledStudents.length}</h3>
                  <p className="text-[10px] sm:text-[11px] text-emerald-200 mt-1 truncate">{t('ፕሮግራም:', 'Program:')} {formatProgram(activeCourse?.program, lang)}</p>
                </div>
                <div className="p-2 sm:p-3 bg-white/10 rounded-xl sm:rounded-2xl backdrop-blur-xs shrink-0">
                  <GraduationCap className="w-5 h-5 sm:w-6 sm:h-6 text-emerald-300" />
                </div>
              </div>
            </div>

            <div className="bg-gradient-to-br from-amber-700 to-orange-950 text-white rounded-2xl sm:rounded-3xl p-3.5 sm:p-5 shadow-sm relative overflow-hidden">
              <div className="flex justify-between items-start gap-2">
                <div className="min-w-0">
                  <p className="text-[10px] sm:text-[11px] font-bold text-amber-200 uppercase tracking-wider truncate">{t('የክፍሉ አማካይ ውጤት', 'Class Average')}</p>
                  <h3 className="text-xl sm:text-3xl font-black font-mono text-white mt-1">{classAverage}%</h3>
                  <p className="text-[10px] sm:text-[11px] text-amber-200 mt-1 truncate">{t(`${gradedCount} ተሞልቷል`, `${gradedCount} graded`)}</p>
                </div>
                <div className="p-2 sm:p-3 bg-white/10 rounded-xl sm:rounded-2xl backdrop-blur-xs shrink-0">
                  <CheckCircle2 className="w-5 h-5 sm:w-6 sm:h-6 text-amber-300" />
                </div>
              </div>
            </div>

            {(() => {
              const schedStatus = activeCourse
                ? getCourseScheduleStatus(activeCourse)
                : null;
              const startDual = activeCourse?.startDate ? formatIsoDateToDual(activeCourse.startDate) : null;
              const endDual = activeCourse?.endDate ? formatIsoDateToDual(activeCourse.endDate) : null;
              const dateRangeHeading = startDual
                ? lang === 'en'
                  ? endDual
                    ? `${startDual.ethiopianDateEn} – ${endDual.ethiopianDateEn}`
                    : startDual.ethiopianDateEn
                  : endDual
                  ? `${startDual.ethiopianDateAm} – ${endDual.ethiopianDateAm}`
                  : startDual.ethiopianDateAm
                : activeCourse?.schedule
                ? formatSchedule(activeCourse.schedule, lang)
                : t('አልተወሰነም', 'Not Set');
              const gregSubLine = startDual
                ? endDual
                  ? `${startDual.gregorianDateEn} – ${endDual.gregorianDateEn}`
                  : startDual.gregorianDateEn
                : '';
              const daysText = lang === 'en' ? schedStatus?.daysLabelEn : schedStatus?.daysLabelAm;
              const timeText = lang === 'en' ? schedStatus?.timeDualEn : schedStatus?.timeDualAm;

              return (
                <div className="bg-gradient-to-br from-indigo-800 to-slate-900 text-white rounded-2xl sm:rounded-3xl p-3.5 sm:p-5 shadow-sm relative overflow-hidden">
                  <div className="flex justify-between items-start gap-2">
                    <div className="min-w-0">
                      <p className="text-[10px] sm:text-[11px] font-bold text-indigo-200 uppercase tracking-wider truncate">
                        {t('የትምህርት ቀንና ሰዓት', 'Class Date & Time')}
                      </p>
                      <h4 className="text-xs sm:text-sm font-black text-amber-300 mt-1 truncate" title={dateRangeHeading}>
                        {dateRangeHeading}
                      </h4>
                      {gregSubLine && (
                        <p className="text-[10px] text-indigo-100/90 mt-0.5 truncate" title={gregSubLine}>
                          {gregSubLine}
                        </p>
                      )}
                      {(daysText || timeText) && (
                        <p className="text-[10px] text-emerald-200 mt-0.5 flex items-center gap-1 truncate" title={[daysText, timeText].filter(Boolean).join(' · ')}>
                          <Clock className="w-3 h-3 shrink-0" />
                          <span className="truncate">
                            {[daysText, timeText].filter(Boolean).join(' · ')}
                          </span>
                        </p>
                      )}
                      {schedStatus && schedStatus.phase !== 'UNSCHEDULED' && (
                        <span
                          className={`inline-block mt-1.5 text-[10px] font-black px-2 py-0.5 rounded-full ${
                            schedStatus.isOneWeekWindow || schedStatus.phase === 'TODAY'
                              ? 'bg-amber-400 text-slate-950'
                              : schedStatus.phase === 'ONGOING'
                              ? 'bg-emerald-400 text-slate-950'
                              : 'bg-white/15 text-indigo-100'
                          }`}
                        >
                          {lang === 'en' ? schedStatus.countdownEn : schedStatus.countdownAm}
                        </span>
                      )}
                      {!startDual && (
                        <p className="text-[10px] sm:text-[11px] text-indigo-200 mt-1">
                          {t('ክሬዲት:', 'Credits:')} {activeCourse?.credits || 0}
                        </p>
                      )}
                    </div>
                    <div className="p-2 sm:p-3 bg-white/10 rounded-xl sm:rounded-2xl backdrop-blur-xs shrink-0">
                      <Calendar className="w-5 h-5 sm:w-6 sm:h-6 text-indigo-300" />
                    </div>
                  </div>
                </div>
              );
            })()}

            <div className="bg-gradient-to-br from-cyan-800 to-blue-950 text-white rounded-2xl sm:rounded-3xl p-3.5 sm:p-5 shadow-sm relative overflow-hidden">
              <div className="flex justify-between items-start gap-2">
                <div className="min-w-0">
                  <p className="text-[10px] sm:text-[11px] font-bold text-cyan-200 uppercase tracking-wider truncate">{t('የውጤት መመዘኛዎች', 'Assessment Criteria')}</p>
                  <h3 className="text-base sm:text-2xl font-black font-mono text-white mt-1">
                    {t(`${activeItems.length} መመዘኛ (${totalActiveWeight}%)`, `${activeItems.length} Criteria (${totalActiveWeight}%)`)}
                  </h3>
                  <button
                    onClick={() => setIsSchemeModalOpen(true)}
                    className="text-[10px] font-bold text-cyan-200 hover:text-white underline mt-1 block cursor-pointer"
                  >
                    {t('መመዘኛ ጨምር / ቀንስ ✎', 'Add / Remove Criteria ✎')}
                  </button>
                </div>
                <div className="p-2 sm:p-3 bg-white/10 rounded-xl sm:rounded-2xl backdrop-blur-xs shrink-0">
                  <SlidersHorizontal className="w-5 h-5 sm:w-6 sm:h-6 text-cyan-300" />
                </div>
              </div>
            </div>
          </div>

          {/* Official 13-Tier Grading Scale Reference Card */}
          <div className="bg-gradient-to-r from-amber-50 to-orange-50 border border-amber-300/80 rounded-3xl p-3.5 sm:p-5 space-y-2.5 shadow-2xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-bold text-amber-950 flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 text-amber-700 shrink-0" />
                <span>{t('ይፋዊ የ13-ደረጃ ውጤት መስፈርት (Official 13-Tier Grading Scale):', 'Official 13-Tier Grading Scale Reference:')}</span>
              </p>
              <span className="text-[10px] text-amber-900 font-bold font-mono">{t('13ቱም የውጤት እርከኖች (A+ እስከ F)', 'All 13 Grade Tiers (A+ to F)')}</span>
            </div>
            <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-7 lg:grid-cols-13 gap-1.5 text-[10px] text-slate-800">
              {OFFICIAL_GRADING_SCALE.map((tier) => (
                <div key={tier.letter} className="bg-white p-1.5 sm:p-2 rounded-xl border border-slate-200 text-center shadow-2xs">
                  <span className={`inline-block px-1.5 py-0.5 rounded text-[10px] font-black ${
                    tier.letter.startsWith('A') ? 'bg-emerald-100 text-emerald-800' :
                    tier.letter.startsWith('B') ? 'bg-blue-100 text-blue-800' :
                    tier.letter.startsWith('C') ? 'bg-amber-100 text-amber-800' :
                    tier.letter.startsWith('D') ? 'bg-orange-100 text-orange-800' : 'bg-rose-100 text-rose-800'
                  }`}>
                    {tier.letter}
                  </span>
                  <div className="text-[10px] font-bold text-slate-700 mt-0.5 font-mono">
                    {tier.min}%–{tier.max}%
                  </div>
                  <div className="text-[9px] font-bold text-slate-500 font-mono">
                    {tier.points === 3.7 ? '3.70' : tier.points.toFixed(2)}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Grade Entry Table with Fully Editable Criteria, Total, Letter & Meaning */}
          <div className="bg-white rounded-3xl shadow-sm border border-slate-200/80 p-3.5 sm:p-6 space-y-4">
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
              <div className="space-y-1">
                <h3 className="text-sm sm:text-base font-bold text-slate-800 flex flex-wrap items-center gap-2">
                  <span>{t('የተማሪዎች ውጤት ማስገቢያ:', 'Student Grade Entry:')} {formatCourseTitle(activeCourse?.name, lang)} ({formatProgram(activeCourse?.program, lang)})</span>
                  <button
                    onClick={() => setIsSchemeModalOpen(true)}
                    className="inline-flex items-center gap-1 text-[11px] text-emerald-800 hover:text-emerald-950 font-bold bg-emerald-50 hover:bg-emerald-100 border border-emerald-300 px-2.5 py-1 rounded-xl transition-all cursor-pointer shadow-2xs"
                    title={t('የመመዘኛ ስሞችንና መቶኛዎችን ኤዲት ለማድረግ፣ ለመጨመር ወይም ለመቀነስ ይጫኑ', 'Click to edit, add, or remove assessment criteria and weights')}
                  >
                    <SlidersHorizontal className="w-3.5 h-3.5" />
                    <span>{t(`መመዘኛ ጨምር / ቀንስ (${activeItems.length})`, `Add / Remove Criteria (${activeItems.length})`)}</span>
                  </button>
                </h3>
                <p className="text-xs text-slate-500">
                  {activeItems.map((it) => `${formatCriterionLabel(it.label, lang)} (${it.max}%)`).join(' + ')} = {t('ድምር', 'Total')} ({totalActiveWeight}%)
                </p>

                {/* Live Auto-Save Status Badge & Save Now button */}
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <div
                    className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold border shadow-2xs ${
                      autoSaveStatus === 'saving' || isSavingGrades
                        ? 'bg-amber-50 text-amber-900 border-amber-300'
                        : autoSaveStatus === 'unsaved'
                        ? 'bg-amber-100 text-amber-950 border-amber-400'
                        : 'bg-emerald-50 text-emerald-900 border-emerald-300'
                    }`}
                    title={t('የውጤት ራስ-ሰር ምዝገባ ሁኔታ', 'Automatic grade save status')}
                  >
                    {autoSaveStatus === 'saving' || isSavingGrades ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-amber-700" />
                        <span>{t('ውጤት በራስ-ሰር በመመዝገብ ላይ... (Saving...)', 'Auto-saving grades...')}</span>
                      </>
                    ) : autoSaveStatus === 'unsaved' ? (
                      <>
                        <span className="w-2 h-2 rounded-full bg-amber-600" />
                        <span>{t('ለውጥ ተደርጓል (በራስ-ሰር እየተመዘገበ ነው...)', 'Changes detected (auto-saving...)')}</span>
                      </>
                    ) : (
                      <>
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700" />
                        <span>{t('በራስ-ሰር ተመዝግቧል (Auto-saved ✓)', 'Auto-saved ✓')}</span>
                        {lastSavedTime && (
                          <span className="text-[10px] text-emerald-700 font-mono">[{lastSavedTime}]</span>
                        )}
                      </>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={handleSaveAll}
                    disabled={isSavingGrades}
                    className={`text-xs px-3 py-1 rounded-xl font-bold transition-all flex items-center gap-1.5 cursor-pointer shadow-xs ${
                      autoSaveStatus === 'unsaved'
                        ? 'bg-amber-400 hover:bg-amber-500 text-slate-950 border border-amber-500 font-black shadow-sm'
                        : 'bg-emerald-700 hover:bg-emerald-800 text-white'
                    }`}
                    title={t('ውጤቱን አሁን በእጅ አስቀምጥ / መዝግብ', 'Save grades manually now')}
                  >
                    {isSavingGrades ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Save className="w-3.5 h-3.5" />
                    )}
                    <span>{isSavingGrades ? t('እየመዘገበ...', 'Saving...') : t('ውጤት መዝግብ (Save)', 'Save Grades')}</span>
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {/* Toggle Inline Horizontal Criteria Editor */}
                <button
                  type="button"
                  onClick={() => setIsInlineEditorOpen((prev) => !prev)}
                  className={`text-xs px-3 py-2 rounded-xl font-bold transition-all flex items-center gap-1.5 cursor-pointer shadow-xs ${
                    isInlineEditorOpen
                      ? 'bg-emerald-800 text-white shadow-sm'
                      : 'bg-emerald-50 hover:bg-emerald-100 text-emerald-900 border border-emerald-300'
                  }`}
                  title={t('የመመዘኛ ስሞችንና መቶኛዎችን እዚህ ጋር ወደ ጎን ኤዲት ማድረጊያ አሳይ/ደብቅ', 'Show/hide inline horizontal criteria editor')}
                >
                  <SlidersHorizontal className="w-3.5 h-3.5" />
                  <span>{t('የመመዘኛ ኤዲተር (ወደ ጎን)', 'Criteria Editor (Inline)')}</span>
                  {isInlineEditorOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                </button>

                {/* Direct quick button to Add Criterion */}
                <button
                  type="button"
                  onClick={() => {
                    handleAddCriterion();
                    setIsInlineEditorOpen(true);
                  }}
                  className="bg-emerald-50 hover:bg-emerald-100 text-emerald-900 border border-emerald-300 text-xs px-3 py-2 rounded-xl font-bold transition-all flex items-center gap-1.5 cursor-pointer shadow-2xs"
                  title={t('አዲስ የውጤት መመዘኛ ጨምር', 'Add new assessment criterion')}
                >
                  <Plus className="w-3.5 h-3.5 text-emerald-700" />
                  <span>{t('+ መመዘኛ ጨምር', '+ Add Criterion')}</span>
                </button>

                {/* Direct quick button to Remove Last Criterion */}
                <button
                  type="button"
                  onClick={handleRemoveLastCriterion}
                  disabled={activeItems.length <= 1}
                  className={`text-xs px-3 py-2 rounded-xl font-bold transition-all flex items-center gap-1.5 shadow-2xs ${
                    activeItems.length <= 1
                      ? 'bg-slate-100 text-slate-400 border border-slate-200 cursor-not-allowed'
                      : 'bg-rose-50 hover:bg-rose-100 text-rose-800 border border-rose-200 cursor-pointer'
                  }`}
                  title={t('የመጨረሻውን መመዘኛ ቀንስ', 'Remove last criterion')}
                >
                  <Trash2 className="w-3.5 h-3.5 text-rose-600" />
                  <span>{t('- መመዘኛ ቀንስ', '- Remove Criterion')}</span>
                </button>

                {/* Open Modal for Full Scheme Customization */}
                <button
                  type="button"
                  onClick={() => setIsSchemeModalOpen(true)}
                  className="bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-300 text-xs px-3 py-2 rounded-xl font-bold transition-all flex items-center gap-1.5 cursor-pointer shadow-xs"
                  title={t('በሙሉ መስኮት (Modal) ለማስተካከል', 'Edit in full modal window')}
                >
                  <Edit3 className="w-3.5 h-3.5 text-amber-700" />
                  <span>{t('ሙሉ መስኮት', 'Full Modal')}</span>
                </button>

                {/* Batch Score Fill Button (ተመሳሳይ ውጤት ለሁሉም ሙላ) */}
                <button
                  type="button"
                  onClick={() => {
                    setBatchInitialCriterionId(undefined);
                    setIsBatchFillOpen(true);
                  }}
                  className="bg-gradient-to-r from-amber-400 to-amber-500 hover:from-amber-500 hover:to-amber-600 text-slate-950 border border-amber-500 text-xs px-3.5 py-2 rounded-xl font-black transition-all flex items-center gap-1.5 cursor-pointer shadow-sm hover:shadow-md"
                  title={t('ተመሳሳይ ውጤት በአንድ ጊዜ ለሁሉም ተማሪዎች ለመሙላት ይጫኑ', 'Fill the same score for all students at once')}
                >
                  <CheckCheck className="w-4 h-4 text-slate-950" />
                  <span>{t('ተመሳሳይ ውጤት ለሁሉም ሙላ', 'Batch Fill All')}</span>
                </button>

                {/* Online Exams & Auto-Grading Manager Button */}
                <button
                  type="button"
                  onClick={() => setIsExamManagerOpen(true)}
                  className="bg-violet-600 hover:bg-violet-700 text-white border border-violet-700 text-xs px-3.5 py-2 rounded-xl font-bold transition-all flex items-center gap-1.5 cursor-pointer shadow-sm hover:shadow-md"
                  title={t(
                    'ፈተና ከነመልሱ ለማዘጋጀት፣ ተማሪዎች እንዲፈተኑ ለመልቀቅና ውጤት በራስ-ሰር ለማረም',
                    'Create online exams with answer keys, publish for students, and view auto-graded results'
                  )}
                >
                  <ClipboardCheck className="w-4 h-4 text-amber-300" />
                  <span>
                    {t(
                      `ኦንላይን ፈተና (${activeCourseExams.length})`,
                      `Online Exams (${activeCourseExams.length})`
                    )}
                  </span>
                </button>

                {/* Excel Upload Button (ኤክሴል መጫኛ) */}
                <button
                  type="button"
                  onClick={() => setIsExcelUploadOpen(true)}
                  className="bg-emerald-50 hover:bg-emerald-100 text-emerald-950 border border-emerald-400 text-xs px-3 py-2 rounded-xl font-bold transition-all flex items-center gap-1.5 cursor-pointer shadow-2xs"
                  title={t('ውጤት ከማይክሮሶፍት ኤክሴል (.xlsx / .csv) ለመጫን', 'Upload grades from Excel (.xlsx / .csv)')}
                >
                  <Upload className="w-3.5 h-3.5 text-emerald-700" />
                  <span>{t('ኤክሴል ጫን (Upload)', 'Upload Excel')}</span>
                </button>

                {/* Excel Download Button (ኤክሴል ማውረጃ) */}
                <button
                  type="button"
                  onClick={handleExportExcel}
                  className="bg-emerald-50 hover:bg-emerald-100 text-emerald-950 border border-emerald-400 text-xs px-3 py-2 rounded-xl font-bold transition-all flex items-center gap-1.5 cursor-pointer shadow-2xs"
                  title={t('የዚህን ኮርስ ውጤት በኤክሴል (.xlsx) ለማውረድ', 'Download course grades as Excel (.xlsx)')}
                >
                  <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700" />
                  <span>{t('ኤክሴል አውርድ (.xlsx)', 'Download Excel (.xlsx)')}</span>
                </button>

                {/* Direct PDF Download Button (ቀጥታ PDF አውርድ) */}
                <button
                  type="button"
                  onClick={handleTriggerDirectPdfDownload}
                  className="bg-indigo-600 hover:bg-indigo-700 text-white text-xs px-3.5 py-2 rounded-xl font-bold transition-all flex items-center gap-1.5 cursor-pointer shadow-md hover:shadow-lg"
                  title={t('የውጤት ሰነዱን በፒዲኤፍ (PDF) በቀጥታ ለማውረድ ይጫኑ', 'Download official grade report as PDF directly')}
                >
                  <Download className="w-3.5 h-3.5 text-white" />
                  <span>{t('PDF ቀጥታ አውርድ', 'Direct PDF')}</span>
                </button>

                {/* Official PDF / Print Button (ይፋዊ ሰነድ / ፕሪንት) */}
                <button
                  type="button"
                  onClick={handleOpenPdfPreview}
                  className="bg-cyan-50 hover:bg-cyan-100 text-cyan-950 border border-cyan-300 text-xs px-3.5 py-2 rounded-xl font-bold transition-all flex items-center gap-1.5 cursor-pointer shadow-2xs"
                  title={t('ይፋዊ የውጤት ሰነድ ለማየትና ለማተም', 'Preview and print official PDF report')}
                >
                  <Printer className="w-3.5 h-3.5 text-cyan-700" />
                  <span>{t('ይፋዊ ሰነድ (PDF)', 'Official PDF')}</span>
                </button>

                {/* Save All Button */}
                <button
                  type="button"
                  onClick={handleSaveAll}
                  disabled={isSavingGrades}
                  className={`text-white text-xs px-4 py-2 rounded-xl font-bold shadow-md transition-all flex items-center gap-2 cursor-pointer ${
                    isSavingGrades
                      ? 'bg-emerald-600 cursor-wait opacity-80'
                      : 'bg-emerald-700 hover:bg-emerald-800'
                  }`}
                >
                  <Save className={`w-4 h-4 ${isSavingGrades ? 'animate-spin' : ''}`} />
                  <span>{isSavingGrades ? t('በዳታቤዝ በመመዝገብ ላይ...', 'Saving to database...') : t('ውጤቶችን መዝግብ (Save All)', 'Save All Grades')}</span>
                </button>
              </div>
            </div>

            {/* Inline Horizontal Criteria Editor ("እዚህ ጋር ኤዲት ማድረጊያ - ወደ ጎን የሚንሸራተት") */}
            {isInlineEditorOpen && (
              <div className="bg-gradient-to-r from-slate-50 via-emerald-50/25 to-slate-50 border-2 border-emerald-300 rounded-3xl p-4 sm:p-5 space-y-3.5 shadow-xs transition-all animate-in fade-in duration-200">
                {/* Top Control Bar of Inline Editor */}
                <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-3 border-b border-slate-200/80 pb-3">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <span className="p-2 rounded-xl bg-emerald-700 text-white shadow-xs">
                      <SlidersHorizontal className="w-4 h-4 text-amber-300" />
                    </span>
                    <div>
                      <h4 className="text-xs sm:text-sm font-bold text-slate-900 flex items-center gap-2">
                        <span>{t('የመመዘኛ ስሞች እና የመቶኛ ክብደት (%) ኤዲት ማድረጊያ', 'Edit Assessment Criteria & Weights (%)')}</span>
                        <span className="text-[10px] bg-emerald-100 text-emerald-900 border border-emerald-300 font-bold px-2 py-0.5 rounded-full flex items-center gap-1">
                          <MoveHorizontal className="w-3 h-3 text-emerald-700" />
                          <span>{t('ወደ ጎን የሚንሸራተት', 'Horizontal Scroll')}</span>
                        </span>
                      </h4>
                      <p className="text-[11px] text-slate-600">
                        {t(
                          'የመመዘኛ መጠሪያ ስሞችንና መቶኛዎችን (%) እዚህ ጋር በቀጥታ ይቀይሩ፤ መመዘኛ ለመጨመር ወይም ለመቀነስ ከስር ያሉትን ይጠቀሙ።',
                          'Edit criterion names and percentage weights (%) directly below; add or remove criteria using the buttons.'
                        )}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 self-stretch md:self-auto justify-end">
                    {/* Left & Right Horizontal Scroll Buttons */}
                    <div className="inline-flex items-center gap-1 bg-white border border-slate-300 rounded-xl p-0.5 shadow-2xs">
                      <button
                        type="button"
                        onClick={() => scrollHorizontal(inlineScrollRef, 'left')}
                        className="p-1.5 rounded-lg text-slate-700 hover:text-emerald-900 hover:bg-slate-100 transition-colors cursor-pointer"
                        title={t('ወደ ግራ ሸብልል', 'Scroll Left')}
                      >
                        <ChevronLeft className="w-4 h-4" />
                      </button>
                      <span className="text-[10px] font-bold text-slate-500 px-1">{t('ወደ ጎን', 'Scroll')}</span>
                      <button
                        type="button"
                        onClick={() => scrollHorizontal(inlineScrollRef, 'right')}
                        className="p-1.5 rounded-lg text-slate-700 hover:text-emerald-900 hover:bg-slate-100 transition-colors cursor-pointer"
                        title={t('ወደ ቀኝ ሸብልል', 'Scroll Right')}
                      >
                        <ChevronRight className="w-4 h-4" />
                      </button>
                    </div>

                    {/* Auto Balance to 100% */}
                    <button
                      type="button"
                      onClick={handleAutoBalance}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-950 border border-amber-300 font-bold text-xs transition-colors cursor-pointer shadow-2xs"
                      title={t('ድምሩ 100% እንዲሆን በራስ-ሰር አስማማ', 'Auto-balance total weight to 100%')}
                    >
                      <Sparkles className="w-3.5 h-3.5 text-amber-600" />
                      <span>{t('100% አስማማ', 'Balance 100%')}</span>
                    </button>

                    {/* Save Scheme Button */}
                    <button
                      type="button"
                      onClick={handleSaveEditingScheme}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-xs shadow-sm transition-all cursor-pointer"
                      title={t('የተስተካከሉትን የመመዘኛ ስሞችና መቶኛዎች መዝግብ', 'Save updated criterion labels and weights')}
                    >
                      <Save className="w-3.5 h-3.5" />
                      <span>{t('መመዘኛዎችን መዝግብ', 'Save Criteria')}</span>
                    </button>

                    {/* Reset to Default */}
                    <button
                      type="button"
                      onClick={handleResetSchemeToDefault}
                      className="p-1.5 rounded-xl text-slate-600 hover:text-slate-900 hover:bg-white border border-transparent hover:border-slate-300 transition-colors cursor-pointer"
                      title={t('ወደ ነባሪ መልስ', 'Reset to Default')}
                    >
                      <RotateCcw className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {/* Quick Presets & Quick Add Chips */}
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[10px] font-bold text-slate-700">{t('ፈጣን አብነቶች:', 'Quick Presets:')}</span>
                    <button
                      type="button"
                      onClick={() => handleApplyPreset('2')}
                      className="text-[10px] font-bold px-2 py-0.5 rounded-lg bg-white hover:bg-slate-100 text-slate-800 border border-slate-300 shadow-2xs cursor-pointer"
                    >
                      {t('2 መመዘኛ (40/60)', '2 Criteria (40/60)')}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleApplyPreset('3')}
                      className="text-[10px] font-bold px-2 py-0.5 rounded-lg bg-white hover:bg-slate-100 text-slate-800 border border-slate-300 shadow-2xs cursor-pointer"
                    >
                      {t('3 መመዘኛ (30/30/40)', '3 Criteria (30/30/40)')}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleApplyPreset('4')}
                      className="text-[10px] font-bold px-2 py-0.5 rounded-lg bg-white hover:bg-slate-100 text-slate-800 border border-slate-300 shadow-2xs cursor-pointer"
                    >
                      {t('4 መመዘኛ (20/20/30/30)', '4 Criteria (20/20/30/30)')}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleApplyPreset('5')}
                      className="text-[10px] font-bold px-2 py-0.5 rounded-lg bg-white hover:bg-slate-100 text-slate-800 border border-slate-300 shadow-2xs cursor-pointer"
                    >
                      {t('5 መመዘኛ (20/20/30/20/10)', '5 Criteria (20/20/30/20/10)')}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleApplyPreset('6')}
                      className="text-[10px] font-bold px-2 py-0.5 rounded-lg bg-white hover:bg-slate-100 text-slate-800 border border-slate-300 shadow-2xs cursor-pointer"
                    >
                      {t('6 መመዘኛ (15/15/10/25/25/10)', '6 Criteria (15/15/10/25/25/10)')}
                    </button>
                  </div>

                  {/* Total Weight Status Pill */}
                  <div
                    className={`px-3 py-1 rounded-xl text-xs font-black flex items-center gap-1.5 border shadow-2xs ${
                      totalSchemeWeight === 100
                        ? 'bg-emerald-100 text-emerald-950 border-emerald-400'
                        : 'bg-amber-100 text-amber-950 border-amber-400'
                    }`}
                  >
                    <CheckCircle2 className={`w-3.5 h-3.5 ${totalSchemeWeight === 100 ? 'text-emerald-700' : 'text-amber-700'}`} />
                    <span>
                      {t('ጠቅላላ መቶኛ፡', 'Total Weight:')} {totalSchemeWeight}%{' '}
                      {totalSchemeWeight === 100
                        ? t('✓ ትክክል', '✓ Valid')
                        : `(${100 - totalSchemeWeight > 0 ? `+${100 - totalSchemeWeight}% ${t('ይቀራል', 'remaining')}` : `${totalSchemeWeight - 100}% ${t('በልጧል', 'excess')}`})`}
                    </span>
                  </div>
                </div>

                {/* Quick Add Criterion Chips */}
                <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                  <span className="text-[10px] font-bold text-slate-600">{t('በቀጥታ ጨምር:', 'Quick Add:')}</span>
                  <button
                    type="button"
                    onClick={() => handleAddCriterion(t('አሳይመንት', 'Assignment'), 15)}
                    className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-emerald-100/70 hover:bg-emerald-200 text-emerald-900 border border-emerald-300 cursor-pointer"
                  >
                    + {t('አሳይመንት (15%)', 'Assignment (15%)')}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleAddCriterion(t('ፕሮጀክት', 'Project'), 15)}
                    className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-cyan-100/70 hover:bg-cyan-200 text-cyan-900 border border-cyan-300 cursor-pointer"
                  >
                    + {t('ፕሮጀክት (15%)', 'Project (15%)')}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleAddCriterion(t('የቡድን ስራ', 'Group Work'), 10)}
                    className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-purple-100/70 hover:bg-purple-200 text-purple-900 border border-purple-300 cursor-pointer"
                  >
                    + {t('የቡድን ስራ (10%)', 'Group Work (10%)')}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleAddCriterion(t('የተግባር ፈተና', 'Practical Exam'), 20)}
                    className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-amber-100/70 hover:bg-amber-200 text-amber-900 border border-amber-300 cursor-pointer"
                  >
                    + {t('የተግባር ፈተና (20%)', 'Practical Exam (20%)')}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleAddCriterion(t('የቤት ስራ', 'Homework'), 10)}
                    className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-indigo-100/70 hover:bg-indigo-200 text-indigo-900 border border-indigo-300 cursor-pointer"
                  >
                    + {t('የቤት ስራ (10%)', 'Homework (10%)')}
                  </button>
                  <button
                    type="button"
                    onClick={handleRemoveLastCriterion}
                    disabled={editingItems.length <= 1}
                    className={`text-[10px] font-bold px-2 py-0.5 rounded-md border flex items-center gap-1 ${
                      editingItems.length <= 1
                        ? 'bg-slate-100 text-slate-400 border-slate-200 cursor-not-allowed'
                        : 'bg-rose-50 hover:bg-rose-100 text-rose-800 border-rose-300 cursor-pointer'
                    }`}
                  >
                    <Trash2 className="w-3 h-3" />
                    <span>{t('- የመጨረሻውን ቀንስ', '- Remove Last')}</span>
                  </button>
                </div>

                {/* HORIZONTAL SCROLL TRACK - Cards laid out side-by-side (ወደ ጎን) */}
                <div
                  ref={inlineScrollRef}
                  className="overflow-x-auto flex items-stretch gap-3 pb-3 pt-1 scrollbar-thin scroll-smooth"
                >
                  {editingItems.map((item, idx) => {
                    const color = getCriterionColor(idx);
                    return (
                      <div
                        key={item.id}
                        className={`min-w-[215px] max-w-[245px] flex-shrink-0 bg-white border-2 ${color.border} rounded-2xl p-3 shadow-2xs space-y-2 relative group hover:shadow-sm transition-all`}
                      >
                        <div className="flex items-center justify-between">
                          <span className={`text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-md ${color.badge}`}>
                            {t(`መመዘኛ ${idx + 1}`, `Criterion ${idx + 1}`)}
                          </span>

                          <div className="flex items-center gap-1.5">
                            <span className={`font-mono text-xs font-black ${color.text}`}>
                              {item.max}%
                            </span>

                            {/* Remove button (ቀንስ / አጥፋ) */}
                            <button
                              type="button"
                              onClick={() => handleRemoveCriterion(idx)}
                              disabled={editingItems.length <= 1}
                              className={`p-1 rounded-lg transition-colors cursor-pointer ${
                                editingItems.length <= 1
                                  ? 'text-slate-300 cursor-not-allowed'
                                  : 'text-slate-400 hover:text-rose-600 hover:bg-rose-50'
                              }`}
                              title={editingItems.length <= 1 ? t('ቢያንስ 1 መመዘኛ መኖር አለበት', 'At least 1 criterion is required') : t(`ይህን መመዘኛ (${item.label}) ቀንስ/አጥፋ`, `Remove (${formatCriterionLabel(item.label, lang)})`)}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>

                        <div>
                          <label className="block text-[10px] font-bold text-slate-600 mb-0.5">
                            {t('የመመዘኛ ስም', 'Criterion Name')}
                          </label>
                          <input
                            type="text"
                            value={item.label}
                            onChange={(e) => handleCriterionItemChange(idx, 'label', e.target.value)}
                            required
                            placeholder={t(`መመዘኛ ${idx + 1}`, `Criterion ${idx + 1}`)}
                            className={`w-full px-2.5 py-1 text-xs font-bold border ${color.border} rounded-xl bg-white ${color.focus} text-slate-800 shadow-2xs`}
                          />
                        </div>

                        <div>
                          <div className="flex justify-between items-center mb-0.5">
                            <label className="text-[10px] font-bold text-slate-600">
                              {t('መቶኛ ክብደት (%)', 'Weight (%)')}
                            </label>
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => handleStepCriterionWeight(idx, -5)}
                                className="px-1.5 py-0.5 rounded text-[10px] font-mono font-bold bg-slate-100 hover:bg-slate-200 text-slate-700 transition-colors cursor-pointer"
                                title={t('5% ቀንስ', 'Decrease 5%')}
                              >
                                -5%
                              </button>
                              <button
                                type="button"
                                onClick={() => handleStepCriterionWeight(idx, +5)}
                                className="px-1.5 py-0.5 rounded text-[10px] font-mono font-bold bg-emerald-100 hover:bg-emerald-200 text-emerald-800 transition-colors cursor-pointer"
                                title={t('5% ጨምር', 'Increase 5%')}
                              >
                                +5%
                              </button>
                            </div>
                          </div>
                          <input
                            type="number"
                            min="0"
                            max="100"
                            value={item.max}
                            onChange={(e) => handleCriterionItemChange(idx, 'max', e.target.value)}
                            required
                            className={`w-full px-2 py-1 text-xs font-mono font-black text-center border ${color.border} rounded-xl bg-white ${color.focus} text-slate-900 shadow-2xs`}
                          />
                        </div>
                      </div>
                    );
                  })}

                  {/* Add New Criterion Card in the horizontal row */}
                  <button
                    type="button"
                    onClick={() => handleAddCriterion()}
                    className="min-w-[175px] flex-shrink-0 rounded-2xl border-2 border-dashed border-emerald-300 hover:border-emerald-500 bg-emerald-50/50 hover:bg-emerald-100/60 transition-all flex flex-col items-center justify-center gap-1.5 p-3 text-emerald-800 font-bold text-xs cursor-pointer group"
                    title={t('አዲስ መመዘኛ ጨምር', 'Add New Criterion')}
                  >
                    <div className="w-8 h-8 rounded-full bg-emerald-100 group-hover:bg-emerald-200 flex items-center justify-center transition-colors">
                      <Plus className="w-4 h-4 text-emerald-800" />
                    </div>
                    <span>{t('+ መመዘኛ ጨምር', '+ Add Criterion')}</span>
                    <span className="text-[9px] font-normal text-slate-500">{t('ወደ ጎን ይታከላል', 'Added horizontally')}</span>
                  </button>
                </div>
              </div>
            )}

            {/* Keyboard Navigation Helper Banner (Desktop/Tablet) */}
            <div className="hidden md:flex bg-amber-50/90 border border-amber-300/80 rounded-2xl px-4 py-2.5 text-xs font-bold text-amber-950 flex-wrap items-center justify-between gap-2 shadow-2xs">
              <span className="flex items-center gap-2">
                <span className="bg-amber-200 text-amber-950 px-2.5 py-0.5 rounded-lg text-[10px] font-black uppercase tracking-wide">
                  ⌨️ {t('የክይቦርድ መርጃ', 'Keyboard Navigation')}
                </span>
                <span>
                  {t(
                    'በክይቦርድ ቀስቶች (ArrowUp, ArrowDown, ArrowLeft, ArrowRight, Enter, Tab) ወደ ጎን፣ ወደላይ እና ወደታች እያሳለፉ በቀላሉ መሙላት ይችላሉ!',
                    'Use Arrow keys, Enter, or Tab to move quickly across cells and rows!'
                  )}
                </span>
              </span>
              <span className="text-[10px] text-amber-800 font-semibold bg-white/80 px-2 py-0.5 rounded-md border border-amber-200">
                {t('ሲነኩት ቁጥሩ አውቶማቲክ ይደምቃል (Auto-selected)', 'Auto-selected on focus')}
              </span>
            </div>

            {/* Mobile horizontal-scroll hint (row-by-row table is active on all devices & browsers) */}
            <div className="md:hidden bg-amber-50/90 border border-amber-200 rounded-xl px-3 py-1.5 text-[11px] font-bold text-amber-950 flex items-center justify-between gap-2">
              <span>↔ {t('ውጤቶችን በመስመር ወደ ታች እና ወደ ጎን እያንሸራተቱ ይሙሉ', 'Scroll down row by row & swipe sideways for all scores')}</span>
            </div>

            {/* Universal Row-by-Row Grade Table (all mobile phones, computers & browsers) */}
            <div className="grade-entry-scroll max-h-[68vh] md:max-h-none border border-slate-200 rounded-2xl">
              <table className="grade-entry-table w-full text-left text-xs text-slate-600">
                <thead className="bg-slate-100 sticky top-0 text-slate-700 font-bold uppercase text-[10px] z-20">
                  <tr>
                    <th className="p-2 sm:p-2.5 border-b border-slate-200 bg-slate-100 whitespace-nowrap">{t('ተ.ቁ', 'No.')}</th>
                    <th className="p-2 sm:p-2.5 border-b border-slate-200 bg-slate-100 whitespace-nowrap">ID No</th>
                    <th className="p-2 sm:p-2.5 border-b border-slate-200 bg-slate-100 sticky left-0 z-30 shadow-[2px_0_5px_-2px_rgba(0,0,0,0.08)] max-w-[130px] sm:max-w-[220px] md:max-w-none truncate">{t('የተማሪ ስም', 'Student Name')}</th>
                      
                      {/* Dynamic Criteria Headers */}
                      {activeItems.map((item, idx) => {
                        const color = getCriterionColor(idx);
                        const critDisplay = formatCriterionLabel(item.label, lang);
                        return (
                          <th
                            key={item.id}
                            className={`p-2.5 border-b-2 ${color.headerBorder} ${color.headerBg} text-center min-w-[95px] relative group`}
                          >
                            <div className="flex flex-col items-center">
                              <div className="flex items-center gap-1 justify-center w-full">
                                <span className="font-bold truncate max-w-[70px]" title={critDisplay}>
                                  {critDisplay}
                                </span>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setBatchInitialCriterionId(item.id);
                                    setIsBatchFillOpen(true);
                                  }}
                                  className="opacity-70 group-hover:opacity-100 p-0.5 rounded text-amber-700 hover:text-amber-950 hover:bg-amber-100 transition-all cursor-pointer"
                                  title={t(`ለሙሉ ተማሪዎች '${item.label}' ተመሳሳይ ውጤት ሙላ`, `Batch fill '${critDisplay}' for all students`)}
                                >
                                  <Copy className="w-2.5 h-2.5" />
                                </button>
                                {activeItems.length > 1 && (
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      handleDirectRemoveCriterionFromTable(item.id, item.label);
                                    }}
                                    className="opacity-0 group-hover:opacity-100 p-0.5 rounded text-rose-600 hover:bg-rose-100 transition-opacity cursor-pointer"
                                    title={t(`'${item.label}' መመዘኛን ቀንስ/ሰርዝ`, `Remove '${critDisplay}' criterion`)}
                                  >
                                    <Trash2 className="w-3 h-3" />
                                  </button>
                                )}
                              </div>
                              <span className="text-[9px] font-mono font-black">({item.max}%)</span>
                            </div>
                          </th>
                        );
                      })}

                      {/* Quick Add Criterion Column Header Button */}
                      <th className="p-1 border-b-2 border-dashed border-emerald-300 bg-emerald-50/40 text-center w-14">
                        <button
                          type="button"
                          onClick={() => {
                            handleAddCriterion();
                            setIsSchemeModalOpen(true);
                          }}
                          className="w-full py-2 flex flex-col items-center justify-center text-emerald-800 hover:text-emerald-950 font-bold text-[9px] hover:bg-emerald-100/60 rounded-lg transition-colors cursor-pointer"
                          title={t('አዲስ መመዘኛ ጨምር', 'Add New Criterion')}
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>{t('ጨምር', 'Add')}</span>
                        </button>
                      </th>

                      {/* Total (100%) - Editable */}
                      <th className="p-2.5 border-b-2 border-emerald-600 bg-emerald-100 text-emerald-950 text-center w-22 font-black">
                        <div className="flex flex-col items-center">
                          <div className="flex items-center gap-1">
                            <span>{t('ድምር', 'Total')}</span>
                            <button
                              type="button"
                              onClick={() => {
                                setBatchInitialCriterionId('TOTAL');
                                setIsBatchFillOpen(true);
                              }}
                              className="p-0.5 rounded text-emerald-800 hover:bg-emerald-200 transition-colors cursor-pointer"
                              title={t('ለሙሉ ተማሪዎች ተመሳሳይ ድምር ውጤት (Total) ሙላ', 'Batch fill Total score for all students')}
                            >
                              <Copy className="w-2.5 h-2.5" />
                            </button>
                          </div>
                          <span className="text-[9px] text-emerald-800 font-mono">({totalActiveWeight}%) ✎</span>
                        </div>
                      </th>
                      {/* Letter Grade - Editable */}
                      <th className="p-2.5 border-b-2 border-amber-600 bg-amber-100 text-amber-950 text-center w-24 font-black">
                        <div className="flex flex-col items-center">
                          <div className="flex items-center gap-1">
                            <span>{t('ፊደል ደረጃ', 'Letter Grade')}</span>
                            <button
                              type="button"
                              onClick={() => {
                                setBatchInitialCriterionId('LETTER');
                                setIsBatchFillOpen(true);
                              }}
                              className="p-0.5 rounded text-amber-800 hover:bg-amber-200 transition-colors cursor-pointer"
                              title={t('ለሙሉ ተማሪዎች ተመሳሳይ ፊደል ደረጃ (Grade) ሙላ', 'Batch fill Letter Grade for all students')}
                            >
                              <Copy className="w-2.5 h-2.5" />
                            </button>
                          </div>
                          <span className="text-[9px] text-amber-800">{t('ምረጡ ✎', 'Select ✎')}</span>
                        </div>
                      </th>
                      {/* Meaning / Remark - Editable */}
                      <th className="p-2.5 border-b-2 border-sky-400 bg-sky-50 text-sky-950 text-center min-w-[130px] font-bold">
                        <div className="flex flex-col items-center">
                          <span>{t('ትርጉም / አስተያየት', 'Meaning / Remark')}</span>
                          <span className="text-[9px] text-slate-500">{t('ኤዲት ✎', 'Edit ✎')}</span>
                        </div>
                      </th>
                    </tr>
                  </thead>
                  <tbody ref={tbodyRef} className="divide-y divide-slate-100">
                    {enrolledStudents.map((s, idx) => (
                      <TeacherGradeDesktopRow
                        key={s.uid}
                        student={s}
                        rowIndex={idx}
                        breakdown={localGrades[s.uid]}
                        activeItems={activeItems}
                        totalActiveWeight={totalActiveWeight}
                        onCriterionScoreChange={handleCriterionScoreChange}
                        onCustomTotalChange={handleCustomTotalChange}
                        onCustomLetterChange={handleCustomLetterChange}
                        onCustomDescChange={handleCustomDescChange}
                        onCellKeyDown={handleCellKeyDown}
                      />
                    ))}
                  </tbody>
                </table>
              </div>

            <div className="pt-3 border-t flex flex-wrap justify-between items-center gap-3">
              <span className="text-xs text-slate-500 font-semibold">
                {t('የክፍሉ አማካይ ውጤት:', 'Class Average:')} <strong className="text-slate-800">{classAverage}%</strong> ({t(`${gradedCount} ከተማሪዎች ተሞልቷል`, `${gradedCount} students graded`)})
              </span>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleExportExcel}
                  className="bg-white hover:bg-emerald-50 text-emerald-950 border border-emerald-300 text-xs px-3.5 py-2.5 rounded-xl font-bold transition-all flex items-center gap-1.5 cursor-pointer shadow-2xs"
                  title={t('ኤክሴል አውርድ', 'Download Excel')}
                >
                  <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700" />
                  <span>{t('ኤክሴል (.xlsx)', 'Excel (.xlsx)')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setIsExcelUploadOpen(true)}
                  className="bg-white hover:bg-emerald-50 text-emerald-950 border border-emerald-300 text-xs px-3.5 py-2.5 rounded-xl font-bold transition-all flex items-center gap-1.5 cursor-pointer shadow-2xs"
                  title={t('ኤክሴል ጫን', 'Upload Excel')}
                >
                  <Upload className="w-3.5 h-3.5 text-emerald-700" />
                  <span>{t('ኤክሴል ጫን', 'Upload Excel')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setIsPdfModalOpen(true)}
                  className="bg-white hover:bg-cyan-50 text-cyan-950 border border-cyan-300 text-xs px-3.5 py-2.5 rounded-xl font-bold transition-all flex items-center gap-1.5 cursor-pointer shadow-2xs"
                  title={t('ይፋዊ ሰነድ / ፕዴፍ አትም', 'Print Official PDF Report')}
                >
                  <Printer className="w-3.5 h-3.5 text-cyan-700" />
                  <span>{t('ይፋዊ ሰነድ (PDF)', 'Official PDF')}</span>
                </button>
                <button
                  type="button"
                  onClick={handleClearCourse}
                  className="bg-slate-100 hover:bg-rose-50 text-slate-600 hover:text-rose-700 text-xs px-4 py-2.5 rounded-xl font-bold border border-slate-300 transition-colors cursor-pointer"
                >
                  {t('ውጤቶችን አጽዳ', 'Clear Grades')}
                </button>
                <button
                  onClick={handleSaveAll}
                  className="bg-emerald-700 hover:bg-emerald-800 text-white text-xs px-5 py-2.5 rounded-xl font-bold shadow-md transition-all flex items-center gap-2 cursor-pointer"
                >
                  <Save className="w-4 h-4" />
                  <span>{t('ውጤቶችን መዝግብ (Save All)', 'Save All Grades')}</span>
                </button>
              </div>
            </div>
          </div>
        </>
      )}

      {/* MODAL: Edit Assessment Criteria & Weights with Add/Remove capability (መመዘኛ ለመጨመርና ለመቀነስ) */}
      {isSchemeModalOpen && (
        <div className="fixed inset-0 bg-slate-950/75 backdrop-blur-xs z-50 flex items-center justify-center p-3 sm:p-5 overflow-y-auto">
          <div className="bg-white rounded-3xl shadow-2xl max-w-5xl w-full flex flex-col overflow-hidden border border-slate-200 my-auto animate-in fade-in zoom-in-95 duration-200">
            {/* Modal Header */}
            <div className="bg-gradient-to-r from-emerald-950 via-emerald-900 to-slate-900 text-white px-6 py-4 flex justify-between items-center border-b border-emerald-800">
              <div className="flex items-center gap-3">
                <div className="p-2 bg-emerald-700/60 rounded-xl shadow-inner">
                  <SlidersHorizontal className="w-5 h-5 text-amber-300" />
                </div>
                <div>
                  <h3 className="font-bold text-sm sm:text-base text-white flex items-center gap-2">
                    <span>{t('የውጤት መመዘኛዎችንና የመቶኛ ክብደት (%) ኤዲት ማድረጊያ', 'Edit Assessment Criteria & Weights (%)')}</span>
                    <span className="text-xs bg-amber-400 text-slate-950 font-black px-2 py-0.5 rounded-lg">
                      {t(`${editingItems.length} መመዘኛዎች`, `${editingItems.length} Criteria`)}
                    </span>
                  </h3>
                  <p className="text-xs text-emerald-200">
                    {t('ኮርስ:', 'Course:')} <span className="font-bold text-amber-300">{formatCourseTitle(activeCourse?.name, lang)}</span> ({formatProgram(activeCourse?.program, lang)})
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setIsSchemeModalOpen(false)}
                className="p-1.5 rounded-xl hover:bg-white/10 text-slate-300 hover:text-white transition-colors cursor-pointer"
                title={t('ዝጋ', 'Close')}
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Body */}
            <form onSubmit={handleSaveScheme} className="p-5 sm:p-6 space-y-4">
              {/* Toolbar: Add criterion button, quick chips, presets, auto-balance */}
              <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-3 bg-slate-50 p-3.5 rounded-2xl border border-slate-200 text-xs">
                <div className="space-y-1.5 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[11px] font-bold text-slate-700">{t('ፈጣን አብነቶች (Presets):', 'Quick Presets:')}</span>
                    <button
                      type="button"
                      onClick={() => handleApplyPreset('2')}
                      className="text-[10px] font-bold px-2 py-1 rounded-lg bg-white hover:bg-slate-100 text-slate-800 border border-slate-300 shadow-2xs cursor-pointer"
                    >
                      {t('2 መመዘኛ (40/60)', '2 Criteria (40/60)')}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleApplyPreset('3')}
                      className="text-[10px] font-bold px-2 py-1 rounded-lg bg-white hover:bg-slate-100 text-slate-800 border border-slate-300 shadow-2xs cursor-pointer"
                    >
                      {t('3 መመዘኛ (30/30/40)', '3 Criteria (30/30/40)')}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleApplyPreset('4')}
                      className="text-[10px] font-bold px-2 py-1 rounded-lg bg-white hover:bg-slate-100 text-slate-800 border border-slate-300 shadow-2xs cursor-pointer"
                    >
                      {t('4 መመዘኛ (20/20/30/30)', '4 Criteria (20/20/30/30)')}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleApplyPreset('5')}
                      className="text-[10px] font-bold px-2 py-1 rounded-lg bg-white hover:bg-slate-100 text-slate-800 border border-slate-300 shadow-2xs cursor-pointer"
                    >
                      {t('5 መመዘኛ (20/20/30/20/10)', '5 Criteria (20/20/30/20/10)')}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleApplyPreset('6')}
                      className="text-[10px] font-bold px-2 py-1 rounded-lg bg-white hover:bg-slate-100 text-slate-800 border border-slate-300 shadow-2xs cursor-pointer"
                    >
                      {t('6 መመዘኛ (15/15/10/25/25/10)', '6 Criteria (15/15/10/25/25/10)')}
                    </button>
                  </div>

                  {/* Quick-add chips */}
                  <div className="flex flex-wrap items-center gap-1.5 pt-1">
                    <span className="text-[10px] font-bold text-slate-500">{t('በቀጥታ ጨምር:', 'Quick Add:')}</span>
                    <button
                      type="button"
                      onClick={() => handleAddCriterion(t('አሳይመንት', 'Assignment'), 15)}
                      className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-emerald-50 hover:bg-emerald-100 text-emerald-900 border border-emerald-200 cursor-pointer"
                    >
                      + {t('አሳይመንት (15%)', 'Assignment (15%)')}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleAddCriterion(t('ፕሮጀክት', 'Project'), 15)}
                      className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-cyan-50 hover:bg-cyan-100 text-cyan-900 border border-cyan-200 cursor-pointer"
                    >
                      + {t('ፕሮጀክት (15%)', 'Project (15%)')}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleAddCriterion(t('የቡድን ስራ', 'Group Work'), 10)}
                      className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-purple-50 hover:bg-purple-100 text-purple-900 border border-purple-200 cursor-pointer"
                    >
                      + {t('የቡድን ስራ (10%)', 'Group Work (10%)')}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleAddCriterion(t('የተግባር ፈተና', 'Practical Exam'), 20)}
                      className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200 cursor-pointer"
                    >
                      + {t('የተግባር ፈተና (20%)', 'Practical Exam (20%)')}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleAddCriterion(t('የቤት ስራ', 'Homework'), 10)}
                      className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-indigo-50 hover:bg-indigo-100 text-indigo-900 border border-indigo-200 cursor-pointer"
                    >
                      + {t('የቤት ስራ (10%)', 'Homework (10%)')}
                    </button>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 self-stretch lg:self-auto justify-end">
                  {/* View Mode Toggle (ወደ ጎን vs ፍርግርግ) */}
                  <div className="inline-flex items-center bg-white border border-slate-300 rounded-xl p-0.5 shadow-2xs text-[11px] font-bold">
                    <button
                      type="button"
                      onClick={() => setModalViewMode('horizontal')}
                      className={`px-2.5 py-1 rounded-lg flex items-center gap-1 transition-colors cursor-pointer ${
                        modalViewMode === 'horizontal'
                          ? 'bg-emerald-700 text-white shadow-2xs'
                          : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                      }`}
                      title={t('መመዘኛዎችን ወደ ጎን (Horizontally) አሳይ', 'Show criteria horizontally')}
                    >
                      <MoveHorizontal className="w-3.5 h-3.5" />
                      <span>{t('ወደ ጎን', 'Horizontal')}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setModalViewMode('grid')}
                      className={`px-2.5 py-1 rounded-lg flex items-center gap-1 transition-colors cursor-pointer ${
                        modalViewMode === 'grid'
                          ? 'bg-emerald-700 text-white shadow-2xs'
                          : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                      }`}
                      title={t('መመዘኛዎችን በፍርግርግ (Grid) አሳይ', 'Show criteria in Grid')}
                    >
                      <LayoutGrid className="w-3.5 h-3.5" />
                      <span>{t('ፍርግርግ', 'Grid')}</span>
                    </button>
                  </div>

                  {modalViewMode === 'horizontal' && (
                    <div className="inline-flex items-center gap-1 bg-white border border-slate-300 rounded-xl p-0.5 shadow-2xs">
                      <button
                        type="button"
                        onClick={() => scrollHorizontal(modalScrollRef, 'left')}
                        className="p-1 rounded-lg text-slate-700 hover:text-emerald-900 hover:bg-slate-100 transition-colors cursor-pointer"
                        title={t('ወደ ግራ ሸብልል', 'Scroll Left')}
                      >
                        <ChevronLeft className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => scrollHorizontal(modalScrollRef, 'right')}
                        className="p-1 rounded-lg text-slate-700 hover:text-emerald-900 hover:bg-slate-100 transition-colors cursor-pointer"
                        title={t('ወደ ቀኝ ሸብልል', 'Scroll Right')}
                      >
                        <ChevronRight className="w-4 h-4" />
                      </button>
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={handleAutoBalance}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-300 font-bold text-xs transition-colors cursor-pointer shadow-2xs"
                    title={t('ድምሩ 100% እንዲሆን በራስ-ሰር አስማማ', 'Auto-balance total to 100%')}
                  >
                    <Sparkles className="w-3.5 h-3.5 text-amber-600" />
                    <span>{t('100% አስማማ', 'Balance 100%')}</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleRemoveLastCriterion}
                    disabled={editingItems.length <= 1}
                    className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-xl font-bold text-xs shadow-2xs transition-all ${
                      editingItems.length <= 1
                        ? 'bg-slate-200 text-slate-400 cursor-not-allowed'
                        : 'bg-rose-50 hover:bg-rose-100 text-rose-800 border border-rose-200 cursor-pointer'
                    }`}
                    title={t('የመጨረሻውን መመዘኛ ቀንስ', 'Remove Last Criterion')}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>{t('- መመዘኛ ቀንስ', '- Remove Criterion')}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleAddCriterion()}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-xs shadow-sm transition-all cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    <span>{t('+ መመዘኛ ጨምር', '+ Add Criterion')}</span>
                  </button>
                </div>
              </div>

              {/* Dynamic Assessment Criteria Laid Out Side-by-Side (ወደ ጎን) OR Grid */}
              <div
                ref={modalScrollRef}
                className={
                  modalViewMode === 'horizontal'
                    ? 'overflow-x-auto flex items-stretch gap-3.5 pb-3 pt-1 scrollbar-thin scroll-smooth'
                    : 'grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3.5 max-h-[50vh] overflow-y-auto p-1'
                }
              >
                {editingItems.map((item, idx) => {
                  const color = getCriterionColor(idx);
                  return (
                    <div
                      key={item.id}
                      className={`${
                        modalViewMode === 'horizontal'
                          ? 'min-w-[220px] max-w-[260px] flex-shrink-0'
                          : ''
                      } p-3.5 rounded-2xl bg-gradient-to-b from-white to-slate-50/50 border-2 ${color.border} shadow-2xs space-y-2.5 relative group`}
                    >
                      <div className="flex items-center justify-between">
                        <span className={`text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-md ${color.badge}`}>
                          {t(`መመዘኛ ${idx + 1}`, `Criterion ${idx + 1}`)}
                        </span>
                        
                        <div className="flex items-center gap-1.5">
                          <span className={`font-mono text-xs font-black ${color.text}`}>
                            {item.max}%
                          </span>

                          {/* Remove button (ቀንስ / አጥፋ) */}
                          <button
                            type="button"
                            onClick={() => handleRemoveCriterion(idx)}
                            disabled={editingItems.length <= 1}
                            className={`p-1 rounded-lg transition-colors cursor-pointer ${
                              editingItems.length <= 1
                                ? 'text-slate-300 cursor-not-allowed'
                                : 'text-slate-400 hover:text-rose-600 hover:bg-rose-50'
                            }`}
                            title={editingItems.length <= 1 ? t('ቢያንስ 1 መመዘኛ መኖር አለበት', 'At least 1 criterion is required') : t(`ይህን መመዘኛ (${item.label}) ቀንስ/አጥፋ`, `Remove (${formatCriterionLabel(item.label, lang)})`)}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      <div>
                        <label className="block text-[10px] font-bold text-slate-600 mb-1">
                          {t('የመመዘኛ ስም', 'Criterion Name')}
                        </label>
                        <input
                          type="text"
                          value={item.label}
                          onChange={(e) => handleCriterionItemChange(idx, 'label', e.target.value)}
                          required
                          placeholder={t(`መመዘኛ ${idx + 1}`, `Criterion ${idx + 1}`)}
                          className={`w-full px-2.5 py-1.5 text-xs font-bold border ${color.border} rounded-xl bg-white ${color.focus} text-slate-800 shadow-2xs`}
                        />
                      </div>

                      <div>
                        <div className="flex justify-between items-center mb-1">
                          <label className="text-[10px] font-bold text-slate-600">
                            {t('መቶኛ ክብደት (%)', 'Weight (%)')}
                          </label>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => handleStepCriterionWeight(idx, -5)}
                              className="px-1.5 py-0.5 rounded text-[10px] font-mono font-bold bg-slate-100 hover:bg-slate-200 text-slate-700 transition-colors cursor-pointer"
                              title={t('5% ቀንስ', 'Decrease 5%')}
                            >
                              -5%
                            </button>
                            <button
                              type="button"
                              onClick={() => handleStepCriterionWeight(idx, +5)}
                              className="px-1.5 py-0.5 rounded text-[10px] font-mono font-bold bg-emerald-100 hover:bg-emerald-200 text-emerald-800 transition-colors cursor-pointer"
                              title={t('5% ጨምር', 'Increase 5%')}
                            >
                              +5%
                            </button>
                          </div>
                        </div>
                        <input
                          type="number"
                          min="0"
                          max="100"
                          value={item.max}
                          onChange={(e) => handleCriterionItemChange(idx, 'max', e.target.value)}
                          required
                          className={`w-full px-2 py-1.5 text-xs font-mono font-black text-center border ${color.border} rounded-xl bg-white ${color.focus} text-slate-900 shadow-2xs`}
                        />
                      </div>
                    </div>
                  );
                })}

                {/* Big Card to add more criterion if needed */}
                <button
                  type="button"
                  onClick={() => handleAddCriterion()}
                  className={`${
                    modalViewMode === 'horizontal' ? 'min-w-[180px] flex-shrink-0' : ''
                  } p-3.5 rounded-2xl border-2 border-dashed border-emerald-300 hover:border-emerald-500 bg-emerald-50/40 hover:bg-emerald-50 transition-all flex flex-col items-center justify-center gap-2 min-h-[140px] text-emerald-800 font-bold text-xs cursor-pointer group`}
                >
                  <div className="w-8 h-8 rounded-full bg-emerald-100 group-hover:bg-emerald-200 flex items-center justify-center transition-colors">
                    <Plus className="w-5 h-5 text-emerald-800" />
                  </div>
                  <span>{t('+ አዲስ መመዘኛ ጨምር', '+ Add New Criterion')}</span>
                  <span className="text-[10px] font-normal text-slate-500">{t('ለምሳሌ፡ አሳይመንት፣ ፕሮጀክት', 'e.g., Assignment, Project')}</span>
                </button>
              </div>

              {/* Total Percentage Calculation Badge */}
              <div
                className={`p-3.5 rounded-2xl flex flex-col sm:flex-row justify-between items-start sm:items-center gap-2 text-xs font-bold transition-all ${
                  totalSchemeWeight === 100
                    ? 'bg-emerald-50 text-emerald-950 border border-emerald-300 shadow-xs'
                    : 'bg-amber-50 text-amber-950 border border-amber-300 shadow-xs'
                }`}
              >
                <div className="flex items-center gap-2">
                  <CheckCircle2 className={`w-4 h-4 ${totalSchemeWeight === 100 ? 'text-emerald-700' : 'text-amber-700'}`} />
                  <span>
                    {t('የመመዘኛዎቹ ድምር መቶኛ (Total Weight):', 'Total Weight of Criteria:')}{' '}
                    <strong className="text-slate-900 font-mono">
                      {editingItems.map((it) => it.max).join(' + ')}
                    </strong>
                  </span>
                </div>
                
                <div className="flex items-center gap-2">
                  <span className="font-mono text-sm sm:text-base font-black px-3 py-1 rounded-xl bg-white border border-slate-200 shadow-2xs">
                    = {totalSchemeWeight}% {totalSchemeWeight === 100 ? t('✓ (ትክክል - 100%)', '✓ (Valid - 100%)') : t('⚠️ (100% መሙላት ይመረጣል)', '⚠️ (100% recommended)')}
                  </span>

                  {totalSchemeWeight !== 100 && (
                    <button
                      type="button"
                      onClick={handleAutoBalance}
                      className="text-[11px] font-bold text-amber-800 underline hover:text-amber-950 cursor-pointer"
                    >
                      {t('100% አስማማ', 'Balance to 100%')}
                    </button>
                  )}
                </div>
              </div>

              {/* Footer buttons */}
              <div className="flex justify-between items-center pt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={handleResetSchemeToDefault}
                  className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-600 hover:text-slate-900 hover:bg-slate-100 px-3.5 py-2 rounded-xl transition-colors cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>{t('ወደ ነባሪ መልስ (Reset Default)', 'Reset to Default')}</span>
                </button>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setIsSchemeModalOpen(false)}
                    className="px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-xl cursor-pointer"
                  >
                    {t('ሰርዝ', 'Cancel')}
                  </button>
                  <button
                    type="submit"
                    className="inline-flex items-center gap-1.5 bg-emerald-800 hover:bg-emerald-900 text-white text-xs px-5 py-2.5 rounded-xl font-bold shadow-md hover:shadow-lg transition-all cursor-pointer"
                  >
                    <Check className="w-4 h-4" />
                    <span>{t('ቅንብሩን መዝግብ (Save Scheme)', 'Save Scheme')}</span>
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: Batch Score Fill (ተመሳሳይ ውጤት ለሁሉም መሙያ) */}
      {isBatchFillOpen && activeCourse && (
        <BatchScoreFillModal
          course={activeCourse}
          students={students}
          currentGrades={localGrades}
          initialCriterionId={batchInitialCriterionId}
          onApply={handleApplyBatchScores}
          onClose={() => {
            setIsBatchFillOpen(false);
            setBatchInitialCriterionId(undefined);
          }}
          showNotify={showNotify}
        />
      )}

      {/* MODAL: Excel Upload / Import */}
      {isExcelUploadOpen && activeCourse && (
        <ExcelUploadModal
          course={activeCourse}
          students={students}
          currentYear={currentYear}
          currentSemester={currentSemester}
          onApplyGrades={handleApplyImportedScores}
          onClose={() => setIsExcelUploadOpen(false)}
          showNotify={showNotify}
          canSyncCourseCriteria={Boolean(onUpdateCourse)}
        />
      )}

      {/* MODAL: Official Course Grade Report PDF / Printable View */}
      {isPdfModalOpen && activeCourse && (
        <CourseGradeReportPdfModal
          course={activeCourse}
          students={students}
          grades={localGrades}
          currentYear={currentYear}
          currentSemester={currentSemester}
          churchLogo={churchLogo}
          officialConfig={officialConfig}
          onClose={() => {
            setIsPdfModalOpen(false);
            setPdfAutoDownload(false);
          }}
          autoDownload={pdfAutoDownload}
        />
      )}

      {/* MODAL: Teacher Online Exam Builder & Auto-Grader */}
      {isExamManagerOpen && activeCourse && (
        <TeacherExamManagerModal
          course={activeCourse}
          students={students}
          enrolledStudents={enrolledStudents}
          exams={activeCourseExams}
          examKeysByExamId={examKeysByExamId}
          submissions={examSubmissions}
          grades={localGrades}
          currentYear={currentYear}
          currentSemester={currentSemester}
          onSaveGrades={onSaveGrades}
          onExamSaved={(ex, key) => onExamSaved?.(ex, key)}
          onExamDeleted={(id) => onExamDeleted?.(id)}
          onExamKeysLoaded={(keys) => onExamKeysLoaded?.(keys)}
          onSubmissionUpserted={(sub) => onExamSubmissionUpserted?.(sub)}
          onSubmissionDeleted={(subId) => onExamSubmissionDeleted?.(subId)}
          showNotify={showNotify}
          onClose={() => setIsExamManagerOpen(false)}
        />
      )}
        </>
      )}
    </div>
  );
};
