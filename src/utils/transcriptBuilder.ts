import type { Course, GradeBreakdown, Student } from '../types.ts';
import {
  getCurriculumForStudent,
  loadHistorical2018Courses,
  DIPLOMA_CURRICULUM,
  getDeletedCourseIdsSet
} from '../data/curriculumCourses.ts';
import {
  getCourseAssessmentItems,
  getEffectiveGradeValues,
  is2018CandidateStudent,
  is2018DiplomaEntrant,
  isStudentEnrolledInCourse,
  normalizeCourseAliasId,
  resolveGradeBreakdown
} from './gradeCalculations.ts';
import { formatCourseTitle } from './i18n.tsx';

export interface TranscriptCourseRow {
  id: string;
  code: string;
  nameAm: string;
  nameEn: string;
  credits: number;
  scoreDisplay: string;
  letter: string;
  pointsPerCredit: number;
  gradePoints: number;
  gradePointsDisplay: string;
  hasGrade: boolean;
}

export interface TranscriptSemesterBlock {
  key: string;
  academicYear: string;
  semesterNumber: string;
  studyYearNum: number;
  romanSemester: string;
  headingBilingual: string;
  headingAm: string;
  headingEn: string;
  courses: TranscriptCourseRow[];
  semGradedCredits: number;
  semTotalCredits: number;
  semGradePoints: number;
  sgpa: string;
  hasAnyGrade: boolean;
  cumGradedCredits: number;
  cumGradePoints: number;
  cgpa: string;
}

export interface BuiltStudentTranscript {
  semesters: TranscriptSemesterBlock[];
  totalCredits: number;
  totalGradePoints: number;
  finalCgpa: string;
  isCandidateOrGraduated: boolean;
}

function toRomanSem(sem: string): string {
  if (sem === '1') return 'I';
  if (sem === '2') return 'II';
  if (sem === '3') return 'III';
  if (sem === '4') return 'IV';
  return sem;
}

function getCourseYear(c: Course): string {
  return c.academicYear || (c.schedule && c.schedule.includes('2018') ? '2018' : '2019');
}

function getCourseSem(c: Course): string {
  return c.semester || (c.schedule && c.schedule.includes('2ኛ') ? '2' : '1');
}

function is2018IdOrCourse(c: Course): boolean {
  return (
    getCourseYear(c) === '2018' ||
    c.id.includes('2018') ||
    c.id.startsWith('dip_sem1') ||
    c.id.startsWith('dip_sem2') ||
    c.id.startsWith('dip_2018_sem') ||
    c.id.startsWith('deg_p')
  );
}

export function buildStudentTranscriptData(params: {
  student: Student;
  allCourses: Course[];
  grades: Record<string, GradeBreakdown>;
  currentYear: string;
  currentSemester: string;
}): BuiltStudentTranscript {
  const { student, allCourses, grades } = params;
  const deletedSet = getDeletedCourseIdsSet();
  const historicalCourses = loadHistorical2018Courses().filter((c) => !deletedSet.has(c.id));
  const isDiploma = student.program === 'Diploma';
  const isCandidate = is2018CandidateStudent(student);
  const isDip2018Entrant = is2018DiplomaEntrant(student);
  const isPriorDiplomaDegree =
    student.program === 'Degree' && (student.degreeTrack === '2_YEAR' || Boolean(student.priorDiploma));
  const is2019Entrant =
    student.admissionYear === '2019' ||
    (!isDip2018Entrant && !isCandidate && student.currentStudyYear === 1 && !isPriorDiplomaDegree);

  const termOrder: Array<{ year: string; sem: string }> = [];
  const pushTerm = (year: string, sem: string) => {
    if (!termOrder.some((t) => t.year === year && t.sem === sem)) {
      termOrder.push({ year, sem });
    }
  };

  if (student.studyMode === 'SELECTIVE') {
    const map = new Map<string, Course>();
    allCourses.forEach((c) => {
      if (!deletedSet.has(c.id)) map.set(normalizeCourseAliasId(c.id), c);
    });
    historicalCourses.forEach((c) => {
      const alias = normalizeCourseAliasId(c.id);
      if (!map.has(alias)) map.set(alias, c);
    });
    Array.from(map.values())
      .filter((c) => isStudentEnrolledInCourse(student, c, true))
      .sort((a, b) => `${getCourseYear(a)}_${getCourseSem(a)}`.localeCompare(`${getCourseYear(b)}_${getCourseSem(b)}`))
      .forEach((c) => pushTerm(getCourseYear(c), getCourseSem(c)));
  } else {
    if (isDip2018Entrant) {
      pushTerm('2018', '1');
      pushTerm('2018', '2');
      pushTerm('2019', '1');
      pushTerm('2019', '2');
    } else if (isPriorDiplomaDegree) {
      pushTerm('2018', '1');
      pushTerm('2019', '1');
      pushTerm('2019', '2');
    } else {
      pushTerm('2019', '1');
      pushTerm('2019', '2');
    }

    // Include any additional years/semesters present in live courses matching student's program
    allCourses
      .filter((c) => !deletedSet.has(c.id) && c.program === student.program)
      .forEach((c) => {
        const y = getCourseYear(c);
        const s = getCourseSem(c);
        if (is2019Entrant && y === '2018') return;
        pushTerm(y, s);
      });

    termOrder.sort((a, b) => `${a.year}_${a.sem}`.localeCompare(`${b.year}_${b.sem}`));
  }

  const getCoursesForTerm = (targetYear: string, targetSem: string): Course[] => {
    if (student.studyMode === 'SELECTIVE') {
      const map = new Map<string, Course>();
      allCourses.forEach((c) => {
        if (!deletedSet.has(c.id)) {
          const alias = normalizeCourseAliasId(c.id);
          if (!map.has(alias)) map.set(alias, c);
        }
      });
      historicalCourses.forEach((c) => {
        const alias = normalizeCourseAliasId(c.id);
        if (!map.has(alias)) map.set(alias, c);
      });
      return Array.from(map.values()).filter(
        (c) =>
          isStudentEnrolledInCourse(student, c, true) &&
          getCourseYear(c) === targetYear &&
          getCourseSem(c) === targetSem
      );
    }

    if (targetYear === '2018') {
      if (is2019Entrant) return [];
      if (isDiploma && !isDip2018Entrant) return [];

      const byAlias = new Map<string, Course>();
      const seenNames = new Set<string>();
      const addIfNew = (c: Course) => {
        if (deletedSet.has(c.id)) return;
        const alias = normalizeCourseAliasId(c.id);
        const nm = c.name.trim();
        if (byAlias.has(alias) || seenNames.has(nm)) return;
        byAlias.set(alias, c);
        seenNames.add(nm);
      };

      allCourses
        .filter((c) => !deletedSet.has(c.id) && c.program === student.program && is2018IdOrCourse(c) && getCourseSem(c) === targetSem)
        .forEach(addIfNew);

      if (isDiploma) {
        historicalCourses
          .filter((c) => (!c.program || c.program === 'Diploma') && getCourseSem(c) === targetSem)
          .forEach(addIfNew);
      }

      const fallbackCurriculum = isDiploma ? DIPLOMA_CURRICULUM : getCurriculumForStudent(student);
      const semIdx = targetSem === '2' ? 1 : 0;
      const semCur = fallbackCurriculum[semIdx]?.courses || [];
      semCur.forEach((c) => {
        addIfNew({
          id: c.id,
          code: c.code,
          name: c.name,
          credits: c.credits,
          teacher: c.teacher,
          program: student.program,
          academicYear: '2018',
          semester: targetSem,
          schedule: `2018 ዓ.ም — ${targetSem}ኛ ሴሚስተር`
        });
      });

      return Array.from(byAlias.values());
    }

    // 2019+ terms
    const byAlias = new Map<string, Course>();
    allCourses.forEach((c) => {
      if (deletedSet.has(c.id)) return;
      if (c.program !== student.program) return;
      if (is2018IdOrCourse(c)) return;
      if (getCourseYear(c) !== targetYear || getCourseSem(c) !== targetSem) return;
      const alias = normalizeCourseAliasId(c.id);
      if (!byAlias.has(alias)) byAlias.set(alias, c);
    });
    return Array.from(byAlias.values());
  };

  const baseAdmissionYearNum = Number(student.admissionYear || (isDip2018Entrant || isPriorDiplomaDegree ? '2018' : '2019')) || 2019;

  let cumCredits = 0;
  let cumGradePoints = 0;
  const semesters: TranscriptSemesterBlock[] = [];

  for (const term of termOrder) {
    const termCourses = getCoursesForTerm(term.year, term.sem);
    if (termCourses.length === 0) continue;

    let semGradedCredits = 0;
    let semTotalCredits = 0;
    let semGradePoints = 0;
    let hasAnyGrade = false;

    const rows: TranscriptCourseRow[] = termCourses.map((c, idx) => {
      const bd = resolveGradeBreakdown(grades, student.uid, c.id, term.year, term.sem, student.id);
      const eff = getEffectiveGradeValues(bd, getCourseAssessmentItems(c));
      const credits = Number(c.credits || 3);
      semTotalCredits += credits;

      const enTitle = formatCourseTitle(c.name, 'en');
      const fallbackPrefix = isDiploma ? 'DIP' : 'BTH';
      const code = (c.code && c.code.trim()) || `${fallbackPrefix}-${Number(term.sem) * 100 + idx + 1}`;

      if (eff.hasAny) {
        hasAnyGrade = true;
        const grPo = eff.points * credits;
        semGradedCredits += credits;
        semGradePoints += grPo;
        return {
          id: c.id,
          code,
          nameAm: c.name,
          nameEn: enTitle !== c.name ? enTitle : '',
          credits,
          scoreDisplay: eff.total.toString(),
          letter: eff.letter,
          pointsPerCredit: eff.points,
          gradePoints: grPo,
          gradePointsDisplay: grPo.toFixed(2),
          hasGrade: true
        };
      }

      return {
        id: c.id,
        code,
        nameAm: c.name,
        nameEn: enTitle !== c.name ? enTitle : '',
        credits,
        scoreDisplay: '—',
        letter: '—',
        pointsPerCredit: 0,
        gradePoints: 0,
        gradePointsDisplay: '—',
        hasGrade: false
      };
    });

    // Skip non-first future semesters that have 0 entered grades AND are strictly after 2019 Sem 1 unless grades exist
    if (!hasAnyGrade && Number(term.year) >= 2019 && term.sem === '2' && semesters.length > 0 && !isDip2018Entrant) {
      // Still allow if courses were explicitly added and user wants to see active semester?
      // Actually showing Term 2 only if grades exist OR it's an administered term with grades keeps unfinished terms clean.
      // Wait: if someone hasn't entered 2019 Sem 2 grades yet, keeping only administered/graded terms prevents empty '—' tables!
      continue;
    }

    const sgpa = semGradedCredits > 0 ? (semGradePoints / semGradedCredits).toFixed(2) : '—';
    cumCredits += semGradedCredits;
    cumGradePoints += semGradePoints;
    const cgpa = cumCredits > 0 ? (cumGradePoints / cumCredits).toFixed(2) : '—';

    const yearNum = Math.max(1, (Number(term.year) || baseAdmissionYearNum) - baseAdmissionYearNum + 1);
    const romanSem = toRomanSem(term.sem);
    const headingAm = `${term.year} ዓ.ም · ${yearNum}ኛ ዓመት ${term.sem}ኛ ሴሚስተር`;
    const headingEn = `${term.year} E.C. Year ${yearNum} Semester ${romanSem}`;

    semesters.push({
      key: `${term.year}_${term.sem}`,
      academicYear: term.year,
      semesterNumber: term.sem,
      studyYearNum: yearNum,
      romanSemester: romanSem,
      headingBilingual: `${headingAm} / ${headingEn}`,
      headingAm,
      headingEn,
      courses: rows,
      semGradedCredits,
      semTotalCredits,
      semGradePoints,
      sgpa,
      hasAnyGrade,
      cumGradedCredits: cumCredits,
      cumGradePoints,
      cgpa
    });
  }

  return {
    semesters,
    totalCredits: cumCredits,
    totalGradePoints: cumGradePoints,
    finalCgpa: cumCredits > 0 ? (cumGradePoints / cumCredits).toFixed(2) : '0.00',
    isCandidateOrGraduated: isCandidate || student.graduationStatus === 'GRADUATED'
  };
}
