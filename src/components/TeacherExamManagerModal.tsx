import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Award,
  BookOpen,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Download,
  Edit3,
  Eye,
  FileCheck2,
  FileSpreadsheet,
  FileText,
  Globe,
  HelpCircle,
  Loader2,
  Lock,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Sparkles,
  Trash2,
  Unlock,
  Upload,
  User,
  Users,
  X,
  XCircle
} from 'lucide-react';
import type {
  AssessmentCriterionItem,
  Course,
  CourseExam,
  CourseExamAnswerKey,
  ExamQuestionAnswerKeyEntry,
  ExamQuestionPublic,
  ExamQuestionType,
  ExamSubmission,
  ExamTargetAudienceMode,
  GradeBreakdown,
  Student
} from '../types.ts';
import {
  deleteCourseExamFromFirestore,
  deleteExamSubmissionFromFirestore,
  fetchCourseExamKeysByIds,
  syncGradesToFirestore,
  upsertCourseExamToFirestore,
  upsertExamSubmissionToFirestore
} from '../services/firebaseSync.ts';
import {
  buildCourseGradeKeysForStudent,
  buildUpdatedGradeBreakdownForExam,
  formatCorrectAnswerDisplay,
  gradeExamAttempt,
  isStudentTargetedByExam,
  splitAcceptedAnswers
} from '../utils/examGrading.ts';
import {
  getCourseAssessmentItems,
  resolveGradeBreakdown
} from '../utils/gradeCalculations.ts';
import { sortStudentsByAmharicName } from '../utils/amharicSort.ts';
import { formatCourseTitle, formatProgram, useLanguage } from '../utils/i18n.tsx';
import {
  downloadExamExcelTemplate,
  downloadExamWordTemplate,
  ImportedExamResult,
  parseExamFile
} from '../utils/examImport.ts';

interface EditableQuestionDraft {
  id: string;
  type: ExamQuestionType;
  prompt: string;
  points: number;
  options: string[];
  correctOptionIndex: number;
  correctBoolean: boolean;
  matchPrompts: string[];
  matchChoices: string[];
  correctMatchIndices: number[];
  acceptedAnswersRaw: string;
  explanation: string;
}

interface TeacherExamManagerModalProps {
  course: Course;
  students: Student[];
  enrolledStudents: Student[];
  exams: CourseExam[];
  examKeysByExamId: Record<string, CourseExamAnswerKey>;
  submissions: ExamSubmission[];
  grades: Record<string, GradeBreakdown>;
  currentYear: string;
  currentSemester: string;
  onSaveGrades: (updatedGrades: Record<string, GradeBreakdown>) => void;
  onExamSaved: (exam: CourseExam, answerKey: CourseExamAnswerKey) => void;
  onExamDeleted: (examId: string) => void;
  onExamKeysLoaded: (keys: Record<string, CourseExamAnswerKey>) => void;
  onSubmissionUpserted: (sub: ExamSubmission) => void;
  onSubmissionDeleted: (subId: string) => void;
  showNotify: (msg: string, type?: 'success' | 'error' | 'warning' | 'info') => void;
  onClose: () => void;
}

function makeEmptyQuestion(idx: number): EditableQuestionDraft {
  return {
    id: `q_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 5)}`,
    type: 'MCQ',
    prompt: '',
    points: 2,
    options: ['', '', '', ''],
    correctOptionIndex: 0,
    correctBoolean: true,
    matchPrompts: ['', '', ''],
    matchChoices: ['', '', ''],
    correctMatchIndices: [0, 1, 2],
    acceptedAnswersRaw: '',
    explanation: ''
  };
}

export const TeacherExamManagerModal: React.FC<TeacherExamManagerModalProps> = ({
  course,
  enrolledStudents,
  exams,
  examKeysByExamId,
  submissions,
  grades,
  currentYear,
  currentSemester,
  onSaveGrades,
  onExamSaved,
  onExamDeleted,
  onExamKeysLoaded,
  onSubmissionUpserted,
  onSubmissionDeleted,
  showNotify,
  onClose
}) => {
  const { lang, t } = useLanguage();
  const criteria: AssessmentCriterionItem[] = useMemo(
    () => getCourseAssessmentItems(course),
    [course]
  );

  const courseExams = useMemo(
    () =>
      exams
        .filter((e) => e.courseId === course.id)
        .sort((a, b) => (b.updatedAtMs || 0) - (a.updatedAtMs || 0)),
    [exams, course.id]
  );

  const [activeTab, setActiveTab] = useState<'LIST' | 'BUILDER' | 'RESULTS'>(
    courseExams.length === 0 ? 'BUILDER' : 'LIST'
  );
  const [selectedResultsExamId, setSelectedResultsExamId] = useState<string>(
    courseExams[0]?.id || ''
  );
  const [inspectingSubmission, setInspectingSubmission] = useState<ExamSubmission | null>(null);
  const [isLoadingKeys, setIsLoadingKeys] = useState(false);
  const [isSavingExam, setIsSavingExam] = useState(false);
  const [isSyncingGrades, setIsSyncingGrades] = useState(false);

  // Excel / Word exam importer state
  const examFileInputRef = useRef<HTMLInputElement | null>(null);
  const [isImportingFile, setIsImportingFile] = useState(false);
  const [importMode, setImportMode] = useState<'REPLACE' | 'APPEND'>('REPLACE');
  const [importBanner, setImportBanner] = useState<{
    fileName: string;
    result: ImportedExamResult;
  } | null>(null);

  // Builder draft state
  const [editingExamId, setEditingExamId] = useState<string | null>(null);
  const [title, setTitle] = useState<string>('');
  const [instructions, setInstructions] = useState<string>('');
  const [targetCriterionId, setTargetCriterionId] = useState<string>(() => {
    const midCrit = criteria.find((c) => c.id === 'mid') || criteria[0];
    return midCrit?.id || 'mid';
  });
  const [timeLimitMinutes, setTimeLimitMinutes] = useState<number>(30);
  const [published, setPublished] = useState<boolean>(true);
  const [showScoreAfterSubmit, setShowScoreAfterSubmit] = useState<boolean>(true);
  const [allowRetake, setAllowRetake] = useState<boolean>(false);
  const [targetAudienceMode, setTargetAudienceMode] = useState<ExamTargetAudienceMode>('ALL');
  const [targetStudentUids, setTargetStudentUids] = useState<string[]>([]);
  const [audienceSearch, setAudienceSearch] = useState<string>('');
  const [questions, setQuestions] = useState<EditableQuestionDraft[]>(() => [makeEmptyQuestion(1)]);

  // Fetch missing answer keys from Firestore for this course's exams
  useEffect(() => {
    const missingIds = courseExams
      .map((ex) => ex.id)
      .filter((id) => !examKeysByExamId[id]);
    if (missingIds.length === 0) return;

    let cancelled = false;
    setIsLoadingKeys(true);
    fetchCourseExamKeysByIds(missingIds)
      .then((loaded) => {
        if (!cancelled && Object.keys(loaded).length > 0) {
          onExamKeysLoaded(loaded);
        }
      })
      .finally(() => {
        if (!cancelled) setIsLoadingKeys(false);
      });
    return () => {
      cancelled = true;
    };
  }, [courseExams, examKeysByExamId, onExamKeysLoaded]);

  useEffect(() => {
    if (!selectedResultsExamId && courseExams.length > 0) {
      setSelectedResultsExamId(courseExams[0].id);
    }
  }, [courseExams, selectedResultsExamId]);

  const selectedCriterion =
    criteria.find((c) => c.id === targetCriterionId) ||
    criteria[0] || { id: 'mid', label: 'ሚድ', max: 30 };

  const draftTotalPoints = useMemo(
    () =>
      Math.round(
        questions.reduce((acc, q) => acc + (Number(q.points) > 0 ? Number(q.points) : 0), 0) *
          100
      ) / 100,
    [questions]
  );

  const resetBuilderForNew = () => {
    setEditingExamId(null);
    const defaultCrit = criteria.find((c) => c.id === 'mid') || criteria[0];
    setTitle('');
    setInstructions('');
    setTargetCriterionId(defaultCrit?.id || 'mid');
    setTimeLimitMinutes(30);
    setPublished(true);
    setShowScoreAfterSubmit(true);
    setAllowRetake(false);
    setTargetAudienceMode('ALL');
    setTargetStudentUids([]);
    setAudienceSearch('');
    setQuestions([makeEmptyQuestion(1)]);
    setImportBanner(null);
    setActiveTab('BUILDER');
  };

  const handleImportFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setIsImportingFile(true);
    try {
      const res = await parseExamFile(file);
      setImportBanner({ fileName: file.name, result: res });

      if (!res.success || res.questions.length === 0) {
        showNotify(
          res.errors[0] ||
            t('ከተመረጠው ፋይል ጥያቄዎችን ማንበብ አልተቻለም።', 'Could not extract questions from the uploaded file.'),
          'error'
        );
        return;
      }

      if (res.title && !title.trim()) {
        setTitle(res.title);
      } else if (!title.trim()) {
        const baseName = file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim();
        if (baseName) setTitle(baseName);
      }
      if (res.instructions && !instructions.trim()) {
        setInstructions(res.instructions);
      }
      if (typeof res.timeLimitMinutes === 'number') {
        setTimeLimitMinutes(res.timeLimitMinutes);
      }

      const importedDrafts: EditableQuestionDraft[] = res.questions.map((q) => ({
        id: q.id,
        type: q.type,
        prompt: q.prompt,
        points: q.points,
        options:
          q.type === 'MCQ'
            ? q.options.length >= 2
              ? q.options
              : ['', '']
            : ['', '', '', ''],
        correctOptionIndex: q.correctOptionIndex,
        correctBoolean: q.correctBoolean,
        matchPrompts:
          q.type === 'MATCHING' && Array.isArray(q.matchPrompts) && q.matchPrompts.length >= 2
            ? q.matchPrompts
            : ['', '', ''],
        matchChoices:
          q.type === 'MATCHING' && Array.isArray(q.matchChoices) && q.matchChoices.length >= 2
            ? q.matchChoices
            : ['', '', ''],
        correctMatchIndices:
          q.type === 'MATCHING' && Array.isArray(q.correctMatchIndices)
            ? q.correctMatchIndices
            : [0, 1, 2],
        acceptedAnswersRaw: q.acceptedAnswersRaw,
        explanation: q.explanation
      }));

      setQuestions((prev) => {
        if (importMode === 'APPEND') {
          const nonEmptyPrev = prev.filter((item) => item.prompt.trim().length > 0);
          return [...nonEmptyPrev, ...importedDrafts];
        }
        return importedDrafts;
      });

      setActiveTab('BUILDER');
      showNotify(
        t(
          `✅ ${importedDrafts.length} ጥያቄዎች ከነመልሶቻቸው ከ«${file.name}» በተሳካ ሁኔታ ተጭነዋል! አረጋግጠው ያስቀምጡ።`,
          `✅ Imported ${importedDrafts.length} questions with answer keys from "${file.name}"! Review and save.`
        ),
        res.warnings.length > 0 ? 'warning' : 'success'
      );
    } finally {
      setIsImportingFile(false);
    }
  };

  const loadExamIntoBuilder = async (exam: CourseExam) => {
    let keyObj = examKeysByExamId[exam.id];
    if (!keyObj) {
      setIsLoadingKeys(true);
      const fetched = await fetchCourseExamKeysByIds([exam.id]);
      setIsLoadingKeys(false);
      if (Object.keys(fetched).length > 0) {
        onExamKeysLoaded(fetched);
      }
      keyObj = fetched[exam.id];
    }

    setEditingExamId(exam.id);
    setTitle(exam.title);
    setInstructions(exam.instructions || '');
    setTargetCriterionId(exam.targetCriterionId || criteria[0]?.id || 'mid');
    setTimeLimitMinutes(exam.timeLimitMinutes || 0);
    setPublished(Boolean(exam.published));
    setShowScoreAfterSubmit(exam.showScoreAfterSubmit !== false);
    setAllowRetake(Boolean(exam.allowRetake));
    setTargetAudienceMode(exam.targetAudienceMode || 'ALL');
    setTargetStudentUids(Array.isArray(exam.targetStudentUids) ? exam.targetStudentUids : []);
    setAudienceSearch('');

    const mappedDrafts: EditableQuestionDraft[] = (exam.questions || []).map((q, idx) => {
      const k = keyObj?.answers?.[q.id] || {};
      const opts =
        q.type === 'MCQ'
          ? Array.isArray(q.options) && q.options.length >= 2
            ? [...q.options]
            : ['', '', '', '']
          : ['', '', '', ''];
      const mPrompts =
        q.type === 'MATCHING' && Array.isArray(q.matchPrompts) && q.matchPrompts.length >= 2
          ? [...q.matchPrompts]
          : ['', '', ''];
      const mChoices =
        q.type === 'MATCHING' && Array.isArray(q.matchChoices) && q.matchChoices.length >= 2
          ? [...q.matchChoices]
          : ['', '', ''];
      const mIndices =
        q.type === 'MATCHING' && Array.isArray(k.correctMatchIndices)
          ? [...k.correctMatchIndices]
          : mPrompts.map((_, pi) => Math.min(pi, mChoices.length - 1));
      return {
        id: q.id || `q_${idx + 1}`,
        type: q.type,
        prompt: q.prompt || '',
        points: Number(q.points) || 1,
        options: opts,
        correctOptionIndex:
          typeof k.correctOptionIndex === 'number' ? k.correctOptionIndex : 0,
        correctBoolean: k.correctBoolean === false ? false : true,
        matchPrompts: mPrompts,
        matchChoices: mChoices,
        correctMatchIndices: mIndices,
        acceptedAnswersRaw: Array.isArray(k.acceptedAnswers) ? k.acceptedAnswers.join('; ') : '',
        explanation: k.explanation || ''
      };
    });

    setQuestions(mappedDrafts.length > 0 ? mappedDrafts : [makeEmptyQuestion(1)]);
    setActiveTab('BUILDER');
  };

  const handleQuestionChange = (idx: number, patch: Partial<EditableQuestionDraft>) => {
    setQuestions((prev) => prev.map((q, i) => (i === idx ? { ...q, ...patch } : q)));
  };

  const handleOptionChange = (qIdx: number, optIdx: number, value: string) => {
    setQuestions((prev) =>
      prev.map((q, i) => {
        if (i !== qIdx) return q;
        const nextOpts = [...q.options];
        nextOpts[optIdx] = value;
        return { ...q, options: nextOpts };
      })
    );
  };

  const handleAddOption = (qIdx: number) => {
    setQuestions((prev) =>
      prev.map((q, i) => {
        if (i !== qIdx || q.options.length >= 6) return q;
        return { ...q, options: [...q.options, ''] };
      })
    );
  };

  const handleRemoveOption = (qIdx: number, optIdx: number) => {
    setQuestions((prev) =>
      prev.map((q, i) => {
        if (i !== qIdx || q.options.length <= 2) return q;
        const nextOpts = q.options.filter((_, oi) => oi !== optIdx);
        let nextCorrect = q.correctOptionIndex;
        if (nextCorrect === optIdx) nextCorrect = 0;
        else if (nextCorrect > optIdx) nextCorrect = nextCorrect - 1;
        return {
          ...q,
          options: nextOpts,
          correctOptionIndex: Math.max(0, Math.min(nextOpts.length - 1, nextCorrect))
        };
      })
    );
  };

  const handleMatchPromptChange = (qIdx: number, pIdx: number, value: string) => {
    setQuestions((prev) =>
      prev.map((q, i) => {
        if (i !== qIdx) return q;
        const nextPrompts = [...q.matchPrompts];
        nextPrompts[pIdx] = value;
        return { ...q, matchPrompts: nextPrompts };
      })
    );
  };

  const handleMatchChoiceChange = (qIdx: number, cIdx: number, value: string) => {
    setQuestions((prev) =>
      prev.map((q, i) => {
        if (i !== qIdx) return q;
        const nextChoices = [...q.matchChoices];
        nextChoices[cIdx] = value;
        return { ...q, matchChoices: nextChoices };
      })
    );
  };

  const handleMatchCorrectIndexChange = (qIdx: number, pIdx: number, choiceIdx: number) => {
    setQuestions((prev) =>
      prev.map((q, i) => {
        if (i !== qIdx) return q;
        const nextIndices = Array.from(
          { length: q.matchPrompts.length },
          (_, k) => q.correctMatchIndices[k] ?? 0
        );
        nextIndices[pIdx] = choiceIdx;
        return { ...q, correctMatchIndices: nextIndices };
      })
    );
  };

  const handleAddMatchPrompt = (qIdx: number) => {
    setQuestions((prev) =>
      prev.map((q, i) => {
        if (i !== qIdx || q.matchPrompts.length >= 12) return q;
        const nextPrompts = [...q.matchPrompts, ''];
        const shouldAlsoAddChoice = q.matchChoices.length < nextPrompts.length && q.matchChoices.length < 12;
        const nextChoices = shouldAlsoAddChoice ? [...q.matchChoices, ''] : q.matchChoices;
        const nextIndices = [
          ...q.correctMatchIndices,
          Math.min(nextPrompts.length - 1, nextChoices.length - 1)
        ];
        return {
          ...q,
          matchPrompts: nextPrompts,
          matchChoices: nextChoices,
          correctMatchIndices: nextIndices
        };
      })
    );
  };

  const handleRemoveMatchPrompt = (qIdx: number, pIdx: number) => {
    setQuestions((prev) =>
      prev.map((q, i) => {
        if (i !== qIdx || q.matchPrompts.length <= 2) return q;
        return {
          ...q,
          matchPrompts: q.matchPrompts.filter((_, idx) => idx !== pIdx),
          correctMatchIndices: q.correctMatchIndices.filter((_, idx) => idx !== pIdx)
        };
      })
    );
  };

  const handleAddMatchChoice = (qIdx: number) => {
    setQuestions((prev) =>
      prev.map((q, i) => {
        if (i !== qIdx || q.matchChoices.length >= 12) return q;
        return { ...q, matchChoices: [...q.matchChoices, ''] };
      })
    );
  };

  const handleRemoveMatchChoice = (qIdx: number, cIdx: number) => {
    setQuestions((prev) =>
      prev.map((q, i) => {
        if (i !== qIdx || q.matchChoices.length <= 2) return q;
        const nextChoices = q.matchChoices.filter((_, idx) => idx !== cIdx);
        const nextIndices = q.correctMatchIndices.map((mapped) => {
          if (mapped === cIdx) return 0;
          if (mapped > cIdx) return mapped - 1;
          return Math.max(0, Math.min(nextChoices.length - 1, mapped));
        });
        return { ...q, matchChoices: nextChoices, correctMatchIndices: nextIndices };
      })
    );
  };

  const handleSaveExam = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanTitle = title.trim();
    if (!cleanTitle) {
      showNotify(t('እባክዎ የፈተናውን ርዕስ ያስገቡ!', 'Please enter an exam title!'), 'warning');
      return;
    }

    const enrolledUidSet = new Set(enrolledStudents.map((s) => s.uid));
    const cleanTargetUids =
      targetAudienceMode === 'ALL'
        ? []
        : Array.from(new Set(targetStudentUids.filter((u) => enrolledUidSet.has(u))));

    if (targetAudienceMode === 'SINGLE' && cleanTargetUids.length !== 1) {
      showNotify(
        t(
          '«ለአንድ ተማሪ ብቻ» ስለመረጡ እባክዎ 1 ተማሪ ይምረጡ!',
          'Please select exactly 1 student for a single-student exam!'
        ),
        'warning'
      );
      return;
    }
    if (targetAudienceMode === 'SELECTED' && cleanTargetUids.length === 0) {
      showNotify(
        t(
          '«ለተወሰኑ ተማሪዎች» ስለመረጡ ቢያንስ 1 ተማሪ ይምረጡ!',
          'Please select at least 1 student for selected-students mode!'
        ),
        'warning'
      );
      return;
    }

    if (questions.length === 0) {
      showNotify(t('ቢያንስ አንድ ጥያቄ ያስገቡ!', 'Please add at least one question!'), 'warning');
      return;
    }

    for (let i = 0; i < questions.length; i++) {
      const q = questions[i];
      if (!q.prompt.trim()) {
        showNotify(
          t(`ጥያቄ #${i + 1} ጽሑፍ አልተሞላም!`, `Question #${i + 1} prompt cannot be empty!`),
          'warning'
        );
        return;
      }
      if (!Number.isFinite(Number(q.points)) || Number(q.points) <= 0) {
        showNotify(
          t(`ጥያቄ #${i + 1} ትክክለኛ ነጥብ (> 0) ያስፈልገዋል!`, `Question #${i + 1} requires points > 0!`),
          'warning'
        );
        return;
      }
      if (q.type === 'MCQ') {
        const trimmedOpts = q.options.map((o) => o.trim()).filter(Boolean);
        if (trimmedOpts.length < 2) {
          showNotify(
            t(
              `ጥያቄ #${i + 1} (ባለብዙ ምርጫ) ቢያንስ 2 ምርጫዎች ሊኖሩት ይገባል!`,
              `Question #${i + 1} (MCQ) needs at least 2 options!`
            ),
            'warning'
          );
          return;
        }
        if (!q.options[q.correctOptionIndex]?.trim()) {
          showNotify(
            t(
              `ጥያቄ #${i + 1} ላይ ትክክለኛው መልስ (Correct Option) ባዶ ሊሆን አይችልም!`,
              `The selected correct option for Question #${i + 1} cannot be empty!`
            ),
            'warning'
          );
          return;
        }
      } else if (q.type === 'MATCHING') {
        const cleanPrompts = q.matchPrompts.map((p) => p.trim()).filter(Boolean);
        const cleanChoices = q.matchChoices.map((c) => c.trim()).filter(Boolean);
        if (cleanPrompts.length < 2 || cleanChoices.length < 2) {
          showNotify(
            t(
              `ጥያቄ #${i + 1} (አዛምድ) ቢያንስ 2 የ«ሀ» እና 2 የ«ለ» ዝርዝሮች ያስፈልጉታል!`,
              `Question #${i + 1} (Matching) needs at least 2 Column A prompts and 2 Column B choices!`
            ),
            'warning'
          );
          return;
        }
        for (let pi = 0; pi < q.matchPrompts.length; pi++) {
          if (!q.matchPrompts[pi]?.trim()) continue;
          const mappedChoiceIdx = q.correctMatchIndices[pi];
          if (
            typeof mappedChoiceIdx !== 'number' ||
            !q.matchChoices[mappedChoiceIdx]?.trim()
          ) {
            showNotify(
              t(
                `ጥያቄ #${i + 1} (አዛምድ) ተራ #${pi + 1} ትክክለኛው ተዛማጅ «ለ» አልተመረጠም!`,
                `Question #${i + 1} (Matching) item #${pi + 1} must map to a valid non-empty Column B choice!`
              ),
              'warning'
            );
            return;
          }
        }
      } else if (q.type === 'SHORT_ANSWER') {
        const accepted = splitAcceptedAnswers(q.acceptedAnswersRaw);
        if (accepted.length === 0) {
          showNotify(
            t(
              `ጥያቄ #${i + 1} (አጭር መልስ) ትክክለኛ የመልስ ቁልፍ አልተሞላለትም!`,
              `Question #${i + 1} (Short Answer) requires at least one accepted answer!`
            ),
            'warning'
          );
          return;
        }
      }
    }

    const now = Date.now();
    const existingExam = editingExamId ? courseExams.find((ex) => ex.id === editingExamId) : undefined;
    const examId =
      existingExam?.id || `exam_${course.id.replace(/[^a-zA-Z0-9_\-]/g, '_').slice(0, 40)}_${now}`;

    const publicQuestions: ExamQuestionPublic[] = [];
    const keyEntries: Record<string, ExamQuestionAnswerKeyEntry> = {};

    questions.forEach((q, idx) => {
      const qId = q.id || `q_${idx + 1}`;
      const pts = Math.round(Number(q.points) * 100) / 100;
      if (q.type === 'MCQ') {
        // Keep only non-empty options while remapping correct index accurately
        const indexed = q.options
          .map((opt, origIdx) => ({ text: opt.trim(), isCorrect: origIdx === q.correctOptionIndex }))
          .filter((item) => item.text.length > 0);
        const mappedCorrectIdx = Math.max(0, indexed.findIndex((item) => item.isCorrect));

        publicQuestions.push({
          id: qId,
          type: 'MCQ',
          prompt: q.prompt.trim(),
          options: indexed.map((item) => item.text),
          points: pts
        });
        keyEntries[qId] = {
          correctOptionIndex: mappedCorrectIdx,
          ...(q.explanation.trim() ? { explanation: q.explanation.trim() } : {})
        };
      } else if (q.type === 'TRUE_FALSE') {
        publicQuestions.push({
          id: qId,
          type: 'TRUE_FALSE',
          prompt: q.prompt.trim(),
          points: pts
        });
        keyEntries[qId] = {
          correctBoolean: q.correctBoolean,
          ...(q.explanation.trim() ? { explanation: q.explanation.trim() } : {})
        };
      } else if (q.type === 'MATCHING') {
        // Filter out empty Column B choices while keeping exact index remap
        const keptChoiceEntries: Array<{ origIdx: number; text: string }> = [];
        const origToNewChoiceIdx = new Map<number, number>();
        q.matchChoices.forEach((ch, origIdx) => {
          const clean = ch.trim();
          if (clean) {
            origToNewChoiceIdx.set(origIdx, keptChoiceEntries.length);
            keptChoiceEntries.push({ origIdx, text: clean });
          }
        });

        const finalPrompts: string[] = [];
        const finalMatchIndices: number[] = [];
        q.matchPrompts.forEach((pr, pi) => {
          const cleanPrompt = pr.trim();
          if (!cleanPrompt) return;
          finalPrompts.push(cleanPrompt);
          const origMapped = q.correctMatchIndices[pi] ?? 0;
          finalMatchIndices.push(origToNewChoiceIdx.get(origMapped) ?? 0);
        });

        publicQuestions.push({
          id: qId,
          type: 'MATCHING',
          prompt: q.prompt.trim(),
          matchPrompts: finalPrompts,
          matchChoices: keptChoiceEntries.map((c) => c.text),
          points: pts
        });
        keyEntries[qId] = {
          correctMatchIndices: finalMatchIndices,
          ...(q.explanation.trim() ? { explanation: q.explanation.trim() } : {})
        };
      } else {
        publicQuestions.push({
          id: qId,
          type: 'SHORT_ANSWER',
          prompt: q.prompt.trim(),
          points: pts
        });
        keyEntries[qId] = {
          acceptedAnswers: splitAcceptedAnswers(q.acceptedAnswersRaw),
          ...(q.explanation.trim() ? { explanation: q.explanation.trim() } : {})
        };
      }
    });

    const targetYear = course.academicYear || currentYear;
    const targetSem =
      course.semester || (course.schedule && course.schedule.includes('2ኛ') ? '2' : currentSemester);

    const examDoc: CourseExam = {
      id: examId,
      courseId: course.id,
      courseName: course.name,
      program: course.program,
      academicYear: targetYear,
      semester: targetSem,
      teacherName: course.teacher || 'Instructor',
      title: cleanTitle,
      ...(instructions.trim() ? { instructions: instructions.trim() } : {}),
      targetCriterionId: selectedCriterion.id,
      targetCriterionLabel: selectedCriterion.label,
      targetCriterionMax: Number(selectedCriterion.max) || 30,
      timeLimitMinutes: Math.max(0, Math.round(Number(timeLimitMinutes) || 0)),
      published,
      showScoreAfterSubmit,
      allowRetake,
      targetAudienceMode,
      targetStudentUids: cleanTargetUids,
      totalPoints: draftTotalPoints,
      questions: publicQuestions,
      createdAtIso: existingExam?.createdAtIso || new Date(now).toISOString(),
      createdAtMs: existingExam?.createdAtMs || now,
      updatedAtIso: new Date(now).toISOString(),
      updatedAtMs: now
    };

    const keyDoc: CourseExamAnswerKey = {
      id: examId,
      examId,
      courseId: course.id,
      teacherName: course.teacher || 'Instructor',
      answers: keyEntries,
      updatedAtIso: new Date(now).toISOString(),
      updatedAtMs: now
    };

    setIsSavingExam(true);
    const res = await upsertCourseExamToFirestore(examDoc, keyDoc);
    setIsSavingExam(false);

    onExamSaved(res.exam, res.answerKey);
    setSelectedResultsExamId(res.exam.id);
    setActiveTab('LIST');

    if (res.success) {
      showNotify(
        published
          ? t(
              `✅ ፈተናው «${res.exam.title}» ከነመልሱ ተቀምጦ ለተማሪዎች ተከፍቷል!`,
              `✅ Exam "${res.exam.title}" saved with answer key and published to students!`
            )
          : t(
              `📝 ፈተናው «${res.exam.title}» እንደ ረቂቅ (Draft) ተቀምጧል።`,
              `📝 Exam "${res.exam.title}" saved as draft.`
            ),
        'success'
      );
    } else {
      showNotify(
        t(
          `ፈተናው በአካባቢ ተቀምጧል (Cloud note: ${res.error || 'offline'})`,
          `Saved locally (Cloud note: ${res.error || 'offline'})`
        ),
        'warning'
      );
    }
  };

  const handleTogglePublish = async (exam: CourseExam) => {
    let keyObj = examKeysByExamId[exam.id];
    if (!keyObj) {
      const fetched = await fetchCourseExamKeysByIds([exam.id]);
      if (Object.keys(fetched).length > 0) onExamKeysLoaded(fetched);
      keyObj = fetched[exam.id];
    }
    if (!keyObj) {
      showNotify(
        t('የፈተናው መልስ ቁልፍ ከክላውድ ገና አልተጫነም፤ እባክዎ ፈተናውን ከፍተው ያስቀምጡ።', 'Answer key missing; open editor and save exam.'),
        'warning'
      );
      return;
    }
    const updated: CourseExam = {
      ...exam,
      published: !exam.published,
      updatedAtIso: new Date().toISOString(),
      updatedAtMs: Date.now()
    };
    const res = await upsertCourseExamToFirestore(updated, keyObj);
    onExamSaved(res.exam, res.answerKey);
    showNotify(
      updated.published
        ? t(`ፈተናው «${updated.title}» ለተማሪዎች ተከፍቷል!`, `Exam "${updated.title}" published!`)
        : t(`ፈተናው «${updated.title}» ተዘግቷል።`, `Exam "${updated.title}" unpublished.`),
      updated.published ? 'success' : 'info'
    );
  };

  const handleDeleteExam = async (exam: CourseExam) => {
    if (
      !window.confirm(
        t(
          `እርግጠኛ ነዎት ፈተና «${exam.title}» እና የመልስ ቁልፉን ማሰረዝ ይፈልጋሉ?`,
          `Delete exam "${exam.title}" and its answer key?`
        )
      )
    ) {
      return;
    }
    await deleteCourseExamFromFirestore(exam.id);
    onExamDeleted(exam.id);
    showNotify(t('ፈተናው ተሰርዟል።', 'Exam deleted.'), 'info');
  };

  const selectedResultsExam =
    courseExams.find((ex) => ex.id === selectedResultsExamId) || courseExams[0] || null;

  const examSubmissionsMap = useMemo(() => {
    const map = new Map<string, ExamSubmission>();
    if (!selectedResultsExam) return map;
    submissions
      .filter((s) => s.examId === selectedResultsExam.id)
      .forEach((s) => {
        map.set(s.studentUid, s);
      });
    return map;
  }, [submissions, selectedResultsExam]);

  const sortedEnrolledStudents = useMemo(
    () => sortStudentsByAmharicName(enrolledStudents),
    [enrolledStudents]
  );

  const filteredAudienceStudents = useMemo(() => {
    const q = audienceSearch.trim().toLowerCase();
    if (!q) return sortedEnrolledStudents;
    return sortedEnrolledStudents.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        (s.nameEn && s.nameEn.toLowerCase().includes(q)) ||
        s.id.toLowerCase().includes(q)
    );
  }, [sortedEnrolledStudents, audienceSearch]);

  const displayedResultsStudents = useMemo(() => {
    if (!selectedResultsExam) return sortedEnrolledStudents;
    const mode = selectedResultsExam.targetAudienceMode || 'ALL';
    if (mode === 'ALL') return sortedEnrolledStudents;
    return sortedEnrolledStudents.filter(
      (s) => isStudentTargetedByExam(s, selectedResultsExam) || examSubmissionsMap.has(s.uid)
    );
  }, [sortedEnrolledStudents, selectedResultsExam, examSubmissionsMap]);

  // Re-grade all submissions with latest answer key and sync to system_state/grades
  const handleSyncExamGradesToGradebook = async (exam: CourseExam) => {
    const examSubs = submissions.filter((s) => s.examId === exam.id);
    if (examSubs.length === 0) {
      showNotify(
        t('እስካሁን የተፈተነ ተማሪ የለም።', 'No student submissions found for this exam yet.'),
        'info'
      );
      return;
    }

    setIsSyncingGrades(true);
    let keyObj = examKeysByExamId[exam.id];
    if (!keyObj) {
      const fetched = await fetchCourseExamKeysByIds([exam.id]);
      if (Object.keys(fetched).length > 0) onExamKeysLoaded(fetched);
      keyObj = fetched[exam.id];
    }

    const updatedGlobal = { ...grades };
    const targetYear = exam.academicYear || course.academicYear || currentYear;
    const targetSem = exam.semester || course.semester || currentSemester;

    let syncedCount = 0;
    for (const sub of examSubs) {
      const graded = keyObj
        ? gradeExamAttempt(exam, keyObj, sub.answers || {}, Boolean(exam.showScoreAfterSubmit))
        : {
            earnedPoints: sub.earnedPoints,
            totalPoints: sub.totalPoints,
            percentage: sub.percentage,
            scaledScore: sub.scaledScore,
            gradedItems: sub.gradedItems
          };

      const updatedSub: ExamSubmission = {
        ...sub,
        targetCriterionId: exam.targetCriterionId,
        targetCriterionLabel: exam.targetCriterionLabel,
        targetCriterionMax: exam.targetCriterionMax,
        earnedPoints: graded.earnedPoints,
        totalPoints: graded.totalPoints,
        percentage: graded.percentage,
        scaledScore: graded.scaledScore,
        gradedItems: graded.gradedItems
      };

      if (keyObj) {
        await upsertExamSubmissionToFirestore(updatedSub);
        onSubmissionUpserted(updatedSub);
      }

      const existingBreakdown = resolveGradeBreakdown(
        updatedGlobal,
        sub.studentUid,
        course.id,
        targetYear,
        targetSem,
        sub.studentId
      );

      const nextBreakdown = buildUpdatedGradeBreakdownForExam({
        existingBreakdown,
        course,
        targetCriterionId: exam.targetCriterionId,
        scaledScore: updatedSub.scaledScore
      });

      const keys = buildCourseGradeKeysForStudent(
        sub.studentUid,
        sub.studentId,
        course,
        currentYear,
        currentSemester
      );
      keys.forEach((k) => {
        updatedGlobal[k] = nextBreakdown;
      });
      syncedCount++;
    }

    onSaveGrades(updatedGlobal);
    try {
      localStorage.setItem('bk_grades', JSON.stringify(updatedGlobal));
    } catch (_) {}
    await syncGradesToFirestore(updatedGlobal);
    setIsSyncingGrades(false);

    showNotify(
      t(
        `✅ የ${syncedCount} ተማሪዎች የፈተና ውጤት በ«${exam.targetCriterionLabel} (${exam.targetCriterionMax}%)» አምድ ውስጥ በራስ-ሰር ተመዝግቧል!`,
        `✅ Auto-filled ${syncedCount} student scores into "${exam.targetCriterionLabel} (${exam.targetCriterionMax}%)"!`
      ),
      'success'
    );
  };

  const handleResetStudentSubmission = async (sub: ExamSubmission) => {
    if (
      !window.confirm(
        t(
          `የ${sub.studentName}ን የፈተና መዝገብ ሰርዞ እንደገና እንዲፈተን መፍቀድ ይፈልጋሉ?`,
          `Reset ${sub.studentName}'s submission so they can retake the exam?`
        )
      )
    ) {
      return;
    }
    await deleteExamSubmissionFromFirestore(sub.id);
    onSubmissionDeleted(sub.id);
    if (inspectingSubmission?.id === sub.id) {
      setInspectingSubmission(null);
    }
    showNotify(
      t(`ተማሪ ${sub.studentName} አሁን እንደገና መፈተን ይችላሉ።`, `${sub.studentName} can now retake the exam.`),
      'info'
    );
  };

  return (
    <div className="fixed inset-0 bg-slate-900/65 backdrop-blur-xs z-50 flex items-center justify-center p-2 sm:p-4 overflow-y-auto">
      <div className="bg-white rounded-3xl shadow-2xl border border-slate-200 max-w-5xl w-full max-h-[94vh] flex flex-col overflow-hidden animate-in fade-in zoom-in-95 duration-200">
        {/* Header */}
        <div className="bg-gradient-to-r from-emerald-900 via-emerald-800 to-teal-900 text-white px-4 sm:px-6 py-4 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="p-2.5 rounded-2xl bg-amber-400 text-slate-950 shadow-sm shrink-0">
              <ClipboardCheck className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm sm:text-lg font-black truncate">
                {t('የኦንላይን ፈተና እና ራስ-ሰር እርማት ማስተዳደሪያ', 'Online Exam Builder & Auto-Grading Manager')}
              </h3>
              <p className="text-[11px] sm:text-xs text-emerald-100 truncate">
                {formatCourseTitle(course.name, lang)} ({formatProgram(course.program, lang)}) ·{' '}
                {enrolledStudents.length} {t('ተማሪዎች', 'Students')}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white transition-colors cursor-pointer shrink-0"
            title={t('ዝጋ', 'Close')}
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Navigation Tabs */}
        <div className="px-4 sm:px-6 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setActiveTab('LIST')}
              className={`min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer ${
                activeTab === 'LIST'
                  ? 'bg-emerald-800 text-white shadow-xs'
                  : 'bg-white text-slate-700 border border-slate-300 hover:bg-slate-100'
              }`}
            >
              <BookOpen className="w-3.5 h-3.5" />
              <span>{t(`ፈተናዎች (${courseExams.length})`, `Exams (${courseExams.length})`)}</span>
            </button>

            <button
              type="button"
              onClick={resetBuilderForNew}
              className={`min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer ${
                activeTab === 'BUILDER'
                  ? 'bg-emerald-800 text-white shadow-xs'
                  : 'bg-white text-slate-700 border border-slate-300 hover:bg-slate-100'
              }`}
            >
              <Plus className="w-3.5 h-3.5" />
              <span>
                {editingExamId && activeTab === 'BUILDER'
                  ? t('ፈተና አርም (Editing)', 'Edit Exam')
                  : t('አዲስ ፈተና አዘጋጅ', 'Create Exam + Key')}
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                if (activeTab !== 'BUILDER') {
                  resetBuilderForNew();
                }
                setTimeout(() => examFileInputRef.current?.click(), 50);
              }}
              className="min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer bg-amber-100 hover:bg-amber-200 text-amber-950 border border-amber-300"
            >
              <Upload className="w-3.5 h-3.5 text-amber-800" />
              <span>{t('ከኤክሴል / ወርድ ጫን', 'Import Excel / Word')}</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('RESULTS')}
              className={`min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer ${
                activeTab === 'RESULTS'
                  ? 'bg-emerald-800 text-white shadow-xs'
                  : 'bg-white text-slate-700 border border-slate-300 hover:bg-slate-100'
              }`}
            >
              <FileCheck2 className="w-3.5 h-3.5" />
              <span>{t('የተማሪዎች መልስና ውጤት', 'Submissions & Auto-Grades')}</span>
            </button>
          </div>

          {isLoadingKeys && (
            <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-slate-500">
              <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-700" />
              <span>{t('የመልስ ቁልፎችን በማምጣት ላይ...', 'Loading answer keys...')}</span>
            </span>
          )}
        </div>

        {/* Body */}
        <div className="p-4 sm:p-6 overflow-y-auto flex-1 space-y-5">
          {/* TAB 1: EXAM LIST */}
          {activeTab === 'LIST' && (
            <div className="space-y-4">
              {courseExams.length === 0 ? (
                <div className="bg-slate-50 border-2 border-dashed border-slate-300 rounded-3xl p-10 text-center space-y-3">
                  <HelpCircle className="w-12 h-12 text-emerald-700 mx-auto" />
                  <h4 className="text-base font-black text-slate-900">
                    {t('ለዚህ ኮርስ ገና ምንም ኦንላይን ፈተና አልተዘጋጀም', 'No Online Exams Created Yet')}
                  </h4>
                  <p className="text-xs text-slate-600 max-w-md mx-auto leading-relaxed">
                    {t(
                      'ጥያቄዎችንና ትክክለኛ መልሶቻቸውን (Answer Key) ያዘጋጁ፤ ተማሪዎች በራሳቸው ገጽ ሲፈተኑ ሲስተሙ በራሱ አሪሞ ውጤታቸውን በውጤት መሙያው ውስጥ ይመላል።',
                      'Create questions with their answer keys; when students submit on their portal, the system grades and auto-fills their gradebook column.'
                    )}
                  </p>
                  <button
                    type="button"
                    onClick={resetBuilderForNew}
                    className="inline-flex items-center gap-2 bg-emerald-800 hover:bg-emerald-900 text-white text-xs font-bold px-5 py-2.5 rounded-xl shadow-md cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    <span>{t('የመጀመሪያውን ፈተና አዘጋጅ', 'Create First Exam')}</span>
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-3.5">
                  {courseExams.map((ex) => {
                    const subCount = submissions.filter((s) => s.examId === ex.id).length;
                    const targetedList = enrolledStudents.filter((s) => isStudentTargetedByExam(s, ex));
                    const targetDenominator =
                      (ex.targetAudienceMode || 'ALL') === 'ALL'
                        ? enrolledStudents.length
                        : targetedList.length || (ex.targetStudentUids?.length || 0);
                    const singleStudentObj =
                      ex.targetAudienceMode === 'SINGLE' && ex.targetStudentUids?.[0]
                        ? enrolledStudents.find(
                            (s) =>
                              s.uid === ex.targetStudentUids?.[0] ||
                              s.id === ex.targetStudentUids?.[0]
                          )
                        : undefined;

                    return (
                      <div
                        key={ex.id}
                        className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs hover:border-emerald-300 transition-colors flex flex-col md:flex-row md:items-center justify-between gap-4"
                      >
                        <div className="space-y-1.5 min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <h4 className="text-sm sm:text-base font-black text-slate-900">
                              {ex.title}
                            </h4>
                            <span
                              className={`px-2.5 py-0.5 rounded-full text-[10px] font-black border ${
                                ex.published
                                  ? 'bg-emerald-100 text-emerald-900 border-emerald-300'
                                  : 'bg-amber-100 text-amber-900 border-amber-300'
                              }`}
                            >
                              {ex.published
                                ? t('🟢 ለተማሪዎች ክፍት ነው (Published)', '🟢 Published')
                                : t('🟡 ረቂቅ (Draft)', '🟡 Draft')}
                            </span>
                            <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-indigo-50 text-indigo-900 border border-indigo-200">
                              🎯 {ex.targetCriterionLabel} ({ex.targetCriterionMax}%)
                            </span>
                            <span
                              className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold border ${
                                ex.targetAudienceMode === 'SINGLE'
                                  ? 'bg-purple-50 text-purple-900 border-purple-200'
                                  : ex.targetAudienceMode === 'SELECTED'
                                  ? 'bg-sky-50 text-sky-900 border-sky-200'
                                  : 'bg-slate-100 text-slate-700 border-slate-200'
                              }`}
                            >
                              {ex.targetAudienceMode === 'SINGLE'
                                ? singleStudentObj
                                  ? `👤 ${singleStudentObj.name}`
                                  : t('👤 1 ተማሪ ብቻ', '👤 Single Student')
                                : ex.targetAudienceMode === 'SELECTED'
                                ? t(
                                    `👥 ${targetDenominator} የተመረጡ ተማሪዎች`,
                                    `👥 ${targetDenominator} Selected Students`
                                  )
                                : t('🌐 ሁሉም ተማሪዎች', '🌐 All Students')}
                            </span>
                          </div>

                          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600">
                            <span>
                              ❓ <strong>{ex.questions.length}</strong> {t('ጥያቄዎች', 'Questions')} (
                              <strong>{ex.totalPoints}</strong> {t('ነጥብ', 'pts')})
                            </span>
                            <span>
                              ⏱️{' '}
                              {ex.timeLimitMinutes > 0
                                ? t(`${ex.timeLimitMinutes} ደቂቃ`, `${ex.timeLimitMinutes} min`)
                                : t('ያለ ሰዓት ገደብ', 'Untimed')}
                            </span>
                            <span>
                              👥 <strong>{subCount}</strong>/{targetDenominator}{' '}
                              {t('ተፈትነዋል', 'submitted')}
                            </span>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => void handleTogglePublish(ex)}
                            className={`min-h-[36px] px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer border ${
                              ex.published
                                ? 'bg-amber-50 hover:bg-amber-100 text-amber-900 border-amber-300'
                                : 'bg-emerald-700 hover:bg-emerald-800 text-white border-emerald-700'
                            }`}
                          >
                            {ex.published ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
                            <span>{ex.published ? t('ዝጋ', 'Unpublish') : t('ክፈት', 'Publish')}</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              setSelectedResultsExamId(ex.id);
                              setActiveTab('RESULTS');
                            }}
                            className="min-h-[36px] px-3 py-1.5 rounded-xl text-xs font-bold bg-indigo-50 hover:bg-indigo-100 text-indigo-900 border border-indigo-200 flex items-center gap-1.5 cursor-pointer"
                          >
                            <Users className="w-3.5 h-3.5" />
                            <span>{t('ውጤቶች', 'Results')} ({subCount})</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => void loadExamIntoBuilder(ex)}
                            className="min-h-[36px] px-3 py-1.5 rounded-xl text-xs font-bold bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-300 flex items-center gap-1.5 cursor-pointer"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                            <span>{t('አርም', 'Edit')}</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => void handleDeleteExam(ex)}
                            className="min-h-[36px] p-2 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 cursor-pointer"
                            title={t('ፈተናውን ሰርዝ', 'Delete Exam')}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* TAB 2: EXAM & ANSWER KEY BUILDER */}
          {activeTab === 'BUILDER' && (
            <form onSubmit={handleSaveExam} className="space-y-5">
              {/* Metadata Panel */}
              <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <label className="block text-xs font-bold text-slate-700">
                      {t('የፈተናው ርዕስ (Exam Title) *', 'Exam Title *')}
                    </label>
                    <input
                      type="text"
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      required
                      placeholder={t('ለምሳሌ፦ የሚድ ፈተና (Midterm Exam)', 'e.g. Midterm Exam')}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white text-xs sm:text-sm font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-700"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <label className="block text-xs font-bold text-slate-700">
                        {t('ውጤት የሚሞላበት አምድ *', 'Target Gradebook Column *')}
                      </label>
                      <select
                        value={targetCriterionId}
                        onChange={(e) => setTargetCriterionId(e.target.value)}
                        className="w-full px-3 py-2.5 rounded-xl border border-emerald-300 bg-emerald-50 text-xs font-bold text-emerald-950 focus:outline-none focus:ring-2 focus:ring-emerald-700 cursor-pointer"
                      >
                        {criteria.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.label} ({c.max}%)
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="space-y-1.5">
                      <label className="block text-xs font-bold text-slate-700">
                        {t('የፈተና ጊዜ (በደቂቃ)', 'Time Limit (Minutes)')}
                      </label>
                      <input
                        type="number"
                        min="0"
                        max="360"
                        value={timeLimitMinutes}
                        onChange={(e) => setTimeLimitMinutes(Math.max(0, Number(e.target.value) || 0))}
                        className="w-full px-3 py-2.5 rounded-xl border border-slate-300 bg-white text-xs sm:text-sm font-mono font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-700"
                      />
                    </div>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-bold text-slate-700">
                    {t('ለተማሪዎች መመሪያ (አማራጭ)', 'Student Instructions (Optional)')}
                  </label>
                  <textarea
                    rows={2}
                    value={instructions}
                    onChange={(e) => setInstructions(e.target.value)}
                    placeholder={t('ለምሳሌ፦ ሁሉንም ጥያቄዎች በጥንቃቄ ያንብቡና ትክክለኛውን መልስ ይምረጡ።', 'Read all questions carefully before submitting.')}
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-300 bg-white text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-700"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-1">
                  <label className="flex items-center gap-2 bg-white border border-slate-200 rounded-xl px-3 py-2.5 text-xs font-bold text-slate-800 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={published}
                      onChange={(e) => setPublished(e.target.checked)}
                      className="rounded text-emerald-700 focus:ring-emerald-700"
                    />
                    <span>{t('ለተማሪዎች ክፈት (Publish)', 'Publish to Students')}</span>
                  </label>

                  <label className="flex items-center gap-2 bg-white border border-slate-200 rounded-xl px-3 py-2.5 text-xs font-bold text-slate-800 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={showScoreAfterSubmit}
                      onChange={(e) => setShowScoreAfterSubmit(e.target.checked)}
                      className="rounded text-emerald-700 focus:ring-emerald-700"
                    />
                    <span>{t('ውጤትና እርማት ወዲያውኑ አሳይ', 'Show Score & Corrections')}</span>
                  </label>

                  <label className="flex items-center gap-2 bg-white border border-slate-200 rounded-xl px-3 py-2.5 text-xs font-bold text-slate-800 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={allowRetake}
                      onChange={(e) => setAllowRetake(e.target.checked)}
                      className="rounded text-emerald-700 focus:ring-emerald-700"
                    />
                    <span>{t('እንደገና መፈተን ይፈቀድ', 'Allow Retake')}</span>
                  </label>
                </div>

                {/* Target Audience Selector: ALL / SELECTED / SINGLE */}
                <div className="bg-white border border-slate-200 rounded-xl p-3.5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-black text-slate-800 flex items-center gap-1.5">
                      <Users className="w-4 h-4 text-emerald-700" />
                      <span>
                        {t(
                          'ፈተናው የሚመለከታቸው ተማሪዎች (Target Students) *',
                          'Assign Exam To (Target Students) *'
                        )}
                      </span>
                    </span>
                    {targetAudienceMode !== 'ALL' && (
                      <span className="text-[11px] font-bold text-indigo-800 bg-indigo-50 px-2.5 py-0.5 rounded-lg border border-indigo-200">
                        {t(
                          `የተመረጡ፦ ${targetStudentUids.length} ተማሪ`,
                          `Selected: ${targetStudentUids.length}`
                        )}
                      </span>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setTargetAudienceMode('ALL');
                        setTargetStudentUids([]);
                      }}
                      className={`min-h-[40px] px-3 py-2 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-all ${
                        targetAudienceMode === 'ALL'
                          ? 'bg-emerald-800 text-white border-emerald-800 shadow-xs'
                          : 'bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-300'
                      }`}
                    >
                      <Globe className="w-3.5 h-3.5" />
                      <span>
                        {t(
                          `ሁሉም ተማሪዎች (${enrolledStudents.length})`,
                          `All Students (${enrolledStudents.length})`
                        )}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setTargetAudienceMode('SELECTED')}
                      className={`min-h-[40px] px-3 py-2 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-all ${
                        targetAudienceMode === 'SELECTED'
                          ? 'bg-sky-700 text-white border-sky-700 shadow-xs'
                          : 'bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-300'
                      }`}
                    >
                      <Users className="w-3.5 h-3.5" />
                      <span>{t('ለተወሰኑ ተማሪዎች', 'Selected Students')}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setTargetAudienceMode('SINGLE');
                        setTargetStudentUids((prev) => (prev.length > 1 ? [prev[0]] : prev));
                      }}
                      className={`min-h-[40px] px-3 py-2 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-all ${
                        targetAudienceMode === 'SINGLE'
                          ? 'bg-purple-700 text-white border-purple-700 shadow-xs'
                          : 'bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-300'
                      }`}
                    >
                      <User className="w-3.5 h-3.5" />
                      <span>{t('ለአንድ ተማሪ ብቻ', 'One Student Only')}</span>
                    </button>
                  </div>

                  {targetAudienceMode !== 'ALL' && (
                    <div className="space-y-2 pt-1 border-t border-slate-100">
                      <div className="flex flex-wrap items-center gap-2">
                        <div className="relative flex-1 min-w-[180px]">
                          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                          <input
                            type="text"
                            value={audienceSearch}
                            onChange={(e) => setAudienceSearch(e.target.value)}
                            placeholder={t(
                              'ተማሪን በስም ወይም በመታወቂያ ፈልግ...',
                              'Search student by name or ID...'
                            )}
                            className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-slate-300 text-xs bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-700"
                          />
                        </div>
                        {targetAudienceMode === 'SELECTED' && (
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() =>
                                setTargetStudentUids(sortedEnrolledStudents.map((s) => s.uid))
                              }
                              className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-[11px] font-bold text-slate-700 cursor-pointer"
                            >
                              {t('ሁሉንም ምረጥ', 'Select All')}
                            </button>
                            <button
                              type="button"
                              onClick={() => setTargetStudentUids([])}
                              className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-[11px] font-bold text-slate-700 cursor-pointer"
                            >
                              {t('አጽዳ', 'Clear')}
                            </button>
                          </div>
                        )}
                      </div>

                      {sortedEnrolledStudents.length === 0 ? (
                        <p className="text-xs text-amber-800 bg-amber-50 p-2.5 rounded-lg border border-amber-200">
                          {t('በዚህ ኮርስ የተመዘገበ ተማሪ የለም።', 'No students enrolled in this course.')}
                        </p>
                      ) : (
                        <div className="max-h-44 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-1.5 pr-1">
                          {filteredAudienceStudents.map((st) => {
                            const isChecked = targetStudentUids.includes(st.uid);
                            return (
                              <button
                                key={st.uid}
                                type="button"
                                onClick={() => {
                                  if (targetAudienceMode === 'SINGLE') {
                                    setTargetStudentUids([st.uid]);
                                  } else {
                                    setTargetStudentUids((prev) =>
                                      prev.includes(st.uid)
                                        ? prev.filter((u) => u !== st.uid)
                                        : [...prev, st.uid]
                                    );
                                  }
                                }}
                                className={`text-left px-2.5 py-2 rounded-lg border text-xs flex items-center gap-2 transition-colors cursor-pointer ${
                                  isChecked
                                    ? 'bg-emerald-50 border-emerald-500 text-emerald-950 font-bold'
                                    : 'bg-slate-50/70 hover:bg-slate-100 border-slate-200 text-slate-700'
                                }`}
                              >
                                <span
                                  className={`w-4 h-4 rounded flex items-center justify-center shrink-0 text-[10px] font-black border ${
                                    isChecked
                                      ? 'bg-emerald-700 border-emerald-700 text-white'
                                      : 'bg-white border-slate-300 text-transparent'
                                  }`}
                                >
                                  ✓
                                </span>
                                <span className="truncate flex-1">{st.name}</span>
                                <span className="text-[10px] font-mono text-slate-400 shrink-0">
                                  {st.id}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* Live Auto-Scaling Explainer */}
                <div className="bg-gradient-to-r from-emerald-50 to-amber-50 border border-emerald-200 rounded-xl p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2 text-emerald-950 font-semibold">
                    <Sparkles className="w-4 h-4 text-amber-600 shrink-0" />
                    <span>
                      {t(
                        `ተማሪዎች ሲፈተኑ ከ${draftTotalPoints} ነጥብ ውስጥ ያገኙት ውጤት በራስ-ሰር ከ${selectedCriterion.max}% («${selectedCriterion.label}») ተመጥኖ ይሞላል።`,
                        `Student scores out of ${draftTotalPoints} pts auto-scale into "${selectedCriterion.label}" (max ${selectedCriterion.max}%).`
                      )}
                    </span>
                  </div>
                  <span className="font-mono font-black text-emerald-900 bg-white px-2.5 py-1 rounded-lg border border-emerald-200">
                    {questions.length} Q · {draftTotalPoints} {t('ነጥብ', 'pts')} → {selectedCriterion.max}%
                  </span>
                </div>
              </div>

              {/* Hidden File Input for Excel / Word Exam Import */}
              <input
                ref={examFileInputRef}
                type="file"
                accept=".xlsx,.xls,.csv,.docx,.doc,.txt,.html,.htm"
                onChange={handleImportFileSelected}
                className="hidden"
              />

              {/* Excel & Word Exam + Answer Key Import Box */}
              <div className="bg-gradient-to-br from-indigo-50/70 via-white to-emerald-50/60 border-2 border-indigo-200 rounded-2xl p-4 sm:p-5 space-y-3.5">
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                  <div className="space-y-1">
                    <h4 className="text-xs sm:text-sm font-black text-slate-900 flex items-center gap-2">
                      <Upload className="w-4 h-4 text-indigo-700 shrink-0" />
                      <span>
                        {t(
                          'ፈተና ከነመልሱ ከኤክሴል (.xlsx/.csv) ወይም ከወርድ (.docx/.txt) ይጫኑ',
                          'Import Exam & Answer Keys from Excel (.xlsx/.csv) or Word (.docx/.txt)'
                        )}
                      </span>
                    </h4>
                    <p className="text-[11px] text-slate-600 leading-relaxed">
                      {t(
                        'ጥያቄዎችን (ባለብዙ ምርጫ፣ እውነት/ሐሰት፣ አዛምድ፣ አጭር መልስ ስጥ) ከነመልሶቻቸው እና ከማብራሪያቸው ጋር በአንድ ጊዜ ወደ ሲስተሙ ያስገቡ።',
                        'Bulk import MCQ, True/False, Matching, and Short Answer questions together with their answer keys and explanations.'
                      )}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => downloadExamExcelTemplate(course)}
                      className="min-h-[36px] px-3 py-1.5 rounded-xl bg-white hover:bg-emerald-50 text-emerald-900 border border-emerald-300 text-[11px] font-bold flex items-center gap-1.5 cursor-pointer shadow-2xs"
                    >
                      <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700" />
                      <span>{t('የኤክሴል አብነት (.xlsx)', 'Excel Template (.xlsx)')}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => downloadExamWordTemplate(course)}
                      className="min-h-[36px] px-3 py-1.5 rounded-xl bg-white hover:bg-indigo-50 text-indigo-900 border border-indigo-300 text-[11px] font-bold flex items-center gap-1.5 cursor-pointer shadow-2xs"
                    >
                      <FileText className="w-3.5 h-3.5 text-indigo-700" />
                      <span>{t('የወርድ አብነት (.docx)', 'Word Template (.docx)')}</span>
                    </button>

                    <button
                      type="button"
                      disabled={isImportingFile}
                      onClick={() => examFileInputRef.current?.click()}
                      className="min-h-[36px] px-4 py-1.5 rounded-xl bg-indigo-700 hover:bg-indigo-800 disabled:opacity-60 text-white text-xs font-black flex items-center gap-1.5 cursor-pointer shadow-sm"
                    >
                      {isImportingFile ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Download className="w-3.5 h-3.5 rotate-180 text-amber-300" />
                      )}
                      <span>
                        {isImportingFile
                          ? t('በማንበብ ላይ...', 'Parsing file...')
                          : t('ፋይል ምረጥና ጫን', 'Choose Excel / Word File')}
                      </span>
                    </button>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-indigo-100 text-[11px]">
                  <div className="flex flex-wrap items-center gap-3 text-slate-700">
                    <span className="font-bold text-slate-800">
                      {t('የአጫጫን ሁነታ:', 'Import Mode:')}
                    </span>
                    <label className="inline-flex items-center gap-1.5 cursor-pointer font-semibold">
                      <input
                        type="radio"
                        name="examImportMode"
                        checked={importMode === 'REPLACE'}
                        onChange={() => setImportMode('REPLACE')}
                        className="text-indigo-700 focus:ring-indigo-600"
                      />
                      <span>{t('ነባር ጥያቄዎችን ተካ (Replace)', 'Replace current questions')}</span>
                    </label>
                    <label className="inline-flex items-center gap-1.5 cursor-pointer font-semibold">
                      <input
                        type="radio"
                        name="examImportMode"
                        checked={importMode === 'APPEND'}
                        onChange={() => setImportMode('APPEND')}
                        className="text-indigo-700 focus:ring-indigo-600"
                      />
                      <span>{t('ከነባሮቹ ላይ ጨምር (Append)', 'Append to current questions')}</span>
                    </label>
                  </div>

                  <span className="text-[10px] text-slate-500">
                    {t(
                      'ወርድ ላይ በሰንጠረዥ ወይም በቁጥር (1. ጥያቄ... A. B. C. D. / መልስ: B ወይም Answer Key) ይጻፉ።',
                      'Word supports both tables and numbered lines (1. Question / A. B. C. D. / Answer: B or Answer Key).'
                    )}
                  </span>
                </div>

                {importBanner && (
                  <div
                    className={`rounded-xl p-3 border text-xs space-y-1.5 ${
                      !importBanner.result.success
                        ? 'bg-rose-50 border-rose-300 text-rose-900'
                        : importBanner.result.warnings.length > 0
                        ? 'bg-amber-50 border-amber-300 text-amber-950'
                        : 'bg-emerald-50 border-emerald-300 text-emerald-950'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-black flex items-center gap-1.5">
                        {importBanner.result.success ? (
                          <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                        ) : (
                          <AlertTriangle className="w-4 h-4 text-rose-700 shrink-0" />
                        )}
                        <span>
                          {importBanner.fileName} —{' '}
                          {importBanner.result.success
                            ? t(
                                `${importBanner.result.questions.length} ጥያቄዎች ከነመልሳቸው ተነበዋል`,
                                `${importBanner.result.questions.length} questions imported with keys`
                              )
                            : t('ማንበብ አልተቻለም', 'Import failed')}
                        </span>
                      </span>
                      <button
                        type="button"
                        onClick={() => setImportBanner(null)}
                        className="p-0.5 hover:bg-black/5 rounded cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    {importBanner.result.errors.map((errMsg, ei) => (
                      <p key={ei} className="text-[11px] font-semibold">
                        • {errMsg}
                      </p>
                    ))}
                    {importBanner.result.warnings.map((wMsg, wi) => (
                      <p key={wi} className="text-[11px] font-medium">
                        ⚠️ {wMsg}
                      </p>
                    ))}
                  </div>
                )}
              </div>

              {/* Question Cards with Answer Keys */}
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <h4 className="text-sm font-black text-slate-900">
                    {t('ጥያቄዎች እና ትክክለኛ መልሶች (Questions & Answer Keys)', 'Questions & Answer Keys')}
                  </h4>
                  <button
                    type="button"
                    onClick={() => setQuestions((prev) => [...prev, makeEmptyQuestion(prev.length + 1)])}
                    className="inline-flex items-center gap-1.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-900 border border-emerald-300 text-xs font-bold px-3.5 py-2 rounded-xl cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{t('+ ጥያቄ ጨምር', '+ Add Question')}</span>
                  </button>
                </div>

                {questions.map((q, qIdx) => (
                  <div
                    key={q.id}
                    className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs space-y-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="px-2.5 py-1 rounded-lg bg-emerald-900 text-white text-xs font-black font-mono">
                          #{qIdx + 1}
                        </span>
                        <select
                          value={q.type}
                          onChange={(e) =>
                            handleQuestionChange(qIdx, { type: e.target.value as ExamQuestionType })
                          }
                          className="px-2.5 py-1.5 rounded-xl border border-slate-300 bg-slate-50 text-xs font-bold text-slate-800 cursor-pointer"
                        >
                          <option value="MCQ">{t('ባለብዙ ምርጫ (Multiple Choice)', 'Multiple Choice')}</option>
                          <option value="TRUE_FALSE">{t('እውነት / ሐሰት (True / False)', 'True / False')}</option>
                          <option value="MATCHING">{t('አዛምድ (Matching)', 'Matching')}</option>
                          <option value="SHORT_ANSWER">{t('አጭር መልስ ስጥ (Short Answer)', 'Short Answer')}</option>
                        </select>
                      </div>

                      <div className="flex items-center gap-2">
                        <label className="text-xs font-bold text-slate-600">{t('ነጥብ:', 'Pts:')}</label>
                        <input
                          type="number"
                          min="0.5"
                          max="100"
                          step="0.5"
                          value={q.points}
                          onChange={(e) =>
                            handleQuestionChange(qIdx, { points: Math.max(0.5, Number(e.target.value) || 1) })
                          }
                          className="w-20 px-2 py-1 rounded-xl border border-slate-300 text-center font-mono text-xs font-black"
                        />
                        {questions.length > 1 && (
                          <button
                            type="button"
                            onClick={() => setQuestions((prev) => prev.filter((_, i) => i !== qIdx))}
                            className="p-1.5 rounded-xl text-rose-600 hover:bg-rose-50 cursor-pointer"
                            title={t('ጥያቄውን ሰርዝ', 'Remove Question')}
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </div>

                    <div>
                      <input
                        type="text"
                        value={q.prompt}
                        onChange={(e) => handleQuestionChange(qIdx, { prompt: e.target.value })}
                        required
                        placeholder={t(`የጥያቄ #${qIdx + 1} ጽሑፍ እዚህ ይጻፉ...`, `Enter Question #${qIdx + 1} prompt...`)}
                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-xs sm:text-sm font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-700"
                      />
                    </div>

                    {/* MCQ Options + Correct Answer Selector */}
                    {q.type === 'MCQ' && (
                      <div className="space-y-2 bg-slate-50/80 p-3 rounded-xl border border-slate-200/80">
                        <div className="flex items-center justify-between">
                          <span className="text-[11px] font-bold text-slate-700">
                            {t('ምርጫዎች (ትክክለኛውን መልስ ✓ ይምረጡ)', 'Options (select the ✓ correct answer)')}
                          </span>
                          {q.options.length < 6 && (
                            <button
                              type="button"
                              onClick={() => handleAddOption(qIdx)}
                              className="text-[11px] font-bold text-emerald-800 hover:underline cursor-pointer"
                            >
                              {t('+ ምርጫ ጨምር', '+ Add Option')}
                            </button>
                          )}
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          {q.options.map((opt, optIdx) => {
                            const isCorrectOpt = q.correctOptionIndex === optIdx;
                            return (
                              <div
                                key={optIdx}
                                className={`flex items-center gap-2 p-1.5 rounded-xl border ${
                                  isCorrectOpt
                                    ? 'bg-emerald-50 border-emerald-500 ring-1 ring-emerald-400'
                                    : 'bg-white border-slate-300'
                                }`}
                              >
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleQuestionChange(qIdx, { correctOptionIndex: optIdx })
                                  }
                                  className={`w-7 h-7 rounded-lg text-xs font-black flex items-center justify-center shrink-0 cursor-pointer ${
                                    isCorrectOpt
                                      ? 'bg-emerald-700 text-white'
                                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                                  }`}
                                  title={t('ትክክለኛ መልስ አድርግ', 'Mark as correct answer')}
                                >
                                  {isCorrectOpt ? '✓' : String.fromCharCode(65 + optIdx)}
                                </button>
                                <input
                                  type="text"
                                  value={opt}
                                  onChange={(e) => handleOptionChange(qIdx, optIdx, e.target.value)}
                                  placeholder={t(
                                    `ምርጫ ${String.fromCharCode(65 + optIdx)}`,
                                    `Option ${String.fromCharCode(65 + optIdx)}`
                                  )}
                                  className="flex-1 min-w-0 bg-transparent text-xs font-medium text-slate-900 focus:outline-none"
                                />
                                {q.options.length > 2 && (
                                  <button
                                    type="button"
                                    onClick={() => handleRemoveOption(qIdx, optIdx)}
                                    className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                                  >
                                    <X className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {/* True/False Correct Key */}
                    {q.type === 'TRUE_FALSE' && (
                      <div className="flex flex-wrap items-center gap-2 bg-slate-50 p-3 rounded-xl border border-slate-200">
                        <span className="text-xs font-bold text-slate-700 mr-2">
                          {t('ትክክለኛ መልስ:', 'Correct Answer Key:')}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleQuestionChange(qIdx, { correctBoolean: true })}
                          className={`px-4 py-1.5 rounded-xl text-xs font-black border cursor-pointer ${
                            q.correctBoolean
                              ? 'bg-emerald-700 text-white border-emerald-700'
                              : 'bg-white text-slate-700 border-slate-300'
                          }`}
                        >
                          ✓ {t('እውነት (True)', 'True')}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleQuestionChange(qIdx, { correctBoolean: false })}
                          className={`px-4 py-1.5 rounded-xl text-xs font-black border cursor-pointer ${
                            !q.correctBoolean
                              ? 'bg-emerald-700 text-white border-emerald-700'
                              : 'bg-white text-slate-700 border-slate-300'
                          }`}
                        >
                          ✓ {t('ሐሰት (False)', 'False')}
                        </button>
                      </div>
                    )}

                    {/* Matching Pairs & Choices Builder */}
                    {q.type === 'MATCHING' && (
                      <div className="bg-slate-50/80 p-3 rounded-xl border border-slate-200 space-y-3">
                        {/* Column B Choices */}
                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between">
                            <span className="text-[11px] font-black text-indigo-900">
                              {t('ረድፍ «ለ» — የመልስ ምርጫዎች (Column B Choices)', 'Column B — Answer Choices')}
                            </span>
                            {q.matchChoices.length < 12 && (
                              <button
                                type="button"
                                onClick={() => handleAddMatchChoice(qIdx)}
                                className="text-[11px] font-bold text-indigo-700 hover:underline cursor-pointer"
                              >
                                {t('+ ምርጫ ጨምር', '+ Add Choice')}
                              </button>
                            )}
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            {q.matchChoices.map((chVal, cIdx) => (
                              <div
                                key={cIdx}
                                className="flex items-center gap-1.5 bg-white border border-indigo-200 rounded-xl p-1.5"
                              >
                                <span className="w-6 h-6 rounded-lg bg-indigo-700 text-white text-[11px] font-black flex items-center justify-center shrink-0">
                                  {String.fromCharCode(65 + cIdx)}
                                </span>
                                <input
                                  type="text"
                                  value={chVal}
                                  onChange={(e) =>
                                    handleMatchChoiceChange(qIdx, cIdx, e.target.value)
                                  }
                                  placeholder={t(
                                    `ምርጫ ${String.fromCharCode(65 + cIdx)}...`,
                                    `Choice ${String.fromCharCode(65 + cIdx)}...`
                                  )}
                                  className="flex-1 min-w-0 bg-transparent text-xs font-medium text-slate-900 focus:outline-none"
                                />
                                {q.matchChoices.length > 2 && (
                                  <button
                                    type="button"
                                    onClick={() => handleRemoveMatchChoice(qIdx, cIdx)}
                                    className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                                  >
                                    <X className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </div>
                            ))}
                          </div>
                        </div>

                        {/* Column A Prompts + Correct Match Dropdown */}
                        <div className="space-y-1.5 pt-2 border-t border-slate-200">
                          <div className="flex items-center justify-between">
                            <span className="text-[11px] font-black text-emerald-900">
                              {t('ረድፍ «ሀ» እና ትክክለኛ ተዛማጅ ቁልፍ (Column A → Key)', 'Column A Prompts & Correct Match Key')}
                            </span>
                            {q.matchPrompts.length < 12 && (
                              <button
                                type="button"
                                onClick={() => handleAddMatchPrompt(qIdx)}
                                className="text-[11px] font-bold text-emerald-800 hover:underline cursor-pointer"
                              >
                                {t('+ ጥያቄ ጨምር', '+ Add Prompt Row')}
                              </button>
                            )}
                          </div>
                          <div className="space-y-2">
                            {q.matchPrompts.map((pVal, pIdx) => {
                              const mappedChoice = q.correctMatchIndices[pIdx] ?? 0;
                              return (
                                <div
                                  key={pIdx}
                                  className="flex flex-col sm:flex-row sm:items-center gap-2 bg-white border border-slate-300 rounded-xl p-2"
                                >
                                  <span className="w-6 h-6 rounded-lg bg-emerald-100 text-emerald-900 text-xs font-mono font-black flex items-center justify-center shrink-0">
                                    {pIdx + 1}
                                  </span>
                                  <input
                                    type="text"
                                    value={pVal}
                                    onChange={(e) =>
                                      handleMatchPromptChange(qIdx, pIdx, e.target.value)
                                    }
                                    placeholder={t(
                                      `የ«ሀ» ጥያቄ #${pIdx + 1}...`,
                                      `Column A item #${pIdx + 1}...`
                                    )}
                                    className="flex-1 min-w-0 text-xs font-semibold text-slate-900 bg-transparent focus:outline-none"
                                  />
                                  <div className="flex items-center gap-1.5 shrink-0">
                                    <span className="text-[11px] font-bold text-slate-500">→</span>
                                    <select
                                      value={String(mappedChoice)}
                                      onChange={(e) =>
                                        handleMatchCorrectIndexChange(
                                          qIdx,
                                          pIdx,
                                          Number(e.target.value)
                                        )
                                      }
                                      className="px-2.5 py-1.5 rounded-lg border border-emerald-400 bg-emerald-50 text-xs font-bold text-emerald-950 cursor-pointer"
                                    >
                                      {q.matchChoices.map((chText, cIdx) => (
                                        <option key={cIdx} value={String(cIdx)}>
                                          {String.fromCharCode(65 + cIdx)}.{' '}
                                          {chText.trim() ||
                                            t(
                                              `ምርጫ ${String.fromCharCode(65 + cIdx)}`,
                                              `Choice ${String.fromCharCode(65 + cIdx)}`
                                            )}
                                        </option>
                                      ))}
                                    </select>
                                    {q.matchPrompts.length > 2 && (
                                      <button
                                        type="button"
                                        onClick={() => handleRemoveMatchPrompt(qIdx, pIdx)}
                                        className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                                      >
                                        <X className="w-3.5 h-3.5" />
                                      </button>
                                    )}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      </div>
                    )}

                    {/* Short Answer Key */}
                    {q.type === 'SHORT_ANSWER' && (
                      <div className="bg-slate-50 p-3 rounded-xl border border-slate-200 space-y-1.5">
                        <label className="block text-[11px] font-bold text-slate-700">
                          {t(
                            'ትክክለኛ መልሶች (ተቀባይነት ያላቸውን አማራጮች በሰሚኮሎን ; ወይም ኮማ መለየት ይችላሉ)',
                            'Accepted Answer Keys (separate multiple accepted answers with ; or ,)'
                          )}
                        </label>
                        <input
                          type="text"
                          value={q.acceptedAnswersRaw}
                          onChange={(e) =>
                            handleQuestionChange(qIdx, { acceptedAnswersRaw: e.target.value })
                          }
                          placeholder={t('ለምሳሌ፦ ጳውሎስ; ቅዱስ ጳውሎስ; Paul', 'e.g. Paul; Apostle Paul')}
                          className="w-full px-3 py-2 rounded-xl border border-emerald-300 bg-white text-xs font-bold text-emerald-950 focus:outline-none focus:ring-2 focus:ring-emerald-700"
                        />
                      </div>
                    )}

                    {/* Optional explanation */}
                    <div>
                      <input
                        type="text"
                        value={q.explanation}
                        onChange={(e) => handleQuestionChange(qIdx, { explanation: e.target.value })}
                        placeholder={t('ማብራሪያ / የመጽሐፍ ቅዱስ ጥቅስ (አማራጭ)', 'Answer explanation or Bible verse (optional)')}
                        className="w-full px-3 py-1.5 rounded-xl border border-slate-200 bg-slate-50 text-[11px] text-slate-700 focus:outline-none focus:ring-1 focus:ring-emerald-600"
                      />
                    </div>
                  </div>
                ))}

                <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-200">
                  <button
                    type="button"
                    onClick={() => setQuestions((prev) => [...prev, makeEmptyQuestion(prev.length + 1)])}
                    className="inline-flex items-center gap-1.5 bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold px-4 py-2.5 rounded-xl cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    <span>{t('+ ሌላ ጥያቄ ጨምር', '+ Add Another Question')}</span>
                  </button>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setActiveTab('LIST')}
                      className="px-4 py-2.5 text-xs font-bold text-slate-600 hover:bg-slate-100 rounded-xl cursor-pointer"
                    >
                      {t('ተመለስ', 'Cancel')}
                    </button>
                    <button
                      type="submit"
                      disabled={isSavingExam}
                      className="inline-flex items-center gap-2 bg-emerald-800 hover:bg-emerald-900 disabled:opacity-60 text-white text-xs font-black px-5 py-2.5 rounded-xl shadow-md cursor-pointer"
                    >
                      {isSavingExam ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                      <span>{t('ፈተናውን ከነመልሱ አስቀምጥ', 'Save Exam & Answer Key')}</span>
                    </button>
                  </div>
                </div>
              </div>
            </form>
          )}

          {/* TAB 3: SUBMISSIONS & AUTO-FILLED GRADES */}
          {activeTab === 'RESULTS' && (
            <div className="space-y-4">
              {courseExams.length === 0 ? (
                <p className="text-xs text-slate-500 text-center py-8">
                  {t('መጀመሪያ ፈተና ያዘጋጁ።', 'Create an exam first to view submissions.')}
                </p>
              ) : (
                <>
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-50 border border-slate-200 rounded-2xl p-3.5">
                    <div className="flex items-center gap-2 flex-1 min-w-0">
                      <label className="text-xs font-bold text-slate-700 shrink-0">
                        {t('ፈተና ይምረጡ:', 'Select Exam:')}
                      </label>
                      <select
                        value={selectedResultsExam?.id || ''}
                        onChange={(e) => {
                          setSelectedResultsExamId(e.target.value);
                          setInspectingSubmission(null);
                        }}
                        className="flex-1 min-w-0 px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-bold text-slate-900"
                      >
                        {courseExams.map((ex) => (
                          <option key={ex.id} value={ex.id}>
                            {ex.title} ({ex.targetCriterionLabel} · {ex.targetCriterionMax}%)
                          </option>
                        ))}
                      </select>
                    </div>

                    {selectedResultsExam && (
                      <button
                        type="button"
                        disabled={isSyncingGrades}
                        onClick={() => void handleSyncExamGradesToGradebook(selectedResultsExam)}
                        className="inline-flex items-center justify-center gap-1.5 bg-emerald-800 hover:bg-emerald-900 disabled:opacity-60 text-white text-xs font-bold px-4 py-2 rounded-xl shadow-sm cursor-pointer shrink-0"
                      >
                        {isSyncingGrades ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <RefreshCw className="w-3.5 h-3.5" />
                        )}
                        <span>
                          {t(
                            'ውጤቶችን ከመመዝገቢያ ጋር አመሳስል (Sync)',
                            'Re-grade & Sync to Gradebook'
                          )}
                        </span>
                      </button>
                    )}
                  </div>

                  {/* Detailed inspection drawer if a submission is selected */}
                  {inspectingSubmission && selectedResultsExam && (
                    <div className="rounded-2xl border-2 border-indigo-300 bg-indigo-50/40 p-4 space-y-3">
                      <div className="flex items-center justify-between gap-2 border-b border-indigo-200 pb-2">
                        <div>
                          <h5 className="text-sm font-black text-indigo-950">
                            {inspectingSubmission.studentName} ({inspectingSubmission.studentId}) —{' '}
                            {inspectingSubmission.earnedPoints}/{inspectingSubmission.totalPoints} (
                            {inspectingSubmission.percentage}%) →{' '}
                            <span className="text-emerald-800">
                              {inspectingSubmission.scaledScore}/{inspectingSubmission.targetCriterionMax}
                            </span>
                          </h5>
                        </div>
                        <button
                          type="button"
                          onClick={() => setInspectingSubmission(null)}
                          className="text-xs font-bold text-indigo-800 hover:underline cursor-pointer"
                        >
                          {t('ዝጋ', 'Close Review')}
                        </button>
                      </div>

                      <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                        {inspectingSubmission.gradedItems.map((item, idx) => {
                          const qObj = selectedResultsExam.questions.find(
                            (qq) => qq.id === item.questionId
                          );
                          const authCorrect =
                            item.correctAnswerDisplay ||
                            (qObj
                              ? formatCorrectAnswerDisplay(
                                  qObj,
                                  examKeysByExamId[selectedResultsExam.id]?.answers?.[qObj.id]
                                )
                              : '—');
                          return (
                            <div
                              key={item.questionId || idx}
                              className={`p-3 rounded-xl border text-xs ${
                                item.isCorrect
                                  ? 'bg-emerald-50 border-emerald-200'
                                  : 'bg-rose-50 border-rose-200'
                              }`}
                            >
                              <div className="flex items-start justify-between gap-2 font-bold text-slate-900">
                                <span>
                                  {idx + 1}. {item.prompt}
                                </span>
                                <span className="font-mono shrink-0">
                                  {item.earnedPoints}/{item.maxPoints}
                                </span>
                              </div>
                              <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-[11px]">
                                <span>
                                  {t('የተማሪው መልስ:', 'Student Answer:')}{' '}
                                  <strong>{item.studentAnswerDisplay}</strong>
                                </span>
                                <span>
                                  {t('ትክክለኛ መልስ:', 'Answer Key:')}{' '}
                                  <strong className="text-emerald-900">{authCorrect}</strong>
                                </span>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Submissions table */}
                  <div className="overflow-x-auto border border-slate-200 rounded-2xl">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-50 text-slate-700 font-bold uppercase text-[11px] border-b border-slate-200">
                        <tr>
                          <th className="p-3">#</th>
                          <th className="p-3">{t('ተማሪ', 'Student')}</th>
                          <th className="p-3 text-center">{t('ሁኔታ', 'Status')}</th>
                          <th className="p-3 text-center">{t('ጥሬ ውጤት', 'Raw Score')}</th>
                          <th className="p-3 text-center">
                            {selectedResultsExam
                              ? `${selectedResultsExam.targetCriterionLabel} (${selectedResultsExam.targetCriterionMax}%)`
                              : t('ውጤት', 'Gradebook')}
                          </th>
                          <th className="p-3 text-right">{t('እርምጃ', 'Actions')}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {displayedResultsStudents.map((st, idx) => {
                          const sub = examSubmissionsMap.get(st.uid);
                          return (
                            <tr key={st.uid} className="hover:bg-slate-50/70">
                              <td className="p-3 font-mono font-bold text-slate-400">{idx + 1}</td>
                              <td className="p-3">
                                <div className="font-bold text-slate-900">{st.name}</div>
                                <div className="text-[10px] font-mono text-slate-500">{st.id}</div>
                              </td>
                              <td className="p-3 text-center">
                                {sub ? (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-black bg-emerald-100 text-emerald-900">
                                    <CheckCircle2 className="w-3 h-3" />
                                    {t('ተፈትኗል', 'Submitted')}
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-500">
                                    <Clock className="w-3 h-3" />
                                    {t('አልተፈተነም', 'Pending')}
                                  </span>
                                )}
                              </td>
                              <td className="p-3 text-center font-mono font-bold text-slate-800">
                                {sub ? `${sub.earnedPoints}/${sub.totalPoints} (${sub.percentage}%)` : '—'}
                              </td>
                              <td className="p-3 text-center font-mono font-black text-emerald-800">
                                {sub ? `${sub.scaledScore} / ${sub.targetCriterionMax}` : '—'}
                              </td>
                              <td className="p-3 text-right">
                                {sub && (
                                  <div className="inline-flex items-center gap-1.5">
                                    <button
                                      type="button"
                                      onClick={() => setInspectingSubmission(sub)}
                                      className="px-2.5 py-1 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-800 font-bold text-[11px] cursor-pointer"
                                    >
                                      <Eye className="w-3 h-3 inline mr-1" />
                                      {t('መልስ እይ', 'Inspect')}
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => void handleResetStudentSubmission(sub)}
                                      className="px-2.5 py-1 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-900 font-bold text-[11px] cursor-pointer"
                                      title={t('እንደገና እንዲፈተን ፍቀድ', 'Reset attempt for retake')}
                                    >
                                      <RotateCcw className="w-3 h-3 inline mr-1" />
                                      {t('እንደገና', 'Retake')}
                                    </button>
                                  </div>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
