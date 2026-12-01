import React, { useState, useEffect } from 'react';
import { UserPlus, Edit3, X, Mail, Phone } from 'lucide-react';
import { ProgramType, Student } from '../types.ts';
import { useLanguage, formatProgram, formatGender, formatYearLevel } from '../utils/i18n.tsx';
import {
  buildCanonicalStudentUid,
  formatProgramPrefixedStudentId,
  transliterateAmharicNameToEnglish
} from '../utils/studentIdentity.ts';

interface StudentModalProps {
  existingUids: string[];
  studentToEdit?: Student | null;
  onClose: () => void;
  onSave: (student: Student) => void;
  showNotify: (msg: string, type?: 'success' | 'error' | 'warning' | 'info') => void;
}

export const StudentModal: React.FC<StudentModalProps> = ({
  existingUids,
  studentToEdit,
  onClose,
  onSave,
  showNotify
}) => {
  const { lang, t } = useLanguage();
  const isEdit = !!studentToEdit;

  const [id, setId] = useState(
    studentToEdit?.id ? formatProgramPrefixedStudentId(studentToEdit.id, studentToEdit.program) : ''
  );
  const [name, setName] = useState(studentToEdit?.name || '');
  const [nameEn, setNameEn] = useState(
    studentToEdit?.nameEn || (studentToEdit?.name ? transliterateAmharicNameToEnglish(studentToEdit.name) : '')
  );
  const [nameEnTouched, setNameEnTouched] = useState<boolean>(Boolean(studentToEdit?.nameEn));
  const [gender, setGender] = useState<'ወንድ' | 'ሴት'>(studentToEdit?.gender || 'ወንድ');
  const [program, setProgram] = useState<ProgramType>(studentToEdit?.program || 'Degree');
  const [admissionYear, setAdmissionYear] = useState(studentToEdit?.admissionYear || '2019');
  const [currentStudyYear, setCurrentStudyYear] = useState<number>(studentToEdit?.currentStudyYear || 1);
  const [degreeTrack, setDegreeTrack] = useState<'2_YEAR' | '3_YEAR'>(studentToEdit?.degreeTrack || '3_YEAR');
  const [priorDiploma, setPriorDiploma] = useState(studentToEdit?.priorDiploma || false);
  const [graduationStatus, setGraduationStatus] = useState<'ACTIVE' | 'CANDIDATE' | 'GRADUATED'>(studentToEdit?.graduationStatus || 'ACTIVE');
  const [email, setEmail] = useState(studentToEdit?.email || '');
  const [phone, setPhone] = useState(studentToEdit?.phone || '');

  useEffect(() => {
    if (studentToEdit) {
      setId(formatProgramPrefixedStudentId(studentToEdit.id || '', studentToEdit.program));
      setName(studentToEdit.name || '');
      setNameEn(studentToEdit.nameEn || transliterateAmharicNameToEnglish(studentToEdit.name || ''));
      setNameEnTouched(Boolean(studentToEdit.nameEn));
      setGender(studentToEdit.gender || 'ወንድ');
      setProgram(studentToEdit.program || 'Degree');
      setAdmissionYear(studentToEdit.admissionYear || '2019');
      setCurrentStudyYear(studentToEdit.currentStudyYear || 1);
      setDegreeTrack(studentToEdit.degreeTrack || '3_YEAR');
      setPriorDiploma(studentToEdit.priorDiploma || false);
      setGraduationStatus(studentToEdit.graduationStatus || 'ACTIVE');
      setEmail(studentToEdit.email || '');
      setPhone(studentToEdit.phone || '');
    }
  }, [studentToEdit]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const rawId = id.trim();
    const cleanName = name.trim();

    if (!rawId || !cleanName) {
      showNotify(t('እባክዎ ሙሉ መረጃዎችን ያስገቡ!', 'Please fill in all required fields!'), 'error');
      return;
    }

    const prefixedId = formatProgramPrefixedStudentId(rawId, program);
    const cleanNameEn = nameEn.trim() || transliterateAmharicNameToEnglish(cleanName);
    const targetUid = isEdit ? studentToEdit.uid : buildCanonicalStudentUid(prefixedId, program);

    if (!isEdit && existingUids.includes(targetUid)) {
      showNotify(
        t(
          `ይህ የተማሪ መለያ ቁጥር (${prefixedId}) በ${program} ፕሮግራም አስቀድሞ ተመዝግቧል!`,
          `Student ID (${prefixedId}) is already registered in the ${program} program!`
        ),
        'error'
      );
      return;
    }

    const cleanEmail = email.trim();
    const cleanPhone = phone.trim();
    if (cleanEmail && !/^[^\s@<>()[\]\\,;:\s@"]+@(?:[a-zA-Z0-9-]+\.)+[a-zA-Z]{2,}$/.test(cleanEmail)) {
      showNotify(t('እባክዎ ትክክለኛ የኢሜይል አድራሻ ያስገቡ!', 'Please enter a valid email address!'), 'error');
      return;
    }

    onSave({
      ...(studentToEdit || {}),
      uid: targetUid,
      id: prefixedId,
      name: cleanName,
      nameEn: cleanNameEn || undefined,
      gender,
      program,
      admissionYear,
      currentStudyYear,
      degreeTrack: program === 'Degree' ? degreeTrack : undefined,
      priorDiploma: program === 'Degree' ? priorDiploma : false,
      graduationStatus,
      email: cleanEmail || undefined,
      phone: cleanPhone || undefined
    });
  };

  return (
    <div className="fixed inset-0 bg-slate-950/70 backdrop-blur-xs z-50 flex items-center justify-center p-3 sm:p-4 no-print overflow-y-auto">
      <div className="bg-white rounded-3xl shadow-2xl max-w-md w-full overflow-hidden border border-slate-200 max-h-[92vh] flex flex-col my-auto">
        <div className="bg-emerald-950 text-white p-4.5 flex justify-between items-center shrink-0">
          <div className="flex items-center gap-2">
            {isEdit ? <Edit3 className="w-4.5 h-4.5 text-amber-400" /> : <UserPlus className="w-4.5 h-4.5 text-amber-400" />}
            <h3 className="font-bold text-sm">
              {isEdit
                ? t(`የተማሪ መረጃ ማስተካከያ - ${studentToEdit.name}`, `Edit Student — ${studentToEdit.nameEn || studentToEdit.name}`)
                : t('አዲስ ተማሪ መመዝገቢያ (Register Student)', 'Register New Student')}
            </h3>
          </div>
          <button onClick={onClose} className="text-slate-400 hover:text-white cursor-pointer p-1">
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 sm:p-6 space-y-3.5 text-xs overflow-y-auto flex-1">
          <div>
            <label className="block font-bold text-slate-700 mb-1">{t('የትምህርት ፕሮግራም', 'Academic Program')}</label>
            <select
              value={program}
              onChange={(e) => {
                const p = e.target.value as ProgramType;
                setProgram(p);
                if (id.trim()) {
                  setId(formatProgramPrefixedStudentId(id, p));
                }
                if (p === 'Diploma') {
                  setDegreeTrack('2_YEAR');
                  setPriorDiploma(false);
                }
              }}
              className="w-full p-2.5 border rounded-xl bg-slate-50 border-slate-300 font-semibold focus:ring-2 focus:ring-emerald-700"
            >
              <option value="Degree">{formatProgram('Degree', lang)} ({t('Degree Program — deg', 'Bachelor of Theology — deg')})</option>
              <option value="Diploma">{formatProgram('Diploma', lang)} ({t('2 ዓመት — dep', '2 Years — dep')})</option>
            </select>
          </div>

          {/* Degree Track Options */}
          {program === 'Degree' && (
            <div className="p-3 bg-indigo-50/70 border border-indigo-200 rounded-xl space-y-2">
              <label className="block font-bold text-indigo-950">{t('የድግሪ ትምህርት ዝግጅት / መንገድ፦', 'Degree Track:')}</label>
              <div className="space-y-1.5">
                <label className="flex items-center gap-2 cursor-pointer font-medium text-slate-800">
                  <input
                    type="radio"
                    name="degreeTrack"
                    checked={degreeTrack === '2_YEAR'}
                    onChange={() => {
                      setDegreeTrack('2_YEAR');
                      setPriorDiploma(true);
                    }}
                    className="text-indigo-600 focus:ring-indigo-500"
                  />
                  <span>{t('የ2 ዓመት ድግሪ (ቀድሞ የመጽሐፍ ቅዱስ ዲፕሎማ ያላቸው - 4 ሴሚስተር)', '2-Year Degree (Prior Bible Diploma — 4 Semesters)')}</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer font-medium text-slate-800">
                  <input
                    type="radio"
                    name="degreeTrack"
                    checked={degreeTrack === '3_YEAR'}
                    onChange={() => {
                      setDegreeTrack('3_YEAR');
                      setPriorDiploma(false);
                    }}
                    className="text-indigo-600 focus:ring-indigo-500"
                  />
                  <span>{t('መደበኛ የ3 ዓመት ድግሪ (5 ወይም 6 ሴሚስተር)', 'Regular 3-Year Degree (5–6 Semesters)')}</span>
                </label>
              </div>
            </div>
          )}

          <div>
            <label className="block font-bold text-slate-700 mb-1">
              {t('የመለያ ኮድ (Student ID No)', 'Student ID No.')}{' '}
              <span className="font-mono text-[10px] text-emerald-700">
                ({program === 'Degree' ? 'deg...' : 'dep...'})
              </span>
            </label>
            <input
              type="text"
              value={id}
              onChange={(e) => setId(e.target.value)}
              placeholder={program === 'Degree' ? t('ምሳሌ: deg201936', 'e.g., deg201936') : t('ምሳሌ: dep201929', 'e.g., dep201929')}
              required
              className="w-full p-2.5 border rounded-xl bg-slate-50 border-slate-300 font-mono font-bold focus:ring-2 focus:ring-emerald-700"
            />
            <p className="text-[10px] text-slate-500 mt-1">
              {t(
                `ለዲፕሎማ "dep"፣ ለድግሪ "deg" በራስ-ሰር ይጨመራል (ውጤት: ${id.trim() ? formatProgramPrefixedStudentId(id, program) : program === 'Degree' ? 'deg201936' : 'dep201929'})።`,
                `Diploma IDs auto-prefix with "dep" and Degree IDs with "deg" (Preview: ${id.trim() ? formatProgramPrefixedStudentId(id, program) : program === 'Degree' ? 'deg201936' : 'dep201929'}).`
              )}
            </p>
          </div>

          <div>
            <label className="block font-bold text-slate-700 mb-1">{t('የተማሪው ሙሉ ስም በአማርኛ (Amharic Full Name)', 'Student Full Name (Amharic)')}</label>
            <input
              type="text"
              value={name}
              onChange={(e) => {
                const nextAm = e.target.value;
                setName(nextAm);
                if (!nameEnTouched) {
                  setNameEn(transliterateAmharicNameToEnglish(nextAm));
                }
              }}
              placeholder={t('የተማሪውን ሙሉ ስም በአማርኛ ይጻፉ...', 'Enter student full name in Amharic...')}
              required
              className="w-full p-2.5 border rounded-xl bg-slate-50 border-slate-300 focus:ring-2 focus:ring-emerald-700 font-medium text-sm"
            />
          </div>

          <div>
            <label className="block font-bold text-slate-700 mb-1">{t('የተማሪው ሙሉ ስም በእንግሊዝኛ (English Full Name)', 'Student Full Name (English)')}</label>
            <input
              type="text"
              value={nameEn}
              onChange={(e) => {
                setNameEnTouched(true);
                setNameEn(e.target.value);
              }}
              placeholder={t('ምሳሌ: Asrat Daniel', 'e.g., Asrat Daniel')}
              className="w-full p-2.5 border rounded-xl bg-slate-50 border-slate-300 focus:ring-2 focus:ring-emerald-700 font-medium text-sm"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-bold text-slate-700 mb-1">{t('ጾታ', 'Gender')}</label>
              <select
                value={gender}
                onChange={(e) => setGender(e.target.value as any)}
                className="w-full p-2.5 border rounded-xl bg-slate-50 border-slate-300 font-semibold focus:ring-2 focus:ring-emerald-700"
              >
                <option value="ወንድ">{formatGender('ወንድ', lang)}</option>
                <option value="ሴት">{formatGender('ሴት', lang)}</option>
              </select>
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1">{t('የትምህርት ደረጃ', 'Study Year')}</label>
              <select
                value={currentStudyYear}
                onChange={(e) => setCurrentStudyYear(Number(e.target.value))}
                className="w-full p-2.5 border rounded-xl bg-slate-50 border-slate-300 font-semibold focus:ring-2 focus:ring-emerald-700"
              >
                <option value={1}>{formatYearLevel(1, lang)}</option>
                <option value={2}>{formatYearLevel(2, lang)}</option>
                {program === 'Degree' && <option value={3}>{formatYearLevel(3, lang)}</option>}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-bold text-slate-700 mb-1">{t('የገቡበት ዓ.ም (ኢ.ዘ.አ)', 'Admission Year (E.C.)')}</label>
              <input
                type="text"
                value={admissionYear}
                onChange={(e) => setAdmissionYear(e.target.value)}
                placeholder={t('ምሳሌ: 2018 ወይም 2019', 'e.g., 2018 or 2019')}
                required
                className="w-full p-2.5 border rounded-xl bg-slate-50 border-slate-300 font-mono font-bold focus:ring-2 focus:ring-emerald-700"
              />
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1">{t('የተማሪነት ሁኔታ', 'Enrollment Status')}</label>
              <select
                value={graduationStatus}
                onChange={(e) => setGraduationStatus(e.target.value as any)}
                className="w-full p-2.5 border rounded-xl bg-slate-50 border-slate-300 font-semibold focus:ring-2 focus:ring-emerald-700"
              >
                <option value="ACTIVE">{t('በመማር ላይ (Active)', 'Active Student')}</option>
                <option value="CANDIDATE">{t('ተማራቂ (Graduation Candidate)', 'Graduating Candidate')}</option>
                <option value="GRADUATED">{t('የተመረቀ (Graduated)', 'Graduated')}</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 bg-emerald-50/60 border border-emerald-200/80 rounded-2xl">
            <div>
              <label className="font-bold text-emerald-950 mb-1 flex items-center gap-1.5">
                <Mail className="w-3.5 h-3.5 text-emerald-700" />
                <span>{t('የተማሪ ኢሜይል (Email)', 'Student Email')}</span>
              </label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="student@example.com"
                className="w-full p-2.5 border rounded-xl bg-white border-emerald-300/80 focus:ring-2 focus:ring-emerald-700 font-medium"
              />
              <p className="text-[10px] text-emerald-800/80 mt-1">
                {t('መረጃዎችን በቀጥታ ለመላክ ያገለግላል', 'Used to send official school info directly')}
              </p>
            </div>

            <div>
              <label className="font-bold text-emerald-950 mb-1 flex items-center gap-1.5">
                <Phone className="w-3.5 h-3.5 text-emerald-700" />
                <span>{t('ስልክ ቁጥር (አማራጭ)', 'Phone (Optional)')}</span>
              </label>
              <input
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="09xxxxxxxx"
                className="w-full p-2.5 border rounded-xl bg-white border-emerald-300/80 focus:ring-2 focus:ring-emerald-700 font-mono"
              />
            </div>
          </div>

          <div className="sticky bottom-0 bg-white/95 backdrop-blur-xs pt-3 pb-1 border-t border-slate-100 flex justify-end gap-2 shrink-0 z-10">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 min-h-[42px] border rounded-xl hover:bg-slate-100 font-semibold text-slate-700 cursor-pointer"
            >
              {t('ሰርዝ', 'Cancel')}
            </button>
            <button
              type="submit"
              className="px-4 py-2.5 min-h-[42px] bg-emerald-800 hover:bg-emerald-900 text-white font-bold rounded-xl shadow-xs cursor-pointer flex items-center gap-1.5"
            >
              <span>{isEdit ? t('ለውጦችን አስቀምጥ', 'Save Changes') : t('መዝግብ', 'Register')}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
