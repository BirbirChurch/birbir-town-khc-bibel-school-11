import { Course, TeacherProfile } from '../types.ts';
import { getCourseScheduleStatus } from './ethiopianCalendar.ts';
import {
  formatCalendarYear,
  formatCourseTitle,
  formatProgram,
  formatSchedule,
  formatSemester
} from './i18n.tsx';

export function findTeacherEmail(teacherName: string, teacherProfiles: TeacherProfile[] = []): string {
  const cleanName = (teacherName || '').trim();
  if (!cleanName || cleanName.includes('—')) return '';
  const match = teacherProfiles.find((p) => (p.teacherName || '').trim() === cleanName);
  return (match?.email || '').trim();
}

export function buildSingleCourseAssignmentEmail(params: {
  teacherName: string;
  course: Course;
  fallbackYear?: string;
  fallbackSemester?: string;
  lang: 'am' | 'en';
}): { subject: string; message: string } {
  const { teacherName, course, fallbackYear = '2019', fallbackSemester = '1', lang } = params;
  const courseTitle = formatCourseTitle(course.name, lang);
  const programLabel = formatProgram(course.program, lang);
  const schedStatus = getCourseScheduleStatus(course);
  const scheduleLabel = schedStatus.hasStructuredSchedule
    ? lang === 'en'
      ? schedStatus.summaryLineEn
      : schedStatus.summaryLineAm
    : course.schedule
    ? formatSchedule(course.schedule, lang)
    : lang === 'en'
    ? 'To be announced (TBD)'
    : 'ቀንና ሰዓት ይገለጻል';
  const yearLabel = formatCalendarYear(course.academicYear || fallbackYear, lang);
  const semLabel = formatSemester(course.semester || fallbackSemester, lang);
  const codeLine = course.code ? ` (${course.code})` : '';

  if (lang === 'en') {
    const subject = `Course & Schedule Assignment Notice — ${courseTitle} (${programLabel})`;
    const message = [
      `Dear ${teacherName},`,
      ``,
      `You have been assigned to teach the following course at Birbir City Kale Heywet Church Bible Training School:`,
      ``,
      `• Course Title: ${courseTitle}${codeLine}`,
      `• Program: ${programLabel}`,
      `• Class Day & Schedule: ${scheduleLabel}`,
      ...(schedStatus.startDualEn ? [`• Start Date: ${schedStatus.startDualEn}`] : []),
      ...(schedStatus.endDualEn ? [`• End Date: ${schedStatus.endDualEn}`] : []),
      ...(schedStatus.timeDualEn ? [`• Class Time: ${schedStatus.timeDualEn}`] : []),
      ...(schedStatus.countdownEn ? [`• Timeline Status: ${schedStatus.countdownEn}`] : []),
      `• Academic Year & Semester: ${yearLabel} — ${semLabel}`,
      `• Credit Hours: ${course.credits || 3} Credits`,
      ``,
      `Please prepare accordingly and coordinate with the Academic Dean's office if any schedule adjustments are needed. You will also receive an automatic reminder email 1 week before the class starts.`,
      ``,
      `God bless your ministry,`
    ].join('\n');
    return { subject, message };
  }

  const subject = `የትምህርት ዓይነት ምደባ እና የቀን ማሳወቂያ — ${courseTitle} (${programLabel})`;
  const message = [
    `ሰላም ለእርስዎ ይሁን ${teacherName}፣`,
    ``,
    `በብርብር ከተማ ቃለ ሕይወት ቤተ ክርስቲያን መጽሐፍ ቅዱስ ትምህርት ቤት የሚከተለው የትምህርት ዓይነት፣ መርሐ ግብር እና የትምህርት ቀን ተመድቦልዎታል፦`,
    ``,
    `• የትምህርት ዓይነት፦ ${courseTitle}${codeLine}`,
    `• መርሐ ግብር፦ ${programLabel}`,
    `• የትምህርት ቀን እና ሰዓት (ሰሌዳ)፦ ${scheduleLabel}`,
    ...(schedStatus.startDualAm ? [`• የሚጀምርበት ቀን፦ ${schedStatus.startDualAm}`] : []),
    ...(schedStatus.endDualAm ? [`• የሚጠናቀቅበት ቀን፦ ${schedStatus.endDualAm}`] : []),
    ...(schedStatus.timeDualAm ? [`• ሰዓት፦ ${schedStatus.timeDualAm}`] : []),
    ...(schedStatus.countdownAm ? [`• የጊዜ ሁኔታ፦ ${schedStatus.countdownAm}`] : []),
    `• የትምህርት ዘመንና ሴሚስተር፦ ${yearLabel} — ${semLabel}`,
    `• ክሬዲት ሰዓት፦ ${course.credits || 3} ክሬዲት`,
    ``,
    `እባክዎን እንደተመደበው መርሐ ግብርና ቀን አስፈላጊውን ዝግጅት እንዲያደርጉ በትህትና እናሳውቃለን። ትምህርቱ ከመጀመሩ 1 ሳምንት ሲቀር ሲስተሙ በራሱ ተጨማሪ የማስታወሻ ኢሜይል ይልክልዎታል።`,
    ``,
    `እግዚአብሔር አገልግሎትዎን ይባርክ!`
  ].join('\n');

  return { subject, message };
}

export function buildTeacherScheduleSummaryEmail(params: {
  teacherName: string;
  courses: Course[];
  fallbackYear?: string;
  fallbackSemester?: string;
  lang: 'am' | 'en';
}): { subject: string; message: string } {
  const { teacherName, courses, fallbackYear = '2019', fallbackSemester = '1', lang } = params;

  if (courses.length === 1) {
    return buildSingleCourseAssignmentEmail({
      teacherName,
      course: courses[0],
      fallbackYear,
      fallbackSemester,
      lang
    });
  }

  const totalCredits = courses.reduce((sum, c) => sum + (Number(c.credits) || 0), 0);

  if (lang === 'en') {
    const subject = `Assigned Courses, Program & Teaching Schedule Notice (${courses.length} Courses)`;
    const lines = courses.map((c, idx) => {
      const title = formatCourseTitle(c.name, 'en');
      const prog = formatProgram(c.program, 'en');
      const schedStatus = getCourseScheduleStatus(c);
      const sched = schedStatus.hasStructuredSchedule
        ? schedStatus.summaryLineEn
        : c.schedule
        ? formatSchedule(c.schedule, 'en')
        : 'TBD';
      const yr = formatCalendarYear(c.academicYear || fallbackYear, 'en');
      const sem = formatSemester(c.semester || fallbackSemester, 'en');
      return [
        `${idx + 1}. ${title}${c.code ? ` (${c.code})` : ''}`,
        `   - Program: ${prog}`,
        `   - Day & Schedule: ${sched}`,
        ...(schedStatus.countdownEn ? [`   - Timeline: ${schedStatus.countdownEn}`] : []),
        `   - Term: ${yr} — ${sem} (${c.credits || 3} Credits)`
      ].join('\n');
    });

    const message = [
      `Dear ${teacherName},`,
      ``,
      `Below is your official course assignment, program, and teaching schedule summary (${courses.length} course(s), ${totalCredits} total credits):`,
      ``,
      ...lines,
      ``,
      `Please prepare according to the scheduled days and contact the Academic Dean's office for any questions. Automatic email reminders are also sent 1 week before scheduled classes begin.`,
      ``,
      `God bless your ministry,`
    ].join('\n');

    return { subject, message };
  }

  const subject = `የተመደቡ የትምህርት ዓይነቶች፣ መርሐ ግብር እና የቀን ማሳወቂያ (${courses.length} ኮርሶች)`;
  const lines = courses.map((c, idx) => {
    const title = formatCourseTitle(c.name, 'am');
    const prog = formatProgram(c.program, 'am');
    const schedStatus = getCourseScheduleStatus(c);
    const sched = schedStatus.hasStructuredSchedule
      ? schedStatus.summaryLineAm
      : c.schedule
      ? formatSchedule(c.schedule, 'am')
      : 'ቀንና ሰዓት ይገለጻል';
    const yr = formatCalendarYear(c.academicYear || fallbackYear, 'am');
    const sem = formatSemester(c.semester || fallbackSemester, 'am');
    return [
      `${idx + 1}. ${title}${c.code ? ` (${c.code})` : ''}`,
      `   - መርሐ ግብር፦ ${prog}`,
      `   - የትምህርት ቀን እና ሰዓት (ሰሌዳ)፦ ${sched}`,
      ...(schedStatus.countdownAm ? [`   - የጊዜ ሁኔታ፦ ${schedStatus.countdownAm}`] : []),
      `   - ዘመንና ሴሚስተር፦ ${yr} — ${sem} (${c.credits || 3} ክሬዲት)`
    ].join('\n');
  });

  const message = [
    `ሰላም ለእርስዎ ይሁን ${teacherName}፣`,
    ``,
    `በብርብር ከተማ ቃለ ሕይወት ቤተ ክርስቲያን መጽሐፍ ቅዱስ ትምህርት ቤት የተመደቡባቸው የትምህርት ዓይነቶች፣ መርሐ ግብር እና የትምህርት ቀናት ዝርዝር እንደሚከተለው ቀርቧል (ጠቅላላ ${courses.length} ኮርሶች / ${totalCredits} ክሬዲት)፦`,
    ``,
    ...lines,
    ``,
    `እባክዎን እንደተመደበው መርሐ ግብርና የትምህርት ቀን ዝግጅት እንዲያደርጉ እናሳውቃለን። ትምህርቱ ከመጀመሩ 1 ሳምንት ሲቀር ሲስተሙ በራሱ የማስታወሻ ኢሜይል ይልክልዎታል።`,
    ``,
    `እግዚአብሔር አገልግሎትዎን ይባርክ!`
  ].join('\n');

  return { subject, message };
}
