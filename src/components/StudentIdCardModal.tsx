import React, { useState } from 'react';
import { X, Printer, Download, Loader2, ShieldCheck } from 'lucide-react';
import type { OfficialSignaturesConfig, Student } from '../types.ts';
import { CHURCH_LOGO } from '../assets/logo.ts';
import { is2018DiplomaEntrant } from '../utils/gradeCalculations.ts';
import { transliterateAmharicNameToEnglish } from '../utils/studentIdentity.ts';
import { downloadElementAsPdf, printElementDirectly } from '../utils/pdfExport.ts';
import { useLanguage } from '../utils/i18n.tsx';

interface StudentIdCardModalProps {
  student: Student;
  currentYear: string;
  photoUrl?: string;
  churchLogo?: string;
  officialConfig?: OfficialSignaturesConfig;
  allowPdfPrint?: boolean;
  onClose: () => void;
}

function formatOrdinalYearEnglish(yearNum: number): string {
  if (yearNum === 1) return '1st Year';
  if (yearNum === 2) return '2nd Year';
  if (yearNum === 3) return '3rd Year';
  return `${yearNum}th Year`;
}

export const StudentIdCardModal: React.FC<StudentIdCardModalProps> = ({
  student,
  currentYear,
  photoUrl,
  churchLogo,
  officialConfig,
  allowPdfPrint = true,
  onClose
}) => {
  const { t } = useLanguage();
  const [isDownloadingPdf, setIsDownloadingPdf] = useState(false);

  const effectiveLogo = churchLogo || CHURCH_LOGO;
  const amharicName = (student.name || '').trim();
  const englishName =
    (student.nameEn && student.nameEn.trim()) ||
    transliterateAmharicNameToEnglish(amharicName) ||
    amharicName;

  const is2018Dip = is2018DiplomaEntrant(student);
  const studyYearNum = is2018Dip
    ? Math.max(2, student.currentStudyYear || 2)
    : Math.max(1, student.currentStudyYear || 1);
  const studyYearAm = `${studyYearNum}ኛ ዓመት`;
  const studyYearEn = formatOrdinalYearEnglish(studyYearNum);
  const effectiveAcadYear = currentYear || '2019';

  const programAm = student.program === 'Degree' ? 'የዲግሪ መርሐ ግብር' : 'የዲፕሎማ መርሐ ግብር';
  const programEn = student.program === 'Degree' ? 'Degree Program' : 'Diploma Program';
  const genderAm = student.gender === 'ሴት' ? 'ሴት' : 'ወንድ';
  const genderEn = student.gender === 'ሴት' ? 'Female' : 'Male';

  const statusLine =
    student.graduationStatus === 'GRADUATED'
      ? 'ተመራቂ / Graduated'
      : student.graduationStatus === 'CANDIDATE' || is2018Dip
      ? 'የምረቃ እጩ ተማሪ / Graduating Candidate'
      : 'መደበኛ ተማሪ / Active Student';

  const deanNameAm = (officialConfig?.deanName || 'መ/ር ገላቲያ ድስታ').trim();
  const deanNameEn =
    (officialConfig?.deanNameEn && officialConfig.deanNameEn.trim()) ||
    transliterateAmharicNameToEnglish(deanNameAm) ||
    'Mr. Gelatiya Desta';

  const principalNameAm = (officialConfig?.principalName || 'ፓ/ር / ፕርንሲፓል').trim();
  const principalNameEn =
    (officialConfig?.principalNameEn && officialConfig.principalNameEn.trim()) ||
    'School Principal';

  const showStamp = Boolean(officialConfig?.showStamp);
  const stampSrc = officialConfig?.useChurchLogoAsStamp
    ? effectiveLogo
    : officialConfig?.stampImage || effectiveLogo;

  const handleDownloadPdf = async () => {
    if (!allowPdfPrint) return;
    setIsDownloadingPdf(true);
    try {
      const safeId = (student.id || student.uid || 'student').replace(/[^a-zA-Z0-9_-]/g, '_');
      await downloadElementAsPdf(
        'printable-student-id-card',
        `Student_ID_Card_${safeId}.pdf`,
        { orientation: 'landscape', scale: 2.5 }
      );
    } finally {
      setIsDownloadingPdf(false);
    }
  };

  const handlePrint = () => {
    if (!allowPdfPrint) return;
    printElementDirectly('printable-student-id-card', { orientation: 'landscape' });
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6 overflow-y-auto">
      <div className="bg-white border border-slate-200 rounded-2xl shadow-2xl w-full max-w-4xl overflow-hidden my-auto">
        {/* Top Modal Controls */}
        <div className="bg-slate-900 text-white px-4 sm:px-6 py-3.5 flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 no-print">
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="w-5 h-5 text-amber-400 shrink-0" />
            <div>
              <h2 className="text-sm sm:text-base font-extrabold tracking-tight">
                {t('የተማሪ መታወቂያ ካርድ (Student ID Card)', 'Official Student Identity Card')}
              </h2>
              <p className="text-[11px] text-slate-300 font-medium">
                {amharicName} · <span className="font-mono">{student.id}</span>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {allowPdfPrint && (
              <>
                <button
                  type="button"
                  onClick={handleDownloadPdf}
                  disabled={isDownloadingPdf}
                  className="min-h-[40px] inline-flex items-center gap-1.5 bg-amber-500 hover:bg-amber-400 disabled:opacity-60 text-slate-950 text-xs font-extrabold px-3.5 py-2 rounded-xl transition-colors cursor-pointer"
                >
                  {isDownloadingPdf ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Download className="w-4 h-4" />
                  )}
                  <span>{t('PDF አውርድ', 'Download PDF')}</span>
                </button>
                <button
                  type="button"
                  onClick={handlePrint}
                  className="min-h-[40px] inline-flex items-center gap-1.5 bg-emerald-700 hover:bg-emerald-600 text-white text-xs font-extrabold px-3.5 py-2 rounded-xl transition-colors cursor-pointer"
                >
                  <Printer className="w-4 h-4" />
                  <span>{t('አትም', 'Print')}</span>
                </button>
              </>
            )}
            <button
              type="button"
              onClick={onClose}
              className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 transition-colors cursor-pointer"
              aria-label="Close"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Printable ID Card Stage */}
        <div className="p-4 sm:p-8 bg-slate-100 flex items-center justify-center overflow-x-auto">
          <div
            id="printable-student-id-card"
            className="bg-white p-4 sm:p-6 flex items-center justify-center"
          >
            {/* CR80 Landscape Proportioned Card Frame */}
            <div className="w-[700px] max-w-full bg-[#fcfdfd] border-2 border-[#054d38] outline outline-1 outline-[#d49e1f] outline-offset-[-6px] shadow-md overflow-hidden text-slate-900">
              {/* Institutional Header Banner */}
              <div className="bg-[#053629] text-white px-5 py-3.5 border-b-4 border-[#d49e1f] flex items-center gap-4">
                <div className="w-16 h-16 rounded-full bg-white border-2 border-[#d49e1f] p-1 shrink-0 flex items-center justify-center overflow-hidden">
                  <img
                    src={effectiveLogo}
                    alt="School Logo"
                    className="w-full h-full object-contain"
                  />
                </div>
                <div className="flex-1 min-w-0 space-y-1">
                  <p className="text-[15px] font-black tracking-tight leading-snug text-white">
                    የብርብር ከተማ ቃለ ሕይወት ቤተ ክርስቲያን መጽሐፍ ቅዱስ ማሰልጠኛ ትምህርት ቤት
                  </p>
                  <p className="text-[11px] font-extrabold tracking-wide text-amber-300 uppercase">
                    BIRBIR CITY KALE HEYWET CHURCH BIBLE TRAINING SCHOOL
                  </p>
                  <div className="bg-[#054d38] border border-[#d49e1f]/70 px-3 py-1 text-center text-[11px] font-extrabold tracking-wider text-white">
                    የተማሪ መታወቂያ ካርድ &nbsp;|&nbsp; OFFICIAL STUDENT IDENTITY CARD
                  </div>
                </div>
              </div>

              {/* Card Main Body */}
              <div className="px-5 py-4 grid grid-cols-12 gap-5 items-start">
                {/* Left Column: Portrait + ID Box */}
                <div className="col-span-4 space-y-2.5">
                  <div className="aspect-[104/114] w-full bg-white border-2 border-[#0a7a59] p-1 flex items-center justify-center overflow-hidden">
                    {photoUrl ? (
                      <img
                        src={photoUrl}
                        alt={amharicName}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="w-full h-full bg-emerald-50 flex flex-col items-center justify-center text-emerald-900">
                        <span className="text-4xl font-black">{amharicName.charAt(0)}</span>
                        <span className="text-[10px] font-bold text-slate-500 mt-1">
                          ፎቶ / PHOTO
                        </span>
                      </div>
                    )}
                  </div>
                  <div className="bg-amber-50 border border-[#d49e1f] px-2.5 py-1.5 text-center">
                    <span className="block text-[9px] font-extrabold uppercase tracking-wider text-slate-600">
                      መለያ ቁጥር / ID NO.
                    </span>
                    <span className="block text-sm font-black font-mono tabular-nums text-[#053629] tracking-wide">
                      {student.id}
                    </span>
                  </div>
                </div>

                {/* Right Column: Bilingual Student Fields */}
                <div className="col-span-8 space-y-2.5">
                  <div className="border-b border-slate-200 pb-2">
                    <span className="block text-[9.5px] font-extrabold uppercase tracking-wider text-[#0a7a59]">
                      ሙሉ ስም / FULL NAME
                    </span>
                    <p className="text-[17px] font-black text-slate-900 leading-snug">
                      {amharicName}
                    </p>
                    <p className="text-xs font-extrabold uppercase tracking-wide text-slate-600">
                      {englishName}
                    </p>
                  </div>

                  <div className="border-b border-slate-200 pb-2">
                    <span className="block text-[9.5px] font-extrabold uppercase tracking-wider text-[#0a7a59]">
                      መርሐ ግብር / PROGRAM
                    </span>
                    <p className="text-xs font-extrabold text-slate-900">
                      {programAm} &nbsp;/&nbsp; {programEn}
                      {student.studyMode === 'SELECTIVE' ? ' (መርጦ / Selective)' : ''}
                    </p>
                  </div>

                  <div className="border-b border-slate-200 pb-2 grid grid-cols-12 gap-3">
                    <div className="col-span-8">
                      <span className="block text-[9.5px] font-extrabold uppercase tracking-wider text-[#0a7a59]">
                        አሁን ያለበት ዓመት / CURRENT YEAR
                      </span>
                      <p className="text-xs font-extrabold text-slate-900 tabular-nums">
                        {studyYearAm} ({effectiveAcadYear} ዓ.ም) &nbsp;/&nbsp; {studyYearEn} ({effectiveAcadYear} E.C.)
                      </p>
                    </div>
                    <div className="col-span-4">
                      <span className="block text-[9.5px] font-extrabold uppercase tracking-wider text-[#0a7a59]">
                        ጾታ / GENDER
                      </span>
                      <p className="text-xs font-extrabold text-slate-900">
                        {genderAm} / {genderEn}
                      </p>
                    </div>
                  </div>

                  <div className="pt-0.5">
                    <span className="text-[10.5px] font-bold text-slate-600">
                      ሁኔታ / STATUS: <strong className="text-slate-800">{statusLine}</strong>
                    </span>
                  </div>
                </div>
              </div>

              {/* Bottom Signature Strip: Dean & Principal in Amharic + English */}
              <div className="bg-[#f3f8f6] border-t-2 border-[#d49e1f] px-6 py-3 grid grid-cols-12 items-end gap-3 relative">
                {/* Left: Academic Dean Signature */}
                <div className="col-span-5 text-center">
                  <div className="h-9 flex items-end justify-center pb-0.5">
                    {officialConfig?.showDeanSignature !== false && officialConfig?.deanSignatureImage && (
                      <img
                        src={officialConfig.deanSignatureImage}
                        alt="Dean Signature"
                        className="max-h-9 object-contain"
                      />
                    )}
                  </div>
                  <div className="border-t border-[#054d38] pt-1">
                    <p className="text-[10px] font-black text-slate-900 truncate">
                      {deanNameAm} | {deanNameEn}
                    </p>
                    <p className="text-[9px] font-extrabold text-[#0a7a59]">
                      የዋና ዲን ፊርማ / Academic Dean Signature
                    </p>
                  </div>
                </div>

                {/* Center: Optional Official Stamp */}
                <div className="col-span-2 flex items-center justify-center">
                  {showStamp && (
                    <img
                      src={stampSrc}
                      alt="Official School Stamp"
                      className="w-14 h-14 object-contain opacity-85"
                    />
                  )}
                </div>

                {/* Right: Principal Signature */}
                <div className="col-span-5 text-center">
                  <div className="h-9 flex items-end justify-center pb-0.5">
                    {officialConfig?.showPrincipalSignature !== false && officialConfig?.principalSignatureImage && (
                      <img
                        src={officialConfig.principalSignatureImage}
                        alt="Principal Signature"
                        className="max-h-9 object-contain"
                      />
                    )}
                  </div>
                  <div className="border-t border-[#054d38] pt-1">
                    <p className="text-[10px] font-black text-slate-900 truncate">
                      {principalNameAm} | {principalNameEn}
                    </p>
                    <p className="text-[9px] font-extrabold text-[#0a7a59]">
                      የፕርንሲፓል ፊርማ / Principal Signature
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
