import type {
  Course,
  CourseExam,
  CourseExamAnswerKey,
  ExamSubmission,
  GradeBreakdown,
  Student,
  StudentSubmittedAnswer
} from '../src/types.ts';
import { PRELOADED_COURSES, PRELOADED_STUDENTS } from '../src/data/initialData.ts';
import { getInitial2018HistoricalCourses } from '../src/data/curriculumCourses.ts';
import {
  isStudentEnrolledInCourse,
  resolveGradeBreakdown
} from '../src/utils/gradeCalculations.ts';
import {
  buildCourseGradeKeysForStudent,
  buildUpdatedGradeBreakdownForExam,
  gradeExamAttempt,
  isStudentTargetedByExam
} from '../src/utils/examGrading.ts';
import { normalizeStudentIdentityRecord } from '../src/utils/studentIdentity.ts';
import { readServerFirebaseConfig } from './firebaseConfig.ts';
import type { FirebaseAppletConfig } from './firebaseConfig.ts';

const PRELOADED_STUDENTS_BY_UID = new Map<string, Student>(PRELOADED_STUDENTS.map((s) => [s.uid, s]));

function readFirebaseConfig(): FirebaseAppletConfig | null {
  return readServerFirebaseConfig();
}

function decodeFirestoreValue(val: unknown): unknown {
  if (!val || typeof val !== 'object') return undefined;
  const v = val as Record<string, unknown>;
  if ('nullValue' in v) return null;
  if ('booleanValue' in v) return Boolean(v.booleanValue);
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return Number(v.doubleValue);
  if ('stringValue' in v) return String(v.stringValue ?? '');
  if ('timestampValue' in v) return String(v.timestampValue ?? '');
  if ('arrayValue' in v) {
    const arr = v.arrayValue as { values?: unknown[] } | undefined;
    return Array.isArray(arr?.values) ? arr.values.map(decodeFirestoreValue) : [];
  }
  if ('mapValue' in v) {
    const map = v.mapValue as { fields?: Record<string, unknown> } | undefined;
    return decodeFirestoreFields(map?.fields);
  }
  return undefined;
}

function decodeFirestoreFields(fields?: Record<string, unknown>): Record<string, unknown> {
  if (!fields || typeof fields !== 'object') return {};
  const out: Record<string, unknown> = {};
  for (const [k, rawVal] of Object.entries(fields)) {
    out[k] = decodeFirestoreValue(rawVal);
  }
  return out;
}

function encodeFirestoreValue(val: unknown): Record<string, unknown> {
  if (val === null || val === undefined) {
    return { nullValue: null };
  }
  if (typeof val === 'boolean') {
    return { booleanValue: val };
  }
  if (typeof val === 'number') {
    if (!Number.isFinite(val)) return { doubleValue: 0 };
    return Number.isInteger(val) ? { integerValue: String(val) } : { doubleValue: val };
  }
  if (typeof val === 'string') {
    return { stringValue: val };
  }
  if (Array.isArray(val)) {
    return {
      arrayValue: {
        values: val.filter((item) => item !== undefined).map((item) => encodeFirestoreValue(item))
      }
    };
  }
  if (typeof val === 'object') {
    const fields: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
      if (v !== undefined) {
        fields[k] = encodeFirestoreValue(v);
      }
    }
    return { mapValue: { fields } };
  }
  return { stringValue: String(val) };
}

function encodeFirestoreDocumentFields(obj: Record<string, unknown>): Record<string, unknown> {
  const fields: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) {
      fields[k] = encodeFirestoreValue(v);
    }
  }
  return fields;
}

async function fetchDocRest(
  cfg: FirebaseAppletConfig,
  collectionName: string,
  docId: string
): Promise<{ ok: boolean; status: number; data: Record<string, unknown> | null; error?: string }> {
  const dbId = cfg.firestoreDatabaseId || '(default)';
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(cfg.projectId)}/databases/${encodeURIComponent(dbId)}/documents/${encodeURIComponent(collectionName)}/${encodeURIComponent(docId)}?key=${encodeURIComponent(cfg.apiKey)}`;
  try {
    const resp = await fetch(url, {
      signal: AbortSignal.timeout(12_000),
      headers: { Accept: 'application/json' }
    });
    if (resp.status === 404) {
      return { ok: true, status: 404, data: null };
    }
    if (!resp.ok) {
      return { ok: false, status: resp.status, data: null, error: `Firestore HTTP ${resp.status}` };
    }
    const json = (await resp.json()) as { fields?: Record<string, unknown> };
    return { ok: true, status: resp.status, data: decodeFirestoreFields(json.fields) };
  } catch (err: unknown) {
    return {
      ok: false,
      status: 0,
      data: null,
      error: err instanceof Error ? err.message : 'Firestore read error'
    };
  }
}

async function patchDocRest(
  cfg: FirebaseAppletConfig,
  collectionName: string,
  docId: string,
  obj: Record<string, unknown>,
  fieldPaths?: string[]
): Promise<{ ok: boolean; status: number; error?: string }> {
  const dbId = cfg.firestoreDatabaseId || '(default)';
  const maskQuery =
    fieldPaths && fieldPaths.length > 0
      ? fieldPaths.map((p) => `updateMask.fieldPaths=${encodeURIComponent(p)}`).join('&') + '&'
      : '';
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(cfg.projectId)}/databases/${encodeURIComponent(dbId)}/documents/${encodeURIComponent(collectionName)}/${encodeURIComponent(docId)}?${maskQuery}key=${encodeURIComponent(cfg.apiKey)}`;
  try {
    const resp = await fetch(url, {
      method: 'PATCH',
      signal: AbortSignal.timeout(12_000),
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ fields: encodeFirestoreDocumentFields(obj) })
    });
    if (!resp.ok) {
      const txt = await resp.text().catch(() => '');
      return { ok: false, status: resp.status, error: `Firestore write HTTP ${resp.status}: ${txt.slice(0, 160)}` };
    }
    return { ok: true, status: resp.status };
  } catch (err: unknown) {
    return {
      ok: false,
      status: 0,
      error: err instanceof Error ? err.message : 'Firestore write error'
    };
  }
}

export interface SubmitExamRequestPayload {
  examId: string;
  studentUid: string;
  studentId?: string;
  answers: Record<string, StudentSubmittedAnswer>;
  durationSeconds?: number;
}

export interface SubmitExamResponsePayload {
  ok: boolean;
  statusCode: number;
  error?: string;
  submission?: ExamSubmission;
  gradeKeys?: string[];
  updatedBreakdown?: GradeBreakdown;
}

export async function processStudentExamSubmission(
  rawBody: Record<string, unknown>
): Promise<SubmitExamResponsePayload> {
  const cfg = readFirebaseConfig();
  if (!cfg) {
    return { ok: false, statusCode: 500, error: 'Firebase configuration is unavailable on server' };
  }

  const examId = String(rawBody.examId || '').trim();
  const studentUid = String(rawBody.studentUid || '').trim();
  const rawStudentId = String(rawBody.studentId || '').trim();

  if (!/^[a-zA-Z0-9_\-]{1,128}$/.test(examId)) {
    return { ok: false, statusCode: 400, error: 'Invalid examId format' };
  }
  if (!studentUid || studentUid.length > 128) {
    return { ok: false, statusCode: 400, error: 'Invalid studentUid' };
  }

  const safeUidPart = studentUid.replace(/[^a-zA-Z0-9_\-]/g, '_').slice(0, 60);
  const submissionId = `${examId}__${safeUidPart}`.slice(0, 128);

  const [examRes, keyRes, existingSubRes, studentsRes, coursesRes, metaRes, gradesRes] =
    await Promise.all([
      fetchDocRest(cfg, 'course_exams', examId),
      fetchDocRest(cfg, 'course_exam_keys', examId),
      fetchDocRest(cfg, 'exam_submissions', submissionId),
      fetchDocRest(cfg, 'system_state', 'students'),
      fetchDocRest(cfg, 'system_state', 'courses'),
      fetchDocRest(cfg, 'system_state', 'meta'),
      fetchDocRest(cfg, 'system_state', 'grades')
    ]);

  if (!examRes.ok || !examRes.data) {
    return { ok: false, statusCode: 404, error: 'Exam not found or not yet synced to cloud' };
  }
  if (!keyRes.ok || !keyRes.data) {
    return { ok: false, statusCode: 404, error: 'Exam answer key not found' };
  }

  const exam = examRes.data as unknown as CourseExam;
  const answerKey = keyRes.data as unknown as CourseExamAnswerKey;

  if (!exam.published) {
    return { ok: false, statusCode: 403, error: 'This exam is not currently published for students' };
  }

  if (existingSubRes.ok && existingSubRes.data && !exam.allowRetake) {
    return {
      ok: false,
      statusCode: 409,
      error: 'You have already submitted this exam and retakes are disabled'
    };
  }

  // Merge student roster
  const studentMap = new Map<string, Student>();
  PRELOADED_STUDENTS.forEach((s) => {
    const norm = normalizeStudentIdentityRecord(s, PRELOADED_STUDENTS_BY_UID);
    studentMap.set(norm.uid, norm);
  });
  const remoteStudents = Array.isArray(studentsRes.data?.list) ? (studentsRes.data?.list as Student[]) : [];
  remoteStudents.forEach((s) => {
    if (s && s.uid) {
      const norm = normalizeStudentIdentityRecord(s, PRELOADED_STUDENTS_BY_UID);
      studentMap.set(norm.uid, norm);
    }
  });
  const student =
    studentMap.get(studentUid) ||
    Array.from(studentMap.values()).find((s) => rawStudentId && s.id === rawStudentId);

  if (!student) {
    return { ok: false, statusCode: 404, error: 'Student profile not found' };
  }

  // Merge course list
  const courseMap = new Map<string, Course>();
  PRELOADED_COURSES.forEach((c) => courseMap.set(c.id, c));
  getInitial2018HistoricalCourses().forEach((c) => {
    if (!courseMap.has(c.id)) courseMap.set(c.id, c);
  });
  const remoteCourses = Array.isArray(coursesRes.data?.list) ? (coursesRes.data?.list as Course[]) : [];
  remoteCourses.forEach((c) => {
    if (c && c.id) courseMap.set(c.id, c);
  });

  const course: Course = courseMap.get(exam.courseId) || {
    id: exam.courseId,
    name: exam.courseName,
    program: exam.program,
    teacher: exam.teacherName,
    schedule: '',
    credits: 2,
    academicYear: exam.academicYear,
    semester: exam.semester
  };

  if (!isStudentEnrolledInCourse(student, course)) {
    return {
      ok: false,
      statusCode: 403,
      error: 'Student is not enrolled in this course'
    };
  }

  if (!isStudentTargetedByExam(student, exam)) {
    return {
      ok: false,
      statusCode: 403,
      error: 'This exam is only assigned to specific students'
    };
  }

  // Sanitize incoming student answers map
  const rawAnswers = (rawBody.answers && typeof rawBody.answers === 'object' ? rawBody.answers : {}) as Record<
    string,
    unknown
  >;
  const sanitizedAnswers: Record<string, StudentSubmittedAnswer> = {};
  for (const q of Array.isArray(exam.questions) ? exam.questions : []) {
    const entry = rawAnswers[q.id];
    if (!entry || typeof entry !== 'object') continue;
    const rec = entry as Record<string, unknown>;
    const cleanAns: StudentSubmittedAnswer = { questionId: q.id };
    if (q.type === 'MCQ' && typeof rec.selectedOptionIndex === 'number' && Number.isInteger(rec.selectedOptionIndex) && rec.selectedOptionIndex >= 0 && rec.selectedOptionIndex < 10) {
      cleanAns.selectedOptionIndex = rec.selectedOptionIndex;
    } else if (q.type === 'TRUE_FALSE' && typeof rec.selectedBoolean === 'boolean') {
      cleanAns.selectedBoolean = rec.selectedBoolean;
    } else if (q.type === 'MATCHING' && Array.isArray(rec.matchingIndices)) {
      const maxPrompts = Math.min(26, Array.isArray(q.matchPrompts) ? q.matchPrompts.length : 26);
      const maxChoices = Array.isArray(q.matchChoices) ? q.matchChoices.length : 26;
      cleanAns.matchingIndices = rec.matchingIndices.slice(0, maxPrompts).map((v) => {
        const idxNum = Number(v);
        return Number.isInteger(idxNum) && idxNum >= 0 && idxNum < maxChoices ? idxNum : -1;
      });
    } else if (q.type === 'SHORT_ANSWER' && typeof rec.textAnswer === 'string') {
      cleanAns.textAnswer = rec.textAnswer.trim().slice(0, 600);
    }
    sanitizedAnswers[q.id] = cleanAns;
  }

  // Auto-grade against isolated instructor answer key
  // Only expose correctAnswerDisplay & explanation in stored submission when showScoreAfterSubmit is true!
  const graded = gradeExamAttempt(exam, answerKey, sanitizedAnswers, Boolean(exam.showScoreAfterSubmit));

  const now = Date.now();
  const durationSecondsRaw = Number(rawBody.durationSeconds);
  const durationSeconds =
    Number.isFinite(durationSecondsRaw) && durationSecondsRaw >= 0 && durationSecondsRaw <= 86400
      ? Math.round(durationSecondsRaw)
      : undefined;

  const submission: ExamSubmission = {
    id: submissionId,
    examId: exam.id,
    courseId: exam.courseId,
    courseName: exam.courseName,
    academicYear: exam.academicYear,
    semester: exam.semester,
    studentUid: student.uid,
    studentId: student.id,
    studentName: student.name,
    program: student.program,
    targetCriterionId: exam.targetCriterionId,
    targetCriterionLabel: exam.targetCriterionLabel,
    targetCriterionMax: exam.targetCriterionMax,
    earnedPoints: graded.earnedPoints,
    totalPoints: graded.totalPoints,
    percentage: graded.percentage,
    scaledScore: graded.scaledScore,
    answers: sanitizedAnswers,
    gradedItems: graded.gradedItems,
    ...(durationSeconds !== undefined ? { durationSeconds } : {}),
    submittedAtIso: new Date(now).toISOString(),
    submittedAtMs: now
  };

  // Persist graded submission to Firestore
  const subWriteRes = await patchDocRest(
    cfg,
    'exam_submissions',
    submissionId,
    submission as unknown as Record<string, unknown>
  );
  if (!subWriteRes.ok) {
    return {
      ok: false,
      statusCode: 500,
      error: subWriteRes.error || 'Failed to save exam submission to Firestore'
    };
  }

  // Auto-fill student's score into system_state/grades
  const metaYear = String(metaRes.data?.currentYear || '2019');
  const metaSem = String(metaRes.data?.currentSemester || '1');
  const targetYear = exam.academicYear || course.academicYear || metaYear;
  const targetSem = exam.semester || course.semester || metaSem;

  const remoteGrades = (
    gradesRes.ok && gradesRes.data && gradesRes.data.data && typeof gradesRes.data.data === 'object'
      ? gradesRes.data.data
      : {}
  ) as Record<string, GradeBreakdown>;

  const existingBreakdown = resolveGradeBreakdown(
    remoteGrades,
    student.uid,
    course.id,
    targetYear,
    targetSem,
    student.id
  );

  const updatedBreakdown = buildUpdatedGradeBreakdownForExam({
    existingBreakdown,
    course,
    targetCriterionId: exam.targetCriterionId,
    scaledScore: graded.scaledScore
  });

  const gradeKeys = buildCourseGradeKeysForStudent(
    student.uid,
    student.id,
    course,
    targetYear,
    targetSem
  );

  // Use fieldPaths mask on data.<key> to avoid clobbering unrelated students/courses
  const patchDataFields: Record<string, GradeBreakdown> = {};
  const fieldPaths: string[] = [];
  for (const gk of gradeKeys) {
    patchDataFields[gk] = updatedBreakdown;
    fieldPaths.push(`data.\`${gk.replace(/`/g, '')}\``);
  }

  let gradeWriteRes = await patchDocRest(
    cfg,
    'system_state',
    'grades',
    { data: patchDataFields },
    fieldPaths
  );

  if (!gradeWriteRes.ok) {
    console.warn('[Exam Auto-Grade] Primary fieldPaths patch failed, attempting safe merged data fallback:', gradeWriteRes.error);
    const mergedData: Record<string, GradeBreakdown> = {
      ...remoteGrades,
      ...patchDataFields
    };
    gradeWriteRes = await patchDocRest(
      cfg,
      'system_state',
      'grades',
      { data: mergedData },
      ['data']
    );
  }

  if (!gradeWriteRes.ok) {
    console.warn('[Exam Auto-Grade] Warning updating system_state/grades:', gradeWriteRes.error);
  }

  return {
    ok: true,
    statusCode: 200,
    submission,
    gradeKeys,
    updatedBreakdown
  };
}
