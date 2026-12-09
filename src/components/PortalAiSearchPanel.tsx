import React, { useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowUpRight,
  BookOpen,
  ExternalLink,
  Globe,
  IdCard,
  Printer,
  RotateCcw,
  Search,
  Sparkles,
  Users
} from 'lucide-react';
import { Student } from '../types.ts';
import {
  PortalAiGroundingSource,
  PortalAiMatchedCourse,
  PortalAiMatchedStudent,
  PortalAiMatchedTeacher,
  queryPortalAiSearch
} from '../utils/clientContext.ts';
import { useLanguage } from '../utils/i18n.tsx';

interface ChatTurn {
  id: string;
  role: 'user' | 'model';
  text: string;
  createdAtIso: string;
  sources?: PortalAiGroundingSource[];
  matchedRecords?: {
    students: PortalAiMatchedStudent[];
    courses: PortalAiMatchedCourse[];
    teachers: PortalAiMatchedTeacher[];
  };
  webGroundingUsed?: boolean;
  error?: string;
}

interface PortalAiSearchPanelProps {
  role: 'ADMIN' | 'DEAN';
  currentYear: string;
  currentSemester: string;
  gradePublished: boolean;
  students: Student[];
  coursesCount: number;
  teachersCount: number;
  onSelectPrintTranscript?: (student: Student) => void;
  onSelectIdCard?: (student: Student) => void;
  onJumpToSection?: (section: 'courses' | 'students' | 'teachers' | 'finance' | 'security' | 'announcements') => void;
}

function renderFormattedInline(text: string): React.ReactNode[] {
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={idx} className="font-bold text-slate-900">
          {part.slice(2, -2)}
        </strong>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

function renderStructuredAnswer(text: string): React.ReactNode {
  const lines = String(text || '').split('\n');
  return (
    <div className="space-y-1.5 text-xs sm:text-sm leading-relaxed text-slate-800">
      {lines.map((rawLine, idx) => {
        const line = rawLine.trim();
        if (!line) {
          return <div key={idx} className="h-1" />;
        }
        if (/^#{1,3}\s+/.test(line)) {
          const headingText = line.replace(/^#{1,3}\s+/, '');
          return (
            <h4 key={idx} className="text-xs sm:text-sm font-extrabold text-emerald-900 pt-2">
              {renderFormattedInline(headingText)}
            </h4>
          );
        }
        if (/^[-*•]\s+/.test(line)) {
          const itemText = line.replace(/^[-*•]\s+/, '');
          return (
            <div key={idx} className="flex items-start gap-2 pl-1">
              <span className="text-emerald-700 font-bold select-none mt-0.5">•</span>
              <span className="min-w-0 flex-1">{renderFormattedInline(itemText)}</span>
            </div>
          );
        }
        if (/^\d+[.)]\s+/.test(line)) {
          const match = line.match(/^(\d+[.)])\s+(.*)$/);
          return (
            <div key={idx} className="flex items-start gap-2 pl-1">
              <span className="text-emerald-800 font-bold tabular-nums shrink-0">{match?.[1]}</span>
              <span className="min-w-0 flex-1">{renderFormattedInline(match?.[2] || line)}</span>
            </div>
          );
        }
        return <p key={idx}>{renderFormattedInline(line)}</p>;
      })}
    </div>
  );
}

export const PortalAiSearchPanel: React.FC<PortalAiSearchPanelProps> = ({
  role,
  currentYear,
  currentSemester,
  gradePublished,
  students,
  coursesCount,
  teachersCount,
  onSelectPrintTranscript,
  onSelectIdCard,
  onJumpToSection
}) => {
  const { lang, t } = useLanguage();
  const [queryInput, setQueryInput] = useState('');
  const [includeWebGrounding, setIncludeWebGrounding] = useState(false);
  const [isSearching, setIsSearching] = useState(false);
  const [turns, setTurns] = useState<ChatTurn[]>([]);
  const [lastError, setLastError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const studentMap = useMemo(() => {
    const map = new Map<string, Student>();
    students.forEach((s) => map.set(s.uid, s));
    return map;
  }, [students]);

  const starterPrompts = useMemo(() => {
    if (role === 'ADMIN') {
      return lang === 'en'
        ? [
            'Give me an overview of students, instructors, tuition payments, and security status today',
            'Which students are leading in GPA across Degree and Diploma, and are any fees unpaid?',
            'Are there unread security alerts, blocked browsers, or active online sessions?',
            'Explain best practices for Ethiopian theology college academic governance & grading standards'
          ]
        : [
            'ዛሬ ያለው የተማሪዎች፣ የመምህራን፣ የክፍያ እና የደህንነት አጠቃላይ ሁኔታ ማጠቃለያ ስጠኝ',
            'ከፍተኛ GPA ያላቸው የድግሪ እና ዲፕሎማ ተማሪዎች እነማን ናቸው? ክፍያ ያልከፈሉ አሉ?',
            'ያልተነበቡ የደህንነት ማስጠንቀቂያዎች፣ የታገዱ ብሮዘሮች እና የቀጥታ ሰው ገብ መረጃ አለ?',
            'የኢትዮጵያ የትምህርት ዘመን አቆጣጠር እና የመጽሐፍ ቅዱስ ኮሌጅ አስተዳደር ተጓዳኝ መረጃ ስጠኝ'
          ];
    }
    return lang === 'en'
      ? [
          'Show top GPA Degree & Diploma students and overall gradebook completion for this semester',
          'Which courses still have missing instructor grades or pending exam submissions?',
          'List selective students, dropouts, and students with pending tuition balances',
          'Provide related theological resources on Biblical Hermeneutics and Pastoral Ministry curriculum'
        ]
      : [
          'የዚህ ሴሚስተር ከፍተኛ GPA ያላቸው የድግሪና ዲፕሎማ ተማሪዎች እነማን ናቸው?',
          'ውጤት ያልተሞላባቸው ኮርሶች እና የመምህራን የፈተና አፈጻጸም ሁኔታ አሳየኝ',
          'ኮርስ መራጮች (Selective)፣ ያቋረጡ እና ክፍያ ያላጠናቀቁ ተማሪዎችን ዘርዝር',
          'ስለ መጽሐፍ ቅዱስ ትርጓሜ (Hermeneutics) እና የነገረ-መለኮት ሥርዓተ-ትምህርት ተጓዳኝ መረጃ ስጥ'
        ];
  }, [role, lang]);

  const submitQuery = async (overrideQuery?: string) => {
    const cleanQuery = String(overrideQuery ?? queryInput).trim();
    if (!cleanQuery || isSearching) return;

    const userTurn: ChatTurn = {
      id: `u_${Date.now()}`,
      role: 'user',
      text: cleanQuery,
      createdAtIso: new Date().toISOString()
    };

    const compactHistory = turns
      .filter((tr) => !tr.error && tr.text)
      .slice(-6)
      .map((tr) => ({ role: tr.role, text: tr.text }));

    setTurns((prev) => [...prev, userTurn]);
    setQueryInput('');
    setLastError(null);
    setIsSearching(true);

    const result = await queryPortalAiSearch({
      query: cleanQuery,
      role,
      lang,
      includeWebGrounding,
      history: compactHistory,
      localSnapshotHint: {
        currentYear,
        currentSemester,
        gradePublished,
        studentCount: students.length,
        courseCount: coursesCount
      }
    });

    setIsSearching(false);

    if (!result.ok || !result.answer) {
      const errMsg = result.error || t('የAI ፍለጋ አልተሳካም።', 'AI Search request failed.');
      setLastError(errMsg);
      setTurns((prev) => [
        ...prev,
        {
          id: `e_${Date.now()}`,
          role: 'model',
          text: '',
          error: errMsg,
          createdAtIso: new Date().toISOString()
        }
      ]);
      return;
    }

    setTurns((prev) => [
      ...prev,
      {
        id: `m_${Date.now()}`,
        role: 'model',
        text: result.answer || '',
        sources: result.sources || [],
        matchedRecords: result.matchedRecords,
        webGroundingUsed: Boolean(result.webGroundingUsed),
        createdAtIso: new Date().toISOString()
      }
    ]);
  };

  const handleSubmitForm = (e: React.FormEvent) => {
    e.preventDefault();
    void submitQuery();
  };

  const handleResetConversation = () => {
    setTurns([]);
    setLastError(null);
    setQueryInput('');
    inputRef.current?.focus();
  };

  return (
    <div className="bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden">
      {/* Header Bar */}
      <div className="px-4 sm:px-6 py-4 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-3 bg-slate-50/70">
        <div className="min-w-0">
          <h3 className="text-base sm:text-lg font-extrabold text-slate-900 flex items-center gap-2">
            <Sparkles className="w-5 h-5 text-emerald-700 shrink-0" />
            <span>
              {t('የሲስተም እና ተጓዳኝ መረጃዎች AI መፈለጊያ', 'AI System & Related Knowledge Search')}
            </span>
          </h3>
          <p className="text-xs text-slate-600 mt-0.5 tabular-nums">
            {role === 'ADMIN'
              ? t(
                  `${students.length} ተማሪዎች · ${coursesCount} ኮርሶች · ${teachersCount} መምህራን · ደህንነት፣ ፋይናንስ እና ተጓዳኝ መረጃዎች`,
                  `${students.length} students · ${coursesCount} courses · ${teachersCount} instructors · security, finance & related knowledge`
                )
              : t(
                  `${students.length} ተማሪዎች · ${coursesCount} ኮርሶች · ${teachersCount} መምህራን · ውጤት፣ ትምህርት እና ተጓዳኝ መረጃዎች`,
                  `${students.length} students · ${coursesCount} courses · ${teachersCount} instructors · academics & related knowledge`
                )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setIncludeWebGrounding((prev) => !prev)}
            className={`px-3 py-2 rounded-xl text-xs font-bold border transition-colors flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 min-h-[40px] ${
              includeWebGrounding
                ? 'bg-emerald-800 text-white border-emerald-800 hover:bg-emerald-900'
                : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
            }`}
            title={t(
              'ከትምህርት ቤቱ መረጃ ባሻገር ተጓዳኝ የውጭ/የድረ-ገጽ መረጃዎችን ያካትታል',
              'Include related external web knowledge alongside school database records'
            )}
          >
            <Globe className="w-4 h-4 shrink-0" />
            <span>
              {includeWebGrounding
                ? t('የውጭ ተጓዳኝ ፍለጋ: በርቷል', 'Web Grounding: On')
                : t('የሲስተም መረጃ ብቻ', 'System Data Only')}
            </span>
          </button>

          {turns.length > 0 && (
            <button
              type="button"
              onClick={handleResetConversation}
              className="px-3 py-2 rounded-xl text-xs font-bold bg-white border border-slate-300 text-slate-700 hover:bg-slate-100 transition-colors flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 min-h-[40px]"
            >
              <RotateCcw className="w-3.5 h-3.5 shrink-0" />
              <span>{t('አዲስ ፍለጋ', 'Clear')}</span>
            </button>
          )}
        </div>
      </div>

      {/* Search Form */}
      <div className="p-4 sm:p-6 space-y-4">
        <form onSubmit={handleSubmitForm} className="flex flex-col sm:flex-row gap-2.5">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              ref={inputRef}
              type="text"
              value={queryInput}
              onChange={(e) => setQueryInput(e.target.value)}
              placeholder={t(
                'በአማርኛ ወይም በእንግሊዝኛ ማንኛውንም ስለ ተማሪ፣ ውጤት፣ ኮርስ፣ ክፍያ ወይም ተጓዳኝ ጉዳይ ይጠይቁ...',
                'Ask in Amharic or English about students, grades, courses, fees, or related topics...'
              )}
              className="w-full pl-10 pr-4 py-3 text-xs sm:text-sm bg-slate-50 border border-slate-300 rounded-xl text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-700 focus:bg-white min-h-[46px]"
              disabled={isSearching}
            />
          </div>
          <button
            type="submit"
            disabled={isSearching || !queryInput.trim()}
            className="px-5 py-3 bg-emerald-800 hover:bg-emerald-900 disabled:bg-slate-300 disabled:text-slate-500 text-white text-xs sm:text-sm font-bold rounded-xl transition-colors flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap shrink-0 min-h-[46px]"
          >
            <Sparkles className="w-4 h-4 shrink-0" />
            <span>{isSearching ? t('በመፈለግ ላይ...', 'Searching...') : t('በAI ፈልግ', 'Ask AI')}</span>
          </button>
        </form>

        {/* Global error notice if last request failed */}
        {lastError && (
          <div className="p-3.5 rounded-xl border border-rose-200 bg-rose-50 text-rose-900 text-xs flex items-start gap-2.5">
            <AlertCircle className="w-4 h-4 text-rose-700 shrink-0 mt-0.5" />
            <div className="min-w-0 flex-1">
              <p className="font-bold">{t('የAI መፈለጊያ ማስታወቂያ', 'AI Search Notice')}</p>
              <p className="mt-0.5 text-rose-800">{lastError}</p>
            </div>
          </div>
        )}

        {/* Empty State Starter Prompts */}
        {turns.length === 0 && !isSearching && (
          <div className="space-y-3 pt-1">
            <p className="text-xs font-bold text-slate-600">
              {t('ፈጣን የፍለጋ ምሳሌዎች (ይጫኑ እና ይሞክሩ)፦', 'Quick search examples (click to run):')}
            </p>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
              {starterPrompts.map((promptText, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => void submitQuery(promptText)}
                  className="text-left p-3.5 rounded-xl border border-slate-200 bg-slate-50/60 hover:bg-emerald-50/60 hover:border-emerald-300 transition-colors flex items-start justify-between gap-2.5 cursor-pointer group"
                >
                  <span className="text-xs font-medium text-slate-700 group-hover:text-emerald-950 leading-relaxed">
                    {promptText}
                  </span>
                  <ArrowUpRight className="w-4 h-4 text-slate-400 group-hover:text-emerald-700 shrink-0 mt-0.5" />
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Conversation Thread */}
        {(turns.length > 0 || isSearching) && (
          <div className="space-y-4 pt-2 border-t border-slate-200">
            {turns.map((turn) => {
              if (turn.role === 'user') {
                return (
                  <div key={turn.id} className="flex justify-end">
                    <div className="max-w-3xl bg-emerald-800 text-white px-4 py-2.5 rounded-2xl rounded-tr-sm text-xs sm:text-sm font-medium leading-relaxed">
                      {turn.text}
                    </div>
                  </div>
                );
              }

              if (turn.error) {
                return (
                  <div
                    key={turn.id}
                    className="p-4 rounded-2xl border border-rose-200 bg-rose-50/80 text-xs text-rose-900"
                  >
                    <span className="font-bold">{t('ስህተት፦ ', 'Error: ')}</span>
                    {turn.error}
                  </div>
                );
              }

              const matchedStudents = turn.matchedRecords?.students || [];
              const matchedCourses = turn.matchedRecords?.courses || [];
              const matchedTeachers = turn.matchedRecords?.teachers || [];
              const hasMatches =
                matchedStudents.length > 0 || matchedCourses.length > 0 || matchedTeachers.length > 0;
              const sources = turn.sources || [];

              return (
                <div
                  key={turn.id}
                  className="p-4 sm:p-5 rounded-2xl border border-slate-200 bg-slate-50/40 space-y-4"
                >
                  {/* Answer Header Meta */}
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 border-b border-slate-200 pb-2">
                    <span className="font-bold text-emerald-800 flex items-center gap-1.5">
                      <Sparkles className="w-3.5 h-3.5 shrink-0" />
                      <span>
                        {t('የAI ትንታኔና መልስ', 'AI Analysis & Answer')}
                        {turn.webGroundingUsed
                          ? t(' · የሲስተም እና የውጭ መረጃ', ' · System + Web Sources')
                          : t(' · ከቀጥታ ዳታቤዝ', ' · Live School Database')}
                      </span>
                    </span>
                    <span className="tabular-nums">
                      {new Date(turn.createdAtIso).toLocaleTimeString(lang === 'en' ? 'en-US' : 'am-ET', {
                        hour: '2-digit',
                        minute: '2-digit'
                      })}
                    </span>
                  </div>

                  {/* Structured Answer Body */}
                  {renderStructuredAnswer(turn.text)}

                  {/* Quick-Action Matched Records from System */}
                  {hasMatches && (
                    <div className="pt-3 border-t border-slate-200 space-y-3">
                      <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                        {t('ከሲስተሙ የተገኙ ቀጥታ መዝገቦች (Quick Actions)', 'Matched School Records (Quick Actions)')}
                      </p>

                      {matchedStudents.length > 0 && (
                        <div className="space-y-1.5">
                          <div className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                            <Users className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                            <span>{t('ተማሪዎች', 'Students')}</span>
                          </div>
                          <div className="divide-y divide-slate-200 border border-slate-200 rounded-xl bg-white">
                            {matchedStudents.map((ms) => {
                              const fullStudent = studentMap.get(ms.uid);
                              return (
                                <div
                                  key={ms.uid}
                                  className="px-3 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                                >
                                  <div className="min-w-0">
                                    <div className="font-bold text-slate-900 truncate">
                                      {ms.name}
                                      {ms.nameEn ? ` (${ms.nameEn})` : ''}
                                    </div>
                                    <div className="text-[11px] text-slate-500 tabular-nums mt-0.5">
                                      {ms.id} · {ms.program} · GPA {ms.gpaStr} · {ms.feeStatusLabel}
                                    </div>
                                  </div>
                                  <div className="flex items-center gap-1.5 shrink-0">
                                    {fullStudent && onSelectPrintTranscript && (
                                      <button
                                        type="button"
                                        onClick={() => onSelectPrintTranscript(fullStudent)}
                                        className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-800 text-[11px] font-bold flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
                                      >
                                        <Printer className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                                        <span>{t('ትራንስክሪፕት', 'Transcript')}</span>
                                      </button>
                                    )}
                                    {fullStudent && onSelectIdCard && (
                                      <button
                                        type="button"
                                        onClick={() => onSelectIdCard(fullStudent)}
                                        className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-800 text-[11px] font-bold flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
                                      >
                                        <IdCard className="w-3.5 h-3.5 text-indigo-700 shrink-0" />
                                        <span>{t('መታወቂያ', 'ID Card')}</span>
                                      </button>
                                    )}
                                    <button
                                      type="button"
                                      onClick={() =>
                                        void submitQuery(
                                          t(
                                            `ስለ ተማሪ ${ms.name} (${ms.id}) ሁሉንም የኮርስ ውጤቶች፣ ክፍያ እና ዝርዝር መረጃ አሳየኝ`,
                                            `Show complete course grades, tuition fees, and academic profile for ${ms.name} (${ms.id})`
                                          )
                                        )
                                      }
                                      className="px-2.5 py-1.5 rounded-lg border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-900 text-[11px] font-bold cursor-pointer whitespace-nowrap shrink-0"
                                    >
                                      {t('ዝርዝር ጠይቅ', 'Details')}
                                    </button>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      {matchedCourses.length > 0 && (
                        <div className="space-y-1.5">
                          <div className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                            <BookOpen className="w-3.5 h-3.5 text-indigo-700 shrink-0" />
                            <span>{t('ኮርሶች', 'Courses')}</span>
                          </div>
                          <div className="divide-y divide-slate-200 border border-slate-200 rounded-xl bg-white">
                            {matchedCourses.map((mc) => (
                              <div
                                key={mc.id}
                                className="px-3 py-2 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                              >
                                <div className="min-w-0">
                                  <div className="font-bold text-slate-900 truncate">
                                    {mc.code} — {mc.name}
                                  </div>
                                  <div className="text-[11px] text-slate-500 tabular-nums">
                                    {mc.program} · {mc.teacher} · {mc.academicYear}/{mc.semester}
                                    {mc.schedule ? ` · ${mc.schedule}` : ''}
                                  </div>
                                </div>
                                {onJumpToSection && (
                                  <button
                                    type="button"
                                    onClick={() => onJumpToSection('courses')}
                                    className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-800 text-[11px] font-bold cursor-pointer whitespace-nowrap shrink-0"
                                  >
                                    {t('ወደ ኮርሶች ሂድ', 'Open Courses')}
                                  </button>
                                )}
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      {matchedTeachers.length > 0 && (
                        <div className="space-y-1.5">
                          <div className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                            <Users className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                            <span>{t('መምህራን', 'Instructors')}</span>
                          </div>
                          <div className="divide-y divide-slate-200 border border-slate-200 rounded-xl bg-white">
                            {matchedTeachers.map((mt) => (
                              <div
                                key={mt.name}
                                className="px-3 py-2 flex items-center justify-between gap-2 text-xs"
                              >
                                <div className="min-w-0">
                                  <span className="font-bold text-slate-900">{mt.name}</span>
                                  <span className="text-[11px] text-slate-500 ml-2 tabular-nums">
                                    {mt.courseCount} {t('ኮርሶች', 'courses')}
                                    {mt.qualification ? ` · ${mt.qualification}` : ''}
                                  </span>
                                </div>
                                {onJumpToSection && (
                                  <button
                                    type="button"
                                    onClick={() => onJumpToSection('teachers')}
                                    className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-800 text-[11px] font-bold cursor-pointer whitespace-nowrap shrink-0"
                                  >
                                    {t('መምህራን ክፈት', 'View Instructors')}
                                  </button>
                                )}
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Grounded External Web Sources */}
                  {sources.length > 0 && (
                    <div className="pt-3 border-t border-slate-200 space-y-1.5">
                      <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                        <Globe className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                        <span>{t('ተጓዳኝ የውጭ ምንጮች (Web Sources)', 'Related External Sources')}</span>
                      </p>
                      <div className="flex flex-wrap gap-2">
                        {sources.map((src, idx) => (
                          <a
                            key={`${src.uri}_${idx}`}
                            href={src.uri}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-[11px] font-semibold text-emerald-800 transition-colors"
                          >
                            <span className="truncate max-w-[220px]">{src.title}</span>
                            <ExternalLink className="w-3 h-3 shrink-0" />
                          </a>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}

            {/* Loading Skeleton */}
            {isSearching && (
              <div className="p-4 sm:p-5 rounded-2xl border border-slate-200 bg-slate-50/40 space-y-2.5 animate-pulse">
                <div className="h-3.5 w-44 bg-slate-200 rounded" />
                <div className="h-3 w-full bg-slate-200 rounded" />
                <div className="h-3 w-5/6 bg-slate-200 rounded" />
                <div className="h-3 w-2/3 bg-slate-200 rounded" />
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
