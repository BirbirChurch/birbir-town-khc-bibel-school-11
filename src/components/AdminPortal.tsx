import React, { useRef, useState } from 'react';
import {
  Shield,
  Lock,
  Unlock,
  Key,
  GraduationCap,
  Download,
  Upload,
  RotateCcw,
  Users,
  BookOpen,
  Award,
  CheckCircle2,
  FileSpreadsheet,
  Edit,
  Trash2,
  Cloud,
  RefreshCw,
  UploadCloud,
  ExternalLink,
  Image as ImageIcon,
  UserPlus,
  Eye,
  EyeOff,
  Copy,
  Check,
  Printer,
  Search,
  AlertTriangle,
  UserCheck,
  UserX,
  X,
  Sparkles,
  Save,
  ShieldAlert,
  History,
  Calendar,
  Plus,
  BarChart3,
  FileCode,
  Ban,
  Globe,
  Link2,
  ShieldCheck,
  IdCard,
  Mail,
  MapPin,
  Monitor,
  Smartphone,
  Send,
  Radio,
  Clock,
  MessageSquare,
  Building2,
  Wallet,
  Megaphone,
  Library
} from 'lucide-react';
import { ActiveSessionRecord, GradingScaleItem, Student, Course, GradeBreakdown, LibraryBook, LibraryLoan, OfficialSignaturesConfig, ProgramType, SchoolAnnouncement, SemesterReleaseConfig, FailedLoginAlert, FailedLoginReason, BlockedBrowserRecord, TeacherProfile, StudentFeePayment, FinancialLedgerEntry } from '../types.ts';
import { EmailProviderStatus, SmsProviderStatus, TelegramProviderStatus, TelegramStudentBotStatus, testTelegramStudentBot, SchoolEmailRecipient } from '../utils/clientContext.ts';
import { OFFICIAL_GRADING_SCALE, generateTeacherKey, DEFAULT_STUDENT_PASSKEYS, generateStudentPasskey } from '../data/initialData.ts';
import { sortStudentsByAmharicName } from '../utils/amharicSort.ts';
import { StudentCredentialsModal } from './StudentCredentialsModal.tsx';
import { FirebaseConnectionReport } from '../services/firebaseSync.ts';
import { DEFAULT_CHURCH_LOGO } from '../assets/logo.ts';
import { OfficialSignaturesManager } from './OfficialSignaturesManager.tsx';
import { ExcelUploadModal } from './ExcelUploadModal.tsx';
import { CourseGradeReportPdfModal } from './CourseGradeReportPdfModal.tsx';
import { exportCourseGradesToExcel, exportMasterSemesterGradeSheetToExcel, ExcelApplyMeta } from '../utils/excelUtils.ts';
import { getCourseAssessmentItems, getCriterionScore, getEffectiveGradeValues, getGradeKey, isStudentEnrolledInCourse, resolveGradeBreakdown } from '../utils/gradeCalculations.ts';
import { getCriterionColor } from './TeacherPortal.tsx';
import { StandardGradeDesktopRow } from './GradeEntryRows.tsx';
import { printElementDirectly } from '../utils/pdfExport.ts';
import { GraduationManager } from './GraduationManager.tsx';
import { MasterGradeReportPdfModal } from './MasterGradeReportPdfModal.tsx';
import { AdminAnalytics } from './AdminAnalytics.tsx';
import { compressImage } from '../utils/imageCompressor.ts';
import { isSampleCourse } from './SampleCoursesModal.tsx';
import { TeacherAllocationManager } from './TeacherAllocationManager.tsx';
import { SemesterReleaseControl } from './SemesterReleaseControl.tsx';
import { TeacherProfilesManager } from './TeacherProfilesManager.tsx';
import { SendEmailModal } from './SendEmailModal.tsx';
import { FinanceManager } from './FinanceManager.tsx';
import { StudentAnnouncementsManager } from './StudentAnnouncementsManager.tsx';
import { SelectiveStudentsManager } from './SelectiveStudentsManager.tsx';
import { PortalAiSearchPanel } from './PortalAiSearchPanel.tsx';
import { LibraryManager } from './LibraryManager.tsx';
import {
  useLanguage,
  formatProgram,
  formatGender,
  formatSemester,
  formatCalendarYear,
  formatYearLevel,
  formatGradeDesc,
  formatCriterionLabel,
  formatGradStatus,
  formatDegreeTrack,
  formatTeacherDisplay,
  formatCourseTitle,
  formatSchedule,
  formatRole,
  formatStudentName
} from '../utils/i18n.tsx';

interface AdminPortalProps {
  systemLocked: boolean;
  onToggleLock: () => void;
  userPasswords: Record<string, string>;
  onOpenPasswordModal: (userKey: string, displayName: string) => void;
  students: Student[];
  courses: Course[];
  teachers: string[];
  grades: Record<string, GradeBreakdown>;
  currentYear: string;
  currentSemester: string;
  gradePublished: boolean;
  onToggleGradePublication: () => void;
  semesterRelease?: SemesterReleaseConfig;
  onToggleSemesterRelease?: (key: string, value?: boolean) => void;
  onToggleAllSemestersRelease?: (value: boolean) => void;
  onOpenReleaseManager?: () => void;
  onOpenArchiveModal?: () => void;
  onOpenJsonReaderModal?: () => void;
  onExportData: () => void;
  onImportData: (jsonData: string) => void;
  onResetDefaults: () => void;
  onSelectPrintTranscript: (student: Student) => void;
  onSelectIdCard?: (student: Student) => void;
  onSwitchView: (view: 'ADMIN' | 'DEAN' | 'REGISTRAR' | 'TEACHER' | 'STUDENT') => void;
  firebaseReport: FirebaseConnectionReport | null;
  isTestingFirebase: boolean;
  onTestFirebaseConnection: () => Promise<void>;
  onOpenFirebaseModal: () => void;
  onPushAllToFirebase: () => Promise<void>;
  churchLogo: string;
  onUpdateChurchLogo: (newLogo: string) => void;
  onAddTeacher?: (newTeacherName: string, customKey?: string) => void;
  onDeleteTeacher?: (teacherName: string) => void;
  onToggleTeacherLock?: (teacherName: string) => void;
  onBatchGenerateTeacherKeys?: () => void;
  onSaveQuickPassword?: (userKey: string, newPass: string) => void;
  showNotify?: (msg: string, type?: 'success' | 'error' | 'warning' | 'info') => void;
  officialConfig: OfficialSignaturesConfig;
  onSaveOfficialConfig: (updated: OfficialSignaturesConfig) => void;
  onClearAllGrades?: () => void;
  onSaveGrades?: (updatedGrades: Record<string, GradeBreakdown>) => void;
  onYearChange?: (year: string) => void;
  onSemesterChange?: (sem: string) => void;
  onAddAcademicYear?: (year: string) => void;
  availableYears?: string[];
  onUpdateStudents?: (updatedStudents: Student[]) => void;
  studentPdfPrintAllowed?: boolean;
  onToggleStudentPdfPrint?: () => void;
  onOpenAddStudent?: () => void;
  onOpenAddSelectiveStudent?: () => void;
  onOpenEditStudent?: (student: Student) => void;
  onDeleteStudent?: (studentUid: string) => void;
  onSaveCourses?: (updatedCourses: Course[]) => void;
  onOpenAddCourse?: () => void;
  onOpenEditCourse?: (course: Course) => void;
  onDeleteCourse?: (courseId: string) => void;
  onOpenSampleCoursesModal?: () => void;
  onQuickAssignTeacher?: (courseId: string, newTeacher: string) => void;
  onBatchDeleteCourses?: (courseIds: string[]) => void;
  securityAlerts?: FailedLoginAlert[];
  onMarkSecurityAlertRead?: (id: string) => void;
  onMarkAllSecurityAlertsRead?: () => void;
  onDeleteSecurityAlert?: (id: string) => void;
  onClearAllSecurityAlerts?: () => void;
  focusSecurityAlertsToken?: number;
  blockedBrowsers?: BlockedBrowserRecord[];
  currentBrowserId?: string;
  autoBlockThreshold?: number;
  onBlockBrowserFromAlert?: (alert: FailedLoginAlert) => void;
  onToggleBrowserBlock?: (record: BlockedBrowserRecord) => void;
  onDeleteBlockedBrowser?: (browserId: string) => void;
  onChangeAutoBlockThreshold?: (threshold: number) => void;
  activeSessions?: ActiveSessionRecord[];
  currentSessionId?: string;
  emailProviderStatus?: EmailProviderStatus;
  smsProviderStatus?: SmsProviderStatus;
  telegramProviderStatus?: TelegramProviderStatus;
  onSendTestAdminEmail?: () => Promise<void> | void;
  onSendTestAdminSms?: () => Promise<void> | void;
  onSendTestAdminTelegram?: () => Promise<void> | void;
  onRetrySecurityAlert?: (alert: FailedLoginAlert) => Promise<void> | void;
  onBlockBrowserFromSession?: (session: ActiveSessionRecord) => void;
  onDeleteActiveSession?: (sessionId: string) => void;
  teacherProfiles?: TeacherProfile[];
  onSaveTeacherProfile?: (profile: TeacherProfile) => Promise<void> | void;
  feePayments?: StudentFeePayment[];
  ledgerEntries?: FinancialLedgerEntry[];
  onSaveFeePayment?: (payment: StudentFeePayment) => Promise<void> | void;
  onDeleteFeePayment?: (paymentId: string) => Promise<void> | void;
  onSaveLedgerEntry?: (entry: FinancialLedgerEntry) => Promise<void> | void;
  onDeleteLedgerEntry?: (entryId: string) => Promise<void> | void;
  announcements?: SchoolAnnouncement[];
  onSaveAnnouncement?: (ann: SchoolAnnouncement) => Promise<void> | void;
  onDeleteAnnouncement?: (id: string) => Promise<void> | void;
  adminDisplayName?: string;
  telegramBotStatus?: TelegramStudentBotStatus;
  libraryBooks?: LibraryBook[];
  libraryLoans?: LibraryLoan[];
  onSaveLibraryBook?: (book: LibraryBook) => Promise<void> | void;
  onBatchImportLibraryBooks?: (books: LibraryBook[]) => Promise<void> | void;
  onDeleteLibraryBook?: (bookId: string) => Promise<void> | void;
  onIssueLibraryLoan?: (loan: LibraryLoan, updatedBook: LibraryBook) => Promise<void> | void;
  onReturnLibraryLoan?: (loan: LibraryLoan, updatedBook?: LibraryBook) => Promise<void> | void;
  onDeleteLibraryLoan?: (loanId: string) => Promise<void> | void;
}

export const AdminPortal: React.FC<AdminPortalProps> = ({
  systemLocked,
  onToggleLock,
  userPasswords,
  onOpenPasswordModal,
  students,
  courses,
  teachers,
  grades,
  currentYear,
  currentSemester,
  gradePublished,
  onToggleGradePublication,
  semesterRelease,
  onToggleSemesterRelease,
  onToggleAllSemestersRelease,
  studentPdfPrintAllowed,
  onToggleStudentPdfPrint,
  onOpenReleaseManager,
  onOpenArchiveModal,
  onOpenJsonReaderModal,
  onExportData,
  onImportData,
  onResetDefaults,
  onSelectPrintTranscript,
  onSelectIdCard,
  onSwitchView,
  firebaseReport,
  isTestingFirebase,
  onTestFirebaseConnection,
  onOpenFirebaseModal,
  onPushAllToFirebase,
  churchLogo,
  onUpdateChurchLogo,
  onAddTeacher,
  onDeleteTeacher,
  onToggleTeacherLock,
  onBatchGenerateTeacherKeys,
  onSaveQuickPassword,
  showNotify,
  officialConfig,
  onSaveOfficialConfig,
  onClearAllGrades,
  onSaveGrades,
  onYearChange,
  onSemesterChange,
  onAddAcademicYear,
  availableYears = ['2019', '2020', '2021', '2022', '2023', '2024', '2025', '2026', '2027', '2028', '2029', '2030'],
  onUpdateStudents,
  onOpenAddStudent,
  onOpenAddSelectiveStudent,
  onOpenEditStudent,
  onDeleteStudent,
  onSaveCourses,
  onOpenAddCourse,
  onOpenEditCourse,
  onDeleteCourse,
  onOpenSampleCoursesModal,
  onQuickAssignTeacher,
  onBatchDeleteCourses,
  securityAlerts = [],
  onMarkSecurityAlertRead,
  onMarkAllSecurityAlertsRead,
  onDeleteSecurityAlert,
  onClearAllSecurityAlerts,
  focusSecurityAlertsToken = 0,
  blockedBrowsers = [],
  currentBrowserId = '',
  autoBlockThreshold = 0,
  onBlockBrowserFromAlert,
  onToggleBrowserBlock,
  onDeleteBlockedBrowser,
  onChangeAutoBlockThreshold,
  activeSessions = [],
  currentSessionId = '',
  emailProviderStatus,
  smsProviderStatus,
  telegramProviderStatus,
  onSendTestAdminEmail,
  onSendTestAdminSms,
  onSendTestAdminTelegram,
  onRetrySecurityAlert,
  onBlockBrowserFromSession,
  onDeleteActiveSession,
  teacherProfiles = [],
  onSaveTeacherProfile,
  feePayments = [],
  ledgerEntries = [],
  onSaveFeePayment,
  onDeleteFeePayment,
  onSaveLedgerEntry,
  onDeleteLedgerEntry,
  announcements = [],
  onSaveAnnouncement,
  onDeleteAnnouncement,
  adminDisplayName = 'Super Admin',
  telegramBotStatus,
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
  const [adminTab, setAdminTab] = useState<'ai_search' | 'security' | 'academic_calendar' | 'teachers' | 'teacher_profiles' | 'courses' | 'students' | 'selective_dropouts' | 'finance' | 'announcements' | 'library' | 'graduation' | 'analytics' | 'official_signatures'>('security');
  const [emailModalRecipients, setEmailModalRecipients] = useState<SchoolEmailRecipient[] | null>(null);
  const [alertFilter, setAlertFilter] = useState<'all' | 'unread'>('all');
  const [isTestingStudentBot, setIsTestingStudentBot] = useState(false);
  const [studentBotLiveOverride, setStudentBotLiveOverride] = useState<TelegramStudentBotStatus | null>(null);
  const effectiveStudentBotStatus = studentBotLiveOverride || telegramBotStatus;
  const [sessionFilter, setSessionFilter] = useState<'online' | 'all'>('online');
  const [isSendingTestEmail, setIsSendingTestEmail] = useState(false);
  const [isSendingTestSms, setIsSendingTestSms] = useState(false);
  const [isSendingTestTelegram, setIsSendingTestTelegram] = useState(false);
  const [retryingAlertId, setRetryingAlertId] = useState<string | null>(null);
  const securityAlertsSectionRef = useRef<HTMLDivElement | null>(null);

  const unreadSecurityAlerts = React.useMemo(
    () => securityAlerts.filter((a) => !a.read),
    [securityAlerts]
  );

  const onlineSessions = React.useMemo(() => {
    const now = Date.now();
    return activeSessions.filter((s) => s.active && now - s.lastSeenMs < 180000);
  }, [activeSessions]);

  const blockedBrowserMap = React.useMemo(() => {
    const map = new Map<string, BlockedBrowserRecord>();
    blockedBrowsers.forEach((b) => map.set(b.browserId, b));
    return map;
  }, [blockedBrowsers]);

  const activeBlockedBrowsersCount = React.useMemo(
    () => blockedBrowsers.filter((b) => b.blocked).length,
    [blockedBrowsers]
  );

  React.useEffect(() => {
    if (focusSecurityAlertsToken > 0) {
      setAdminTab('security');
      setTimeout(() => {
        securityAlertsSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 100);
    }
  }, [focusSecurityAlertsToken]);

  const formatAlertReason = (reason: FailedLoginReason) => {
    switch (reason) {
      case 'WRONG_PASSWORD':
        return t('የተሳሳተ የይለፍ ቃል (በውሸት ሙከራ)', 'Wrong Password (Unauthorized Attempt)');
      case 'WRONG_PASSKEY':
        return t('የተሳሳተ ሚስጥር ቁጥር / ቁልፍ', 'Invalid Passkey');
      case 'INVALID_STUDENT_ID':
        return t('ያልታወቀ የተማሪ መለያ ቁጥር', 'Unknown Student ID');
      case 'LOCKED_ACCOUNT':
        return t('በታገደ መለያ የመግባት ሙከራ', 'Attempt on Locked Account');
      case 'SYSTEM_LOCKED':
        return t('ሲስተሙ ተቆልፎ እያለ የመግባት ሙከራ', 'Attempt During Maintenance Lock');
      case 'BLOCKED_BROWSER_ATTEMPT':
        return t('የታገደ ብሮዘር እንደገና ለመግባት ሞክሯል', 'Blocked Browser Access Attempt');
      case 'BRUTE_FORCE_ATTEMPT':
        return t('ተደጋጋሚ የጥቃት መግባት ሙከራ', 'Repeated Brute-Force Login Attempt');
      case 'SUSPICIOUS_ACTIVITY':
        return t('አሳሳቢ / ወሳኝ የስርዓት ለውጥ ወይም ጥቃት ሙከራ', 'Suspicious / Critical System Activity');
      default:
        return reason;
    }
  };

  const formatAlertTarget = (alert: FailedLoginAlert) => {
    if (alert.attemptedTarget === 'TEACHER_PORTAL') {
      return t('የመምህር መግቢያ (ያልተገኘ ቁልፍ)', 'Instructor Portal (Unmatched Key)');
    }
    if (alert.attemptedTarget === 'STUDENT_PORTAL') {
      return t('የተማሪ መግቢያ', 'Student Portal');
    }
    if (alert.attemptedTarget === 'admin' || alert.attemptedTarget === 'dean' || alert.attemptedTarget === 'registrar') {
      return formatRole(alert.role, lang);
    }
    return alert.attemptedTarget;
  };
  const [teacherSearchTerm, setTeacherSearchTerm] = useState('');
  const [teacherFilter, setTeacherFilter] = useState<'all' | 'active' | 'locked'>('all');
  const [showKeys, setShowKeys] = useState<Record<string, boolean>>({});
  const [showAllKeys, setShowAllKeys] = useState(false);
  const [copiedTeacher, setCopiedTeacher] = useState<string | null>(null);
  const [copiedAll, setCopiedAll] = useState(false);

  // Student Passkeys & Credentials State
  const [showStudentCredentialsModal, setShowStudentCredentialsModal] = useState(false);
  const [showStudentKeys, setShowStudentKeys] = useState<Record<string, boolean>>({});
  const [copiedStudentUid, setCopiedStudentUid] = useState<string | null>(null);

  // Academic Year Creation State
  const [newYearInput, setNewYearInput] = useState('');
  const [showAddYearModal, setShowAddYearModal] = useState(false);

  const handleCreateYear = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newYearInput.trim();
    if (!clean) return;
    if (availableYears.includes(clean)) {
      showNotify?.(t(`የትምህርት ዘመን ${clean} አስቀድሞ አለ!`, `Academic year ${clean} already exists!`), 'warning');
      return;
    }
    onAddAcademicYear?.(clean);
    onYearChange?.(clean);
    setNewYearInput('');
    setShowAddYearModal(false);
    showNotify?.(
      t(
        `አዲስ የትምህርት ዘመን (${clean} ዓ.ም - ኢ.ዘ.አ) በዋና አድሚን ውሳኔ ተጨምሯል!`,
        `New academic year (${formatCalendarYear(clean, 'en')}) added by Super Admin!`
      ),
      'success'
    );
  };

  const [adminSelectedCourseId, setAdminSelectedCourseId] = useState<string>(courses[0]?.id || '');
  const [isExcelUploadOpen, setIsExcelUploadOpen] = useState(false);
  const [isPdfModalOpen, setIsPdfModalOpen] = useState(false);
  const [isMasterPdfOpen, setIsMasterPdfOpen] = useState(false);
  const [adminLocalGrades, setAdminLocalGrades] = useState<Record<string, GradeBreakdown>>({});

  // Admin Students Tab Filters
  const [adminStudentSearch, setAdminStudentSearch] = useState('');
  const [adminStudentProgFilter, setAdminStudentProgFilter] = useState<'ALL' | ProgramType>('ALL');
  const [adminStudentYearFilter, setAdminStudentYearFilter] = useState<'ALL' | number>('ALL');
  const [adminStudentStatusFilter, setAdminStudentStatusFilter] = useState<'ALL' | 'ACTIVE' | 'CANDIDATE' | 'GRADUATED'>('ALL');
  const adminSelectedCourse = React.useMemo(
    () => courses.find((c) => c.id === adminSelectedCourseId) || courses[0],
    [courses, adminSelectedCourseId]
  );
  const adminEnrolledStudents = React.useMemo(
    () => (adminSelectedCourse ? students.filter((s) => isStudentEnrolledInCourse(s, adminSelectedCourse)) : []),
    [adminSelectedCourse, students]
  );

  React.useEffect(() => {
    if (!adminSelectedCourse) return;
    const courseYear = adminSelectedCourse.academicYear || currentYear;
    const courseSem = adminSelectedCourse.semester || currentSemester;
    const initial: Record<string, GradeBreakdown> = {};
    adminEnrolledStudents.forEach((s) => {
      initial[s.uid] = resolveGradeBreakdown(grades, s.uid, adminSelectedCourse.id, courseYear, courseSem, s.id);
    });
    setAdminLocalGrades(initial);
  }, [adminSelectedCourseId, adminSelectedCourse?.id, adminEnrolledStudents.length, grades, currentYear, currentSemester]);

  // Export course grades to Excel (.xlsx) for Admin
  const handleExportAdminCourseExcel = () => {
    if (!adminSelectedCourse) return;
    exportCourseGradesToExcel(
      adminSelectedCourse,
      adminEnrolledStudents,
      adminLocalGrades,
      currentYear,
      currentSemester
    );
    showNotify?.(
      t(
        `የ${adminSelectedCourse.name} ውጤት ኤክሴል ሰነድ (.xlsx) በስኬት ወርዷል!`,
        `"${formatCourseTitle(adminSelectedCourse.name, lang)}" grades Excel (.xlsx) exported!`
      ),
      'success'
    );
  };

  // Apply imported Excel scores for Admin with instant persistence
  const handleApplyAdminImportedScores = (
    scoresByUid: Record<string, Record<string, number>>,
    meta?: ExcelApplyMeta
  ) => {
    if (!adminSelectedCourse) return;
    const targetYear = adminSelectedCourse.academicYear || currentYear;
    const targetSem = adminSelectedCourse.semester || currentSemester;

    const nextLocal = { ...adminLocalGrades };
    const updatedGlobal = { ...grades };

    Object.entries(scoresByUid).forEach(([uid, newScores]) => {
      const studentObj = students.find((s) => s.uid === uid || s.id === uid);
      const studentId = studentObj?.id || uid;

      const current = nextLocal[uid] || resolveGradeBreakdown(grades, uid, adminSelectedCourse.id, targetYear, targetSem, studentId);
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

      nextLocal[uid] = updatedBreakdown;

      const keyByUid = getGradeKey(uid, adminSelectedCourse.id, targetYear, targetSem);
      const keyById = getGradeKey(studentId, adminSelectedCourse.id, targetYear, targetSem);
      const directKey = `${uid}_${adminSelectedCourse.id}`;

      updatedGlobal[keyByUid] = updatedBreakdown;
      updatedGlobal[keyById] = updatedBreakdown;
      updatedGlobal[directKey] = updatedBreakdown;
      if (targetYear === currentYear && targetSem === currentSemester) {
        const defaultYearKey = getGradeKey(uid, adminSelectedCourse.id, currentYear, currentSemester);
        updatedGlobal[defaultYearKey] = updatedBreakdown;
      }
    });

    setAdminLocalGrades(nextLocal);
    if (onSaveGrades) {
      onSaveGrades(updatedGlobal);
    }
    try {
      localStorage.setItem('bk_grades', JSON.stringify(updatedGlobal));
    } catch (_) {}

    showNotify?.(
      t(
        `የ${Object.keys(scoresByUid).length} ተማሪዎች ውጤት ከኤክሴል በስኬት ተመዝግቧል!`,
        `Imported and saved Excel scores for ${Object.keys(scoresByUid).length} students!`
      ),
      'success'
    );
  };

  // Save modified course grades for Admin
  const handleSaveAdminGrades = () => {
    if (!adminSelectedCourse || !onSaveGrades) return;
    const targetYear = adminSelectedCourse.academicYear || currentYear;
    const targetSem = adminSelectedCourse.semester || currentSemester;

    const updated = { ...grades };
    adminEnrolledStudents.forEach((s) => {
      const breakdown = adminLocalGrades[s.uid] || { p1: 0, p2: 0, mid: 0, final: 0, att: 0 };
      const keyByUid = getGradeKey(s.uid, adminSelectedCourse.id, targetYear, targetSem);
      const keyById = getGradeKey(s.id, adminSelectedCourse.id, targetYear, targetSem);
      const directKey = `${s.uid}_${adminSelectedCourse.id}`;

      updated[keyByUid] = breakdown;
      updated[keyById] = breakdown;
      updated[directKey] = breakdown;
      if (targetYear === currentYear && targetSem === currentSemester) {
        const defaultYearKey = getGradeKey(s.uid, adminSelectedCourse.id, currentYear, currentSemester);
        updated[defaultYearKey] = breakdown;
      }
    });

    onSaveGrades(updated);
    try {
      localStorage.setItem('bk_grades', JSON.stringify(updated));
    } catch (_) {}
    showNotify?.(t('የተስተካከሉት ውጤቶች በስኬት ተመዝግበዋል!', 'Updated grades saved successfully!'), 'success');
  };

  // Handle cell edit for Admin
  const handleAdminScoreChange = React.useCallback((
    studentUid: string,
    itemId: string,
    val: string,
    maxVal: number,
    itemIndex: number
  ) => {
    const clean = val.trim();
    let num = clean === '' ? 0 : parseFloat(clean);
    if (isNaN(num)) num = 0;
    if (num < 0) num = 0;
    if (num > maxVal) num = maxVal;

    setAdminLocalGrades((prev) => {
      const current = prev[studentUid] || { p1: 0, p2: 0, mid: 0, final: 0, att: 0 };
      const currentScores = current.scores ? { ...current.scores } : {};
      currentScores[itemId] = num;

      return {
        ...prev,
        [studentUid]: {
          ...current,
          scores: currentScores,
          p1: itemIndex === 0 ? num : (currentScores['p1'] ?? current.p1),
          p2: itemIndex === 1 ? num : (currentScores['p2'] ?? current.p2),
          mid: itemIndex === 2 ? num : (currentScores['mid'] ?? current.mid),
          final: itemIndex === 3 ? num : (currentScores['final'] ?? current.final),
          att: itemIndex === 4 ? num : (currentScores['att'] ?? current.att)
        }
      };
    });
  }, []);

  const adminTbodyRef = React.useRef<HTMLTableSectionElement | null>(null);
  const adminRowCountRef = React.useRef(adminEnrolledStudents.length);
  adminRowCountRef.current = adminEnrolledStudents.length;
  const adminColCountRef = React.useRef(5);
  adminColCountRef.current = adminSelectedCourse ? getCourseAssessmentItems(adminSelectedCourse).length : 5;

  const handleAdminCellKeyDown = React.useCallback(
    (e: React.KeyboardEvent<HTMLElement>, r: number, c: number) => {
      const maxRows = adminRowCountRef.current;
      const maxCols = adminColCountRef.current;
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
        if (input.selectionStart === null || input.selectionStart === input.value.length) {
          e.preventDefault();
          nextC = Math.min(maxCols - 1, c + 1);
        }
      } else if (e.key === 'ArrowLeft') {
        const input = e.currentTarget as HTMLInputElement;
        if (input.selectionStart === null || input.selectionStart === 0) {
          e.preventDefault();
          nextC = Math.max(0, c - 1);
        }
      } else {
        return;
      }

      if (nextR === r && nextC === c) return;

      const rowEl = adminTbodyRef.current?.rows[nextR];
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
  const [showAddTeacherModal, setShowAddTeacherModal] = useState(false);
  const [newTeacherName, setNewTeacherName] = useState('');
  const [newTeacherCustomKey, setNewTeacherCustomKey] = useState('');
  const [showPrintCredentialsModal, setShowPrintCredentialsModal] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const logoInputRef = useRef<HTMLInputElement>(null);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (event) => {
      const content = event.target?.result as string;
      if (content) {
        onImportData(content);
      }
    };
    reader.readAsText(file);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressImage(file, 512, 0.88, true);
      onUpdateChurchLogo(compressed);
    } catch (err) {
      const reader = new FileReader();
      reader.onload = (event) => {
        const dataUrl = event.target?.result as string;
        if (dataUrl) {
          onUpdateChurchLogo(dataUrl);
        }
      };
      reader.readAsDataURL(file);
    }
    if (logoInputRef.current) logoInputRef.current.value = '';
  };

  const coreRoles = [
    { key: 'admin', name: t('አድሚን (Admin)', 'Super Admin'), username: 'admin' },
    { key: '_admin_telegram_pin', name: t('የዋና አድሚን ቴሌግራም ምስጢር ቁጥር (Telegram Admin PIN)', 'Super Admin Telegram Secret PIN'), username: 'telegram_admin' },
    { key: 'dean', name: t('ዋና ዲን (Academic Dean)', 'Academic Dean'), username: 'dean' },
    { key: 'registrar', name: t('ሪጅስተራል (Registrar)', 'Registrar'), username: 'registrar' }
  ];

  return (
    <div className="space-y-4 sm:space-y-6 no-print">
      {/* Top Banner & Maintenance Mode */}
      <div className="bg-white p-4 sm:p-6 rounded-3xl shadow-sm border border-slate-200/80 flex flex-col lg:flex-row justify-between items-start lg:items-center gap-4">
        <div>
          <h2 className="text-lg sm:text-2xl font-bold text-slate-800 flex items-center gap-2">
            <Shield className="w-6 h-6 sm:w-7 sm:h-7 text-emerald-800 shrink-0" />
            <span>{t('የአድሚን ጠቅላይ መቆጣጠሪያ ፖርታል (Super Admin)', 'Super Admin Control Portal')}</span>
          </h2>
          <p className="text-xs sm:text-sm text-slate-500 mt-1">
            {t(
              'ሁሉንም ሌሎች ገጾች (ዲን፣ ሪጅስተራል፣ መምህራን እና ተማሪዎች) ሙሉ በሙሉ የመቆጣጠርና የማስተዳደር ስልጣን',
              'Full administrative authority over Dean, Registrar, Instructor, and Student portals'
            )}
          </p>
        </div>

        {/* Lock Switch & Action Controls */}
        <div className="flex flex-wrap items-center gap-2 sm:gap-3 w-full lg:w-auto">
          <div className="flex items-center gap-2 bg-slate-50 p-2 rounded-2xl border border-slate-200">
            <div className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
              {systemLocked ? <Lock className="w-4 h-4 text-rose-600 shrink-0" /> : <Unlock className="w-4 h-4 text-emerald-600 shrink-0" />}
              <span>{t('ጥገና:', 'Lock:')}</span>
            </div>
            <button
              onClick={onToggleLock}
              className={`px-3 py-1.5 text-xs font-bold rounded-xl transition-all shadow-sm cursor-pointer min-h-[36px] ${
                systemLocked
                  ? 'bg-rose-600 hover:bg-rose-700 text-white'
                  : 'bg-emerald-600 hover:bg-emerald-700 text-white'
              }`}
            >
              {systemLocked ? t('ተቆልፏል', 'Locked') : t('ክፍት ነው', 'Open')}
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2 bg-slate-50 p-2 rounded-2xl border border-slate-200 w-full sm:w-auto">
            <button
              type="button"
              onClick={onToggleGradePublication}
              className={`px-3 py-2 text-xs font-extrabold rounded-xl transition-all shadow-sm flex items-center gap-1.5 cursor-pointer min-h-[38px] ${
                gradePublished
                  ? 'bg-emerald-700 hover:bg-emerald-800 text-white'
                  : 'bg-amber-500 hover:bg-amber-600 text-slate-950'
              }`}
            >
              {gradePublished ? (
                <>
                  <CheckCircle2 className="w-4 h-4 text-emerald-200 shrink-0" />
                  <span>{t('🌐 ለሁሉም አሳይ', '🌐 Published')}</span>
                </>
              ) : (
                <>
                  <EyeOff className="w-4 h-4 text-slate-950 shrink-0" />
                  <span>{t('🔒 ለሁሉም እገድ', '🔒 Hidden')}</span>
                </>
              )}
            </button>

            {onToggleStudentPdfPrint && (
              <button
                type="button"
                onClick={onToggleStudentPdfPrint}
                className={`px-3 py-2 text-xs font-extrabold rounded-xl transition-all shadow-sm flex items-center gap-1.5 cursor-pointer min-h-[38px] ${
                  studentPdfPrintAllowed
                    ? 'bg-indigo-700 hover:bg-indigo-800 text-white'
                    : 'bg-slate-700 hover:bg-slate-800 text-amber-300'
                }`}
                title={t('የተማሪዎችን የፒዲኤፍ ማተም ሁነታ ያብሩ/ያጥፉ', 'Toggle student PDF printing permission')}
              >
                {studentPdfPrintAllowed ? (
                  <>
                    <Printer className="w-4 h-4 text-amber-300 shrink-0" />
                    <span>{t('🖨️ ፒዲኤፍ ተፈቅዷል', '🖨️ PDF Allowed')}</span>
                  </>
                ) : (
                  <>
                    <Lock className="w-4 h-4 text-amber-400 shrink-0" />
                    <span>{t('🚫 ፒዲኤፍ ታግዷል', '🚫 PDF Locked')}</span>
                  </>
                )}
              </button>
            )}

            {onOpenReleaseManager && (
              <button
                type="button"
                onClick={onOpenReleaseManager}
                className="bg-indigo-700 hover:bg-indigo-800 text-white font-extrabold text-xs px-3 py-2 rounded-xl shadow-sm transition-all flex items-center gap-1.5 cursor-pointer min-h-[38px]"
                title={t('በተማሪዎች መርጦ ውጤትና ትራንስክሪፕት መፍቀጃና ማገጃ', 'Selective student grade & transcript release control')}
              >
                <ShieldAlert className="w-4 h-4 text-amber-300 shrink-0" />
                <span>{t('🔒 በልዩነት መፍቀድ/ማገድ', '🔒 Selective Release')}</span>
              </button>
            )}

            {onOpenArchiveModal && (
              <button
                type="button"
                onClick={onOpenArchiveModal}
                className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-extrabold text-xs px-3 py-2 rounded-xl shadow-sm transition-all flex items-center gap-1.5 cursor-pointer min-h-[38px]"
                title={t('የቀደሙ ሥራዎችና ማህደር መፈለጊያ ማዕከል', 'Historical archives search center')}
              >
                <History className="w-4 h-4 text-slate-950 shrink-0" />
                <span>{t('🔍 ማህደር', '🔍 Archive')}</span>
              </button>
            )}

            {onOpenFirebaseModal && (
              <button
                type="button"
                onClick={onOpenFirebaseModal}
                className={`font-extrabold text-xs px-3 py-2 rounded-xl shadow-sm transition-all flex items-center gap-1.5 cursor-pointer min-h-[38px] ${
                  firebaseReport?.status === 'connected'
                    ? 'bg-emerald-700 hover:bg-emerald-800 text-white'
                    : isTestingFirebase
                    ? 'bg-amber-600 hover:bg-amber-700 text-white animate-pulse'
                    : 'bg-rose-700 hover:bg-rose-800 text-white'
                }`}
                title={t('የFirebase Cloud Firestore ዳታቤዝ የቀጥታ ሁኔታና ማመሳከሪያ', 'Firebase Cloud Firestore sync status')}
              >
                <Cloud className="w-4 h-4 text-amber-300 shrink-0" />
                <span>
                  ☁️ Firebase (
                  {isTestingFirebase
                    ? t('በመፈተሽ ላይ...', 'Checking...')
                    : firebaseReport?.status === 'connected'
                    ? t('ተገናኝቷል', 'Connected')
                    : t('ፈትሽ / እደስ', 'Check / Sync')}
                  )
                </span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setAdminTab('ai_search')}
              className={`px-3 py-2 text-xs font-extrabold rounded-xl transition-all shadow-sm flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 min-h-[38px] ${
                adminTab === 'ai_search'
                  ? 'bg-emerald-900 text-amber-300 ring-2 ring-emerald-500'
                  : 'bg-emerald-700 hover:bg-emerald-800 text-white'
              }`}
              title={t('በሲስተሙ ውስጥ ስላሉ መረጃዎች እና ተጓዳኝ ጉዳዮች AI መፈለጊያ', 'AI Search over school records & related knowledge')}
            >
              <Sparkles className="w-4 h-4 text-amber-300 shrink-0" />
              <span>{t('AI መፈለጊያ', 'AI Search')}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Super Admin Semester Grade Approval and Publication Control Panel */}
      {semesterRelease && onToggleSemesterRelease && onToggleAllSemestersRelease && (
        <SemesterReleaseControl
          semesterRelease={semesterRelease}
          onToggleSemesterRelease={onToggleSemesterRelease}
          onToggleAllSemestersRelease={onToggleAllSemestersRelease}
          userRole="ADMIN"
        />
      )}

      {/* Urgent Security Breach / Invalid Login Attempt Banner for Admin */}
      {unreadSecurityAlerts.length > 0 && (
        <div className="bg-gradient-to-r from-rose-950 via-rose-900 to-red-900 text-white rounded-3xl p-4 sm:p-5 shadow-lg border-2 border-rose-400/80 space-y-3">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <div className="p-2.5 rounded-2xl bg-rose-500/30 border border-rose-300/50 shrink-0 animate-pulse">
                <ShieldAlert className="w-6 h-6 text-amber-300" />
              </div>
              <div>
                <h3 className="text-sm sm:text-base font-extrabold text-amber-300 flex items-center gap-2 flex-wrap">
                  <span>
                    {t(
                      `🚨 የደህንነት ማስጠንቀቂያ፦ ልክ ባልሆነ ሚስጥር ቁጥር በውሸት ወደ ውስጥ ለመግባት ${unreadSecurityAlerts.length} ሙከራ ተደርጓል!`,
                      `🚨 Security Alert: ${unreadSecurityAlerts.length} fake/unauthorized login attempt(s) with invalid credentials!`
                    )}
                  </span>
                </h3>
                <p className="text-xs text-rose-100 mt-1">
                  {t(
                    'የቅርብ ጊዜ ሙከራ፦ ',
                    'Latest attempt: '
                  )}
                  <span className="font-bold text-white">
                    {formatRole(unreadSecurityAlerts[0].role, lang)}
                  </span>
                  {' • '}
                  <span>{formatAlertTarget(unreadSecurityAlerts[0])}</span>
                  {' • '}
                  <span className="font-mono bg-black/30 px-1.5 py-0.5 rounded text-amber-200">
                    {unreadSecurityAlerts[0].maskedKey}
                  </span>
                  {' • '}
                  <span className="text-rose-200">
                    {new Date(unreadSecurityAlerts[0].timestampMs).toLocaleString(lang === 'en' ? 'en-US' : 'am-ET')}
                  </span>
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {(() => {
                const latestAlert = unreadSecurityAlerts[0];
                const bId = latestAlert?.browserId;
                if (!bId) return null;
                if (bId === currentBrowserId) {
                  return (
                    <span className="text-[11px] font-bold bg-white/15 text-amber-200 px-2.5 py-1.5 rounded-xl border border-white/20">
                      {t('ይህ የእርስዎ አሳሽ ነው', 'This Browser')}
                    </span>
                  );
                }
                const existing = blockedBrowserMap.get(bId);
                if (existing?.blocked && onToggleBrowserBlock) {
                  return (
                    <button
                      type="button"
                      onClick={() => onToggleBrowserBlock(existing)}
                      className="inline-flex items-center gap-1.5 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-extrabold text-xs px-3.5 py-2 rounded-xl shadow-sm transition-colors cursor-pointer"
                    >
                      <Link2 className="w-3.5 h-3.5" />
                      <span>{t('ብሮዘሩ ላይ ሊንኩን ክፈት', 'Re-enable Link')}</span>
                    </button>
                  );
                }
                if (onBlockBrowserFromAlert) {
                  return (
                    <button
                      type="button"
                      onClick={() => onBlockBrowserFromAlert(latestAlert)}
                      className="inline-flex items-center gap-1.5 bg-rose-600 hover:bg-rose-500 text-white font-extrabold text-xs px-3.5 py-2 rounded-xl border border-rose-300/60 shadow-sm transition-colors cursor-pointer"
                    >
                      <Ban className="w-3.5 h-3.5" />
                      <span>{t('ብሮዘሩ ላይ ሊንኩን ዝጋ', 'Disable Link on Browser')}</span>
                    </button>
                  );
                }
                return null;
              })()}
              <button
                type="button"
                onClick={() => {
                  setAdminTab('security');
                  setTimeout(() => {
                    securityAlertsSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                  }, 100);
                }}
                className="bg-amber-400 hover:bg-amber-300 text-slate-950 font-extrabold text-xs px-3.5 py-2 rounded-xl shadow-sm transition-colors cursor-pointer"
              >
                {t('ዝርዝሩን ይመልከቱ', 'Inspect Alerts')}
              </button>
              {onMarkAllSecurityAlertsRead && (
                <button
                  type="button"
                  onClick={onMarkAllSecurityAlertsRead}
                  className="bg-white/15 hover:bg-white/25 text-white font-bold text-xs px-3.5 py-2 rounded-xl border border-white/30 transition-colors cursor-pointer"
                >
                  {t('ሁሉንም እንደታየ ምልክት አድርግ', 'Mark All Read')}
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Executive Colorful Stat Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-gradient-to-br from-emerald-800 to-teal-900 text-white rounded-2xl sm:rounded-3xl p-3.5 sm:p-5 shadow-sm relative overflow-hidden">
          <div className="flex justify-between items-start gap-2">
            <div className="min-w-0">
              <p className="text-[10px] sm:text-[11px] font-bold text-emerald-200 uppercase tracking-wider truncate">{t('የተመዘገቡ ተማሪዎች', 'Registered Students')}</p>
              <h3 className="text-2xl sm:text-3xl font-black font-mono text-white mt-1">{students.length}</h3>
              <p className="text-[10px] sm:text-[11px] text-emerald-300 mt-1 truncate">{t('ዲፕሎማና ድግሪ ፕሮግራሞች', 'Diploma & Degree Programs')}</p>
            </div>
            <div className="p-2 sm:p-3 bg-white/10 rounded-xl sm:rounded-2xl backdrop-blur-xs hidden sm:flex">
              <Users className="w-5 h-5 sm:w-6 sm:h-6 text-emerald-300" />
            </div>
          </div>
        </div>

        <div className="bg-gradient-to-br from-amber-700 to-orange-900 text-white rounded-2xl sm:rounded-3xl p-3.5 sm:p-5 shadow-sm relative overflow-hidden">
          <div className="flex justify-between items-start gap-2">
            <div className="min-w-0">
              <p className="text-[10px] sm:text-[11px] font-bold text-amber-200 uppercase tracking-wider truncate">{t('መምህራን በቁልፍ', 'Instructor Keys')}</p>
              <h3 className="text-2xl sm:text-3xl font-black font-mono text-white mt-1">
                {teachers.filter((trItem) => !trItem.includes('—')).length}
              </h3>
              <p className="text-[10px] sm:text-[11px] text-amber-200 mt-1 truncate">{t('በየግል ሚስጥር ቁልፍ ብቻ', 'Private Passkey Access')}</p>
            </div>
            <div className="p-2 sm:p-3 bg-white/10 rounded-xl sm:rounded-2xl backdrop-blur-xs hidden sm:flex">
              <GraduationCap className="w-5 h-5 sm:w-6 sm:h-6 text-amber-300" />
            </div>
          </div>
        </div>

        <div className="bg-gradient-to-br from-indigo-800 to-slate-900 text-white rounded-2xl sm:rounded-3xl p-3.5 sm:p-5 shadow-sm relative overflow-hidden">
          <div className="flex justify-between items-start gap-2">
            <div className="min-w-0">
              <p className="text-[10px] sm:text-[11px] font-bold text-indigo-200 uppercase tracking-wider truncate">{t('የትምህርት ዓይነቶች', 'Total Courses')}</p>
              <h3 className="text-2xl sm:text-3xl font-black font-mono text-white mt-1">{courses.length}</h3>
              <p className="text-[10px] sm:text-[11px] text-indigo-300 mt-1 truncate">{formatCalendarYear(currentYear, lang)} ({formatSemester(currentSemester, lang)})</p>
            </div>
            <div className="p-2 sm:p-3 bg-white/10 rounded-xl sm:rounded-2xl backdrop-blur-xs hidden sm:flex">
              <BookOpen className="w-5 h-5 sm:w-6 sm:h-6 text-indigo-300" />
            </div>
          </div>
        </div>

        <div className="bg-gradient-to-br from-cyan-800 to-blue-950 text-white rounded-2xl sm:rounded-3xl p-3.5 sm:p-5 shadow-sm relative overflow-hidden">
          <div className="flex justify-between items-start gap-2">
            <div className="min-w-0">
              <p className="text-[10px] sm:text-[11px] font-bold text-cyan-200 uppercase tracking-wider truncate">{t('የደህንነት ሁኔታ', 'Security Status')}</p>
              <h3 className="text-base sm:text-xl font-black text-white mt-1.5 truncate">
                {systemLocked ? t('ጥገና ሁነታ', 'Maintenance Mode') : t('ቀጥታ ስራ ላይ', 'Live & Active')}
              </h3>
              <p className="text-[10px] sm:text-[11px] text-cyan-300 mt-1 truncate">
                {t('ውጤት:', 'Grades:')} {gradePublished ? t('ይፋ ሆኗል', 'Published') : t('ተሰውሯል', 'Hidden')}
              </p>
            </div>
            <div className="p-2 sm:p-3 bg-white/10 rounded-xl sm:rounded-2xl backdrop-blur-xs hidden sm:flex">
              <Shield className="w-5 h-5 sm:w-6 sm:h-6 text-cyan-300" />
            </div>
          </div>
        </div>
      </div>

      {/* Admin Tabs (Horizontally swipeable on mobile & tablet) */}
      <div className="flex border-b border-slate-200 gap-1.5 sm:gap-2 overflow-x-auto no-scrollbar pb-0.5">
        <button
          onClick={() => setAdminTab('ai_search')}
          className={`py-2.5 px-3.5 sm:px-4 text-xs font-bold rounded-t-xl transition-all border-b-2 flex items-center gap-2 cursor-pointer whitespace-nowrap shrink-0 min-h-[44px] ${
            adminTab === 'ai_search'
              ? 'border-emerald-700 text-emerald-900 bg-white shadow-xs'
              : 'border-transparent text-slate-600 hover:text-slate-900'
          }`}
        >
          <Sparkles className="w-4 h-4 text-emerald-700 shrink-0" />
          <span>{t('AI መፈለጊያ', 'AI Search')}</span>
        </button>

        <button
          onClick={() => setAdminTab('academic_calendar')}
          className={`py-2.5 px-3.5 sm:px-4 text-xs font-bold rounded-t-xl transition-all border-b-2 flex items-center gap-2 cursor-pointer whitespace-nowrap shrink-0 min-h-[44px] ${
            adminTab === 'academic_calendar'
              ? 'border-emerald-700 text-emerald-800 bg-white shadow-xs'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <Calendar className="w-4 h-4 text-emerald-700 shrink-0" />
          <span>{t('የትምህርት ዘመን (2019–2030)', 'Academic Calendar (2019–2030)')}</span>
        </button>

        <button
          onClick={() => setAdminTab('graduation')}
          className={`py-2.5 px-3.5 sm:px-4 text-xs font-bold rounded-t-xl transition-all border-b-2 flex items-center gap-2 cursor-pointer whitespace-nowrap shrink-0 min-h-[44px] ${
            adminTab === 'graduation'
              ? 'border-emerald-700 text-emerald-800 bg-white shadow-xs'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <Award className="w-4 h-4 text-amber-500 shrink-0" />
          <span>{t('የተማራቂዎች ማህደር', 'Graduation & Alumni')}</span>
        </button>

        <button
          onClick={() => setAdminTab('security')}
          className={`py-2.5 px-3.5 sm:px-4 text-xs font-bold rounded-t-xl transition-all border-b-2 flex items-center gap-2 cursor-pointer whitespace-nowrap shrink-0 min-h-[44px] ${
            adminTab === 'security'
              ? 'border-emerald-700 text-emerald-800 bg-white shadow-xs'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <Key className="w-4 h-4 text-amber-500 shrink-0" />
          <span>{t('ደህንነትና ቁልፎች', 'Security & Keys')}</span>
          {onlineSessions.length > 0 && (
            <span className="bg-emerald-600 text-white text-[10px] font-black px-1.5 py-0.5 rounded-full leading-none">
              {onlineSessions.length}
            </span>
          )}
          {unreadSecurityAlerts.length > 0 && (
            <span className="bg-rose-600 text-white text-[10px] font-black px-1.5 py-0.5 rounded-full leading-none">
              {unreadSecurityAlerts.length}
            </span>
          )}
        </button>

        <button
          onClick={() => setAdminTab('teachers')}
          className={`py-2.5 px-3.5 sm:px-4 text-xs font-bold rounded-t-xl transition-all border-b-2 flex items-center gap-2 cursor-pointer whitespace-nowrap shrink-0 min-h-[44px] ${
            adminTab === 'teachers'
              ? 'border-emerald-700 text-emerald-800 bg-white shadow-xs'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <GraduationCap className="w-4 h-4 text-amber-600 shrink-0" />
          <span>{t('የመምህራን ቁልፎች', 'Instructor Keys')} ({teachers.filter((trItem) => !trItem.includes('—')).length})</span>
        </button>

        <button
          onClick={() => setAdminTab('teacher_profiles')}
          className={`py-2.5 px-3.5 sm:px-4 text-xs font-bold rounded-t-xl transition-all border-b-2 flex items-center gap-2 cursor-pointer whitespace-nowrap shrink-0 min-h-[44px] ${
            adminTab === 'teacher_profiles'
              ? 'border-teal-700 text-teal-900 bg-white shadow-xs'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <Building2 className="w-4 h-4 text-teal-700 shrink-0" />
          <span>{t('የመምህራን ፕሮፋይል', 'Teacher Profiles')}</span>
        </button>

        <button
          onClick={() => setAdminTab('courses')}
          className={`py-2.5 px-3.5 sm:px-4 text-xs font-bold rounded-t-xl transition-all border-b-2 flex items-center gap-2 cursor-pointer whitespace-nowrap shrink-0 min-h-[44px] ${
            adminTab === 'courses'
              ? 'border-emerald-700 text-emerald-800 bg-white shadow-xs'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <BookOpen className="w-4 h-4 text-indigo-600 shrink-0" />
          <span>{t('የትምህርት ሰሌዳ', 'Courses & Grades')} ({courses.length})</span>
        </button>

        <button
          onClick={() => setAdminTab('students')}
          className={`py-2.5 px-3.5 sm:px-4 text-xs font-bold rounded-t-xl transition-all border-b-2 flex items-center gap-2 cursor-pointer whitespace-nowrap shrink-0 min-h-[44px] ${
            adminTab === 'students'
              ? 'border-emerald-700 text-emerald-800 bg-white shadow-xs'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <Users className="w-4 h-4 text-emerald-700 shrink-0" />
          <span>{t('የተማሪዎች ማህደር', 'Student Registry')} ({students.filter((s) => s.graduationStatus !== 'DROPPED_OUT' && s.studyMode !== 'SELECTIVE').length})</span>
        </button>

        <button
          onClick={() => setAdminTab('selective_dropouts')}
          className={`py-2.5 px-3.5 sm:px-4 text-xs font-bold rounded-t-xl transition-all border-b-2 flex items-center gap-2 cursor-pointer whitespace-nowrap shrink-0 min-h-[44px] ${
            adminTab === 'selective_dropouts'
              ? 'border-violet-700 text-violet-900 bg-white shadow-xs'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <Sparkles className="w-4 h-4 text-violet-700 shrink-0" />
          <span>{t('ኮርስ መራጮች & ያቋረጡ', 'Selective & Dropouts')}</span>
          {(students.filter((s) => s.studyMode === 'SELECTIVE' && s.graduationStatus !== 'DROPPED_OUT').length > 0 ||
            students.filter((s) => s.graduationStatus === 'DROPPED_OUT').length > 0) && (
            <span className="bg-violet-600 text-white text-[10px] font-black px-1.5 py-0.5 rounded-full">
              {students.filter((s) => s.studyMode === 'SELECTIVE' && s.graduationStatus !== 'DROPPED_OUT').length +
                students.filter((s) => s.graduationStatus === 'DROPPED_OUT').length}
            </span>
          )}
        </button>

        <button
          onClick={() => setAdminTab('finance')}
          className={`py-2.5 px-3.5 sm:px-4 text-xs font-bold rounded-t-xl transition-all border-b-2 flex items-center gap-2 cursor-pointer whitespace-nowrap shrink-0 min-h-[44px] ${
            adminTab === 'finance'
              ? 'border-emerald-700 text-emerald-900 bg-white shadow-xs'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <Wallet className="w-4 h-4 text-emerald-700 shrink-0" />
          <span>{t('ክፍያ እና ገቢ/ወጪ', 'Fees & Ledger')}</span>
        </button>

        <button
          onClick={() => setAdminTab('announcements')}
          className={`py-2.5 px-3.5 sm:px-4 text-xs font-bold rounded-t-xl transition-all border-b-2 flex items-center gap-2 cursor-pointer whitespace-nowrap shrink-0 min-h-[44px] ${
            adminTab === 'announcements'
              ? 'border-amber-600 text-amber-900 bg-white shadow-xs'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <Megaphone className="w-4 h-4 text-amber-600 shrink-0" />
          <span>{t('ማሳወቂያዎች (ተማሪ/መምህር)', 'Notices (Students/Staff)')}</span>
          {announcements.filter((a) => a.active).length > 0 && (
            <span className="bg-amber-500 text-slate-950 text-[10px] font-black px-1.5 py-0.5 rounded-full">
              {announcements.filter((a) => a.active).length}
            </span>
          )}
        </button>

        <button
          onClick={() => setAdminTab('analytics')}
          className={`py-2.5 px-3.5 sm:px-4 text-xs font-bold rounded-t-xl transition-all border-b-2 flex items-center gap-2 cursor-pointer whitespace-nowrap shrink-0 min-h-[44px] ${
            adminTab === 'analytics'
              ? 'border-purple-700 text-purple-900 bg-white shadow-xs'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <BarChart3 className="w-4 h-4 text-purple-600 shrink-0" />
          <span>{t('ትንተና እና ግራፍ', 'Analytics & Charts')}</span>
        </button>

        <button
          onClick={() => setAdminTab('library')}
          className={`py-2.5 px-3.5 sm:px-4 text-xs font-bold rounded-t-xl transition-all border-b-2 flex items-center gap-2 cursor-pointer whitespace-nowrap shrink-0 min-h-[44px] ${
            adminTab === 'library'
              ? 'border-amber-600 text-amber-900 bg-white shadow-xs'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <Library className="w-4 h-4 text-amber-700 shrink-0" />
          <span>{t('ላይብረሪ', 'Library')} ({libraryBooks.length})</span>
        </button>

        <button
          onClick={() => setAdminTab('official_signatures')}
          className={`py-2.5 px-3.5 sm:px-4 text-xs font-bold rounded-t-xl transition-all border-b-2 flex items-center gap-2 cursor-pointer whitespace-nowrap shrink-0 min-h-[44px] ${
            adminTab === 'official_signatures'
              ? 'border-emerald-700 text-emerald-800 bg-white shadow-xs'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <Award className="w-4 h-4 text-indigo-600 shrink-0" />
          <span>{t('ይፋዊ ማኅተምና ፊርማ', 'Stamps & Signatures')}</span>
        </button>
      </div>

      {/* TAB: Academic Calendar Management (የዋና አድሚን ውሳኔ) */}
      {adminTab === 'academic_calendar' && (
        <div className="space-y-6">
          {/* Top Banner */}
          <div className="bg-gradient-to-r from-emerald-950 via-slate-900 to-emerald-900 text-white rounded-3xl p-6 shadow-md border border-emerald-800/80 flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-xl font-bold flex items-center gap-2.5 text-amber-300">
                  <Calendar className="w-6 h-6 text-amber-400" />
                  <span>{t('የትምህርት ዘመን መወሰኛና አስተዳደር (Academic Calendar Control)', 'Academic Calendar Control')}</span>
                </h3>
                <span className="bg-amber-400/20 text-amber-300 border border-amber-400/40 text-xs px-2.5 py-0.5 rounded-full font-bold">
                  {t('🇪🇹 እንደ ኢትዮጵያ ዘመን አቆጣጠር (ዓ.ም)', '🇪🇹 Ethiopian Calendar (E.C.)')}
                </span>
              </div>
              <p className="text-xs sm:text-sm text-emerald-100/90 mt-1 max-w-2xl">
                {t(
                  'የትምህርት ዘመን መወሰን የዋና አድሚን ኃላፊነት ሲሆን፣ ከ2019 እስከ 2030 ዓ.ም ተዘጋጅቷል። አስፈላጊ ሲሆን አዳዲስ ዓመታት መጨመር ይቻላል። በእያንዳንዱ ዓመት 1ኛ እና 2ኛ ሴሚስተር ይገኛሉ።',
                  'Setting the active academic term is managed by Super Admin (2019–2030 E.C. preconfigured). Additional years can be added anytime, each with 1st and 2nd Semesters.'
                )}
              </p>
            </div>

            <button
              onClick={() => setShowAddYearModal(true)}
              className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-xs px-4 py-2.5 rounded-xl shadow-md transition-all flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span>{t('አዲስ የትምህርት ዘመን ጨምር', 'Add Academic Year')}</span>
            </button>
          </div>

          {/* Active Term Selector Card */}
          <div className="bg-white rounded-3xl shadow-sm border border-slate-200/80 p-6">
            <h4 className="text-sm font-bold text-slate-800 mb-4 flex items-center gap-2">
              <CheckCircle2 className="w-5 h-5 text-emerald-700" />
              <span>{t('በሲስተሙ ላይ በሥራ ላይ የዋለ (ወቅታዊ) የትምህርት ዘመንና ሴሚስተር', 'Currently Active Academic Year & Semester')}</span>
            </h4>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="p-4 bg-emerald-50/70 rounded-2xl border border-emerald-200 space-y-2">
                <label className="block text-xs font-bold text-emerald-950">
                  {t('ወቅታዊ የትምህርት ዘመን (Active Academic Year):', 'Active Academic Year:')}
                </label>
                <div className="flex items-center gap-2">
                  <select
                    value={currentYear}
                    onChange={(e) => onYearChange?.(e.target.value)}
                    className="w-full p-2.5 text-sm font-bold border rounded-xl bg-white border-emerald-300 text-emerald-950 focus:ring-2 focus:ring-emerald-700 cursor-pointer shadow-xs"
                  >
                    {availableYears.map((y) => (
                      <option key={y} value={y}>
                        {formatCalendarYear(y, lang)} {t('(እንደ ኢትዮጵያ ዘመን አቆጣጠር)', '(Ethiopian Calendar)')}
                      </option>
                    ))}
                  </select>
                </div>
                <p className="text-[11px] text-emerald-800">
                  {t(
                    'የተመረጠው የትምህርት ዘመን በሁሉም መምህራን፣ ዲን፣ ሪጅስተራልና ተማሪዎች ገጽ ላይ በቀጥታ ይሰራል',
                    'Applies immediately across Instructor, Dean, Registrar, and Student portals'
                  )}
                </p>
              </div>

              <div className="p-4 bg-amber-50/70 rounded-2xl border border-amber-200 space-y-2">
                <label className="block text-xs font-bold text-amber-950">
                  {t('ወቅታዊ ሴሚስተር (Active Semester):', 'Active Semester:')}
                </label>
                <div className="flex items-center gap-2">
                  <select
                    value={currentSemester}
                    onChange={(e) => onSemesterChange?.(e.target.value)}
                    className="w-full p-2.5 text-sm font-bold border rounded-xl bg-white border-amber-300 text-amber-950 focus:ring-2 focus:ring-amber-500 cursor-pointer shadow-xs"
                  >
                    <option value="1">{formatSemester('1', lang)}</option>
                    <option value="2">{formatSemester('2', lang)}</option>
                    <option value="ALL">{t('ሁሉም ሴሚስተሮች (All Semesters)', 'All Semesters')}</option>
                  </select>
                </div>
                <p className="text-[11px] text-amber-800">
                  {t('በእያንዳንዱ የትምህርት ዘመን 1ኛ ሴሚስተር እና 2ኛ ሴሚስተር ይገኛሉ', 'Each academic year includes 1st and 2nd Semesters')}
                </p>
              </div>
            </div>
          </div>

          {/* Academic Policy Summary Cards */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs space-y-2">
              <div className="flex items-center gap-2 text-emerald-800 font-bold text-xs uppercase tracking-wider">
                <Award className="w-4 h-4 text-emerald-600" />
                <span>{t('የዲፕሎማ ፕሮግራም (Diploma)', 'Diploma Program')}</span>
              </div>
              <h5 className="font-extrabold text-slate-900 text-sm">{t('በ2 ዓመት (4 ሴሚስተር)', '2 Years (4 Semesters)')}</h5>
              <p className="text-xs text-slate-600 leading-relaxed">
                {t(
                  'የዲፕሎማ ተማሪዎች በ2 ዓመት ማለትም በአራት ሴሚስተር ይመረቃሉ። በዚህ ዓመት 10 የዲፕሎማ ተማሪዎች በ2ኛ ዓመት ላይ እየተማሩ የሚገኙ ተማራቂዎች ናቸው።',
                  'Diploma students graduate in 2 years (4 semesters). 10 second-year Diploma candidates are currently completing their final year.'
                )}
              </p>
              <div className="pt-1 text-[11px] font-bold text-emerald-800 bg-emerald-50 px-2.5 py-1 rounded-lg">
                {t('1ኛ ዓመት (Sem 1 & 2) ➔ 2ኛ ዓመት (Sem 3 & 4) ➔ ምርቃት', 'Year 1 (Sem 1 & 2) ➔ Year 2 (Sem 3 & 4) ➔ Graduation')}
              </div>
            </div>

            <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs space-y-2">
              <div className="flex items-center gap-2 text-indigo-800 font-bold text-xs uppercase tracking-wider">
                <Award className="w-4 h-4 text-indigo-600" />
                <span>{t('የድግሪ ፕሮግራም (ቀድሞ ዲፕሎማ)', 'Degree Track (Prior Diploma)')}</span>
              </div>
              <h5 className="font-extrabold text-slate-900 text-sm">{t('በ2 ዓመት (4 ሴሚስተር)', '2 Years (4 Semesters)')}</h5>
              <p className="text-xs text-slate-600 leading-relaxed">
                {t(
                  'ቀድሞ የመጽሐፍ ቅዱስ ዲፕሎማ ያላቸው የድግሪ ተማሪዎች የትምህርት ዝግጅታቸው ታይቶ በ2 ዓመት (4 ሴሚስተር) ይመረቃሉ።',
                  'Degree students holding a prior Bible Diploma complete their Degree requirements in 2 years (4 semesters).'
                )}
              </p>
              <div className="pt-1 text-[11px] font-bold text-indigo-800 bg-indigo-50 px-2.5 py-1 rounded-lg">
                {t('የቅድመ-ዲፕሎማ ክሬዲት ታሳቢ ➔ 4 ሴሚስተር ➔ ምርቃት', 'Prior Diploma Credit Applied ➔ 4 Semesters ➔ Graduation')}
              </div>
            </div>

            <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs space-y-2">
              <div className="flex items-center gap-2 text-purple-800 font-bold text-xs uppercase tracking-wider">
                <Award className="w-4 h-4 text-purple-600" />
                <span>{t('መደበኛ ድግሪ (Regular Degree)', 'Regular Degree Program')}</span>
              </div>
              <h5 className="font-extrabold text-slate-900 text-sm">{t('በ3 ዓመት (5 ወይም 6 ሴሚስተር)', '3 Years (5–6 Semesters)')}</h5>
              <p className="text-xs text-slate-600 leading-relaxed">
                {t(
                  'መደበኛ የድግሪ ተማሪ እንደየትምህርት ዝግጅታቸው በ3 ዓመት (በ5 ሴሚስተር ወይም ዝቅተኛ ውጤት ካመጡ በ6 ሴሚስተር) ይመረቃሉ።',
                  'Regular Degree students complete the program in 3 years (5 semesters, or 6 semesters when remediation is required).'
                )}
              </p>
              <div className="pt-1 text-[11px] font-bold text-purple-800 bg-purple-50 px-2.5 py-1 rounded-lg">
                {t('1ኛ ዓመት ➔ 2ኛ ዓመት ➔ 3ኛ ዓመት (5-6 ሴሚስተር)', 'Year 1 ➔ Year 2 ➔ Year 3 (5–6 Semesters)')}
              </div>
            </div>
          </div>

          {/* All Configured Years Matrix (2019 - 2030 ዓ.ም እና ተጨማሪ) */}
          <div className="bg-white rounded-3xl shadow-sm border border-slate-200/80 p-6 space-y-4">
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-2 border-b pb-3">
              <div>
                <h4 className="text-base font-bold text-slate-800 flex items-center gap-2">
                  <Calendar className="w-5 h-5 text-emerald-700" />
                  <span>{t('የትምህርት ዘመናት ዝርዝር ሰሌዳ (ከ2019 እስከ 2030 ዓ.ም)', 'Configured Academic Years Matrix (2019–2030 E.C.)')}</span>
                </h4>
                <p className="text-xs text-slate-500">
                  {t('ሁሉንም ዓመታት መመልከት፣ ወቅታዊ ማድረግ ወይም አዲስ የትምህርት ዘመን መጨመር', 'View all academic years, set the active year, or register new years')}
                </p>
              </div>

              <span className="text-xs bg-slate-100 text-slate-700 px-3 py-1 rounded-xl font-bold">
                {t('ጠቅላላ ዓመታት:', 'Total Years:')} {availableYears.length}
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3">
              {availableYears.map((yr) => {
                const isActive = yr === currentYear;
                return (
                  <div
                    key={yr}
                    className={`p-3.5 rounded-2xl border text-center transition-all ${
                      isActive
                        ? 'bg-emerald-50 border-emerald-500 shadow-sm ring-2 ring-emerald-600/30'
                        : 'bg-slate-50 border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    <div className="flex justify-center mb-1.5">
                      <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                        isActive ? 'bg-emerald-600 text-white' : 'bg-slate-200 text-slate-700'
                      }`}>
                        {isActive ? t('የነቃ (Active)', 'Active') : t('ኢ.ዘ.አ', 'E.C.')}
                      </span>
                    </div>

                    <h5 className="font-extrabold text-base text-slate-900 font-mono">
                      {formatCalendarYear(yr, lang)}
                    </h5>
                    <p className="text-[10px] text-slate-500 mt-0.5">
                      {t('1ኛ እና 2ኛ ሴሚስተር', 'Semesters 1 & 2')}
                    </p>

                    {!isActive && (
                      <button
                        type="button"
                        onClick={() => onYearChange?.(yr)}
                        className="mt-2.5 w-full text-[11px] font-bold bg-white hover:bg-emerald-600 hover:text-white text-emerald-800 border border-emerald-300 py-1 rounded-lg transition-colors cursor-pointer shadow-2xs"
                      >
                        {t('ወቅታዊ አድርግ', 'Set Active')}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* TAB: Graduation Approvals & Alumni Archive */}
      {adminTab === 'graduation' && (
        <GraduationManager
          students={students}
          courses={courses}
          grades={grades}
          currentYear={currentYear}
          currentSemester={currentSemester}
          availableYears={availableYears}
          currentUserRole="ADMIN"
          officialConfig={officialConfig}
          churchLogo={churchLogo}
          onUpdateStudents={onUpdateStudents || (() => {})}
          onSaveGrades={onSaveGrades}
          onSaveCourses={onSaveCourses}
          showNotify={showNotify || (() => {})}
          teachers={teachers}
          onDeleteCourse={onDeleteCourse}
          onOpenSampleCoursesModal={onOpenSampleCoursesModal}
        />
      )}

      {/* TAB: Analytics & Visualizations using Recharts */}
      {adminTab === 'analytics' && (
        <AdminAnalytics
          students={students}
          courses={courses}
          grades={grades}
          currentYear={currentYear}
          currentSemester={currentSemester}
        />
      )}

      {/* TAB 1: Security & Passwords */}
      {adminTab === 'security' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 bg-white rounded-3xl shadow-sm border border-slate-200/80 p-6 space-y-4">
            <div className="flex justify-between items-center border-b pb-3">
              <h3 className="text-base font-bold text-slate-800 flex items-center gap-2">
                <Key className="w-5 h-5 text-emerald-700" />
                <span>{t('የስርዓቱ ዋና ተጠቃሚዎች የይለፍ ቃል', 'Core System Role Passkeys')}</span>
              </h3>
              <span className="text-xs text-slate-400 font-medium">{t('የተጠቃሚ መለያዎች', 'User Accounts')}</span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs text-slate-600">
                <thead className="bg-slate-50 text-slate-700 font-bold uppercase text-[11px] rounded-lg">
                  <tr>
                    <th className="p-3">{t('ተጠቃሚ / ሚና', 'User / Role')}</th>
                    <th className="p-3">{t('የመግቢያ ስም', 'Username')}</th>
                    <th className="p-3">{t('የአሁኑ ቁልፍ', 'Current Passkey')}</th>
                    <th className="p-3 text-right">{t('ተግባር', 'Action')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {coreRoles.map((item) => (
                    <tr key={item.key} className="hover:bg-slate-50/80 transition-colors">
                      <td className="p-3 font-bold text-slate-800">{item.name}</td>
                      <td className="p-3 font-mono text-xs text-slate-600">{item.username}</td>
                      <td className="p-3 font-mono text-xs text-emerald-800 font-bold">
                        {item.key === '_admin_telegram_pin'
                          ? userPasswords[item.key]
                            ? t('•••••• (ልዩ የቴሌግራም ምስጢር ቁጥር ተዘጋጅቷል)', '•••••• (Custom Telegram PIN Set)')
                            : t('•••••• (የአድሚን መግቢያ ቁልፍን ይጠቀማል)', '•••••• (Uses Admin Passkey)')
                          : `•••••• (${userPasswords[item.key] || '---'})`}
                      </td>
                      <td className="p-3 text-right">
                        <button
                          onClick={() => onOpenPasswordModal(item.key, item.name)}
                          className="inline-flex items-center gap-1 bg-amber-500 hover:bg-amber-600 text-white text-[11px] px-3 py-1.5 rounded-lg font-bold shadow-sm transition-colors cursor-pointer"
                        >
                          <Key className="w-3 h-3" />
                          <span>{t('ቁልፍ ቀይር', 'Change Key')}</span>
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Backup, Export and Reset Controls */}
            <div className="pt-4 border-t border-slate-100 space-y-4">
              <div>
                <h4 className="text-xs font-bold text-slate-700 uppercase tracking-wider mb-2">
                  {t('የመረጃ ጥበቃና አስተዳደር (Local Backup & Data Management)', 'Local Backup & Data Management')}
                </h4>
                <div className="flex flex-wrap gap-2.5">
                  <button
                    onClick={onExportData}
                    className="inline-flex items-center gap-1.5 bg-slate-800 hover:bg-slate-900 text-white text-xs px-3.5 py-2 rounded-xl font-bold shadow-sm transition-colors cursor-pointer"
                  >
                    <Download className="w-4 h-4 text-emerald-400" />
                    <span>{t('መረጃ ወደ ኮምፒውተር አስቀምጥ (Export JSON)', 'Export Backup JSON')}</span>
                  </button>

                  {onOpenJsonReaderModal && (
                    <button
                      onClick={onOpenJsonReaderModal}
                      className="inline-flex items-center gap-1.5 bg-indigo-600 hover:bg-indigo-700 text-white text-xs px-3.5 py-2 rounded-xl font-bold shadow-sm transition-colors cursor-pointer"
                    >
                      <FileCode className="w-4 h-4 text-amber-300" />
                      <span>{t('📂 ሁለገብ JSON አንባቢና መጫኛ (Read JSON)', 'Universal JSON Reader & Loader')}</span>
                    </button>
                  )}

                  <button
                    onClick={() => (onOpenJsonReaderModal ? onOpenJsonReaderModal() : fileInputRef.current?.click())}
                    className="inline-flex items-center gap-1.5 bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs px-3.5 py-2 rounded-xl font-bold border border-slate-300 transition-colors cursor-pointer"
                  >
                    <Upload className="w-4 h-4 text-indigo-600" />
                    <span>{t('ፋይል ምረጥ (Import JSON)', 'Import JSON')}</span>
                  </button>
                  <input
                    type="file"
                    ref={fileInputRef}
                    onChange={handleFileChange}
                    accept=".json"
                    className="hidden"
                  />

                  {onClearAllGrades && (
                    <button
                      onClick={() => {
                        if (
                          window.confirm(
                            t(
                              'ማስጠንቀቂያ፦ ሁሉንም የውጤት ማስገቢያ ቦታዎች ባዶ ማድረግ ይፈልጋሉ? ይህ መምህራን አዲስ ውጤት ከባዶ እንዲያስገቡ ያደርጋል።',
                              'Warning: Are you sure you want to clear all grade entries? Instructors will enter new grades from scratch.'
                            )
                          )
                        ) {
                          onClearAllGrades();
                        }
                      }}
                      className="inline-flex items-center gap-1.5 bg-amber-50 hover:bg-amber-100 text-amber-800 text-xs px-3.5 py-2 rounded-xl font-bold border border-amber-300 transition-colors cursor-pointer"
                      title={t('ሁሉንም የውጤት ማስገቢያዎች ባዶ አድርግ', 'Clear all grade entry fields')}
                    >
                      <Trash2 className="w-4 h-4 text-amber-700" />
                      <span>{t('ውጤቶችን ባዶ አድርግ (Clear Grades)', 'Clear All Grades')}</span>
                    </button>
                  )}

                  <button
                    onClick={onResetDefaults}
                    className="inline-flex items-center gap-1.5 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs px-3.5 py-2 rounded-xl font-bold border border-rose-200 transition-colors ml-auto cursor-pointer"
                  >
                    <RotateCcw className="w-4 h-4 text-rose-600" />
                    <span>{t('ወደ ነባሪ መልስ (Reset Defaults)', 'Reset Defaults')}</span>
                  </button>
                </div>
              </div>

              {/* Firebase Cloud Firestore Sync Card */}
              <div className="bg-gradient-to-r from-emerald-50 via-slate-50 to-amber-50 p-4 rounded-2xl border border-emerald-200">
                <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
                  <div className="flex items-center gap-2.5">
                    <div className="p-2.5 bg-emerald-700 text-white rounded-xl shadow-xs">
                      <Cloud className="w-5 h-5" />
                    </div>
                    <div>
                      <h5 className="text-xs font-bold text-slate-800 flex items-center gap-2">
                        <span>{t('Firebase Cloud Firestore ዳታቤዝ', 'Firebase Cloud Firestore Database')}</span>
                        <span
                          className={`text-[10px] px-2 py-0.5 rounded-full font-bold ${
                            firebaseReport?.status === 'connected'
                              ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                              : isTestingFirebase
                              ? 'bg-amber-100 text-amber-800 border border-amber-300'
                              : 'bg-rose-100 text-rose-800 border border-rose-300'
                          }`}
                        >
                          {firebaseReport?.status === 'connected'
                            ? t('● ተገናኝቷል (Connected)', '● Connected')
                            : isTestingFirebase
                            ? t('◌ በመፈተሽ ላይ...', '◌ Checking...')
                            : t('● አልተገናኘም (Not Connected)', '● Not Connected')}
                        </span>
                      </h5>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        {firebaseReport?.message || t('ሁሉንም የተማሪዎች፣ ኮርሶች እና ውጤቶች መረጃ ወደ Cloud Firestore ያመሳስላል', 'Syncs all students, courses, and grade records to Cloud Firestore')}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      onClick={onTestFirebaseConnection}
                      disabled={isTestingFirebase}
                      className="inline-flex items-center gap-1 bg-white hover:bg-slate-100 text-slate-700 text-xs px-3 py-1.5 rounded-xl font-bold border border-slate-300 transition-colors cursor-pointer"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${isTestingFirebase ? 'animate-spin' : ''}`} />
                      <span>{isTestingFirebase ? t('በመፈተሽ ላይ...', 'Checking...') : t('ግንኙነት ፈትሽ', 'Test Connection')}</span>
                    </button>

                    <button
                      onClick={onOpenFirebaseModal}
                      className="inline-flex items-center gap-1 bg-emerald-700 hover:bg-emerald-800 text-white text-xs px-3 py-1.5 rounded-xl font-bold shadow-xs transition-colors cursor-pointer"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>{t('ዝርዝርና መፍትሔዎች', 'Details & Solutions')}</span>
                    </button>

                    {firebaseReport?.status === 'connected' && (
                      <button
                        onClick={onPushAllToFirebase}
                        className="inline-flex items-center gap-1 bg-indigo-700 hover:bg-indigo-800 text-white text-xs px-3 py-1.5 rounded-xl font-bold shadow-xs transition-colors cursor-pointer"
                      >
                        <UploadCloud className="w-3.5 h-3.5" />
                        <span>{t('ወደ Cloud ላክ', 'Push to Cloud')}</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {/* Church Logo Management Card */}
              <div className="bg-gradient-to-r from-amber-50/70 via-slate-50 to-emerald-50/70 p-4 rounded-2xl border border-amber-200/90">
                <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
                  <div className="flex items-center gap-3.5">
                    <div className="w-16 h-16 rounded-2xl bg-white p-1.5 border border-amber-300 shadow-sm flex items-center justify-center flex-shrink-0">
                      <img
                        src={churchLogo || DEFAULT_CHURCH_LOGO}
                        alt={t('የቤተ ክርስቲያን አርማ', 'Church Logo')}
                        className="w-full h-full object-contain"
                      />
                    </div>
                    <div>
                      <h5 className="text-xs font-bold text-slate-800 flex items-center gap-2">
                        <ImageIcon className="w-4 h-4 text-amber-600" />
                        <span>{t('የቤተ ክርስቲያኑ ይፋዊ አርማና ሎጎ (Church Official Logo)', 'Church Official Emblem & Logo')}</span>
                      </h5>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        {t(
                          'ይህ ሎጎ በዋናው አርዕስት (Header)፣ በመግቢያ ገጽ (Login) እና በሁሉም ተማሪዎች ትራንስክሪፕት ላይ ይታያል።',
                          'This logo appears on the top header, login page, and all student transcripts.'
                        )}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="file"
                      ref={logoInputRef}
                      onChange={handleLogoUpload}
                      accept="image/*"
                      className="hidden"
                    />
                    <button
                      onClick={() => logoInputRef.current?.click()}
                      className="inline-flex items-center gap-1.5 bg-amber-600 hover:bg-amber-700 text-white text-xs px-3.5 py-2 rounded-xl font-bold shadow-xs transition-colors cursor-pointer"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      <span>{t('አዲስ ሎጎ ጫን (Upload Logo)', 'Upload New Logo')}</span>
                    </button>

                    <button
                      onClick={() => onUpdateChurchLogo(DEFAULT_CHURCH_LOGO)}
                      className="inline-flex items-center gap-1.5 bg-white hover:bg-slate-100 text-slate-700 text-xs px-3 py-2 rounded-xl font-bold border border-slate-300 transition-colors cursor-pointer"
                      title={t('ወደ መጀመሪያው ይፋዊ አርማ መልስ', 'Restore default official emblem')}
                    >
                      <RotateCcw className="w-3.5 h-3.5 text-slate-500" />
                      <span>{t('ነባሪ አርማ (Reset)', 'Reset Default')}</span>
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Official 13-Tier Grading Scale Card */}
          <div className="bg-white rounded-3xl shadow-sm border border-slate-200/80 p-6 flex flex-col justify-between">
            <div>
              <div className="flex items-center gap-2 mb-2">
                <GraduationCap className="w-5 h-5 text-amber-600" />
                <h3 className="text-base font-bold text-slate-800">
                  {t('ይፋዊ የ13-ደረጃ ውጤት መስፈርት', 'Official 13-Tier Grading Scale')}
                </h3>
              </div>
              <p className="text-xs text-slate-500 mb-3">
                {t('Official 13-Tier Grading Scale', 'Standard institutional grade scale (A+ to F)')}
              </p>

              <div className="border border-slate-200 rounded-2xl overflow-hidden max-h-80 overflow-y-auto">
                <table className="w-full text-xs text-slate-700">
                  <thead className="bg-slate-100 sticky top-0 font-bold border-b border-slate-200">
                    <tr>
                      <th className="p-2 text-left">{t('የውጤት መጠን (%)', 'Score Range (%)')}</th>
                      <th className="p-2 text-center">{t('ፊደል', 'Letter')}</th>
                      <th className="p-2 text-right">{t('ነጥብ', 'Points')}</th>
                      <th className="p-2 text-center">{t('መግለጫ', 'Description')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-[11px]">
                    {OFFICIAL_GRADING_SCALE.map((g) => (
                      <tr key={g.letter} className="hover:bg-slate-50">
                        <td className="p-2 font-medium">
                          {`${g.min}% – ${g.max}%`}
                        </td>
                        <td className="p-2 text-center font-black text-emerald-800">{g.letter}</td>
                        <td className="p-2 text-right font-bold font-mono">
                          {g.points === 3.7 ? '3.7' : g.points.toFixed(2)}
                        </td>
                        <td className="p-2 text-center text-slate-600 font-medium">{formatGradeDesc(g.desc, lang)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="mt-4 p-3 bg-emerald-50 rounded-xl border border-emerald-200 text-[11px] text-emerald-900">
              <p className="font-semibold flex items-center gap-1">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700 flex-shrink-0" />
                <span>{t('አድሚን ሁሉንም የተማሪ ውጤቶች፣ ኮርሶችና ቁልፎች የመቆጣጠር ሙሉ ስልጣን አለው።', 'Super Admin has full authority over all student grades, courses, and passkeys.')}</span>
              </p>
            </div>
          </div>

          {/* Live Active Users & Session Monitor (WHO, LOCATION, BROWSER, EMAIL) */}
          <div className="lg:col-span-3 bg-white rounded-3xl shadow-sm border border-emerald-200/90 p-5 sm:p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-3.5">
              <div>
                <h3 className="text-base font-bold text-slate-900 flex items-center gap-2 flex-wrap">
                  <Radio className="w-5 h-5 text-emerald-600 shrink-0" />
                  <span>
                    {t(
                      'በሲስተሙ ውስጥ ገብተው እየተጠቀሙ ያሉ ተጠቃሚዎች (Live Active Users)',
                      'Live Active Users & Session Monitor'
                    )}
                  </span>
                  <span className="bg-emerald-700 text-white text-[11px] font-black px-2.5 py-0.5 rounded-full">
                    {t(`${onlineSessions.length} አሁን ገብተዋል`, `${onlineSessions.length} Online Now`)}
                  </span>
                </h3>
                <p className="text-xs text-slate-500 mt-1">
                  {t(
                    'ማን እንደገባ፣ ከየት አካባቢ እንደሆነ፣ በየትኛው ብሮዘርና ኢሜይል እየተጠቀመ እንዳለ በቀጥታ እዚህ ይታያል።',
                    'Monitor who is currently signed in, their city/region location, browser/device, and email in real time.'
                  )}
                </p>
              </div>

              <div className="inline-flex bg-slate-100 p-1 rounded-xl border border-slate-200 self-start">
                <button
                  type="button"
                  onClick={() => setSessionFilter('online')}
                  className={`px-3 py-1.5 text-xs font-bold rounded-lg cursor-pointer transition-colors ${
                    sessionFilter === 'online' ? 'bg-emerald-700 text-white shadow-2xs' : 'text-slate-600'
                  }`}
                >
                  {t(`አሁን የነቁ (${onlineSessions.length})`, `Online Now (${onlineSessions.length})`)}
                </button>
                <button
                  type="button"
                  onClick={() => setSessionFilter('all')}
                  className={`px-3 py-1.5 text-xs font-bold rounded-lg cursor-pointer transition-colors ${
                    sessionFilter === 'all' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600'
                  }`}
                >
                  {t(`ሁሉም መዝገብ (${activeSessions.length})`, `All Recent (${activeSessions.length})`)}
                </button>
              </div>
            </div>

            {(() => {
              const displayedSessions = sessionFilter === 'online' ? onlineSessions : activeSessions;
              if (displayedSessions.length === 0) {
                return (
                  <div className="bg-slate-50 border border-slate-200 rounded-2xl p-5 text-center space-y-1.5">
                    <Users className="w-8 h-8 text-emerald-600 mx-auto" />
                    <p className="text-sm font-bold text-slate-800">
                      {sessionFilter === 'online'
                        ? t('በአሁኑ ሰዓት የነቃ ሌላ ተጠቃሚ የለም', 'No active user sessions right now')
                        : t('ምንም የተመዘገበ የተጠቃሚ እንቅስቃሴ የለም', 'No session records found')}
                    </p>
                    <p className="text-xs text-slate-500">
                      {t(
                        'ማንኛውም መምህር፣ ዲን፣ ሪጅስተራል ወይም ተማሪ ሲገባ ስሙ፣ አካባቢው፣ ብሮዘሩና ኢሜይሉ ወዲያውኑ ይመዘገባል።',
                        'Whenever any user signs in, their identity, location, browser, and email appear here automatically.'
                      )}
                    </p>
                  </div>
                );
              }

              const nowMs = Date.now();
              return (
                <>
                  {/* Mobile cards (< md) */}
                  <div className="grid grid-cols-1 gap-2.5 md:hidden">
                    {displayedSessions.map((sess) => {
                      const isLive = sess.active && nowMs - sess.lastSeenMs < 180000;
                      const isMe = sess.sessionId === currentSessionId || sess.browserId === currentBrowserId;
                      const isBlocked = Boolean(blockedBrowserMap.get(sess.browserId)?.blocked);
                      return (
                        <div
                          key={sess.sessionId}
                          className={`p-3.5 rounded-2xl border space-y-2 ${
                            isLive ? 'bg-emerald-50/70 border-emerald-300' : 'bg-slate-50 border-slate-200'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span
                                className={`inline-flex items-center gap-1 text-[10px] font-black px-2 py-0.5 rounded-full ${
                                  isLive ? 'bg-emerald-700 text-white' : 'bg-slate-300 text-slate-700'
                                }`}
                              >
                                <span className={`w-1.5 h-1.5 rounded-full ${isLive ? 'bg-amber-300 animate-pulse' : 'bg-slate-500'}`} />
                                {isLive ? t('ገብቷል', 'ONLINE') : t('ወጥቷል', 'OFFLINE')}
                              </span>
                              <span className="bg-slate-800 text-amber-300 text-[10px] font-bold px-2 py-0.5 rounded-lg">
                                {formatRole(sess.role, lang)}
                              </span>
                              {isMe && (
                                <span className="bg-indigo-100 text-indigo-800 text-[10px] font-bold px-2 py-0.5 rounded-lg">
                                  {t('የእርስዎ', 'YOU')}
                                </span>
                              )}
                            </div>
                            <span className="text-[10px] font-mono text-slate-500">
                              {new Date(sess.lastSeenMs).toLocaleTimeString(lang === 'en' ? 'en-US' : 'am-ET')}
                            </span>
                          </div>

                          <div className="text-xs font-extrabold text-slate-900">
                            {sess.userName}{' '}
                            <span className="font-mono font-normal text-slate-500 text-[11px]">({sess.userId})</span>
                          </div>

                          <div className="grid grid-cols-1 gap-1 text-[11px] text-slate-700">
                            <div className="flex items-center gap-1.5">
                              <MapPin className="w-3.5 h-3.5 text-rose-600 shrink-0" />
                              <span>{sess.locationLabel} {sess.ipMasked ? `• ${sess.ipMasked}` : ''}</span>
                            </div>
                            <div className="flex items-center gap-1.5">
                              {sess.deviceType === 'Mobile' ? (
                                <Smartphone className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                              ) : (
                                <Monitor className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                              )}
                              <span>{sess.deviceInfo}</span>
                            </div>
                            <div className="flex items-center gap-1.5">
                              <Mail className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                              <span className={sess.email ? 'font-semibold text-emerald-900' : 'text-slate-400'}>
                                {sess.email || t('ኢሜይል አልገባም', 'No email provided')}
                              </span>
                            </div>
                          </div>

                          <div className="flex items-center justify-end gap-2 pt-1.5 border-t border-slate-200/70">
                            {!isMe && !isBlocked && onBlockBrowserFromSession && (
                              <button
                                type="button"
                                onClick={() => onBlockBrowserFromSession(sess)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 bg-rose-700 hover:bg-rose-800 text-white rounded-lg text-[11px] font-bold cursor-pointer"
                              >
                                <Ban className="w-3 h-3" />
                                <span>{t('ሊንኩን ዝጋ', 'Disable Link')}</span>
                              </button>
                            )}
                            {onDeleteActiveSession && !isMe && (
                              <button
                                type="button"
                                onClick={() => onDeleteActiveSession(sess.sessionId)}
                                className="p-1.5 bg-white hover:bg-rose-100 text-rose-600 border border-rose-200 rounded-lg cursor-pointer"
                                title={t('ሰርዝ', 'Delete')}
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Desktop table (md+) */}
                  <div className="hidden md:block overflow-x-auto border border-slate-200 rounded-2xl">
                    <table className="w-full text-left text-xs text-slate-700">
                      <thead className="bg-slate-100 text-slate-700 font-bold uppercase text-[11px] border-b border-slate-200">
                        <tr>
                          <th className="p-3">{t('ሁኔታ', 'Status')}</th>
                          <th className="p-3">{t('ማን ነው (ተጠቃሚ)', 'User / Identity')}</th>
                          <th className="p-3">{t('አካባቢ (Location)', 'Location & IP')}</th>
                          <th className="p-3">{t('ብሮዘርና መሣሪያ', 'Browser & Device')}</th>
                          <th className="p-3">{t('ኢሜይል (Email)', 'Email')}</th>
                          <th className="p-3">{t('መጨረሻ የታየበት', 'Last Active')}</th>
                          <th className="p-3 text-right">{t('መቆጣጠሪያ', 'Control')}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {displayedSessions.map((sess) => {
                          const isLive = sess.active && nowMs - sess.lastSeenMs < 180000;
                          const isMe = sess.sessionId === currentSessionId || sess.browserId === currentBrowserId;
                          const isBlocked = Boolean(blockedBrowserMap.get(sess.browserId)?.blocked);
                          return (
                            <tr
                              key={sess.sessionId}
                              className={isLive ? 'bg-emerald-50/40 hover:bg-emerald-50/80' : 'hover:bg-slate-50/70'}
                            >
                              <td className="p-3 whitespace-nowrap">
                                <span
                                  className={`inline-flex items-center gap-1.5 text-[10px] font-black px-2.5 py-1 rounded-full ${
                                    isLive ? 'bg-emerald-700 text-white' : 'bg-slate-200 text-slate-700'
                                  }`}
                                >
                                  <span className={`w-1.5 h-1.5 rounded-full ${isLive ? 'bg-amber-300 animate-pulse' : 'bg-slate-500'}`} />
                                  {isLive ? t('አሁን ገብቷል', 'ONLINE') : t('ወጥቷል', 'ENDED')}
                                </span>
                              </td>
                              <td className="p-3">
                                <div className="font-bold text-slate-900 flex items-center gap-1.5 flex-wrap">
                                  <span>{sess.userName}</span>
                                  {isMe && (
                                    <span className="bg-indigo-100 text-indigo-800 text-[10px] font-bold px-1.5 py-0.5 rounded">
                                      {t('የእርስዎ', 'YOU')}
                                    </span>
                                  )}
                                </div>
                                <div className="flex items-center gap-1.5 mt-0.5">
                                  <span className="bg-slate-800 text-amber-300 text-[10px] font-bold px-1.5 py-0.5 rounded">
                                    {formatRole(sess.role, lang)}
                                  </span>
                                  <span className="font-mono text-[10px] text-slate-500">{sess.userId}</span>
                                </div>
                              </td>
                              <td className="p-3">
                                <div className="font-semibold text-slate-800 flex items-center gap-1">
                                  <MapPin className="w-3.5 h-3.5 text-rose-600 shrink-0" />
                                  <span>{sess.locationLabel}</span>
                                </div>
                                {sess.ipMasked && (
                                  <div className="text-[10px] font-mono text-slate-500 pl-4">{sess.ipMasked}</div>
                                )}
                              </td>
                              <td className="p-3">
                                <div className="font-semibold text-slate-800 flex items-center gap-1">
                                  {sess.deviceType === 'Mobile' ? (
                                    <Smartphone className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                                  ) : (
                                    <Monitor className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                                  )}
                                  <span>{sess.browserName}</span>
                                </div>
                                <div className="text-[10px] text-slate-500 pl-4">
                                  {sess.osName || sess.deviceType || ''} • {sess.browserId.slice(0, 12)}
                                </div>
                              </td>
                              <td className="p-3">
                                {sess.email ? (
                                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-900 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-lg">
                                    <Mail className="w-3 h-3 text-emerald-700" />
                                    {sess.email}
                                  </span>
                                ) : (
                                  <span className="text-[11px] text-slate-400">{t('አልተገለጸም', 'Not provided')}</span>
                                )}
                              </td>
                              <td className="p-3 font-mono text-[11px] text-slate-500 whitespace-nowrap">
                                <div className="flex items-center gap-1">
                                  <Clock className="w-3 h-3 text-slate-400" />
                                  <span>{new Date(sess.lastSeenMs).toLocaleTimeString(lang === 'en' ? 'en-US' : 'am-ET')}</span>
                                </div>
                                <div className="text-[10px] text-slate-400">
                                  {t('ገባ:', 'In:')} {new Date(sess.loginAtMs).toLocaleTimeString(lang === 'en' ? 'en-US' : 'am-ET')}
                                </div>
                              </td>
                              <td className="p-3 text-right whitespace-nowrap">
                                <div className="inline-flex items-center gap-1.5">
                                  {!isMe && !isBlocked && onBlockBrowserFromSession && (
                                    <button
                                      type="button"
                                      onClick={() => onBlockBrowserFromSession(sess)}
                                      className="inline-flex items-center gap-1 px-2.5 py-1 bg-rose-700 hover:bg-rose-800 text-white rounded-lg text-[11px] font-bold cursor-pointer"
                                    >
                                      <Ban className="w-3 h-3" />
                                      <span>{t('ሊንኩን ዝጋ', 'Disable Link')}</span>
                                    </button>
                                  )}
                                  {isBlocked && (
                                    <span className="text-[10px] font-bold text-rose-700 bg-rose-100 px-2 py-0.5 rounded-full">
                                      {t('ታግዷል', 'Blocked')}
                                    </span>
                                  )}
                                  {onDeleteActiveSession && !isMe && (
                                    <button
                                      type="button"
                                      onClick={() => onDeleteActiveSession(sess.sessionId)}
                                      className="p-1.5 bg-white hover:bg-rose-100 text-rose-600 border border-rose-200 rounded-lg cursor-pointer"
                                      title={t('ሰርዝ', 'Delete')}
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  )}
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </>
              );
            })()}
          </div>

          {/* Failed / Unauthorized Login Attempts Log Panel + gela.desta@gmail.com Alert Dispatch */}
          <div
            ref={securityAlertsSectionRef}
            className="lg:col-span-3 bg-white rounded-3xl shadow-sm border border-rose-200/80 p-5 sm:p-6 space-y-4"
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-3.5">
              <div>
                <h3 className="text-base font-bold text-slate-900 flex items-center gap-2 flex-wrap">
                  <ShieldAlert className="w-5 h-5 text-rose-600 shrink-0" />
                  <span>
                    {t(
                      'ልክ ባልሆነ ሚስጥር ቁጥር በውሸት የመግባትና አሳሳቢ እንቅስቃሴ ማሳወቂያዎች (Security Alert Log)',
                      'Security Alerts & Suspicious Activity Log'
                    )}
                  </span>
                  {unreadSecurityAlerts.length > 0 && (
                    <span className="bg-rose-600 text-white text-[11px] font-black px-2 py-0.5 rounded-full">
                      {t(`${unreadSecurityAlerts.length} አዲስ`, `${unreadSecurityAlerts.length} Unread`)}
                    </span>
                  )}
                </h3>
                <p className="text-xs text-slate-500 mt-1">
                  {t(
                    'ማንኛውም ሰው በተሳሳተ የይለፍ ቃል/ቁልፍ ሲሞክር ወይም አሳሳቢ ጉዳይ ሲፈጠር እዚህ ይመዘገባል፤ ወደ gela.desta@gmail.com ኢሜይል፣ ወደ 0925701628 SMS እና ወደ ቴሌግራም መልዕክት ይላካል።',
                    'Every invalid login or suspicious activity is logged here and triggers alerts via Email (gela.desta@gmail.com), SMS (0925701628), and Telegram.'
                  )}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex bg-slate-100 p-1 rounded-xl border border-slate-200">
                  <button
                    type="button"
                    onClick={() => setAlertFilter('all')}
                    className={`px-2.5 py-1 text-xs font-bold rounded-lg cursor-pointer transition-colors ${
                      alertFilter === 'all' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600'
                    }`}
                  >
                    {t(`ሁሉም (${securityAlerts.length})`, `All (${securityAlerts.length})`)}
                  </button>
                  <button
                    type="button"
                    onClick={() => setAlertFilter('unread')}
                    className={`px-2.5 py-1 text-xs font-bold rounded-lg cursor-pointer transition-colors ${
                      alertFilter === 'unread' ? 'bg-rose-600 text-white shadow-2xs' : 'text-slate-600'
                    }`}
                  >
                    {t(`ያልተነበቡ (${unreadSecurityAlerts.length})`, `Unread (${unreadSecurityAlerts.length})`)}
                  </button>
                </div>

                {unreadSecurityAlerts.length > 0 && onMarkAllSecurityAlertsRead && (
                  <button
                    type="button"
                    onClick={onMarkAllSecurityAlertsRead}
                    className="inline-flex items-center gap-1.5 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold px-3 py-1.5 rounded-xl shadow-xs cursor-pointer transition-colors"
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>{t('ሁሉንም አንብቤያለሁ', 'Mark All Read')}</span>
                  </button>
                )}

                {securityAlerts.length > 0 && onClearAllSecurityAlerts && (
                  <button
                    type="button"
                    onClick={() => {
                      if (
                        window.confirm(
                          t(
                            'ሁሉንም የመግባት ሙከራ ማሳወቂያዎች ማጽዳት ይፈልጋሉ?',
                            'Are you sure you want to clear all login alert logs?'
                          )
                        )
                      ) {
                        onClearAllSecurityAlerts();
                      }
                    }}
                    className="inline-flex items-center gap-1.5 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-bold px-3 py-1.5 rounded-xl cursor-pointer transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>{t('መዝገቡን አጽዳ', 'Clear Log')}</span>
                  </button>
                )}
              </div>
            </div>

            {/* Super Admin Email, SMS & Telegram Warning Dispatch Cards */}
            <div className="grid grid-cols-1 lg:grid-cols-2 xl:grid-cols-3 gap-3">
              {/* Email Dispatch Card (gela.desta@gmail.com) */}
              <div
                className={`rounded-2xl border p-4 flex flex-col justify-between gap-3 ${
                  emailProviderStatus?.configured
                    ? 'bg-emerald-50/70 border-emerald-200'
                    : 'bg-amber-50/80 border-amber-300'
                }`}
              >
                <div className="flex items-start gap-3">
                  <div
                    className={`p-2 rounded-xl shrink-0 ${
                      emailProviderStatus?.configured ? 'bg-emerald-700 text-white' : 'bg-amber-500 text-slate-950'
                    }`}
                  >
                    <Mail className="w-4 h-4" />
                  </div>
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-xs font-extrabold text-slate-900">
                        {t('የዋና አድሚን ኢሜይል፦', 'Super Admin Email:')}
                      </span>
                      <span className="font-mono text-xs font-black text-emerald-900 bg-white px-2 py-0.5 rounded-lg border border-slate-200">
                        {emailProviderStatus?.targetEmail || 'gela.desta@gmail.com'}
                      </span>
                      <span
                        className={`text-[10px] font-black px-2 py-0.5 rounded-full ${
                          emailProviderStatus?.configured
                            ? 'bg-emerald-700 text-white'
                            : 'bg-amber-600 text-white'
                        }`}
                      >
                        {emailProviderStatus?.configured
                          ? t(`● ንቁ (${emailProviderStatus.provider})`, `● Active (${emailProviderStatus.provider})`)
                          : t('● SMTP/Resend ቁልፍ ይፈልጋል', '● Pending Secrets Config')}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-600">
                      {emailProviderStatus?.configured
                        ? t(
                            'አሳሳቢ ሙከራ ሲኖር ወዲያውኑ ወደ gela.desta@gmail.com የማስጠንቀቂያ ኢሜይል በራስ-ሰር ይላካል።',
                            'Automatic warning emails are enabled and sent immediately to gela.desta@gmail.com.'
                          )
                        : t(
                            'በSettings → Secrets ውስጥ SMTP_USER እና SMTP_PASS (ወይም RESEND_API_KEY) ያስገቡ።',
                            'Add SMTP_USER & SMTP_PASS (or RESEND_API_KEY) in Settings → Secrets.'
                          )}
                    </p>
                  </div>
                </div>

                {onSendTestAdminEmail && (
                  <button
                    type="button"
                    disabled={isSendingTestEmail}
                    onClick={async () => {
                      setIsSendingTestEmail(true);
                      try {
                        await onSendTestAdminEmail();
                      } finally {
                        setIsSendingTestEmail(false);
                      }
                    }}
                    className="inline-flex items-center justify-center gap-1.5 bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold px-3.5 py-2 rounded-xl shadow-xs cursor-pointer transition-colors whitespace-nowrap self-start sm:self-end"
                  >
                    <Send className="w-3.5 h-3.5 text-amber-300" />
                    <span>
                      {isSendingTestEmail
                        ? t('በመላክ ላይ...', 'Sending...')
                        : t('የሙከራ ኢሜይል ላክ', 'Send Test Email')}
                    </span>
                  </button>
                )}
              </div>

              {/* SMS Dispatch Card (0925701628 / +251925701628) */}
              <div
                className={`rounded-2xl border p-4 flex flex-col justify-between gap-3 ${
                  smsProviderStatus?.configured
                    ? 'bg-emerald-50/70 border-emerald-200'
                    : 'bg-amber-50/80 border-amber-300'
                }`}
              >
                <div className="flex items-start gap-3">
                  <div
                    className={`p-2 rounded-xl shrink-0 ${
                      smsProviderStatus?.configured ? 'bg-emerald-700 text-white' : 'bg-amber-500 text-slate-950'
                    }`}
                  >
                    <MessageSquare className="w-4 h-4" />
                  </div>
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-xs font-extrabold text-slate-900">
                        {t('የማስጠንቀቂያ SMS ስልክ፦', 'Super Admin SMS:')}
                      </span>
                      <span className="font-mono text-xs font-black text-emerald-900 bg-white px-2 py-0.5 rounded-lg border border-slate-200">
                        {smsProviderStatus?.displayPhone || '0925701628'} ({smsProviderStatus?.targetPhone || '+251925701628'})
                      </span>
                      <span
                        className={`text-[10px] font-black px-2 py-0.5 rounded-full ${
                          smsProviderStatus?.configured
                            ? 'bg-emerald-700 text-white'
                            : 'bg-amber-600 text-white'
                        }`}
                      >
                        {smsProviderStatus?.configured
                          ? t(`● ንቁ (${smsProviderStatus.provider})`, `● Active (${smsProviderStatus.provider})`)
                          : t('● SMS ቁልፍ ይፈልጋል', '● Pending Secrets Config')}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-600">
                      {smsProviderStatus?.configured
                        ? t(
                            'በተሳሳተ መረጃ ለመግባት ሲሞከር ወዲያውኑ ወደ 0925701628 SMS መልዕክት ይላካል።',
                            'Automatic SMS warnings are sent immediately to 0925701628 on wrong login attempts.'
                          )
                        : t(
                            'SMS በራስ-ሰር እንዲላክ በSettings → Secrets ውስጥ AFROMESSAGE_TOKEN (ለኢትዮጵያ) ወይም TWILIO_* ቁልፎችን ያስገቡ።',
                            'Add AFROMESSAGE_TOKEN (for Ethiopia) or TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN & TWILIO_FROM_NUMBER in Settings → Secrets.'
                          )}
                    </p>
                  </div>
                </div>

                {onSendTestAdminSms && (
                  <button
                    type="button"
                    disabled={isSendingTestSms}
                    onClick={async () => {
                      setIsSendingTestSms(true);
                      try {
                        await onSendTestAdminSms();
                      } finally {
                        setIsSendingTestSms(false);
                      }
                    }}
                    className="inline-flex items-center justify-center gap-1.5 bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold px-3.5 py-2 rounded-xl shadow-xs cursor-pointer transition-colors whitespace-nowrap self-start sm:self-end"
                  >
                    <MessageSquare className="w-3.5 h-3.5 text-amber-300" />
                    <span>
                      {isSendingTestSms
                        ? t('በመላክ ላይ...', 'Sending...')
                        : t('የሙከራ SMS ላክ', 'Send Test SMS')}
                    </span>
                  </button>
                )}
              </div>

              {/* Telegram Bot Dispatch Card */}
              <div
                className={`rounded-2xl border p-4 flex flex-col justify-between gap-3 ${
                  telegramProviderStatus?.configured
                    ? 'bg-sky-50/70 border-sky-200'
                    : 'bg-amber-50/80 border-amber-300'
                }`}
              >
                <div className="flex items-start gap-3">
                  <div
                    className={`p-2 rounded-xl shrink-0 ${
                      telegramProviderStatus?.configured ? 'bg-sky-600 text-white' : 'bg-amber-500 text-slate-950'
                    }`}
                  >
                    <Send className="w-4 h-4" />
                  </div>
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-xs font-extrabold text-slate-900">
                        {t('የቴሌግራም ማስጠንቀቂያ፦', 'Super Admin Telegram:')}
                      </span>
                      {telegramProviderStatus?.maskedChatId && (
                        <span className="font-mono text-xs font-black text-sky-900 bg-white px-2 py-0.5 rounded-lg border border-slate-200">
                          {t(`Chat: ${telegramProviderStatus.maskedChatId}`, `Chat: ${telegramProviderStatus.maskedChatId}`)}
                        </span>
                      )}
                      <span
                        className={`text-[10px] font-black px-2 py-0.5 rounded-full ${
                          telegramProviderStatus?.configured
                            ? 'bg-sky-700 text-white'
                            : 'bg-amber-600 text-white'
                        }`}
                      >
                        {telegramProviderStatus?.configured
                          ? t('● ንቁ (Telegram Bot)', '● Active (Telegram Bot)')
                          : t('● Bot Token & Chat ID ይፈልጋል', '● Pending Bot Config')}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-600">
                      {telegramProviderStatus?.configured
                        ? t(
                            'በተሳሳተ መረጃ ለመግባት ሲሞከር ወዲያውኑ ወደ ቴሌግራምዎ በነፃና በፍጥነት ማስጠንቀቂያ ይላካል።',
                            'Instant free Telegram alerts are active for all wrong login and suspicious attempts.'
                          )
                        : t(
                            'ከ@BotFather (TELEGRAM_BOT_TOKEN) እና ከ@userinfobot (TELEGRAM_CHAT_ID) በመውሰድ በSettings → Secrets ውስጥ ያስገቡና ለቦቱ /start ይላኩ።',
                            'Add TELEGRAM_BOT_TOKEN (from @BotFather) and TELEGRAM_CHAT_ID (from @userinfobot) in Settings → Secrets, then send /start to your bot.'
                          )}
                    </p>
                  </div>
                </div>

                {onSendTestAdminTelegram && (
                  <button
                    type="button"
                    disabled={isSendingTestTelegram}
                    onClick={async () => {
                      setIsSendingTestTelegram(true);
                      try {
                        await onSendTestAdminTelegram();
                      } finally {
                        setIsSendingTestTelegram(false);
                      }
                    }}
                    className="inline-flex items-center justify-center gap-1.5 bg-sky-700 hover:bg-sky-800 text-white text-xs font-bold px-3.5 py-2 rounded-xl shadow-xs cursor-pointer transition-colors whitespace-nowrap self-start sm:self-end"
                  >
                    <Send className="w-3.5 h-3.5 text-amber-300" />
                    <span>
                      {isSendingTestTelegram
                        ? t('በመላክ ላይ...', 'Sending...')
                        : t('የሙከራ Telegram ላክ', 'Send Test Telegram')}
                    </span>
                  </button>
                )}
              </div>
            </div>

            {/* Interactive Telegram Student Grade Lookup Bot Status */}
            <div className="bg-gradient-to-r from-emerald-50 via-white to-sky-50 border border-emerald-200 rounded-2xl p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <div className="p-2 rounded-xl bg-emerald-700 text-white shrink-0">
                  <GraduationCap className="w-4 h-4" />
                </div>
                <div className="space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-xs font-extrabold text-slate-900">
                      {t('የተማሪዎች ቴሌግራም ውጤት መመልከቻ ቦት፦', 'Student Grade Lookup Telegram Bot:')}
                    </span>
                    {effectiveStudentBotStatus?.botUsername && (
                      <span className="font-mono text-xs font-black text-emerald-900 bg-white px-2 py-0.5 rounded-lg border border-emerald-200">
                        @{effectiveStudentBotStatus.botUsername}
                      </span>
                    )}
                    <span
                      className={`text-[10px] font-black px-2 py-0.5 rounded-full ${
                        effectiveStudentBotStatus?.configured && effectiveStudentBotStatus.running
                          ? 'bg-emerald-700 text-white'
                          : 'bg-amber-600 text-white'
                      }`}
                    >
                      {effectiveStudentBotStatus?.configured && effectiveStudentBotStatus.running
                        ? t(`● ንቁ (${effectiveStudentBotStatus.mode})`, `● Active (${effectiveStudentBotStatus.mode})`)
                        : t('● Bot Token ይፈልጋል', '● Pending Bot Token')}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-600">
                    {effectiveStudentBotStatus?.configured
                      ? t(
                          'ተማሪዎች በቴሌግራም ቦቱ ላይ መለያ ቁጥራቸውን (ለምሳሌ፡ dep201801 ወይም deg201901) በመጻፍ የመጀመሪያ ስማቸውን ካረጋገጡ በኋላ ውጤታቸውንና መታወቂያ PDF ማየት ይችላሉ። ዋና አድሚን /admin ወይም "ዋና አድሚን" በመጻፍ ምስጢር ቁጥሩን ሲልክ ሁሉንም የአስተዳደር መረጃዎች (ተማሪዎች፣ መምህራን፣ ውጤቶች፣ ፋይናንስ፣ ደህንነት እና ቁልፎች) ማየት ይችላል።',
                          'Students can enter their ID and verify their first name to view grades and ID Card PDFs. The Super Admin can send /admin and enter their secret PIN to access all students, instructors, grades, finance, security alerts, and passkeys.'
                        )
                      : t(
                          'STUDENT_TELEGRAM_BOT_TOKEN (ወይም TELEGRAM_BOT_TOKEN) በSettings → Secrets ውስጥ ሲጨመር ቦቱ በራስ-ሰር ይነሳል።',
                          'Add STUDENT_TELEGRAM_BOT_TOKEN (or TELEGRAM_BOT_TOKEN) in Settings → Secrets to activate interactive student grade lookups.'
                        )}
                  </p>
                  {effectiveStudentBotStatus?.firestoreStats && (
                    <p className="text-[10px] font-semibold text-emerald-800">
                      {t(
                        `📦 የተጫነ መረጃ: ${effectiveStudentBotStatus.firestoreStats.students} ተማሪዎች · ${effectiveStudentBotStatus.firestoreStats.courses} ኮርሶች · ${effectiveStudentBotStatus.firestoreStats.gradesKeys} ውጤቶች | የመልዕክት ፍተሻ: ${effectiveStudentBotStatus.pollCount ?? 0} (${effectiveStudentBotStatus.totalUpdatesProcessed ?? 0} ተስተናግደዋል)${effectiveStudentBotStatus.watchdogActive ? ` · 🛡️ 24/7 Watchdog (${Math.floor((effectiveStudentBotStatus.uptimeSeconds || 0) / 60)} ደቂቃ)` : ''}`,
                        `📦 Loaded: ${effectiveStudentBotStatus.firestoreStats.students} students · ${effectiveStudentBotStatus.firestoreStats.courses} courses · ${effectiveStudentBotStatus.firestoreStats.gradesKeys} grade entries | Polls: ${effectiveStudentBotStatus.pollCount ?? 0} (${effectiveStudentBotStatus.totalUpdatesProcessed ?? 0} updates)${effectiveStudentBotStatus.watchdogActive ? ` · 🛡️ 24/7 Watchdog (${Math.floor((effectiveStudentBotStatus.uptimeSeconds || 0) / 60)}m)` : ''}`
                      )}
                    </p>
                  )}
                  {effectiveStudentBotStatus?.configured && effectiveStudentBotStatus.mode === 'POLLING' && (
                    <p className="text-[10px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2 py-1">
                      {t(
                        'ℹ️ ማሳሰቢያ፡ በAI Studio Preview/Shared ሁኔታ ሁሉም ብራውዘሮች ሲዘጉ Cloud ሰርቨሩ ስለሚተኛ ቦቱ ይቆማል። 24/7 ሙሉ በሙሉ እንዲሰራ በGoogle Cloud Run (Deploy → Allow unauthenticated) ላይ ያውጡት — Webhook በራስ-ሰር ይበራል።',
                        'ℹ️ Note: In AI Studio Preview/Shared mode, the container sleeps once all browsers close. To keep the bot awake 24/7 even with zero browsers open, publish via Deploy → Cloud Run (Allow unauthenticated) so 24/7 Webhook activates automatically.'
                      )}
                    </p>
                  )}
                  {(effectiveStudentBotStatus?.lastError || effectiveStudentBotStatus?.firestoreStats?.lastFirestoreError) && (
                    <p className="text-[10px] font-bold text-rose-700">
                      ⚠️ {effectiveStudentBotStatus.lastError || effectiveStudentBotStatus.firestoreStats?.lastFirestoreError}
                    </p>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 self-start sm:self-center">
                {effectiveStudentBotStatus?.configured && (
                  <button
                    type="button"
                    disabled={isTestingStudentBot}
                    onClick={async () => {
                      setIsTestingStudentBot(true);
                      try {
                        const res = await testTelegramStudentBot();
                        if (res.status) setStudentBotLiveOverride(res.status);
                        if (res.ok) {
                          const stats = res.status.firestoreStats;
                          showNotify?.(
                            t(
                              `ቦቱ በስኬት ተፈትሿል! (${stats?.students ?? 0} ተማሪዎች፣ ${stats?.gradesKeys ?? 0} ውጤቶች ተገኝተዋል${res.adminTestMessageSent ? ' · ወደ ቴሌግራም የሙከራ መልዕክት ተልኳል' : ''})`,
                              `Bot verified! (${stats?.students ?? 0} students, ${stats?.gradesKeys ?? 0} grades loaded${res.adminTestMessageSent ? ' · test sent to Telegram' : ''})`
                            ),
                            'success'
                          );
                        } else {
                          showNotify?.(
                            t(`የቦቱ ፍተሻ እክል: ${res.error || 'Unknown error'}`, `Bot check error: ${res.error || 'Unknown error'}`),
                            'error'
                          );
                        }
                      } finally {
                        setIsTestingStudentBot(false);
                      }
                    }}
                    className="inline-flex items-center justify-center gap-1.5 bg-white hover:bg-emerald-50 text-emerald-900 border border-emerald-300 text-xs font-bold px-3 py-2 rounded-xl shadow-2xs cursor-pointer transition-colors whitespace-nowrap"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${isTestingStudentBot ? 'animate-spin' : ''}`} />
                    <span>{isTestingStudentBot ? t('በመፈተሽ ላይ...', 'Checking...') : t('ቦቱን ፈትሽ', 'Check Bot')}</span>
                  </button>
                )}

                {effectiveStudentBotStatus?.botUsername && (
                  <a
                    href={`https://t.me/${effectiveStudentBotStatus.botUsername}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center justify-center gap-1.5 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold px-3.5 py-2 rounded-xl shadow-xs transition-colors whitespace-nowrap"
                  >
                    <ExternalLink className="w-3.5 h-3.5 text-amber-300" />
                    <span>{t(`@${effectiveStudentBotStatus.botUsername} ክፈት`, `Open @${effectiveStudentBotStatus.botUsername}`)}</span>
                  </a>
                )}
              </div>
            </div>

            {(() => {
              const displayedAlerts = alertFilter === 'unread' ? unreadSecurityAlerts : securityAlerts;
              if (displayedAlerts.length === 0) {
                return (
                  <div className="bg-emerald-50/60 border border-emerald-200 rounded-2xl p-6 text-center space-y-1.5">
                    <CheckCircle2 className="w-8 h-8 text-emerald-600 mx-auto" />
                    <p className="text-sm font-bold text-emerald-900">
                      {alertFilter === 'unread'
                        ? t('ምንም ያልተነበበ የውሸት መግቢያ ሙከራ የለም', 'No unread unauthorized login attempts')
                        : t('ምንም የተመዘገበ የውሸት መግቢያ ሙከራ የለም', 'No unauthorized login attempts recorded')}
                    </p>
                    <p className="text-xs text-emerald-700">
                      {t(
                        'ማንኛውም ሰው በተሳሳተ ሚስጥር ቁጥር ሲሞክር ወዲያውኑ ማሳወቂያ እዚህ ይታያል።',
                        'Any failed login using incorrect credentials will appear here immediately.'
                      )}
                    </p>
                  </div>
                );
              }

              const buildMailtoHref = (alert: FailedLoginAlert) => {
                const target = alert.emailTarget || 'gela.desta@gmail.com';
                const subject = encodeURIComponent(`[${alert.severity || 'HIGH'}] Security Alert — ${alert.role} (${alert.reason})`);
                const body = encodeURIComponent(
                  `Role: ${alert.role}\nTarget: ${alert.attemptedTarget}\nReason: ${alert.reason}\nKey (Masked): ${alert.maskedKey}\nEmail: ${alert.email || 'Not provided'}\nLocation: ${alert.locationLabel || 'Unknown'}\nDevice/Browser: ${alert.deviceInfo || 'Web Browser'}\nTime: ${alert.timestampIso}`
                );
                return `mailto:${target}?subject=${subject}&body=${body}`;
              };

              const buildSmsHref = (alert: FailedLoginAlert) => {
                const targetPhone = alert.smsTarget || '+251925701628';
                const body = encodeURIComponent(
                  `[Birbir Bible School ${alert.severity || 'HIGH'}] ${alert.role} (${alert.attemptedTarget}) - ${alert.reason} | Key: ${alert.maskedKey} | Loc: ${alert.locationLabel || 'Unknown'}`
                );
                return `sms:${targetPhone}?body=${body}`;
              };

              const buildTelegramShareHref = (alert: FailedLoginAlert) => {
                const text = encodeURIComponent(
                  `🚨 [Birbir Bible School ${alert.severity || 'HIGH'}] ${alert.role} (${alert.attemptedTarget}) - ${alert.reason} | Key: ${alert.maskedKey} | Loc: ${alert.locationLabel || 'Unknown'} | Browser: ${alert.deviceInfo || 'Web'}`
                );
                return `https://t.me/share/url?url=${encodeURIComponent('https://t.me')}&text=${text}`;
              };

              const renderEmailBadge = (alert: FailedLoginAlert) => {
                if (alert.emailDispatchStatus === 'SENT' || alert.emailNotified) {
                  return (
                    <span className="inline-flex items-center gap-1 text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-300 px-2 py-0.5 rounded-full">
                      <Check className="w-3 h-3" />
                      {t('ኢሜይል ተልኳል', 'Email Sent')}
                    </span>
                  );
                }
                return (
                  <a
                    href={buildMailtoHref(alert)}
                    className="inline-flex items-center gap-1 text-[10px] font-bold bg-amber-100 hover:bg-amber-200 text-amber-900 border border-amber-300 px-2 py-0.5 rounded-full"
                    title={t('በኢሜይል መተግበሪያ ወደ gela.desta@gmail.com ላክ', 'Forward alert via mail app to gela.desta@gmail.com')}
                  >
                    <Mail className="w-3 h-3" />
                    {alert.emailDispatchStatus === 'FAILED'
                      ? t('ኢሜይል አልተሳካም (Forward)', 'Failed (Forward)')
                      : t('በእጅ ላክ (Mailto)', 'Forward Email')}
                  </a>
                );
              };

              const renderSmsBadge = (alert: FailedLoginAlert) => {
                if (alert.smsDispatchStatus === 'SENT' || alert.smsNotified) {
                  return (
                    <span className="inline-flex items-center gap-1 text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-300 px-2 py-0.5 rounded-full">
                      <Check className="w-3 h-3" />
                      {t('SMS ተልኳል (0925701628)', 'SMS Sent')}
                    </span>
                  );
                }
                return (
                  <a
                    href={buildSmsHref(alert)}
                    className="inline-flex items-center gap-1 text-[10px] font-bold bg-amber-100 hover:bg-amber-200 text-amber-900 border border-amber-300 px-2 py-0.5 rounded-full"
                    title={t('በSMS መተግበሪያ ወደ 0925701628 ላክ', 'Forward alert via SMS app to 0925701628')}
                  >
                    <MessageSquare className="w-3 h-3" />
                    {alert.smsDispatchStatus === 'FAILED'
                      ? t('SMS አልተሳካም (Forward)', 'SMS Failed')
                      : t('በSMS ላክ (0925701628)', 'Send SMS')}
                  </a>
                );
              };

              const renderTelegramBadge = (alert: FailedLoginAlert) => {
                if (alert.telegramDispatchStatus === 'SENT' || alert.telegramNotified) {
                  return (
                    <span className="inline-flex items-center gap-1 text-[10px] font-bold bg-sky-100 text-sky-900 border border-sky-300 px-2 py-0.5 rounded-full">
                      <Check className="w-3 h-3" />
                      {t('Telegram ተልኳል', 'Telegram Sent')}
                    </span>
                  );
                }
                return (
                  <a
                    href={buildTelegramShareHref(alert)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-[10px] font-bold bg-sky-50 hover:bg-sky-100 text-sky-900 border border-sky-300 px-2 py-0.5 rounded-full"
                    title={t('በቴሌግራም መልዕክቱን አጋራ/ላክ', 'Share alert on Telegram')}
                  >
                    <Send className="w-3 h-3" />
                    {alert.telegramDispatchStatus === 'FAILED'
                      ? t('Telegram አልተሳካም (Share)', 'Telegram Failed')
                      : t('በTelegram ላክ', 'Share Telegram')}
                  </a>
                );
              };

              return (
                <>
                  {/* Mobile cards (< md) */}
                  <div className="grid grid-cols-1 gap-2.5 md:hidden">
                    {displayedAlerts.map((alert) => (
                      <div
                        key={alert.id}
                        className={`p-3.5 rounded-2xl border space-y-2 ${
                          alert.read
                            ? 'bg-slate-50 border-slate-200'
                            : 'bg-rose-50/90 border-rose-300 shadow-xs'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            {!alert.read && (
                              <span className="bg-rose-600 text-white text-[10px] font-black px-2 py-0.5 rounded-full">
                                {t('አዲስ', 'NEW')}
                              </span>
                            )}
                            {alert.severity && (
                              <span
                                className={`text-[10px] font-black px-2 py-0.5 rounded-full ${
                                  alert.severity === 'CRITICAL'
                                    ? 'bg-rose-900 text-amber-300'
                                    : alert.severity === 'HIGH'
                                    ? 'bg-amber-600 text-white'
                                    : 'bg-slate-200 text-slate-700'
                                }`}
                              >
                                {alert.severity}
                              </span>
                            )}
                            <span className="bg-slate-800 text-amber-300 text-[10px] font-bold px-2 py-0.5 rounded-lg">
                              {formatRole(alert.role, lang)}
                            </span>
                            <span className="text-xs font-bold text-slate-900">{formatAlertTarget(alert)}</span>
                          </div>
                          <span className="text-[10px] text-slate-500 font-mono">
                            {new Date(alert.timestampMs).toLocaleString(lang === 'en' ? 'en-US' : 'am-ET')}
                          </span>
                        </div>

                        <div className="text-xs text-rose-800 font-semibold">
                          {formatAlertReason(alert.reason)}
                        </div>

                        <div className="text-[11px] text-slate-700 space-y-0.5">
                          {alert.locationLabel && (
                            <div className="flex items-center gap-1">
                              <MapPin className="w-3 h-3 text-rose-600 shrink-0" />
                              <span>{alert.locationLabel}</span>
                            </div>
                          )}
                          {alert.email && (
                            <div className="flex items-center gap-1">
                              <Mail className="w-3 h-3 text-emerald-700 shrink-0" />
                              <span>{alert.email}</span>
                            </div>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600 pt-1 border-t border-slate-200/70">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span>{t('የገባ ቁልፍ:', 'Entered:')}</span>
                            <span className="font-mono font-bold bg-white px-2 py-0.5 rounded border border-slate-200 text-rose-700">
                              {alert.maskedKey}
                            </span>
                            {renderEmailBadge(alert)}
                            {renderSmsBadge(alert)}
                            {renderTelegramBadge(alert)}
                            {alert.browserId && (
                              <span
                                className={`font-mono text-[10px] px-1.5 py-0.5 rounded border ${
                                  blockedBrowserMap.get(alert.browserId)?.blocked
                                    ? 'bg-rose-100 text-rose-800 border-rose-300 font-bold'
                                    : 'bg-slate-100 text-slate-600 border-slate-200'
                                }`}
                              >
                                {blockedBrowserMap.get(alert.browserId)?.blocked
                                  ? t('🚫 ሊንኩ ተዘግቷል', '🚫 Link Disabled')
                                  : alert.browserId === currentBrowserId
                                  ? t('💻 የእርስዎ አሳሽ', '💻 Your Browser')
                                  : alert.browserId.slice(0, 12)}
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-1.5 flex-wrap">
                            {alert.browserId && alert.browserId !== currentBrowserId && (() => {
                              const existing = blockedBrowserMap.get(alert.browserId);
                              if (existing?.blocked && onToggleBrowserBlock) {
                                return (
                                  <button
                                    type="button"
                                    onClick={() => onToggleBrowserBlock(existing)}
                                    className="inline-flex items-center gap-1 px-2.5 py-1 bg-emerald-700 hover:bg-emerald-800 text-white rounded-lg text-[11px] font-bold cursor-pointer"
                                  >
                                    <Link2 className="w-3 h-3" />
                                    <span>{t('ሊንኩን ክፈት', 'Enable Link')}</span>
                                  </button>
                                );
                              }
                              if (onBlockBrowserFromAlert) {
                                return (
                                  <button
                                    type="button"
                                    onClick={() => onBlockBrowserFromAlert(alert)}
                                    className="inline-flex items-center gap-1 px-2.5 py-1 bg-rose-700 hover:bg-rose-800 text-white rounded-lg text-[11px] font-bold cursor-pointer"
                                  >
                                    <Ban className="w-3 h-3" />
                                    <span>{t('ሊንኩን ዝጋ', 'Disable Link')}</span>
                                  </button>
                                );
                              }
                              return null;
                            })()}
                            {onRetrySecurityAlert &&
                              ((!alert.emailNotified && alert.emailDispatchStatus !== 'SENT') ||
                                (!alert.telegramNotified && alert.telegramDispatchStatus !== 'SENT')) && (
                                <button
                                  type="button"
                                  disabled={retryingAlertId === alert.id}
                                  onClick={async () => {
                                    setRetryingAlertId(alert.id);
                                    try {
                                      await onRetrySecurityAlert(alert);
                                    } finally {
                                      setRetryingAlertId(null);
                                    }
                                  }}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 bg-sky-700 hover:bg-sky-800 disabled:opacity-60 text-white rounded-lg text-[11px] font-bold cursor-pointer"
                                  title={t('በኢሜይልና በቴሌግራም እንደገና ላክ', 'Resend alert via Email & Telegram')}
                                >
                                  <RefreshCw className={`w-3 h-3 ${retryingAlertId === alert.id ? 'animate-spin' : ''}`} />
                                  <span>{t('እንደገና ላክ', 'Resend')}</span>
                                </button>
                              )}
                            {!alert.read && onMarkSecurityAlertRead && (
                              <button
                                type="button"
                                onClick={() => onMarkSecurityAlertRead(alert.id)}
                                className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-[11px] font-bold cursor-pointer"
                              >
                                {t('እንደታየ', 'Mark Read')}
                              </button>
                            )}
                            {onDeleteSecurityAlert && (
                              <button
                                type="button"
                                onClick={() => onDeleteSecurityAlert(alert.id)}
                                className="p-1.5 bg-white hover:bg-rose-100 text-rose-600 border border-rose-200 rounded-lg cursor-pointer"
                                title={t('ሰርዝ', 'Delete')}
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Desktop table (md+) */}
                  <div className="hidden md:block overflow-x-auto border border-slate-200 rounded-2xl">
                    <table className="w-full text-left text-xs text-slate-700">
                      <thead className="bg-slate-100 text-slate-700 font-bold uppercase text-[11px] border-b border-slate-200">
                        <tr>
                          <th className="p-3">{t('ሁኔታ', 'Status')}</th>
                          <th className="p-3">{t('ቀንና ሰዓት', 'Time')}</th>
                          <th className="p-3">{t('ሚናና ዒላማ', 'Role & Target')}</th>
                          <th className="p-3">{t('ምክንያትና ቁልፍ', 'Reason & Key')}</th>
                          <th className="p-3">{t('አካባቢና ኢሜይል', 'Location & Email')}</th>
                          <th className="p-3">{t('መሣሪያ / አሳሽ', 'Device / Browser')}</th>
                          <th className="p-3">{t('ኢሜይል / SMS / Telegram', 'Alerts (Email / SMS / TG)')}</th>
                          <th className="p-3 text-right">{t('ተግባር', 'Action')}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {displayedAlerts.map((alert) => (
                          <tr
                            key={alert.id}
                            className={alert.read ? 'hover:bg-slate-50/70' : 'bg-rose-50/70 hover:bg-rose-50'}
                          >
                            <td className="p-3 whitespace-nowrap">
                              <div className="flex flex-col gap-1 items-start">
                                {alert.read ? (
                                  <span className="inline-flex items-center gap-1 text-[10px] font-bold bg-slate-200 text-slate-700 px-2 py-0.5 rounded-full">
                                    <Check className="w-3 h-3" />
                                    {t('የታየ', 'Read')}
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center gap-1 text-[10px] font-black bg-rose-600 text-white px-2 py-0.5 rounded-full">
                                    <AlertTriangle className="w-3 h-3" />
                                    {t('አዲስ ማሳወቂያ', 'UNREAD')}
                                  </span>
                                )}
                                {alert.severity && (
                                  <span
                                    className={`text-[9px] font-black px-1.5 py-0.5 rounded ${
                                      alert.severity === 'CRITICAL'
                                        ? 'bg-rose-900 text-amber-300'
                                        : alert.severity === 'HIGH'
                                        ? 'bg-amber-600 text-white'
                                        : 'bg-slate-200 text-slate-700'
                                    }`}
                                  >
                                    {alert.severity}
                                  </span>
                                )}
                              </div>
                            </td>
                            <td className="p-3 font-mono text-[11px] whitespace-nowrap text-slate-600">
                              {new Date(alert.timestampMs).toLocaleString(lang === 'en' ? 'en-US' : 'am-ET')}
                            </td>
                            <td className="p-3">
                              <span className="bg-slate-800 text-amber-300 text-[10px] font-bold px-2 py-0.5 rounded-lg">
                                {formatRole(alert.role, lang)}
                              </span>
                              <div className="font-bold text-slate-900 mt-1">{formatAlertTarget(alert)}</div>
                            </td>
                            <td className="p-3">
                              <div className="font-semibold text-rose-700">{formatAlertReason(alert.reason)}</div>
                              <div className="font-mono text-[11px] text-rose-800 font-bold mt-0.5">{alert.maskedKey}</div>
                            </td>
                            <td className="p-3 text-[11px]">
                              <div className="flex items-center gap-1 text-slate-700">
                                <MapPin className="w-3 h-3 text-rose-600 shrink-0" />
                                <span>{alert.locationLabel || '—'}</span>
                              </div>
                              {alert.email && (
                                <div className="flex items-center gap-1 text-emerald-800 font-semibold mt-0.5">
                                  <Mail className="w-3 h-3 shrink-0" />
                                  <span>{alert.email}</span>
                                </div>
                              )}
                            </td>
                            <td className="p-3 text-[11px] text-slate-500">
                              <div className="flex flex-col gap-0.5">
                                <span>{alert.deviceInfo || '—'}</span>
                                {alert.browserId && (
                                  <span
                                    className={`font-mono text-[10px] ${
                                      blockedBrowserMap.get(alert.browserId)?.blocked
                                        ? 'text-rose-700 font-bold'
                                        : 'text-slate-400'
                                    }`}
                                  >
                                    {blockedBrowserMap.get(alert.browserId)?.blocked
                                      ? t('🚫 ሊንኩ ተዘግቷል', '🚫 Link Disabled')
                                      : alert.browserId === currentBrowserId
                                      ? t('💻 የእርስዎ አሳሽ', '💻 Your Browser')
                                      : alert.browserId.slice(0, 14)}
                                  </span>
                                )}
                              </div>
                            </td>
                            <td className="p-3 whitespace-nowrap">
                              <div className="flex flex-col items-start gap-1">
                                {renderEmailBadge(alert)}
                                {renderSmsBadge(alert)}
                                {renderTelegramBadge(alert)}
                              </div>
                            </td>
                            <td className="p-3 text-right whitespace-nowrap">
                              <div className="inline-flex items-center gap-1.5">
                                {alert.browserId && alert.browserId !== currentBrowserId && (() => {
                                  const existing = blockedBrowserMap.get(alert.browserId);
                                  if (existing?.blocked && onToggleBrowserBlock) {
                                    return (
                                      <button
                                        type="button"
                                        onClick={() => onToggleBrowserBlock(existing)}
                                        className="inline-flex items-center gap-1 px-2.5 py-1 bg-emerald-700 hover:bg-emerald-800 text-white rounded-lg text-[11px] font-bold cursor-pointer"
                                        title={t('በዚህ ብሮዘር ላይ ሊንኩን እንደገና እንዲሰራ ክፈት', 'Re-enable app link on this browser')}
                                      >
                                        <Link2 className="w-3 h-3" />
                                        <span>{t('ሊንኩን ክፈት', 'Enable Link')}</span>
                                      </button>
                                    );
                                  }
                                  if (onBlockBrowserFromAlert) {
                                    return (
                                      <button
                                        type="button"
                                        onClick={() => onBlockBrowserFromAlert(alert)}
                                        className="inline-flex items-center gap-1 px-2.5 py-1 bg-rose-700 hover:bg-rose-800 text-white rounded-lg text-[11px] font-bold cursor-pointer"
                                        title={t('በዚህ ብሮዘር ላይ ሊንኩ እንዳይሰራ ዝጋ', 'Disable app link on this browser')}
                                      >
                                        <Ban className="w-3 h-3" />
                                        <span>{t('ሊንኩን ዝጋ', 'Disable Link')}</span>
                                      </button>
                                    );
                                  }
                                  return null;
                                })()}
                                {onRetrySecurityAlert &&
                                  ((!alert.emailNotified && alert.emailDispatchStatus !== 'SENT') ||
                                    (!alert.telegramNotified && alert.telegramDispatchStatus !== 'SENT')) && (
                                    <button
                                      type="button"
                                      disabled={retryingAlertId === alert.id}
                                      onClick={async () => {
                                        setRetryingAlertId(alert.id);
                                        try {
                                          await onRetrySecurityAlert(alert);
                                        } finally {
                                          setRetryingAlertId(null);
                                        }
                                      }}
                                      className="inline-flex items-center gap-1 px-2.5 py-1 bg-sky-700 hover:bg-sky-800 disabled:opacity-60 text-white rounded-lg text-[11px] font-bold cursor-pointer"
                                      title={t('በኢሜይልና በቴሌግራም እንደገና ላክ', 'Resend alert via Email & Telegram')}
                                    >
                                      <RefreshCw className={`w-3 h-3 ${retryingAlertId === alert.id ? 'animate-spin' : ''}`} />
                                      <span>{t('እንደገና ላክ', 'Resend')}</span>
                                    </button>
                                  )}
                                {!alert.read && onMarkSecurityAlertRead && (
                                  <button
                                    type="button"
                                    onClick={() => onMarkSecurityAlertRead(alert.id)}
                                    className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-[11px] font-bold cursor-pointer"
                                  >
                                    {t('እንደታየ', 'Mark Read')}
                                  </button>
                                )}
                                {onDeleteSecurityAlert && (
                                  <button
                                    type="button"
                                    onClick={() => onDeleteSecurityAlert(alert.id)}
                                    className="p-1.5 bg-white hover:bg-rose-100 text-rose-600 border border-rose-200 rounded-lg cursor-pointer"
                                    title={t('ሰርዝ', 'Delete')}
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              );
            })()}
          </div>

          {/* Browser Link Access Control Panel (Disable / Re-enable App Link per Browser) */}
          <div className="lg:col-span-3 bg-white rounded-3xl shadow-sm border border-slate-200/90 p-5 sm:p-6 space-y-4">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-slate-100 pb-4">
              <div>
                <h3 className="text-base font-bold text-slate-900 flex items-center gap-2 flex-wrap">
                  <Globe className="w-5 h-5 text-emerald-700 shrink-0" />
                  <span>
                    {t(
                      'የብሮዘር ሊንክ መቆጣጠሪያ (ሊንኩ እንዳይሰራ / እንዲሰራ ማድረጊያ)',
                      'Browser Link Access Control (Disable / Enable Link)'
                    )}
                  </span>
                  {activeBlockedBrowsersCount > 0 && (
                    <span className="bg-rose-600 text-white text-[11px] font-black px-2 py-0.5 rounded-full">
                      {t(`${activeBlockedBrowsersCount} የታገደ`, `${activeBlockedBrowsersCount} Blocked`)}
                    </span>
                  )}
                </h3>
                <p className="text-xs text-slate-500 mt-1">
                  {t(
                    'የተሳሳተ ሙከራ ያደረጉ ሰዎች ብሮዘራቸው ላይ የሲስተሙ ሊንክ እንዳይሰራ ማገድ ወይም መልሶ እንዲሰራ መክፈት ይችላሉ።',
                    'Disable or re-enable access to the app link on specific browsers that attempted unauthorized logins.'
                  )}
                </p>
              </div>

              {onChangeAutoBlockThreshold && (
                <div className="flex flex-col sm:flex-row sm:items-center gap-2 bg-slate-50 border border-slate-200 rounded-2xl p-2">
                  <span className="text-[11px] font-bold text-slate-700 px-1.5 whitespace-nowrap">
                    {t('ራስ-ሰር እገዳ (Auto-Block)፦', 'Auto-Block Policy:')}
                  </span>
                  <div className="flex flex-wrap items-center gap-1">
                    {[
                      { value: 0, am: 'በእጅ ብቻ', en: 'Manual Only' },
                      { value: 3, am: 'ከ3 ስህተት በኋላ', en: 'After 3 Fails' },
                      { value: 5, am: 'ከ5 ስህተት በኋላ', en: 'After 5 Fails' }
                    ].map((opt) => (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => onChangeAutoBlockThreshold(opt.value)}
                        className={`px-2.5 py-1.5 rounded-xl text-[11px] font-bold transition-colors cursor-pointer ${
                          autoBlockThreshold === opt.value
                            ? 'bg-emerald-700 text-white shadow-2xs'
                            : 'bg-white text-slate-700 hover:bg-slate-100 border border-slate-200'
                        }`}
                      >
                        {t(opt.am, opt.en)}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {blockedBrowsers.length === 0 ? (
              <div className="bg-slate-50 border border-slate-200 rounded-2xl p-5 text-center space-y-1.5">
                <ShieldCheck className="w-8 h-8 text-emerald-600 mx-auto" />
                <p className="text-sm font-bold text-slate-800">
                  {t('ምንም የታገደ ብሮዘር የለም', 'No browsers are currently blocked')}
                </p>
                <p className="text-xs text-slate-500">
                  {t(
                    'ከላይ ካለው የመግባት ሙከራ ማሳወቂያ ላይ «ሊንኩን ዝጋ» ሲጫኑ ወይም ራስ-ሰር እገዳ ሲበራ የብሮዘሩ ዝርዝር እዚህ ይመጣል።',
                    'Click "Disable Link" on any alert above or enable Auto-Block to manage offending browsers here.'
                  )}
                </p>
              </div>
            ) : (
              <>
                {/* Mobile browser list */}
                <div className="grid grid-cols-1 gap-2.5 md:hidden">
                  {blockedBrowsers.map((rec) => (
                    <div
                      key={rec.browserId}
                      className={`p-3.5 rounded-2xl border space-y-2 ${
                        rec.blocked
                          ? 'bg-rose-50/80 border-rose-300'
                          : 'bg-emerald-50/50 border-emerald-200'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`inline-flex items-center gap-1 text-[10px] font-black px-2 py-0.5 rounded-full ${
                            rec.blocked
                              ? 'bg-rose-700 text-white'
                              : 'bg-emerald-700 text-white'
                          }`}
                        >
                          {rec.blocked ? <Ban className="w-3 h-3" /> : <Link2 className="w-3 h-3" />}
                          <span>
                            {rec.blocked
                              ? t('ሊንኩ ተዘግቷል (አይሰራም)', 'Link Disabled')
                              : t('ሊንኩ ክፍት ነው (ይሰራል)', 'Link Enabled')}
                          </span>
                        </span>
                        <span className="text-[10px] font-mono text-slate-500">
                          {new Date(rec.blockedAtMs).toLocaleString(lang === 'en' ? 'en-US' : 'am-ET')}
                        </span>
                      </div>

                      <div className="text-xs text-slate-800 font-semibold space-y-0.5">
                        <div className="font-mono text-[11px] text-slate-700 break-all">
                          ID: {rec.browserId} {rec.deviceInfo ? `• ${rec.deviceInfo}` : ''}
                        </div>
                        <div className="text-[11px] text-slate-600">
                          {rec.reason}
                        </div>
                      </div>

                      <div className="flex items-center justify-end gap-2 pt-1.5 border-t border-slate-200/70">
                        {onToggleBrowserBlock && (
                          <button
                            type="button"
                            onClick={() => onToggleBrowserBlock(rec)}
                            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold text-white cursor-pointer ${
                              rec.blocked
                                ? 'bg-emerald-700 hover:bg-emerald-800'
                                : 'bg-rose-700 hover:bg-rose-800'
                            }`}
                          >
                            {rec.blocked ? <Link2 className="w-3.5 h-3.5" /> : <Ban className="w-3.5 h-3.5" />}
                            <span>
                              {rec.blocked
                                ? t('ሊንኩን ክፈት (Enable)', 'Enable Link')
                                : t('ሊንኩን ዝጋ (Disable)', 'Disable Link')}
                            </span>
                          </button>
                        )}
                        {onDeleteBlockedBrowser && (
                          <button
                            type="button"
                            onClick={() => onDeleteBlockedBrowser(rec.browserId)}
                            className="p-1.5 bg-white hover:bg-rose-100 text-rose-600 border border-rose-200 rounded-xl cursor-pointer"
                            title={t('መዝገቡን ሰርዝ', 'Delete Record')}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>

                {/* Desktop browser access table */}
                <div className="hidden md:block overflow-x-auto border border-slate-200 rounded-2xl">
                  <table className="w-full text-left text-xs text-slate-700">
                    <thead className="bg-slate-100 text-slate-700 font-bold uppercase text-[11px] border-b border-slate-200">
                      <tr>
                        <th className="p-3">{t('የሊንክ ሁኔታ', 'Link Status')}</th>
                        <th className="p-3">{t('የብሮዘር መለያ / መሣሪያ', 'Browser ID / Device')}</th>
                        <th className="p-3">{t('የተሞከረ ሚና', 'Attempted Role')}</th>
                        <th className="p-3">{t('ምክንያት', 'Reason')}</th>
                        <th className="p-3">{t('መጨረሻ የተሻሻለበት', 'Updated At')}</th>
                        <th className="p-3 text-right">{t('መቆጣጠሪያ', 'Control')}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {blockedBrowsers.map((rec) => (
                        <tr
                          key={rec.browserId}
                          className={rec.blocked ? 'bg-rose-50/50 hover:bg-rose-50' : 'bg-emerald-50/30 hover:bg-emerald-50/60'}
                        >
                          <td className="p-3 whitespace-nowrap">
                            {rec.blocked ? (
                              <span className="inline-flex items-center gap-1 text-[10px] font-black bg-rose-700 text-white px-2.5 py-1 rounded-full">
                                <Ban className="w-3 h-3" />
                                {t('ሊንኩ ተዘግቷል (አይሰራም)', 'Link Disabled')}
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-[10px] font-black bg-emerald-700 text-white px-2.5 py-1 rounded-full">
                                <Link2 className="w-3 h-3" />
                                {t('ሊንኩ ክፍት ነው (ይሰራል)', 'Link Enabled')}
                              </span>
                            )}
                          </td>
                          <td className="p-3">
                            <div className="font-mono text-[11px] font-bold text-slate-800">{rec.browserId}</div>
                            <div className="text-[11px] text-slate-500">{rec.deviceInfo || 'Web Browser'}</div>
                          </td>
                          <td className="p-3 whitespace-nowrap">
                            {rec.attemptedRole ? (
                              <span className="bg-slate-800 text-amber-300 text-[10px] font-bold px-2 py-0.5 rounded-lg">
                                {formatRole(rec.attemptedRole, lang)}
                              </span>
                            ) : (
                              '—'
                            )}
                          </td>
                          <td className="p-3 text-xs text-slate-700">{rec.reason}</td>
                          <td className="p-3 font-mono text-[11px] text-slate-500 whitespace-nowrap">
                            {new Date(rec.blockedAtMs).toLocaleString(lang === 'en' ? 'en-US' : 'am-ET')}
                          </td>
                          <td className="p-3 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-2">
                              {onToggleBrowserBlock && (
                                <button
                                  type="button"
                                  onClick={() => onToggleBrowserBlock(rec)}
                                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[11px] font-bold text-white cursor-pointer transition-colors ${
                                    rec.blocked
                                      ? 'bg-emerald-700 hover:bg-emerald-800'
                                      : 'bg-rose-700 hover:bg-rose-800'
                                  }`}
                                >
                                  {rec.blocked ? <Link2 className="w-3.5 h-3.5" /> : <Ban className="w-3.5 h-3.5" />}
                                  <span>
                                    {rec.blocked
                                      ? t('ሊንኩን ክፈት (Enable Link)', 'Enable Link')
                                      : t('ሊንኩን ዝጋ (Disable Link)', 'Disable Link')}
                                  </span>
                                </button>
                              )}
                              {onDeleteBlockedBrowser && (
                                <button
                                  type="button"
                                  onClick={() => onDeleteBlockedBrowser(rec.browserId)}
                                  className="p-1.5 bg-white hover:bg-rose-100 text-rose-600 border border-rose-200 rounded-xl cursor-pointer"
                                  title={t('መዝገቡን ሰርዝ', 'Delete Record')}
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* TAB: Teachers Passkeys & Super Control */}
      {adminTab === 'teachers' && (() => {
        const validTeachers = teachers.filter((tc) => !tc.includes('—'));
        const lockedCount = validTeachers.filter((tc) => userPasswords['_locked_' + tc] === 'true').length;
        const activeCount = validTeachers.length - lockedCount;
        const totalAssignedCourses = courses.filter((c) => validTeachers.includes(c.teacher)).length;

        const filteredTeachers = validTeachers.filter((tc) => {
          const teacherCourses = courses.filter((c) => c.teacher === tc);
          const matchesSearch =
            tc.toLowerCase().includes(teacherSearchTerm.toLowerCase()) ||
            teacherCourses.some(
              (c) =>
                c.name.toLowerCase().includes(teacherSearchTerm.toLowerCase()) ||
                formatCourseTitle(c.name, lang).toLowerCase().includes(teacherSearchTerm.toLowerCase())
            );
          const isLocked = userPasswords['_locked_' + tc] === 'true';
          if (teacherFilter === 'active') return matchesSearch && !isLocked;
          if (teacherFilter === 'locked') return matchesSearch && isLocked;
          return matchesSearch;
        });

        const handleCopyKey = (teacher: string, key: string) => {
          navigator.clipboard.writeText(key);
          setCopiedTeacher(teacher);
          showNotify?.(
            t(`የ${teacher} የመግቢያ ቁልፍ (${key}) ተቀድቷል!`, `${teacher}'s passkey (${key}) copied!`),
            'success'
          );
          setTimeout(() => setCopiedTeacher(null), 2000);
        };

        const handleCopyAllKeys = () => {
          const lines = [
            t('የብርብር ከተማ ቃለ ሕይወት መጽሐፍ ቅዱስ ትምህርት ቤት', 'Birbir City KHC Bible Training School'),
            t('የመምህራን ይፋዊ የመግቢያ ቁልፎች ዝርዝር:', 'Official Instructor Passkeys Directory:'),
            `----------------------------------------`,
            ...validTeachers.map((tc, i) => {
              const k = userPasswords[tc] || generateTeacherKey(tc, i + 1);
              const isLocked = userPasswords['_locked_' + tc] === 'true';
              const cList =
                courses
                  .filter((c) => c.teacher === tc)
                  .map((c) => formatCourseTitle(c.name, lang))
                  .join(', ') || t('ኮርስ አልተመደበም', 'No course assigned');
              return `${i + 1}. ${tc}\n   • ${t('የመግቢያ ቁልፍ', 'Passkey')}: ${k}\n   • ${t('ሁኔታ', 'Status')}: ${
                isLocked ? t('የታገደ', 'Locked') : t('ንቁ / የተፈቀደ', 'Active / Allowed')
              }\n   • ${t('የሚያስተምሩት', 'Assigned Courses')}: ${cList}`;
            })
          ];
          navigator.clipboard.writeText(lines.join('\n\n'));
          setCopiedAll(true);
          showNotify?.(
            t('የሁሉም መምህራን የመግቢያ ቁልፎች ዝርዝር በሙሉ ተቀድቷል!', 'All instructor passkeys copied to clipboard!'),
            'success'
          );
          setTimeout(() => setCopiedAll(false), 2500);
        };

        const handleQuickGenerateKey = (teacher: string, index: number) => {
          const freshKey = generateTeacherKey(teacher, index);
          if (onSaveQuickPassword) {
            onSaveQuickPassword(teacher, freshKey);
          } else {
            onOpenPasswordModal(teacher, teacher);
          }
        };

        return (
          <div className="space-y-5">
            {/* Super Admin Control Hero Banner */}
            <div className="bg-gradient-to-br from-emerald-950 via-slate-900 to-emerald-900 text-white rounded-3xl p-4 sm:p-7 shadow-lg border border-emerald-800/60 relative overflow-hidden">
              <div className="absolute right-0 top-0 translate-x-12 -translate-y-8 w-64 h-64 bg-amber-500/10 rounded-full blur-3xl pointer-events-none" />
              <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-5 relative z-10">
                <div className="space-y-1.5 max-w-2xl">
                  <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-amber-400/20 text-amber-300 text-[11px] font-bold border border-amber-400/30">
                    <Shield className="w-3.5 h-3.5" />
                    <span>{t('የዋና አድሚን ጠቅላይ መቆጣጠሪያ', 'Super Admin Authority Control')}</span>
                  </div>
                  <h3 className="text-lg sm:text-2xl font-black text-white flex items-center gap-2.5">
                    <GraduationCap className="w-6 h-6 sm:w-7 sm:h-7 text-amber-400 shrink-0" />
                    <span>{t('የመምህራን የመግቢያ ቁልፎችና ሙሉ አስተዳደር', 'Instructor Passkeys & Full Management')}</span>
                  </h3>
                  <p className="text-xs sm:text-sm text-emerald-200/90 leading-relaxed">
                    {t(
                      'ለመምህራን ሁሉ የተዘጋጁ የመግቢያ ቁልፎችን የማመንጨት፣ የመቀየር፣ የመቆጣጠርና የመግቢያ ፍቃድን የማገድ ሙሉ ስልጣን በዋና አድሚን እጅ ብቻ ነው ያለው።',
                      'Only the Super Admin holds full authority to generate, update, inspect, and lock or allow instructor portal access passkeys.'
                    )}
                  </p>
                </div>

                {/* Batch Action Buttons */}
                <div className="flex flex-wrap items-center gap-2 w-full lg:w-auto">
                  <button
                    onClick={() => {
                      if (
                        window.confirm(
                          t(
                            'እርግጠኛ ነዎት ለሁሉም መምህራን አዲስ ጠንካራ የመግቢያ ቁልፎች ማመንጨት ይፈልጋሉ? ነባሮቹ ቁልፎች በአዲሶቹ ይተካሉ።',
                            'Are you sure you want to generate new passkeys for all instructors? Existing passkeys will be replaced.'
                          )
                        )
                      ) {
                        onBatchGenerateTeacherKeys?.();
                      }
                    }}
                    className="inline-flex items-center gap-2 bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-600 hover:to-amber-700 text-slate-950 font-black text-xs px-3.5 py-2.5 rounded-xl shadow-md transition-all cursor-pointer min-h-[40px]"
                  >
                    <Sparkles className="w-4 h-4 text-slate-950 shrink-0" />
                    <span>{t('ለሁሉም ቁልፍ አመንጭ', 'Generate All Keys')}</span>
                  </button>

                  <button
                    onClick={() => setShowPrintCredentialsModal(true)}
                    className="inline-flex items-center gap-1.5 bg-white/10 hover:bg-white/20 text-white text-xs font-bold px-3 py-2.5 rounded-xl border border-white/20 backdrop-blur-xs transition-colors cursor-pointer min-h-[40px]"
                  >
                    <Printer className="w-4 h-4 text-emerald-300 shrink-0" />
                    <span>{t('የቁልፍ ሰነድ አትም', 'Print Key Sheet')}</span>
                  </button>

                  <button
                    onClick={handleCopyAllKeys}
                    className="inline-flex items-center gap-1.5 bg-white/10 hover:bg-white/20 text-white text-xs font-bold px-3 py-2.5 rounded-xl border border-white/20 backdrop-blur-xs transition-colors cursor-pointer min-h-[40px]"
                  >
                    {copiedAll ? <Check className="w-4 h-4 text-emerald-400 shrink-0" /> : <Copy className="w-4 h-4 text-amber-300 shrink-0" />}
                    <span>{copiedAll ? t('ተቀድቷል!', 'Copied!') : t('ሁሉንም ኮፒ', 'Copy All')}</span>
                  </button>

                  <button
                    onClick={() => {
                      setNewTeacherName('');
                      setNewTeacherCustomKey('');
                      setShowAddTeacherModal(true);
                    }}
                    className="inline-flex items-center gap-1.5 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold px-3 py-2.5 rounded-xl shadow-sm transition-colors cursor-pointer min-h-[40px]"
                  >
                    <UserPlus className="w-4 h-4 shrink-0" />
                    <span>{t('አዲስ መምህር', 'Add Instructor')}</span>
                  </button>
                </div>
              </div>

              {/* Stats Counters */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-3 mt-5 pt-4 border-t border-white/10">
                <div className="bg-white/10 rounded-2xl p-3 border border-white/10">
                  <span className="text-[11px] text-emerald-300 block">{t('ጠቅላላ መምህራን', 'Total Instructors')}</span>
                  <span className="text-xl font-black text-white">{validTeachers.length}</span>
                </div>
                <div className="bg-white/10 rounded-2xl p-3 border border-white/10">
                  <span className="text-[11px] text-emerald-300 block">{t('የተፈቀደላቸው', 'Allowed')}</span>
                  <span className="text-xl font-black text-emerald-400">{activeCount}</span>
                </div>
                <div className="bg-white/10 rounded-2xl p-3 border border-white/10">
                  <span className="text-[11px] text-rose-300 block">{t('የታገዱ (Locked)', 'Locked')}</span>
                  <span className="text-xl font-black text-rose-400">{lockedCount}</span>
                </div>
                <div className="bg-white/10 rounded-2xl p-3 border border-white/10">
                  <span className="text-[11px] text-amber-300 block">{t('የተመደቡ ኮርሶች', 'Assigned Courses')}</span>
                  <span className="text-xl font-black text-amber-300">{totalAssignedCourses}</span>
                </div>
              </div>
            </div>

            {/* Filter, Search & View Controls */}
            <div className="bg-white rounded-3xl p-3.5 sm:p-5 shadow-sm border border-slate-200/80 flex flex-col lg:flex-row justify-between items-stretch lg:items-center gap-3">
              <div className="relative flex-1 lg:max-w-md">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-3.5 sm:top-3 pointer-events-none" />
                <input
                  type="text"
                  value={teacherSearchTerm}
                  onChange={(e) => setTeacherSearchTerm(e.target.value)}
                  placeholder={t('የመምህር ስም ወይም የኮርስ ስም ፈልግ...', 'Search by instructor or course name...')}
                  className="w-full pl-9 pr-3.5 py-2.5 sm:py-2 text-base sm:text-xs rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:ring-2 focus:ring-emerald-700 focus:border-emerald-700 font-medium"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="flex bg-slate-100 p-1 rounded-xl border border-slate-200 text-xs overflow-x-auto no-scrollbar max-w-full">
                  <button
                    onClick={() => setTeacherFilter('all')}
                    className={`px-3 py-1.5 rounded-lg font-bold transition-all cursor-pointer whitespace-nowrap ${
                      teacherFilter === 'all' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {t('ሁሉም', 'All')} ({validTeachers.length})
                  </button>
                  <button
                    onClick={() => setTeacherFilter('active')}
                    className={`px-3 py-1.5 rounded-lg font-bold transition-all cursor-pointer whitespace-nowrap ${
                      teacherFilter === 'active' ? 'bg-emerald-600 text-white shadow-xs' : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {t('የተፈቀዱ', 'Allowed')} ({activeCount})
                  </button>
                  <button
                    onClick={() => setTeacherFilter('locked')}
                    className={`px-3 py-1.5 rounded-lg font-bold transition-all cursor-pointer whitespace-nowrap ${
                      teacherFilter === 'locked' ? 'bg-rose-600 text-white shadow-xs' : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {t('የታገዱ', 'Locked')} ({lockedCount})
                  </button>
                </div>

                <button
                  onClick={() => setShowAllKeys((prev) => !prev)}
                  className="inline-flex items-center gap-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold px-3 py-2 rounded-xl border border-slate-200 transition-colors cursor-pointer min-h-[38px]"
                >
                  {showAllKeys ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                  <span>{showAllKeys ? t('ቁልፎችን ደብቅ', 'Hide Keys') : t('ሁሉንም አሳይ', 'Show All Keys')}</span>
                </button>
              </div>
            </div>

            {/* Mobile Teacher Key Cards */}
            <div className="md:hidden space-y-3">
              {filteredTeachers.map((teacher, idx) => {
                const teacherKey = userPasswords[teacher] || generateTeacherKey(teacher, idx + 1);
                const isLocked = userPasswords['_locked_' + teacher] === 'true';
                const isKeyVisible = showAllKeys || !!showKeys[teacher];
                const teacherCourses = courses.filter((c) => c.teacher === teacher);
                const tProfile = teacherProfiles.find((p) => p.teacherName === teacher);

                return (
                  <div key={teacher} className={`p-4 rounded-2xl border shadow-xs space-y-3 ${isLocked ? 'bg-rose-50/40 border-rose-200' : 'bg-white border-slate-200'}`}>
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className={`w-9 h-9 rounded-full flex items-center justify-center font-bold text-xs shrink-0 ${
                          isLocked ? 'bg-rose-100 text-rose-800' : 'bg-emerald-100 text-emerald-800'
                        }`}>
                          {teacher.substring(0, 2)}
                        </div>
                        <div className="min-w-0">
                          <p className="font-bold text-slate-900 text-sm truncate">{teacher}</p>
                          <p className="text-[11px] text-slate-500">
                            {t('ኮርሶች', 'Courses')}: {teacherCourses.length}
                            {tProfile?.graduatedSchool ? ` · ${tProfile.graduatedSchool}` : ''}
                          </p>
                          {tProfile?.email && (
                            <p className="text-[10px] text-sky-700 font-mono truncate">{tProfile.email}</p>
                          )}
                        </div>
                      </div>
                      {isLocked ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 text-rose-800 shrink-0">
                          <Lock className="w-3 h-3" /> {t('የታገደ', 'Locked')}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 shrink-0">
                          <CheckCircle2 className="w-3 h-3" /> {t('ንቁ', 'Active')}
                        </span>
                      )}
                    </div>

                    {teacherCourses.length > 0 && (
                      <div className="flex flex-wrap gap-1">
                        {teacherCourses.map((c) => (
                          <span key={c.id} className="px-2 py-0.5 rounded text-[10px] font-semibold bg-indigo-50 text-indigo-700 border border-indigo-200/80">
                            {formatCourseTitle(c.name, lang)}
                          </span>
                        ))}
                      </div>
                    )}

                    <div className="flex items-center justify-between gap-2 bg-slate-50 px-3 py-2 rounded-xl border border-slate-200">
                      <span className="font-mono font-bold text-xs text-emerald-800 select-all">
                        {isKeyVisible ? teacherKey : '••••••••••••'}
                      </span>
                      <div className="flex items-center gap-1">
                        <button
                          onClick={() => setShowKeys((prev) => ({ ...prev, [teacher]: !prev[teacher] }))}
                          className="p-1.5 rounded-lg hover:bg-slate-200 text-slate-600 cursor-pointer"
                        >
                          {isKeyVisible ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                        <button
                          onClick={() => handleCopyKey(teacher, teacherKey)}
                          className="p-1.5 rounded-lg hover:bg-slate-200 text-slate-600 cursor-pointer"
                        >
                          {copiedTeacher === teacher ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
                        </button>
                        <button
                          onClick={() => handleQuickGenerateKey(teacher, idx + 1)}
                          className="p-1.5 rounded-lg hover:bg-amber-100 text-amber-600 cursor-pointer"
                        >
                          <Sparkles className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        onClick={() => setAdminTab('teacher_profiles')}
                        className="inline-flex items-center justify-center gap-1 bg-teal-50 hover:bg-teal-100 text-teal-800 border border-teal-200 text-xs px-3 py-2 rounded-xl font-bold cursor-pointer min-h-[38px]"
                      >
                        <Building2 className="w-3.5 h-3.5" />
                        <span>{t('ፕሮፋይል', 'Profile')}</span>
                      </button>
                      {tProfile?.email && (() => {
                        const teacherEmail = tProfile.email;
                        return (
                          <button
                            onClick={() => setEmailModalRecipients([{ name: teacher, email: teacherEmail, role: 'TEACHER' }])}
                            className="inline-flex items-center justify-center gap-1 bg-sky-50 hover:bg-sky-100 text-sky-800 border border-sky-200 text-xs px-3 py-2 rounded-xl font-bold cursor-pointer min-h-[38px]"
                          >
                            <Mail className="w-3.5 h-3.5" />
                            <span>{t('ኢሜይል', 'Email')}</span>
                          </button>
                        );
                      })()}
                      <button
                        onClick={() => onOpenPasswordModal(teacher, teacher)}
                        className="flex-1 inline-flex items-center justify-center gap-1 bg-amber-500 hover:bg-amber-600 text-white text-xs px-3 py-2 rounded-xl font-bold cursor-pointer min-h-[38px]"
                      >
                        <Key className="w-3.5 h-3.5" />
                        <span>{t('ቁልፍ ቀይር', 'Change Key')}</span>
                      </button>
                      <button
                        onClick={() => onToggleTeacherLock?.(teacher)}
                        className={`flex-1 inline-flex items-center justify-center gap-1 text-xs px-3 py-2 rounded-xl font-bold cursor-pointer min-h-[38px] ${
                          isLocked ? 'bg-emerald-600 hover:bg-emerald-700 text-white' : 'bg-rose-600 hover:bg-rose-700 text-white'
                        }`}
                      >
                        {isLocked ? <Unlock className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />}
                        <span>{isLocked ? t('ፍቀድ', 'Allow') : t('አግድ', 'Lock')}</span>
                      </button>
                      {onDeleteTeacher && (
                        <button
                          onClick={() => onDeleteTeacher(teacher)}
                          className="p-2 text-rose-600 bg-rose-50 hover:bg-rose-100 rounded-xl border border-rose-200 cursor-pointer min-h-[38px]"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Teachers Master Table (Desktop/Tablet) */}
            <div className="hidden md:block bg-white rounded-3xl shadow-sm border border-slate-200/80 overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs text-slate-600">
                  <thead className="bg-slate-50 text-slate-700 font-bold uppercase text-[11px] border-b border-slate-200">
                    <tr>
                      <th className="p-3.5">{t('ተ.ቁ', '#')}</th>
                      <th className="p-3.5">{t('የመምህር ስም', 'Instructor Name')}</th>
                      <th className="p-3.5">{t('የሚያስተምሯቸው ኮርሶች', 'Assigned Courses')}</th>
                      <th className="p-3.5">{t('የመግቢያ ቁልፍ (Passkey)', 'Passkey')}</th>
                      <th className="p-3.5">{t('ሁኔታ (Status)', 'Status')}</th>
                      <th className="p-3.5 text-right">{t('የዋና አድሚን እርምጃዎች', 'Admin Actions')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredTeachers.map((teacher, idx) => {
                      const teacherKey = userPasswords[teacher] || generateTeacherKey(teacher, idx + 1);
                      const isLocked = userPasswords['_locked_' + teacher] === 'true';
                      const isKeyVisible = showAllKeys || !!showKeys[teacher];
                      const teacherCourses = courses.filter((c) => c.teacher === teacher);
                      const tProfile = teacherProfiles.find((p) => p.teacherName === teacher);

                      return (
                        <tr key={teacher} className={`hover:bg-slate-50/80 transition-colors ${isLocked ? 'bg-rose-50/30' : ''}`}>
                          <td className="p-3.5 font-mono text-slate-400 font-bold">{idx + 1}</td>
                          <td className="p-3.5">
                            <div className="flex items-center gap-2.5">
                              <div className={`w-8 h-8 rounded-full flex items-center justify-center font-bold text-xs ${
                                isLocked ? 'bg-rose-100 text-rose-800' : 'bg-emerald-100 text-emerald-800'
                              }`}>
                                {teacher.substring(0, 2)}
                              </div>
                              <div>
                                <span className="font-bold text-slate-900 block">{teacher}</span>
                                <span className="text-[10px] text-slate-400 block">{t('የመግቢያ ስም', 'Login')}: {teacher}</span>
                                {tProfile?.graduatedSchool && (
                                  <span className="text-[10px] text-teal-700 font-semibold block">{tProfile.graduatedSchool}</span>
                                )}
                                {tProfile?.email && (
                                  <span className="text-[10px] text-sky-700 font-mono block">{tProfile.email}</span>
                                )}
                              </div>
                            </div>
                          </td>
                          <td className="p-3.5">
                            {teacherCourses.length === 0 ? (
                              <span className="text-slate-400 italic text-[11px]">{t('ኮርስ አልተመደበም', 'No course assigned')}</span>
                            ) : (
                              <div className="flex flex-wrap gap-1.5 max-w-xs">
                                {teacherCourses.map((c) => (
                                  <span
                                    key={c.id}
                                    className="px-2 py-0.5 rounded-md text-[10px] font-semibold bg-indigo-50 text-indigo-700 border border-indigo-200/80"
                                    title={`${formatSchedule(c.schedule, lang)} (${c.credits} Cr)`}
                                  >
                                    {formatCourseTitle(c.name, lang)}
                                  </span>
                                ))}
                              </div>
                            )}
                          </td>
                          <td className="p-3.5">
                            <div className="flex items-center gap-1.5">
                              {isKeyVisible ? (
                                <span className="font-mono font-bold text-xs text-emerald-800 bg-emerald-50 px-2.5 py-1 rounded-lg border border-emerald-200 select-all tracking-wider">
                                  {teacherKey}
                                </span>
                              ) : (
                                <span className="font-mono text-slate-400 tracking-widest text-xs px-2.5 py-1 bg-slate-100 rounded-lg border border-slate-200">
                                  ••••••••••••
                                </span>
                              )}
                              <button
                                onClick={() => setShowKeys((prev) => ({ ...prev, [teacher]: !prev[teacher] }))}
                                className="p-1 rounded-lg hover:bg-slate-200/70 text-slate-500 hover:text-slate-800 transition-colors cursor-pointer"
                                title={isKeyVisible ? t('ቁልፉን ደብቅ', 'Hide Key') : t('ቁልፉን አሳይ', 'Show Key')}
                              >
                                {isKeyVisible ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                              </button>
                              <button
                                onClick={() => handleCopyKey(teacher, teacherKey)}
                                className="p-1 rounded-lg hover:bg-slate-200/70 text-slate-500 hover:text-slate-800 transition-colors cursor-pointer"
                                title={t('ቁልፉን ኮፒ አድርግ', 'Copy Passkey')}
                              >
                                {copiedTeacher === teacher ? (
                                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                                ) : (
                                  <Copy className="w-3.5 h-3.5" />
                                )}
                              </button>
                              <button
                                onClick={() => handleQuickGenerateKey(teacher, idx + 1)}
                                className="p-1 rounded-lg hover:bg-amber-100 text-amber-600 transition-colors cursor-pointer"
                                title={t('አዲስ ፈጣን ቁልፍ አመንጭ', 'Generate Fresh Key')}
                              >
                                <Sparkles className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                          <td className="p-3.5">
                            {isLocked ? (
                              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 text-rose-800 border border-rose-200">
                                <Lock className="w-3 h-3" />
                                <span>{t('የታገደ (Locked)', 'Locked')}</span>
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200">
                                <CheckCircle2 className="w-3 h-3" />
                                <span>{t('ንቁ / የተፈቀደ', 'Active / Allowed')}</span>
                              </span>
                            )}
                          </td>
                          <td className="p-3.5 text-right space-x-1.5 space-x-reverse whitespace-nowrap">
                            <button
                              onClick={() => setAdminTab('teacher_profiles')}
                              className="inline-flex items-center gap-1 bg-teal-50 hover:bg-teal-100 text-teal-800 border border-teal-200 text-[11px] px-2 py-1.5 rounded-lg font-bold transition-colors cursor-pointer"
                              title={t('የመምህር ፕሮፋይል እና ሰነዶች', 'Teacher Profile & Documents')}
                            >
                              <Building2 className="w-3 h-3" />
                              <span>{t('ፕሮፋይል', 'Profile')}</span>
                            </button>

                            {tProfile?.email && (() => {
                              const teacherEmail = tProfile.email;
                              return (
                                <button
                                  onClick={() => setEmailModalRecipients([{ name: teacher, email: teacherEmail, role: 'TEACHER' }])}
                                  className="inline-flex items-center gap-1 bg-sky-50 hover:bg-sky-100 text-sky-800 border border-sky-200 text-[11px] px-2 py-1.5 rounded-lg font-bold transition-colors cursor-pointer"
                                  title={t('ለመምህሩ ኢሜይል ላክ', 'Email Instructor')}
                                >
                                  <Mail className="w-3 h-3" />
                                </button>
                              );
                            })()}

                            <button
                              onClick={() => onOpenPasswordModal(teacher, teacher)}
                              className="inline-flex items-center gap-1 bg-amber-500 hover:bg-amber-600 text-white text-[11px] px-2.5 py-1.5 rounded-lg font-bold shadow-xs transition-colors cursor-pointer"
                              title={t('ቁልፍ ቀይር', 'Change Key')}
                            >
                              <Key className="w-3 h-3" />
                              <span>{t('ቁልፍ ቀይር', 'Change Key')}</span>
                            </button>

                            <button
                              onClick={() => onToggleTeacherLock?.(teacher)}
                              className={`inline-flex items-center gap-1 text-[11px] px-2.5 py-1.5 rounded-lg font-bold shadow-xs transition-colors cursor-pointer ${
                                isLocked
                                  ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                                  : 'bg-rose-600 hover:bg-rose-700 text-white'
                              }`}
                              title={isLocked ? t('መግባት ፍቀድ', 'Allow Login') : t('መግባት አግድ', 'Lock Login')}
                            >
                              {isLocked ? <Unlock className="w-3 h-3" /> : <Lock className="w-3 h-3" />}
                              <span>{isLocked ? t('ፍቀድ', 'Allow') : t('አግድ', 'Lock')}</span>
                            </button>

                            {onDeleteTeacher && (
                              <button
                                onClick={() => onDeleteTeacher(teacher)}
                                className="inline-flex items-center p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors cursor-pointer"
                                title={t('መምህሩን ሰርዝ', 'Delete Instructor')}
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        );
      })()}

      {/* TAB: Teacher Profiles, Graduated School & Credential Documents */}
      {adminTab === 'teacher_profiles' && (
        <TeacherProfilesManager
          teachers={teachers}
          courses={courses}
          teacherProfiles={teacherProfiles}
          onSaveTeacherProfile={onSaveTeacherProfile || (() => {})}
          onOpenAddTeacher={() => {
            setNewTeacherName('');
            setNewTeacherCustomKey('');
            setShowAddTeacherModal(true);
          }}
          portalRole="ADMIN"
          senderName={adminDisplayName}
          availableYears={availableYears}
          currentYear={currentYear}
          currentSemester={currentSemester}
          showNotify={showNotify || (() => {})}
        />
      )}

      {/* TAB 2: Courses */}
      {adminTab === 'courses' && (
        <div className="space-y-6">
          <TeacherAllocationManager
            courses={courses}
            teachers={teachers}
            onUpdateCourseTeacher={(courseId, newTeacher) => {
              if (onQuickAssignTeacher) {
                onQuickAssignTeacher(courseId, newTeacher);
              } else if (onSaveCourses) {
                const updated = courses.map((c) => (c.id === courseId ? { ...c, teacher: newTeacher } : c));
                onSaveCourses(updated);
                showNotify?.(
                  newTeacher === 'አልተመደበም (—)'
                    ? t('የመምህር ምደባ ተነስቷል!', 'Instructor assignment cleared!')
                    : t(`መምህር ${newTeacher} ተመድቧል!`, `Instructor ${newTeacher} assigned!`),
                  'success'
                );
              }
            }}
            onOpenAddCourse={onOpenAddCourse || (() => {})}
            onOpenEditCourse={onOpenEditCourse || (() => {})}
            onDeleteCourse={onDeleteCourse || (() => {})}
            onBatchDeleteCourses={onBatchDeleteCourses}
            onSaveCourses={onSaveCourses}
            onSwitchSemester={onSemesterChange}
            onDownloadCourseGrades={handleExportAdminCourseExcel}
            showNotify={showNotify || (() => {})}
            currentYear={currentYear}
            currentSemester={currentSemester}
            availableYears={availableYears}
            allowEditDelete={true}
            teacherProfiles={teacherProfiles}
            senderName={adminDisplayName}
            senderRole="ADMIN"
          />

          {/* Integrated Course Grade Supervision with Excel Upload, Download & PDF */}
          <div className="pt-6 border-t border-slate-200 space-y-4">
            <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-4">
              <div>
                <h4 className="text-sm font-bold text-slate-800 flex items-center gap-2">
                  <GraduationCap className="w-5 h-5 text-emerald-800 shrink-0" />
                  <span>{t('የመምህራን ውጤት መቆጣጠሪያ፣ ኤክሴል መጫኛ/ማውረጃ እና ፒዲኤፍ', 'Course Grade Supervision, Excel Import/Export & PDF')}</span>
                </h4>
                <p className="text-xs text-slate-500 mt-0.5">
                  {t('የትምህርት ዘመን', 'Academic Year')} {formatCalendarYear(currentYear, lang)} ({formatSemester(currentSemester, lang)}) — {t('መምህር', 'Instructor')}: <span className="font-bold text-slate-700">{formatTeacherDisplay(adminSelectedCourse?.teacher, lang)}</span> | {t('የተመዘገቡ', 'Enrolled')}: <span className="font-bold text-slate-700">{adminEnrolledStudents.length}</span>
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 w-full lg:w-auto">
                <select
                  value={adminSelectedCourseId}
                  onChange={(e) => setAdminSelectedCourseId(e.target.value)}
                  className="w-full sm:w-auto max-w-full px-3 py-2 text-xs font-bold rounded-xl border border-slate-300 bg-slate-50 text-slate-800 focus:ring-2 focus:ring-emerald-700 cursor-pointer min-h-[40px]"
                >
                  {courses.map((c) => (
                    <option key={c.id} value={c.id}>
                      [{c.academicYear || currentYear} • {formatSemester(c.semester || '1', lang)}] [{formatProgram(c.program, lang)}] {formatCourseTitle(c.name, lang)} — {formatTeacherDisplay(c.teacher, lang)}
                    </option>
                  ))}
                </select>

                <button
                  type="button"
                  onClick={() => setIsExcelUploadOpen(true)}
                  className="bg-emerald-50 hover:bg-emerald-100 text-emerald-950 border border-emerald-400 text-xs px-3 py-2 rounded-xl font-bold transition-all flex items-center gap-1.5 cursor-pointer shadow-2xs min-h-[38px]"
                  title={t('ውጤት ከማይክሮሶፍት ኤክሴል (.xlsx / .csv) ለመጫን', 'Upload grades from Excel (.xlsx / .csv)')}
                >
                  <Upload className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                  <span>{t('ኤክሴል ጫን', 'Upload Excel')}</span>
                </button>

                <button
                  type="button"
                  onClick={handleExportAdminCourseExcel}
                  className="bg-emerald-50 hover:bg-emerald-100 text-emerald-950 border border-emerald-400 text-xs px-3 py-2 rounded-xl font-bold transition-all flex items-center gap-1.5 cursor-pointer shadow-2xs min-h-[38px]"
                  title={t('የዚህን ኮርስ ውጤት በኤክሴል (.xlsx) ለማውረድ', 'Download course grades as Excel (.xlsx)')}
                >
                  <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                  <span>{t('ኤክሴል አውርድ', 'Download Excel')}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setIsPdfModalOpen(true)}
                  className="bg-cyan-50 hover:bg-cyan-100 text-cyan-950 border border-cyan-300 text-xs px-3 py-2 rounded-xl font-bold transition-all flex items-center gap-1.5 cursor-pointer shadow-2xs min-h-[38px]"
                  title={t('ይፋዊ የውጤት ሰነድ ለማተም ወይም በፒዲኤፍ (PDF) ለማስቀመጥ', 'View or print official course PDF report')}
                >
                  <Printer className="w-3.5 h-3.5 text-cyan-700 shrink-0" />
                  <span>{t('ሰነድ (PDF)', 'Report (PDF)')}</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    exportMasterSemesterGradeSheetToExcel(
                      students,
                      courses,
                      grades,
                      currentYear,
                      currentSemester
                    );
                    showNotify?.(
                      t(
                        `የትምህርት ዘመን ${currentYear} ሰሚስተር ${currentSemester} ጠቅላላ ውጤት ኤክሴል ተዘጋጅቶ ወርዷል!`,
                        `Master semester grade Excel sheet for ${currentYear} Semester ${currentSemester} downloaded!`
                      ),
                      'success'
                    );
                  }}
                  className="bg-indigo-50 hover:bg-indigo-100 text-indigo-950 border border-indigo-300 text-xs px-3 py-2 rounded-xl font-bold transition-all flex items-center gap-1.5 cursor-pointer shadow-2xs min-h-[38px]"
                  title={t('የሁሉም ተማሪዎች የሰሚስተሩን ጠቅላላ ውጤት ዝርዝር በኤክሴል (.xlsx) ለማውረድ', 'Download master semester grade sheet as Excel (.xlsx)')}
                >
                  <FileSpreadsheet className="w-3.5 h-3.5 text-indigo-700 shrink-0" />
                  <span>{t('ጠቅላላ ኤክሴል', 'Master Excel')}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setIsMasterPdfOpen(true)}
                  className="bg-purple-50 hover:bg-purple-100 text-purple-950 border border-purple-300 text-xs px-3 py-2 rounded-xl font-bold transition-all flex items-center gap-1.5 cursor-pointer shadow-2xs min-h-[38px]"
                  title={t('የሁሉንም ተማሪዎች ጠቅላላ የሰሚስተር ውጤት ሉህ (Master Sheet) በፒዲኤፍ ለማየትና ለማተም', 'Preview or print master semester PDF sheet')}
                >
                  <Printer className="w-3.5 h-3.5 text-purple-700 shrink-0" />
                  <span>{t('ጠቅላላ (PDF)', 'Master (PDF)')}</span>
                </button>

                {onSaveGrades && (
                  <button
                    type="button"
                    onClick={handleSaveAdminGrades}
                    className="bg-emerald-700 hover:bg-emerald-800 text-white text-xs px-3.5 py-2 rounded-xl font-bold flex items-center gap-1.5 shadow-sm cursor-pointer min-h-[38px]"
                  >
                    <Save className="w-3.5 h-3.5 shrink-0" />
                    <span>{t('ለውጦችን መዝግብ', 'Save Changes')}</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => onSwitchView('TEACHER')}
                  className="bg-amber-500 hover:bg-amber-600 text-slate-950 text-xs px-3 py-2 rounded-xl font-bold shadow-2xs cursor-pointer flex items-center gap-1 min-h-[38px]"
                  title={t('በመምህራን የውጤት መሙያ ገጽ ሙሉ በሙሉ ክፈት', 'Open full view in Instructor Portal')}
                >
                  <span>{t('በመምህራን ገጽ ክፈት', 'Open in Instructor Portal')}</span>
                </button>
              </div>
            </div>

            {(() => {
              if (!adminSelectedCourse) {
                return <div className="text-xs text-slate-500 py-4 text-center">{t('ኮርስ ይምረጡ።', 'Select a course.')}</div>;
              }

              const criteria = getCourseAssessmentItems(adminSelectedCourse);
              const totalWeight = criteria.reduce((sum, it) => sum + (Number(it.max) || 0), 0);

              return (
                <div className="space-y-2">
                  <div className="md:hidden bg-amber-50/90 border border-amber-200 rounded-xl px-3 py-1.5 text-[11px] font-bold text-amber-950">
                    ↔ {t('ውጤቶችን በመስመር ወደ ታች እና ወደ ጎን እያንሸራተቱ ይሙሉ', 'Scroll down row by row & swipe sideways for all scores')}
                  </div>
                  <div className="grade-entry-scroll max-h-[62vh] md:max-h-96 border border-slate-200 rounded-2xl">
                    <table className="grade-entry-table w-full text-left text-xs text-slate-600">
                      <thead className="bg-slate-100 sticky top-0 font-bold uppercase text-[10px] z-20">
                        <tr>
                          <th className="p-2 sm:p-2.5 bg-slate-100 whitespace-nowrap">{t('ID', 'ID')}</th>
                          <th className="p-2 sm:p-2.5 bg-slate-100 sticky left-0 z-30 shadow-[2px_0_5px_-2px_rgba(0,0,0,0.08)] max-w-[130px] sm:max-w-[220px] md:max-w-none truncate">{t('የተማሪ ስም', 'Student Name')}</th>
                          {criteria.map((it, idx) => {
                            const color = getCriterionColor(idx);
                            return (
                              <th
                                key={it.id}
                                className={`p-2 sm:p-2.5 text-center min-w-[75px] ${color.headerBg} border-b-2 ${color.headerBorder}`}
                              >
                                <span className="block font-bold truncate max-w-[80px]">{formatCriterionLabel(it.label, lang)}</span>
                                <span className="block text-[9px] font-mono font-black">({it.max}%)</span>
                              </th>
                            );
                          })}
                          <th className="p-2 sm:p-2.5 text-center bg-emerald-100/70 text-emerald-950 border-b-2 border-emerald-500 font-black whitespace-nowrap">
                            {t('ድምር', 'Total')} ({totalWeight}%)
                          </th>
                          <th className="p-2 sm:p-2.5 text-center bg-amber-100/70 text-amber-950 border-b-2 border-amber-500 font-black whitespace-nowrap">
                            {t('ፊደል', 'Letter')}
                          </th>
                          <th className="p-2 sm:p-2.5 text-center bg-slate-100 text-slate-800 whitespace-nowrap">{t('ነጥብ', 'Points')}</th>
                        </tr>
                      </thead>
                      <tbody ref={adminTbodyRef} className="divide-y divide-slate-100">
                        {adminEnrolledStudents.map((s, idx) => (
                          <StandardGradeDesktopRow
                            key={s.uid}
                            student={s}
                            rowIndex={idx}
                            breakdown={adminLocalGrades[s.uid]}
                            criteria={criteria}
                            onScoreChange={handleAdminScoreChange}
                            onCellKeyDown={handleAdminCellKeyDown}
                          />
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              );
            })()}
          </div>
        </div>
      )}

      {/* TAB 3: Students & Individual Passwords */}
      {adminTab === 'students' && (() => {
        const regularStudentsList = students.filter(
          (s) => s.graduationStatus !== 'DROPPED_OUT' && s.studyMode !== 'SELECTIVE'
        );
        const filteredStudents = regularStudentsList.filter((s) => {
          const matchesSearch =
            s.name.toLowerCase().includes(adminStudentSearch.toLowerCase()) ||
            (s.nameEn || '').toLowerCase().includes(adminStudentSearch.toLowerCase()) ||
            s.id.toLowerCase().includes(adminStudentSearch.toLowerCase());
          const matchesProg = adminStudentProgFilter === 'ALL' || s.program === adminStudentProgFilter;
          const matchesYear = adminStudentYearFilter === 'ALL' || (s.currentStudyYear || 1) === adminStudentYearFilter;
          const matchesStatus =
            adminStudentStatusFilter === 'ALL'
              ? true
              : (s.graduationStatus || 'ACTIVE') === adminStudentStatusFilter;
          return matchesSearch && matchesProg && matchesYear && matchesStatus;
        });

        // Sorted according to official Amharic Fidel alphabetical order (ሀ እስከ ፐ)
        const sortedFilteredStudents = sortStudentsByAmharicName(filteredStudents);

        return (
          <div className="bg-white rounded-3xl shadow-sm border border-slate-200/80 p-4 sm:p-6 space-y-4">
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 border-b pb-3">
              <div>
                <h3 className="text-sm sm:text-base font-bold text-slate-800 flex items-center gap-2">
                  <Users className="w-5 h-5 text-emerald-700 shrink-0" />
                  <span>{t(`የተማሪዎች ማህደር፣ ደረጃ፣ ውጤት እና ቁልፎች (${regularStudentsList.length})`, `Student Directory, Level, Grades & Passkeys (${regularStudentsList.length})`)}</span>
                </h3>
                <p className="text-xs text-slate-500">
                  {t(
                    'ሁሉም ተማሪዎች ከመለያ ኮድ ውጪ የሆነ የግል መግቢያ ቁልፍ (ST-XXXX) አላቸው። ስሞች በአማርኛ ፊደል ተራ ተደርድረዋል።',
                    'Every student has an individual login passkey (ST-XXXX) in addition to their Student ID. Names are sorted alphabetically.'
                  )}
                </p>
              </div>

              <div className="flex items-center gap-2 flex-wrap w-full sm:w-auto">
                {onOpenAddStudent && (
                  <button
                    type="button"
                    onClick={onOpenAddStudent}
                    className="inline-flex items-center gap-1.5 bg-emerald-800 hover:bg-emerald-900 text-white text-xs px-3 py-2 rounded-xl font-bold shadow-sm transition-all cursor-pointer min-h-[38px]"
                  >
                    <UserPlus className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                    <span>{t('አዲስ ተማሪ ጨምር', 'Add New Student')}</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    const withEmails = sortedFilteredStudents
                      .filter((st) => Boolean(st.email && st.email.trim()))
                      .map((st) => ({ name: st.name, email: st.email!.trim(), role: 'STUDENT' as const }));
                    if (withEmails.length === 0) {
                      showNotify?.(
                        t('ኢሜይል የተመዘገበላቸው ተማሪዎች የሉም፤ "ስም አርም" የሚለውን ተጭነው ኢሜይል ያያይዙ!', 'No filtered students have an email attached yet. Click Edit on a student to add their email.'),
                        'warning'
                      );
                      return;
                    }
                    setEmailModalRecipients(withEmails);
                  }}
                  className="inline-flex items-center gap-1.5 bg-sky-600 hover:bg-sky-700 text-white text-xs px-3 py-2 rounded-xl font-bold shadow-sm transition-all cursor-pointer min-h-[38px]"
                >
                  <Send className="w-3.5 h-3.5 shrink-0" />
                  <span>{t('ለተማሪዎች መረጃ ላክ (Email)', 'Email Students')}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setAdminTab('announcements')}
                  className="inline-flex items-center gap-1.5 bg-amber-500 hover:bg-amber-600 text-slate-950 text-xs px-3 py-2 rounded-xl font-black shadow-sm transition-all cursor-pointer min-h-[38px]"
                >
                  <Megaphone className="w-3.5 h-3.5 shrink-0" />
                  <span>{t('የምዝገባና ክፍያ ማሳወቂያ', 'Notices & Alerts')}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setShowStudentCredentialsModal(true)}
                  className="inline-flex items-center gap-1.5 bg-gradient-to-r from-emerald-800 to-emerald-700 hover:from-emerald-900 hover:to-emerald-800 text-white text-xs px-3 py-2 rounded-xl font-bold shadow-sm transition-all cursor-pointer min-h-[38px]"
                >
                  <Printer className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                  <span>{t('የቁልፍ ሰነድ (Print/Export)', 'Passkeys Sheet (Print/Export)')}</span>
                </button>

                <span className="text-xs bg-slate-100 text-slate-700 px-3 py-2 rounded-xl font-bold">
                  {t('የተጣሩ:', 'Filtered:')} {sortedFilteredStudents.length} / {regularStudentsList.length}
                </span>
              </div>
            </div>

            {/* Filters Toolbar */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3 bg-slate-50 p-3 sm:p-3.5 rounded-2xl border border-slate-200">
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3 sm:top-2.5" />
                <input
                  type="text"
                  placeholder={t('በስም ወይም በመለያ ቁጥር ፈልግ...', 'Search by name or ID...')}
                  value={adminStudentSearch}
                  onChange={(e) => setAdminStudentSearch(e.target.value)}
                  className="w-full pl-9 pr-3 py-2 sm:py-1.5 text-base sm:text-xs border rounded-xl bg-white border-slate-300 focus:ring-2 focus:ring-emerald-700"
                />
              </div>

              <select
                value={adminStudentProgFilter}
                onChange={(e) => setAdminStudentProgFilter(e.target.value as any)}
                className="p-2 text-xs font-semibold border rounded-xl bg-white border-slate-300 focus:ring-2 focus:ring-emerald-700 cursor-pointer min-h-[40px]"
              >
                <option value="ALL">{t('ፕሮግራም: ሁሉም', 'Program: All')}</option>
                <option value="Degree">{t('ድግሪ (Degree)', 'Degree')}</option>
                <option value="Diploma">{t('ዲፕሎማ (Diploma)', 'Diploma')}</option>
              </select>

              <select
                value={adminStudentYearFilter}
                onChange={(e) => setAdminStudentYearFilter(e.target.value === 'ALL' ? 'ALL' : Number(e.target.value))}
                className="p-2 text-xs font-semibold border rounded-xl bg-white border-slate-300 focus:ring-2 focus:ring-emerald-700 cursor-pointer min-h-[40px]"
              >
                <option value="ALL">{t('ደረጃ: ሁሉም ዓመታት', 'Level: All Years')}</option>
                <option value={1}>{t('1ኛ ዓመት (Year 1)', '1st Year')}</option>
                <option value={2}>{t('2ኛ ዓመት (Year 2)', '2nd Year')}</option>
                <option value={3}>{t('3ኛ ዓመት (Year 3)', '3rd Year')}</option>
              </select>

              <select
                value={adminStudentStatusFilter}
                onChange={(e) => setAdminStudentStatusFilter(e.target.value as any)}
                className="p-2 text-xs font-semibold border rounded-xl bg-white border-slate-300 focus:ring-2 focus:ring-emerald-700 cursor-pointer min-h-[40px]"
              >
                <option value="ALL">{t('ሁኔታ: ሁሉም', 'Status: All')}</option>
                <option value="ACTIVE">{t('በመማር ላይ (Active)', 'Active Student')}</option>
                <option value="CANDIDATE">{t('ተማራቂ (Candidate)', 'Graduating Candidate')}</option>
                <option value="GRADUATED">{t('የተመረቀ (Graduated)', 'Graduated')}</option>
              </select>
            </div>

            {/* Mobile Student Cards */}
            <div className="md:hidden space-y-2.5 max-h-[65vh] overflow-y-auto pr-0.5">
              {sortedFilteredStudents.map((s) => {
                const passkey = userPasswords[s.uid] || DEFAULT_STUDENT_PASSKEYS[s.uid] || generateStudentPasskey(s);
                const isVisible = showStudentKeys[s.uid];
                const isCopied = copiedStudentUid === s.uid;

                return (
                  <div key={s.uid} className="p-3.5 rounded-2xl border border-slate-200 bg-slate-50/70 space-y-2.5">
                    <div className="flex justify-between items-start gap-2">
                      <div className="min-w-0">
                        <p className="font-bold text-slate-900 text-sm truncate">{formatStudentName(s, lang)}</p>
                        {s.nameEn && (
                          <p className="text-[11px] font-medium text-slate-500 truncate">
                            {lang === 'en' ? s.name : s.nameEn}
                          </p>
                        )}
                        <p className="text-[11px] font-mono text-slate-500">
                          ID: {s.id} • {formatGender(s.gender, lang)} • {formatCalendarYear(s.admissionYear || '2019', lang)}
                        </p>
                        <p className="text-[10px] font-mono mt-0.5 truncate text-sky-700">
                          {s.email ? `✉️ ${s.email}` : t('✉️ ኢሜይል አልተያያዘም', '✉️ No email attached')}
                        </p>
                      </div>
                      <div className="flex flex-col items-end gap-1 shrink-0">
                        <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                          s.program === 'Degree' ? 'bg-indigo-100 text-indigo-800' : 'bg-emerald-100 text-emerald-800'
                        }`}>
                          {formatProgram(s.program, lang)} ({formatYearLevel(s.currentStudyYear || 1, lang)})
                        </span>
                        {s.graduationStatus === 'DROPPED_OUT' && (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-rose-100 text-rose-800 border border-rose-300">
                            ⚠️ {t('ያቋረጠ', 'Dropped Out')}
                          </span>
                        )}
                        {s.studyMode === 'SELECTIVE' && (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-violet-100 text-violet-800 border border-violet-300">
                            🎯 {t('መርጦ የሚወስድ', 'Selective')} ({s.selectedCourseIds?.length || 0})
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2 bg-white px-3 py-2 rounded-xl border border-slate-200 text-xs">
                      <span className="font-mono font-bold text-emerald-800">
                        {isVisible ? passkey : `•••• (${passkey})`}
                      </span>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => setShowStudentKeys((prev) => ({ ...prev, [s.uid]: !prev[s.uid] }))}
                          className="p-1.5 text-slate-500 hover:text-slate-800 cursor-pointer"
                        >
                          {isVisible ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            navigator.clipboard.writeText(passkey);
                            setCopiedStudentUid(s.uid);
                            showNotify?.(t(`የ${s.name} መግቢያ ቁልፍ ተቀድቷል!`, `Copied passkey for ${s.name}!`), 'success');
                            setTimeout(() => setCopiedStudentUid(null), 2000);
                          }}
                          className="p-1.5 text-slate-500 hover:text-emerald-700 cursor-pointer"
                        >
                          {isCopied ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
                        </button>
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-1.5">
                      {onOpenEditStudent && (
                        <button
                          onClick={() => onOpenEditStudent(s)}
                          className="flex-1 bg-indigo-600 hover:bg-indigo-700 text-white text-xs px-2.5 py-2 rounded-xl font-bold inline-flex items-center justify-center gap-1 cursor-pointer min-h-[38px]"
                        >
                          <Edit className="w-3.5 h-3.5" />
                          <span>{t('ስም አርም', 'Edit')}</span>
                        </button>
                      )}
                      <button
                        onClick={() => onOpenPasswordModal(s.uid, s.name)}
                        className="flex-1 bg-amber-500 hover:bg-amber-600 text-white text-xs px-2.5 py-2 rounded-xl font-bold cursor-pointer min-h-[38px]"
                      >
                        {t('ቁልፍ ቀይር', 'Change Key')}
                      </button>
                      <button
                        onClick={() => {
                          if (s.email && s.email.trim()) {
                            setEmailModalRecipients([{ name: s.name, email: s.email.trim(), role: 'STUDENT' }]);
                          } else {
                            onOpenEditStudent?.(s);
                          }
                        }}
                        className={`flex-1 text-white text-xs px-2.5 py-2 rounded-xl font-bold inline-flex items-center justify-center gap-1 cursor-pointer min-h-[38px] ${
                          s.email ? 'bg-sky-600 hover:bg-sky-700' : 'bg-slate-600 hover:bg-slate-700'
                        }`}
                      >
                        <Mail className="w-3.5 h-3.5" />
                        <span>{s.email ? t('መረጃ ላክ', 'Email') : t('ኢሜይል አያይዝ', 'Add Email')}</span>
                      </button>
                      {onSelectIdCard && (
                        <button
                          onClick={() => onSelectIdCard(s)}
                          className="flex-1 bg-slate-900 hover:bg-slate-800 text-amber-300 text-xs px-2.5 py-2 rounded-xl font-bold inline-flex items-center justify-center gap-1 cursor-pointer min-h-[38px]"
                        >
                          <IdCard className="w-3.5 h-3.5" />
                          <span>{t('መታወቂያ', 'ID Card')}</span>
                        </button>
                      )}
                      <button
                        onClick={() => onSelectPrintTranscript(s)}
                        className="flex-1 bg-emerald-700 hover:bg-emerald-800 text-white text-xs px-2.5 py-2 rounded-xl font-bold cursor-pointer min-h-[38px]"
                      >
                        {t('ትራንስክሪፕት', 'Transcript')}
                      </button>
                      {onDeleteStudent && (
                        <button
                          onClick={() => onDeleteStudent(s.uid)}
                          className="bg-rose-100 hover:bg-rose-200 text-rose-700 p-2 rounded-xl font-bold cursor-pointer min-h-[38px]"
                          title={t('ተማሪውን ሰርዝ', 'Delete student')}
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="hidden md:block overflow-x-auto max-h-96 overflow-y-auto border rounded-2xl">
              <table className="w-full text-left text-xs text-slate-600">
                <thead className="bg-slate-100/95 sticky top-0 font-bold uppercase text-[10px] z-20">
                  <tr>
                    <th className="p-2.5 bg-slate-100">{t('ተ.ቁ', 'No.')}</th>
                    <th className="p-2.5 bg-slate-100">ID</th>
                    <th className="p-2.5 bg-slate-100 sticky left-0 z-20 shadow-[2px_0_5px_-2px_rgba(0,0,0,0.08)]">{t('የተማሪ ስም (በፊደል ተራ)', 'Student Name')}</th>
                    <th className="p-2.5">{t('ጾታ', 'Gender')}</th>
                    <th className="p-2.5">{t('ፕሮግራም', 'Program')}</th>
                    <th className="p-2.5">{t('ደረጃ / ዓመት', 'Year Level')}</th>
                    <th className="p-2.5">{t('የትምህርት መንገድ', 'Study Track')}</th>
                    <th className="p-2.5">{t('ሁኔታ', 'Status')}</th>
                    <th className="p-2.5">{t('የግል መግቢያ ቁልፍ (Passkey)', 'Personal Passkey')}</th>
                    <th className="p-2.5 text-right">{t('ተግባር', 'Actions')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {sortedFilteredStudents.map((s, idx) => {
                    const passkey = userPasswords[s.uid] || DEFAULT_STUDENT_PASSKEYS[s.uid] || generateStudentPasskey(s);
                    const isVisible = showStudentKeys[s.uid];
                    const isCopied = copiedStudentUid === s.uid;

                    return (
                      <tr key={s.uid} className="hover:bg-slate-50 transition-colors">
                        <td className="p-2.5 font-mono text-slate-400">{idx + 1}</td>
                        <td className="p-2.5 font-mono font-bold text-slate-800 whitespace-nowrap">{s.id}</td>
                        <td className="p-2.5 sticky left-0 bg-white z-10 shadow-[2px_0_5px_-2px_rgba(0,0,0,0.06)] whitespace-nowrap">
                          <span className="font-bold text-slate-900 block">{formatStudentName(s, lang)}</span>
                          {s.nameEn && (
                            <span className="text-[10px] text-slate-500 block">{lang === 'en' ? s.name : s.nameEn}</span>
                          )}
                          <span className="text-[10px] text-slate-400 block">{t('የገቡበት:', 'Admitted:')} {formatCalendarYear(s.admissionYear || '2019', lang)}</span>
                          {s.email ? (
                            <span className="text-[10px] font-mono text-sky-700 block">✉️ {s.email}</span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => onOpenEditStudent?.(s)}
                              className="text-[10px] text-amber-700 hover:underline cursor-pointer"
                            >
                              + {t('ኢሜይል አያይዝ', 'Attach Email')}
                            </button>
                          )}
                        </td>
                        <td className="p-2.5 text-slate-600">{formatGender(s.gender, lang)}</td>
                        <td className="p-2.5">
                          <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                            s.program === 'Degree' ? 'bg-indigo-100 text-indigo-800' : 'bg-emerald-100 text-emerald-800'
                          }`}>
                            {formatProgram(s.program, lang)}
                          </span>
                        </td>
                        <td className="p-2.5">
                          <span className={`px-2 py-0.5 rounded-lg text-[10px] font-bold ${
                            s.currentStudyYear === 2 ? 'bg-amber-100 text-amber-950 border border-amber-300' : s.currentStudyYear === 3 ? 'bg-purple-100 text-purple-900' : 'bg-slate-100 text-slate-700'
                          }`}>
                            {formatYearLevel(s.currentStudyYear || 1, lang)}
                          </span>
                        </td>
                        <td className="p-2.5 text-[11px] text-slate-600">
                          {s.program === 'Diploma' ? (
                            <span>{t('2 ዓመት (4 ሴሚስተር)', '2 Years (4 Semesters)')}</span>
                          ) : s.degreeTrack === '2_YEAR' || s.priorDiploma ? (
                            <span className="font-bold text-indigo-700">{t('2 ዓመት (ቅድመ ዲፕሎማ)', '2-Year Track (Prior Diploma)')}</span>
                          ) : (
                            <span>{t('3 ዓመት መደበኛ (5-6 ሴሚስተር)', '3-Year Regular (5-6 Semesters)')}</span>
                          )}
                        </td>
                        <td className="p-2.5">
                          <div className="flex flex-col items-start gap-1">
                            <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                              s.graduationStatus === 'GRADUATED'
                                ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                                : s.graduationStatus === 'CANDIDATE'
                                ? 'bg-amber-100 text-amber-800 border border-amber-300'
                                : s.graduationStatus === 'DROPPED_OUT'
                                ? 'bg-rose-100 text-rose-800 border border-rose-300 font-black'
                                : 'bg-slate-100 text-slate-600'
                            }`}>
                              {s.graduationStatus === 'DROPPED_OUT' ? '⚠️ ' : ''}
                              {formatGradStatus(s.graduationStatus || 'ACTIVE', lang)}
                            </span>
                            {s.studyMode === 'SELECTIVE' && (
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-violet-100 text-violet-800 border border-violet-300">
                                🎯 {t('መርጦ', 'Selective')} ({s.selectedCourseIds?.length || 0})
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="p-2.5">
                          <div className="flex items-center gap-1 font-mono text-xs">
                            <span className={`px-2 py-0.5 rounded font-bold ${isVisible ? 'bg-amber-100 text-amber-950 border border-amber-300' : 'text-emerald-800'}`}>
                              {isVisible ? passkey : `•••••• (${passkey})`}
                            </span>
                            <button
                              type="button"
                              onClick={() => setShowStudentKeys((prev) => ({ ...prev, [s.uid]: !prev[s.uid] }))}
                              className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                              title={isVisible ? t('ደብቅ', 'Hide') : t('አሳይ', 'Show')}
                            >
                              {isVisible ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                navigator.clipboard.writeText(passkey);
                                setCopiedStudentUid(s.uid);
                                showNotify?.(t(`የ${s.name} መግቢያ ቁልፍ ተቀድቷል!`, `Copied passkey for ${s.name}!`), 'success');
                                setTimeout(() => setCopiedStudentUid(null), 2000);
                              }}
                              className="p-1 text-slate-400 hover:text-emerald-700 cursor-pointer"
                              title={t('ቁልፍ ኮፒ አድርግ', 'Copy Passkey')}
                            >
                              {isCopied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                            </button>
                          </div>
                        </td>
                        <td className="p-2.5 text-right space-x-1 space-x-reverse whitespace-nowrap">
                          {onOpenEditStudent && (
                            <button
                              onClick={() => onOpenEditStudent(s)}
                              className="bg-indigo-600 hover:bg-indigo-700 text-white text-[10px] px-2.5 py-1 rounded-lg font-bold cursor-pointer inline-flex items-center gap-1"
                              title={t('የተማሪውን ስም እና መረጃ አርም', 'Edit student name and info')}
                            >
                              <Edit className="w-3 h-3" />
                              <span>{t('ስም አርም', 'Edit')}</span>
                            </button>
                          )}
                          <button
                            onClick={() => onOpenPasswordModal(s.uid, s.name)}
                            className="bg-amber-500 hover:bg-amber-600 text-white text-[10px] px-2.5 py-1 rounded-lg font-bold cursor-pointer"
                            title={t('ቁልፍ ቀይር', 'Change Passkey')}
                          >
                            {t('ቁልፍ ቀይር', 'Change Key')}
                          </button>
                          <button
                            onClick={() => {
                              if (s.email && s.email.trim()) {
                                setEmailModalRecipients([{ name: s.name, email: s.email.trim(), role: 'STUDENT' }]);
                              } else {
                                onOpenEditStudent?.(s);
                              }
                            }}
                            className={`text-white text-[10px] px-2.5 py-1 rounded-lg font-bold cursor-pointer inline-flex items-center gap-1 ${
                              s.email ? 'bg-sky-600 hover:bg-sky-700' : 'bg-slate-600 hover:bg-slate-700'
                            }`}
                            title={s.email ? t(`ወደ ${s.email} መረጃ ላክ`, `Send info to ${s.email}`) : t('ኢሜይል አያይዝ', 'Attach Email')}
                          >
                            <Mail className="w-3 h-3" />
                            <span>{s.email ? t('መረጃ ላክ', 'Email') : t('ኢሜይል', '+Email')}</span>
                          </button>
                          {onSelectIdCard && (
                            <button
                              onClick={() => onSelectIdCard(s)}
                              className="bg-slate-900 hover:bg-slate-800 text-amber-300 text-[10px] px-2.5 py-1 rounded-lg font-bold cursor-pointer inline-flex items-center gap-1"
                              title={t('የተማሪ መታወቂያ ካርድ', 'Student ID Card')}
                            >
                              <IdCard className="w-3 h-3" />
                              <span>{t('መታወቂያ', 'ID Card')}</span>
                            </button>
                          )}
                          <button
                            onClick={() => onSelectPrintTranscript(s)}
                            className="bg-emerald-700 hover:bg-emerald-800 text-white text-[10px] px-2.5 py-1 rounded-lg font-bold cursor-pointer"
                            title={t('ትራንስክሪፕት', 'Transcript')}
                          >
                            {t('ትራንስክሪፕት', 'Transcript')}
                          </button>
                          {onDeleteStudent && (
                            <button
                              onClick={() => onDeleteStudent(s.uid)}
                              className="bg-rose-100 hover:bg-rose-200 text-rose-700 text-[10px] px-2 py-1 rounded-lg font-bold cursor-pointer inline-flex items-center gap-1"
                              title={t('ተማሪውን ሰርዝ', 'Delete student')}
                            >
                              <Trash2 className="w-3 h-3" />
                              <span>{t('ሰርዝ', 'Delete')}</span>
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Student Credentials Modal */}
            {showStudentCredentialsModal && (
              <StudentCredentialsModal
                students={students}
                userPasswords={userPasswords}
                churchLogo={churchLogo}
                currentYear={currentYear}
                currentSemester={currentSemester}
                onClose={() => setShowStudentCredentialsModal(false)}
                showNotify={showNotify || (() => {})}
                onOpenPasswordModal={onOpenPasswordModal}
              />
            )}
          </div>
        );
      })()}


      {/* Modal: Add New Teacher with Custom or Auto-generated Key */}
      {showAddTeacherModal && (
        <div className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs z-50 flex items-center justify-center p-4 no-print">
          <div className="bg-white rounded-3xl shadow-2xl max-w-md w-full overflow-hidden border border-slate-200">
            <div className="bg-emerald-950 text-white p-5 flex justify-between items-center">
              <div className="flex items-center gap-2">
                <UserPlus className="w-5 h-5 text-amber-400" />
                <h3 className="font-bold text-sm">{t('አዲስ መምህር መመዝገቢያና ቁልፍ ማዘጋጃ', 'Register New Instructor & Passkey')}</h3>
              </div>
              <button
                onClick={() => setShowAddTeacherModal(false)}
                className="text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                const cleanName = newTeacherName.trim();
                if (!cleanName) return;
                const finalKey = newTeacherCustomKey.trim() || generateTeacherKey(cleanName, teachers.length + 1);
                onAddTeacher?.(cleanName, finalKey);
                setShowAddTeacherModal(false);
              }}
              className="p-6 space-y-4 text-xs"
            >
              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  {t('የመምህሩ ሙሉ ስም (ለምሳሌ፦ መ/ር ዮሐንስ ገብሬ)', 'Instructor Full Name (e.g., Instr. Yohannes Gebre)')}
                </label>
                <input
                  type="text"
                  value={newTeacherName}
                  onChange={(e) => setNewTeacherName(e.target.value)}
                  placeholder={t('የመምህር ስም ያስገቡ...', 'Enter instructor name...')}
                  required
                  className="w-full px-3.5 py-2.5 border rounded-xl bg-slate-50 border-slate-300 focus:ring-2 focus:ring-emerald-700 font-medium"
                />
              </div>

              <div>
                <div className="flex justify-between items-center mb-1">
                  <label className="font-bold text-slate-700">{t('የመግቢያ ቁልፍ (Passkey)', 'Login Passkey')}</label>
                  <button
                    type="button"
                    onClick={() => {
                      const sampleName = newTeacherName.trim() || 'TCH';
                      setNewTeacherCustomKey(generateTeacherKey(sampleName, teachers.length + 1));
                    }}
                    className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-700 hover:text-amber-800 cursor-pointer"
                  >
                    <Sparkles className="w-3 h-3" />
                    <span>{t('ቁልፍ በራስ-ሰር አመንጭ', 'Auto-Generate Key')}</span>
                  </button>
                </div>
                <input
                  type="text"
                  value={newTeacherCustomKey}
                  onChange={(e) => setNewTeacherCustomKey(e.target.value)}
                  placeholder={t('ባዶ ቢተዉት ሲስተሙ ራሱ ጠንካራ ቁልፍ ያዘጋጃል (ለምሳሌ፦ BK-YOH-4921)', 'Leave blank to auto-generate a strong key (e.g., BK-YOH-4921)')}
                  className="w-full px-3.5 py-2.5 border rounded-xl bg-slate-50 border-slate-300 focus:ring-2 focus:ring-emerald-700 font-mono tracking-wider font-bold text-emerald-800"
                />
              </div>

              <div className="p-3 bg-amber-50 rounded-xl border border-amber-200 text-amber-900 text-[11px] leading-relaxed">
                <strong>{t('ማስታወሻ፦', 'Note:')}</strong>{' '}
                {t(
                  'ይህ የመግቢያ ቁልፍ መምህሩ ወደ ሲስተሙ ገብተው ውጤት ለመሙላትና ኮርሳቸውን ለመምራት የሚያስችላቸው የግል ቁልፍ ነው።',
                  'This personal passkey allows the instructor to sign in, enter student grades, and manage their assigned courses.'
                )}
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAddTeacherModal(false)}
                  className="px-4 py-2 border rounded-xl hover:bg-slate-100 font-semibold text-slate-700 cursor-pointer"
                >
                  {t('ሰርዝ', 'Cancel')}
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-emerald-800 hover:bg-emerald-900 text-white font-bold rounded-xl shadow-xs cursor-pointer flex items-center gap-1.5"
                >
                  <Check className="w-4 h-4" />
                  <span>{t('መምህሩንና ቁልፉን መዝግብ', 'Register Instructor & Key')}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Official Printable Teacher Credentials Roster */}
      {showPrintCredentialsModal && (
        <div className="fixed inset-0 bg-slate-950/70 backdrop-blur-xs z-50 flex items-center justify-center p-2 sm:p-4">
          <div className="bg-white rounded-2xl sm:rounded-3xl shadow-2xl max-w-3xl w-full max-h-[94vh] flex flex-col overflow-hidden border border-slate-200">
            {/* Top Toolbar (No-Print) */}
            <div className="bg-emerald-950 text-white p-3 sm:p-4 flex flex-wrap justify-between items-center gap-2 no-print">
              <div className="flex items-center gap-2 min-w-0">
                <Printer className="w-5 h-5 text-amber-400 shrink-0" />
                <h3 className="font-bold text-xs sm:text-sm truncate">{t('የመምህራን ይፋዊ የመግቢያ ቁልፎች ሰነድ', 'Official Instructor Passkeys Document')}</h3>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => printElementDirectly('printable-teacher-credentials')}
                  className="inline-flex items-center gap-1.5 bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-xs px-3 py-2 rounded-xl shadow-sm transition-colors cursor-pointer min-h-[36px]"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>{t('አትም (PDF)', 'Print (PDF)')}</span>
                </button>
                <button
                  onClick={() => setShowPrintCredentialsModal(false)}
                  className="p-2 rounded-xl hover:bg-white/10 text-slate-300 hover:text-white transition-colors cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Printable Document Body */}
            <div className="flex-1 overflow-y-auto print:overflow-visible">
            <div id="printable-teacher-credentials" className="p-4 sm:p-8 print:p-0 space-y-6 text-slate-800 bg-white">
              {/* Church Letterhead */}
              <div className="text-center border-b-2 border-emerald-900 pb-5 space-y-2">
                <div className="flex justify-center mb-2">
                  <img
                    src={churchLogo || DEFAULT_CHURCH_LOGO}
                    alt={t('የቤተ ክርስቲያን አርማ', 'Church Logo')}
                    className="h-14 sm:h-16 w-auto object-contain"
                  />
                </div>
                <h1 className="text-base sm:text-lg font-black text-emerald-950 tracking-wide">
                  {t('የብርብር ከተማ ቃለ ሕይወት ቤተ ክርስቲያን', 'Birbir City Kale Heywet Church')}
                </h1>
                <h2 className="text-sm sm:text-base font-bold text-slate-800">
                  {t('የመጽሐፍ ቅዱስ ትምህርት ቤት ክፍል', 'Bible Training School Department')}
                </h2>
                <div className="inline-block bg-emerald-50 text-emerald-950 px-3 sm:px-4 py-1 rounded-full text-[11px] sm:text-xs font-bold border border-emerald-200">
                  {t(
                    `የመምህራን ይፋዊ የመግቢያ ቁልፎችና የኮርሶች ምደባ ሰነድ (${currentYear} ዓ.ም)`,
                    `Official Instructor Passkeys & Course Assignments (${formatCalendarYear(currentYear, lang)})`
                  )}
                </div>
                <p className="text-[11px] text-slate-500">
                  {t(
                    'ሚስጥራዊ ሰነድ - በዋና አድሚን ብቻ ተዘጋጅቶ ለመምህራን የሚሰጥ',
                    'Confidential Document — Prepared by Super Admin for Instructors Only'
                  )}
                </p>
              </div>

              {/* Roster Table */}
              <div className="border border-slate-300 rounded-xl overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse min-w-[540px]">
                  <thead className="bg-slate-100 font-bold uppercase text-[11px] border-b border-slate-300">
                    <tr>
                      <th className="p-2.5 border-r border-slate-300 w-12 text-center">{t('ተ.ቁ', 'No.')}</th>
                      <th className="p-2.5 border-r border-slate-300">{t('የመምህሩ ሙሉ ስም', 'Instructor Full Name')}</th>
                      <th className="p-2.5 border-r border-slate-300">{t('የሚያስተምሩት ኮርስ', 'Assigned Courses')}</th>
                      <th className="p-2.5 border-r border-slate-300">{t('የመግቢያ ስም', 'Username')}</th>
                      <th className="p-2.5 border-r border-slate-300 font-mono">{t('የመግቢያ ቁልፍ (Passkey)', 'Passkey')}</th>
                      <th className="p-2.5 text-center">{t('ሁኔታ', 'Status')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 text-xs">
                    {teachers.filter((t) => !t.includes('—')).map((teacher, idx) => {
                      const key = userPasswords[teacher] || generateTeacherKey(teacher, idx + 1);
                      const isLocked = userPasswords['_locked_' + teacher] === 'true';
                      const teacherCourses = courses.filter((c) => c.teacher === teacher);

                      return (
                        <tr key={teacher} className={idx % 2 === 1 ? 'bg-slate-50/60' : 'bg-white'}>
                          <td className="p-2.5 border-r border-slate-200 text-center font-bold text-slate-500">
                            {idx + 1}
                          </td>
                          <td className="p-2.5 border-r border-slate-200 font-bold text-slate-900">
                            {teacher}
                          </td>
                          <td className="p-2.5 border-r border-slate-200 text-[11px]">
                            {teacherCourses.length > 0
                              ? teacherCourses.map((c) => formatCourseTitle(c.name, lang)).join(lang === 'en' ? ', ' : '፣ ')
                              : t('ኮርስ አልተመደበም', 'No courses assigned')}
                          </td>
                          <td className="p-2.5 border-r border-slate-200 font-mono text-[11px] text-slate-600">
                            {teacher}
                          </td>
                          <td className="p-2.5 border-r border-slate-200 font-mono font-bold text-emerald-900 text-xs">
                            {key}
                          </td>
                          <td className="p-2.5 text-center text-[10px] font-bold">
                            {isLocked ? (
                              <span className="text-rose-700">{t('የታገደ', 'Locked')}</span>
                            ) : (
                              <span className="text-emerald-700">{t('የተፈቀደ', 'Active')}</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Signatures */}
              <div className="pt-6 sm:pt-8 border-t border-slate-200 grid grid-cols-1 sm:grid-cols-2 print:grid-cols-2 gap-6 sm:gap-8 text-xs">
                <div className="space-y-4">
                  <p className="font-bold text-slate-700">{t('ያዘጋጀው (ዋና አድሚን)፦', 'Prepared By (Super Admin):')}</p>
                  <p className="text-slate-400">{t('ስም፡', 'Name:')} ___________________________</p>
                  <p className="text-slate-400">{t('ፊርማ፡', 'Signature:')} ___________________________</p>
                  <p className="text-slate-400">{t('ቀን፡', 'Date:')} ___________________________</p>
                </div>
                <div className="space-y-4">
                  <p className="font-bold text-slate-700">{t('ያረጋገጠው (የትምህርት ክፍሉ ዋና ዲን)፦', 'Verified By (Academic Dean):')}</p>
                  <p className="text-slate-400">{t('ስም፡', 'Name:')} ___________________________</p>
                  <p className="text-slate-400">{t('ፊርማ፡', 'Signature:')} ___________________________</p>
                  <p className="text-slate-400">{t('ቀን፡', 'Date:')} ___________________________</p>
                </div>
              </div>
            </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB: Selective Course Students & Dropouts */}
      {adminTab === 'selective_dropouts' && (
        <SelectiveStudentsManager
          students={students}
          courses={courses}
          grades={grades}
          currentYear={currentYear}
          currentSemester={currentSemester}
          onUpdateStudents={onUpdateStudents || (() => {})}
          onOpenAddSelectiveStudent={onOpenAddSelectiveStudent}
          onOpenEditStudent={onOpenEditStudent}
          onSelectPrintTranscript={onSelectPrintTranscript}
          onSelectIdCard={onSelectIdCard}
          showNotify={showNotify || (() => {})}
        />
      )}

      {/* TAB: Student Tuition & Income/Expense Ledger */}
      {adminTab === 'finance' && (
        <FinanceManager
          students={students}
          currentYear={currentYear}
          currentSemester={currentSemester}
          availableYears={availableYears}
          feePayments={feePayments}
          ledgerEntries={ledgerEntries}
          onSaveFeePayment={onSaveFeePayment || (() => {})}
          onDeleteFeePayment={onDeleteFeePayment}
          onSaveLedgerEntry={onSaveLedgerEntry || (() => {})}
          onDeleteLedgerEntry={onDeleteLedgerEntry || (() => {})}
          portalRole="ADMIN"
          recordedByName={adminDisplayName}
          showNotify={showNotify || (() => {})}
        />
      )}

      {/* TAB: Student & Teacher Announcements & Email Broadcast Center */}
      {adminTab === 'announcements' && (
        <StudentAnnouncementsManager
          students={students}
          teacherProfiles={teacherProfiles}
          teachers={teachers}
          announcements={announcements}
          currentYear={currentYear}
          currentSemester={currentSemester}
          availableYears={availableYears}
          onSaveAnnouncement={onSaveAnnouncement || (() => {})}
          onDeleteAnnouncement={onDeleteAnnouncement || (() => {})}
          portalRole="ADMIN"
          publisherName={adminDisplayName}
          showNotify={showNotify || (() => {})}
        />
      )}

      {/* TAB: AI Search Assistant */}
      {adminTab === 'ai_search' && (
        <PortalAiSearchPanel
          role="ADMIN"
          currentYear={currentYear}
          currentSemester={currentSemester}
          gradePublished={gradePublished}
          students={students}
          coursesCount={courses.length}
          teachersCount={teachers.filter((trItem) => !trItem.includes('—')).length}
          onSelectPrintTranscript={onSelectPrintTranscript}
          onSelectIdCard={onSelectIdCard}
          onJumpToSection={(section) => setAdminTab(section)}
        />
      )}

      {/* TAB: Bible School Library Catalog & Circulation */}
      {adminTab === 'library' && (
        <LibraryManager
          books={libraryBooks}
          loans={libraryLoans}
          students={students}
          teachers={teachers}
          canManageLibrary={true}
          currentUserName={adminDisplayName}
          onSaveBook={onSaveLibraryBook || (() => {})}
          onBatchImportBooks={onBatchImportLibraryBooks || (() => {})}
          onDeleteBook={onDeleteLibraryBook || (() => {})}
          onIssueLoan={onIssueLibraryLoan || (() => {})}
          onReturnLoan={onReturnLibraryLoan || (() => {})}
          onDeleteLoan={onDeleteLibraryLoan || (() => {})}
          showNotify={showNotify}
        />
      )}

      {/* TAB: Official Stamp & Signatures */}
      {adminTab === 'official_signatures' && (
        <OfficialSignaturesManager
          config={officialConfig}
          onSaveConfig={onSaveOfficialConfig}
          showNotify={showNotify || (() => {})}
          userRoleTitle="ዋና አድሚን"
          churchLogo={churchLogo}
        />
      )}

      {/* Excel Upload Modal for Admin */}
      {isExcelUploadOpen && adminSelectedCourse && (
        <ExcelUploadModal
          course={adminSelectedCourse}
          students={adminEnrolledStudents}
          currentYear={currentYear}
          currentSemester={currentSemester}
          onApplyGrades={handleApplyAdminImportedScores}
          onClose={() => setIsExcelUploadOpen(false)}
          showNotify={showNotify || (() => {})}
        />
      )}

      {/* Official PDF Grade Report Modal for Admin */}
      {isPdfModalOpen && adminSelectedCourse && (
        <CourseGradeReportPdfModal
          course={adminSelectedCourse}
          students={adminEnrolledStudents}
          grades={adminLocalGrades}
          currentYear={currentYear}
          currentSemester={currentSemester}
          officialConfig={officialConfig}
          churchLogo={churchLogo}
          onClose={() => setIsPdfModalOpen(false)}
        />
      )}

      {/* Official Master PDF Grade Sheet Modal for Admin */}
      {isMasterPdfOpen && (
        <MasterGradeReportPdfModal
          students={students}
          courses={courses}
          grades={grades}
          currentYear={currentYear}
          currentSemester={currentSemester}
          officialConfig={officialConfig}
          churchLogo={churchLogo}
          onClose={() => setIsMasterPdfOpen(false)}
        />
      )}

      {/* Modal: Add Custom Academic Year (የዋና አድሚን ውሳኔ) */}
      {showAddYearModal && (
        <div className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl p-6 max-w-sm w-full space-y-4 shadow-2xl border border-slate-200">
            <div className="flex justify-between items-center border-b pb-3">
              <h3 className="font-bold text-sm text-slate-800 flex items-center gap-2">
                <Calendar className="w-4 h-4 text-emerald-700" />
                <span>{t('አዲስ የትምህርት ዘመን መመዝገቢያ', 'Register New Academic Year')}</span>
              </h3>
              <button
                onClick={() => setShowAddYearModal(false)}
                className="text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleCreateYear} className="space-y-3.5 text-xs">
              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  {t('የትምህርት ዘመን (በኢትዮጵያ ዘመን አቆጣጠር ዓ.ም)', 'Academic Year (Ethiopian Calendar E.C.)')}
                </label>
                <input
                  type="text"
                  placeholder={t('ምሳሌ: 2031 ወይም 2032', 'Example: 2031 or 2032')}
                  value={newYearInput}
                  onChange={(e) => setNewYearInput(e.target.value)}
                  className="w-full p-2.5 border rounded-xl bg-slate-50 border-slate-300 font-mono font-bold focus:ring-2 focus:ring-emerald-700 text-slate-900"
                  required
                />
                <p className="text-[10px] text-slate-500 mt-1">
                  {t('አዲሱ የትምህርት ዘመን በ1ኛ እና 2ኛ ሴሚስተር በሲስተሙ ይመዘገባል', 'The new academic year will be registered for 1st & 2nd Semesters')}
                </p>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAddYearModal(false)}
                  className="px-4 py-2 border rounded-xl hover:bg-slate-100 font-semibold text-slate-700 cursor-pointer"
                >
                  {t('ሰርዝ', 'Cancel')}
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-emerald-800 hover:bg-emerald-900 text-white font-bold rounded-xl shadow-xs cursor-pointer"
                >
                  {t('መዝግብና ወቅታዊ አድርግ', 'Register & Activate')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {/* Send Email Modal for Students & Instructors */}
      {emailModalRecipients && (
        <SendEmailModal
          recipients={emailModalRecipients}
          senderName={adminDisplayName}
          senderRole="ADMIN"
          onClose={() => setEmailModalRecipients(null)}
          showNotify={showNotify || (() => {})}
        />
      )}
    </div>
  );
};
