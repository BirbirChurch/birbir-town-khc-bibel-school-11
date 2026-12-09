import React, { useEffect, useMemo, useState } from 'react';
import { X, Printer, Download, GraduationCap, Loader2, Lock, AlertCircle } from 'lucide-react';
import { Course, GradeBreakdown, OfficialSignaturesConfig, Student } from '../types.ts';
import { is2018CandidateStudent } from '../utils/gradeCalculations.ts';
import { downloadElementAsPdf, printElementDirectly } from '../utils/pdfExport.ts';
import { buildStudentTranscriptData } from '../utils/transcriptBuilder.ts';
import {
  OfficialTranscriptDocument,
  type TranscriptDocumentLanguage,
  type TranscriptOrientation,
  type TranscriptScaleLevel
} from './OfficialTranscriptDocument.tsx';
import { useLanguage, formatStudentName } from '../utils/i18n.tsx';

interface GraduationTranscriptModalProps {
  student: Student;
  allCourses: Course[];
  grades: Record<string, GradeBreakdown>;
  currentYear: string;
  currentSemester: string;
  officialConfig?: OfficialSignaturesConfig;
  churchLogo?: string;
  onClose: () => void;
  allowPdfPrint?: boolean;
  isStudentViewer?: boolean;
}

export const GraduationTranscriptModal: React.FC<GraduationTranscriptModalProps> = ({
  student,
  allCourses,
  grades,
  currentYear,
  currentSemester,
  officialConfig,
  churchLogo,
  onClose,
  allowPdfPrint = true,
  isStudentViewer = false
}) => {
  const { lang, t } = useLanguage();

  const builtTranscript = useMemo(
    () =>
      buildStudentTranscriptData({
        student,
        allCourses,
        grades,
        currentYear,
        currentSemester
      }),
    [student, allCourses, grades, currentYear, currentSemester]
  );

  const [isExportingPdf, setIsExportingPdf] = useState(false);
  const [isBwMode, setIsBwMode] = useState(false);
  const [docLang, setDocLang] = useState<TranscriptDocumentLanguage>('BOTH');
  const [orientation, setOrientation] = useState<TranscriptOrientation>('portrait');
  const [textSizeLevel, setTextSizeLevel] = useState<TranscriptScaleLevel>(2);
  const [logoSizeLevel, setLogoSizeLevel] = useState<TranscriptScaleLevel>(3);
  const [stampSizeLevel, setStampSizeLevel] = useState<TranscriptScaleLevel>(3);
  const [showStamp, setShowStamp] = useState<boolean>(true);
  const [graduationDate, setGraduationDate] = useState<string>(() => student.graduationDate || '');

  useEffect(() => {
    setGraduationDate(student.graduationDate || '');
  }, [student.uid, student.graduationDate]);

  const handleChangeOrientation = (next: TranscriptOrientation) => {
    setOrientation(next);
    if (next === 'landscape') {
      setTextSizeLevel((p) => (p < 3 ? 3 : p));
      setStampSizeLevel((p) => (p < 4 ? 4 : p));
      setLogoSizeLevel((p) => (p < 3 ? 3 : p));
    } else {
      setTextSizeLevel((p) => (p === 3 ? 2 : p));
      setStampSizeLevel((p) => (p === 4 ? 3 : p));
    }
  };

  const stepLevel = (
    setter: React.Dispatch<React.SetStateAction<TranscriptScaleLevel>>,
    delta: -1 | 1
  ) => {
    setter((prev) => {
      const next = prev + delta;
      if (next < 1) return 1;
      if (next > 5) return 5;
      return next as TranscriptScaleLevel;
    });
  };

  const handleDownloadPdf = async () => {
    if (!allowPdfPrint) return;
    setIsExportingPdf(true);
    try {
      const filename = `Official_Graduation_Transcript_${student.id || student.name}_${student.program}_${orientation}.pdf`;
      await downloadElementAsPdf('printable-graduation-transcript', filename, {
        orientation,
        fitToSinglePage: true
      });
    } finally {
      setIsExportingPdf(false);
    }
  };

  const handlePrint = () => {
    if (!allowPdfPrint) return;
    printElementDirectly('printable-graduation-transcript', {
      orientation,
      fitToSinglePage: true
    });
  };

  const handleDownloadCSV = () => {
    if (!allowPdfPrint) return;
    let csv = `\uFEFFሙሉ ስም / Full Name,"${formatStudentName(student, lang)}"\n`;
    if (student.nameEn) {
      csv += `Full Name (EN),"${student.nameEn}"\n`;
    }
    csv += `መለያ ቁጥር / ID.No,"${student.id}"\n`;
    csv += `መርሐ ግብር / Program,"${student.program}"\n`;
    csv += `አጠቃላይ CGPA,${builtTranscript.finalCgpa}\n`;
    csv += `ጠቅላላ ክሬዲት / Total Credits,${builtTranscript.totalCredits}\n\n`;

    csv += `Semester,Course Code,Course Title (AM),Course Title (EN),Grade,Cr.hr,Gr. Po\n`;
    builtTranscript.semesters.forEach((sem) => {
      sem.courses.forEach((c) => {
        csv += `"${sem.headingEn}","${c.code}","${c.nameAm}","${c.nameEn}","${c.letter}",${c.credits},${c.gradePointsDisplay}\n`;
      });
      csv += `"${sem.headingEn} SGPA","","","",${sem.sgpa},${sem.semGradedCredits},${sem.semGradePoints.toFixed(2)}\n`;
      csv += `"${sem.headingEn} CGPA","","","",${sem.cgpa},${sem.cumGradedCredits},${sem.cumGradePoints.toFixed(2)}\n\n`;
    });

    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `የምረቃ_ትራንስክሪፕት_${student.id}_${student.name}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const isGraduatingCandidate = is2018CandidateStudent(student);

  if (!isGraduatingCandidate) {
    return (
      <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-xs z-50 flex items-center justify-center p-4">
        <div className="bg-white rounded-3xl p-6 sm:p-8 max-w-md w-full shadow-2xl text-center space-y-4 border border-rose-200">
          <div className="w-14 h-14 bg-rose-100 text-rose-700 rounded-2xl flex items-center justify-center mx-auto shadow-inner">
            <AlertCircle className="w-8 h-8" />
          </div>
          <h3 className="text-base font-extrabold text-slate-900">
            {t('ይህ ሰነድ ለተመራቂ ተማሪዎች ብቻ ነው!', 'For Graduating Candidates Only!')}
          </h3>
          <p className="text-xs text-slate-600 leading-relaxed">
            {t(
              `የተሟላ የምረቃ ትራንስክሪፕት የሚሰጠው ለ2018 ተመራቂ ተማሪዎች ብቻ ነው። ተመራቂ ላልሆኑ (የ1ኛ ዓመት) ተማሪዎች ከዚህ ዓመት (${currentYear} ዓ.ም) ውጪ ያለ ምንም የትራንስክሪፕት ሰነድ የለም።`,
              `Consolidated graduation transcripts are issued only to 2018 E.C. graduating candidates. First-year students only receive current-year (${currentYear} E.C.) records.`
            )}
          </p>
          <button
            type="button"
            onClick={onClose}
            className="w-full py-2.5 bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs rounded-xl cursor-pointer transition-all"
          >
            {t('መስኮቱን ዝጋ (Close)', 'Close')}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-xs z-50 flex items-center justify-center p-1.5 sm:p-4 overflow-hidden">
      <div
        className={`bg-white rounded-2xl sm:rounded-3xl shadow-2xl w-full max-h-[95vh] flex flex-col overflow-hidden border border-slate-300 ${
          orientation === 'landscape' ? 'max-w-7xl' : 'max-w-5xl'
        }`}
      >
        {/* Top Control Bar (Hidden when printed) */}
        <div className="bg-slate-900 text-white px-3.5 py-3 sm:px-6 sm:py-4 flex flex-wrap justify-between items-center no-print border-b border-slate-800 gap-2.5 sm:gap-3 shrink-0">
          <div className="flex items-center gap-2 sm:gap-2.5 min-w-0 flex-1">
            <GraduationCap className="w-5 h-5 sm:w-6 sm:h-6 text-amber-400 shrink-0" />
            <div className="min-w-0">
              <h3 className="font-bold text-xs sm:text-base flex flex-wrap items-center gap-1.5 text-white">
                <span className="truncate">{t('ይፋዊ የተማሪ ትራንስክሪፕት (የምረቃ ቅጂ)', 'Official Student Graduation Transcript')}</span>
                {isStudentViewer && !allowPdfPrint && (
                  <span className="bg-rose-500/20 text-rose-300 border border-rose-500/40 text-[10px] px-2 py-0.5 rounded font-bold shrink-0">
                    {t('ቅድመ-እይታ ብቻ', 'Preview Only')}
                  </span>
                )}
              </h3>
              <p className="text-[11px] text-slate-300 truncate hidden sm:block tabular-nums">
                {t('አጠቃላይ CGPA:', 'Cumulative CGPA:')} {builtTranscript.finalCgpa} · {t('ጠቅላላ ክሬዲት:', 'Total Credits:')}{' '}
                {builtTranscript.totalCredits}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap w-full sm:w-auto justify-end">
            {/* Page Orientation Selector: Portrait / Landscape (Single Page) */}
            <div className="inline-flex rounded-xl border border-slate-700 bg-slate-800 p-0.5 shrink-0">
              {([
                { id: 'portrait', label: t('ቁም', 'Portrait') },
                { id: 'landscape', label: t('ላንድስኬፕ', 'Landscape') }
              ] as const).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => handleChangeOrientation(opt.id)}
                  className={`px-2.5 py-1.5 text-[11px] font-bold rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                    orientation === opt.id
                      ? 'bg-amber-400 text-slate-950 shadow-xs'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            {/* Document Language Selector: Both / Amharic Only / English Only */}
            <div className="inline-flex rounded-xl border border-slate-700 bg-slate-800 p-0.5 shrink-0">
              {([
                { id: 'BOTH', label: t('አማ+EN', 'Am+En') },
                { id: 'AM', label: 'አማርኛ' },
                { id: 'EN', label: 'English' }
              ] as const).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setDocLang(opt.id)}
                  className={`px-2.5 py-1.5 text-[11px] font-bold rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                    docLang === opt.id
                      ? 'bg-emerald-600 text-white shadow-xs'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setIsBwMode(!isBwMode)}
              className={`text-[11px] sm:text-xs px-2.5 sm:px-3 py-2 min-h-[38px] rounded-xl font-bold transition-all flex items-center gap-1.5 cursor-pointer border whitespace-nowrap shrink-0 ${
                isBwMode
                  ? 'bg-amber-400 text-slate-950 border-amber-300 shadow-sm'
                  : 'bg-slate-800 text-slate-200 border-slate-700 hover:bg-slate-700'
              }`}
              title={t('ለቢሮ ፕሪንተር የሚሆን የጥቁርና ነጭ (Ink-Saver) አማራጭ', 'Toggle Black & White Ink-Saver Mode')}
            >
              <Printer className="w-4 h-4 shrink-0" />
              <span>{isBwMode ? t('ጥቁርና ነጭ (B&W)', 'B&W Mode') : t('መደበኛ (Standard)', 'Standard Mode')}</span>
            </button>

            {!allowPdfPrint ? (
              <div
                className="flex items-center gap-1.5 px-3 py-2 min-h-[38px] rounded-xl bg-rose-950/90 text-rose-300 border border-rose-700/80 text-[11px] sm:text-xs font-bold shadow-xs select-none whitespace-nowrap shrink-0"
                title={t('ለተማሪዎች ማተምና ማውረድ አልተፈቀደም (በጽሕፈት ቤት ብቻ ይታተማል)', 'Restricted to administration')}
              >
                <Lock className="w-4 h-4 text-rose-400 shrink-0" />
                <span>{t('ፒዲኤፍ ማተም ታግዷል', 'PDF Print Locked')}</span>
              </div>
            ) : (
              <>
                <button
                  type="button"
                  onClick={handleDownloadPdf}
                  disabled={isExportingPdf}
                  className="bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] sm:text-xs px-3 sm:px-3.5 py-2 min-h-[38px] rounded-xl font-bold transition-colors flex items-center gap-1.5 cursor-pointer shadow-sm disabled:opacity-60 whitespace-nowrap shrink-0"
                >
                  {isExportingPdf ? (
                    <Loader2 className="w-4 h-4 animate-spin text-white shrink-0" />
                  ) : (
                    <Download className="w-4 h-4 text-white shrink-0" />
                  )}
                  <span>{isExportingPdf ? t('ፒዲኤፍ እየተዘጋጀ...', 'Preparing PDF...') : t('PDF አውርድ', 'Download PDF')}</span>
                </button>

                <button
                  type="button"
                  onClick={handleDownloadCSV}
                  className="bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] sm:text-xs px-3 py-2 min-h-[38px] rounded-xl font-bold transition-colors flex items-center gap-1.5 cursor-pointer border border-slate-700 whitespace-nowrap shrink-0"
                >
                  <Download className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  <span>CSV</span>
                </button>

                <button
                  type="button"
                  onClick={handlePrint}
                  className="bg-emerald-700 hover:bg-emerald-800 text-white text-[11px] sm:text-xs px-3 sm:px-3.5 py-2 min-h-[38px] rounded-xl font-bold shadow-md transition-colors flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Printer className="w-4 h-4 text-amber-300 shrink-0" />
                  <span>{t('አትም (Print)', 'Print')}</span>
                </button>
              </>
            )}

            <button
              type="button"
              onClick={onClose}
              className="text-slate-300 hover:text-white p-2 min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl hover:bg-white/10 transition-colors cursor-pointer"
              aria-label={t('ዝጋ', 'Close')}
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {!isStudentViewer && (
          <div className="bg-slate-800 text-slate-200 px-3.5 sm:px-6 py-2 flex flex-wrap items-center justify-between gap-2 border-b border-slate-700 text-xs no-print shrink-0">
            <label className="flex items-center gap-2 font-bold">
              <span className="text-amber-400 whitespace-nowrap">
                {t('የተማሪ መመረቂያ ቀን፦', 'Student Graduation Date:')}
              </span>
              <input
                type="text"
                value={graduationDate}
                onChange={(e) => setGraduationDate(e.target.value)}
                placeholder={t('ምሳሌ፡ ሐምሌ 30/2018 ዓ.ም', 'e.g. July 27, 2026')}
                className="bg-white text-slate-950 text-xs font-semibold px-2.5 py-1 rounded-lg border border-slate-500 w-48 sm:w-56"
              />
            </label>
            <span className="text-[11px] text-slate-300 font-semibold hidden sm:inline tabular-nums">
              {t('አጠቃላይ CGPA:', 'Cumulative CGPA:')}{' '}
              <strong className="text-amber-300 font-mono">{builtTranscript.finalCgpa}</strong>
              {' · '}
              {t('ጠቅላላ ክሬዲት:', 'Total Credits:')}{' '}
              <strong className="text-white font-mono">{builtTranscript.totalCredits}</strong>
            </span>
          </div>
        )}

        {/* Text, Logo & Stamp Size Adjustment Bar */}
        <div className="bg-slate-800/95 text-slate-200 px-3.5 sm:px-6 py-1.5 flex flex-wrap items-center gap-x-4 gap-y-1.5 border-b border-slate-700 text-[11px] no-print shrink-0">
          <div className="flex items-center gap-1.5">
            <span className="text-slate-300 font-bold">{t('የጽሑፍ መጠን፦', 'Text Size:')}</span>
            <div className="inline-flex items-center rounded-lg border border-slate-600 bg-slate-900 overflow-hidden">
              <button
                type="button"
                onClick={() => stepLevel(setTextSizeLevel, -1)}
                disabled={textSizeLevel <= 1}
                className="px-2 py-0.5 font-black text-white hover:bg-slate-700 disabled:opacity-40 cursor-pointer"
              >
                −
              </button>
              <span className="px-2 py-0.5 font-mono font-bold text-amber-300 tabular-nums">
                {(['85%', '100%', '115%', '130%', '145%'] as const)[textSizeLevel - 1]}
              </span>
              <button
                type="button"
                onClick={() => stepLevel(setTextSizeLevel, 1)}
                disabled={textSizeLevel >= 5}
                className="px-2 py-0.5 font-black text-white hover:bg-slate-700 disabled:opacity-40 cursor-pointer"
              >
                +
              </button>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <span className="text-slate-300 font-bold">{t('የሎጎ መጠን፦', 'Logo Size:')}</span>
            <div className="inline-flex items-center rounded-lg border border-slate-600 bg-slate-900 overflow-hidden">
              <button
                type="button"
                onClick={() => stepLevel(setLogoSizeLevel, -1)}
                disabled={logoSizeLevel <= 1}
                className="px-2 py-0.5 font-black text-white hover:bg-slate-700 disabled:opacity-40 cursor-pointer"
              >
                −
              </button>
              <span className="px-2 py-0.5 font-mono font-bold text-emerald-300 tabular-nums">
                {([48, 64, 80, 96, 112] as const)[logoSizeLevel - 1]}px
              </span>
              <button
                type="button"
                onClick={() => stepLevel(setLogoSizeLevel, 1)}
                disabled={logoSizeLevel >= 5}
                className="px-2 py-0.5 font-black text-white hover:bg-slate-700 disabled:opacity-40 cursor-pointer"
              >
                +
              </button>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <span className="text-slate-300 font-bold">{t('የማኅተም መጠን፦', 'Stamp Size:')}</span>
            <div className="inline-flex items-center rounded-lg border border-slate-600 bg-slate-900 overflow-hidden">
              <button
                type="button"
                onClick={() => stepLevel(setStampSizeLevel, -1)}
                disabled={stampSizeLevel <= 1}
                className="px-2 py-0.5 font-black text-white hover:bg-slate-700 disabled:opacity-40 cursor-pointer"
              >
                −
              </button>
              <span className="px-2 py-0.5 font-mono font-bold text-indigo-300 tabular-nums">
                {([64, 80, 96, 112, 128] as const)[stampSizeLevel - 1]}px
              </span>
              <button
                type="button"
                onClick={() => stepLevel(setStampSizeLevel, 1)}
                disabled={stampSizeLevel >= 5}
                className="px-2 py-0.5 font-black text-white hover:bg-slate-700 disabled:opacity-40 cursor-pointer"
              >
                +
              </button>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setShowStamp((p) => !p)}
            className={`px-2.5 py-0.5 rounded-lg font-bold border transition-colors cursor-pointer ${
              showStamp
                ? 'bg-emerald-700/80 text-white border-emerald-500'
                : 'bg-slate-900 text-slate-400 border-slate-600'
            }`}
          >
            {showStamp ? t('የትምህርት ቤቱ ማኅተም: አለ', 'School Seal: ON') : t('የትምህርት ቤቱ ማኅተም: ጠፍቷል', 'School Seal: OFF')}
          </button>
        </div>

        {/* Printable Bilingual Official Transcript Document */}
        <div className="flex-1 p-2.5 sm:p-6 bg-slate-100/70 overflow-x-auto overflow-y-auto print:max-h-none print:overflow-visible print:p-0">
          <div className="md:hidden text-[11px] font-bold text-slate-700 bg-amber-50 border border-amber-200 rounded-xl px-3 py-1.5 mb-2 text-center no-print">
            {t('ሰነዱን ሙሉ ለማየት ወደ ጎን እና ወደ ታች ያንሸራትቱ', 'Scroll horizontally and vertically to view full document')}
          </div>

          {!allowPdfPrint && (
            <div className="max-w-[210mm] mx-auto mb-3 p-3 bg-rose-50 border-2 border-rose-300 rounded-2xl text-xs text-rose-950 flex items-center gap-2.5 font-bold no-print shadow-xs">
              <Lock className="w-4 h-4 text-rose-600 flex-shrink-0" />
              <span>
                {t(
                  'ይፋዊ ማሳሰቢያ፦ የዚህ የተሟላ የምረቃ ትራንስክሪፕት ሰነድ በፒዲኤፍ ማተም ወይም ማውረድ አልተፈቀደም። ሰነዱን ማየት ብቻ ይችላሉ፤ ይፋዊ የታተመ ሰነድ ከዋናው ጽሕፈት ቤት ይሰጣል።',
                  'Notice: PDF printing and downloading of this consolidated transcript are disabled for student view. Official copies are issued by the Administration.'
                )}
              </span>
            </div>
          )}

          <OfficialTranscriptDocument
            id="printable-graduation-transcript"
            student={student}
            semesters={builtTranscript.semesters}
            currentYear={currentYear}
            churchLogo={churchLogo}
            officialConfig={officialConfig}
            isBwMode={isBwMode}
            docLang={docLang}
            orientation={orientation}
            graduationDate={graduationDate}
            textSizeLevel={textSizeLevel}
            logoSizeLevel={logoSizeLevel}
            stampSizeLevel={stampSizeLevel}
            showStamp={showStamp}
            documentSubtitleAm="የተማሪ ትራንስክሪፕት (የተማሪ ቅጂ)"
            documentSubtitleEn="STUDENT TRANSCRIPT (STUDENT COPY)"
          />
        </div>
      </div>
    </div>
  );
};
