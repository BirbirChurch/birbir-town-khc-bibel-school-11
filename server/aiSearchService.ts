import { GoogleGenAI, ThinkingLevel } from '@google/genai';
import type {
  Course,
  GradeBreakdown,
  SchoolAnnouncement,
  Student,
  StudentFeePayment
} from '../src/types.ts';
import { getDefaultSemesterFee } from '../src/types.ts';
import {
  getCourseAssessmentItems,
  getEffectiveGradeValues,
  getStudentPerformanceStats,
  isStudentEnrolledInCourse,
  rankStudentsByPerformance,
  resolveGradeBreakdown
} from '../src/utils/gradeCalculations.ts';
import {
  normalizeAmharicForComparison,
  normalizeEnglishNamePhonetic,
  stripProgramPrefixFromId,
  transliterateAmharicNameToEnglish
} from '../src/utils/studentIdentity.ts';
import { buildDualCalendarSnapshot, getCourseScheduleStatus } from '../src/utils/ethiopianCalendar.ts';
import {
  loadAdminExtraSnapshot,
  loadSystemDataSnapshot,
  type AdminExtraSnapshot,
  type SystemDataSnapshot
} from './telegramStudentBot.ts';

export type PortalAiRole = 'ADMIN' | 'DEAN';

export interface PortalAiHistoryTurn {
  role: 'user' | 'model';
  text: string;
}

export interface PortalAiLocalHint {
  currentYear?: string;
  currentSemester?: string;
  gradePublished?: boolean;
  studentCount?: number;
  courseCount?: number;
}

export interface PortalAiSearchRequest {
  query: string;
  role: PortalAiRole;
  lang?: 'am' | 'en';
  includeWebGrounding?: boolean;
  history?: PortalAiHistoryTurn[];
  localSnapshotHint?: PortalAiLocalHint;
}

export interface PortalAiGroundingSource {
  title: string;
  uri: string;
}

export interface PortalAiMatchedStudent {
  uid: string;
  id: string;
  name: string;
  nameEn?: string;
  program: 'Degree' | 'Diploma';
  studyMode?: 'REGULAR' | 'SELECTIVE';
  graduationStatus?: string;
  gpaStr: string;
  feeStatusLabel: string;
}

export interface PortalAiMatchedCourse {
  id: string;
  code: string;
  name: string;
  program: 'Degree' | 'Diploma';
  teacher: string;
  academicYear: string;
  semester: string;
  schedule: string;
}

export interface PortalAiMatchedTeacher {
  name: string;
  courseCount: number;
  qualification?: string;
}

export interface PortalAiSearchResponse {
  ok: boolean;
  statusCode: number;
  model: string;
  answer?: string;
  webGroundingUsed?: boolean;
  sources?: PortalAiGroundingSource[];
  matchedRecords?: {
    students: PortalAiMatchedStudent[];
    courses: PortalAiMatchedCourse[];
    teachers: PortalAiMatchedTeacher[];
  };
  contextSummary?: {
    studentsTotal: number;
    coursesTotal: number;
    teachersTotal: number;
    currentYear: string;
    currentSemester: string;
    loadedAtIso: string;
  };
  error?: string;
}

export const AI_SEARCH_MODEL = 'gemini-4-hydrogen';

const PLACEHOLDER_API_KEYS = new Set([
  'MY_GEMINI_API_KEY',
  'YOUR_GEMINI_API_KEY',
  'GEMINI_API_KEY',
  'placeholder',
  'changeme'
]);

export function resolveServerGeminiApiKey(): string | null {
  const raw = String(process.env.GEMINI_API_KEY || '').trim();
  if (!raw || PLACEHOLDER_API_KEYS.has(raw) || PLACEHOLDER_API_KEYS.has(raw.toUpperCase())) {
    return null;
  }
  return raw;
}

const QUERY_STOP_WORDS = new Set([
  'the', 'and', 'for', 'are', 'with', 'from', 'that', 'this', 'what', 'who', 'whom', 'which',
  'when', 'where', 'how', 'many', 'much', 'all', 'any', 'list', 'show', 'give', 'tell', 'about',
  'student', 'students', 'course', 'courses', 'teacher', 'teachers', 'instructor', 'instructors',
  'grade', 'grades', 'gpa', 'fee', 'fees', 'tuition', 'system', 'school', 'today', 'status',
  'ስንት', 'እነማን', 'ማን', 'ምን', 'የት', 'የትኛው', 'የትኞቹ', 'እንዴት', 'መቼ', 'ለምን', 'ውስጥ',
  'በሲስተሙ', 'ሲስተሙ', 'ስለ', 'ናቸው', 'ነው', 'አሉ', 'አለ', 'ሁሉም', 'ሁሉንም', 'ዝርዝር', 'ዘርዝር',
  'አሳየኝ', 'ንገረኝ', 'ስጠኝ', 'ተማሪ', 'ተማሪዎች', 'ተማሪዎችን', 'ኮርስ', 'ኮርሶች', 'መምህር', 'መምህራን',
  'ውጤት', 'ውጤቶች', 'ክፍያ', 'ደህንነት', 'ዛሬ', 'ያለው', 'መረጃ', 'ተጓዳኝ', 'ሌሎችም'
]);

function tokenizeQuery(rawQuery: string): string[] {
  const cleaned = String(rawQuery || '')
    .replace(/[?!.,;:"'()[\]{}<>/\\|+*@#%^&~`።፣፤፥]/g, ' ')
    .trim();
  const tokens = cleaned
    .split(/\s+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2 && !QUERY_STOP_WORDS.has(t.toLowerCase()));
  return Array.from(new Set(tokens)).slice(0, 14);
}

function scoreTextMatch(haystackRaw: string, queryNormAm: string, queryNormEn: string, tokens: string[]): number {
  if (!haystackRaw) return 0;
  const hayAm = normalizeAmharicForComparison(haystackRaw);
  const hayEn = normalizeEnglishNamePhonetic(transliterateAmharicNameToEnglish(haystackRaw));
  const hayLower = haystackRaw.toLowerCase();

  let score = 0;
  if (queryNormAm && hayAm.includes(queryNormAm)) score += 12;
  if (queryNormEn && hayEn.includes(queryNormEn)) score += 10;

  for (const tok of tokens) {
    const tokLower = tok.toLowerCase();
    const tokAm = normalizeAmharicForComparison(tok);
    const tokEn = normalizeEnglishNamePhonetic(transliterateAmharicNameToEnglish(tok));
    if (tokLower.length >= 3 && hayLower.includes(tokLower)) score += 4;
    else if (tokAm.length >= 2 && hayAm.includes(tokAm)) score += 4;
    else if (tokEn.length >= 3 && hayEn.includes(tokEn)) score += 3;
  }
  return score;
}

function computeStudentFeeSummary(
  student: Student,
  feePayments: StudentFeePayment[],
  year: string,
  sem: string
): { expected: number; paid: number; remaining: number; label: string } {
  const rec = feePayments.find(
    (p) =>
      p.studentUid === student.uid &&
      String(p.academicYear || '') === String(year || '') &&
      String(p.semester || '') === String(sem || '')
  );
  const expected = rec ? Number(rec.expectedFee || 0) : getDefaultSemesterFee(student.program);
  const paid = rec ? Number(rec.amountPaid || 0) : 0;
  const remaining = Math.max(0, expected - paid);
  const status = rec?.status || (paid >= expected && expected > 0 ? 'PAID' : paid > 0 ? 'PARTIAL' : 'UNPAID');
  const label =
    status === 'PAID'
      ? `Paid (${paid.toLocaleString()} ETB)`
      : status === 'PARTIAL'
      ? `Partial (${paid.toLocaleString()}/${expected.toLocaleString()} ETB, Bal: ${remaining.toLocaleString()})`
      : `Unpaid (0/${expected.toLocaleString()} ETB)`;
  return { expected, paid, remaining, label };
}

function formatMoney(num: number): string {
  return Math.round(Number(num) || 0).toLocaleString('en-US');
}

export interface BuiltPortalContext {
  contextText: string;
  matchedRecords: {
    students: PortalAiMatchedStudent[];
    courses: PortalAiMatchedCourse[];
    teachers: PortalAiMatchedTeacher[];
  };
  summary: {
    studentsTotal: number;
    coursesTotal: number;
    teachersTotal: number;
    currentYear: string;
    currentSemester: string;
    loadedAtIso: string;
  };
}

export function buildPortalAiContext(params: {
  query: string;
  role: PortalAiRole;
  snapshot: SystemDataSnapshot;
  extra: AdminExtraSnapshot;
  localHint?: PortalAiLocalHint;
}): BuiltPortalContext {
  const { query, role, snapshot, extra, localHint } = params;
  const currentYear = String(localHint?.currentYear || snapshot.meta.currentYear || '2019');
  const currentSemester = String(localHint?.currentSemester || snapshot.meta.currentSemester || '1');
  const semForCalc = currentSemester === 'ALL' ? '1' : currentSemester;

  const calendar = buildDualCalendarSnapshot();
  const tokens = tokenizeQuery(query);
  const queryNormAm = normalizeAmharicForComparison(query);
  const queryNormEn = normalizeEnglishNamePhonetic(transliterateAmharicNameToEnglish(query));

  const students = snapshot.students || [];
  const courses = snapshot.courses || [];
  const grades = snapshot.grades || {};
  const feePayments = snapshot.feePayments || [];
  const announcements = snapshot.announcements || [];
  const teachers = (snapshot.teachers || []).filter((t) => !t.includes('—') && !t.includes('አልተመደበም'));
  const teacherProfiles = snapshot.teacherProfiles || [];
  const ledger = extra.financialLedger || [];
  const courseExams = extra.courseExams || [];
  const examSubmissions = extra.examSubmissions || [];

  // Aggregate student counts
  const regularActive = students.filter(
    (s) => s.graduationStatus !== 'DROPPED_OUT' && s.graduationStatus !== 'GRADUATED' && s.studyMode !== 'SELECTIVE'
  );
  const degreeCount = regularActive.filter((s) => s.program === 'Degree').length;
  const diplomaCount = regularActive.filter((s) => s.program === 'Diploma').length;
  const selectiveCount = students.filter(
    (s) => s.studyMode === 'SELECTIVE' && s.graduationStatus !== 'DROPPED_OUT'
  ).length;
  const dropoutCount = students.filter((s) => s.graduationStatus === 'DROPPED_OUT').length;
  const candidateCount = students.filter((s) => s.graduationStatus === 'CANDIDATE').length;
  const graduatedCount = students.filter((s) => s.graduationStatus === 'GRADUATED').length;

  // Performance rankings for active term
  const degreeRanked = rankStudentsByPerformance(
    students.filter((s) => s.program === 'Degree'),
    courses,
    grades,
    currentYear,
    semForCalc
  ).filter((r) => r.stats.gradedCourseCount > 0);
  const diplomaRanked = rankStudentsByPerformance(
    students.filter((s) => s.program === 'Diploma'),
    courses,
    grades,
    currentYear,
    semForCalc
  ).filter((r) => r.stats.gradedCourseCount > 0);

  // Active term courses and grade fill summary
  const activeCourses = courses.filter(
    (c) =>
      (!c.academicYear || c.academicYear === currentYear) &&
      (currentSemester === 'ALL' || !c.semester || c.semester === currentSemester)
  );
  const courseFillSummaries = activeCourses.map((course) => {
    const enrolled = students.filter((s) => isStudentEnrolledInCourse(s, course));
    const cYear = course.academicYear || currentYear;
    const cSem = course.semester || semForCalc;
    let graded = 0;
    enrolled.forEach((st) => {
      const bd = resolveGradeBreakdown(grades, st.uid, course.id, cYear, cSem, st.id);
      const eff = getEffectiveGradeValues(bd, getCourseAssessmentItems(course));
      if (eff.hasAny) graded += 1;
    });
    const schedStatus = getCourseScheduleStatus(course);
    return {
      course,
      enrolledCount: enrolled.length,
      gradedCount: graded,
      missingCount: Math.max(0, enrolled.length - graded),
      schedStatus: schedStatus?.phase || 'UNSCHEDULED'
    };
  });

  // Fee & Financial summary
  const feeTargetStudents = students.filter((s) => s.graduationStatus !== 'DROPPED_OUT');
  let feeExpectedTotal = 0;
  let feePaidTotal = 0;
  let paidStudents = 0;
  let partialStudents = 0;
  let unpaidStudents = 0;
  feeTargetStudents.forEach((st) => {
    const f = computeStudentFeeSummary(st, feePayments, currentYear, semForCalc);
    feeExpectedTotal += f.expected;
    feePaidTotal += f.paid;
    if (f.paid >= f.expected && f.expected > 0) paidStudents += 1;
    else if (f.paid > 0) partialStudents += 1;
    else unpaidStudents += 1;
  });

  const ledgerIncome = ledger.filter((l) => l.type === 'INCOME').reduce((acc, l) => acc + Number(l.amount || 0), 0);
  const ledgerExpense = ledger.filter((l) => l.type === 'EXPENSE').reduce((acc, l) => acc + Number(l.amount || 0), 0);

  // Match students against query (skip if query has no entity-specific tokens)
  const studentMatchesRaw =
    tokens.length === 0
      ? []
      : students
          .map((s) => {
            const idStripped = stripProgramPrefixFromId(s.id);
            const blob = `${s.name} ${s.nameEn || ''} ${s.id} ${idStripped} ${s.uid} ${s.program} ${s.phone || ''} ${s.email || ''} ${s.admissionYear || ''} ${s.graduationStatus || ''} ${s.studyMode || ''}`;
            let score = scoreTextMatch(blob, queryNormAm, queryNormEn, tokens);
            if (query.toLowerCase().includes(s.id.toLowerCase()) || query.toLowerCase().includes(idStripped.toLowerCase())) {
              score += 20;
            }
            return { student: s, score };
          })
          .filter((m) => m.score >= 4)
          .sort((a, b) => b.score - a.score)
          .slice(0, 16);

  // Match courses against query
  const courseMatchesRaw =
    tokens.length === 0
      ? []
      : courses
          .map((c) => {
            const blob = `${c.name} ${c.code || ''} ${c.id} ${c.teacher} ${c.program} ${c.schedule || ''} ${c.academicYear || ''} ${c.semester || ''}`;
            const score = scoreTextMatch(blob, queryNormAm, queryNormEn, tokens);
            return { course: c, score };
          })
          .filter((m) => m.score >= 4)
          .sort((a, b) => b.score - a.score)
          .slice(0, 14);

  // Match teachers against query
  const teacherMatchesRaw =
    tokens.length === 0
      ? []
      : teachers
          .map((teacherName) => {
            const prof = teacherProfiles.find((p) => p.teacherName === teacherName);
            const assigned = courses.filter((c) => c.teacher === teacherName);
            const blob = `${teacherName} ${prof?.qualification || ''} ${prof?.fieldOfStudy || ''} ${prof?.graduatedSchool || ''} ${prof?.email || ''} ${assigned.map((c) => c.name).join(' ')}`;
            const score = scoreTextMatch(blob, queryNormAm, queryNormEn, tokens);
            return {
              teacherName,
              prof,
              assignedCount: assigned.length,
              assignedCourses: assigned,
              score
            };
          })
          .filter((m) => m.score >= 4)
          .sort((a, b) => b.score - a.score)
          .slice(0, 10);

  const lines: string[] = [];
  lines.push(`=== BIRBIR CITY KALE HEYWET CHURCH BIBLE TRAINING SCHOOL — LIVE SYSTEM CONTEXT ===`);
  lines.push(`Portal Role Viewing Context: ${role}`);
  lines.push(
    `Today Calendar: Ethiopian ${calendar.ethiopian.dateFormattedAm} (${calendar.ethiopian.dateFormattedEn}) | Gregorian ${calendar.gregorian.dateFormattedEn} (${calendar.weekdayEn})`
  );
  lines.push(
    `Active Academic Term: Year ${currentYear} E.C. | Semester ${currentSemester} | Grades Published Globally: ${snapshot.meta.gradePublished ? 'YES' : 'NO'}`
  );
  if (snapshot.meta.semesterRelease) {
    const releaseFlags = Object.entries(snapshot.meta.semesterRelease)
      .map(([k, v]) => `${k}:${v ? 'OPEN' : 'LOCKED'}`)
      .join(', ');
    lines.push(`Semester Release Flags: ${releaseFlags}`);
  }
  lines.push('');

  lines.push(`--- 1. AGGREGATE SCHOOL METRICS ---`);
  lines.push(
    `Students: Total=${students.length} | Active Regular=${regularActive.length} (Degree=${degreeCount}, Diploma=${diplomaCount}) | Selective=${selectiveCount} | Candidates=${candidateCount} | Graduated=${graduatedCount} | DroppedOut=${dropoutCount}`
  );
  lines.push(
    `Courses: Total=${courses.length} | Active Term (${currentYear} Sem ${currentSemester})=${activeCourses.length} | Missing Grades Courses=${courseFillSummaries.filter((c) => c.missingCount > 0).length}`
  );
  lines.push(
    `Instructors: ${teachers.length} active instructors | Teacher Profiles Stored=${teacherProfiles.length} | Announcements Total=${announcements.length} (Active=${announcements.filter((a) => a.active).length})`
  );
  lines.push(
    `Online Exams: ${courseExams.length} exams (${courseExams.filter((e) => e.published).length} published) | Submissions=${examSubmissions.length}`
  );
  lines.push(
    `Tuition (${currentYear} Sem ${semForCalc}): Paid=${paidStudents}, Partial=${partialStudents}, Unpaid=${unpaidStudents} | Collected=${formatMoney(feePaidTotal)} ETB / Expected=${formatMoney(feeExpectedTotal)} ETB (Balance=${formatMoney(Math.max(0, feeExpectedTotal - feePaidTotal))} ETB)`
  );
  lines.push(
    `Financial Ledger: Entries=${ledger.length} | Income=${formatMoney(ledgerIncome)} ETB | Expense=${formatMoney(ledgerExpense)} ETB | Net=${formatMoney(ledgerIncome - ledgerExpense)} ETB`
  );
  lines.push('');

  lines.push(`--- 2. TOP ACADEMIC RANKINGS (${currentYear} Sem ${semForCalc}) ---`);
  lines.push(
    `Top Degree Students: ${
      degreeRanked
        .slice(0, 6)
        .map((r) => `#${r.rank} ${r.student.name} (${r.student.id}) GPA ${r.stats.gpaStr} [A+:${r.stats.aPlusCount}]`)
        .join(' | ') || 'No graded Degree records yet'
    }`
  );
  lines.push(
    `Top Diploma Students: ${
      diplomaRanked
        .slice(0, 6)
        .map((r) => `#${r.rank} ${r.student.name} (${r.student.id}) GPA ${r.stats.gpaStr} [A+:${r.stats.aPlusCount}]`)
        .join(' | ') || 'No graded Diploma records yet'
    }`
  );
  lines.push('');

  // Matched student details with grades
  if (studentMatchesRaw.length > 0) {
    lines.push(`--- 3. QUERY-MATCHED STUDENTS (DETAILED) ---`);
    studentMatchesRaw.forEach((m, idx) => {
      const s = m.student;
      const stats = getStudentPerformanceStats(s, courses, grades, currentYear, semForCalc);
      const fee = computeStudentFeeSummary(s, feePayments, currentYear, semForCalc);
      let line = `[S${idx + 1}] ID:${s.id} | Name:${s.name}${s.nameEn ? ` (${s.nameEn})` : ''} | Prog:${s.program}${s.degreeTrack ? ` (${s.degreeTrack})` : ''} | Mode:${s.studyMode || 'REGULAR'} | YrLevel:${s.currentStudyYear || 1} | Adm:${s.admissionYear || currentYear} | Status:${s.graduationStatus || 'ACTIVE'} | GPA(${currentYear}/S${semForCalc}):${stats.gpaStr} (Graded:${stats.gradedCourseCount}, Avg:${stats.averageScore.toFixed(1)}%) | Fee:${fee.label}`;
      if (s.phone) line += ` | Phone:${s.phone}`;
      if (s.email) line += ` | Email:${s.email}`;
      if (s.graduationStatus === 'DROPPED_OUT' && s.droppedOutReason) line += ` | DropReason:${s.droppedOutReason}`;
      lines.push(line);

      // Include course-by-course grades for top 8 best student matches
      if (idx < 8) {
        const enrolled = courses.filter((c) => isStudentEnrolledInCourse(s, c));
        const courseGradeParts = enrolled.slice(0, 14).map((c) => {
          const bd: GradeBreakdown = resolveGradeBreakdown(
            grades,
            s.uid,
            c.id,
            c.academicYear || currentYear,
            c.semester || semForCalc,
            s.id
          );
          const eff = getEffectiveGradeValues(bd, getCourseAssessmentItems(c));
          return eff.hasAny
            ? `${c.code || c.id} ${c.name}: ${eff.total}% (${eff.letter})`
            : `${c.code || c.id} ${c.name}: Pending`;
        });
        if (courseGradeParts.length > 0) {
          lines.push(`   Grades -> ${courseGradeParts.join(' ; ')}`);
        }
      }
    });
    lines.push('');
  }

  // Matched courses & active course gradebook completion
  lines.push(`--- 4. COURSES & GRADEBOOK COMPLETION (${currentYear} Sem ${currentSemester}) ---`);
  const coursesToShow = courseMatchesRaw.length > 0 ? courseMatchesRaw.map((m) => m.course) : activeCourses;
  coursesToShow.slice(0, 40).forEach((c) => {
    const enrolled = students.filter((s) => isStudentEnrolledInCourse(s, c));
    const cYear = c.academicYear || currentYear;
    const cSem = c.semester || semForCalc;
    let graded = 0;
    enrolled.forEach((st) => {
      const bd = resolveGradeBreakdown(grades, st.uid, c.id, cYear, cSem, st.id);
      if (getEffectiveGradeValues(bd, getCourseAssessmentItems(c)).hasAny) graded += 1;
    });
    lines.push(
      `• ${c.code || c.id} | ${c.name} | ${c.program} | Teacher: ${c.teacher} | Yr:${cYear} Sem:${cSem} | Cr:${c.credits} | Sched:${c.schedule || '-'} | Graded:${graded}/${enrolled.length}`
    );
  });
  lines.push('');

  // Teachers & profiles
  lines.push(`--- 5. INSTRUCTORS & PROFILES ---`);
  const teacherListToPrint =
    teacherMatchesRaw.length > 0
      ? teacherMatchesRaw.map((m) => m.teacherName)
      : teachers.slice(0, 40);
  teacherListToPrint.forEach((tName) => {
    const prof = teacherProfiles.find((p) => p.teacherName === tName);
    const assigned = courses.filter((c) => c.teacher === tName);
    const metaParts = [
      `AssignedCourses:${assigned.length}`,
      prof?.qualification ? `Qual:${prof.qualification}` : '',
      prof?.fieldOfStudy ? `Field:${prof.fieldOfStudy}` : '',
      prof?.graduatedSchool ? `School:${prof.graduatedSchool}` : '',
      prof?.email ? `Email:${prof.email}` : '',
      prof?.phone ? `Phone:${prof.phone}` : ''
    ]
      .filter(Boolean)
      .join(' | ');
    lines.push(`• ${tName} | ${metaParts} | Courses: ${assigned.slice(0, 6).map((c) => c.name).join(', ') || 'None'}`);
  });
  lines.push('');

  // Announcements & Recent Ledger/Exams
  if (announcements.length > 0) {
    lines.push(`--- 6. ANNOUNCEMENTS (Recent 12) ---`);
    announcements
      .slice()
      .sort((a, b) => (b.updatedAtMs || 0) - (a.updatedAtMs || 0))
      .slice(0, 12)
      .forEach((a: SchoolAnnouncement) => {
        lines.push(
          `• [${a.active ? 'ACTIVE' : 'INACTIVE'} | ${a.category} | ${a.targetProgram}/${a.targetAudience || 'BOTH'}] ${a.title}: ${String(a.message || '').slice(0, 180)}`
        );
      });
    lines.push('');
  }

  if (courseExams.length > 0) {
    lines.push(`--- 7. ONLINE EXAMS SUMMARY ---`);
    courseExams.slice(0, 15).forEach((ex) => {
      const subCount = examSubmissions.filter((sub) => sub.examId === ex.id).length;
      lines.push(
        `• ${ex.title} | Course:${ex.courseName} (${ex.program}) | Teacher:${ex.teacherName} | ${ex.published ? 'Published' : 'Draft'} | Questions:${ex.questions.length} | Submissions:${subCount}`
      );
    });
    lines.push('');
  }

  if (ledger.length > 0) {
    lines.push(`--- 8. RECENT FINANCIAL LEDGER (Latest 15) ---`);
    ledger
      .slice()
      .sort((a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0))
      .slice(0, 15)
      .forEach((entry) => {
        lines.push(
          `• ${entry.date} | ${entry.type} | ${entry.category} | ${entry.title} | ${formatMoney(entry.amount)} ETB | ${entry.recordedByRole}`
        );
      });
    lines.push('');
  }

  // Compact full student roster (up to 150) so list/filter questions ("who hasn't paid", "dropouts", "all Degree students") are 100% accurate
  lines.push(`--- 9. COMPACT STUDENT ROSTER INDEX (up to 150) ---`);
  students.slice(0, 150).forEach((s) => {
    const stats = getStudentPerformanceStats(s, courses, grades, currentYear, semForCalc);
    const fee = computeStudentFeeSummary(s, feePayments, currentYear, semForCalc);
    lines.push(
      `${s.id} | ${s.name}${s.nameEn ? `/${s.nameEn}` : ''} | ${s.program} Y${s.currentStudyYear || 1} ${s.studyMode === 'SELECTIVE' ? 'SEL' : 'REG'} | ${s.graduationStatus || 'ACTIVE'} | GPA:${stats.gpaStr} | Fee:${fee.paid}/${fee.expected}`
    );
  });
  lines.push('');

  // Role-gated Super Admin security & system administration section
  // DEAN requests strictly NEVER receive securityAlerts, activeSessions, blockedBrowsers, or systemLocked controls
  if (role === 'ADMIN') {
    const alerts = extra.securityAlerts || [];
    const unreadAlerts = alerts.filter((a) => !a.read);
    const sessions = extra.activeSessions || [];
    const onlineSessions = sessions.filter((s) => s.active);
    const blocked = extra.blockedBrowsers || [];
    const activeBlocked = blocked.filter((b) => b.blocked);

    lines.push(`--- 10. SUPER ADMIN SECURITY, SESSIONS & SYSTEM CONTROLS (ADMIN ONLY) ---`);
    lines.push(
      `System Maintenance Lock: ${snapshot.meta.systemLocked ? 'LOCKED (Maintenance Mode)' : 'OPEN (Live)'} | Auto-Block Threshold: ${snapshot.meta.autoBlockThreshold ?? 0}`
    );
    lines.push(
      `Security Alerts: Total=${alerts.length} | Unread=${unreadAlerts.length} | Blocked Browsers=${activeBlocked.length} | Active Online Sessions=${onlineSessions.length} (Total recorded=${sessions.length})`
    );
    if (alerts.length > 0) {
      lines.push(`Recent Security Alerts (Latest 12 — secrets masked):`);
      alerts
        .slice()
        .sort((a, b) => (b.timestampMs || 0) - (a.timestampMs || 0))
        .slice(0, 12)
        .forEach((al) => {
          lines.push(
            `• [${al.read ? 'READ' : 'UNREAD'} | ${al.severity || 'HIGH'}] ${al.timestampIso} | Role:${al.role} | Target:${al.attemptedTarget} | Reason:${al.reason} | MaskedKey:${al.maskedKey} | Browser:${al.browserName || '-'} | Loc:${al.locationLabel || '-'}`
          );
        });
    }
    if (onlineSessions.length > 0) {
      lines.push(`Active Online Sessions:`);
      onlineSessions.slice(0, 15).forEach((sess) => {
        lines.push(
          `• ${sess.role}: ${sess.userName} (${sess.userId}) | Browser:${sess.browserName} (${sess.deviceType || '-'}) | Loc:${sess.locationLabel} | LastSeen:${sess.lastSeenIso}`
        );
      });
    }
    if (activeBlocked.length > 0) {
      lines.push(`Blocked Browsers:`);
      activeBlocked.slice(0, 12).forEach((b) => {
        lines.push(
          `• BrowserID:${b.browserId.slice(0, 12)}... | Target:${b.attemptedTarget || '-'} | Reason:${b.reason} | Device:${b.deviceInfo || '-'} | BlockedAt:${b.blockedAtIso}`
        );
      });
    }
    lines.push('');
  }

  // Build quick-action matched records for UI buttons
  const matchedStudents: PortalAiMatchedStudent[] = studentMatchesRaw.slice(0, 6).map(({ student: s }) => {
    const stats = getStudentPerformanceStats(s, courses, grades, currentYear, semForCalc);
    const fee = computeStudentFeeSummary(s, feePayments, currentYear, semForCalc);
    return {
      uid: s.uid,
      id: s.id,
      name: s.name,
      nameEn: s.nameEn,
      program: s.program,
      studyMode: s.studyMode,
      graduationStatus: s.graduationStatus || 'ACTIVE',
      gpaStr: stats.gpaStr,
      feeStatusLabel: fee.label
    };
  });

  const matchedCourses: PortalAiMatchedCourse[] = courseMatchesRaw.slice(0, 5).map(({ course: c }) => ({
    id: c.id,
    code: c.code || c.id,
    name: c.name,
    program: c.program,
    teacher: c.teacher,
    academicYear: c.academicYear || currentYear,
    semester: c.semester || semForCalc,
    schedule: c.schedule || ''
  }));

  const matchedTeachers: PortalAiMatchedTeacher[] = teacherMatchesRaw.slice(0, 5).map((m) => ({
    name: m.teacherName,
    courseCount: m.assignedCount,
    qualification: m.prof?.qualification
  }));

  return {
    contextText: lines.join('\n'),
    matchedRecords: {
      students: matchedStudents,
      courses: matchedCourses,
      teachers: matchedTeachers
    },
    summary: {
      studentsTotal: students.length,
      coursesTotal: courses.length,
      teachersTotal: teachers.length,
      currentYear,
      currentSemester,
      loadedAtIso: new Date(snapshot.loadedAtMs).toISOString()
    }
  };
}

export async function runPortalAiSearch(request: PortalAiSearchRequest): Promise<PortalAiSearchResponse> {
  const query = String(request.query || '').trim();
  if (!query) {
    return {
      ok: false,
      statusCode: 400,
      model: AI_SEARCH_MODEL,
      error: 'Search query cannot be empty.'
    };
  }
  if (query.length > 2000) {
    return {
      ok: false,
      statusCode: 400,
      model: AI_SEARCH_MODEL,
      error: 'Search query exceeds maximum length of 2000 characters.'
    };
  }

  const apiKey = resolveServerGeminiApiKey();
  if (!apiKey) {
    return {
      ok: false,
      statusCode: 503,
      model: AI_SEARCH_MODEL,
      error:
        'GEMINI_API_KEY is not configured on the server. Add GEMINI_API_KEY in AI Studio Secrets / environment variables to enable AI Search.'
    };
  }

  const role: PortalAiRole = request.role === 'ADMIN' ? 'ADMIN' : 'DEAN';
  const lang = request.lang === 'en' ? 'en' : 'am';
  const includeWebGrounding = request.includeWebGrounding !== false;

  const [snapshot, extra] = await Promise.all([
    loadSystemDataSnapshot(false),
    loadAdminExtraSnapshot(false)
  ]);

  const built = buildPortalAiContext({
    query,
    role,
    snapshot,
    extra,
    localHint: request.localSnapshotHint
  });

  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } }
  });

  const systemInstruction = [
    `You are the intelligent AI Search & Knowledge Assistant for "የብርብር ከተማ ቃለ ሕይወት መጽሐፍ ቅዱስ ትምህርት ቤት" (Birbir City Kale Heywet Church Bible Training School).`,
    `You are assisting the ${role === 'ADMIN' ? 'Super Admin (ዋና አድሚን)' : 'Academic Dean (ዋና ዲን)'}.`,
    ``,
    `CORE RULES:`,
    `1. Language: Match the user's question language cleanly. If the user writes in Amharic (or default lang=${lang}), reply primarily in clear, professional Amharic (keeping official IDs, GPA numbers, and English course codes intact). If the user writes in English, reply in English.`,
    `2. System Truthfulness: When answering about students, IDs, grades, GPAs, courses, instructors, exams, tuition fees, financial ledger, announcements, or (for ADMIN) security/sessions, ONLY state numbers, names, and records verified inside the LIVE SYSTEM CONTEXT below. Never invent or guess student scores, IDs, or financial figures.`,
    `3. Related External Knowledge ("ሌሎችም ተጓዳኝ ነገሮችን"): You may also answer theological, Bible school curriculum, academic policy, Ethiopian calendar, or educational administration questions using general knowledge and Google Search grounding when enabled. Clearly distinguish between "ከሲስተሙ የተገኘ መረጃ (From School System)" and "ተጓዳኝ / የውጭ መረጃ (Related / External Info)".`,
    `4. Privacy & Security: Never output passwords, PINs, secret passkeys, or API keys. ${role === 'DEAN' ? 'Do not discuss system security alerts, active sessions, or blocked browsers as those belong strictly to Super Admin.' : ''}`,
    `5. Formatting: Use concise, scannable plain formatting (headings, numbered or bulleted items, clear numbers). Do not output raw HTML tags.`
  ]
    .filter(Boolean)
    .join('\n');

  const safeHistory = Array.isArray(request.history)
    ? request.history
        .slice(-6)
        .filter((h) => h && (h.role === 'user' || h.role === 'model') && typeof h.text === 'string' && h.text.trim())
        .map((h) => ({
          role: h.role,
          parts: [{ text: h.text.trim().slice(0, 1500) }]
        }))
    : [];

  const promptWithContext = [
    `LIVE SCHOOL DATABASE SNAPSHOT:`,
    built.contextText,
    ``,
    `USER QUESTION:`,
    query
  ].join('\n');

  const contents = [
    ...safeHistory,
    {
      role: 'user' as const,
      parts: [{ text: promptWithContext }]
    }
  ];

  try {
    let usedGrounding = includeWebGrounding;
    let response;
    try {
      response = await ai.models.generateContent({
        model: AI_SEARCH_MODEL,
        contents,
        config: {
          systemInstruction,
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          ...(includeWebGrounding ? { tools: [{ googleSearch: {} }] } : {})
        }
      });
    } catch (firstErr: unknown) {
      const firstMsg = firstErr instanceof Error ? firstErr.message : String(firstErr || '');
      const isQuotaOrGroundingIssue =
        includeWebGrounding &&
        (/429|RESOURCE_EXHAUSTED|quota|googleSearch|grounding|tool/i.test(firstMsg));
      if (!isQuotaOrGroundingIssue) {
        throw firstErr;
      }
      usedGrounding = false;
      response = await ai.models.generateContent({
        model: AI_SEARCH_MODEL,
        contents,
        config: {
          systemInstruction,
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW }
        }
      });
    }

    const answer = String(response.text || '').trim();
    const rawChunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks || [];
    const seenUris = new Set<string>();
    const sources: PortalAiGroundingSource[] = [];
    for (const chunk of rawChunks) {
      const uri = String(chunk?.web?.uri || '').trim();
      const title = String(chunk?.web?.title || uri || 'Web Source').trim();
      if (uri && !seenUris.has(uri)) {
        seenUris.add(uri);
        sources.push({ title, uri });
      }
    }

    if (!answer) {
      return {
        ok: false,
        statusCode: 502,
        model: AI_SEARCH_MODEL,
        error: 'AI model returned an empty response. Please try rephrasing your search.'
      };
    }

    return {
      ok: true,
      statusCode: 200,
      model: AI_SEARCH_MODEL,
      answer,
      webGroundingUsed: usedGrounding && sources.length > 0,
      sources,
      matchedRecords: built.matchedRecords,
      contextSummary: built.summary
    };
  } catch (err: unknown) {
    const rawMsg = err instanceof Error ? err.message : 'Gemini AI search request failed.';
    let cleanError = rawMsg;
    let statusCode = 502;
    try {
      const parsed = JSON.parse(rawMsg) as { error?: { code?: number; message?: string; status?: string } };
      if (parsed?.error?.message) {
        cleanError = parsed.error.message;
        if (parsed.error.code === 429 || parsed.error.status === 'RESOURCE_EXHAUSTED') {
          statusCode = 429;
          cleanError =
            lang === 'am'
              ? 'የAI የአጠቃቀም ገደብ (Quota/Rate limit) ለጊዜው ተሞልቷል። እባክዎ ትንሽ ቆይተው እንደገና ይሞክሩ።'
              : `AI rate/quota limit reached: ${parsed.error.message}`;
        } else if (parsed.error.code === 401 || parsed.error.code === 403) {
          statusCode = parsed.error.code;
        }
      }
    } catch {
      if (/429|RESOURCE_EXHAUSTED/i.test(rawMsg)) {
        statusCode = 429;
        cleanError =
          lang === 'am'
            ? 'የAI የአጠቃቀም ገደብ (Quota/Rate limit) ለጊዜው ተሞልቷል። እባክዎ ትንሽ ቆይተው እንደገና ይሞክሩ።'
            : 'AI rate or quota limit reached. Please wait a moment and try again.';
      }
    }
    return {
      ok: false,
      statusCode,
      model: AI_SEARCH_MODEL,
      error: cleanError
    };
  }
}
