import React, { useMemo, useState } from 'react';
import {
  Award,
  BookOpen,
  Building2,
  CheckCircle2,
  Download,
  Edit3,
  Eye,
  FileCheck2,
  FileText,
  GraduationCap,
  Image as ImageIcon,
  Mail,
  Phone,
  Plus,
  Search,
  Send,
  Trash2,
  Upload,
  UserPlus,
  Users,
  X
} from 'lucide-react';
import {
  Course,
  TeacherDocument,
  TeacherDocumentMime,
  TeacherDocumentType,
  TeacherProfile
} from '../types.ts';
import { compressImage } from '../utils/imageCompressor.ts';
import { isSafeTeacherDocumentDataUrl, makeTeacherProfileId } from '../services/firebaseSync.ts';
import { SchoolEmailRecipient } from '../utils/clientContext.ts';
import { formatCourseTitle, useLanguage } from '../utils/i18n.tsx';
import { SendEmailModal } from './SendEmailModal.tsx';
import { InstructorAssignmentEmailModal } from './InstructorAssignmentEmailModal.tsx';

interface TeacherProfilesManagerProps {
  teachers: string[];
  courses: Course[];
  teacherProfiles: TeacherProfile[];
  onSaveTeacherProfile: (profile: TeacherProfile) => Promise<void> | void;
  onOpenAddTeacher?: () => void;
  portalRole: 'ADMIN' | 'DEAN';
  senderName: string;
  availableYears?: string[];
  currentYear?: string;
  currentSemester?: string;
  showNotify: (msg: string, type?: 'success' | 'error' | 'warning' | 'info') => void;
}

const DOC_TYPE_LABELS: Record<TeacherDocumentType, { am: string; en: string }> = {
  DEGREE: { am: 'የዲግሪ ሰርተፊኬት (Degree)', en: 'Degree Certificate' },
  DIPLOMA: { am: 'የዲፕሎማ ሰነድ (Diploma)', en: 'Diploma Certificate' },
  TRANSCRIPT: { am: 'የትምህርት ትራንስክሪፕት (Transcript)', en: 'Academic Transcript' },
  CERTIFICATE: { am: 'የሥልጠና / የምስክር ወረቀት', en: 'Training Certificate' },
  CV: { am: 'የሕይወት ታሪክ (CV)', en: 'Curriculum Vitae (CV)' },
  OTHER: { am: 'ሌላ የትምህርት ሰነድ', en: 'Other Credential' }
};

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 KB';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const TeacherProfilesManager: React.FC<TeacherProfilesManagerProps> = ({
  teachers,
  courses,
  teacherProfiles,
  onSaveTeacherProfile,
  onOpenAddTeacher,
  portalRole,
  senderName,
  availableYears = ['2018', '2019', '2020', '2021', '2022', '2023', '2024', '2025'],
  currentYear = '2019',
  currentSemester = '1',
  showNotify
}) => {
  const { lang, t } = useLanguage();
  const [searchTerm, setSearchTerm] = useState('');
  const [filterMode, setFilterMode] = useState<'ALL' | 'WITH_DOCS' | 'MISSING_INFO' | 'WITH_EMAIL'>('ALL');

  // Edit profile modal state
  const [editingProfile, setEditingProfile] = useState<TeacherProfile | null>(null);
  const [docTitleInput, setDocTitleInput] = useState('');
  const [docTypeInput, setDocTypeInput] = useState<TeacherDocumentType>('DEGREE');
  const [isProcessingUpload, setIsProcessingUpload] = useState(false);
  const [isSavingProfile, setIsSavingProfile] = useState(false);

  // Document preview modal
  const [previewDoc, setPreviewDoc] = useState<{ teacherName: string; doc: TeacherDocument } | null>(null);

  // Send Email Modal (general email) & Selective Assignment Email Modal (year/course picker)
  const [emailModalState, setEmailModalState] = useState<{
    recipients: SchoolEmailRecipient[];
    initialSubject?: string;
    initialMessage?: string;
  } | null>(null);
  const [selectiveScheduleTeacher, setSelectiveScheduleTeacher] = useState<string | null>(null);

  const validTeachers = useMemo(
    () => teachers.filter((tr) => tr && !tr.includes('—')),
    [teachers]
  );

  const profileByTeacherName = useMemo(() => {
    const map = new Map<string, TeacherProfile>();
    teacherProfiles.forEach((p) => {
      if (p && p.teacherName) {
        map.set(p.teacherName.trim(), p);
      }
    });
    return map;
  }, [teacherProfiles]);

  const enrichedRows = useMemo(() => {
    return validTeachers.map((teacherName) => {
      const existing = profileByTeacherName.get(teacherName.trim());
      const profile: TeacherProfile = existing || {
        id: makeTeacherProfileId(teacherName),
        teacherName,
        graduatedSchool: '',
        documents: [],
        updatedAtIso: new Date().toISOString(),
        updatedAtMs: 1
      };
      const assignedCourses = courses.filter((c) => c.teacher === teacherName);
      return { teacherName, profile, assignedCourses, hasSavedRecord: Boolean(existing) };
    });
  }, [validTeachers, profileByTeacherName, courses]);

  const stats = useMemo(() => {
    const withSchool = enrichedRows.filter((r) => r.profile.graduatedSchool.trim().length > 0).length;
    const withDocs = enrichedRows.filter((r) => r.profile.documents.length > 0).length;
    const withEmail = enrichedRows.filter((r) => Boolean(r.profile.email && r.profile.email.trim())).length;
    const totalDocs = enrichedRows.reduce((acc, r) => acc + r.profile.documents.length, 0);
    return { total: enrichedRows.length, withSchool, withDocs, withEmail, totalDocs };
  }, [enrichedRows]);

  const filteredRows = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return enrichedRows.filter(({ teacherName, profile, assignedCourses }) => {
      const matchesSearch =
        !q ||
        teacherName.toLowerCase().includes(q) ||
        profile.graduatedSchool.toLowerCase().includes(q) ||
        (profile.qualification || '').toLowerCase().includes(q) ||
        (profile.fieldOfStudy || '').toLowerCase().includes(q) ||
        (profile.email || '').toLowerCase().includes(q) ||
        assignedCourses.some((c) => formatCourseTitle(c.name, lang).toLowerCase().includes(q));

      if (!matchesSearch) return false;
      if (filterMode === 'WITH_DOCS') return profile.documents.length > 0;
      if (filterMode === 'MISSING_INFO') return !profile.graduatedSchool.trim() || profile.documents.length === 0;
      if (filterMode === 'WITH_EMAIL') return Boolean(profile.email && profile.email.trim());
      return true;
    });
  }, [enrichedRows, searchTerm, filterMode, lang]);

  const openEditModal = (teacherName: string, existing?: TeacherProfile) => {
    const base: TeacherProfile = existing
      ? {
          ...existing,
          documents: [...(existing.documents || [])]
        }
      : {
          id: makeTeacherProfileId(teacherName),
          teacherName,
          email: '',
          phone: '',
          photoUrl: '',
          graduatedSchool: '',
          qualification: '',
          fieldOfStudy: '',
          graduationYear: '',
          bio: '',
          documents: [],
          updatedAtIso: new Date().toISOString(),
          updatedAtMs: Date.now()
        };
    setEditingProfile(base);
    setDocTitleInput('');
    setDocTypeInput('DEGREE');
  };

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !editingProfile) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      showNotify(t('የፎቶ ፋይል JPG, PNG ወይም WEBP ብቻ መሆን አለበት!', 'Photo must be JPG, PNG, or WEBP!'), 'error');
      return;
    }
    try {
      const compressed = await compressImage(file, 360, 0.82, false);
      if (compressed.length > 250000) {
        showNotify(t('ፎቶው በጣም ትልቅ ነው፤ እባክዎ አነስተኛ ፎቶ ይምረጡ።', 'Compressed photo is still too large. Please pick a smaller image.'), 'error');
        return;
      }
      setEditingProfile((prev) => (prev ? { ...prev, photoUrl: compressed } : prev));
      showNotify(t('የመምህሩ ፎቶ ተዘጋጅቷል፤ ለማስቀመጥ "አስቀምጥ" ይጫኑ።', 'Photo ready. Click Save Profile to persist.'), 'info');
    } catch {
      showNotify(t('ፎቶውን ማንበብ አልተቻለም!', 'Failed to process photo!'), 'error');
    }
  };

  const handleDocumentUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !editingProfile) return;

    if (editingProfile.documents.length >= 5) {
      showNotify(
        t('ለአንድ መምህር እስከ 5 የትምህርት ዶክመንቶች ብቻ ማያያዝ ይቻላል።', 'Maximum 5 credential documents per instructor.'),
        'warning'
      );
      return;
    }

    const allowedMimes: TeacherDocumentMime[] = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'];
    if (!allowedMimes.includes(file.type as TeacherDocumentMime)) {
      showNotify(
        t('የተፈቀዱት PDF፣ JPG፣ PNG ወይም WEBP ሰነዶች ብቻ ናቸው!', 'Only PDF, JPG, PNG, or WEBP credential files are allowed!'),
        'error'
      );
      return;
    }

    setIsProcessingUpload(true);
    try {
      let dataUrl = '';
      let finalMime: TeacherDocumentMime = file.type as TeacherDocumentMime;

      if (file.type === 'application/pdf') {
        if (file.size > 400 * 1024) {
          showNotify(
            t(
              'የPDF ፋይል መጠን ከ400 KB መብለጥ የለበትም (ወይም በምስል/JPG ፎርማት ይጫኑ)።',
              'PDF file size must be 400 KB or less (or upload as a scanned JPG/PNG image).'
            ),
            'error'
          );
          return;
        }
        dataUrl = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result || ''));
          reader.onerror = () => reject(new Error('Failed to read PDF'));
          reader.readAsDataURL(file);
        });
      } else {
        // Compress document scan image to fit comfortably inside Firestore 1MB limit
        let compressed = await compressImage(file, 1100, 0.78, false);
        if (compressed.length > 520000) {
          compressed = await compressImage(file, 850, 0.65, false);
        }
        dataUrl = compressed;
        finalMime = compressed.startsWith('data:image/png') ? 'image/png' : 'image/jpeg';
      }

      if (!isSafeTeacherDocumentDataUrl(dataUrl)) {
        showNotify(
          t('ሰነዱ ተቀባይነት ያለው ፎርማት ወይም መጠን አላሟላም!', 'Document failed security or size check!'),
          'error'
        );
        return;
      }

      const cleanTitle = docTitleInput.trim() || file.name.replace(/\.[^.]+$/, '');
      const newDoc: TeacherDocument = {
        id: `doc_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        title: cleanTitle.slice(0, 160),
        docType: docTypeInput,
        fileName: file.name.slice(0, 160),
        mimeType: finalMime,
        sizeBytes: Math.round((dataUrl.length * 3) / 4),
        dataUrl,
        uploadedAtIso: new Date().toISOString()
      };

      setEditingProfile((prev) =>
        prev
          ? {
              ...prev,
              documents: [...prev.documents, newDoc]
            }
          : prev
      );
      setDocTitleInput('');
      showNotify(
        t(`ዶክመንት "${newDoc.title}" ታክሏል! ለመመዝገብ "ፕሮፋይል አስቀምጥ" ይጫኑ።`, `Document "${newDoc.title}" attached! Click Save Profile to persist.`),
        'success'
      );
    } catch {
      showNotify(t('ዶክመንቱን መጫን አልተቻለም!', 'Failed to attach document!'), 'error');
    } finally {
      setIsProcessingUpload(false);
    }
  };

  const handleSaveProfileForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingProfile) return;

    const cleanEmail = (editingProfile.email || '').trim();
    if (cleanEmail && !/^[^\s@<>()[\]\\,;:\s@"]+@(?:[a-zA-Z0-9-]+\.)+[a-zA-Z]{2,}$/.test(cleanEmail)) {
      showNotify(t('እባክዎ ትክክለኛ የመምህሩን ኢሜይል ያስገቡ!', 'Please enter a valid instructor email address!'), 'error');
      return;
    }

    if (!editingProfile.graduatedSchool.trim()) {
      showNotify(
        t('እባክዎ መምህሩ የተመረቁበትን ትምህርት ቤት / ኮሌጅ ይጻፉ!', 'Please enter the school/institution where the instructor graduated!'),
        'error'
      );
      return;
    }

    setIsSavingProfile(true);
    try {
      const now = Date.now();
      const toSave: TeacherProfile = {
        ...editingProfile,
        id: editingProfile.id || makeTeacherProfileId(editingProfile.teacherName),
        graduatedSchool: editingProfile.graduatedSchool.trim(),
        email: cleanEmail || undefined,
        phone: editingProfile.phone?.trim() || undefined,
        qualification: editingProfile.qualification?.trim() || undefined,
        fieldOfStudy: editingProfile.fieldOfStudy?.trim() || undefined,
        graduationYear: editingProfile.graduationYear?.trim() || undefined,
        bio: editingProfile.bio?.trim() || undefined,
        updatedAtIso: new Date(now).toISOString(),
        updatedAtMs: now
      };
      await onSaveTeacherProfile(toSave);
      setEditingProfile(null);
    } finally {
      setIsSavingProfile(false);
    }
  };

  const handleDownloadDocument = (docItem: TeacherDocument) => {
    if (!isSafeTeacherDocumentDataUrl(docItem.dataUrl)) {
      showNotify(t('የተከለከለ ወይም የተበላሸ የሰነድ ፋይል ነው።', 'Unsafe or corrupted document payload.'), 'error');
      return;
    }
    const a = document.createElement('a');
    a.href = docItem.dataUrl;
    a.download = docItem.fileName || `${docItem.title}.${docItem.mimeType === 'application/pdf' ? 'pdf' : 'jpg'}`;
    a.click();
  };

  const handleOpenBatchTeacherEmail = () => {
    const withEmail = filteredRows
      .filter((r) => Boolean(r.profile.email && r.profile.email.trim()))
      .map((r) => ({
        name: r.teacherName,
        email: r.profile.email!.trim(),
        role: 'TEACHER' as const
      }));
    if (withEmail.length === 0) {
      showNotify(
        t('ኢሜይል የተመዘገበለት መምህር የለም፤ በመጀመሪያ የመምህራንን ኢሜይል ያስገቡ!', 'No instructors have an email address attached yet. Edit a profile to attach one first.'),
        'warning'
      );
      return;
    }
    setEmailModalState({ recipients: withEmail });
  };

  return (
    <div className="space-y-5">
      {/* Header Banner */}
      <div className="bg-gradient-to-br from-emerald-950 via-teal-950 to-slate-900 text-white rounded-3xl p-4 sm:p-6 shadow-md border border-emerald-800/70">
        <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-4">
          <div className="space-y-1.5 max-w-2xl">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-400/20 text-amber-300 border border-amber-400/40 text-[11px] font-bold">
              <GraduationCap className="w-3.5 h-3.5" />
              <span>
                {portalRole === 'ADMIN'
                  ? t('የዋና አድሚን የመምህራን ማህደር', 'Super Admin Instructor Profiles')
                  : t('የዋና ዲን የመምህራን ማህደር', 'Academic Dean Instructor Profiles')}
              </span>
            </span>
            <h3 className="text-lg sm:text-2xl font-black text-white flex items-center gap-2.5">
              <Building2 className="w-6 h-6 text-amber-400 shrink-0" />
              <span>{t('የመምህራን ፕሮፋይልና የትምህርት ዶክመንት ማህደር', 'Instructor Profiles & Academic Credentials')}</span>
            </h3>
            <p className="text-xs sm:text-sm text-emerald-100/90 leading-relaxed">
              {t(
                'የእያንዳንዱ መምህር የተመረቁበት ትምህርት ቤት / ኮሌጅ፣ የትምህርት ደረጃ፣ ኢሜይል እና የተማሩበት ዶክመንት (ዲግሪ/ዲፕሎማ/ትራንስክሪፕት) እዚህ ተያይዞ ይቀመጣል።',
                'Store and verify each instructor’s graduated school, qualification, contact email, and uploaded academic credential documents.'
              )}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 w-full lg:w-auto">
            <button
              type="button"
              onClick={handleOpenBatchTeacherEmail}
              className="inline-flex items-center gap-1.5 bg-amber-500 hover:bg-amber-600 text-slate-950 font-black text-xs px-3.5 py-2.5 rounded-xl shadow-sm cursor-pointer min-h-[40px]"
            >
              <Send className="w-3.5 h-3.5" />
              <span>{t('ለመምህራን በኢሜይል መረጃ ላክ', 'Email All Instructors')}</span>
            </button>
            {onOpenAddTeacher && (
              <button
                type="button"
                onClick={onOpenAddTeacher}
                className="inline-flex items-center gap-1.5 bg-emerald-700 hover:bg-emerald-600 text-white font-bold text-xs px-3.5 py-2.5 rounded-xl border border-emerald-500/50 cursor-pointer min-h-[40px]"
              >
                <UserPlus className="w-3.5 h-3.5" />
                <span>{t('አዲስ መምህር ጨምር', 'Add Instructor')}</span>
              </button>
            )}
          </div>
        </div>

        {/* Summary KPI Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 mt-5 pt-4 border-t border-white/15">
          <div className="bg-white/10 rounded-2xl p-3 border border-white/10">
            <span className="text-[11px] text-emerald-200 block">{t('ጠቅላላ መምህራን', 'Total Instructors')}</span>
            <span className="text-xl font-black text-white">{stats.total}</span>
          </div>
          <div className="bg-white/10 rounded-2xl p-3 border border-white/10">
            <span className="text-[11px] text-amber-200 block">{t('ት/ቤት የተመዘገበላቸው', 'With School Info')}</span>
            <span className="text-xl font-black text-amber-300">{stats.withSchool}</span>
          </div>
          <div className="bg-white/10 rounded-2xl p-3 border border-white/10">
            <span className="text-[11px] text-cyan-200 block">{t('ዶክመንት የተያያዘላቸው', 'Docs Attached')}</span>
            <span className="text-xl font-black text-cyan-300">
              {stats.withDocs} <span className="text-xs font-normal text-cyan-100">({stats.totalDocs} {t('ፋይሎች', 'files')})</span>
            </span>
          </div>
          <div className="bg-white/10 rounded-2xl p-3 border border-white/10">
            <span className="text-[11px] text-emerald-200 block">{t('ኢሜይል የተያያዘላቸው', 'With Email')}</span>
            <span className="text-xl font-black text-emerald-300">{stats.withEmail}</span>
          </div>
        </div>
      </div>

      {/* Search & Filters */}
      <div className="bg-white rounded-3xl p-3.5 sm:p-4 shadow-sm border border-slate-200/80 flex flex-col md:flex-row justify-between items-stretch md:items-center gap-3">
        <div className="relative flex-1 md:max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-3 pointer-events-none" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder={t(
              'በመምህር ስም፣ በተመረቁበት ት/ቤት፣ በዲግሪ ወይም ኢሜይል ፈልግ...',
              'Search by name, graduated school, qualification, or email...'
            )}
            className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-slate-300 bg-slate-50 focus:bg-white focus:ring-2 focus:ring-emerald-700 font-medium"
          />
        </div>

        <div className="flex flex-wrap gap-1.5 bg-slate-100 p-1 rounded-xl border border-slate-200 text-xs">
          {[
            { id: 'ALL' as const, label: t('ሁሉም', 'All') },
            { id: 'WITH_DOCS' as const, label: t('ዶክመንት ያላቸው', 'With Docs') },
            { id: 'WITH_EMAIL' as const, label: t('ኢሜይል ያላቸው', 'With Email') },
            { id: 'MISSING_INFO' as const, label: t('ያልተሟሉ', 'Needs Info') }
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilterMode(tab.id)}
              className={`px-3 py-1.5 rounded-lg font-bold transition-all cursor-pointer ${
                filterMode === tab.id ? 'bg-white text-emerald-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Teacher Profile Cards Grid */}
      {filteredRows.length === 0 ? (
        <div className="bg-white rounded-3xl p-8 text-center border border-slate-200 text-slate-500 text-xs">
          <Users className="w-10 h-10 text-slate-300 mx-auto mb-2" />
          {t('በዚህ መስፈርት የተገኘ መምህር የለም።', 'No instructors match the current filter.')}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filteredRows.map(({ teacherName, profile, assignedCourses }) => {
            const hasSchool = Boolean(profile.graduatedSchool.trim());
            const hasEmail = Boolean(profile.email && profile.email.trim());

            return (
              <div
                key={profile.id}
                className="bg-white rounded-3xl border border-slate-200/90 shadow-xs hover:shadow-md transition-shadow p-4 sm:p-5 flex flex-col justify-between gap-4"
              >
                <div className="space-y-3.5">
                  {/* Top Identity Row */}
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      {profile.photoUrl ? (
                        <img
                          src={profile.photoUrl}
                          alt={teacherName}
                          className="w-13 h-13 rounded-2xl object-cover border-2 border-emerald-200 shrink-0"
                        />
                      ) : (
                        <div className="w-13 h-13 rounded-2xl bg-gradient-to-br from-emerald-800 to-teal-900 text-amber-300 flex items-center justify-center font-black text-base shrink-0 shadow-xs">
                          {teacherName.replace(/^መ\/ር\s+|^ፓ\/ር\s+/, '').slice(0, 2)}
                        </div>
                      )}
                      <div className="min-w-0">
                        <h4 className="font-black text-sm sm:text-base text-slate-900 truncate">{teacherName}</h4>
                        <p className="text-[11px] font-semibold text-emerald-800 flex items-center gap-1 mt-0.5 truncate">
                          <Award className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                          <span>
                            {profile.qualification || t('የትምህርት ደረጃ አልተሞላም', 'Qualification not specified')}
                            {profile.fieldOfStudy ? ` — ${profile.fieldOfStudy}` : ''}
                          </span>
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => openEditModal(teacherName, profile)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border border-indigo-200 text-[11px] font-bold cursor-pointer shrink-0 min-h-[34px]"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      <span>{t('አስተካክል', 'Edit')}</span>
                    </button>
                  </div>

                  {/* Graduated School & Institution Highlight */}
                  <div
                    className={`p-3 rounded-2xl border text-xs ${
                      hasSchool
                        ? 'bg-emerald-50/70 border-emerald-200 text-emerald-950'
                        : 'bg-amber-50/70 border-amber-200 text-amber-950'
                    }`}
                  >
                    <div className="flex items-start gap-2">
                      <Building2 className={`w-4 h-4 shrink-0 mt-0.5 ${hasSchool ? 'text-emerald-700' : 'text-amber-600'}`} />
                      <div className="min-w-0 flex-1">
                        <span className="text-[10px] font-bold uppercase tracking-wide opacity-75 block">
                          {t('የተመረቁበት ትምህርት ቤት / ኮሌጅ (Graduated School)', 'Graduated School / Institution')}
                        </span>
                        <p className="font-bold text-xs sm:text-sm mt-0.5 break-words">
                          {hasSchool
                            ? profile.graduatedSchool
                            : t('ገና አልተመዘገበም — "አስተካክል" የሚለውን ተጭነው ያስገቡ', 'Not entered yet — click Edit to add institution')}
                        </p>
                        {profile.graduationYear && (
                          <span className="inline-block mt-1 text-[10px] font-mono font-bold bg-white/80 px-2 py-0.5 rounded border border-emerald-200">
                            {t('የተመረቁበት ዓመት:', 'Graduation Year:')} {profile.graduationYear}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Contact Info Row (Email + Phone) */}
                  <div className="flex flex-wrap items-center gap-2 text-[11px]">
                    {hasEmail ? (
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-sky-50 text-sky-900 border border-sky-200 font-mono">
                        <Mail className="w-3.5 h-3.5 text-sky-700 shrink-0" />
                        <span className="truncate max-w-[210px]">{profile.email}</span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-slate-100 text-slate-500 border border-slate-200">
                        <Mail className="w-3.5 h-3.5" />
                        <span>{t('ኢሜይል አልተያያዘም', 'No email attached')}</span>
                      </span>
                    )}

                    {profile.phone && (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-slate-50 text-slate-700 border border-slate-200 font-mono">
                        <Phone className="w-3.5 h-3.5 text-slate-500" />
                        <span>{profile.phone}</span>
                      </span>
                    )}
                  </div>

                  {/* Assigned Courses */}
                  {assignedCourses.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1">
                      <BookOpen className="w-3.5 h-3.5 text-slate-400 mr-0.5 shrink-0" />
                      {assignedCourses.slice(0, 4).map((c) => (
                        <span
                          key={c.id}
                          className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 text-[10px] font-semibold"
                        >
                          {formatCourseTitle(c.name, lang)}
                        </span>
                      ))}
                      {assignedCourses.length > 4 && (
                        <span className="text-[10px] font-bold text-slate-500">+{assignedCourses.length - 4}</span>
                      )}
                    </div>
                  )}

                  {/* Academic Credential Documents */}
                  <div className="space-y-2 pt-2 border-t border-slate-100">
                    <div className="flex items-center justify-between text-[11px] font-bold text-slate-700">
                      <span className="flex items-center gap-1.5">
                        <FileCheck2 className="w-4 h-4 text-emerald-700" />
                        <span>{t('የተማሩበት ዶክመንቶች (Academic Documents)', 'Uploaded Academic Documents')}</span>
                      </span>
                      <span className="font-mono text-slate-500">{profile.documents.length} / 5</span>
                    </div>

                    {profile.documents.length === 0 ? (
                      <p className="text-[11px] text-slate-400 italic bg-slate-50 rounded-xl px-3 py-2 border border-dashed border-slate-200">
                        {t(
                          'ምንም ዶክመንት አልተጫነም — ዲግሪ፣ ዲፕሎማ ወይም ትራንስክሪፕት ለማያያዝ "አስተካክል" ይጫኑ።',
                          'No credential files attached yet — click Edit to upload Degree, Diploma, or Transcript.'
                        )}
                      </p>
                    ) : (
                      <div className="space-y-1.5">
                        {profile.documents.map((docItem) => (
                          <div
                            key={docItem.id}
                            className="flex items-center justify-between gap-2 bg-slate-50 hover:bg-slate-100/80 border border-slate-200 rounded-xl px-2.5 py-2 text-xs"
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              {docItem.mimeType === 'application/pdf' ? (
                                <FileText className="w-4 h-4 text-rose-600 shrink-0" />
                              ) : (
                                <ImageIcon className="w-4 h-4 text-indigo-600 shrink-0" />
                              )}
                              <div className="min-w-0">
                                <p className="font-bold text-slate-800 truncate">{docItem.title}</p>
                                <p className="text-[10px] text-slate-500 truncate">
                                  {lang === 'am' ? DOC_TYPE_LABELS[docItem.docType].am : DOC_TYPE_LABELS[docItem.docType].en} • {formatBytes(docItem.sizeBytes)}
                                </p>
                              </div>
                            </div>
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() => setPreviewDoc({ teacherName, doc: docItem })}
                                className="p-1.5 rounded-lg bg-white border border-slate-200 hover:bg-indigo-50 text-indigo-700 cursor-pointer"
                                title={t('ይመልከቱ', 'Preview')}
                              >
                                <Eye className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDownloadDocument(docItem)}
                                className="p-1.5 rounded-lg bg-white border border-slate-200 hover:bg-emerald-50 text-emerald-700 cursor-pointer"
                                title={t('አውርድ', 'Download')}
                              >
                                <Download className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                {/* Card Footer Actions */}
                <div className="flex flex-wrap gap-2 pt-2 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => openEditModal(teacherName, profile)}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 bg-emerald-800 hover:bg-emerald-900 text-white text-xs font-bold py-2 px-3 rounded-xl cursor-pointer min-h-[38px]"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>{t('ፕሮፋይልና ዶክመንት አስተካክል', 'Edit Profile & Docs')}</span>
                  </button>

                  {hasEmail ? (
                    <div className="flex flex-wrap gap-1.5">
                      {assignedCourses.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setSelectiveScheduleTeacher(teacherName)}
                          className="inline-flex items-center justify-center gap-1.5 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold py-2 px-3 rounded-xl cursor-pointer min-h-[38px]"
                          title={t('የትምህርት ዘመንና ኮርስ መርጠው የምደባ ማሳወቂያ ይላኩ', 'Select academic year & course(s) to email instructor')}
                        >
                          <BookOpen className="w-3.5 h-3.5" />
                          <span>{t('የምደባ ሰሌዳ ላክ', 'Send Schedule')}</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          setEmailModalState({
                            recipients: [{ name: teacherName, email: profile.email!.trim(), role: 'TEACHER' }]
                          })
                        }
                        className="inline-flex items-center justify-center gap-1.5 bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold py-2 px-3 rounded-xl cursor-pointer min-h-[38px]"
                      >
                        <Send className="w-3.5 h-3.5" />
                        <span>{t('መረጃ ላክ', 'Send Email')}</span>
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => openEditModal(teacherName, profile)}
                      className="inline-flex items-center justify-center gap-1.5 bg-amber-100 hover:bg-amber-200 text-amber-950 border border-amber-300 text-xs font-bold py-2 px-3 rounded-xl cursor-pointer min-h-[38px]"
                    >
                      <Mail className="w-3.5 h-3.5" />
                      <span>{t('ኢሜይል አያይዝ', 'Attach Email')}</span>
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Edit Teacher Profile & Credential Documents Modal */}
      {editingProfile && (
        <div className="fixed inset-0 bg-slate-950/75 backdrop-blur-xs z-50 flex items-center justify-center p-3 sm:p-4 no-print overflow-y-auto">
          <div className="bg-white rounded-3xl shadow-2xl max-w-2xl w-full overflow-hidden border border-slate-200 max-h-[92vh] flex flex-col my-auto">
            <div className="bg-emerald-950 text-white p-4.5 flex justify-between items-center shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <GraduationCap className="w-5 h-5 text-amber-400 shrink-0" />
                <div className="min-w-0">
                  <h3 className="font-bold text-sm truncate">
                    {t(`የመምህር ፕሮፋይል — ${editingProfile.teacherName}`, `Instructor Profile — ${editingProfile.teacherName}`)}
                  </h3>
                  <p className="text-[11px] text-emerald-200">
                    {t('የተመረቁበት ት/ቤት፣ ኢሜይል እና የትምህርት ዶክመንቶች', 'Graduated institution, email, and credential documents')}
                  </p>
                </div>
              </div>
              <button onClick={() => setEditingProfile(null)} className="text-slate-300 hover:text-white cursor-pointer p-1">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveProfileForm} className="p-5 space-y-4 text-xs overflow-y-auto flex-1">
              {/* Optional Profile Photo */}
              <div className="flex items-center gap-4 bg-slate-50 p-3 rounded-2xl border border-slate-200">
                {editingProfile.photoUrl ? (
                  <img
                    src={editingProfile.photoUrl}
                    alt={editingProfile.teacherName}
                    className="w-14 h-14 rounded-2xl object-cover border border-emerald-300 shrink-0"
                  />
                ) : (
                  <div className="w-14 h-14 rounded-2xl bg-emerald-900 text-amber-300 flex items-center justify-center font-black text-base shrink-0">
                    {editingProfile.teacherName.slice(0, 2)}
                  </div>
                )}
                <div className="flex-1 min-w-0 space-y-1">
                  <p className="font-bold text-slate-800">{editingProfile.teacherName}</p>
                  <div className="flex flex-wrap gap-2">
                    <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white border border-slate-300 hover:bg-slate-100 text-slate-700 font-bold cursor-pointer">
                      <ImageIcon className="w-3.5 h-3.5 text-emerald-700" />
                      <span>{t('ፎቶ ጫን / ቀይር', 'Upload Photo')}</span>
                      <input type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={handlePhotoUpload} />
                    </label>
                    {editingProfile.photoUrl && (
                      <button
                        type="button"
                        onClick={() => setEditingProfile((prev) => (prev ? { ...prev, photoUrl: '' } : prev))}
                        className="px-2.5 py-1.5 rounded-xl bg-rose-50 text-rose-700 border border-rose-200 font-bold cursor-pointer"
                      >
                        {t('ፎቶ አንሳ', 'Remove')}
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {/* Graduated School & Education Details */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="sm:col-span-2">
                  <label className="block font-bold text-slate-700 mb-1">
                    {t('የተመረቁበት ትምህርት ቤት / ኮሌጅ * (Graduated School)', 'Graduated School / Seminary / University *')}
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={200}
                    value={editingProfile.graduatedSchool}
                    onChange={(e) => setEditingProfile({ ...editingProfile, graduatedSchool: e.target.value })}
                    placeholder={t(
                      'ምሳሌ፦ የኢትዮጵያ ቃለ ሕይወት ቲዎሎጂካል ኮሌጅ / አዲስ አበባ ዩኒቨርሲቲ',
                      'e.g., Ethiopian Kale Heywet Theological College'
                    )}
                    className="w-full p-2.5 border rounded-xl bg-slate-50 border-slate-300 focus:bg-white focus:ring-2 focus:ring-emerald-700 font-semibold"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    {t('የትምህርት ደረጃ (Qualification)', 'Highest Qualification / Degree')}
                  </label>
                  <input
                    type="text"
                    maxLength={160}
                    value={editingProfile.qualification || ''}
                    onChange={(e) => setEditingProfile({ ...editingProfile, qualification: e.target.value })}
                    placeholder={t('ምሳሌ፦ M.A. / B.Th. / M.Div. / Diploma', 'e.g., B.Th., M.Div., M.A.')}
                    className="w-full p-2.5 border rounded-xl bg-slate-50 border-slate-300 focus:bg-white focus:ring-2 focus:ring-emerald-700"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    {t('የተመረቁበት ዘርፍ (Field of Study)', 'Field of Study')}
                  </label>
                  <input
                    type="text"
                    maxLength={160}
                    value={editingProfile.fieldOfStudy || ''}
                    onChange={(e) => setEditingProfile({ ...editingProfile, fieldOfStudy: e.target.value })}
                    placeholder={t('ምሳሌ፦ ሥነ-መለኮት (Theology)', 'e.g., Biblical Studies / Theology')}
                    className="w-full p-2.5 border rounded-xl bg-slate-50 border-slate-300 focus:bg-white focus:ring-2 focus:ring-emerald-700"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    {t('የተመረቁበት ዓመት (Graduation Year)', 'Graduation Year')}
                  </label>
                  <input
                    type="text"
                    maxLength={32}
                    value={editingProfile.graduationYear || ''}
                    onChange={(e) => setEditingProfile({ ...editingProfile, graduationYear: e.target.value })}
                    placeholder={t('ምሳሌ፦ 2014 ዓ.ም / 2022', 'e.g., 2014 E.C.')}
                    className="w-full p-2.5 border rounded-xl bg-slate-50 border-slate-300 focus:bg-white focus:ring-2 focus:ring-emerald-700 font-mono"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    {t('የመምህሩ ኢሜይል (Email for Sending Info)', 'Instructor Email Address')}
                  </label>
                  <input
                    type="email"
                    maxLength={160}
                    value={editingProfile.email || ''}
                    onChange={(e) => setEditingProfile({ ...editingProfile, email: e.target.value })}
                    placeholder="instructor@example.com"
                    className="w-full p-2.5 border rounded-xl bg-sky-50/60 border-sky-300 focus:bg-white focus:ring-2 focus:ring-sky-600 font-mono"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    {t('ስልክ ቁጥር (Phone)', 'Phone Number')}
                  </label>
                  <input
                    type="tel"
                    maxLength={32}
                    value={editingProfile.phone || ''}
                    onChange={(e) => setEditingProfile({ ...editingProfile, phone: e.target.value })}
                    placeholder="09xxxxxxxx"
                    className="w-full p-2.5 border rounded-xl bg-slate-50 border-slate-300 focus:bg-white focus:ring-2 focus:ring-emerald-700 font-mono"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block font-bold text-slate-700 mb-1">
                    {t('አጭር የአገልግሎት / የትምህርት ማስታወሻ (Bio / Notes)', 'Academic & Ministry Notes (Optional)')}
                  </label>
                  <textarea
                    rows={2}
                    maxLength={1000}
                    value={editingProfile.bio || ''}
                    onChange={(e) => setEditingProfile({ ...editingProfile, bio: e.target.value })}
                    placeholder={t('ስለ መምህሩ አጭር ማብራሪያ...', 'Short bio or ministry notes...')}
                    className="w-full p-2.5 border rounded-xl bg-slate-50 border-slate-300 focus:bg-white focus:ring-2 focus:ring-emerald-700"
                  />
                </div>
              </div>

              {/* Credential Documents Uploader */}
              <div className="p-4 bg-emerald-50/60 border border-emerald-200 rounded-2xl space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="font-bold text-emerald-950 flex items-center gap-1.5">
                    <FileCheck2 className="w-4 h-4 text-emerald-700" />
                    <span>{t('የተማሩበት ዶክመንት ማያያዣ (Upload Credentials)', 'Attach Academic Credential Documents')}</span>
                  </h4>
                  <span className="font-mono text-[11px] font-bold text-emerald-800">
                    {editingProfile.documents.length} / 5
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <select
                    value={docTypeInput}
                    onChange={(e) => setDocTypeInput(e.target.value as TeacherDocumentType)}
                    className="p-2 border rounded-xl bg-white border-emerald-300 font-semibold text-xs"
                  >
                    {(Object.keys(DOC_TYPE_LABELS) as TeacherDocumentType[]).map((key) => (
                      <option key={key} value={key}>
                        {lang === 'am' ? DOC_TYPE_LABELS[key].am : DOC_TYPE_LABELS[key].en}
                      </option>
                    ))}
                  </select>

                  <input
                    type="text"
                    maxLength={120}
                    value={docTitleInput}
                    onChange={(e) => setDocTitleInput(e.target.value)}
                    placeholder={t('የሰነዱ ስም (ምሳሌ፡ B.Th. ዲግሪ)', 'Document title (e.g., B.Th. Degree)')}
                    className="p-2 border rounded-xl bg-white border-emerald-300 text-xs"
                  />

                  <label
                    className={`inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-800 hover:bg-emerald-900 text-white font-bold cursor-pointer min-h-[38px] ${
                      isProcessingUpload || editingProfile.documents.length >= 5 ? 'opacity-50 pointer-events-none' : ''
                    }`}
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{isProcessingUpload ? t('በማዘጋጀት ላይ...', 'Processing...') : t('ፋይል ጫን (PDF/Image)', 'Upload PDF/Image')}</span>
                    <input
                      type="file"
                      accept="application/pdf,image/jpeg,image/png,image/webp"
                      className="hidden"
                      onChange={handleDocumentUpload}
                      disabled={isProcessingUpload || editingProfile.documents.length >= 5}
                    />
                  </label>
                </div>

                <p className="text-[10px] text-emerald-800">
                  {t(
                    'የተፈቀዱ ፋይሎች፦ JPG, PNG, WEBP ወይም PDF (እስከ 400 KB)። ምስሎች በራስ-ሰር መጠናቸው ተስተካክሎ ይቀመጣሉ።',
                    'Allowed formats: JPG, PNG, WEBP, or PDF (up to 400 KB). Images are automatically compressed.'
                  )}
                </p>

                {editingProfile.documents.length > 0 && (
                  <div className="space-y-1.5 pt-1">
                    {editingProfile.documents.map((docItem) => (
                      <div
                        key={docItem.id}
                        className="flex items-center justify-between gap-2 bg-white border border-emerald-200 rounded-xl px-3 py-2"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          {docItem.mimeType === 'application/pdf' ? (
                            <FileText className="w-4 h-4 text-rose-600 shrink-0" />
                          ) : (
                            <ImageIcon className="w-4 h-4 text-indigo-600 shrink-0" />
                          )}
                          <div className="min-w-0">
                            <p className="font-bold text-slate-800 truncate">{docItem.title}</p>
                            <p className="text-[10px] text-slate-500 truncate">
                              {docItem.fileName} • {formatBytes(docItem.sizeBytes)}
                            </p>
                          </div>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => setPreviewDoc({ teacherName: editingProfile.teacherName, doc: docItem })}
                            className="p-1.5 rounded-lg hover:bg-indigo-50 text-indigo-700 cursor-pointer"
                            title={t('ይመልከቱ', 'Preview')}
                          >
                            <Eye className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setEditingProfile((prev) =>
                                prev ? { ...prev, documents: prev.documents.filter((d) => d.id !== docItem.id) } : prev
                              )
                            }
                            className="p-1.5 rounded-lg hover:bg-rose-50 text-rose-600 cursor-pointer"
                            title={t('ሰርዝ', 'Remove')}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="sticky bottom-0 bg-white/95 backdrop-blur-xs pt-3 pb-1 border-t border-slate-100 flex justify-end gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setEditingProfile(null)}
                  className="px-4 py-2.5 border rounded-xl hover:bg-slate-100 font-semibold text-slate-700 cursor-pointer min-h-[42px]"
                >
                  {t('ሰርዝ', 'Cancel')}
                </button>
                <button
                  type="submit"
                  disabled={isSavingProfile}
                  className="px-5 py-2.5 bg-emerald-800 hover:bg-emerald-900 disabled:opacity-50 text-white font-bold rounded-xl shadow-xs cursor-pointer inline-flex items-center gap-1.5 min-h-[42px]"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>{isSavingProfile ? t('በማስቀመጥ ላይ...', 'Saving...') : t('ፕሮፋይል አስቀምጥ', 'Save Profile')}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Document Viewer Modal */}
      {previewDoc && isSafeTeacherDocumentDataUrl(previewDoc.doc.dataUrl) && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-xs z-[60] flex items-center justify-center p-3 sm:p-6 no-print">
          <div className="bg-white rounded-3xl shadow-2xl max-w-3xl w-full max-h-[92vh] flex flex-col overflow-hidden border border-slate-200">
            <div className="bg-slate-900 text-white p-4 flex justify-between items-center gap-2 shrink-0">
              <div className="min-w-0">
                <h4 className="font-bold text-sm truncate">{previewDoc.doc.title}</h4>
                <p className="text-[11px] text-slate-300 truncate">
                  {previewDoc.teacherName} • {previewDoc.doc.fileName} ({formatBytes(previewDoc.doc.sizeBytes)})
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => handleDownloadDocument(previewDoc.doc)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-600 text-white text-xs font-bold cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>{t('አውርድ', 'Download')}</span>
                </button>
                <button onClick={() => setPreviewDoc(null)} className="text-slate-300 hover:text-white cursor-pointer p-1">
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div className="p-4 bg-slate-100 flex-1 overflow-auto flex items-center justify-center min-h-[360px]">
              {previewDoc.doc.mimeType === 'application/pdf' ? (
                <iframe
                  src={previewDoc.doc.dataUrl}
                  title={previewDoc.doc.title}
                  className="w-full h-[70vh] rounded-xl border border-slate-300 bg-white"
                />
              ) : (
                <img
                  src={previewDoc.doc.dataUrl}
                  alt={previewDoc.doc.title}
                  className="max-w-full max-h-[72vh] rounded-xl shadow-md object-contain bg-white"
                />
              )}
            </div>
          </div>
        </div>
      )}

      {/* Email Modal */}
      {emailModalState && (
        <SendEmailModal
          recipients={emailModalState.recipients}
          senderName={senderName}
          senderRole={portalRole}
          initialSubject={emailModalState.initialSubject}
          initialMessage={emailModalState.initialMessage}
          onClose={() => setEmailModalState(null)}
          showNotify={showNotify}
        />
      )}

      {/* Selective Instructor Assignment Email Modal */}
      {selectiveScheduleTeacher && (
        <InstructorAssignmentEmailModal
          teachers={teachers}
          courses={courses}
          teacherProfiles={teacherProfiles}
          availableYears={availableYears}
          currentYear={currentYear}
          currentSemester={currentSemester}
          initialTeacher={selectiveScheduleTeacher}
          initialYearFilter={currentYear}
          initialSemesterFilter="ALL"
          senderName={senderName}
          senderRole={portalRole}
          onClose={() => setSelectiveScheduleTeacher(null)}
          showNotify={showNotify}
        />
      )}
    </div>
  );
};
