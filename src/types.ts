export type UserRole = 'ADMIN' | 'DEAN' | 'REGISTRAR' | 'TEACHER' | 'STUDENT';

export interface CurrentUser {
  role: UserRole;
  id: string; // username, teacher name, or student id
  uid?: string; // unique student uid if student
  name: string;
  program?: ProgramType;
  email?: string; // user email (entered or Google-verified)
}

export type ProgramType = 'Degree' | 'Diploma';

export type DegreeTrackType = '2_YEAR' | '3_YEAR'; // 2_YEAR = ቅድመ-ዲፕሎማ ላላቸው (4 ሴሚስተር), 3_YEAR = መደበኛ (5-6 ሴሚስተር)

export type GraduationStatus = 'ACTIVE' | 'CANDIDATE' | 'GRADUATED' | 'DROPPED_OUT';

export type StudentStudyMode = 'REGULAR' | 'SELECTIVE';

export interface Student {
  uid: string; // Unique identifier (e.g. 'dip_201901', 'deg_201901')
  id: string;  // Official Student ID prefixed by program (e.g. 'dep201901', 'deg201901')
  name: string;
  nameEn?: string; // English full name
  gender: 'ወንድ' | 'ሴት';
  program: ProgramType;
  phone?: string;
  email?: string;
  photoUrl?: string;
  admissionYear?: string; // የገቡበት የትምህርት ዘመን (እንደ ኢትዮጵያ ዘመን አቆጣጠር - ምሳሌ: 2018, 2019 ዓ.ም)
  currentStudyYear?: number; // 1 = 1ኛ ዓመት, 2 = 2ኛ ዓመት, 3 = 3ኛ ዓመት
  degreeTrack?: DegreeTrackType; // ለድግሪ ተማሪዎች: የ2 ዓመት (ቀድሞ ዲፕሎማ ያላቸው) ወይስ መደበኛ የ3 ዓመት
  priorDiploma?: boolean; // ቀድሞ የመጽሐፍ ቅዱስ ዲፕሎማ አላቸው/የላቸውም
  studyMode?: StudentStudyMode; // 'REGULAR' (መደበኛ) ወይም 'SELECTIVE' (ኮርስ መርጦ የሚወስድ)
  selectedCourseIds?: string[]; // ኮርስ መርጠው ለሚወስዱ ተማሪዎች የተመረጡ ኮርሶች መለያዎች
  graduationStatus?: GraduationStatus; // ACTIVE (በመማር ላይ), CANDIDATE (ተማራቂ), GRADUATED (የተመረቀ), DROPPED_OUT (ያቋረጠ)
  droppedOutDate?: string; // ትምህርት ያቋረጡበት ቀን / ሴሚስተር ማስታወሻ
  droppedOutReason?: string; // ትምህርት ያቋረጡበት ምክንያት
  graduationYear?: string; // የተመረቁበት የትምህርት ዘመን (ዓ.ም)
  graduationSemester?: string; // የተመረቁበት ሴሚስተር
  graduationDate?: string; // የተማሪ መመረቂያ ቀን
  graduationApprovedBy?: {
    admin?: boolean;     // የዋና አድሚን ይሁንታ
    dean?: boolean;      // የዋና ዲን ይሁንታ
    registrar?: boolean; // የሪጅስተራል ይሁንታ
  };
  graduationRemarks?: string;
}

export interface AssessmentCriterionItem {
  id: string;
  label: string;
  max: number;
}

export interface CourseAssessmentConfig {
  items?: AssessmentCriterionItem[];
  p1Label?: string;
  p1Max?: number;
  p2Label?: string;
  p2Max?: number;
  midLabel?: string;
  midMax?: number;
  finalLabel?: string;
  finalMax?: number;
  attLabel?: string;
  attMax?: number;
}

export interface Course {
  id: string;
  program: ProgramType;
  name: string;
  teacher: string;
  schedule: string; // e.g. "መስከረም 11 – 25/2019"
  credits: number;
  code?: string; // e.g. "DIP-101", "BTH-201"
  academicYear?: string; // e.g. "2018", "2019"
  semester?: string; // e.g. "1", "2"
  startDate?: string; // ISO YYYY-MM-DD session start date
  endDate?: string; // ISO YYYY-MM-DD session end date
  classStartTime?: string; // HH:mm (24h, e.g. "08:30")
  classEndTime?: string; // HH:mm (24h, e.g. "10:30")
  classDays?: string[]; // e.g. ['MON', 'WED']
  oneWeekReminderSentAt?: string; // ISO timestamp when 1-week reminder email was sent
  oneWeekReminderForDate?: string; // ISO YYYY-MM-DD for which 1-week reminder was dispatched
  remarks?: string;
  assessmentConfig?: CourseAssessmentConfig;
}


export interface GradeBreakdown {
  p1: number;           // ክፍል 1 (max 20 default)
  p2: number;           // ክፍል 2 (max 20 default)
  mid: number;          // ሚድ ፈተና (max 30 default)
  final: number;        // ፋይናል (max 20 default)
  att: number;          // ተሳትፎ (max 10 default)
  scores?: Record<string, number>; // dynamic criteria scores by criterion ID
  customTotal?: number; // ድምር (100%) - መምህራን በቀጥታ ኤዲት የሚያደርጉት
  customLetter?: string;// ፊደል ደረጃ - መምህራን በቀጥታ የሚመርጡት/የሚያርሙት
  customDesc?: string;  // ትርጉም - መምህራን በቀጥታ ኤዲት የሚያደርጉት
}

export interface GradeDetail {
  score: number;
  letter: string;
  points: number;
  desc: string;
}

export interface GradingScaleItem {
  min: number;
  max: number;
  letter: string;
  points: number;
  desc: string;
}

export interface SystemNotification {
  id: string;
  text: string;
  type: 'success' | 'error' | 'warning' | 'info';
}

export interface OfficialSignaturesConfig {
  showStamp: boolean;
  stampImage?: string; // custom stamp base64 or URL
  useChurchLogoAsStamp?: boolean; // toggle to use official church logo as seal
  
  showDeanSignature: boolean;
  deanSignatureImage?: string; // signature base64
  deanName?: string;
  deanNameEn?: string;
  deanTitle?: string;

  showRegistrarSignature: boolean;
  registrarSignatureImage?: string; // signature base64
  registrarName?: string;
  registrarTitle?: string;

  showPrincipalSignature?: boolean;
  principalSignatureImage?: string; // signature base64
  principalName?: string;
  principalNameEn?: string;
  principalTitle?: string;
}

export interface SemesterReleaseConfig {
  '2018_1': boolean;
  '2018_2': boolean;
  '2019_1': boolean;
  '2019_2': boolean;
  cumulative: boolean;
  all: boolean;
  [key: string]: boolean;
}

export type FailedLoginReason =
  | 'WRONG_PASSKEY'
  | 'WRONG_PASSWORD'
  | 'INVALID_STUDENT_ID'
  | 'LOCKED_ACCOUNT'
  | 'SYSTEM_LOCKED'
  | 'BLOCKED_BROWSER_ATTEMPT'
  | 'BRUTE_FORCE_ATTEMPT'
  | 'SUSPICIOUS_ACTIVITY';

export interface FailedLoginAlert {
  id: string;
  role: UserRole;
  attemptedTarget: string;
  reason: FailedLoginReason;
  maskedKey: string;
  timestampIso: string;
  timestampMs: number;
  read: boolean;
  deviceInfo?: string;
  browserId?: string;
  browserName?: string;
  locationLabel?: string;
  email?: string;
  severity?: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  emailNotified?: boolean;
  emailDispatchStatus?: 'SENT' | 'PENDING_CONFIG' | 'FAILED';
  emailTarget?: string;
  smsNotified?: boolean;
  smsDispatchStatus?: 'SENT' | 'PENDING_CONFIG' | 'FAILED';
  smsTarget?: string;
  telegramNotified?: boolean;
  telegramDispatchStatus?: 'SENT' | 'PENDING_CONFIG' | 'FAILED';
  telegramTarget?: string;
}

export interface BlockedBrowserRecord {
  browserId: string;
  blocked: boolean;
  reason: string;
  attemptedRole?: UserRole;
  attemptedTarget?: string;
  deviceInfo?: string;
  blockedAtIso: string;
  blockedAtMs: number;
  blockedBy: string;
}

export interface ActiveSessionRecord {
  sessionId: string;
  role: UserRole;
  userId: string;
  userName: string;
  program?: ProgramType;
  email?: string;
  browserId: string;
  browserName: string;
  osName?: string;
  deviceType?: 'Mobile' | 'Tablet' | 'Desktop';
  deviceInfo: string;
  locationLabel: string;
  countryCode?: string;
  timezone?: string;
  ipMasked?: string;
  active: boolean;
  loginAtIso: string;
  loginAtMs: number;
  lastSeenIso: string;
  lastSeenMs: number;
}

export type TeacherDocumentType = 'DEGREE' | 'DIPLOMA' | 'TRANSCRIPT' | 'CERTIFICATE' | 'CV' | 'OTHER';

export type TeacherDocumentMime = 'application/pdf' | 'image/jpeg' | 'image/png' | 'image/webp';

export interface TeacherDocument {
  id: string;
  title: string;
  docType: TeacherDocumentType;
  fileName: string;
  mimeType: TeacherDocumentMime;
  sizeBytes: number;
  dataUrl: string;
  uploadedAtIso: string;
}

export interface TeacherProfile {
  id: string;
  teacherName: string;
  email?: string;
  phone?: string;
  photoUrl?: string;
  graduatedSchool: string;
  qualification?: string;
  fieldOfStudy?: string;
  graduationYear?: string;
  bio?: string;
  documents: TeacherDocument[];
  updatedAtIso: string;
  updatedAtMs: number;
}

export const DEFAULT_DEGREE_SEMESTER_FEE = 4000;
export const DEFAULT_DIPLOMA_SEMESTER_FEE = 2500;

export function getDefaultSemesterFee(program: ProgramType): number {
  return program === 'Degree' ? DEFAULT_DEGREE_SEMESTER_FEE : DEFAULT_DIPLOMA_SEMESTER_FEE;
}

export type StudentFeeStatus = 'PAID' | 'PARTIAL' | 'UNPAID';

export type PaymentMethodType = 'CASH' | 'BANK_TRANSFER' | 'TELEBIRR' | 'CBE_BIRR' | 'OTHER';

export interface StudentFeePayment {
  id: string;
  studentUid: string;
  studentId: string;
  studentName: string;
  program: ProgramType;
  academicYear: string;
  semester: string;
  expectedFee: number;
  amountPaid: number;
  status: StudentFeeStatus;
  paymentDate?: string;
  paymentMethod?: PaymentMethodType;
  receiptNumber?: string;
  notes?: string;
  recordedBy: string;
  updatedAtIso: string;
  updatedAtMs: number;
}

export type LedgerEntryType = 'INCOME' | 'EXPENSE';

export type LedgerCategory =
  | 'TUITION'
  | 'DONATION'
  | 'OFFERING'
  | 'BOOK_SALES'
  | 'OTHER_INCOME'
  | 'INSTRUCTOR_ALLOWANCE'
  | 'UTILITIES_RENT'
  | 'TEACHING_MATERIALS'
  | 'MAINTENANCE'
  | 'STUDENT_SUPPORT'
  | 'OTHER_EXPENSE';

export interface FinancialLedgerEntry {
  id: string;
  type: LedgerEntryType;
  category: LedgerCategory;
  title: string;
  amount: number;
  date: string;
  academicYear: string;
  semester: string;
  paymentMethod?: PaymentMethodType;
  referenceNo?: string;
  partyName?: string;
  notes?: string;
  recordedBy: string;
  recordedByRole: 'ADMIN' | 'DEAN';
  createdAtIso: string;
  createdAtMs: number;
  updatedAtIso: string;
  updatedAtMs: number;
}

export type AnnouncementCategory = 'REGISTRATION' | 'TUITION_PAYMENT' | 'CLASS_START' | 'GENERAL';

export type AnnouncementTargetProgram = 'ALL' | 'Degree' | 'Diploma';

export type AnnouncementAudience = 'STUDENTS' | 'TEACHERS' | 'BOTH';

export interface SchoolAnnouncement {
  id: string;
  category: AnnouncementCategory;
  targetProgram: AnnouncementTargetProgram;
  targetAudience?: AnnouncementAudience;
  academicYear: string;
  semester: string;
  title: string;
  message: string;
  dateRangeLabel?: string;
  pinned: boolean;
  active: boolean;
  emailBroadcastCount?: number;
  publishedBy: string;
  publishedByRole: 'ADMIN' | 'DEAN';
  createdAtIso: string;
  createdAtMs: number;
  updatedAtIso: string;
  updatedAtMs: number;
}

export type ExamQuestionType = 'MCQ' | 'TRUE_FALSE' | 'MATCHING' | 'SHORT_ANSWER';
export type ExamTargetAudienceMode = 'ALL' | 'SELECTED' | 'SINGLE';

export interface ExamQuestionPublic {
  id: string;
  type: ExamQuestionType;
  prompt: string;
  options?: string[];
  matchPrompts?: string[];
  matchChoices?: string[];
  points: number;
}

export interface ExamQuestionAnswerKeyEntry {
  correctOptionIndex?: number;
  correctBoolean?: boolean;
  correctMatchIndices?: number[];
  acceptedAnswers?: string[];
  explanation?: string;
}

export interface CourseExam {
  id: string;
  courseId: string;
  courseName: string;
  program: ProgramType;
  academicYear: string;
  semester: string;
  teacherName: string;
  title: string;
  instructions?: string;
  targetAudienceMode?: ExamTargetAudienceMode;
  targetStudentUids?: string[];
  targetCriterionId: string;
  targetCriterionLabel: string;
  targetCriterionMax: number;
  timeLimitMinutes: number;
  published: boolean;
  showScoreAfterSubmit: boolean;
  allowRetake: boolean;
  totalPoints: number;
  questions: ExamQuestionPublic[];
  createdAtIso: string;
  createdAtMs: number;
  updatedAtIso: string;
  updatedAtMs: number;
}

export interface CourseExamAnswerKey {
  id: string;
  examId: string;
  courseId: string;
  teacherName: string;
  answers: Record<string, ExamQuestionAnswerKeyEntry>;
  updatedAtIso: string;
  updatedAtMs: number;
}

export interface StudentSubmittedAnswer {
  questionId: string;
  selectedOptionIndex?: number;
  selectedBoolean?: boolean;
  matchingIndices?: number[];
  textAnswer?: string;
}

export interface GradedQuestionResult {
  questionId: string;
  prompt: string;
  type: ExamQuestionType;
  maxPoints: number;
  earnedPoints: number;
  isCorrect: boolean;
  studentAnswerDisplay: string;
  correctAnswerDisplay?: string;
  explanation?: string;
}

export interface ExamSubmission {
  id: string;
  examId: string;
  courseId: string;
  courseName: string;
  academicYear: string;
  semester: string;
  studentUid: string;
  studentId: string;
  studentName: string;
  program: ProgramType;
  targetCriterionId: string;
  targetCriterionLabel: string;
  targetCriterionMax: number;
  earnedPoints: number;
  totalPoints: number;
  percentage: number;
  scaledScore: number;
  answers: Record<string, StudentSubmittedAnswer>;
  gradedItems: GradedQuestionResult[];
  durationSeconds?: number;
  submittedAtIso: string;
  submittedAtMs: number;
}

export type LibraryCategoryId =
  | 'BIBLICAL_TEXTS'
  | 'OLD_TESTAMENT'
  | 'NEW_TESTAMENT'
  | 'HERMENEUTICS'
  | 'COMMENTARIES_REFERENCE'
  | 'SYSTEMATIC_THEOLOGY'
  | 'BIBLICAL_LANGUAGES'
  | 'CHURCH_HISTORY'
  | 'PASTORAL_HOMILETICS'
  | 'MISSIONS_EVANGELISM'
  | 'CHRISTIAN_ED_LEADERSHIP'
  | 'APOLOGETICS_ETHICS'
  | 'DEVOTIONAL_GENERAL';

export type LibraryBookFormat =
  | 'HARDCOVER'
  | 'PAPERBACK'
  | 'REFERENCE_ONLY'
  | 'DIGITAL_PDF'
  | 'AUDIO';

export type LibraryBookCondition = 'NEW' | 'GOOD' | 'FAIR' | 'NEEDS_REPAIR';

export type LibraryBookStatus =
  | 'AVAILABLE'
  | 'CHECKED_OUT'
  | 'REFERENCE_ONLY'
  | 'RESERVED'
  | 'ARCHIVED';

export type LibraryBookLanguage = 'am' | 'en' | 'gz' | 'el' | 'he' | 'multi';

export interface LibraryBook {
  id: string;
  accessionNo: string;
  callNumber: string;
  deweyCode?: string;
  lcClass?: string;
  category: LibraryCategoryId;
  title: string;
  titleEn?: string;
  subtitle?: string;
  author: string;
  coAuthors?: string;
  publisher?: string;
  publicationYear?: string;
  edition?: string;
  isbn?: string;
  language: LibraryBookLanguage;
  pages?: number;
  format: LibraryBookFormat;
  shelfLocation: string;
  totalCopies: number;
  availableCopies: number;
  status: LibraryBookStatus;
  condition?: LibraryBookCondition;
  subjects?: string[];
  description?: string;
  resourceUrl?: string;
  donorOrSource?: string;
  acquiredDate?: string;
  courseTags?: string;
  addedBy: string;
  createdAtIso: string;
  createdAtMs: number;
  updatedAtIso: string;
  updatedAtMs: number;
}

export type LibraryLoanBorrowerType = 'STUDENT' | 'TEACHER' | 'STAFF';

export type LibraryLoanStatus = 'BORROWED' | 'RETURNED' | 'OVERDUE';

export interface LibraryLoan {
  id: string;
  bookId: string;
  accessionNo: string;
  callNumber: string;
  bookTitle: string;
  borrowerType: LibraryLoanBorrowerType;
  borrowerId: string;
  borrowerCode?: string;
  borrowerName: string;
  program?: ProgramType;
  borrowerPhone?: string;
  borrowedAtDate: string;
  dueDate: string;
  returnedAtDate?: string;
  status: LibraryLoanStatus;
  notes?: string;
  issuedBy: string;
  returnedTo?: string;
  createdAtIso: string;
  createdAtMs: number;
  updatedAtIso: string;
  updatedAtMs: number;
}
