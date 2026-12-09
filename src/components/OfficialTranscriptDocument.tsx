import React from 'react';
import type { OfficialSignaturesConfig, Student } from '../types.ts';
import type { TranscriptSemesterBlock } from '../utils/transcriptBuilder.ts';
import { CHURCH_LOGO } from '../assets/logo.ts';
import { buildDualCalendarSnapshot } from '../utils/ethiopianCalendar.ts';
import { transliterateAmharicNameToEnglish } from '../utils/studentIdentity.ts';

export type TranscriptDocumentLanguage = 'BOTH' | 'AM' | 'EN';
export type TranscriptOrientation = 'portrait' | 'landscape';
export type TranscriptScaleLevel = 1 | 2 | 3 | 4 | 5;

const TEXT_PRESETS: Record<
  TranscriptScaleLevel,
  {
    h1: string;
    h2: string;
    badge: string;
    bio: string;
    semHead: string;
    semHeadSub: string;
    table: string;
    thSub: string;
    courseSub: string;
    tfoot: string;
    legend: string;
    cert: string;
    footer: string;
    footerSub: string;
  }
> = {
  1: {
    h1: 'text-[11px] sm:text-xs',
    h2: 'text-[10px] sm:text-[11px]',
    badge: 'text-[8.5px]',
    bio: 'text-[8px]',
    semHead: 'text-[8px]',
    semHeadSub: 'text-[7px]',
    table: 'text-[7.5px]',
    thSub: 'text-[6.5px]',
    courseSub: 'text-[6.5px]',
    tfoot: 'text-[7.5px]',
    legend: 'text-[7px]',
    cert: 'text-[8px]',
    footer: 'text-[8px]',
    footerSub: 'text-[7.5px]'
  },
  2: {
    h1: 'text-xs sm:text-[15px]',
    h2: 'text-[11px] sm:text-[13px]',
    badge: 'text-[9.5px]',
    bio: 'text-[9px]',
    semHead: 'text-[9px]',
    semHeadSub: 'text-[8px]',
    table: 'text-[8.5px]',
    thSub: 'text-[7px]',
    courseSub: 'text-[7.5px]',
    tfoot: 'text-[8px]',
    legend: 'text-[7.5px]',
    cert: 'text-[8.5px]',
    footer: 'text-[9px]',
    footerSub: 'text-[8.5px]'
  },
  3: {
    h1: 'text-sm sm:text-base',
    h2: 'text-xs sm:text-sm',
    badge: 'text-[10.5px]',
    bio: 'text-[10px]',
    semHead: 'text-[10px]',
    semHeadSub: 'text-[9px]',
    table: 'text-[9.5px]',
    thSub: 'text-[8px]',
    courseSub: 'text-[8px]',
    tfoot: 'text-[9px]',
    legend: 'text-[8.5px]',
    cert: 'text-[9.5px]',
    footer: 'text-[10px]',
    footerSub: 'text-[9px]'
  },
  4: {
    h1: 'text-base sm:text-lg',
    h2: 'text-sm sm:text-[15px]',
    badge: 'text-[11.5px]',
    bio: 'text-[11px]',
    semHead: 'text-[11px]',
    semHeadSub: 'text-[9.5px]',
    table: 'text-[10.5px]',
    thSub: 'text-[8.5px]',
    courseSub: 'text-[9px]',
    tfoot: 'text-[10px]',
    legend: 'text-[9.5px]',
    cert: 'text-[10.5px]',
    footer: 'text-[11px]',
    footerSub: 'text-[10px]'
  },
  5: {
    h1: 'text-lg sm:text-xl',
    h2: 'text-sm sm:text-base',
    badge: 'text-xs',
    bio: 'text-xs',
    semHead: 'text-xs',
    semHeadSub: 'text-[10.5px]',
    table: 'text-[11.5px]',
    thSub: 'text-[9px]',
    courseSub: 'text-[9.5px]',
    tfoot: 'text-[11px]',
    legend: 'text-[10px]',
    cert: 'text-[11.5px]',
    footer: 'text-xs',
    footerSub: 'text-[10.5px]'
  }
};

const LOGO_SIZE_CLASSES: Record<TranscriptScaleLevel, { img: string; spacer: string }> = {
  1: { img: 'w-12 h-12', spacer: 'w-12' },
  2: { img: 'w-16 h-16', spacer: 'w-16' },
  3: { img: 'w-20 h-20', spacer: 'w-20' },
  4: { img: 'w-24 h-24', spacer: 'w-24' },
  5: { img: 'w-28 h-28', spacer: 'w-28' }
};

const STAMP_SIZE_CLASSES: Record<TranscriptScaleLevel, string> = {
  1: 'w-16 h-16',
  2: 'w-20 h-20',
  3: 'w-24 h-24',
  4: 'w-28 h-28',
  5: 'w-32 h-32'
};

interface OfficialTranscriptDocumentProps {
  id: string;
  student: Student;
  semesters: TranscriptSemesterBlock[];
  currentYear: string;
  churchLogo?: string;
  officialConfig?: OfficialSignaturesConfig;
  isBwMode?: boolean;
  docLang?: TranscriptDocumentLanguage;
  orientation?: TranscriptOrientation;
  graduationDate?: string;
  textSizeLevel?: TranscriptScaleLevel;
  logoSizeLevel?: TranscriptScaleLevel;
  stampSizeLevel?: TranscriptScaleLevel;
  showStamp?: boolean;
  documentSubtitleAm?: string;
  documentSubtitleEn?: string;
}

export const OfficialTranscriptDocument: React.FC<OfficialTranscriptDocumentProps> = ({
  id,
  student,
  semesters,
  currentYear,
  churchLogo,
  officialConfig,
  isBwMode = false,
  docLang = 'BOTH',
  orientation = 'portrait',
  graduationDate,
  textSizeLevel,
  logoSizeLevel = 3,
  stampSizeLevel,
  showStamp = true,
  documentSubtitleAm = 'የተማሪ ትራንስክሪፕት (የተማሪ ቅጂ)',
  documentSubtitleEn = 'STUDENT TRANSCRIPT (STUDENT COPY)'
}) => {
  const dualNow = buildDualCalendarSnapshot();
  const isDegree = student.program === 'Degree';
  const isLandscape = orientation === 'landscape';
  const showAm = docLang === 'BOTH' || docLang === 'AM';
  const showEn = docLang === 'BOTH' || docLang === 'EN';

  const effectiveTextLevel: TranscriptScaleLevel = textSizeLevel ?? (isLandscape ? 3 : 2);
  const effectiveLogoLevel: TranscriptScaleLevel = logoSizeLevel ?? 3;
  const effectiveStampLevel: TranscriptScaleLevel = stampSizeLevel ?? (isLandscape ? 4 : 3);
  const tp = TEXT_PRESETS[effectiveTextLevel];
  const logoCls = LOGO_SIZE_CLASSES[effectiveLogoLevel];
  const stampCls = STAMP_SIZE_CLASSES[effectiveStampLevel];
  const shouldRenderStamp = showStamp;

  const pick = (am: string, en: string): string => {
    if (docLang === 'AM') return am;
    if (docLang === 'EN') return en;
    return `${am} / ${en}`;
  };

  const englishStudentName =
    (student.nameEn && student.nameEn.trim()) ||
    transliterateAmharicNameToEnglish(student.name) ||
    student.name;

  const displayStudentName =
    docLang === 'AM'
      ? student.name
      : docLang === 'EN'
      ? englishStudentName
      : student.nameEn
      ? `${student.name} / ${student.nameEn}`
      : student.name;

  const admissionClassification =
    student.studyMode === 'SELECTIVE'
      ? pick('ኮርስ መራጭ', 'Selective')
      : student.degreeTrack === '2_YEAR' || student.priorDiploma
      ? pick('የ2-ዓመት ሞጁል', 'Module (2-Year)')
      : pick('መደበኛ', 'Regular');

  const programDisplay = isDegree
    ? pick('የነገረ-መለኮት ድግሪ', 'Bachelor Degree in Theology')
    : pick('የመጽሐፍ ቅዱስ ዲፕሎማ', 'Diploma in Bible Studies');

  const resolvedGradDate = (graduationDate ?? student.graduationDate ?? '').trim();
  const graduationDateDisplay = resolvedGradDate
    ? resolvedGradDate
    : student.graduationStatus === 'GRADUATED'
    ? docLang === 'EN'
      ? `${student.graduationYear || currentYear} E.C.`
      : `${student.graduationYear || currentYear} ዓ.ም`
    : student.graduationStatus === 'CANDIDATE'
    ? pick(`${currentYear} ዓ.ም (ተማራቂ)`, `${currentYear} E.C. (Candidate)`)
    : '________________';

  const sexDisplay =
    student.gender === 'ሴት' ? pick('ሴት', 'F') : pick('ወንድ', 'M');

  const mediumDisplay = pick('አማርኛ እና እንግሊዝኛ', 'Amharic & English');

  const admissionYearDisplay =
    docLang === 'AM'
      ? `${student.admissionYear || currentYear} ዓ.ም`
      : docLang === 'EN'
      ? `${student.admissionYear || currentYear} E.C.`
      : `${student.admissionYear || currentYear} ዓ.ም (${student.admissionYear || currentYear} E.C.)`;

  const dateOfIssue =
    docLang === 'AM'
      ? dualNow.ethiopian.dateFormattedAm
      : docLang === 'EN'
      ? `${dualNow.ethiopian.dateFormattedEn} (${dualNow.gregorian.dateFormattedEn})`
      : `${dualNow.ethiopian.dateFormattedAm} / ${dualNow.gregorian.dateFormattedEn}`;

  const deanDisplayName =
    docLang === 'EN'
      ? officialConfig?.deanNameEn || officialConfig?.deanName || ''
      : officialConfig?.deanName || officialConfig?.deanNameEn || '';

  // Distribute semesters cleanly across 1, 2, 3, or 4 columns for guaranteed single-sheet fit
  // In Landscape mode, 4 semesters are laid out across 4 columns side-by-side!
  const columnCount: 1 | 2 | 3 | 4 =
    semesters.length <= 1
      ? 1
      : isLandscape
      ? semesters.length === 2
        ? 2
        : semesters.length === 4 || semesters.length >= 7
        ? 4
        : 3
      : 2;

  const semesterColumns: TranscriptSemesterBlock[][] = [];
  const baseCount = Math.floor(semesters.length / columnCount);
  const remCount = semesters.length % columnCount;
  let colCursor = 0;
  for (let c = 0; c < columnCount; c++) {
    const size = baseCount + (c < remCount ? 1 : 0);
    semesterColumns.push(semesters.slice(colCursor, colCursor + size));
    colCursor += size;
  }

  const renderSemesterBlock = (sem: TranscriptSemesterBlock) => (
    <div key={sem.key} className="avoid-break border border-slate-800 bg-white">
      {/* Semester Heading */}
      <div
        className={`px-1.5 py-0.5 border-b border-slate-800 bg-slate-100 font-extrabold text-slate-950 flex flex-wrap items-center justify-between gap-1 ${tp.semHead}`}
      >
        {showAm && <span>{sem.headingAm}</span>}
        {showEn && (
          <span
            className={
              docLang === 'EN'
                ? 'font-extrabold text-slate-950'
                : `${tp.semHeadSub} font-bold text-slate-700`
            }
          >
            {sem.headingEn}
          </span>
        )}
      </div>

      <table className={`w-full border-collapse leading-[1.18] ${tp.table}`}>
        <thead>
          <tr className="bg-slate-50 border-b border-slate-800 text-slate-900 font-extrabold">
            <th className="border-r border-slate-400 px-1 py-0.5 text-left whitespace-nowrap">
              {showAm && <span className="block">ኮድ</span>}
              {showEn && (
                <span className={docLang === 'EN' ? 'block' : `block ${tp.thSub} font-semibold text-slate-600`}>
                  Cou. Co
                </span>
              )}
            </th>
            <th className="border-r border-slate-400 px-1 py-0.5 text-left w-full">
              {showAm && <span className="block">የኮርስ ርዕስ</span>}
              {showEn && (
                <span className={docLang === 'EN' ? 'block' : `block ${tp.thSub} font-semibold text-slate-600`}>
                  Course Title
                </span>
              )}
            </th>
            <th className="border-r border-slate-400 px-1 py-0.5 text-center whitespace-nowrap">
              {showAm && <span className="block">ደረጃ</span>}
              {showEn && (
                <span className={docLang === 'EN' ? 'block' : `block ${tp.thSub} font-semibold text-slate-600`}>
                  Grade
                </span>
              )}
            </th>
            <th className="border-r border-slate-400 px-1 py-0.5 text-center whitespace-nowrap">
              {showAm && <span className="block">ክሬዲት</span>}
              {showEn && (
                <span className={docLang === 'EN' ? 'block' : `block ${tp.thSub} font-semibold text-slate-600`}>
                  Cr.hr
                </span>
              )}
            </th>
            <th className="px-1 py-0.5 text-right whitespace-nowrap">
              {showAm && <span className="block">ነጥብ</span>}
              {showEn && (
                <span className={docLang === 'EN' ? 'block' : `block ${tp.thSub} font-semibold text-slate-600`}>
                  Gr. Po
                </span>
              )}
            </th>
          </tr>
        </thead>
        <tbody>
          {sem.courses.map((row, idx) => (
            <tr key={`${sem.key}_${row.id}_${idx}`} className="border-b border-slate-300">
              <td className="border-r border-slate-300 px-1 py-[2px] font-mono font-bold text-slate-800 align-top whitespace-nowrap">
                {row.code}
              </td>
              <td className="border-r border-slate-300 px-1 py-[2px] text-slate-950 align-top break-words">
                {docLang === 'AM' && <span className="font-semibold block">{row.nameAm}</span>}
                {docLang === 'EN' && (
                  <span className="font-semibold block">{row.nameEn || row.nameAm}</span>
                )}
                {docLang === 'BOTH' && (
                  <>
                    <span className="font-semibold block">{row.nameAm}</span>
                    {row.nameEn && (
                      <span className={`${tp.courseSub} text-slate-600 block`}>{row.nameEn}</span>
                    )}
                  </>
                )}
              </td>
              <td className="border-r border-slate-300 px-1 py-[2px] text-center font-extrabold text-slate-950 align-top whitespace-nowrap">
                {row.letter}
              </td>
              <td className="border-r border-slate-300 px-1 py-[2px] text-center font-mono tabular-nums text-slate-900 align-top whitespace-nowrap">
                {row.credits}
              </td>
              <td className="px-1 py-[2px] text-right font-mono tabular-nums font-semibold text-slate-900 align-top whitespace-nowrap">
                {row.gradePointsDisplay}
              </td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr className={`border-t border-slate-800 bg-slate-50 font-bold text-slate-950 ${tp.tfoot}`}>
            <td colSpan={2} className="border-r border-slate-400 px-1 py-[2px] text-left">
              <span>
                {pick('የሴሚስተር አማካይ (SGPA)', 'Semester Average (SGPA)')} =
              </span>
            </td>
            <td className="border-r border-slate-400 px-1 py-[2px] text-center font-mono tabular-nums font-black whitespace-nowrap">
              {sem.sgpa}
            </td>
            <td className="border-r border-slate-400 px-1 py-[2px] text-center font-mono tabular-nums whitespace-nowrap">
              {sem.hasAnyGrade ? sem.semGradedCredits : sem.semTotalCredits}
            </td>
            <td className="px-1 py-[2px] text-right font-mono tabular-nums whitespace-nowrap">
              {sem.hasAnyGrade ? sem.semGradePoints.toFixed(2) : '—'}
            </td>
          </tr>
          <tr className={`border-t border-slate-400 bg-slate-100/90 font-extrabold text-slate-950 ${tp.tfoot}`}>
            <td colSpan={2} className="border-r border-slate-400 px-1 py-[2px] text-left">
              <span>
                {pick('አጠቃላይ አማካይ (CGPA)', 'Cumulative Average (CGPA)')} =
              </span>
            </td>
            <td className="border-r border-slate-400 px-1 py-[2px] text-center font-mono tabular-nums font-black whitespace-nowrap">
              {sem.cgpa}
            </td>
            <td className="border-r border-slate-400 px-1 py-[2px] text-center font-mono tabular-nums whitespace-nowrap">
              {sem.cumGradedCredits}
            </td>
            <td className="px-1 py-[2px] text-right font-mono tabular-nums whitespace-nowrap">
              {sem.cumGradedCredits > 0 ? sem.cumGradePoints.toFixed(2) : '—'}
            </td>
          </tr>
        </tfoot>
      </table>
    </div>
  );

  return (
    <div
      id={id}
      className={`${
        isLandscape ? 'p-3 sm:p-4 a4-landscape-document' : 'p-3.5 sm:p-5 a4-portrait-document'
      } text-slate-950 bg-white border-2 border-slate-900 shadow-md mx-auto ${
        isBwMode ? 'bw-mode-active' : ''
      }`}
    >
      {/* Institutional Letterhead */}
      <div className={`border-b-2 border-slate-900 ${isLandscape ? 'pb-1.5 mb-2' : 'pb-2 mb-2'}`}>
        <div className="flex items-center justify-between gap-2.5">
          <img
            src={churchLogo || CHURCH_LOGO}
            alt="Birbir City Kale Heywet Church"
            className={`${logoCls.img} object-contain shrink-0 ${
              isBwMode ? 'filter grayscale contrast-125' : ''
            }`}
          />
          <div className="flex-1 text-center min-w-0">
            {showAm && (
              <h1 className={`${tp.h1} font-black text-slate-950 leading-tight font-serif-ethiopic`}>
                የብርብር ከተማ ቃለ ሕይወት ቤተ ክርስቲያን መጽሐፍ ቅዱስ ትምህርት ቤት
              </h1>
            )}
            {showEn && (
              <h2 className={`${tp.h2} font-black uppercase tracking-wide text-slate-900 mt-0.5`}>
                BIRBIR CITY KALE HEYWET CHURCH BIBLE TRAINING SCHOOL
              </h2>
            )}
            <div className="mt-1 flex flex-wrap items-center justify-center">
              <span
                className={`inline-block border border-slate-900 bg-slate-100 px-2.5 py-0.5 ${tp.badge} font-black tracking-wide text-slate-950`}
              >
                {docLang === 'AM'
                  ? documentSubtitleAm
                  : docLang === 'EN'
                  ? documentSubtitleEn
                  : `${documentSubtitleAm} — ${documentSubtitleEn}`}
              </span>
            </div>
          </div>
          <div className={`${logoCls.spacer} shrink-0 hidden sm:block`} />
        </div>
      </div>

      {/* Student Biodata Header (2-col Portrait, 3-col Landscape) */}
      <div
        className={`grid grid-cols-1 ${
          isLandscape
            ? `md:grid-cols-3 print:grid-cols-3 gap-x-4 gap-y-0.5 ${tp.bio} p-1.5 mb-2`
            : `md:grid-cols-2 print:grid-cols-2 gap-x-5 gap-y-0.5 ${tp.bio} p-2 mb-2.5`
        } border border-slate-800 bg-slate-50/50 leading-snug`}
      >
        <div className="space-y-0.5">
          <p>
            <span className="font-bold text-slate-700">{pick('ሙሉ ስም', 'Full Name')}: </span>
            <span className="font-black text-slate-950">{displayStudentName}</span>
          </p>
          <p>
            <span className="font-bold text-slate-700">{pick('መለያ ቁጥር', 'ID.No')}: </span>
            <span className="font-mono font-black text-slate-950">{student.id}</span>
            <span className="mx-1.5 text-slate-400">|</span>
            <span className="font-bold text-slate-700">{pick('ጾታ', 'Sex')}: </span>
            <span className="font-extrabold text-slate-950">{sexDisplay}</span>
          </p>
          {!isLandscape && (
            <p>
              <span className="font-bold text-slate-700">
                {pick('የአገባብ ሁኔታ', 'Admission Classification')}:{' '}
              </span>
              <span className="font-extrabold text-slate-950">{admissionClassification}</span>
            </p>
          )}
        </div>

        <div className="space-y-0.5">
          <p>
            <span className="font-bold text-slate-700">{pick('መርሐ ግብር', 'Program')}: </span>
            <span className="font-black text-slate-950">{programDisplay}</span>
          </p>
          <p>
            <span className="font-bold text-slate-700">
              {pick('የተማሪ መመረቂያ ቀን', 'Graduation Date')}:{' '}
            </span>
            <span className="font-black text-slate-950">{graduationDateDisplay}</span>
          </p>
          {!isLandscape && (
            <p>
              <span className="font-bold text-slate-700">
                {pick('የገቡበት ዓ.ም', 'Admission Year')}:{' '}
              </span>
              <span className="font-bold text-slate-950">{admissionYearDisplay}</span>
              <span className="mx-1.5 text-slate-400">|</span>
              <span className="font-bold text-slate-700">
                {pick('የትምህርት ቋንቋ', 'Medium')}:{' '}
              </span>
              <span className="font-bold text-slate-950">{mediumDisplay}</span>
            </p>
          )}
        </div>

        {isLandscape && (
          <div className="space-y-0.5">
            <p>
              <span className="font-bold text-slate-700">
                {pick('የአገባብ ሁኔታ', 'Admission Classification')}:{' '}
              </span>
              <span className="font-extrabold text-slate-950">{admissionClassification}</span>
            </p>
            <p>
              <span className="font-bold text-slate-700">
                {pick('የገቡበት ዓ.ም', 'Admission Year')}:{' '}
              </span>
              <span className="font-bold text-slate-950">{admissionYearDisplay}</span>
              <span className="mx-1.5 text-slate-400">|</span>
              <span className="font-bold text-slate-700">
                {pick('ቋንቋ', 'Medium')}:{' '}
              </span>
              <span className="font-bold text-slate-950">{mediumDisplay}</span>
            </p>
          </div>
        )}
      </div>

      {/* Multi-Semester Academic Record Tables (2-col Portrait / up to 4-col Landscape) */}
      {semesters.length === 0 ? (
        <div className="border border-slate-400 p-5 text-center text-xs text-slate-600 mb-3">
          {pick(
            'በተመረጠው ሴሚስተር/ዓመት ውስጥ እስካሁን የተመዘገበ ኮርስ ወይም ውጤት የለም።',
            'No recorded courses or grades for the selected term yet.'
          )}
        </div>
      ) : (
        <div
          className={`grid grid-cols-1 ${
            columnCount === 4
              ? 'md:grid-cols-4 print:grid-cols-4 gap-1.5'
              : columnCount === 3
              ? 'md:grid-cols-3 print:grid-cols-3 gap-2'
              : columnCount === 2
              ? 'md:grid-cols-2 print:grid-cols-2 gap-2.5'
              : 'gap-2.5'
          } items-start mb-2`}
        >
          {semesterColumns.map((col, colIdx) => (
            <div key={`sem_col_${colIdx}`} className="space-y-2">
              {col.map((sem) => renderSemesterBlock(sem))}
            </div>
          ))}
        </div>
      )}

      {/* Grading System & Academic Notations */}
      <div
        className={`border-t-2 border-slate-900 pt-1.5 pb-1.5 ${tp.legend} leading-tight text-slate-800 space-y-0.5 avoid-break`}
      >
        <p>
          <strong className="text-slate-950">
            {pick('የውጤት አሰጣጥ ስርዓት', 'Grading System')}:{' '}
          </strong>
          {docLang === 'AM'
            ? 'A+ (97–100%) እና A (93–96%) = 4.00፣ A- (90–92%) = 3.70፣ B+ (87–89%) = 3.66፣ B (83–86%) = 3.33፣ B- (80–82%) = 3.00፣ C+ (77–79%) = 2.66፣ C (73–76%) = 2.33፣ C- (70–72%) = 2.00፣ D+ (67–69%) = 1.66፣ D (63–66%) = 1.33፣ D- (60–62%) = 1.00፣ F (0–59%) = 0.00 | A+ = እጅግ በጣም ጥሩ፣ A እና A- = በጣም ጥሩ፣ B+ እና B = ጥሩ፣ B- = ደህና፣ C+ = አጥጋቢ፣ C እና C- = አልፏል፣ D+ እስከ D- = ዝቅተኛ፣ F = ወድቋል፣ I = ያልተሟላ።'
            : docLang === 'EN'
            ? 'A+ (97–100%) & A (93–96%) = 4.00, A- (90–92%) = 3.70, B+ (87–89%) = 3.66, B (83–86%) = 3.33, B- (80–82%) = 3.00, C+ (77–79%) = 2.66, C (73–76%) = 2.33, C- (70–72%) = 2.00, D+ (67–69%) = 1.66, D (63–66%) = 1.33, D- (60–62%) = 1.00, F (0–59%) = 0.00 | A+ = Excellent, A & A- = Very Good, B+ & B = Good, B- = Fairly Good, C+ = Satisfactory, C & C- = Pass, D+ to D- = Unsatisfactory, F = Failing, I = Incomplete.'
            : 'A+ (97–100%) & A (93–96%) = 4.00, A- (90–92%) = 3.70, B+ (87–89%) = 3.66, B (83–86%) = 3.33, B- (80–82%) = 3.00, C+ (77–79%) = 2.66, C (73–76%) = 2.33, C- (70–72%) = 2.00, D+ (67–69%) = 1.66, D (63–66%) = 1.33, D- (60–62%) = 1.00, F (0–59%) = 0.00 | A+ = እጅግ በጣም ጥሩ (Excellent), A & A- = በጣም ጥሩ (Very Good), B+ & B = ጥሩ (Good), B- = ደህና (Fairly Good), C+ = አጥጋቢ (Satisfactory), C & C- = አልፏል (Pass), D+ to D- = ዝቅተኛ (Unsatisfactory), F = ወድቋል (Failing), I = ያልተሟላ (Incomplete).'}
        </p>
        <p>
          <strong className="text-slate-950">
            {pick('ምልክቶች', 'Academic Notations')}:{' '}
          </strong>
          {docLang === 'AM'
            ? 'W = ከሚድ በፊት የተቋረጠ፣ P = ያለፈ፣ WP = በማለፍ የተቋረጠ፣ WF = በመውደቅ የተቋረጠ፣ NG = ውጤት የሌለው፣ Ex = ነጻ የተደረገ፣ *የተደገመ ኮርስ፣ TR = የክሬዲት ዝውውር፣ **ፕሮጀክት / የምረቃ ጽሑፍ።'
            : docLang === 'EN'
            ? 'W = Withdraw before Mid-semester, P = Pass, WP = Withdraw Passing, WF = Withdraw Failing, NG = No Grade, Ex = Exemptions. *Course Repeated, TR = Credit Transfer, **Project/Senior Thesis.'
            : 'W = ከሚድ በፊት የተቋረጠ (Withdraw before Mid-semester), P = ያለፈ (Pass), WP = በማለፍ የተቋረጠ (Withdraw Passing), WF = በመውደቅ የተቋረጠ (Withdraw Failing), NG = ውጤት የሌለው (No Grade), Ex = ነጻ የተደረገ (Exemptions). *የተደገመ ኮርስ (*Course Repeated), TR = የክሬዲት ዝውውር (Credit Transfer), **ፕሮጀክት / የምረቃ ጽሑፍ (**Project/Thesis).'}
        </p>
      </div>

      {/* Official Certification, Issue Date (in front of Signer) & School Dean Signature & Seal */}
      <div className="border-t border-slate-800 pt-2 mt-1 avoid-break">
        <div className={`mb-1.5 ${tp.cert} font-extrabold text-slate-950`}>
          {showAm && (
            <p>ይህ ትራንስክሪፕት ሕጋዊ የሚሆነው በትምህርት ቤቱ ዋና ዲን ሲፈረምና ማኅተም ሲደረግበት ብቻ ነው።</p>
          )}
          {showEn && (
            <p className="uppercase tracking-wide">
              THE TRANSCRIPT IS OFFICIAL ONLY WHEN SIGNED AND SEALED BY THE SCHOOL DEAN.
            </p>
          )}
        </div>

        <div className={`flex flex-col sm:flex-row print:flex-row items-start sm:items-end justify-between gap-3 ${tp.footer}`}>
          {/* Issued Date positioned directly in front of the Signer */}
          <div className="border border-slate-400 bg-slate-50/70 px-2.5 py-1.5 shrink-0">
            <span className={`font-bold text-slate-700 block ${tp.footerSub}`}>
              {pick('የተሰጠበት ቀን', 'Date of Issue')}
            </span>
            <span className="font-extrabold text-slate-950 tabular-nums">{dateOfIssue}</span>
          </div>

          {/* School Dean Signature & Seal Block */}
          <div className="flex items-end gap-3 shrink-0 ml-auto">
            {shouldRenderStamp && (
              <div className="pointer-events-none select-none flex items-center justify-center">
                <img
                  src={
                    officialConfig?.useChurchLogoAsStamp
                      ? churchLogo || CHURCH_LOGO
                      : officialConfig?.stampImage || churchLogo || CHURCH_LOGO
                  }
                  alt="Official Seal"
                  className={`${stampCls} object-contain opacity-95 ${
                    isBwMode ? 'filter grayscale contrast-125' : ''
                  }`}
                />
              </div>
            )}

            <div className="text-center min-w-[195px]">
              <div className="h-8 flex items-end justify-center">
                {officialConfig?.showDeanSignature !== false && officialConfig?.deanSignatureImage ? (
                  <img
                    src={officialConfig.deanSignatureImage}
                    alt="School Dean Signature"
                    className={`max-h-8 max-w-[130px] object-contain ${
                      isBwMode ? 'filter grayscale contrast-125' : ''
                    }`}
                  />
                ) : null}
              </div>
              <div className="border-t border-slate-900 pt-1 font-bold text-slate-950">
                <span>
                  {pick('የትምህርት ቤቱ ዲን ፊርማና ማኅተም', 'School Dean Signature & Seal')}
                </span>
                {deanDisplayName && (
                  <span className={`block ${tp.footerSub} font-semibold text-slate-700`}>
                    {deanDisplayName}
                  </span>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
