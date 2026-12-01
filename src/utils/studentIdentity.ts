import type { ProgramType, Student } from '../types.ts';

/**
 * Strips any program prefix ('dep', 'deg', 'dip', with optional '_' or '-')
 * from a student ID or UID to return the underlying core numeric/code part.
 * Example: 'dep201801' -> '201801', 'deg_201901' -> '201901'.
 */
export function stripProgramPrefixFromId(rawId: string | undefined): string {
  if (!rawId) return '';
  return rawId.trim().replace(/^(dep|deg|dip)[_\-\s]*/i, '');
}

/**
 * Formats an official Student ID so Diploma IDs begin with 'dep'
 * and Degree IDs begin with 'deg' (e.g., 'dep201801', 'deg201901').
 */
export function formatProgramPrefixedStudentId(rawId: string | undefined, program: ProgramType): string {
  const core = stripProgramPrefixFromId(rawId);
  if (!core) return '';
  const prefix = program === 'Degree' ? 'deg' : 'dep';
  return `${prefix}${core}`;
}

/**
 * Builds a canonical Student UID ('dip_<core>' or 'deg_<core>') without duplicating prefixes.
 */
export function buildCanonicalStudentUid(rawId: string, program: ProgramType): string {
  const core = stripProgramPrefixFromId(rawId) || rawId.trim();
  const uidPrefix = program === 'Degree' ? 'deg' : 'dip';
  return `${uidPrefix}_${core}`;
}

/**
 * Normalizes Ethiopic/Amharic homophones and variant spellings so student first-name
 * matching works reliably regardless of Fidel variant (ሀ/ሐ/ኀ, ሰ/ሠ, አ/ዐ, ጸ/ፀ, ዉ/ው).
 */
export function normalizeAmharicForComparison(text: string): string {
  if (!text) return '';
  const replacements: Array<[RegExp, string]> = [
    [/[ሐኀኻ]/g, 'ሀ'],
    [/[ሑኁኹ]/g, 'ሁ'],
    [/[ሒኂኺ]/g, 'ሂ'],
    [/[ሓኃኻሃ]/g, 'ሀ'],
    [/[ሔኄኼ]/g, 'ሄ'],
    [/[ሕኅኽ]/g, 'ህ'],
    [/[ሖኆኾ]/g, 'ሆ'],
    [/ሠ/g, 'ሰ'],
    [/ሡ/g, 'ሱ'],
    [/ሢ/g, 'ሲ'],
    [/ሣ/g, 'ሳ'],
    [/ሤ/g, 'ሴ'],
    [/ሥ/g, 'ስ'],
    [/ሦ/g, 'ሶ'],
    [/ዐ/g, 'አ'],
    [/ዑ/g, 'ኡ'],
    [/ዒ/g, 'ኢ'],
    [/ዓ/g, 'አ'],
    [/ኣ/g, 'አ'],
    [/ዔ/g, 'ኤ'],
    [/ዕ/g, 'እ'],
    [/ዖ/g, 'ኦ'],
    [/ፀ/g, 'ጸ'],
    [/ፁ/g, 'ጹ'],
    [/ፂ/g, 'ጺ'],
    [/ፃ/g, 'ጻ'],
    [/ፄ/g, 'ጼ'],
    [/ፅ/g, 'ጽ'],
    [/ፆ/g, 'ጾ'],
    [/ዉ/g, 'ው']
  ];

  let out = text.trim();
  for (const [pattern, target] of replacements) {
    out = out.replace(pattern, target);
  }
  return out.replace(/[.,/#!$%^&*;:{}=\-_`~()'"?\u1361-\u1368]+/g, ' ').replace(/\s+/g, ' ').trim();
}

// Complete Ethiopic syllable -> Latin transliteration table for custom/extra students
const ETHIOPIC_CONSONANTS: Array<{ base: number; lat: string }> = [
  { base: 0x1200, lat: 'h' },  // ሀ
  { base: 0x1208, lat: 'l' },  // ለ
  { base: 0x1210, lat: 'h' },  // ሐ
  { base: 0x1218, lat: 'm' },  // መ
  { base: 0x1220, lat: 's' },  // ሠ
  { base: 0x1228, lat: 'r' },  // ረ
  { base: 0x1230, lat: 's' },  // ሰ
  { base: 0x1238, lat: 'sh' }, // ሸ
  { base: 0x1240, lat: 'k' },  // ቀ
  { base: 0x1250, lat: 'k' },  // ቐ
  { base: 0x1260, lat: 'b' },  // በ
  { base: 0x1268, lat: 'v' },  // ቨ
  { base: 0x1270, lat: 't' },  // ተ
  { base: 0x1278, lat: 'ch' }, // ቸ
  { base: 0x1280, lat: 'h' },  // ኀ
  { base: 0x1290, lat: 'n' },  // ነ
  { base: 0x1298, lat: 'gn' }, // ኘ
  { base: 0x12a0, lat: '' },   // አ
  { base: 0x12a8, lat: 'k' },  // ከ
  { base: 0x12b8, lat: 'h' },  // ኸ
  { base: 0x12c8, lat: 'w' },  // ወ
  { base: 0x12d0, lat: '' },   // ዐ
  { base: 0x12d8, lat: 'z' },  // ዘ
  { base: 0x12e0, lat: 'zh' }, // ዠ
  { base: 0x12e8, lat: 'y' },  // የ
  { base: 0x12f0, lat: 'd' },  // ደ
  { base: 0x1300, lat: 'j' },  // ጀ
  { base: 0x1308, lat: 'g' },  // ገ
  { base: 0x1320, lat: 't' },  // ጠ
  { base: 0x1328, lat: 'ch' }, // ጨ
  { base: 0x1330, lat: 'p' },  // ጰ
  { base: 0x1338, lat: 'ts' }, // ጸ
  { base: 0x1340, lat: 'ts' }, // ፀ
  { base: 0x1348, lat: 'f' },  // ፈ
  { base: 0x1350, lat: 'p' }   // ፐ
];

const ETHIOPIC_VOWELS = ['e', 'u', 'i', 'a', 'e', '', 'o', 'wa'];

const SPECIAL_LABIOVELARS: Record<number, string> = {
  0x1248: 'kwa', 0x124a: 'kwi', 0x124b: 'kwa', 0x124c: 'kwe', 0x124d: 'kw',
  0x1288: 'hwa', 0x128a: 'hwi', 0x128b: 'hwa', 0x128c: 'hwe', 0x128d: 'hw',
  0x12b0: 'kwa', 0x12b2: 'kwi', 0x12b3: 'kwa', 0x12b4: 'kwe', 0x12b5: 'kw',
  0x1310: 'gwa', 0x1312: 'gwi', 0x1313: 'gwa', 0x1314: 'gwe', 0x1315: 'gw'
};

function transliterateEthiopicWord(word: string): string {
  const clean = word.trim();
  if (!clean) return '';
  if (/^[a-z0-9\-']+$/i.test(clean)) {
    return clean.charAt(0).toUpperCase() + clean.slice(1);
  }

  let result = '';
  for (let i = 0; i < clean.length; i++) {
    const code = clean.charCodeAt(i);
    if (SPECIAL_LABIOVELARS[code]) {
      result += SPECIAL_LABIOVELARS[code];
      continue;
    }
    let matched = false;
    for (let cIdx = 0; cIdx < ETHIOPIC_CONSONANTS.length; cIdx++) {
      const { base, lat } = ETHIOPIC_CONSONANTS[cIdx];
      if (code >= base && code <= base + 7) {
        const order = code - base;
        let vowel = ETHIOPIC_VOWELS[order] ?? '';
        // Leading glottal አ/ዐ orders: አ -> A, ኡ -> U, ኢ -> I, ኣ -> A, ኤ -> E, እ -> I/E, ኦ -> O
        if (lat === '' && (order === 0 || order === 3)) vowel = 'a';
        if (lat === '' && order === 5) vowel = i === 0 ? 'i' : '';
        // ሀ/ሐ/ኀ 1st order at word start or standalone often reads as Ha
        if ((base === 0x1200 || base === 0x1210 || base === 0x1280) && order === 0 && i === 0) {
          vowel = 'a';
        }
        // Sixth order at start before another 6th order needs epenthetic 'i'
        if (order === 5 && i === 0 && clean.length > 1 && lat !== '') {
          const nextCode = clean.charCodeAt(i + 1);
          const nextOrder = nextCode >= 0x1200 && nextCode <= 0x1357 ? (nextCode - 0x1200) % 8 : -1;
          if (nextOrder === 5) {
            vowel = 'i';
          }
        }
        result += `${lat}${vowel}`;
        matched = true;
        break;
      }
    }
    if (!matched && /[a-z0-9]/i.test(clean[i])) {
      result += clean[i];
    }
  }

  if (!result) return clean;
  return result.charAt(0).toUpperCase() + result.slice(1);
}

/**
 * Transliterates an Amharic student full name into readable English/Latin form.
 * Used as a fallback for custom/newly added students when nameEn is not explicitly specified.
 */
export function transliterateAmharicNameToEnglish(amharicName: string | undefined): string {
  if (!amharicName) return '';
  const trimmed = amharicName.trim();
  if (!trimmed) return '';
  // If already predominantly ASCII Latin, title-case cleanly
  if (/^[a-zA-Z\s.\-']+$/.test(trimmed)) {
    return trimmed
      .split(/\s+/)
      .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
      .join(' ');
  }
  return trimmed
    .split(/\s+/)
    .map(transliterateEthiopicWord)
    .filter(Boolean)
    .join(' ');
}

const KNOWN_FIRST_NAME_EQUIVALENTS: string[][] = [
  ['asrat', 'asirat', 'aserat'],
  ['amanuel', 'emmanuel', 'imanuel', 'emanuel'],
  ['sintayehu', 'sntayehu', 'sentayehu', 'sintayew'],
  ['tirunesh', 'trunesh', 'terunesh'],
  ['kefyalew', 'kefiyalew', 'kifyalew', 'kefyalewu'],
  ['markos', 'marqos', 'marcos', 'markus'],
  ['teklayu', 'tekilayu', 'teklay'],
  ['muluken', 'muluqen'],
  ['deneke', 'deneqe'],
  ['lidiya', 'lidia', 'lydia', 'lidya'],
  ['mohammed', 'muhammed', 'mohamed', 'muhamed', 'mehamed', 'mehammed', 'mahamed'],
  ['meskerem', 'mesqerem'],
  ['mebrat', 'mebirat'],
  ['matewos', 'mathewos', 'matthew', 'mateos', 'matiwos', 'matios'],
  ['magegn', 'magen', 'magenge'],
  ['misrak', 'misiraq', 'mesrak'],
  ['serawit', 'serawet'],
  ['sinknesh', 'sinkinesh', 'snknesh', 'senknesh'],
  ['bethel', 'betel'],
  ['bezaneh', 'bezane'],
  ['biniyam', 'binyam', 'benjamin', 'biniam'],
  ['terefech', 'terefeche'],
  ['temesgen', 'temesigen'],
  ['chernet', 'chirnet', 'cherinet'],
  ['almaz', 'almas'],
  ['amenech', 'amenech'],
  ['abera', 'aberra'],
  ['abebayehu', 'abebayew', 'abebayhu'],
  ['abraham', 'abreham', 'ibrahim'],
  ['zelalem', 'zelalem'],
  ['aberash', 'aberash'],
  ['bedilu', 'bedlu', 'bedelu'],
  ['wedajo', 'wedajow', 'wodajo'],
  ['hizkiel', 'hizkel', 'hizkiyel', 'hizkial', 'ezekiel', 'izkiel', 'hezekiel'],
  ['meseret', 'mesret'],
  ['mengistu', 'mengestu'],
  ['matusala', 'methuselah', 'matusela'],
  ['minota', 'menota'],
  ['mihret', 'mehret', 'miheret'],
  ['samuel', 'samiel', 'samwel'],
  ['samson', 'simson'],
  ['sherifo', 'sheriffo'],
  ['bereket', 'bereqet'],
  ['bergene', 'bergena'],
  ['tamirat', 'tamrat', 'tamerat'],
  ['haileye', 'hayleye', 'hailye', 'haylye', 'hailey'],
  ['alemu', 'alemuu'],
  ['asegedech', 'asegedch', 'assegedech'],
  ['ashebir', 'ashebr', 'ashbir'],
  ['abebech', 'abebeche'],
  ['aynalem', 'ayinalem', 'ainalem'],
  ['andualem', 'anduwalem', 'andwalem'],
  ['andinet', 'andnet'],
  ['akena', 'aqena'],
  ['itenesh', 'etenesh', 'iteneshe'],
  ['desta', 'dista'],
  ['chukalo', 'chuqalo'],
  ['petros', 'phetros', 'peter', 'pietros'],
  ['fekade', 'feqade', 'fikade'],
  ['abel', 'abiel'],
  ['tikiklwa', 'tikikilwa', 'tkklwa', 'tikiklua'],
  ['labena', 'labenna', 'labina'],
  ['mehandis', 'mehandes', 'mohandis', 'mahandis']
];

const CANONICAL_ENGLISH_FIRST_NAME = new Map<string, string>();
for (const group of KNOWN_FIRST_NAME_EQUIVALENTS) {
  const canonical = group[0];
  for (const variant of group) {
    CANONICAL_ENGLISH_FIRST_NAME.set(variant, canonical);
  }
}

export function normalizeEnglishNamePhonetic(input: string): string {
  const clean = input.trim().toLowerCase().replace(/[^a-z]/g, '');
  if (!clean) return '';
  if (CANONICAL_ENGLISH_FIRST_NAME.has(clean)) {
    return CANONICAL_ENGLISH_FIRST_NAME.get(clean)!;
  }
  return clean
    .replace(/ph/g, 'f')
    .replace(/sh/g, 'S')
    .replace(/ch/g, 'C')
    .replace(/ts/g, 'T')
    .replace(/gn/g, 'N')
    .replace(/qu/g, 'k')
    .replace(/q/g, 'k')
    .replace(/c(?=[eiy])/g, 's')
    .replace(/c/g, 'k')
    .replace(/([a-zA-Z])\1+/g, '$1')
    .replace(/iya/g, 'ia')
    .replace(/iy/g, 'i')
    .replace(/ey/g, 'i')
    .replace(/ee/g, 'i')
    .replace(/oo/g, 'u')
    .replace(/ou/g, 'u')
    .replace(/y/g, 'i')
    .toLowerCase();
}

function smallLevenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (Math.abs(a.length - b.length) > 2) return 99;
  const dp: number[] = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const temp = dp[j];
      if (a[i - 1] === b[j - 1]) {
        dp[j] = prev;
      } else {
        dp[j] = Math.min(prev, dp[j], dp[j - 1]) + 1;
      }
      prev = temp;
    }
  }
  return dp[b.length];
}

function getEnglishFirstWordCandidates(student: Pick<Student, 'name' | 'nameEn'>): string[] {
  const candidates: string[] = [];
  if (student.nameEn) {
    const first = student.nameEn.trim().split(/\s+/)[0];
    if (first) candidates.push(first);
  }
  const transliterated = transliterateAmharicNameToEnglish(student.name);
  const firstTrans = transliterated.trim().split(/\s+/)[0];
  if (firstTrans && !candidates.some((c) => c.toLowerCase() === firstTrans.toLowerCase())) {
    candidates.push(firstTrans);
  }
  return candidates;
}

/**
 * Checks whether an entered first name (or full name) in Amharic OR English
 * matches a student's first name (with phonetic/transliteration tolerance).
 */
export function doesFirstNameMatchStudent(
  enteredText: string,
  student: Pick<Student, 'name' | 'nameEn'>
): boolean {
  const raw = enteredText.trim();
  if (!raw) return false;

  const isLatinInput = /^[a-zA-Z\s.\-']+$/.test(raw);
  const inputFirstWord = raw.split(/\s+/)[0]?.replace(/[.,'"!?]+/g, '') || '';
  if (!inputFirstWord || inputFirstWord.length < 2) return false;

  // 1. Amharic comparison
  if (!isLatinInput) {
    const normInput = normalizeAmharicForComparison(inputFirstWord);
    const normStudentFirst = normalizeAmharicForComparison(student.name.trim().split(/\s+/)[0] || '');
    if (normInput && normStudentFirst) {
      if (normInput === normStudentFirst) return true;
      // Also allow full-name match if student typed both first and father's name
      const normFullInput = normalizeAmharicForComparison(raw);
      const normFullStudent = normalizeAmharicForComparison(student.name);
      if (normFullInput === normFullStudent) return true;
      // Allow 1-character Ethiopic vowel/fidel slip when length >= 4
      if (normInput.length >= 4 && normStudentFirst.length >= 4 && smallLevenshtein(normInput, normStudentFirst) <= 1) {
        return true;
      }
    }
    return false;
  }

  // 2. English comparison (exact, canonical alias, phonetic skeleton, or 1-edit tolerance)
  const cleanIn = inputFirstWord.toLowerCase();
  const inCanon = CANONICAL_ENGLISH_FIRST_NAME.get(cleanIn) || cleanIn;
  const inPhonetic = normalizeEnglishNamePhonetic(inputFirstWord);

  const enCandidates = getEnglishFirstWordCandidates(student);
  for (const cand of enCandidates) {
    const cleanCand = cand.toLowerCase().replace(/[^a-z]/g, '');
    if (!cleanCand) continue;
    const candCanon = CANONICAL_ENGLISH_FIRST_NAME.get(cleanCand) || cleanCand;
    if (cleanIn === cleanCand || inCanon === candCanon) return true;

    const candPhonetic = normalizeEnglishNamePhonetic(cleanCand);
    if (inPhonetic && candPhonetic && inPhonetic === candPhonetic) return true;

    // Conservative 1-edit phonetic tolerance for non-trivial names
    if (
      inPhonetic.length >= 4 &&
      candPhonetic.length >= 4 &&
      inPhonetic[0] === candPhonetic[0] &&
      smallLevenshtein(inPhonetic, candPhonetic) <= 1
    ) {
      return true;
    }
  }

  return false;
}

/**
 * Checks if a user input matches the student's full name (used only if two candidates
 * share an identical bare numeric ID AND identical first name).
 */
export function doesFullNameMatchStudent(
  enteredText: string,
  student: Pick<Student, 'name' | 'nameEn'>
): boolean {
  const raw = enteredText.trim();
  if (!raw) return false;
  const words = raw.split(/\s+/).filter(Boolean);
  if (words.length < 2) return false;

  const isLatinInput = /^[a-zA-Z\s.\-']+$/.test(raw);
  if (!isLatinInput) {
    const normInput = normalizeAmharicForComparison(raw);
    const normStudent = normalizeAmharicForComparison(student.name);
    return normInput === normStudent || normStudent.startsWith(normInput);
  }

  const enFull = (student.nameEn || transliterateAmharicNameToEnglish(student.name)).trim().toLowerCase();
  const enWords = enFull.split(/\s+/).filter(Boolean);
  if (enWords.length < 2) return false;
  return words.every((w, idx) => {
    const target = enWords[idx];
    if (!target) return false;
    return normalizeEnglishNamePhonetic(w) === normalizeEnglishNamePhonetic(target);
  });
}

/**
 * Ensures any Student record loaded from preloaded data, localStorage, or Firestore
 * has the program-prefixed official ID ('dep...' / 'deg...') and an English name ('nameEn').
 */
export function normalizeStudentIdentityRecord(
  student: Student,
  preloadedLookup?: Map<string, Student>
): Student {
  const preloaded = preloadedLookup?.get(student.uid);
  const normalizedId = formatProgramPrefixedStudentId(student.id || preloaded?.id || student.uid, student.program);
  const resolvedNameEn =
    (student.nameEn && student.nameEn.trim()) ||
    preloaded?.nameEn ||
    transliterateAmharicNameToEnglish(student.name);

  if (student.id === normalizedId && student.nameEn === resolvedNameEn) {
    return student;
  }

  return {
    ...student,
    id: normalizedId || student.id,
    nameEn: resolvedNameEn || undefined
  };
}
