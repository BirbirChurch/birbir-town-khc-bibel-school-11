import type { Course } from '../types.ts';
import { getCourseScheduleStatus } from './ethiopianCalendar.ts';

export function buildOneWeekCourseReminderEmail(params: {
  teacherName: string;
  course: Course;
  daysUntilStart: number;
  now?: Date;
  fallbackYear?: string;
  fallbackSemester?: string;
}): { subject: string; text: string } {
  const {
    teacherName,
    course,
    daysUntilStart,
    now = new Date(),
    fallbackYear = '2019',
    fallbackSemester = '1'
  } = params;

  const sched = getCourseScheduleStatus(course, now, 'Africa/Addis_Ababa');
  const yr = course.academicYear || fallbackYear;
  const sem = course.semester || fallbackSemester;
  const progAm = course.program === 'Degree' ? 'የድግሪ ፕሮግራም (Degree)' : 'የዲፕሎማ ፕሮግራም (Diploma)';
  const semAm = sem === '2' ? '2ኛ ሴሚስተር (2nd Sem)' : '1ኛ ሴሚስተር (1st Sem)';
  const codeLine = course.code ? ` (${course.code})` : '';

  const daysTextAm =
    daysUntilStart === 7
      ? '1 ሳምንት (7 ቀን) ቀርቶታል'
      : daysUntilStart === 1
      ? 'ነገ (1 ቀን ብቻ) ቀርቶታል'
      : `${daysUntilStart} ቀናት ቀርተውታል (በ1 ሳምንት ውስጥ)`;

  const daysTextEn =
    daysUntilStart === 7
      ? '1 week (7 days) remaining'
      : daysUntilStart === 1
      ? 'Tomorrow (1 day remaining)'
      : `${daysUntilStart} days remaining (within 1 week)`;

  const subject = `⏰ የትምህርት ክፍለ ጊዜ ማስታወሻ (${daysUntilStart} ቀን ቀረው) — ${course.name}`;

  const textLines = [
    `ሰላም ለእርስዎ ይሁን ${teacherName}፣`,
    ``,
    `በብርብር ከተማ ቃለ ሕይወት ቤተ ክርስቲያን መጽሐፍ ቅዱስ ትምህርት ቤት የተመደቡበት የትምህርት ክፍለ ጊዜ ሊጀመር ${daysTextAm}።`,
    ``,
    `📘 የትምህርት ዓይነት (Course)፦ ${course.name}${codeLine}`,
    `🎓 መርሐ ግብር (Program)፦ ${progAm}`,
    `🗓 የትምህርት ዘመን (Term)፦ ${yr} ዓ.ም — ${semAm}`,
    `📅 የሚጀምርበት ቀን (Start Date)፦ ${sched.startDualAm || course.startDate || course.schedule || 'ይገለጻል'}`,
    ...(sched.endDualAm ? [`🏁 የሚጠናቀቅበት ቀን (End Date)፦ ${sched.endDualAm}`] : []),
    ...(sched.daysLabelAm ? [`📆 የትምህርት ዕለታት (Class Days)፦ ${sched.daysLabelAm} (${sched.daysLabelEn})`] : []),
    ...(sched.timeDualAm ? [`⏰ ሰዓት (Class Time)፦ ${sched.timeDualAm}`] : []),
    ...(course.schedule ? [`📋 ሰሌዳ (Schedule)፦ ${course.schedule}`] : []),
    `📚 ክሬዲት ሰዓት፦ ${course.credits || 3} ክሬዲት`,
    ``,
    `--- English Reminder Summary ---`,
    `Dear ${teacherName}, your assigned course "${course.name}"${codeLine} starts in ${daysTextEn}.`,
    `Start Date: ${sched.startDualEn || course.startDate || 'TBD'}`,
    ...(sched.timeDualEn ? [`Class Time: ${sched.timeDualEn}`] : []),
    ``,
    `እባክዎን አስፈላጊውን ዝግጅት አጠናቅቀው በተገለጸው ቀንና ሰዓት በክፍል እንዲገኙ በአክብሮት እናሳስባለን።`,
    ``,
    `እግዚአብሔር አገልግሎትዎን ይባርክ!`,
    `የብርብር ከተማ ቃለ ሕይወት መጽሐፍ ቅዱስ ትምህርት ቤት`
  ];

  return {
    subject,
    text: textLines.join('\n')
  };
}
