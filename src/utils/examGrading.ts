import type {
  Course,
  CourseExam,
  CourseExamAnswerKey,
  ExamQuestionAnswerKeyEntry,
  ExamQuestionPublic,
  GradeBreakdown,
  GradedQuestionResult,
  Student,
  StudentSubmittedAnswer
} from '../types.ts';
import {
  getCourseAssessmentItems,
  getCriterionScore,
  getGradeKey
} from './gradeCalculations.ts';
import { normalizeAmharicForComparison } from './studentIdentity.ts';

export function isStudentTargetedByExam(
  student: Pick<Student, 'uid' | 'id'>,
  exam: Pick<CourseExam, 'targetAudienceMode' | 'targetStudentUids'>
): boolean {
  const mode = exam.targetAudienceMode || 'ALL';
  if (mode === 'ALL') return true;
  const targetList = Array.isArray(exam.targetStudentUids) ? exam.targetStudentUids : [];
  if (targetList.length === 0) return false;
  return (
    targetList.includes(student.uid) ||
    (Boolean(student.id) && targetList.includes(student.id))
  );
}

export function normalizeExamAnswerText(raw: string | undefined | null): string {
  if (!raw) return '';
  const strippedPunctuation = String(raw)
    .trim()
    .replace(/[።፣፤፥፧.!?,;:'"`()[\]{}]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!strippedPunctuation) return '';
  return normalizeAmharicForComparison(strippedPunctuation)
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

export function splitAcceptedAnswers(raw: string): string[] {
  return String(raw || '')
    .split(/[\n;|,]+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

export function formatCorrectAnswerDisplay(
  question: ExamQuestionPublic,
  keyEntry: ExamQuestionAnswerKeyEntry | undefined
): string {
  if (!keyEntry) return '—';
  if (question.type === 'MCQ') {
    const idx = keyEntry.correctOptionIndex;
    if (typeof idx === 'number' && Array.isArray(question.options) && question.options[idx] !== undefined) {
      const letter = String.fromCharCode(65 + idx);
      return `${letter}. ${question.options[idx]}`;
    }
    return '—';
  }
  if (question.type === 'TRUE_FALSE') {
    if (keyEntry.correctBoolean === true) return 'እውነት (True)';
    if (keyEntry.correctBoolean === false) return 'ሐሰት (False)';
    return '—';
  }
  if (question.type === 'MATCHING') {
    const prompts = Array.isArray(question.matchPrompts) ? question.matchPrompts : [];
    const choices = Array.isArray(question.matchChoices) ? question.matchChoices : [];
    const indices = Array.isArray(keyEntry.correctMatchIndices) ? keyEntry.correctMatchIndices : [];
    if (prompts.length === 0) return '—';
    return prompts
      .map((p, i) => {
        const cIdx = indices[i];
        const letter =
          typeof cIdx === 'number' && cIdx >= 0 && choices[cIdx] !== undefined
            ? `${String.fromCharCode(65 + cIdx)} (${choices[cIdx]})`
            : '—';
        return `${i + 1}. ${p} → ${letter}`;
      })
      .join(' | ');
  }
  if (question.type === 'SHORT_ANSWER') {
    const list = Array.isArray(keyEntry.acceptedAnswers) ? keyEntry.acceptedAnswers.filter(Boolean) : [];
    return list.length > 0 ? list.join(' / ') : '—';
  }
  return '—';
}

export function formatStudentAnswerDisplay(
  question: ExamQuestionPublic,
  answer: StudentSubmittedAnswer | undefined
): string {
  if (!answer) return 'አልተመለሰም (Not Answered)';
  if (question.type === 'MCQ') {
    const idx = answer.selectedOptionIndex;
    if (typeof idx === 'number' && Array.isArray(question.options) && question.options[idx] !== undefined) {
      const letter = String.fromCharCode(65 + idx);
      return `${letter}. ${question.options[idx]}`;
    }
    return 'አልተመለሰም (Not Answered)';
  }
  if (question.type === 'TRUE_FALSE') {
    if (answer.selectedBoolean === true) return 'እውነት (True)';
    if (answer.selectedBoolean === false) return 'ሐሰት (False)';
    return 'አልተመለሰም (Not Answered)';
  }
  if (question.type === 'MATCHING') {
    const prompts = Array.isArray(question.matchPrompts) ? question.matchPrompts : [];
    const choices = Array.isArray(question.matchChoices) ? question.matchChoices : [];
    const indices = Array.isArray(answer.matchingIndices) ? answer.matchingIndices : [];
    if (prompts.length === 0 || indices.length === 0) return 'አልተመለሰም (Not Answered)';
    return prompts
      .map((p, i) => {
        const cIdx = indices[i];
        const choiceDisplay =
          typeof cIdx === 'number' && cIdx >= 0 && choices[cIdx] !== undefined
            ? `${String.fromCharCode(65 + cIdx)} (${choices[cIdx]})`
            : '—';
        return `${i + 1}. ${p} → ${choiceDisplay}`;
      })
      .join(' | ');
  }
  if (question.type === 'SHORT_ANSWER') {
    const txt = String(answer.textAnswer || '').trim();
    return txt || 'አልተመለሰም (Not Answered)';
  }
  return 'አልተመለሰም (Not Answered)';
}

export interface ExamGradingOutput {
  earnedPoints: number;
  totalPoints: number;
  percentage: number;
  scaledScore: number;
  gradedItems: GradedQuestionResult[];
}

export function gradeExamAttempt(
  exam: CourseExam,
  answerKey: CourseExamAnswerKey,
  submittedAnswers: Record<string, StudentSubmittedAnswer>,
  includeCorrectAnswers: boolean
): ExamGradingOutput {
  const questions = Array.isArray(exam.questions) ? exam.questions : [];
  const keyMap = answerKey?.answers || {};
  const criterionMax = Number(exam.targetCriterionMax) > 0 ? Number(exam.targetCriterionMax) : 100;

  let earnedPoints = 0;
  let totalPoints = 0;
  const gradedItems: GradedQuestionResult[] = [];

  for (const q of questions) {
    const maxPts = Number.isFinite(Number(q.points)) && Number(q.points) > 0 ? Number(q.points) : 1;
    totalPoints += maxPts;

    const studentAns = submittedAnswers ? submittedAnswers[q.id] : undefined;
    const keyEntry = keyMap[q.id];

    let isCorrect = false;
    let itemEarned = 0;

    if (q.type === 'MCQ') {
      isCorrect =
        typeof studentAns?.selectedOptionIndex === 'number' &&
        typeof keyEntry?.correctOptionIndex === 'number' &&
        studentAns.selectedOptionIndex === keyEntry.correctOptionIndex;
      itemEarned = isCorrect ? maxPts : 0;
    } else if (q.type === 'TRUE_FALSE') {
      isCorrect =
        typeof studentAns?.selectedBoolean === 'boolean' &&
        typeof keyEntry?.correctBoolean === 'boolean' &&
        studentAns.selectedBoolean === keyEntry.correctBoolean;
      itemEarned = isCorrect ? maxPts : 0;
    } else if (q.type === 'MATCHING') {
      const prompts = Array.isArray(q.matchPrompts) ? q.matchPrompts : [];
      const correctIndices = Array.isArray(keyEntry?.correctMatchIndices)
        ? keyEntry.correctMatchIndices
        : [];
      const studentIndices = Array.isArray(studentAns?.matchingIndices)
        ? studentAns.matchingIndices
        : [];

      const totalPairs = Math.min(prompts.length, correctIndices.length);
      if (totalPairs > 0) {
        let correctPairs = 0;
        for (let i = 0; i < totalPairs; i++) {
          if (
            typeof studentIndices[i] === 'number' &&
            studentIndices[i] >= 0 &&
            studentIndices[i] === correctIndices[i]
          ) {
            correctPairs++;
          }
        }
        isCorrect = correctPairs === totalPairs;
        itemEarned = Math.round(((correctPairs / totalPairs) * maxPts) * 100) / 100;
      }
    } else if (q.type === 'SHORT_ANSWER') {
      const normalizedStudent = normalizeExamAnswerText(studentAns?.textAnswer);
      const accepted = Array.isArray(keyEntry?.acceptedAnswers) ? keyEntry.acceptedAnswers : [];
      if (normalizedStudent.length > 0 && accepted.length > 0) {
        isCorrect = accepted.some((acc) => {
          const normAcc = normalizeExamAnswerText(acc);
          return normAcc.length > 0 && normAcc === normalizedStudent;
        });
      }
      itemEarned = isCorrect ? maxPts : 0;
    }

    earnedPoints += itemEarned;

    const resultItem: GradedQuestionResult = {
      questionId: q.id,
      prompt: q.prompt,
      type: q.type,
      maxPoints: maxPts,
      earnedPoints: itemEarned,
      isCorrect,
      studentAnswerDisplay: formatStudentAnswerDisplay(q, studentAns)
    };

    if (includeCorrectAnswers) {
      resultItem.correctAnswerDisplay = formatCorrectAnswerDisplay(q, keyEntry);
      if (keyEntry?.explanation) {
        resultItem.explanation = keyEntry.explanation;
      }
    }

    gradedItems.push(resultItem);
  }

  const roundedEarned = Math.round(earnedPoints * 100) / 100;
  const roundedTotal = Math.round(totalPoints * 100) / 100;
  const percentage =
    roundedTotal > 0 ? Math.round((roundedEarned / roundedTotal) * 1000) / 10 : 0;

  const rawScaled = roundedTotal > 0 ? (roundedEarned / roundedTotal) * criterionMax : 0;
  const scaledScore = Math.min(
    criterionMax,
    Math.max(0, Math.round(rawScaled * 10) / 10)
  );

  return {
    earnedPoints: roundedEarned,
    totalPoints: roundedTotal,
    percentage,
    scaledScore,
    gradedItems
  };
}

export function buildUpdatedGradeBreakdownForExam(params: {
  existingBreakdown?: GradeBreakdown;
  course?: Course;
  targetCriterionId: string;
  scaledScore: number;
}): GradeBreakdown {
  const existing = params.existingBreakdown || { p1: 0, p2: 0, mid: 0, final: 0, att: 0 };
  const criteria = getCourseAssessmentItems(params.course);
  const currentScores: Record<string, number> = existing.scores ? { ...existing.scores } : {};

  let targetIdx = -1;
  criteria.forEach((it, idx) => {
    if (currentScores[it.id] === undefined) {
      currentScores[it.id] = getCriterionScore(existing, it.id, idx);
    }
    if (it.id === params.targetCriterionId) {
      targetIdx = idx;
    }
  });

  const matchedCriterion = criteria.find((it) => it.id === params.targetCriterionId);
  const maxAllowed = matchedCriterion ? Math.max(0, Number(matchedCriterion.max) || 100) : 100;
  const cleanScore = Math.min(maxAllowed, Math.max(0, Math.round(params.scaledScore * 10) / 10));

  currentScores[params.targetCriterionId] = cleanScore;

  const next: GradeBreakdown = {
    ...existing,
    scores: currentScores,
    ...(params.targetCriterionId === 'p1' || targetIdx === 0 ? { p1: cleanScore } : {}),
    ...(params.targetCriterionId === 'p2' || targetIdx === 1 ? { p2: cleanScore } : {}),
    ...(params.targetCriterionId === 'mid' || targetIdx === 2 ? { mid: cleanScore } : {}),
    ...(params.targetCriterionId === 'final' || targetIdx === 3 ? { final: cleanScore } : {}),
    ...(params.targetCriterionId === 'att' || targetIdx === 4 ? { att: cleanScore } : {})
  };

  delete next.customTotal;
  return next;
}

export function buildCourseGradeKeysForStudent(
  studentUid: string,
  studentId: string,
  course: Course,
  fallbackYear = '2019',
  fallbackSemester = '1'
): string[] {
  const targetYear = course.academicYear || fallbackYear;
  const targetSem =
    course.semester || (course.schedule && course.schedule.includes('2ኛ') ? '2' : fallbackSemester);

  const keys = [
    getGradeKey(studentUid, course.id, targetYear, targetSem),
    getGradeKey(studentId || studentUid, course.id, targetYear, targetSem),
    `${studentUid}_${course.id}`,
    getGradeKey(studentUid, course.id, fallbackYear, fallbackSemester)
  ];
  return Array.from(new Set(keys.filter(Boolean)));
}
