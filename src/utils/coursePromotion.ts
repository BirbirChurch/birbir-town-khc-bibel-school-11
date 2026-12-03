import { Course, CourseAssessmentConfig, ProgramType } from '../types.ts';

export function resolveCourseAcademicYear(c: Course, fallbackYear = '2019'): string {
  if (c.academicYear && c.academicYear.trim() !== '') return c.academicYear.trim();
  const sched = c.schedule || '';
  const yearMatch = sched.match(/\b(20\d{2})\b/);
  if (yearMatch) return yearMatch[1];
  if (c.id.includes('2018') || c.id.startsWith('dip_sem1') || c.id.startsWith('dip_sem2')) return '2018';
  return fallbackYear;
}

export function resolveCourseSemester(c: Course): string {
  if (c.semester && c.semester.trim() !== '') return c.semester.trim();
  const sched = c.schedule || '';
  if (
    sched.includes('2ኛ') ||
    sched.includes('2nd') ||
    sched.includes('የካቲት') ||
    sched.includes('መጋቢት') ||
    sched.includes('ሚያዝያ') ||
    sched.includes('ግንቦት') ||
    sched.includes('ሰኔ') ||
    sched.includes('ሐምሌ') ||
    c.id.includes('sem2') ||
    c.id.includes('sem4')
  ) {
    return '2';
  }
  return '1';
}

function normalizeCourseTitleKey(name: string): string {
  return (name || '').trim().toLowerCase().replace(/\s+/g, ' ');
}

function cloneAssessmentConfig(config?: CourseAssessmentConfig): CourseAssessmentConfig | undefined {
  if (!config) return undefined;
  return {
    ...config,
    items: Array.isArray(config.items)
      ? config.items.map((item) => ({ ...item }))
      : undefined
  };
}

export interface PromoteCoursesOptions {
  courses: Course[];
  sourceCourseIds: string[];
  targetYear: string;
  targetSemester?: string;
  mode: 'COPY' | 'MOVE';
  keepInstructors?: boolean;
  targetSchedule?: string;
  skipDuplicates?: boolean;
  idSeed?: number;
}

export interface PromoteCoursesResult {
  updatedCourses: Course[];
  promotedCourses: Course[];
  skippedCourseNames: string[];
}

export function promoteCoursesToSemester({
  courses,
  sourceCourseIds,
  targetYear,
  targetSemester = '2',
  mode,
  keepInstructors = true,
  targetSchedule,
  skipDuplicates = true,
  idSeed = Date.now()
}: PromoteCoursesOptions): PromoteCoursesResult {
  const selectedIdSet = new Set(sourceCourseIds);
  const resolvedSchedule =
    (targetSchedule || '').trim() || `${targetYear} ዓ.ም — ${targetSemester}ኛ ሴሚስተር`;

  const existingTargetKeys = new Set<string>();
  courses.forEach((c) => {
    const yr = resolveCourseAcademicYear(c, targetYear);
    const sem = resolveCourseSemester(c);
    if (yr === targetYear && sem === targetSemester) {
      existingTargetKeys.add(`${c.program}::${normalizeCourseTitleKey(c.name)}`);
    }
  });

  const promotedCourses: Course[] = [];
  const skippedCourseNames: string[] = [];

  if (mode === 'MOVE') {
    const updatedCourses = courses.map((c) => {
      if (!selectedIdSet.has(c.id)) return c;
      const currentYr = resolveCourseAcademicYear(c, targetYear);
      const currentSem = resolveCourseSemester(c);
      const key = `${c.program}::${normalizeCourseTitleKey(c.name)}`;

      // If already in the exact target year & semester, just ensure explicit metadata & schedule if requested
      const alreadyInTarget = currentYr === targetYear && currentSem === targetSemester;
      if (!alreadyInTarget && skipDuplicates && existingTargetKeys.has(key)) {
        skippedCourseNames.push(c.name);
        return c;
      }
      existingTargetKeys.add(key);

      const moved: Course = {
        ...c,
        academicYear: targetYear,
        semester: targetSemester,
        schedule: resolvedSchedule,
        teacher: keepInstructors ? c.teacher : 'አልተመደበም (—)'
      };
      promotedCourses.push(moved);
      return moved;
    });

    return { updatedCourses, promotedCourses, skippedCourseNames };
  }

  // COPY mode: keep all source courses intact and append clean target semester copies
  const newCopies: Course[] = [];
  courses.forEach((c, idx) => {
    if (!selectedIdSet.has(c.id)) return;
    const key = `${c.program}::${normalizeCourseTitleKey(c.name)}`;
    if (skipDuplicates && existingTargetKeys.has(key)) {
      skippedCourseNames.push(c.name);
      return;
    }
    existingTargetKeys.add(key);

    const newCourse: Course = {
      id: `c_sem${targetSemester}_${idSeed}_${idx}_${newCopies.length + 1}`,
      program: c.program,
      name: c.name,
      code: c.code,
      credits: c.credits,
      remarks: c.remarks,
      teacher: keepInstructors ? (c.teacher || 'አልተመደበም (—)') : 'አልተመደበም (—)',
      academicYear: targetYear,
      semester: targetSemester,
      schedule: resolvedSchedule,
      assessmentConfig: cloneAssessmentConfig(c.assessmentConfig)
    };
    newCopies.push(newCourse);
    promotedCourses.push(newCourse);
  });

  return {
    updatedCourses: [...courses, ...newCopies],
    promotedCourses,
    skippedCourseNames
  };
}

export interface CurriculumImportCourseItem {
  code?: string;
  name: string;
  credits: number;
  teacher?: string;
  program: ProgramType;
}

export interface ImportCurriculumCoursesOptions {
  courses: Course[];
  items: CurriculumImportCourseItem[];
  targetYear: string;
  targetSemester?: string;
  keepCurriculumTeachers?: boolean;
  targetSchedule?: string;
  idSeed?: number;
}

export interface ImportCurriculumCoursesResult {
  updatedCourses: Course[];
  importedCourses: Course[];
  skippedNames: string[];
}

export function importCurriculumCoursesToSemester({
  courses,
  items,
  targetYear,
  targetSemester = '2',
  keepCurriculumTeachers = true,
  targetSchedule,
  idSeed = Date.now()
}: ImportCurriculumCoursesOptions): ImportCurriculumCoursesResult {
  const resolvedSchedule =
    (targetSchedule || '').trim() || `${targetYear} ዓ.ም — ${targetSemester}ኛ ሴሚስተር`;

  const existingTargetKeys = new Set<string>();
  courses.forEach((c) => {
    const yr = resolveCourseAcademicYear(c, targetYear);
    const sem = resolveCourseSemester(c);
    if (yr === targetYear && sem === targetSemester) {
      existingTargetKeys.add(`${c.program}::${normalizeCourseTitleKey(c.name)}`);
    }
  });

  const importedCourses: Course[] = [];
  const skippedNames: string[] = [];

  items.forEach((item, idx) => {
    const key = `${item.program}::${normalizeCourseTitleKey(item.name)}`;
    if (existingTargetKeys.has(key)) {
      skippedNames.push(item.name);
      return;
    }
    existingTargetKeys.add(key);

    importedCourses.push({
      id: `c_curr_sem${targetSemester}_${idSeed}_${idx + 1}`,
      program: item.program,
      name: item.name,
      code: item.code,
      credits: item.credits || 3,
      teacher: keepCurriculumTeachers && item.teacher ? item.teacher : 'አልተመደበም (—)',
      academicYear: targetYear,
      semester: targetSemester,
      schedule: resolvedSchedule
    });
  });

  return {
    updatedCourses: [...courses, ...importedCourses],
    importedCourses,
    skippedNames
  };
}
