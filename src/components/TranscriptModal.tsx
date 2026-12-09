import React, { useState, useMemo, useEffect } from 'react';
import { X, Printer, Download, Loader2, Lock } from 'lucide-react';
import { Course, GradeBreakdown, OfficialSignaturesConfig, Student } from '../types.ts';
import { downloadElementAsPdf, printElementDirectly } from '../utils/pdfExport.ts';
import { buildStudentTranscriptData } from '../utils/transcriptBuilder.ts';
import {
  OfficialTranscriptDocument,
  type TranscriptDocumentLanguage,
  type TranscriptOrientation,
  type TranscriptScaleLevel
} from './OfficialTranscriptDocument.tsx';
import { useLanguage, formatCalendarYear, formatSemester } from '../utils/i18n.tsx';

interface TranscriptModalProps {
  student: Student;
  courses: Course[];
  grades: Record<string, GradeBreakdown>;
  currentYear: string;
  currentSemester: string;
  onClose: () => void;
  churchLogo?: string;
  officialConfig?: OfficialSignaturesConfig;
  allowPdfPrint?: boolean;
  isStudentViewer?: boolean;
  initialYear?: string;
  initialSemester?: string;
}

export const TranscriptModal: React.FC<TranscriptModalProps> = ({
  student,
  courses,
  grades,
  currentYear,
  currentSemester,
  onClose,
  churchLogo,
  officialConfig,
  allowPdfPrint = true,
  isStudentViewer = false,
  initialYear,
  initialSemester
}) => {
  const { lang, t } = useLanguage();

  const builtTranscript = useMemo(
    () =>
      buildStudentTranscriptData({
        student,
        allCourses: courses,
        grades,
        currentYear,
        currentSemester
      }),
    [student, courses, grades, currentYear, currentSemester]
  );

  // Default to ALL semesters (exact official 2-column transcript format), unless an explicit term was requested
  const [selectedTermKey, setSelectedTermKey] = useState<string>(() => {
    if (initialYear && initialSemester) {
      const target = `${initialYear}_${initialSemester}`;
      if (builtTranscript.semesters.some((s) => s.key === target)) {
        return target;
      }
    }
    return 'ALL';
  });

  useEffect(() => {
    if (initialYear && initialSemester) {
      const target = `${initialYear}_${initialSemester}`;
      if (builtTranscript.semesters.some((s) => s.key === target)) {
        setSelectedTermKey(target);
        return;
      }
    }
    setSelectedTermKey('ALL');
  }, [student.uid, initialYear, initialSemester]);

  const displayedSemesters = useMemo(() => {
    if (selectedTermKey === 'ALL') {
      return builtTranscript.semesters;
    }
    const found = builtTranscript.semesters.filter((s) => s.key === selectedTermKey);
    return found.length > 0 ? found : builtTranscript.semesters;
  }, [builtTranscript.semesters, selectedTermKey]);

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
      const termTag = selectedTermKey === 'ALL' ? 'Full_Transcript' : selectedTermKey;
      const filename = `Student_Transcript_${student.id || student.name}_${termTag}_${orientation}.pdf`;
      await downloadElementAsPdf('printable-transcript-content', filename, {
        orientation,
        fitToSinglePage: true
      });
    } finally {
      setIsExportingPdf(false);
    }
  };

  const handlePrint = () => {
    if (!allowPdfPrint) return;
    printElementDirectly('printable-transcript-content', {
      orientation,
      fitToSinglePage: true
    });
  };

  const documentSubtitleAm =
    selectedTermKey === 'ALL'
      ? 'የተማሪ ትራንስክሪፕት (የተማሪ ቅጂ)'
      : `የ${formatCalendarYear(selectedTermKey.split('_')[0], 'am')} ${formatSemester(selectedTermKey.split('_')[1], 'am')} ትራንስክሪፕት`;
  const documentSubtitleEn =
    selectedTermKey === 'ALL'
      ? 'STUDENT TRANSCRIPT (STUDENT COPY)'
      : `STUDENT TRANSCRIPT (${selectedTermKey.split('_')[0]} E.C. ${formatSemester(selectedTermKey.split('_')[1], 'en').toUpperCase()})`;

  return (
    <div className="fixed inset-0 bg-slate-950/70 backdrop-blur-xs z-50 flex items-center justify-center p-1.5 sm:p-4 overflow-hidden">
      <div
        className={`bg-white rounded-2xl sm:rounded-3xl shadow-2xl w-full max-h-[95vh] flex flex-col overflow-hidden border border-slate-300 ${
          orientation === 'landscape' ? 'max-w-7xl' : 'max-w-5xl'
        }`}
      >
        {/* Modal Toolbar (hidden when printed) */}
        <div className="bg-slate-900 text-white px-3.5 py-3 sm:px-6 sm:py-4 flex flex-wrap justify-between items-center gap-2.5 sm:gap-3 no-print border-b border-slate-800 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <Printer className="w-5 h-5 text-amber-400 shrink-0" />
            <h3 className="font-bold text-xs sm:text-sm truncate">
              {t('የተማሪ ትራንስክሪፕት ቅድመ-እይታ (Student Transcript)', 'Student Transcript Preview')}
            </h3>
            {isStudentViewer && !allowPdfPrint && (
              <span className="bg-rose-500/20 text-rose-300 border border-rose-500/40 text-[10px] px-2 py-0.5 rounded font-bold whitespace-nowrap shrink-0">
                {t('ቅድመ-እይታ ብቻ', 'Preview Only')}
              </span>
            )}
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
                  className="bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] sm:text-xs px-3 sm:px-3.5 py-2 min-h-[38px] rounded-xl font-bold shadow-sm transition-colors flex items-center gap-1.5 cursor-pointer disabled:opacity-60 whitespace-nowrap shrink-0"
                  title={t('ትራንስክሪፕቱን በፒዲኤፍ (.pdf) ፋይል በቀጥታ አውርድ', 'Download transcript as PDF')}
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
                  onClick={handlePrint}
                  className="bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] sm:text-xs px-3 sm:px-3.5 py-2 min-h-[38px] rounded-xl font-bold shadow-sm transition-colors flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Printer className="w-4 h-4 shrink-0" />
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

        {/* Full vs Single-Semester Switcher Bar */}
        <div className="bg-slate-800 text-slate-200 px-3.5 sm:px-6 py-2.5 flex flex-wrap items-center justify-between gap-2 border-b border-slate-700 text-xs no-print shrink-0">
          <div className="flex flex-col sm:flex-row sm:items-center gap-2 w-full md:w-auto min-w-0">
            <span className="text-amber-400 font-bold text-[11px] sm:text-xs shrink-0">
              {t('የትራንስክሪፕት እይታ ምረጥ፦', 'Transcript Scope:')}
            </span>
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5 max-w-full">
              <button
                type="button"
                onClick={() => setSelectedTermKey('ALL')}
                className={`px-3 py-1.5 min-h-[36px] rounded-xl font-bold text-xs transition-all cursor-pointer border whitespace-nowrap shrink-0 ${
                  selectedTermKey === 'ALL'
                    ? 'bg-amber-400 text-slate-950 border-amber-300 ring-2 ring-amber-300/40'
                    : 'bg-slate-900/90 text-slate-300 border-slate-700 hover:bg-slate-700 hover:text-white'
                }`}
              >
                {t(`ሁሉም ሴሚስተሮች (${builtTranscript.semesters.length})`, `All Semesters (${builtTranscript.semesters.length})`)}
              </button>

              {builtTranscript.semesters.map((term) => {
                const isActive = selectedTermKey === term.key;
                return (
                  <button
                    key={term.key}
                    type="button"
                    onClick={() => setSelectedTermKey(term.key)}
                    className={`px-3 py-1.5 min-h-[36px] rounded-xl font-bold text-xs transition-all cursor-pointer border whitespace-nowrap shrink-0 ${
                      isActive
                        ? 'bg-amber-400 text-slate-950 border-amber-300 ring-2 ring-amber-300/40'
                        : 'bg-slate-900/90 text-slate-300 border-slate-700 hover:bg-slate-700 hover:text-white'
                    }`}
                  >
                    {lang === 'en' ? term.headingEn : term.headingAm}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 ml-auto shrink-0">
            {!isStudentViewer && (
              <label className="flex items-center gap-1.5 text-[11px] font-bold text-slate-200">
                <span className="whitespace-nowrap text-amber-300">
                  {t('መመረቂያ ቀን፦', 'Grad. Date:')}
                </span>
                <input
                  type="text"
                  value={graduationDate}
                  onChange={(e) => setGraduationDate(e.target.value)}
                  placeholder={t('ምሳሌ፡ ሐምሌ 30/2018', 'e.g. July 27, 2026')}
                  className="bg-white text-slate-950 text-xs font-semibold px-2.5 py-1 rounded-lg border border-slate-500 w-40 sm:w-44"
                />
              </label>
            )}
            <span className="text-[11px] text-slate-300 font-semibold hidden md:inline shrink-0 tabular-nums">
              {t('አጠቃላይ CGPA፦', 'Overall CGPA:')}{' '}
              <strong className="text-amber-300 font-mono">{builtTranscript.finalCgpa}</strong>
              {' · '}
              {t('ክሬዲት፦', 'Cr.hr:')}{' '}
              <strong className="text-white font-mono">{builtTranscript.totalCredits}</strong>
            </span>
          </div>
        </div>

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
                  'ይፋዊ ማሳሰቢያ፦ የትራንስክሪፕት ሰነዱን ማየት ተፈቅዶልዎታል፤ ነገር ግን በፒዲኤፍ ማተም ወይም ማውረድ አልተፈቀደም። ይፋዊ የታተመ ሰነድ ከጽሕፈት ቤት በዋና ማኅተም ታትሞ ይሰጣል።',
                  'Notice: You are permitted to view this transcript preview, but PDF printing/downloading is disabled. Official stamped copies are issued by the Registrar Office.'
                )}
              </span>
            </div>
          )}

          <OfficialTranscriptDocument
            id="printable-transcript-content"
            student={student}
            semesters={displayedSemesters}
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
            documentSubtitleAm={documentSubtitleAm}
            documentSubtitleEn={documentSubtitleEn}
          />
        </div>
      </div>
    </div>
  );
};
