import React, { useMemo, useState } from 'react';
import {
  Bell,
  Calendar,
  CheckCircle2,
  ClipboardList,
  Edit,
  Eye,
  EyeOff,
  Mail,
  Megaphone,
  Pin,
  Plus,
  Save,
  Send,
  Sparkles,
  Trash2,
  Users,
  Wallet,
  X
} from 'lucide-react';
import {
  AnnouncementAudience,
  AnnouncementCategory,
  AnnouncementTargetProgram,
  DEFAULT_DEGREE_SEMESTER_FEE,
  DEFAULT_DIPLOMA_SEMESTER_FEE,
  SchoolAnnouncement,
  Student,
  TeacherProfile
} from '../types.ts';
import { SchoolEmailRecipient, sendSchoolEmailInBatches } from '../utils/clientContext.ts';
import { formatCalendarYear, formatProgram, formatSemester, useLanguage } from '../utils/i18n.tsx';

interface StudentAnnouncementsManagerProps {
  students: Student[];
  teacherProfiles?: TeacherProfile[];
  teachers?: string[];
  announcements: SchoolAnnouncement[];
  currentYear: string;
  currentSemester: string;
  availableYears: string[];
  onSaveAnnouncement: (ann: SchoolAnnouncement) => Promise<void> | void;
  onDeleteAnnouncement: (id: string) => Promise<void> | void;
  portalRole: 'ADMIN' | 'DEAN';
  publisherName: string;
  showNotify: (msg: string, type?: 'success' | 'error' | 'warning' | 'info') => void;
}

const CATEGORY_META: Record<
  AnnouncementCategory,
  { am: string; en: string; badgeClass: string; iconBg: string }
> = {
  REGISTRATION: {
    am: 'የመመዘገቢያ ወቅት',
    en: 'Registration Period',
    badgeClass: 'bg-indigo-100 text-indigo-900 border-indigo-200',
    iconBg: 'bg-indigo-700 text-white'
  },
  TUITION_PAYMENT: {
    am: 'የክፍያ ጊዜ',
    en: 'Tuition Payment Period',
    badgeClass: 'bg-emerald-100 text-emerald-900 border-emerald-200',
    iconBg: 'bg-emerald-700 text-white'
  },
  CLASS_START: {
    am: 'ትምህርት የሚጀመርበት ጊዜ',
    en: 'Classes Start Date',
    badgeClass: 'bg-amber-100 text-amber-950 border-amber-300',
    iconBg: 'bg-amber-500 text-slate-950'
  },
  GENERAL: {
    am: 'ለተለያዩ ጉዳዮች ማሳወቂያ',
    en: 'General Notice',
    badgeClass: 'bg-sky-100 text-sky-900 border-sky-200',
    iconBg: 'bg-sky-700 text-white'
  }
};

export const StudentAnnouncementsManager: React.FC<StudentAnnouncementsManagerProps> = ({
  students,
  teacherProfiles = [],
  teachers = [],
  announcements,
  currentYear,
  currentSemester,
  availableYears,
  onSaveAnnouncement,
  onDeleteAnnouncement,
  portalRole,
  publisherName,
  showNotify
}) => {
  const { lang, t } = useLanguage();

  const [categoryFilter, setCategoryFilter] = useState<'ALL' | AnnouncementCategory>('ALL');
  const [audienceFilter, setAudienceFilter] = useState<'ALL' | AnnouncementAudience>('ALL');
  const [showComposeModal, setShowComposeModal] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);

  // Form state
  const [category, setCategory] = useState<AnnouncementCategory>('REGISTRATION');
  const [targetAudience, setTargetAudience] = useState<AnnouncementAudience>('STUDENTS');
  const [targetProgram, setTargetProgram] = useState<AnnouncementTargetProgram>('ALL');
  const [academicYear, setAcademicYear] = useState<string>(currentYear);
  const [semester, setSemester] = useState<string>(currentSemester);
  const [dateRangeLabel, setDateRangeLabel] = useState<string>('');
  const [title, setTitle] = useState<string>('');
  const [message, setMessage] = useState<string>('');
  const [pinned, setPinned] = useState<boolean>(true);
  const [publishToPortal, setPublishToPortal] = useState<boolean>(true);
  const [alsoEmailStudents, setAlsoEmailStudents] = useState<boolean>(true);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);

  const yearOptions = useMemo(
    () => Array.from(new Set([currentYear, ...availableYears, '2018', '2019', '2020'])).sort(),
    [availableYears, currentYear]
  );

  const targetStudentsWithEmail = useMemo(() => {
    if (targetAudience === 'TEACHERS') return [];
    return students
      .filter((s) => s.graduationStatus !== 'DROPPED_OUT')
      .filter((s) => (targetProgram === 'ALL' ? true : s.program === targetProgram))
      .filter((s) => Boolean(s.email && s.email.trim()));
  }, [students, targetProgram, targetAudience]);

  const targetTeachersWithEmail = useMemo(() => {
    if (targetAudience === 'STUDENTS') return [];
    const seen = new Set<string>();
    const list: Array<{ name: string; email: string }> = [];
    teacherProfiles.forEach((p) => {
      const email = (p.email || '').trim();
      if (email && !seen.has(email.toLowerCase())) {
        seen.add(email.toLowerCase());
        list.push({ name: p.teacherName || 'Instructor', email });
      }
    });
    return list;
  }, [teacherProfiles, targetAudience]);

  const targetStudentsCount = useMemo(() => {
    if (targetAudience === 'TEACHERS') return 0;
    return students
      .filter((s) => s.graduationStatus !== 'DROPPED_OUT')
      .filter((s) => (targetProgram === 'ALL' ? true : s.program === targetProgram)).length;
  }, [students, targetProgram, targetAudience]);

  const activeTeachersCount = useMemo(
    () => teachers.filter((tr) => tr && !tr.includes('—')).length || teacherProfiles.length,
    [teachers, teacherProfiles]
  );

  const applyTemplate = (
    cat: AnnouncementCategory,
    yr = academicYear,
    sem = semester,
    prog = targetProgram,
    aud: AnnouncementAudience = targetAudience
  ) => {
    const yrLabel = formatCalendarYear(yr, lang);
    const semLabel = formatSemester(sem, lang);
    const progLabel =
      prog === 'ALL'
        ? t('ለሁሉም የድግሪ እና የዲፕሎማ ተማሪዎች', 'for all Degree & Diploma students')
        : prog === 'Degree'
        ? t('ለድግሪ መርሐ ግብር ተማሪዎች', 'for Degree program students')
        : t('ለዲፕሎማ መርሐ ግብር ተማሪዎች', 'for Diploma program students');

    if (aud === 'TEACHERS') {
      setCategory(cat);
      if (cat === 'CLASS_START') {
        setDateRangeLabel(t('ሰኞ መስከረም 18 ቀን (ምሳሌ)', 'e.g. Monday, Meskerem 18'));
        setTitle(
          lang === 'en'
            ? `Instructors Notice: Class Start & Schedule — ${yrLabel} (${semLabel})`
            : `የመምህራን ማሳወቂያ፦ የትምህርት መጀመሪያ ቀንና የክፍለ ጊዜ ዝግጅት — ${yrLabel} (${semLabel})`
        );
        setMessage(
          lang === 'en'
            ? `Dear Instructors,\n\nClasses for ${yrLabel} (${semLabel}) will begin as scheduled. Please review your assigned course dates and teaching times in your Teacher Portal or via our Telegram Bot by typing your name.`
            : `ውድ መምህራኖቻችን፦\n\nየ${yrLabel} ${semLabel} ትምህርት የሚጀመርበት ቀን በተገለጸው መሠረት ስለሆነ የምታስተምሯቸውን ኮርሶች፣ ቀናትና ሰዓታት በመምህራን ገጽ ወይም በቴሌግራም ቦት ላይ ስማችሁን በመጻፍ እንድታረጋግጡ በአክብሮት እናሳውቃለን።`
        );
      } else {
        setDateRangeLabel('');
        setTitle(
          lang === 'en'
            ? `Important Instructors Notice — ${yrLabel} (${semLabel})`
            : `አስፈላጊ የመምህራን ስብሰባና መመሪያ ማሳወቂያ — ${yrLabel} (${semLabel})`
        );
        setMessage(
          lang === 'en'
            ? `Dear Bible School Instructors,\n\nPlease take note of the following important announcement regarding ${yrLabel} (${semLabel}) academic operations...`
            : `ውድ የመጽሐፍ ቅዱስ ትምህርት ቤት መምህራን፦\n\nስለ ${yrLabel} ${semLabel} የትምህርት ሂደት እና የመምህራን አገልግሎት የሚከተለውን መልዕክት እንድትገነዘቡ በትህትና እናሳውቃለን...`
        );
      }
      return;
    }

    if (cat === 'REGISTRATION') {
      setCategory('REGISTRATION');
      setDateRangeLabel(t('ከመስከረም 1 – 10 ቀን (ምሳሌ)', 'e.g. Meskerem 1 – 10'));
      setTitle(
        lang === 'en'
          ? `Student Registration Period — ${yrLabel} (${semLabel})`
          : `የተማሪዎች የመመዘገቢያ ወቅት ማሳወቂያ — ${yrLabel} (${semLabel})`
      );
      setMessage(
        lang === 'en'
          ? `Notice ${progLabel}:\n\nRegistration for ${yrLabel} (${semLabel}) is now open during the announced registration dates.\nPlease visit the Registrar / Administration Office with your Student ID to complete your semester registration on time.`
          : `ውድ ተማሪዎቻችን (${progLabel})፦\n\nየ${yrLabel} ${semLabel} የተማሪዎች መመዘገቢያ ወቅት መጀመሩን በአክብሮት እናሳውቃለን።\nሁሉም ተማሪዎች በተገለጸው የምዝገባ ጊዜ ውስጥ የመለያ ቁጥራችሁን በመያዝ በሪጅስትራር ጽሕፈት ቤት በመቅረብ ምዝገባችሁን እንድታጠናቅቁ እናሳስባለን።`
      );
    } else if (cat === 'TUITION_PAYMENT') {
      setCategory('TUITION_PAYMENT');
      setDateRangeLabel(t('ከመስከረም 5 – 15 ቀን (ምሳሌ)', 'e.g. Meskerem 5 – 15'));
      setTitle(
        lang === 'en'
          ? `Semester Tuition Payment Period — ${yrLabel} (${semLabel})`
          : `የሴሚስተር ትምህርት ክፍያ ጊዜ ማሳወቂያ — ${yrLabel} (${semLabel})`
      );
      setMessage(
        lang === 'en'
          ? `Notice ${progLabel}:\n\nPlease complete your ${yrLabel} (${semLabel}) semester tuition payment within the stated deadline:\n• Degree Program: ${DEFAULT_DEGREE_SEMESTER_FEE.toLocaleString('en-US')} ETB\n• Diploma Program: ${DEFAULT_DIPLOMA_SEMESTER_FEE.toLocaleString('en-US')} ETB\n\nKeep your receipt/reference number after payment so your Student Portal record is marked PAID.`
          : `ውድ ተማሪዎቻችን (${progLabel})፦\n\nየ${yrLabel} ${semLabel} የሴሚስተር ትምህርት ክፍያ በተገለጸው የክፍያ ጊዜ ውስጥ እንዲከፈል እናሳውቃለን፦\n• የድግሪ መርሐ ግብር ክፍያ፦ ${DEFAULT_DEGREE_SEMESTER_FEE.toLocaleString('en-US')} ብር\n• የዲፕሎማ መርሐ ግብር ክፍያ፦ ${DEFAULT_DIPLOMA_SEMESTER_FEE.toLocaleString('en-US')} ብር\n\nክፍያ ከፈጸሙ በኋላ ደረሰኝዎን ለጽሕፈት ቤት በማቅረብ በሲስተሙ እንዲመዘገብ ያድርጉ።`
      );
    } else if (cat === 'CLASS_START') {
      setCategory('CLASS_START');
      setDateRangeLabel(t('ሰኞ መስከረም 18 ቀን (ምሳሌ)', 'e.g. Monday, Meskerem 18'));
      setTitle(
        lang === 'en'
          ? `Official Class Start Date Notice — ${yrLabel} (${semLabel})`
          : `ትምህርት የሚጀመርበት ቀን ማሳወቂያ — ${yrLabel} (${semLabel})`
      );
      setMessage(
        lang === 'en'
          ? `Notice ${progLabel}:\n\nRegular classes for ${yrLabel} (${semLabel}) will officially begin on the announced start date.\nAll students are expected to attend from Day 1 with required study materials and completed registration.`
          : `ውድ ተማሪዎቻችን (${progLabel})፦\n\nየ${yrLabel} ${semLabel} መደበኛ ትምህርት በተጠቀሰው ቀን በይፋ እንደሚጀመር እናሳውቃለን።\nሁሉም ተማሪዎች ምዝገባቸውን አጠናቀው ከመጀመሪያው ቀን ጀምሮ በሰዓቱ በክፍል እንዲገኙ በአክብሮት እናሳስባለን።`
      );
    } else {
      setCategory('GENERAL');
      setDateRangeLabel('');
      setTitle(
        lang === 'en'
          ? `Important School Announcement — ${yrLabel} (${semLabel})`
          : `አስፈላጊ የትምህርት ቤት ማሳወቂያ — ${yrLabel} (${semLabel})`
      );
      setMessage(
        lang === 'en'
          ? `Dear Students (${progLabel}),\n\nPlease take note of the following important school update...`
          : `ውድ ተማሪዎቻችን (${progLabel})፦\n\nየሚከተለውን አስፈላጊ መረጃ እንድትገነዘቡ በትህትና እናሳውቃለን...`
      );
    }
  };

  const openNewComposer = (
    presetCategory: AnnouncementCategory,
    presetAudience: AnnouncementAudience = 'STUDENTS'
  ) => {
    setEditingId(null);
    setTargetAudience(presetAudience);
    setTargetProgram('ALL');
    setAcademicYear(currentYear);
    setSemester(currentSemester);
    setPinned(true);
    setPublishToPortal(true);
    setAlsoEmailStudents(true);
    applyTemplate(presetCategory, currentYear, currentSemester, 'ALL', presetAudience);
    setShowComposeModal(true);
  };

  const openEditModal = (ann: SchoolAnnouncement) => {
    setEditingId(ann.id);
    setCategory(ann.category);
    setTargetAudience(ann.targetAudience || 'STUDENTS');
    setTargetProgram(ann.targetProgram);
    setAcademicYear(ann.academicYear);
    setSemester(ann.semester);
    setDateRangeLabel(ann.dateRangeLabel || '');
    setTitle(ann.title);
    setMessage(ann.message);
    setPinned(ann.pinned);
    setPublishToPortal(true);
    setAlsoEmailStudents(false);
    setShowComposeModal(true);
  };

  const buildEmailBody = (ann: {
    category: AnnouncementCategory;
    targetProgram: AnnouncementTargetProgram;
    targetAudience?: AnnouncementAudience;
    academicYear: string;
    semester: string;
    dateRangeLabel?: string;
    message: string;
  }) => {
    const catLabel = lang === 'en' ? CATEGORY_META[ann.category].en : CATEGORY_META[ann.category].am;
    const aud = ann.targetAudience || 'STUDENTS';
    const progLabel =
      aud === 'TEACHERS'
        ? t('ለሁሉም መምህራን', 'All Instructors')
        : aud === 'BOTH'
        ? t('ለሁሉም ተማሪዎች እና መምህራን', 'All Students & Instructors')
        : ann.targetProgram === 'ALL'
        ? t('ሁሉም ተማሪዎች (ድግሪ እና ዲፕሎማ)', 'All Students (Degree & Diploma)')
        : formatProgram(ann.targetProgram, lang);
    const lines = [
      `📌 ${catLabel}`,
      `🎓 ${t('ተመልካቾች:', 'Audience:')} ${progLabel}`,
      `📅 ${t('የትምህርት ዘመን:', 'Academic Term:')} ${formatCalendarYear(ann.academicYear, lang)} · ${formatSemester(ann.semester, lang)}`
    ];
    if (ann.dateRangeLabel?.trim()) {
      lines.push(`⏰ ${t('የተወሰነ ጊዜ / ቀን:', 'Date / Period:')} ${ann.dateRangeLabel.trim()}`);
    }
    lines.push('', ann.message.trim());
    return lines.join('\n');
  };

  const sendEmailToTargets = async (ann: {
    category: AnnouncementCategory;
    targetProgram: AnnouncementTargetProgram;
    targetAudience?: AnnouncementAudience;
    academicYear: string;
    semester: string;
    dateRangeLabel?: string;
    title: string;
    message: string;
  }) => {
    const aud = ann.targetAudience || 'STUDENTS';
    const recipients: SchoolEmailRecipient[] = [];
    const seenEmails = new Set<string>();

    if (aud === 'STUDENTS' || aud === 'BOTH') {
      students
        .filter((s) => s.graduationStatus !== 'DROPPED_OUT')
        .filter((s) => (ann.targetProgram === 'ALL' ? true : s.program === ann.targetProgram))
        .filter((s) => Boolean(s.email && s.email.trim()))
        .forEach((s) => {
          const em = s.email!.trim();
          if (!seenEmails.has(em.toLowerCase())) {
            seenEmails.add(em.toLowerCase());
            recipients.push({ name: s.name, email: em, role: 'STUDENT' });
          }
        });
    }

    if (aud === 'TEACHERS' || aud === 'BOTH') {
      teacherProfiles.forEach((p) => {
        const em = (p.email || '').trim();
        if (em && !seenEmails.has(em.toLowerCase())) {
          seenEmails.add(em.toLowerCase());
          recipients.push({ name: p.teacherName || 'Instructor', email: em, role: 'TEACHER' });
        }
      });
    }

    if (recipients.length === 0) {
      showNotify(
        t(
          'ኢሜይል የተመዘገበላቸው ተቀባዮች አልተገኙም፤ በገጹ እና በቴሌግራም ቦት ላይ ማሳወቂያው ግን በቀጥታ ይታያል።',
          'No recipients have emails attached yet; the notice is still visible on the portals and Telegram bot.'
        ),
        'info'
      );
      return 0;
    }

    const resp = await sendSchoolEmailInBatches({
      recipients,
      subject: ann.title.trim(),
      message: buildEmailBody(ann),
      senderName: publisherName,
      senderRole: portalRole
    });

    if (resp.ok && resp.sentCount > 0) {
      showNotify(
        t(
          `✉️ ማሳወቂያው ለ${resp.sentCount} ተቀባዮች በኢሜይል በስኬት ተልኳል!`,
          `✉️ Announcement emailed to ${resp.sentCount} recipient(s)!`
        ),
        'success'
      );
      return resp.sentCount;
    }
    if (resp.status === 'PENDING_CONFIG') {
      showNotify(
        t(
          'የሰርቨር ኢሜይል አልተዋቀረም፤ ማሳወቂያው በገጹ እና በቴሌግራም ቦት ላይ በቀጥታ እንዲታይ ተደርጓል።',
          'Server SMTP not configured; the notice has been published to portals & Telegram bot.'
        ),
        'warning'
      );
      return 0;
    }
    showNotify(
      t(`ኢሜይል መላክ አልተቻለም፦ ${resp.error || 'Delivery error'}`, `Email broadcast issue: ${resp.error || 'Delivery error'}`),
      'warning'
    );
    return 0;
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !message.trim()) {
      showNotify(t('እባክዎ ርዕስ እና መልዕክት ያስገቡ!', 'Please enter both title and message!'), 'error');
      return;
    }
    if (!publishToPortal && !alsoEmailStudents) {
      showNotify(t('ቢያንስ በተማሪዎች ገጽ ላይ መለጠፍ ወይም በኢሜይል መላክ ይምረጡ!', 'Select Portal Notice Board or Email Broadcast (or both).'), 'warning');
      return;
    }

    setIsSubmitting(true);
    try {
      let sentCount = 0;
      if (alsoEmailStudents) {
        sentCount = await sendEmailToTargets({
          category,
          targetProgram,
          targetAudience,
          academicYear,
          semester,
          dateRangeLabel,
          title,
          message
        });
      }

      if (publishToPortal) {
        const now = Date.now();
        const existing = editingId ? announcements.find((a) => a.id === editingId) : undefined;
        const payload: SchoolAnnouncement = {
          id: existing?.id || `ann_${now}_${Math.random().toString(36).slice(2, 6)}`,
          category,
          targetProgram,
          targetAudience,
          academicYear,
          semester,
          title: title.trim(),
          message: message.trim(),
          dateRangeLabel: dateRangeLabel.trim() || undefined,
          pinned,
          active: true,
          emailBroadcastCount: (existing?.emailBroadcastCount || 0) + sentCount,
          publishedBy: publisherName,
          publishedByRole: portalRole,
          createdAtIso: existing?.createdAtIso || new Date(now).toISOString(),
          createdAtMs: existing?.createdAtMs || now,
          updatedAtIso: new Date(now).toISOString(),
          updatedAtMs: now
        };
        await onSaveAnnouncement(payload);
      }
      setShowComposeModal(false);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleRebroadcastEmail = async (ann: SchoolAnnouncement) => {
    setIsSubmitting(true);
    try {
      const sentCount = await sendEmailToTargets(ann);
      if (sentCount > 0) {
        const now = Date.now();
        await onSaveAnnouncement({
          ...ann,
          emailBroadcastCount: (ann.emailBroadcastCount || 0) + sentCount,
          updatedAtIso: new Date(now).toISOString(),
          updatedAtMs: now
        });
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const filteredAnnouncements = useMemo(() => {
    const list = announcements.filter((a) => {
      if (categoryFilter !== 'ALL' && a.category !== categoryFilter) return false;
      const aud = a.targetAudience || 'STUDENTS';
      if (audienceFilter !== 'ALL' && aud !== audienceFilter) return false;
      return true;
    });
    return [...list].sort((a, b) => {
      if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
      return b.updatedAtMs - a.updatedAtMs;
    });
  }, [announcements, categoryFilter, audienceFilter]);

  const studentsWithEmailTotal = useMemo(
    () => students.filter((s) => s.graduationStatus !== 'DROPPED_OUT' && Boolean(s.email && s.email.trim())).length,
    [students]
  );

  return (
    <div className="space-y-5">
      {/* Header Banner */}
      <div className="bg-gradient-to-br from-emerald-950 via-slate-900 to-indigo-950 text-white rounded-3xl p-4 sm:p-6 shadow-md border border-emerald-800/70">
        <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-4">
          <div className="space-y-1.5 max-w-2xl">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-400/20 text-amber-300 border border-amber-400/40 text-[11px] font-bold">
              <Megaphone className="w-3.5 h-3.5" />
              <span>{t('የተማሪዎችና የመምህራን ይፋዊ ማሳወቂያ ማዕከል', 'Official Student & Instructor Notice Center')}</span>
            </span>
            <h3 className="text-lg sm:text-2xl font-black text-white flex items-center gap-2.5">
              <Bell className="w-6 h-6 text-amber-400 shrink-0" />
              <span>{t('ለተማሪዎች እና ለመምህራን ማሳወቂያ መላኪያና መለጠፊያ', 'Student & Teacher Notices & Announcements')}</span>
            </h3>
            <p className="text-xs sm:text-sm text-emerald-100/90 leading-relaxed">
              {t(
                'የመመዘገቢያ ወቅት፣ የክፍያ ጊዜ፣ ትምህርት የሚጀመርበት ጊዜ እና ለመምህራን የተቀመጡ ማስታወቂያዎችን በየገጹ እና በቴሌግራም ቦት ላይ ይለጥፉ እንዲሁም በኢሜይል ይላኩ።',
                'Publish notices for Students, Instructors, or Both directly to portals, Telegram Bot, and email broadcast.'
              )}
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => openNewComposer('GENERAL', 'TEACHERS')}
              className="inline-flex items-center gap-1.5 bg-indigo-500 hover:bg-indigo-600 text-white font-black text-xs px-4 py-2.5 rounded-xl shadow-md cursor-pointer min-h-[42px]"
            >
              <Users className="w-4 h-4" />
              <span>{t('የመምህራን ማስታወቂያ ፍጠር', 'New Teacher Notice')}</span>
            </button>
            <button
              type="button"
              onClick={() => openNewComposer('REGISTRATION', 'STUDENTS')}
              className="inline-flex items-center gap-1.5 bg-amber-500 hover:bg-amber-600 text-slate-950 font-black text-xs px-4 py-2.5 rounded-xl shadow-md cursor-pointer min-h-[42px]"
            >
              <Plus className="w-4 h-4" />
              <span>{t('የተማሪዎች ማሳወቂያ ፍጠር', 'New Student Notice')}</span>
            </button>
          </div>
        </div>

        {/* Quick 1-Click Preset Cards for the 4 Requested Announcement Types */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 mt-5 pt-4 border-t border-white/15">
          <button
            type="button"
            onClick={() => openNewComposer('REGISTRATION')}
            className="text-left bg-white/10 hover:bg-white/15 border border-white/15 rounded-2xl p-3 transition-all cursor-pointer group"
          >
            <div className="flex items-center justify-between">
              <ClipboardList className="w-5 h-5 text-indigo-300" />
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-indigo-500/30 text-indigo-100">
                + {t('ፍጠር', 'Create')}
              </span>
            </div>
            <p className="font-black text-xs text-white mt-2">{t('የመመዘገቢያ ወቅት', 'Registration Period')}</p>
            <p className="text-[10px] text-emerald-100/75 mt-0.5">
              {t('የሴሚስተር ምዝገባ ቀንና መመሪያ', 'Semester registration dates & instructions')}
            </p>
          </button>

          <button
            type="button"
            onClick={() => openNewComposer('TUITION_PAYMENT')}
            className="text-left bg-white/10 hover:bg-white/15 border border-white/15 rounded-2xl p-3 transition-all cursor-pointer group"
          >
            <div className="flex items-center justify-between">
              <Wallet className="w-5 h-5 text-emerald-300" />
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/30 text-emerald-100">
                + {t('ፍጠር', 'Create')}
              </span>
            </div>
            <p className="font-black text-xs text-white mt-2">{t('የክፍያ ጊዜ', 'Tuition Payment Period')}</p>
            <p className="text-[10px] text-emerald-100/75 mt-0.5">
              {t('ድግሪ 4,000 ብር / ዲፕሎማ 2,500 ብር', 'Degree 4,000 ETB / Diploma 2,500 ETB')}
            </p>
          </button>

          <button
            type="button"
            onClick={() => openNewComposer('CLASS_START')}
            className="text-left bg-white/10 hover:bg-white/15 border border-white/15 rounded-2xl p-3 transition-all cursor-pointer group"
          >
            <div className="flex items-center justify-between">
              <Calendar className="w-5 h-5 text-amber-300" />
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-500/30 text-amber-100">
                + {t('ፍጠር', 'Create')}
              </span>
            </div>
            <p className="font-black text-xs text-white mt-2">{t('ትምህርት የሚጀመርበት ጊዜ', 'Classes Start Date')}</p>
            <p className="text-[10px] text-emerald-100/75 mt-0.5">
              {t('የመጀመሪያ የትምህርት ቀን ማሳወቂያ', 'Opening day & attendance reminder')}
            </p>
          </button>

          <button
            type="button"
            onClick={() => openNewComposer('GENERAL')}
            className="text-left bg-white/10 hover:bg-white/15 border border-white/15 rounded-2xl p-3 transition-all cursor-pointer group"
          >
            <div className="flex items-center justify-between">
              <Sparkles className="w-5 h-5 text-sky-300" />
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-sky-500/30 text-sky-100">
                + {t('ፍጠር', 'Create')}
              </span>
            </div>
            <p className="font-black text-xs text-white mt-2">{t('ለተለያዩ ጉዳዮች ማሳወቂያ', 'General / Various Notices')}</p>
            <p className="text-[10px] text-emerald-100/75 mt-0.5">
              {t(`ለ${students.length} ተማሪዎች (${studentsWithEmailTotal} በኢሜይል)`, `${students.length} students (${studentsWithEmailTotal} w/ email)`)}
            </p>
          </button>
        </div>
      </div>

      {/* Category & Audience Filter Strip */}
      <div className="bg-white rounded-3xl p-3.5 shadow-sm border border-slate-200/80 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5 text-xs">
          {(
            [
              { id: 'ALL', label: t('ሁሉም ማሳወቂያዎች', 'All Notices') },
              { id: 'REGISTRATION', label: t('የመመዘገቢያ ወቅት', 'Registration') },
              { id: 'TUITION_PAYMENT', label: t('የክፍያ ጊዜ', 'Tuition Payment') },
              { id: 'CLASS_START', label: t('ትምህርት የሚጀመርበት', 'Class Start') },
              { id: 'GENERAL', label: t('ልዩ ልዩ ጉዳዮች', 'General') }
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setCategoryFilter(tab.id)}
              className={`px-3 py-1.5 rounded-xl font-bold transition-all cursor-pointer ${
                categoryFilter === tab.id
                  ? 'bg-emerald-800 text-white shadow-2xs'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <div className="flex items-center gap-1 bg-indigo-50 p-1 rounded-xl border border-indigo-200">
            {(
              [
                { id: 'ALL', label: t('ሁሉም ታዳሚ', 'All') },
                { id: 'STUDENTS', label: t('ተማሪዎች', 'Students') },
                { id: 'TEACHERS', label: t('መምህራን', 'Teachers') },
                { id: 'BOTH', label: t('ተማሪ + መምህር', 'Both') }
              ] as const
            ).map((aud) => (
              <button
                key={aud.id}
                type="button"
                onClick={() => setAudienceFilter(aud.id)}
                className={`px-2.5 py-1 rounded-lg font-bold transition-all cursor-pointer ${
                  audienceFilter === aud.id ? 'bg-indigo-700 text-white shadow-2xs' : 'text-indigo-900 hover:bg-indigo-100'
                }`}
              >
                {aud.label}
              </button>
            ))}
          </div>
          <span className="text-xs font-bold text-slate-500">
            {filteredAnnouncements.length} {t('ማሳወቂያ(ዎች)', 'notice(s)')}
          </span>
        </div>
      </div>

      {/* Announcements List */}
      {filteredAnnouncements.length === 0 ? (
        <div className="bg-white rounded-3xl p-10 text-center border border-slate-200 text-slate-500 space-y-2">
          <Megaphone className="w-10 h-10 text-slate-300 mx-auto" />
          <p className="text-xs font-bold">
            {t(
              'ገና ምንም ማሳወቂያ አልተለጠፈም፤ ከላይ ያሉትን አዝራሮች ተጭነው ለተማሪዎች ወይም ለመምህራን ማሳወቂያ ይፍጠሩ።',
              'No announcements published yet. Use the buttons above to publish notices for Students or Instructors.'
            )}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filteredAnnouncements.map((ann) => {
            const meta = CATEGORY_META[ann.category] || CATEGORY_META.GENERAL;
            const aud = ann.targetAudience || 'STUDENTS';
            return (
              <div
                key={ann.id}
                className={`rounded-3xl border p-4 sm:p-5 bg-white shadow-xs flex flex-col justify-between gap-3 ${
                  !ann.active ? 'opacity-65 border-slate-200 bg-slate-50' : 'border-slate-200'
                }`}
              >
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-black border ${meta.badgeClass}`}>
                        {lang === 'en' ? meta.en : meta.am}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-black ${
                          aud === 'TEACHERS'
                            ? 'bg-indigo-100 text-indigo-900 border border-indigo-200'
                            : aud === 'BOTH'
                            ? 'bg-teal-100 text-teal-900 border border-teal-200'
                            : 'bg-slate-100 text-slate-700'
                        }`}
                      >
                        {aud === 'TEACHERS'
                          ? t('👨‍🏫 ለመምህራን', '👨‍🏫 Teachers')
                          : aud === 'BOTH'
                          ? t('🏫 ለተማሪዎች እና መምህራን', '🏫 Students & Teachers')
                          : ann.targetProgram === 'ALL'
                          ? t('🎓 ሁሉም ተማሪዎች', '🎓 All Students')
                          : formatProgram(ann.targetProgram, lang)}
                      </span>
                      {ann.pinned && (
                        <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-900">
                          <Pin className="w-2.5 h-2.5" />
                          <span>{t('የተሰካ', 'Pinned')}</span>
                        </span>
                      )}
                      {!ann.active && (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 text-rose-800">
                          {t('ተደብቋል', 'Hidden')}
                        </span>
                      )}
                    </div>

                    <span className="text-[10px] font-mono text-slate-400">
                      {formatCalendarYear(ann.academicYear, lang)} · {formatSemester(ann.semester, lang)}
                    </span>
                  </div>

                  <h4 className="font-black text-sm sm:text-base text-slate-900">{ann.title}</h4>

                  {ann.dateRangeLabel && (
                    <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-amber-50 border border-amber-200 text-[11px] font-extrabold text-amber-950">
                      <Calendar className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                      <span>{ann.dateRangeLabel}</span>
                    </div>
                  )}

                  <p className="text-xs text-slate-700 whitespace-pre-line leading-relaxed bg-slate-50 rounded-2xl p-3 border border-slate-100">
                    {ann.message}
                  </p>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-slate-500">
                    <span>
                      {t('አዘጋጅ:', 'By:')} <strong>{ann.publishedBy}</strong> ({ann.publishedByRole})
                    </span>
                    {typeof ann.emailBroadcastCount === 'number' && ann.emailBroadcastCount > 0 && (
                      <span className="inline-flex items-center gap-1 text-sky-700 font-bold">
                        <Mail className="w-3 h-3" />
                        <span>{t(`ለ${ann.emailBroadcastCount} በኢሜይል ተልኳል`, `Emailed to ${ann.emailBroadcastCount}`)}</span>
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      disabled={isSubmitting}
                      onClick={() => void handleRebroadcastEmail(ann)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-sky-50 hover:bg-sky-100 text-sky-800 border border-sky-200 text-[11px] font-bold cursor-pointer"
                    >
                      <Send className="w-3 h-3" />
                      <span>{t('በኢሜይል ላክ', 'Email Students')}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        void onSaveAnnouncement({
                          ...ann,
                          active: !ann.active,
                          updatedAtIso: new Date().toISOString(),
                          updatedAtMs: Date.now()
                        })
                      }
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-slate-50 hover:bg-slate-100 text-slate-700 border border-slate-200 text-[11px] font-bold cursor-pointer"
                    >
                      {ann.active ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                      <span>{ann.active ? t('ደብቅ', 'Hide') : t('አሳይ', 'Show')}</span>
                    </button>
                  </div>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => openEditModal(ann)}
                      className="p-1.5 rounded-lg text-blue-600 hover:bg-blue-50 cursor-pointer"
                      title={t('አስተካክል', 'Edit')}
                    >
                      <Edit className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (window.confirm(t('ይህን ማሳወቂያ ማጥፋት ይፈልጋሉ?', 'Delete this announcement?'))) {
                          void onDeleteAnnouncement(ann.id);
                        }
                      }}
                      className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 cursor-pointer"
                      title={t('ሰርዝ', 'Delete')}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Compose / Edit Announcement Modal */}
      {showComposeModal && (
        <div className="fixed inset-0 bg-slate-950/75 backdrop-blur-xs z-50 flex items-center justify-center p-2.5 sm:p-4 no-print overflow-y-auto">
          <div className="bg-white rounded-3xl shadow-2xl max-w-xl w-full overflow-hidden border border-slate-200 max-h-[93vh] flex flex-col my-auto">
            <div className="bg-emerald-950 text-white p-4.5 flex justify-between items-center shrink-0">
              <div className="flex items-center gap-2">
                <Megaphone className="w-5 h-5 text-amber-400" />
                <h3 className="font-bold text-sm">
                  {editingId
                    ? t('የተማሪዎች ማሳወቂያ ማስተካከያ', 'Edit Student Announcement')
                    : t('አዲስ የተማሪዎች ማሳወቂያ መላኪያ', 'Create Student Notice & Email Broadcast')}
                </h3>
              </div>
              <button type="button" onClick={() => setShowComposeModal(false)} className="text-slate-300 hover:text-white cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSave} className="p-4 sm:p-5 space-y-3.5 text-xs overflow-y-auto flex-1">
              {/* Audience Selector (Students / Teachers / Both) */}
              <div>
                <label className="block font-bold text-slate-700 mb-1.5">
                  {t('ማሳወቂያው የሚደርሳቸው አካላት (Target Audience)', 'Notice Audience')}
                </label>
                <div className="grid grid-cols-3 gap-1.5">
                  {(
                    [
                      { id: 'STUDENTS', am: '🎓 ለተማሪዎች', en: '🎓 Students' },
                      { id: 'TEACHERS', am: '👨‍🏫 ለመምህራን', en: '👨‍🏫 Teachers' },
                      { id: 'BOTH', am: '🏫 ለሁሉም (ተማሪ + መምህር)', en: '🏫 Both' }
                    ] as const
                  ).map((aud) => (
                    <button
                      key={aud.id}
                      type="button"
                      onClick={() => {
                        setTargetAudience(aud.id);
                        if (!editingId) {
                          applyTemplate(category, academicYear, semester, targetProgram, aud.id);
                        }
                      }}
                      className={`px-2.5 py-2 rounded-xl text-[11px] font-bold border transition-all cursor-pointer ${
                        targetAudience === aud.id
                          ? 'bg-indigo-700 text-white border-indigo-800 shadow-xs'
                          : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {lang === 'en' ? aud.en : aud.am}
                    </button>
                  ))}
                </div>
              </div>

              {/* Category Quick Switcher */}
              <div>
                <label className="block font-bold text-slate-700 mb-1.5">
                  {t('የማሳወቂያው ዓይነት (Category)', 'Announcement Type')}
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                  {(['REGISTRATION', 'TUITION_PAYMENT', 'CLASS_START', 'GENERAL'] as AnnouncementCategory[]).map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => {
                        if (!editingId) {
                          applyTemplate(cat, academicYear, semester, targetProgram, targetAudience);
                        } else {
                          setCategory(cat);
                        }
                      }}
                      className={`px-2.5 py-2 rounded-xl text-[11px] font-bold border transition-all cursor-pointer ${
                        category === cat
                          ? 'bg-emerald-800 text-white border-emerald-900 shadow-xs'
                          : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {lang === 'en' ? CATEGORY_META[cat].en : CATEGORY_META[cat].am}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    {t('ተመልካች ፕሮግራም', 'Target Program')}
                  </label>
                  <select
                    value={targetProgram}
                    disabled={targetAudience === 'TEACHERS'}
                    onChange={(e) => setTargetProgram(e.target.value as AnnouncementTargetProgram)}
                    className="w-full p-2.5 border rounded-xl bg-slate-50 border-slate-300 font-bold cursor-pointer disabled:opacity-60"
                  >
                    <option value="ALL">{t('ሁሉም (ድግሪ እና ዲፕሎማ)', 'All Programs')}</option>
                    <option value="Degree">{t('የድግሪ ብቻ', 'Degree Only')}</option>
                    <option value="Diploma">{t('የዲፕሎማ ብቻ', 'Diploma Only')}</option>
                  </select>
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">{t('የትምህርት ዘመን', 'Academic Year')}</label>
                  <select
                    value={academicYear}
                    onChange={(e) => setAcademicYear(e.target.value)}
                    className="w-full p-2.5 border rounded-xl bg-slate-50 border-slate-300 font-bold cursor-pointer"
                  >
                    {yearOptions.map((y) => (
                      <option key={y} value={y}>
                        {formatCalendarYear(y, lang)}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">{t('ሴሚስተር', 'Semester')}</label>
                  <select
                    value={semester}
                    onChange={(e) => setSemester(e.target.value)}
                    className="w-full p-2.5 border rounded-xl bg-slate-50 border-slate-300 font-bold cursor-pointer"
                  >
                    <option value="1">{formatSemester('1', lang)}</option>
                    <option value="2">{formatSemester('2', lang)}</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  {t('ቀን / የጊዜ ገደብ (ለምሳሌ ከመስከረም 1 - 10 ቀን)', 'Schedule / Date Window (Optional)')}
                </label>
                <input
                  type="text"
                  value={dateRangeLabel}
                  onChange={(e) => setDateRangeLabel(e.target.value)}
                  maxLength={160}
                  placeholder={t('ምሳሌ: ከመስከረም 1 እስከ 10 ቀን 2019 ዓ.ም', 'e.g., Oct 12 – Oct 20, 2026')}
                  className="w-full p-2.5 border rounded-xl bg-amber-50/50 border-amber-300 font-semibold focus:bg-white focus:ring-2 focus:ring-amber-500"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">{t('የማሳወቂያው ርዕስ', 'Notice Headline')}</label>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  maxLength={200}
                  required
                  className="w-full p-2.5 border rounded-xl bg-slate-50 border-slate-300 font-bold focus:bg-white focus:ring-2 focus:ring-emerald-700"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">{t('ዝርዝር መልዕክት', 'Detailed Message')}</label>
                <textarea
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  rows={5}
                  maxLength={2000}
                  required
                  className="w-full p-3 border rounded-xl bg-slate-50 border-slate-300 focus:bg-white focus:ring-2 focus:ring-emerald-700 leading-relaxed"
                />
              </div>

              {/* Delivery Channels */}
              <div className="bg-slate-50 rounded-2xl p-3 border border-slate-200 space-y-2">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={publishToPortal}
                    onChange={(e) => setPublishToPortal(e.target.checked)}
                    className="rounded border-slate-300 text-emerald-700"
                  />
                  <span className="font-bold text-slate-800">
                    {targetAudience === 'TEACHERS'
                      ? t(
                          `በመምህራን ገጽ እና በቴሌግራም ቦት ላይ ለጥፍ (${activeTeachersCount} መምህራን)`,
                          `Publish on Teacher Portal & Telegram Bot (${activeTeachersCount} instructors)`
                        )
                      : targetAudience === 'BOTH'
                      ? t(
                          `በተማሪዎች፣ በመምህራን ገጽ እና በቴሌግራም ቦት ላይ ለጥፍ`,
                          `Publish on Student & Teacher Portals + Telegram Bot`
                        )
                      : t(
                          `በሁሉም ተማሪዎች ገጽ እና በቴሌግራም ቦት ላይ ለጥፍ (${targetStudentsCount} ተማሪዎች)`,
                          `Publish on Student Portal & Telegram Bot (${targetStudentsCount} students)`
                        )}
                  </span>
                </label>

                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={alsoEmailStudents}
                    onChange={(e) => setAlsoEmailStudents(e.target.checked)}
                    className="rounded border-slate-300 text-sky-700"
                  />
                  <span className="font-bold text-sky-900">
                    {t(
                      `በተጨማሪም ኢሜይል ላላቸው በኢሜይል ላክ (${targetStudentsWithEmail.length + targetTeachersWithEmail.length} ተቀባዮች)`,
                      `Also broadcast via Email (${targetStudentsWithEmail.length + targetTeachersWithEmail.length} recipient(s))`
                    )}
                  </span>
                </label>

                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={pinned}
                    onChange={(e) => setPinned(e.target.checked)}
                    className="rounded border-slate-300 text-amber-600"
                  />
                  <span className="font-semibold text-slate-700">
                    {t('ከላይ ሰክተህ አሳይ (Pin to top)', 'Pin notice to top of portal')}
                  </span>
                </label>
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowComposeModal(false)}
                  className="px-4 py-2 border rounded-xl hover:bg-slate-100 font-semibold text-slate-700 cursor-pointer"
                >
                  {t('ሰርዝ', 'Cancel')}
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-4 py-2 bg-emerald-800 hover:bg-emerald-900 disabled:opacity-50 text-white font-bold rounded-xl shadow-xs cursor-pointer inline-flex items-center gap-1.5"
                >
                  <Save className="w-4 h-4" />
                  <span>
                    {isSubmitting
                      ? t('በማስቀመጥ ላይ...', 'Publishing...')
                      : alsoEmailStudents
                      ? t('አትምና በኢሜይል ላክ', 'Publish & Send Email')
                      : t('ማሳወቂያውን ለጥፍ', 'Publish Notice')}
                  </span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
