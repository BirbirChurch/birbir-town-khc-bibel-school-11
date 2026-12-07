import * as XLSX from 'xlsx';
import mammoth from 'mammoth';
import type { Course, ExamQuestionType } from '../types.ts';
import { getCurrentLanguage, tr, formatCourseTitle, formatProgram } from './i18n.tsx';
import { splitAcceptedAnswers } from './examGrading.ts';

export interface ImportedExamDraftQuestion {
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

export interface ImportedExamResult {
  success: boolean;
  sourceFormat: 'EXCEL' | 'WORD_DOCX' | 'WORD_TABLE' | 'TEXT';
  title?: string;
  instructions?: string;
  timeLimitMinutes?: number;
  questions: ImportedExamDraftQuestion[];
  warnings: string[];
  errors: string[];
}

const OPTION_LETTER_MAP: Record<string, number> = {
  a: 0,
  b: 1,
  c: 2,
  d: 3,
  e: 4,
  f: 5,
  '1': 0,
  '2': 1,
  '3': 2,
  '4': 3,
  '5': 4,
  '6': 5,
  // Amharic Fidel option markers
  'ሀ': 0,
  'ለ': 1,
  'ሐ': 2,
  'መ': 3,
  'ሠ': 4,
  'ረ': 5
};

function makeImportedId(idx: number): string {
  return `q_imp_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 6)}`;
}

function cleanHeaderKey(val: unknown): string {
  if (val === null || val === undefined) return '';
  return String(val)
    .trim()
    .toLowerCase()
    .replace(/[\s\-_/\\,():.%[\]]/g, '');
}

function normalizeMatchText(val: unknown): string {
  if (val === null || val === undefined) return '';
  return String(val)
    .trim()
    .toLowerCase()
    .replace(/[\u200b-\u200d\ufeff]/g, '')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function parseBooleanKeyword(raw: string): boolean | null {
  const s = String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/[\[\]()✓✔*.,!?:;]/g, '')
    .trim();
  if (!s) return null;

  if (
    s === 'true' ||
    s === 't' ||
    s === 'yes' ||
    s === 'y' ||
    s === '1' ||
    s === 'correct' ||
    s === 'right' ||
    s === 'እውነት' ||
    s === 'እው' ||
    s === 'ትክክል' ||
    s === 'አዎ' ||
    s === 'dhugaa'
  ) {
    return true;
  }
  if (
    s === 'false' ||
    s === 'f' ||
    s === 'no' ||
    s === 'n' ||
    s === '0' ||
    s === 'wrong' ||
    s === 'incorrect' ||
    s === 'ሐሰት' ||
    s === 'ሀሰት' ||
    s === 'ሐ' ||
    s === 'ስህተት' ||
    s === 'አይ' ||
    s === 'soba'
  ) {
    return false;
  }
  return null;
}

function stripCorrectMarker(text: string): { clean: string; markedCorrect: boolean } {
  let s = String(text || '').trim();
  let markedCorrect = false;

  const patterns = [
    /\s*\[(✓|✔|x|\*|correct|ans|ትክክል)\]\s*$/i,
    /\s*\((correct|ans|answer|key|ትክክል|መልስ)\)\s*$/i,
    /\s*[*✓✔]+$/,
    /^[✓✔*]\s+/
  ];
  for (const pat of patterns) {
    if (pat.test(s)) {
      markedCorrect = true;
      s = s.replace(pat, '').trim();
    }
  }
  return { clean: s, markedCorrect };
}

function stripLeadingOptionPrefix(text: string): string {
  return String(text || '')
    .trim()
    .replace(/^\(?([A-Fa-f]|[ሀለሐመሠረ]|[1-6])[\.\)\:]\s+/, '')
    .trim();
}

function extractInlinePoints(rawPrompt: string): { prompt: string; points?: number; hintType?: ExamQuestionType } {
  let prompt = String(rawPrompt || '').trim();
  let points: number | undefined;
  let hintType: ExamQuestionType | undefined;

  // Match explicit type tags e.g. [MCQ], [T/F], [True/False], [Matching], [Short Answer], (አዛምድ), (እውነት/ሐሰት)
  const typeTagMatch = prompt.match(
    /\s*[\[(](MCQ|Multiple\s*Choice|T\/F|TF|True\s*\/?\s*False|Matching|Match|Short\s*Answer|Short|እውነት\s*\/?\s*ሐሰት|ባለብዙ\s*ምርጫ|አዛምድ|ማዛመድ|አጭር\s*መልስ(?:\s*ስጥ)?)[\])]\s*$/i
  );
  if (typeTagMatch) {
    const tRaw = typeTagMatch[1].toLowerCase();
    if (tRaw.includes('true') || tRaw.includes('t/f') || tRaw === 'tf' || tRaw.includes('እውነት')) {
      hintType = 'TRUE_FALSE';
    } else if (tRaw.includes('match') || tRaw.includes('አዛምድ') || tRaw.includes('ማዛመድ')) {
      hintType = 'MATCHING';
    } else if (tRaw.includes('short') || tRaw.includes('አጭር')) {
      hintType = 'SHORT_ANSWER';
    } else {
      hintType = 'MCQ';
    }
    prompt = prompt.slice(0, typeTagMatch.index).trim();
  }

  // Match inline points e.g. "(2 pts)", "(2.5 points)", "[3 ነጥብ]", "(2 marks)"
  const ptsMatch = prompt.match(
    /\s*[\[(](\d+(?:\.\d+)?)\s*(?:pts?|points?|marks?|ነጥብ|%)[\])]\s*$/i
  );
  if (ptsMatch) {
    const val = parseFloat(ptsMatch[1]);
    if (Number.isFinite(val) && val > 0 && val <= 1000) {
      points = val;
      prompt = prompt.slice(0, ptsMatch.index).trim();
    }
  }

  return { prompt, points, hintType };
}

function parseExplicitQuestionType(rawType: string): ExamQuestionType | undefined {
  const s = cleanHeaderKey(rawType);
  if (!s) return undefined;
  if (
    s.includes('match') ||
    s.includes('አዛምድ') ||
    s.includes('ማዛመድ')
  ) {
    return 'MATCHING';
  }
  if (
    s.includes('mcq') ||
    s.includes('multiple') ||
    s.includes('choice') ||
    s.includes('ምርጫ') ||
    s.includes('ባለብዙ')
  ) {
    return 'MCQ';
  }
  if (
    s === 'tf' ||
    s === 'truefalse' ||
    s.includes('bool') ||
    s.includes('እውነት') ||
    s.includes('ሐሰት') ||
    s === 'እሐ'
  ) {
    return 'TRUE_FALSE';
  }
  if (
    s.includes('short') ||
    s.includes('open') ||
    s.includes('text') ||
    s.includes('fill') ||
    s.includes('አጭር')
  ) {
    return 'SHORT_ANSWER';
  }
  return undefined;
}

function resolveOptionIndexFromAnswer(rawAnswer: string, options: string[]): number | null {
  const trimmed = String(rawAnswer || '').trim();
  if (!trimmed) return null;

  // Strip wrapper labels like "Option B", "ምርጫ ለ", "(B)", "B."
  const stripped = trimmed
    .replace(/^(?:option|choice|ምርጫ|key|answer)\s*/i, '')
    .replace(/^[\[(]/, '')
    .replace(/[\]).:]$/, '')
    .trim();

  const singleLower = stripped.toLowerCase();
  if (singleLower in OPTION_LETTER_MAP) {
    const idx = OPTION_LETTER_MAP[singleLower];
    if (idx < options.length) return idx;
  }

  // Leading marker like "B) Text" or "ለ. ጽሑፍ"
  const leadingMatch = stripped.match(/^([A-Fa-f]|[ሀለሐመሠረ]|[1-6])[\.\)\:\-\s]/);
  if (leadingMatch) {
    const ch = leadingMatch[1].toLowerCase();
    if (ch in OPTION_LETTER_MAP) {
      const idx = OPTION_LETTER_MAP[ch];
      if (idx < options.length) return idx;
    }
  }

  // Direct text match against options
  const normAns = normalizeMatchText(trimmed);
  if (normAns) {
    const exactIdx = options.findIndex((o) => normalizeMatchText(o) === normAns);
    if (exactIdx >= 0) return exactIdx;
  }

  return null;
}

function isBooleanOnlyOptions(options: string[]): boolean {
  if (options.length !== 2) return false;
  const b0 = parseBooleanKeyword(options[0]);
  const b1 = parseBooleanKeyword(options[1]);
  return b0 !== null && b1 !== null && b0 !== b1;
}

const MATCH_LETTER_INDEX: Record<string, number> = {
  a: 0, b: 1, c: 2, d: 3, e: 4, f: 5, g: 6, h: 7, i: 8, j: 9,
  'ሀ': 0, 'ለ': 1, 'ሐ': 2, 'መ': 3, 'ሠ': 4, 'ረ': 5, 'ሰ': 6, 'ሸ': 7, 'ቀ': 8, 'በ': 9
};

function splitMatchingListCell(raw: string): string[] {
  return String(raw || '')
    .split(/\s*[;|]\s*|\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function splitMatchingPairLine(raw: string): { left: string; right: string } | null {
  const m = String(raw || '').match(/^(.+?)\s*(?:=>|->|↔|==|=|::|:)\s*(.+)$/);
  if (!m) return null;
  const left = stripLeadingOptionPrefix(m[1].trim());
  const right = stripLeadingOptionPrefix(m[2].trim());
  if (!left || !right) return null;
  return { left, right };
}

function resolveMatchingAnswerMapping(
  ansStr: string,
  prompts: string[],
  choices: string[]
): { indices: number[]; matchedExplicitly: boolean } {
  const count = prompts.length;
  const indices = new Array<number>(count).fill(-1);
  if (!ansStr.trim() || count === 0 || choices.length === 0) {
    return { indices, matchedExplicitly: false };
  }

  const tokens = ansStr
    .split(/[\s,;|\n]+(?=(?:\d+\s*[\-=:.→]|(?:[A-Ja-j]|[ሀ-በ]|\d+)\b))|[;|,\n]+/)
    .map((s) => s.trim())
    .filter(Boolean);

  let anyMatched = false;

  tokens.forEach((tok, seqIdx) => {
    // Pattern 1: "1-B", "1=B", "1->B", "1:B", "2-ለ"
    const numberedMatch = tok.match(/^(\d{1,2})\s*(?:\)|\.|)?\s*[\-=:→>]+\s*([A-Ja-j]|[ሀለሐመሠረሰሸቀበ]|\d{1,2})$/i);
    if (numberedMatch) {
      const pIdx = parseInt(numberedMatch[1], 10) - 1;
      const rhs = numberedMatch[2].toLowerCase();
      let cIdx = rhs in MATCH_LETTER_INDEX ? MATCH_LETTER_INDEX[rhs] : parseInt(rhs, 10) - 1;
      if (pIdx >= 0 && pIdx < count && cIdx >= 0 && cIdx < choices.length) {
        indices[pIdx] = cIdx;
        anyMatched = true;
      }
      return;
    }

    // Pattern 2: single letter/index in positional order e.g. "B, A, C" or "ለ, ሀ, ሐ"
    if (seqIdx < count) {
      const cleanTok = tok.replace(/^[\[(]|[\]).:]$/g, '').trim().toLowerCase();
      let cIdx = cleanTok in MATCH_LETTER_INDEX ? MATCH_LETTER_INDEX[cleanTok] : -1;
      if (cIdx === -1 && /^\d{1,2}$/.test(cleanTok)) {
        cIdx = parseInt(cleanTok, 10) - 1;
      }
      if (cIdx >= 0 && cIdx < choices.length) {
        indices[seqIdx] = cIdx;
        anyMatched = true;
        return;
      }
      // Text fallback against choices
      const normTok = normalizeMatchText(tok);
      const foundChoice = choices.findIndex((c) => normalizeMatchText(c) === normTok);
      if (foundChoice >= 0) {
        indices[seqIdx] = foundChoice;
        anyMatched = true;
      }
    }
  });

  return { indices, matchedExplicitly: anyMatched };
}

function parseMatchingQuestionData(params: {
  rawMatchPrompts?: string[];
  rawMatchChoices?: string[];
  rawOptions: string[];
  rawAnswer: string;
}): {
  prompts: string[];
  choices: string[];
  correctIndices: number[];
  usedDefaultIdentity: boolean;
} {
  let prompts = (params.rawMatchPrompts || []).map(stripLeadingOptionPrefix).filter(Boolean);
  let choices = (params.rawMatchChoices || []).map(stripLeadingOptionPrefix).filter(Boolean);
  const pairRightLabels: string[] = [];

  // Case 1: Explicit Column A / Column B provided (either via dedicated columns or Word ሀ/ለ sections)
  if (prompts.length >= 1 && choices.length >= 1) {
    const resolved = resolveMatchingAnswerMapping(params.rawAnswer, prompts, choices);
    let usedDefaultIdentity = false;
    const finalIndices = resolved.indices.map((v, i) => {
      if (v >= 0) return v;
      usedDefaultIdentity = true;
      return Math.min(i, choices.length - 1);
    });
    return { prompts, choices, correctIndices: finalIndices, usedDefaultIdentity: !resolved.matchedExplicitly || usedDefaultIdentity };
  }

  // Case 2: Pair syntax inside rawOptions (e.g. ["ዘፍጥረት = ፍጥረት", "ዘጸአት = ከግብፅ መውጣት"])
  const extractedPairs = params.rawOptions.map(splitMatchingPairLine).filter(Boolean) as Array<{
    left: string;
    right: string;
  }>;

  if (extractedPairs.length >= 2) {
    prompts = extractedPairs.map((p) => p.left);
    choices = [];
    const correctIndices: number[] = [];
    for (const pair of extractedPairs) {
      pairRightLabels.push(pair.right);
      let existingChoiceIdx = choices.findIndex((c) => normalizeMatchText(c) === normalizeMatchText(pair.right));
      if (existingChoiceIdx === -1) {
        existingChoiceIdx = choices.length;
        choices.push(pair.right);
      }
      correctIndices.push(existingChoiceIdx);
    }
    // If teacher also supplied an answer key (e.g. 1-B, 2-A), respect it if valid
    const override = resolveMatchingAnswerMapping(params.rawAnswer, prompts, choices);
    if (override.matchedExplicitly && override.indices.every((v) => v >= 0)) {
      return { prompts, choices, correctIndices: override.indices, usedDefaultIdentity: false };
    }
    return { prompts, choices, correctIndices, usedDefaultIdentity: false };
  }

  // Case 3: Excel Option A has Column A list (separated by ; or newline) and Option B has Column B list
  if (params.rawOptions.length >= 2) {
    const colA = splitMatchingListCell(params.rawOptions[0]).map(stripLeadingOptionPrefix).filter(Boolean);
    const colB = splitMatchingListCell(params.rawOptions[1]).map(stripLeadingOptionPrefix).filter(Boolean);
    if (colA.length >= 2 && colB.length >= 2) {
      const resolved = resolveMatchingAnswerMapping(params.rawAnswer, colA, colB);
      let usedDefault = false;
      const finalIndices = resolved.indices.map((v, i) => {
        if (v >= 0) return v;
        usedDefault = true;
        return Math.min(i, colB.length - 1);
      });
      return {
        prompts: colA,
        choices: colB,
        correctIndices: finalIndices,
        usedDefaultIdentity: !resolved.matchedExplicitly || usedDefault
      };
    }
  }

  // Case 4: Fallback if answer itself contains pairs e.g. "ዘፍጥረት = ፍጥረት; ዘጸአት = ከግብፅ መውጣት"
  const ansPairs = splitMatchingListCell(params.rawAnswer)
    .map(splitMatchingPairLine)
    .filter(Boolean) as Array<{ left: string; right: string }>;
  if (ansPairs.length >= 2) {
    const pList = ansPairs.map((p) => p.left);
    const cList: string[] = [];
    const cIndices: number[] = [];
    for (const pair of ansPairs) {
      let idx = cList.findIndex((c) => normalizeMatchText(c) === normalizeMatchText(pair.right));
      if (idx === -1) {
        idx = cList.length;
        cList.push(pair.right);
      }
      cIndices.push(idx);
    }
    return { prompts: pList, choices: cList, correctIndices: cIndices, usedDefaultIdentity: false };
  }

  return { prompts: ['', ''], choices: ['', ''], correctIndices: [0, 1], usedDefaultIdentity: true };
}

function buildFinalQuestionDraft(params: {
  idx: number;
  rawPrompt: string;
  rawType?: string;
  rawPoints?: unknown;
  rawOptions: string[];
  rawMatchPrompts?: string[];
  rawMatchChoices?: string[];
  markedCorrectIndex?: number;
  rawAnswer?: string;
  rawExplanation?: string;
  warnings: string[];
  lang: 'am' | 'en';
}): ImportedExamDraftQuestion | null {
  const { prompt, points: inlinePts, hintType } = extractInlinePoints(params.rawPrompt);
  const cleanPrompt = prompt.trim();
  if (!cleanPrompt) return null;

  // Clean options & strip inline correct markers if any came through
  let detectedCorrectFromOpt = params.markedCorrectIndex ?? -1;
  const cleanOptions: string[] = [];
  params.rawOptions.forEach((rawOpt) => {
    const noPrefix = stripLeadingOptionPrefix(rawOpt);
    const { clean, markedCorrect } = stripCorrectMarker(noPrefix);
    if (clean) {
      if (markedCorrect && detectedCorrectFromOpt < 0) {
        detectedCorrectFromOpt = cleanOptions.length;
      }
      cleanOptions.push(clean);
    }
  });

  const explicitType = parseExplicitQuestionType(params.rawType || '') || hintType;
  const ansStr = String(params.rawAnswer || '').trim();
  const boolFromAns = parseBooleanKeyword(ansStr);

  // Determine numeric points
  let pts = 2;
  if (params.rawPoints !== undefined && params.rawPoints !== null && String(params.rawPoints).trim() !== '') {
    const n = parseFloat(String(params.rawPoints).replace(/[^\d.]/g, ''));
    if (Number.isFinite(n) && n > 0 && n <= 1000) pts = n;
  } else if (inlinePts !== undefined) {
    pts = inlinePts;
  }

  const hasExplicitMatchingData =
    (params.rawMatchPrompts && params.rawMatchPrompts.length >= 2) ||
    cleanOptions.filter((o) => splitMatchingPairLine(o) !== null).length >= 2;

  // Determine final question type
  let finalType: ExamQuestionType;
  if (explicitType) {
    finalType = explicitType;
  } else if (hasExplicitMatchingData) {
    finalType = 'MATCHING';
  } else if (cleanOptions.length >= 2) {
    finalType = isBooleanOnlyOptions(cleanOptions) ? 'TRUE_FALSE' : 'MCQ';
  } else if (boolFromAns !== null && cleanOptions.length === 0) {
    finalType = 'TRUE_FALSE';
  } else {
    finalType = 'SHORT_ANSWER';
  }

  // MATCHING
  if (finalType === 'MATCHING') {
    const parsedMatch = parseMatchingQuestionData({
      rawMatchPrompts: params.rawMatchPrompts,
      rawMatchChoices: params.rawMatchChoices,
      rawOptions: params.rawOptions,
      rawAnswer: ansStr
    });
    if (parsedMatch.usedDefaultIdentity) {
      params.warnings.push(
        tr(
          `ጥያቄ #${params.idx + 1} («${cleanPrompt.slice(0, 35)}...») የማዛመጃ መልስ ቁልፉ በግልጽ ስላልተገኘ በተራ ቁጥር ተዛምዷል — እባክዎ ያረጋግጡ።`,
          `Q#${params.idx + 1} ("${cleanPrompt.slice(0, 35)}...") matching key was incomplete; defaulted sequentially — please verify.`,
          params.lang
        )
      );
    }
    return {
      id: makeImportedId(params.idx + 1),
      type: 'MATCHING',
      prompt: cleanPrompt,
      points: pts,
      options: ['', '', '', ''],
      correctOptionIndex: 0,
      correctBoolean: true,
      matchPrompts: parsedMatch.prompts,
      matchChoices: parsedMatch.choices,
      correctMatchIndices: parsedMatch.correctIndices,
      acceptedAnswersRaw: '',
      explanation: String(params.rawExplanation || '').trim()
    };
  }

  // Convert 2-option boolean MCQ into TRUE_FALSE cleanly if options were just True/False or እውነት/ሐሰት
  if (finalType === 'TRUE_FALSE') {
    let resolvedBool = boolFromAns;
    if (resolvedBool === null && detectedCorrectFromOpt >= 0 && detectedCorrectFromOpt < cleanOptions.length) {
      resolvedBool = parseBooleanKeyword(cleanOptions[detectedCorrectFromOpt]);
    }
    if (resolvedBool === null) {
      params.warnings.push(
        tr(
          `ጥያቄ #${params.idx + 1} («${cleanPrompt.slice(0, 35)}...») ግልጽ እውነት/ሐሰት መልስ ስላልተገኘ «እውነት» ተመርጧል — እባክዎ ያረጋግጡ።`,
          `Q#${params.idx + 1} ("${cleanPrompt.slice(0, 35)}...") had no clear True/False answer; defaulted to True — please verify.`,
          params.lang
        )
      );
      resolvedBool = true;
    }
    return {
      id: makeImportedId(params.idx + 1),
      type: 'TRUE_FALSE',
      prompt: cleanPrompt,
      points: pts,
      options: ['', '', '', ''],
      correctOptionIndex: 0,
      correctBoolean: resolvedBool,
      matchPrompts: ['', ''],
      matchChoices: ['', ''],
      correctMatchIndices: [0, 1],
      acceptedAnswersRaw: '',
      explanation: String(params.rawExplanation || '').trim()
    };
  }

  if (finalType === 'MCQ') {
    if (cleanOptions.length < 2) {
      // Fallback to SHORT_ANSWER if someone tagged MCQ without options, with a warning
      params.warnings.push(
        tr(
          `ጥያቄ #${params.idx + 1} ከ2 ያነሱ ምርጫዎች ስላሉት ወደ «አጭር መልስ» ተቀይሯል።`,
          `Q#${params.idx + 1} had fewer than 2 options, converted to Short Answer.`,
          params.lang
        )
      );
      return {
        id: makeImportedId(params.idx + 1),
        type: 'SHORT_ANSWER',
        prompt: cleanPrompt,
        points: pts,
        options: ['', '', '', ''],
        correctOptionIndex: 0,
        correctBoolean: true,
        matchPrompts: ['', ''],
        matchChoices: ['', ''],
        correctMatchIndices: [0, 1],
        acceptedAnswersRaw: ansStr,
        explanation: String(params.rawExplanation || '').trim()
      };
    }

    let correctIdx =
      ansStr ? resolveOptionIndexFromAnswer(ansStr, cleanOptions) : detectedCorrectFromOpt;
    if (correctIdx === null || correctIdx < 0 || correctIdx >= cleanOptions.length) {
      if (detectedCorrectFromOpt >= 0 && detectedCorrectFromOpt < cleanOptions.length) {
        correctIdx = detectedCorrectFromOpt;
      } else {
        correctIdx = 0;
        params.warnings.push(
          tr(
            `ጥያቄ #${params.idx + 1} («${cleanPrompt.slice(0, 35)}...») ትክክለኛ ምርጫው በግልጽ ስላልተገኘ ምርጫ A ተመርጧል — እባክዎ ያረጋግጡ።`,
            `Q#${params.idx + 1} ("${cleanPrompt.slice(0, 35)}...") answer key could not be matched; defaulted to Option A — please verify.`,
            params.lang
          )
        );
      }
    }

    return {
      id: makeImportedId(params.idx + 1),
      type: 'MCQ',
      prompt: cleanPrompt,
      points: pts,
      options: cleanOptions.slice(0, 6),
      correctOptionIndex: correctIdx,
      correctBoolean: true,
      matchPrompts: ['', ''],
      matchChoices: ['', ''],
      correctMatchIndices: [0, 1],
      acceptedAnswersRaw: '',
      explanation: String(params.rawExplanation || '').trim()
    };
  }

  // SHORT_ANSWER
  const acceptedList = splitAcceptedAnswers(ansStr);
  if (acceptedList.length === 0) {
    params.warnings.push(
      tr(
        `ጥያቄ #${params.idx + 1} («${cleanPrompt.slice(0, 35)}...») የአጭር መልስ ቁልፍ ባዶ ነው — ከማስቀመጥዎ በፊት ይሙሉ።`,
        `Q#${params.idx + 1} ("${cleanPrompt.slice(0, 35)}...") has an empty short-answer key — please fill before saving.`,
        params.lang
      )
    );
  }

  return {
    id: makeImportedId(params.idx + 1),
    type: 'SHORT_ANSWER',
    prompt: cleanPrompt,
    points: pts,
    options: ['', '', '', ''],
    correctOptionIndex: 0,
    correctBoolean: true,
    matchPrompts: ['', ''],
    matchChoices: ['', ''],
    correctMatchIndices: [0, 1],
    acceptedAnswersRaw: acceptedList.join('; '),
    explanation: String(params.rawExplanation || '').trim()
  };
}

/**
 * Shared matrix parser for Excel sheets AND Word HTML tables.
 */
export function parseExamRowsMatrix(
  rawRows: unknown[][],
  sourceFormat: 'EXCEL' | 'WORD_TABLE' = 'EXCEL'
): ImportedExamResult {
  const lang = getCurrentLanguage();
  const warnings: string[] = [];
  const errors: string[] = [];

  if (!rawRows || rawRows.length === 0) {
    return {
      success: false,
      sourceFormat,
      questions: [],
      warnings,
      errors: [tr('ፋይሉ ምንም መረጃ የለውም።', 'The uploaded table/sheet is empty.', lang)]
    };
  }

  // 1. Scan top rows for header row
  let headerRowIndex = -1;
  let bestScore = 0;

  for (let r = 0; r < Math.min(25, rawRows.length); r++) {
    const row = rawRows[r] || [];
    let score = 0;
    let hasPromptOrAns = false;
    for (let c = 0; c < row.length; c++) {
      const h = cleanHeaderKey(row[c]);
      if (!h) continue;
      if (
        (h.includes('ጥያቄ') && !h.includes('አይነት')) ||
        h === 'question' ||
        h === 'prompt' ||
        h.includes('questiontext') ||
        h === 'q'
      ) {
        score += 3;
        hasPromptOrAns = true;
      } else if (
        h.includes('መልስ') ||
        h === 'answer' ||
        h.includes('correctanswer') ||
        h === 'answerkey' ||
        h === 'key'
      ) {
        score += 3;
        hasPromptOrAns = true;
      } else if (
        h.includes('ምርጫ') ||
        h.startsWith('option') ||
        h.startsWith('choice') ||
        /^[a-f]$/.test(h) ||
        /^[ሀለሐመሠረ]$/.test(h)
      ) {
        score += 2;
      } else if (
        h.includes('አይነት') ||
        h === 'type' ||
        h === 'questiontype' ||
        h.includes('ነጥብ') ||
        h === 'points' ||
        h === 'pts' ||
        h === 'mark' ||
        h.includes('ማብራሪያ') ||
        h === 'explanation' ||
        h === 'ተቁ' ||
        h === 'no'
      ) {
        score += 1;
      }
    }
    if (hasPromptOrAns && score > bestScore) {
      bestScore = score;
      headerRowIndex = r;
    }
  }

  // Extract optional metadata rows above headerRowIndex
  let title: string | undefined;
  let instructions: string | undefined;
  let timeLimitMinutes: number | undefined;
  const metaLimit = headerRowIndex > 0 ? headerRowIndex : 0;
  for (let r = 0; r < metaLimit; r++) {
    const row = rawRows[r] || [];
    const k = cleanHeaderKey(row[0]);
    const v = String(row[1] ?? '').trim();
    if (!v) continue;
    if (k.includes('ርዕስ') || k.includes('title')) {
      title = v;
    } else if (k.includes('መመሪያ') || k.includes('instruction')) {
      instructions = v;
    } else if (k.includes('ጊዜ') || k.includes('duration') || k.includes('timelimit')) {
      const m = parseInt(v.replace(/\D/g, ''), 10);
      if (Number.isFinite(m) && m >= 0 && m <= 360) {
        timeLimitMinutes = m;
      }
    }
  }

  let promptCol = -1;
  let typeCol = -1;
  let pointsCol = -1;
  let answerCol = -1;
  let explanationCol = -1;
  let combinedOptionsCol = -1;
  let matchColA = -1;
  let matchColB = -1;
  const optionColSlots = new Map<number, number>(); // slot (0..5) -> colIdx

  if (headerRowIndex >= 0) {
    const headerRow = rawRows[headerRowIndex] || [];
    for (let c = 0; c < headerRow.length; c++) {
      const rawH = String(headerRow[c] ?? '').trim();
      const h = cleanHeaderKey(rawH);
      if (!h) continue;

      if (h === 'ተቁ' || h === 'ተራቁጥር' || h === 'no' || h === '#' || h === 'sn') {
        continue;
      }
      if (
        typeCol === -1 &&
        (h.includes('አይነት') || h === 'type' || h === 'questiontype' || h === 'format')
      ) {
        typeCol = c;
        continue;
      }
      if (
        promptCol === -1 &&
        ((h.includes('ጥያቄ') && !h.includes('አይነት')) ||
          h === 'question' ||
          h === 'prompt' ||
          h.includes('questiontext') ||
          h === 'item' ||
          h === 'q')
      ) {
        promptCol = c;
        continue;
      }
      if (
        pointsCol === -1 &&
        (h.includes('ነጥብ') || h === 'points' || h === 'point' || h === 'pts' || h === 'mark' || h === 'marks' || h === 'weight')
      ) {
        pointsCol = c;
        continue;
      }
      if (
        answerCol === -1 &&
        (h.includes('መልስ') || h.includes('answer') || h === 'key' || h === 'correct' || h === 'solution')
      ) {
        answerCol = c;
        continue;
      }
      if (
        explanationCol === -1 &&
        (h.includes('ማብራሪያ') || h.includes('explanation') || h === 'reason' || h === 'feedback' || h === 'note' || h === 'ማስታወሻ')
      ) {
        explanationCol = c;
        continue;
      }
      if (
        combinedOptionsCol === -1 &&
        (h === 'ምርጫዎች' || h === 'options' || h === 'choices' || h === 'alloptions')
      ) {
        combinedOptionsCol = c;
        continue;
      }
      if (
        matchColA === -1 &&
        (h === 'columna' || h === 'cola' || h === 'ረድፍሀ' || h === 'matchprompts' || h === 'prompts')
      ) {
        matchColA = c;
        continue;
      }
      if (
        matchColB === -1 &&
        (h === 'columnb' || h === 'colb' || h === 'ረድፍለ' || h === 'matchchoices' || h === 'matches')
      ) {
        matchColB = c;
        continue;
      }

      // Check option slots A..F / ሀ..ረ
      const optMatch = rawH
        .trim()
        .match(/(?:^|\b)(?:option|choice|opt|ምርጫ)?\s*([A-Fa-f]|[ሀለሐመሠረ])(?:\s*\(.*\))?$/i);
      if (optMatch) {
        const ch = optMatch[1].toLowerCase();
        if (ch in OPTION_LETTER_MAP) {
          const slot = OPTION_LETTER_MAP[ch];
          if (!optionColSlots.has(slot)) {
            optionColSlots.set(slot, c);
          }
        }
      }
    }
  } else {
    // Heuristic fallback for headerless table: look for non-empty rows
    const maxCols = Math.max(...rawRows.map((r) => (r ? r.length : 0)));
    if (maxCols >= 2) {
      // Assume first text-heavy col >=0 (skip serial col 0 if col 0 looks like 1,2,3)
      const firstCell = String(rawRows[0]?.[0] ?? '').trim();
      const offset = /^\d{1,3}\.?$/.test(firstCell) ? 1 : 0;
      if (maxCols - offset >= 6) {
        // [Question, A, B, C, D, Answer, Points?]
        promptCol = offset;
        optionColSlots.set(0, offset + 1);
        optionColSlots.set(1, offset + 2);
        optionColSlots.set(2, offset + 3);
        optionColSlots.set(3, offset + 4);
        answerCol = offset + 5;
        if (maxCols > offset + 6) pointsCol = offset + 6;
      } else if (maxCols - offset === 2) {
        // [Question, Answer]
        promptCol = offset;
        answerCol = offset + 1;
      } else if (maxCols - offset >= 3) {
        // [Question, Options, Answer, Points?]
        promptCol = offset;
        combinedOptionsCol = offset + 1;
        answerCol = offset + 2;
        if (maxCols > offset + 3) pointsCol = offset + 3;
      }
    }
  }

  if (promptCol === -1) {
    return {
      success: false,
      sourceFormat,
      title,
      instructions,
      timeLimitMinutes,
      questions: [],
      warnings,
      errors: [
        tr(
          'የ«ጥያቄ (Question)» አምድ ማግኘት አልተቻለም። እባክዎ የኤክሴል አብነቱን ያውርዱ ወይም «ጥያቄ» እና «መልስ» የሚሉ ርዕሶችን ይጠቀሙ።',
          'Could not find a "Question" column header. Download the template or include "Question" and "Answer" headers.',
          lang
        )
      ]
    };
  }

  const startRow = headerRowIndex >= 0 ? headerRowIndex + 1 : 0;
  const sortedOptionCols = Array.from(optionColSlots.entries())
    .sort((a, b) => a[0] - b[0])
    .map((entry) => entry[1]);

  const parsedQuestions: ImportedExamDraftQuestion[] = [];

  for (let r = startRow; r < rawRows.length; r++) {
    const row = rawRows[r] || [];
    const rawPrompt = String(row[promptCol] ?? '').trim();
    if (!rawPrompt) continue;

    // Skip template helper/instruction rows if accidentally retained
    const lowerPrompt = rawPrompt.toLowerCase();
    if (
      lowerPrompt.startsWith('ማሳሰቢያ') ||
      lowerPrompt.startsWith('note:') ||
      lowerPrompt.startsWith('instruction')
    ) {
      continue;
    }

    const rawType = typeCol >= 0 ? String(row[typeCol] ?? '').trim() : '';
    const rawPoints = pointsCol >= 0 ? row[pointsCol] : undefined;
    const rawAnswer = answerCol >= 0 ? String(row[answerCol] ?? '').trim() : '';
    const rawExplanation = explanationCol >= 0 ? String(row[explanationCol] ?? '').trim() : '';

    let rawOptions: string[] = [];
    if (sortedOptionCols.length > 0) {
      rawOptions = sortedOptionCols
        .map((cIdx) => String(row[cIdx] ?? '').trim())
        .filter((v) => v.length > 0);
    }
    if (rawOptions.length === 0 && combinedOptionsCol >= 0) {
      const combo = String(row[combinedOptionsCol] ?? '').trim();
      if (combo) {
        rawOptions = combo
          .split(/\s*[;|]\s*|\r?\n/)
          .map((s) => s.trim())
          .filter(Boolean);
      }
    }

    const rawMatchPrompts =
      matchColA >= 0 ? splitMatchingListCell(String(row[matchColA] ?? '')) : undefined;
    const rawMatchChoices =
      matchColB >= 0 ? splitMatchingListCell(String(row[matchColB] ?? '')) : undefined;

    const qDraft = buildFinalQuestionDraft({
      idx: parsedQuestions.length,
      rawPrompt,
      rawType,
      rawPoints,
      rawOptions,
      rawMatchPrompts,
      rawMatchChoices,
      rawAnswer,
      rawExplanation,
      warnings,
      lang
    });

    if (qDraft) {
      parsedQuestions.push(qDraft);
    }
  }

  if (parsedQuestions.length === 0) {
    errors.push(
      tr(
        'በተመረጠው ሰንጠረዥ ውስጥ ምንም ትክክለኛ የፈተና ጥያቄ አልተገኘም።',
        'No valid exam questions were found in the uploaded sheet/table.',
        lang
      )
    );
  }

  return {
    success: parsedQuestions.length > 0 && errors.length === 0,
    sourceFormat,
    title,
    instructions,
    timeLimitMinutes,
    questions: parsedQuestions,
    warnings,
    errors
  };
}

/**
 * Extract HTML tables as 2D arrays cleanly (works in Browser DOMParser and falls back to regex in Node).
 */
function extractHtmlTablesAsMatrices(html: string): unknown[][][] {
  if (!html || !html.toLowerCase().includes('<table')) return [];

  if (typeof DOMParser !== 'undefined') {
    try {
      const doc = new DOMParser().parseFromString(html, 'text/html');
      const tables = Array.from(doc.querySelectorAll('table'));
      return tables.map((tbl) =>
        Array.from(tbl.querySelectorAll('tr')).map((trEl) =>
          Array.from(trEl.querySelectorAll('th, td')).map((cell) =>
            (cell.textContent || '').replace(/\s+/g, ' ').trim()
          )
        )
      );
    } catch {
      // Fallback below
    }
  }

  // Regex fallback for non-DOM environments
  const matrices: unknown[][][] = [];
  const tableMatches = html.match(/<table[\s\S]*?<\/table>/gi) || [];
  for (const tblHtml of tableMatches) {
    const rows: unknown[][] = [];
    const trMatches = tblHtml.match(/<tr[\s\S]*?<\/tr>/gi) || [];
    for (const trHtml of trMatches) {
      const cells: string[] = [];
      const cellMatches = trHtml.match(/<(?:td|th)[\s\S]*?<\/(?:td|th)>/gi) || [];
      for (const cHtml of cellMatches) {
        const text = cHtml
          .replace(/<[^>]+>/g, ' ')
          .replace(/&nbsp;/gi, ' ')
          .replace(/&amp;/gi, '&')
          .replace(/&lt;/gi, '<')
          .replace(/&gt;/gi, '>')
          .replace(/&quot;/gi, '"')
          .replace(/\s+/g, ' ')
          .trim();
        cells.push(text);
      }
      if (cells.length > 0) rows.push(cells);
    }
    if (rows.length > 0) matrices.push(rows);
  }
  return matrices;
}

/**
 * Parse bottom Answer Key section e.g.:
 *   1. B
 *   2) True
 *   3: Grace; ጸጋ
 *   1. B   2. C   3. True
 */
function parseAnswerKeyBlock(
  lines: string[]
): Map<number, { answer: string; explanation?: string }> {
  const keyMap = new Map<number, { answer: string; explanation?: string }>();
  let lastNum: number | null = null;

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;

    // Optional explanation line tied to previous answer key item
    const expMatch = line.match(/^(?:explanation|exp|note|reason|ማብራሪያ|ምክንያት)\s*[:\-]\s*(.+)$/i);
    if (expMatch && lastNum !== null && keyMap.has(lastNum)) {
      const prev = keyMap.get(lastNum)!;
      prev.explanation = prev.explanation
        ? `${prev.explanation} ${expMatch[1].trim()}`
        : expMatch[1].trim();
      continue;
    }

    // Multiple keys on one line e.g. "1. B   2. C   3. True"
    const multiTokens = line.split(/\s{2,}|\t+/).filter(Boolean);
    if (
      multiTokens.length > 1 &&
      multiTokens.every((t) => /^(?:Q\s*|ጥያቄ\s*#?\s*)?\d{1,3}\s*[\.\):\-]\s*.+$/i.test(t.trim()))
    ) {
      for (const tok of multiTokens) {
        const m = tok.trim().match(/^(?:Q\s*|ጥያቄ\s*#?\s*)?(\d{1,3})\s*[\.\):\-]\s*(.+)$/i);
        if (m) {
          const qNum = parseInt(m[1], 10);
          keyMap.set(qNum, { answer: m[2].trim() });
          lastNum = qNum;
        }
      }
      continue;
    }

    const singleMatch = line.match(/^(?:Q\s*|ጥያቄ\s*#?\s*)?(\d{1,3})\s*[\.\):\-]\s*(.+)$/i);
    if (singleMatch) {
      const qNum = parseInt(singleMatch[1], 10);
      let ans = singleMatch[2].trim();
      let exp: string | undefined;
      const inlineExp = ans.match(/\s*\((?:ማብራሪያ|exp|explanation|note)\s*[:\-]\s*([^)]+)\)\s*$/i);
      if (inlineExp) {
        exp = inlineExp[1].trim();
        ans = ans.slice(0, inlineExp.index).trim();
      }
      keyMap.set(qNum, { answer: ans, explanation: exp });
      lastNum = qNum;
    }
  }

  return keyMap;
}

/**
 * Split multi-option single lines like "A. alpha   B. beta   C. gamma"
 */
function expandInlineOptionLines(rawText: string): string[] {
  const inputLines = rawText.replace(/\r\n/g, '\n').split('\n');
  const out: string[] = [];

  for (const raw of inputLines) {
    const line = raw.trim();
    if (!line) continue;

    // Split before option markers preceded by >=2 spaces or tab
    const splitParts = line.split(/(?:\s{2,}|\t+)(?=\(?(?:[A-Fa-f]|[ሀለሐመሠረ])[\.\)\:]\s+)/);
    for (const part of splitParts) {
      const clean = part.trim();
      if (clean) out.push(clean);
    }
  }
  return out;
}

/**
 * Parse Word (.docx converted text/html) or plain UTF-8 text exam with answers.
 */
export function parseExamFromWordTextAndHtml(
  rawText: string,
  html?: string
): ImportedExamResult {
  const lang = getCurrentLanguage();
  const warnings: string[] = [];

  // 1. Check HTML tables first (if teacher put exam rows inside a Word Table)
  if (html) {
    const matrices = extractHtmlTablesAsMatrices(html);
    for (const matrix of matrices) {
      if (matrix.length >= 2) {
        const tableRes = parseExamRowsMatrix(matrix, 'WORD_TABLE');
        if (tableRes.success && tableRes.questions.length > 0) {
          return tableRes;
        }
      }
    }
  }

  // 2. Parse numbered text lines + inline or bottom Answer Key
  const lines = expandInlineOptionLines(rawText);
  if (lines.length === 0) {
    return {
      success: false,
      sourceFormat: 'WORD_DOCX',
      questions: [],
      warnings,
      errors: [tr('የወርድ ሰነዱ ባዶ ነው።', 'The Word document is empty.', lang)]
    };
  }

  // Detect optional Answer Key section header
  const answerKeyHeaderIdx = lines.findIndex((line) =>
    /^(?:#+\s*|[-=*]+\s*)?(?:answer\s*keys?|correct\s*answers?|solutions?|የመልስ\s*ቁልፍ|መልሶች|ትክክለኛ\s*መልሶች)(?:\s*[-=*]+)?\s*:?\s*$/i.test(
      line
    )
  );

  const questionLines = answerKeyHeaderIdx >= 0 ? lines.slice(0, answerKeyHeaderIdx) : lines;
  const answerKeyLines = answerKeyHeaderIdx >= 0 ? lines.slice(answerKeyHeaderIdx + 1) : [];
  const bottomKeyMap = parseAnswerKeyBlock(answerKeyLines);

  interface RawParsedBlock {
    number: number;
    prompt: string;
    isMatching: boolean;
    matchSection: 'NONE' | 'A' | 'B';
    matchPrompts: string[];
    matchChoices: string[];
    matchPairLines: string[];
    options: Array<{ slot: number; text: string; markedCorrect: boolean }>;
    inlineAnswer: string;
    inlineExplanation: string;
  }

  const blocks: RawParsedBlock[] = [];
  let title: string | undefined;
  let instructions: string | undefined;
  let timeLimitMinutes: number | undefined;
  let current: RawParsedBlock | null = null;

  for (const line of questionLines) {
    // Metadata before first question
    if (!current) {
      const titleMatch = line.match(/^(?:exam\s*title|title|ርዕስ|የፈተና\s*ርዕስ)\s*[:\-]\s*(.+)$/i);
      if (titleMatch) {
        title = titleMatch[1].trim();
        continue;
      }
      const instMatch = line.match(/^(?:instructions?|directions?|መመሪያ)\s*[:\-]\s*(.+)$/i);
      if (instMatch) {
        instructions = instMatch[1].trim();
        continue;
      }
      const timeMatch = line.match(/^(?:time\s*limit|duration|time|የፈተና\s*ጊዜ|ሰዓት)\s*[:\-]\s*(.+)$/i);
      if (timeMatch) {
        const mins = parseInt(timeMatch[1].replace(/\D/g, ''), 10);
        if (Number.isFinite(mins) && mins >= 0 && mins <= 360) {
          timeLimitMinutes = mins;
        }
        continue;
      }
    }

    if (current) {
      const ansMatch = line.match(
        /^(?:correct\s*answer|answer\s*key|answer|ans|key|correct|ትክክለኛ\s*መልስ|መልስ)\s*[:\-]\s*(.+)$/i
      );
      if (ansMatch) {
        current.inlineAnswer = ansMatch[1].trim();
        current.matchSection = 'NONE';
        continue;
      }

      const expMatch = line.match(/^(?:explanation|exp|note|reason|ማብራሪያ|ምክንያት)\s*[:\-]\s*(.+)$/i);
      if (expMatch) {
        current.inlineExplanation = current.inlineExplanation
          ? `${current.inlineExplanation} ${expMatch[1].trim()}`
          : expMatch[1].trim();
        continue;
      }

      if (current.isMatching) {
        // Column A / ሀ section header
        const colAMatch = line.match(/^(?:column\s*a|col\s*a|side\s*a|part\s*a|ሀ|«ሀ»|ረድፍ\s*ሀ)\s*[:\-]?\s*(.*)$/i);
        if (colAMatch) {
          current.matchSection = 'A';
          if (colAMatch[1]?.trim()) {
            current.matchPrompts.push(stripLeadingOptionPrefix(colAMatch[1].trim()));
          }
          continue;
        }
        // Column B / ለ section header
        const colBMatch = line.match(/^(?:column\s*b|col\s*b|side\s*b|part\s*b|ለ|«ለ»|ረድፍ\s*ለ)\s*[:\-]?\s*(.*)$/i);
        if (colBMatch) {
          current.matchSection = 'B';
          if (colBMatch[1]?.trim()) {
            current.matchChoices.push(stripLeadingOptionPrefix(colBMatch[1].trim()));
          }
          continue;
        }
      }

      // Check whether this line starts the NEXT numbered question
      const nextQMatch = line.match(/^(?:Q\s*|ጥያቄ\s*#?\s*)?(\d{1,3})\s*[\.\):\-]\s+(.+)$/i);
      if (nextQMatch) {
        const nextNum = parseInt(nextQMatch[1], 10);
        const insideMatchingSubList =
          current.isMatching &&
          (current.matchSection === 'A' ||
            (current.matchSection === 'NONE' &&
              nextNum <= current.number &&
              splitMatchingPairLine(nextQMatch[2].trim()) !== null));

        const clearlyNextTopLevel =
          nextNum === current.number + 1 &&
          (!current.isMatching ||
            Boolean(current.inlineAnswer) ||
            current.matchSection === 'B' ||
            current.matchChoices.length >= 2 ||
            current.matchPairLines.length >= 2);

        if (insideMatchingSubList && !clearlyNextTopLevel) {
          const itemTxt = nextQMatch[2].trim();
          if (splitMatchingPairLine(itemTxt)) {
            current.matchPairLines.push(itemTxt);
          } else {
            current.matchPrompts.push(stripLeadingOptionPrefix(itemTxt));
          }
          continue;
        }
      }

      // Inside Matching question items
      if (current.isMatching) {
        const letteredChoiceMatch = line.match(/^\(?([A-Ja-j]|[ሀለሐመሠረሰሸቀበ])[\.\)\:]\s+(.+)$/);
        if (letteredChoiceMatch && (current.matchSection === 'B' || current.matchPrompts.length > 0)) {
          current.matchSection = 'B';
          current.matchChoices.push(letteredChoiceMatch[2].trim());
          continue;
        }

        if (splitMatchingPairLine(line)) {
          current.matchPairLines.push(line);
          continue;
        }

        if (current.matchSection === 'A') {
          current.matchPrompts.push(stripLeadingOptionPrefix(line));
          continue;
        }
        if (current.matchSection === 'B') {
          current.matchChoices.push(stripLeadingOptionPrefix(line));
          continue;
        }
      }

      // Standard MCQ option line: A., B., ሀ., ለ., (C), etc.
      const optMatch = line.match(/^\(?([A-Fa-f]|[ሀለሐመሠረ])[\.\)\:]\s+(.+)$/);
      if (optMatch) {
        const ch = optMatch[1].toLowerCase();
        const slot = OPTION_LETTER_MAP[ch] ?? current.options.length;
        const { clean, markedCorrect } = stripCorrectMarker(optMatch[2]);
        current.options.push({ slot, text: clean, markedCorrect });
        continue;
      }
    }

    // Check Question Start line: "1. Question..." or "Q1) Question..." or "ጥያቄ 1: ..."
    const qMatch = line.match(/^(?:Q\s*|ጥያቄ\s*#?\s*)?(\d{1,3})\s*[\.\):\-]\s+(.+)$/i);
    if (qMatch) {
      const qNum = parseInt(qMatch[1], 10);
      const qText = qMatch[2].trim();
      if (qNum >= 1 && qNum <= 200) {
        if (current) blocks.push(current);
        const { hintType } = extractInlinePoints(qText);
        const looksMatching =
          hintType === 'MATCHING' ||
          /\bmatch\b|matching|አዛምድ|ማዛመድ/i.test(qText);
        current = {
          number: qNum,
          prompt: qText,
          isMatching: looksMatching,
          matchSection: 'NONE',
          matchPrompts: [],
          matchChoices: [],
          matchPairLines: [],
          options: [],
          inlineAnswer: '',
          inlineExplanation: ''
        };
        continue;
      }
    }

    // Continuation line for prompt or explanation
    if (current) {
      if (current.inlineExplanation) {
        current.inlineExplanation += ` ${line}`;
      } else if (
        current.options.length === 0 &&
        current.matchPrompts.length === 0 &&
        current.matchPairLines.length === 0 &&
        !current.inlineAnswer
      ) {
        current.prompt += ` ${line}`;
      }
    }
  }
  if (current) blocks.push(current);

  const parsedQuestions: ImportedExamDraftQuestion[] = [];
  for (const blk of blocks) {
    // Reorder options by slot if out of order, preserving order cleanly
    const orderedOpts = [...blk.options].sort((a, b) => a.slot - b.slot);
    const markedCorrectIdx = orderedOpts.findIndex((o) => o.markedCorrect);
    const bottomEntry = bottomKeyMap.get(blk.number);
    const finalAnswer = blk.inlineAnswer || bottomEntry?.answer || '';
    const finalExplanation = blk.inlineExplanation || bottomEntry?.explanation || '';

    // Allow inline answer on short-answer written right after prompt e.g. "Q? [Ans: Grace]"
    let promptText = blk.prompt;
    let inlineBracketAns = '';
    const inlineAnsInPrompt = promptText.match(
      /\s*[\[(](?:ans|answer|key|መልስ)\s*[:\-]\s*([^\]\)]+)[\])]\s*$/i
    );
    if (inlineAnsInPrompt) {
      inlineBracketAns = inlineAnsInPrompt[1].trim();
      promptText = promptText.slice(0, inlineAnsInPrompt.index).trim();
    }

    const qDraft = buildFinalQuestionDraft({
      idx: parsedQuestions.length,
      rawPrompt: promptText,
      rawType: blk.isMatching ? 'MATCHING' : undefined,
      rawOptions:
        blk.matchPairLines.length >= 2
          ? blk.matchPairLines
          : orderedOpts.map((o) => o.text),
      rawMatchPrompts: blk.matchPrompts,
      rawMatchChoices: blk.matchChoices,
      markedCorrectIndex: markedCorrectIdx >= 0 ? markedCorrectIdx : undefined,
      rawAnswer: finalAnswer || inlineBracketAns,
      rawExplanation: finalExplanation,
      warnings,
      lang
    });

    if (qDraft) parsedQuestions.push(qDraft);
  }

  if (parsedQuestions.length === 0) {
    return {
      success: false,
      sourceFormat: 'WORD_DOCX',
      title,
      instructions,
      timeLimitMinutes,
      questions: [],
      warnings,
      errors: [
        tr(
          'ከወርድ ፋይሉ ጥያቄዎችን ማንበብ አልተቻለም። እባክዎ ጥያቄዎች በቁጥር (1. 2. 3.) ወይም በሰንጠረዥ መልክ፣ መልሶች ደግሞ «መልስ:» ወይም «Answer Key» በሚል መጻፋቸውን ያረጋግጡ።',
          'Could not extract questions from the Word document. Format questions as numbered items (1. 2. 3.) or a table, with "Answer:" or an "Answer Key:" section.',
          lang
        )
      ]
    };
  }

  return {
    success: true,
    sourceFormat: 'WORD_DOCX',
    title,
    instructions,
    timeLimitMinutes,
    questions: parsedQuestions,
    warnings,
    errors: []
  };
}

function isLegacyBinaryDocHeader(bytes: Uint8Array): boolean {
  // OLE2 Compound File Binary signature: D0 CF 11 E0 A1 B1 1A E1
  return (
    bytes.length >= 8 &&
    bytes[0] === 0xd0 &&
    bytes[1] === 0xcf &&
    bytes[2] === 0x11 &&
    bytes[3] === 0xe0
  );
}

/**
 * Universal parser for uploaded Excel (.xlsx, .xls, .csv) or Word (.docx, .txt, Word HTML) exam files.
 */
export async function parseExamImportBuffer(
  arrayBuffer: ArrayBuffer,
  fileName: string
): Promise<ImportedExamResult> {
  const lang = getCurrentLanguage();
  const ext = (fileName.split('.').pop() || '').toLowerCase();

  try {
    // 1. Excel / Spreadsheet (.xlsx, .xls, .csv)
    if (ext === 'xlsx' || ext === 'xls' || ext === 'csv' || ext === 'ods') {
      const workbook = XLSX.read(new Uint8Array(arrayBuffer), { type: 'array' });
      if (!workbook.SheetNames || workbook.SheetNames.length === 0) {
        return {
          success: false,
          sourceFormat: 'EXCEL',
          questions: [],
          warnings: [],
          errors: [tr('የኤክሴል ፋይሉ ምንም ሉህ (Sheet) የለውም።', 'The Excel workbook has no sheets.', lang)]
        };
      }

      // Scan sheets; prefer the first sheet that parses cleanly with >=1 question
      let bestResult: ImportedExamResult | null = null;
      for (const sName of workbook.SheetNames) {
        const lower = sName.toLowerCase();
        if (lower.includes('guide') || lower.includes('መመሪያ') || lower.includes('instruction')) {
          continue;
        }
        const ws = workbook.Sheets[sName];
        const rows: unknown[][] = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '', raw: true });
        const parsed = parseExamRowsMatrix(rows, 'EXCEL');
        if (parsed.success && parsed.questions.length > 0) {
          if (!bestResult || parsed.questions.length > bestResult.questions.length) {
            bestResult = parsed;
          }
        }
      }

      if (bestResult) return bestResult;

      // Retry Sheet 0 directly to return its specific column error message
      const firstRows: unknown[][] = XLSX.utils.sheet_to_json(
        workbook.Sheets[workbook.SheetNames[0]],
        { header: 1, defval: '', raw: true }
      );
      return parseExamRowsMatrix(firstRows, 'EXCEL');
    }

    // 2. Word (.docx)
    if (ext === 'docx') {
      const mammothInput =
        typeof Buffer !== 'undefined' && typeof window === 'undefined'
          ? { buffer: Buffer.from(arrayBuffer) }
          : { arrayBuffer };

      const [rawRes, htmlRes] = await Promise.all([
        mammoth.extractRawText(mammothInput),
        mammoth.convertToHtml(mammothInput).catch(() => ({ value: '', messages: [] }))
      ]);

      return parseExamFromWordTextAndHtml(rawRes.value || '', htmlRes.value || '');
    }

    // 3. Legacy .doc check (HTML-based .doc works; old binary OLE2 .doc needs Save As .docx)
    if (ext === 'doc') {
      const bytes = new Uint8Array(arrayBuffer);
      if (isLegacyBinaryDocHeader(bytes)) {
        return {
          success: false,
          sourceFormat: 'WORD_DOCX',
          questions: [],
          warnings: [],
          errors: [
            tr(
              'ይህ የድሮ (.doc) የወርድ ፋይል ነው። እባክዎ Microsoft Word ላይ «Save As → .docx» ብለው ካስቀመጡ በኋላ ይጫኑት።',
              'This is a legacy binary .doc file. Please open it in Word and use "Save As → .docx", then upload again.',
              lang
            )
          ]
        };
      }
      const text = new TextDecoder('utf-8').decode(bytes);
      if (/<html/i.test(text) || /<table/i.test(text) || /<p[\s>]/i.test(text)) {
        const plainFromHtml = text
          .replace(/<style[\s\S]*?<\/style>/gi, ' ')
          .replace(/<\/(?:p|div|li|tr|h[1-6])>/gi, '\n')
          .replace(/<br\s*\/?>/gi, '\n')
          .replace(/<[^>]+>/g, ' ')
          .replace(/&nbsp;/gi, ' ')
          .replace(/&amp;/gi, '&');
        return parseExamFromWordTextAndHtml(plainFromHtml, text);
      }
      return parseExamFromWordTextAndHtml(text);
    }

    // 4. Plain Text (.txt) or HTML (.html/.htm)
    const text = new TextDecoder('utf-8').decode(new Uint8Array(arrayBuffer));
    if (ext === 'html' || ext === 'htm') {
      const plainFromHtml = text
        .replace(/<style[\s\S]*?<\/style>/gi, ' ')
        .replace(/<\/(?:p|div|li|tr|h[1-6])>/gi, '\n')
        .replace(/<br\s*\/?>/gi, '\n')
        .replace(/<[^>]+>/g, ' ')
        .replace(/&nbsp;/gi, ' ')
        .replace(/&amp;/gi, '&');
      return parseExamFromWordTextAndHtml(plainFromHtml, text);
    }

    return {
      ...parseExamFromWordTextAndHtml(text),
      sourceFormat: 'TEXT'
    };
  } catch (err: unknown) {
    return {
      success: false,
      sourceFormat: ext === 'docx' || ext === 'doc' ? 'WORD_DOCX' : 'EXCEL',
      questions: [],
      warnings: [],
      errors: [
        err instanceof Error
          ? tr(`ፋይሉን በማንበብ ላይ ስህተት ተፈጥሯል፦ ${err.message}`, `Failed to read file: ${err.message}`, lang)
          : tr('ፋይሉን ማንበብ አልተቻለም።', 'Could not parse uploaded file.', lang)
      ]
    };
  }
}

export async function parseExamFile(file: File): Promise<ImportedExamResult> {
  const lang = getCurrentLanguage();
  if (file.size > 10 * 1024 * 1024) {
    return {
      success: false,
      sourceFormat: 'EXCEL',
      questions: [],
      warnings: [],
      errors: [tr('የፋይሉ መጠን ከ10 ሜጋባይት መብለጥ የለበትም።', 'File size must not exceed 10 MB.', lang)]
    };
  }
  const buffer = await file.arrayBuffer();
  await new Promise<void>((resolve) => setTimeout(resolve, 0));
  return parseExamImportBuffer(buffer, file.name);
}

/**
 * Build downloadable Excel Exam Template (.xlsx) with sample MCQ, True/False & Short Answer + Answer Keys.
 */
export function buildExamExcelTemplateWorkbook(course: Course): XLSX.WorkBook {
  const lang = getCurrentLanguage();
  const rows: unknown[][] = [
    [tr('ርዕስ (Exam Title)', 'Exam Title', lang), `${formatCourseTitle(course.name, lang)} — ${tr('ኦንላይን ፈተና', 'Online Exam', lang)}`],
    [tr('መመሪያ (Instructions)', 'Instructions', lang), tr('ሁሉንም ጥያቄዎች በጥንቃቄ አንብበው ትክክለኛውን መልስ ይምረጡ።', 'Read every question carefully and choose the correct answer.', lang)],
    [tr('የፈተና ጊዜ (ደቂቃ)', 'Time Limit (Minutes)', lang), 30],
    [],
    [
      tr('ተ.ቁ (No.)', 'No.', lang),
      tr('አይነት (Type)', 'Type', lang),
      tr('ጥያቄ (Question)', 'Question', lang),
      tr('ምርጫ A (Option A)', 'Option A', lang),
      tr('ምርጫ B (Option B)', 'Option B', lang),
      tr('ምርጫ C (Option C)', 'Option C', lang),
      tr('ምርጫ D (Option D)', 'Option D', lang),
      tr('ትክክለኛ መልስ (Answer Key)', 'Answer Key', lang),
      tr('ነጥብ (Points)', 'Points', lang),
      tr('ማብራሪያ (Explanation)', 'Explanation', lang)
    ],
    [
      1,
      'MCQ',
      tr('የመጽሐፍ ቅዱስ ዋና ማዕከላዊ መልዕክት ምንድን ነው?', 'What is the central message of Scripture?', lang),
      tr('ታሪካዊ ትረካ ብቻ', 'Purely ancient history', lang),
      tr('የእግዚአብሔር የድነት ዕቅድ በኢየሱስ ክርስቶስ', 'God’s plan of salvation in Jesus Christ', lang),
      tr('የሰው ልጅ ፍልስፍና', 'Human philosophy', lang),
      tr('ባህላዊ ወግ ብቻ', 'Cultural traditions only', lang),
      'B',
      2,
      tr('መጽሐፍ ቅዱስ ከዘፍጥረት እስከ ራዕይ ስለ ክርስቶስ የድነት ሥራ ይመሰክራል።', 'Scripture testifies throughout to Christ’s saving work.', lang)
    ],
    [
      2,
      'TRUE_FALSE',
      tr('ሐዋርያው ጳውሎስ የሮሜን መልዕክት የጻፈው ለክርስቲያኖች ትምህርት ነው።', 'The Apostle Paul wrote the Epistle to the Romans for Christian instruction.', lang),
      '',
      '',
      '',
      '',
      tr('እውነት', 'True', lang),
      2,
      tr('ሮሜ 1፡7 — ለሮሜ ቅዱሳን የተጻፈ መልዕክት ነው።', 'Romans 1:7 — addressed to the saints in Rome.', lang)
    ],
    [
      3,
      'MATCHING',
      tr('የሚከተሉትን የመጽሐፍ ቅዱስ መጻሕፍት ከዋና ርዕሳቸው ጋር አዛምድ።', 'Match each Bible book with its primary theme.', lang),
      tr('ዘፍጥረት = ፍጥረትና የአበው ታሪክ', 'Genesis = Creation & Patriarchs', lang),
      tr('ዘጸአት = ከግብፅ መውጣትና ሕግ', 'Exodus = Deliverance & the Law', lang),
      tr('ዘሌዋውያን = የመስዋዕትና የቅድስና ሥርዓት', 'Leviticus = Sacrifices & Holiness', lang),
      tr('ዘኍልቍ = የምድረ በዳ ጉዞ', 'Numbers = Wilderness Journey', lang),
      '1-A, 2-B, 3-C, 4-D',
      4,
      tr('ለማዛመድ (MATCHING)፦ «ጥያቄ = መልስ» በሚል መልኩ ወይም ምርጫ A ላይ «ሀ»፣ ምርጫ B ላይ «ለ» በ (;) ለይተው ማስገባት ይችላሉ።', 'For MATCHING: enter "Term = Match" pairs across Option A..D, OR list Column A in Option A (;) and Column B in Option B (;) with Key e.g. 1-B, 2-A.', lang)
    ],
    [
      4,
      'SHORT_ANSWER',
      tr('«በጸጋው ድናችኋል» የሚለው ቃል የሚገኘው በየትኛው መልዕክት ውስጥ ነው?', 'Which epistle contains "By grace you have been saved through faith"?', lang),
      '',
      '',
      '',
      '',
      tr('ኤፌሶን; ኤፌሶን 2:8; Ephesians', 'Ephesians; Ephesians 2:8; ኤፌሶን', lang),
      3,
      tr('ብዙ ተቀባይነት ያላቸው መልሶችን በግማሽ ነጥብ (;) መለየት ይቻላል።', 'Multiple accepted answers can be separated with semicolons (;).', lang)
    ]
  ];

  const ws = XLSX.utils.aoa_to_sheet(rows);
  ws['!cols'] = [
    { wch: 10 },
    { wch: 15 },
    { wch: 44 },
    { wch: 24 },
    { wch: 28 },
    { wch: 24 },
    { wch: 24 },
    { wch: 24 },
    { wch: 12 },
    { wch: 38 }
  ];

  const guideRows: unknown[][] = [
    [tr('የኤክሴል ፈተና አዘገጃጀት መመሪያ', 'Excel Exam Import Guide', lang)],
    [],
    [tr('አይነት (Type)', 'Question Type', lang), tr('ትክክለኛ መልስ አጻጻፍ (Answer Key Format)', 'Answer Key Format', lang)],
    ['MCQ', tr('A, B, C, D, E, F (ወይም ሀ, ለ, ሐ, መ) ወይም የምርጫውን ጽሑፍ በሙሉ ይጻፉ።', 'Write A, B, C, D, E, F (or full matching option text).', lang)],
    ['TRUE_FALSE', tr('እውነት / ሐሰት ወይም True / False ብለው ይጻፉ።', 'Write True / False (or እውነት / ሐሰት).', lang)],
    ['MATCHING', tr('ምርጫ A..D ላይ «ጥያቄ = መልስ» ይጻፉ (ወይም ምርጫ A ላይ የ«ሀ» ረድፍ፣ ምርጫ B ላይ የ«ለ» ረድፍ በ ; ለይተው መልሱን 1-B, 2-A ይበሉ)።', 'Put "Term = Match" pairs across Options A..D, OR put Column A in Option A (;) & Column B in Option B (;) with Answer Key "1-B, 2-A".', lang)],
    ['SHORT_ANSWER', tr('ትክክለኛውን ቃል ወይም ብዙ አማራጮችን በ (;) ለይተው ይጻፉ (ለምሳሌ፦ ጸጋ; Grace)።', 'Write exact keyword(s) separated by semicolon (;), e.g. Grace; ጸጋ.', lang)]
  ];
  const wsGuide = XLSX.utils.aoa_to_sheet(guideRows);
  wsGuide['!cols'] = [{ wch: 20 }, { wch: 74 }];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, tr('የፈተና_ጥያቄዎች', 'Exam_Questions', lang));
  XLSX.utils.book_append_sheet(wb, wsGuide, tr('መመሪያ_Guide', 'Guide', lang));
  return wb;
}

export function downloadExamExcelTemplate(course: Course): void {
  const lang = getCurrentLanguage();
  const wb = buildExamExcelTemplateWorkbook(course);
  const safeName = formatCourseTitle(course.name, lang).replace(/[\/\\?%*:|"<>]/g, '_');
  const filename = `${tr('የፈተና_አብነት', 'Exam_Template', lang)}_${safeName}.xlsx`;
  XLSX.writeFile(wb, filename);
}

// =========================================================================
// Minimal Pure-TypeScript Uncompressed OOXML (.docx) Generator
// Uses PKZIP STORED (method 0) + CRC32 so teachers get a real editable .docx
// without extra dependencies, fully compatible with Microsoft Word & mammoth.
// =========================================================================

const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32Bytes(data: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < data.length; i++) {
    crc = CRC32_TABLE[(crc ^ data[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function createStoredZip(entries: Array<{ name: string; data: Uint8Array }>): Uint8Array {
  const encoder = new TextEncoder();
  const localChunks: Uint8Array[] = [];
  const centralChunks: Uint8Array[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBytes = encoder.encode(entry.name);
    const data = entry.data;
    const crc = crc32Bytes(data);

    // Local File Header (30 bytes + name + data)
    const lfh = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(lfh.buffer);
    lv.setUint32(0, 0x04034b50, true); // signature
    lv.setUint16(4, 20, true); // version needed
    lv.setUint16(6, 0x0800, true); // UTF-8 filename flag
    lv.setUint16(8, 0, true); // compression method: 0 (STORED)
    lv.setUint16(10, 0, true);
    lv.setUint16(12, 0x5421, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, data.length, true);
    lv.setUint32(22, data.length, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true);
    lfh.set(nameBytes, 30);

    localChunks.push(lfh, data);

    // Central Directory Header (46 bytes + name)
    const cdh = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(cdh.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true);
    cv.setUint16(10, 0, true);
    cv.setUint16(12, 0, true);
    cv.setUint16(14, 0x5421, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, data.length, true);
    cv.setUint32(24, data.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true);
    cv.setUint16(32, 0, true);
    cv.setUint16(34, 0, true);
    cv.setUint16(36, 0, true);
    cv.setUint32(38, 0, true);
    cv.setUint32(42, offset, true);
    cdh.set(nameBytes, 46);

    centralChunks.push(cdh);
    offset += lfh.length + data.length;
  }

  const centralSize = centralChunks.reduce((sum, c) => sum + c.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, 0, true);

  const totalLen = offset + centralSize + eocd.length;
  const result = new Uint8Array(totalLen);
  let pos = 0;
  for (const chunk of localChunks) {
    result.set(chunk, pos);
    pos += chunk.length;
  }
  for (const chunk of centralChunks) {
    result.set(chunk, pos);
    pos += chunk.length;
  }
  result.set(eocd, pos);
  return result;
}

function escapeXml(str: string): string {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function buildExamWordDocxBytes(course: Course): Uint8Array {
  const lang = getCurrentLanguage();
  const lines = [
    `${tr('ርዕስ', 'Title', lang)}: ${formatCourseTitle(course.name, lang)} — ${tr('ኦንላይን ፈተና', 'Online Exam', lang)}`,
    `${tr('መመሪያ', 'Instructions', lang)}: ${tr('እያንዳንዱን ጥያቄ በጥንቃቄ አንብበው መልስ ይስጡ።', 'Read each question carefully and submit your best answer.', lang)}`,
    `${tr('የፈተና ጊዜ', 'Time Limit', lang)}: 30`,
    '',
    `1. ${tr('የመጽሐፍ ቅዱስ ዋና ማዕከላዊ መልዕክት ምንድን ነው?', 'What is the central message of the Bible?', lang)} (2 pts)`,
    `A. ${tr('ታሪካዊ ትረካ ብቻ', 'Purely historical records', lang)}`,
    `B. ${tr('የእግዚአብሔር የድነት ዕቅድ በክርስቶስ', 'God’s salvation plan in Jesus Christ', lang)}`,
    `C. ${tr('ፍልስፍና', 'Philosophy', lang)}`,
    `D. ${tr('ባህላዊ ወግ', 'Cultural custom', lang)}`,
    `${tr('መልስ', 'Answer', lang)}: B`,
    `${tr('ማብራሪያ', 'Explanation', lang)}: ${tr('መጽሐፍ ቅዱስ ከዘፍጥረት እስከ ራዕይ ስለ ክርስቶስ የድነት ሥራ ይናገራል።', 'Scripture points from Genesis to Revelation to Christ’s redemptive work.', lang)}`,
    '',
    `2. ${tr('ሐዋርያው ጳውሎስ የሮሜን መልዕክት የጻፈው ለክርስቲያኖች ትምህርት ነው።', 'Paul wrote the letter to the Romans for Christian instruction.', lang)} [True/False] (2 pts)`,
    `${tr('መልስ', 'Answer', lang)}: ${tr('እውነት', 'True', lang)}`,
    `${tr('ማብራሪያ', 'Explanation', lang)}: ${tr('ሮሜ 1፡7 — ለሮሜ ቅዱሳን የተጻፈ ነው።', 'Romans 1:7 — written to the saints in Rome.', lang)}`,
    '',
    `3. ${tr('የሚከተሉትን የመጽሐፍ ቅዱስ መጻሕፍት ከዋና ርዕሳቸው ጋር አዛምድ።', 'Match each Bible book with its primary theme.', lang)} [${tr('አዛምድ', 'Matching', lang)}] (4 pts)`,
    `${tr('ሀ:', 'Column A:', lang)}`,
    `1) ${tr('ዘፍጥረት', 'Genesis', lang)}`,
    `2) ${tr('ዘጸአት', 'Exodus', lang)}`,
    `3) ${tr('ዘሌዋውያን', 'Leviticus', lang)}`,
    `${tr('ለ:', 'Column B:', lang)}`,
    `A. ${tr('ከግብፅ መውጣትና ሕግ', 'Deliverance & the Law', lang)}`,
    `B. ${tr('ፍጥረትና የአበው ታሪክ', 'Creation & Patriarchs', lang)}`,
    `C. ${tr('የመስዋዕትና የቅድስና ሥርዓት', 'Sacrifices & Holiness', lang)}`,
    `${tr('መልስ', 'Answer', lang)}: 1-B, 2-A, 3-C`,
    `${tr('ማብራሪያ', 'Explanation', lang)}: ${tr('ዘፍጥረት ስለ ፍጥረት፣ ዘጸአት ስለ መውጣት፣ ዘሌዋውያን ስለ መስዋዕት ይናገራሉ።', 'Genesis covers creation, Exodus deliverance, and Leviticus sacrifices.', lang)}`,
    '',
    `4. ${tr('«በጸጋው በእምነት ድናችኋል» የሚለው ቃል የሚገኘው በየትኛው መጽሐፍ ነው?', 'Which New Testament book teaches "By grace you have been saved through faith"?', lang)} [${tr('አጭር መልስ', 'Short Answer', lang)}] (3 pts)`,
    `${tr('መልስ', 'Answer', lang)}: ${tr('ኤፌሶን; ኤፌሶን 2:8; Ephesians', 'Ephesians; Ephesians 2:8; ኤፌሶን', lang)}`,
    `${tr('ማብራሪያ', 'Explanation', lang)}: ${tr('ብዙ ተቀባይነት ያላቸውን መልሶች በ(;) መለየት ይቻላል።', 'Separate multiple accepted answers with semicolons (;).', lang)}`
  ];

  const paragraphsXml = lines
    .map(
      (line) =>
        `<w:p><w:r><w:t xml:space="preserve">${escapeXml(line)}</w:t></w:r></w:p>`
    )
    .join('');

  const contentTypesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
</Types>`;

  const relsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`;

  const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
    ${paragraphsXml}
    <w:sectPr><w:pgSz w:w="12240" w:h="15840"/></w:sectPr>
  </w:body>
</w:document>`;

  const enc = new TextEncoder();
  return createStoredZip([
    { name: '[Content_Types].xml', data: enc.encode(contentTypesXml) },
    { name: '_rels/.rels', data: enc.encode(relsXml) },
    { name: 'word/document.xml', data: enc.encode(documentXml) }
  ]);
}

export function downloadExamWordTemplate(course: Course): void {
  const lang = getCurrentLanguage();
  const bytes = buildExamWordDocxBytes(course);
  const blob = new Blob([bytes.buffer as ArrayBuffer], {
    type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const safeName = formatCourseTitle(course.name, lang).replace(/[\/\\?%*:|"<>]/g, '_');
  a.href = url;
  a.download = `${tr('የፈተና_አብነት', 'Exam_Template', lang)}_${safeName} (${formatProgram(course.program, lang)}).docx`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
