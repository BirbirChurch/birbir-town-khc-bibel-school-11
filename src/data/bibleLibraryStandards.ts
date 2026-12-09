import {
  LibraryBook,
  LibraryBookCondition,
  LibraryBookFormat,
  LibraryBookLanguage,
  LibraryBookStatus,
  LibraryCategoryId
} from '../types.ts';

export interface BibleLibraryCategoryMeta {
  id: LibraryCategoryId;
  nameAm: string;
  nameEn: string;
  deweyRange: string;
  deweyDefault: string;
  lcRange: string;
  lcDefault: string;
  shelfDefault: string;
  descriptionAm: string;
  descriptionEn: string;
}

export const BIBLE_LIBRARY_CATEGORIES: BibleLibraryCategoryMeta[] = [
  {
    id: 'BIBLICAL_TEXTS',
    nameAm: 'መጽሐፍ ቅዱስና ትርጉሞች',
    nameEn: 'Bibles & Biblical Texts',
    deweyRange: '220.4 – 220.5',
    deweyDefault: '220.5',
    lcRange: 'BS1 – BS399',
    lcDefault: 'BS315',
    shelfDefault: 'Shelf A-1',
    descriptionAm: 'በአማርኛ፣ በግዕዝ፣ በእንግሊዝኛና በመጀመሪያዎቹ ቋንቋዎች የተዘጋጁ የመጽሐፍ ቅዱስ እትሞች',
    descriptionEn: 'Scripture editions and translations in Amharic, Ge’ez, English, and critical texts'
  },
  {
    id: 'OLD_TESTAMENT',
    nameAm: 'የብሉይ ኪዳን ጥናት',
    nameEn: 'Old Testament Studies',
    deweyRange: '221 – 224',
    deweyDefault: '221.6',
    lcRange: 'BS701 – BS1830',
    lcDefault: 'BS1140',
    shelfDefault: 'Shelf A-2',
    descriptionAm: 'ኦሪት፣ ታሪካዊ መጻሕፍት፣ የጥበብ መጻሕፍት እና የነቢያት ትንቢት ጥናቶች',
    descriptionEn: 'Pentateuch, Historical Books, Wisdom Literature, and Old Testament Prophets'
  },
  {
    id: 'NEW_TESTAMENT',
    nameAm: 'የአዲስ ኪዳን ጥናት',
    nameEn: 'New Testament Studies',
    deweyRange: '225 – 228',
    deweyDefault: '225.6',
    lcRange: 'BS1901 – BS2970',
    lcDefault: 'BS2330',
    shelfDefault: 'Shelf A-3',
    descriptionAm: 'ወንጌላት፣ የሐዋርያት ሥራ፣ የጳውሎስና አጠቃላይ መልእክቶች፣ ራእይ',
    descriptionEn: 'Gospels, Acts, Pauline & General Epistles, and Revelation studies'
  },
  {
    id: 'HERMENEUTICS',
    nameAm: 'የመጽሐፍ ቅዱስ አፈታት (Hermeneutics)',
    nameEn: 'Hermeneutics & Biblical Exegesis',
    deweyRange: '220.6',
    deweyDefault: '220.6',
    lcRange: 'BS476 – BS534',
    lcDefault: 'BS476',
    shelfDefault: 'Shelf B-1',
    descriptionAm: 'መጽሐፍ ቅዱስን በትክክለኛ የሥነ-አፈታት ዘዴ የማጥናትና የመተርጎም መርሆዎች',
    descriptionEn: 'Principles and methods of sound biblical interpretation and exegesis'
  },
  {
    id: 'COMMENTARIES_REFERENCE',
    nameAm: 'ማብራሪያዎችና መዝገበ ቃላት (Reference)',
    nameEn: 'Commentaries, Concordances & Dictionaries',
    deweyRange: '220.3 – 220.7',
    deweyDefault: '220.7',
    lcRange: 'BS440 – BS491',
    lcDefault: 'BS491',
    shelfDefault: 'Ref Rack R-1',
    descriptionAm: 'የመጽሐፍ ቅዱስ ማብራሪያዎች፣ መዝገበ ቃላት፣ ኮንኮርዳንስና አትላሶች (ለውስጥ ንባብ)',
    descriptionEn: 'Bible commentaries, theological dictionaries, encyclopedias, and atlases'
  },
  {
    id: 'SYSTEMATIC_THEOLOGY',
    nameAm: 'ስልታዊና መጽሐፍ ቅዱሳዊ ነገረ መለኮት',
    nameEn: 'Systematic & Biblical Theology',
    deweyRange: '230 – 238',
    deweyDefault: '230',
    lcRange: 'BT19 – BT1040',
    lcDefault: 'BT75',
    shelfDefault: 'Shelf B-2',
    descriptionAm: 'ሥነ-መለኮት፣ ክርስቶሎጂ፣ ሶተሪዮሎጂ፣ ፕኒውማቶሎጂ እና ኢስካቶሎጂ',
    descriptionEn: 'Doctrine of God, Christology, Soteriology, Pneumatology, Ecclesiology & Eschatology'
  },
  {
    id: 'BIBLICAL_LANGUAGES',
    nameAm: 'የመጽሐፍ ቅዱስ ቋንቋዎች (ግሪክ፣ ዕብራይስጥ፣ ግዕዝ)',
    nameEn: 'Biblical Languages (Greek, Hebrew, Ge’ez)',
    deweyRange: '487 / 492',
    deweyDefault: '487.4',
    lcRange: 'PA800 – PJ4567',
    lcDefault: 'PA817',
    shelfDefault: 'Shelf C-1',
    descriptionAm: 'ኮይኔ ግሪክ፣ የብሉይ ኪዳን ዕብራይስጥ፣ ግዕዝ ሰዋስውና መዝገበ ቃላት',
    descriptionEn: 'Koine Greek, Biblical Hebrew, Ge’ez grammars, and lexicons'
  },
  {
    id: 'CHURCH_HISTORY',
    nameAm: 'የቤተ ክርስቲያን ታሪክ',
    nameEn: 'Church History & Ethiopian Christianity',
    deweyRange: '270 – 279',
    deweyDefault: '270',
    lcRange: 'BR140 – BR1500',
    lcDefault: 'BR145',
    shelfDefault: 'Shelf C-2',
    descriptionAm: 'የጥንት ቤተ ክርስቲያን፣ የተሃድሶ ታሪክ እና የኢትዮጵያ ወንጌላዊት ቤተ ክርስቲያን ታሪክ',
    descriptionEn: 'Early church, Reformation, global missions history, and Ethiopian evangelical history'
  },
  {
    id: 'PASTORAL_HOMILETICS',
    nameAm: 'የእረኝነት አገልግሎትና ስብከት (Homiletics)',
    nameEn: 'Pastoral Ministry, Homiletics & Counseling',
    deweyRange: '250 – 254',
    deweyDefault: '251',
    lcRange: 'BV4000 – BV4470',
    lcDefault: 'BV4211',
    shelfDefault: 'Shelf D-1',
    descriptionAm: 'የስብከት ጥበብ፣ የመጋቢነት አገልግሎት፣ ምክር እና የቤተ ክርስቲያን አስተዳደር',
    descriptionEn: 'Biblical preaching, pastoral care, Christian counseling, and liturgy'
  },
  {
    id: 'MISSIONS_EVANGELISM',
    nameAm: 'ወንጌል ስርጭትና ሚሲዮን (Missions)',
    nameEn: 'Missions, Evangelism & Church Planting',
    deweyRange: '266 – 269',
    deweyDefault: '266',
    lcRange: 'BV2000 – BV3799',
    lcDefault: 'BV2061',
    shelfDefault: 'Shelf D-2',
    descriptionAm: 'የወንጌል ተልዕኮ፣ ባህል-ተሻጋሪ ሚሲዮን፣ ቤተ ክርስቲያን ተከላና ደቀ መዝሙርነት',
    descriptionEn: 'Missiology, cross-cultural evangelism, church planting, and discipleship'
  },
  {
    id: 'CHRISTIAN_ED_LEADERSHIP',
    nameAm: 'ክርስቲያናዊ ትምህርትና አመራር',
    nameEn: 'Christian Education & Spiritual Leadership',
    deweyRange: '262 / 268',
    deweyDefault: '268',
    lcRange: 'BV1460 – BV1615',
    lcDefault: 'BV1471',
    shelfDefault: 'Shelf E-1',
    descriptionAm: 'የማስተማር ዘዴ፣ የሕፃናትና ወጣቶች አገልግሎት፣ የቤተ ክርስቲያን አመራር',
    descriptionEn: 'Teaching methodology, children/youth ministry, and servant leadership'
  },
  {
    id: 'APOLOGETICS_ETHICS',
    nameAm: 'አፖሎጀቲክስና ክርስቲያናዊ ሥነ-ምግባር',
    nameEn: 'Apologetics, Worldviews & Christian Ethics',
    deweyRange: '239 / 241',
    deweyDefault: '239',
    lcRange: 'BT1100 / BJ1251',
    lcDefault: 'BT1103',
    shelfDefault: 'Shelf E-2',
    descriptionAm: 'የእምነት መከላከያ (Apologetics)፣ ንጽጽር ሃይማኖት እና ክርስቲያናዊ ሥነ-ምግባር',
    descriptionEn: 'Christian apologetics, comparative religions, and biblical ethics'
  },
  {
    id: 'DEVOTIONAL_GENERAL',
    nameAm: 'መንፈሳዊ ሕይወት፣ የሕይወት ታሪክና ጠቅላላ',
    nameEn: 'Spiritual Formation, Biography & Research',
    deweyRange: '242 – 248',
    deweyDefault: '248.4',
    lcRange: 'BV4501 – BV5099',
    lcDefault: 'BV4501',
    shelfDefault: 'Shelf F-1',
    descriptionAm: 'ጸሎት፣ መንፈሳዊ ዕድገት፣ የአገልጋዮች ታሪክ እና የምርምር ዘዴ መጻሕፍት',
    descriptionEn: 'Prayer, spiritual formation, Christian biographies, and research writing'
  }
];

export const BIBLE_CATEGORY_MAP: Record<LibraryCategoryId, BibleLibraryCategoryMeta> =
  BIBLE_LIBRARY_CATEGORIES.reduce((acc, item) => {
    acc[item.id] = item;
    return acc;
  }, {} as Record<LibraryCategoryId, BibleLibraryCategoryMeta>);

export const LIBRARY_LANGUAGE_LABELS: Record<LibraryBookLanguage, { am: string; en: string }> = {
  am: { am: 'አማርኛ', en: 'Amharic' },
  en: { am: 'እንግሊዝኛ', en: 'English' },
  gz: { am: 'ግዕዝ', en: 'Ge’ez' },
  el: { am: 'ግሪክ (Koine)', en: 'Biblical Greek' },
  he: { am: 'ዕብራይስጥ', en: 'Biblical Hebrew' },
  multi: { am: 'ብዙ ቋንቋ (Bilingual/Parallel)', en: 'Multilingual / Parallel' }
};

export const LIBRARY_FORMAT_LABELS: Record<LibraryBookFormat, { am: string; en: string }> = {
  HARDCOVER: { am: 'ጠንካራ ሽፋን (Hardcover)', en: 'Hardcover Print' },
  PAPERBACK: { am: 'ለስላሳ ሽፋን (Paperback)', en: 'Paperback Print' },
  REFERENCE_ONLY: { am: 'የውስጥ ንባብ ብቻ (Reference Only)', en: 'Reference Only (In-Library)' },
  DIGITAL_PDF: { am: 'ዲጂታል ፒዲኤፍ / ኢ-መጽሐፍ (Digital)', en: 'Digital PDF / E-Book' },
  AUDIO: { am: 'የድምፅ መጽሐፍ (Audio)', en: 'Audio Resource' }
};

export const LIBRARY_CONDITION_LABELS: Record<LibraryBookCondition, { am: string; en: string }> = {
  NEW: { am: 'አዲስ', en: 'New' },
  GOOD: { am: 'ጥሩ ሁኔታ', en: 'Good' },
  FAIR: { am: 'መካከለኛ', en: 'Fair' },
  NEEDS_REPAIR: { am: 'ጥገና የሚፈልግ', en: 'Needs Repair' }
};

export const LIBRARY_STATUS_LABELS: Record<LibraryBookStatus, { am: string; en: string }> = {
  AVAILABLE: { am: 'ይገኛል / ለውሰት ክፍት', en: 'Available' },
  CHECKED_OUT: { am: 'ሁሉም ተውሷል', en: 'All Copies Checked Out' },
  REFERENCE_ONLY: { am: 'ለውስጥ ንባብ ብቻ', en: 'Reference Only' },
  RESERVED: { am: 'ለኮርስ የተያዘ (Reserved)', en: 'Course Reserve' },
  ARCHIVED: { am: 'ማህደር (Archived)', en: 'Archived' }
};

export function getLibraryCategoryMeta(category: LibraryCategoryId): BibleLibraryCategoryMeta {
  return BIBLE_CATEGORY_MAP[category] || BIBLE_LIBRARY_CATEGORIES[0];
}

export function generateCutterAuthorCode(author: string): string {
  const clean = String(author || '')
    .trim()
    .replace(/^(Dr\.|Rev\.|Pr\.|Pastor|መ\/ር|ፓ\/ር|ዶ\/ር)\s+/i, '')
    .trim();
  if (!clean) return 'WES';
  const ascii = clean.replace(/[^a-zA-Z]/g, '').toUpperCase();
  if (ascii.length >= 3) {
    return ascii.slice(0, 3);
  }
  // Transliterate common Amharic consonant initials or fallback numeric hash
  let hash = 0;
  for (let i = 0; i < clean.length; i++) {
    hash = (hash * 31 + clean.charCodeAt(i)) % 900;
  }
  return `A${String(hash + 100)}`;
}

export function suggestLibraryCallNumber(
  category: LibraryCategoryId,
  author: string,
  publicationYear?: string
): { callNumber: string; deweyCode: string; lcClass: string; shelfLocation: string } {
  const meta = getLibraryCategoryMeta(category);
  const cutter = generateCutterAuthorCode(author);
  const yr = publicationYear ? ` ${String(publicationYear).trim().slice(0, 4)}` : '';
  return {
    deweyCode: meta.deweyDefault,
    lcClass: meta.lcDefault,
    shelfLocation: meta.shelfDefault,
    callNumber: `${meta.deweyDefault} / ${meta.lcDefault} .${cutter}${yr}`
  };
}

export function getNextLibraryAccessionNo(existingBooks: LibraryBook[], prefix = 'WES-LIB'): string {
  let maxNum = 0;
  for (const b of existingBooks) {
    const m = String(b.accessionNo || '').match(/(\d+)\s*$/);
    if (m) {
      const n = parseInt(m[1], 10);
      if (Number.isFinite(n) && n > maxNum) maxNum = n;
    }
  }
  return `${prefix}-${String(maxNum + 1).padStart(4, '0')}`;
}

export function buildStandardBibleSchoolSeedBooks(addedBy = 'Library Standards'): LibraryBook[] {
  const now = Date.now();
  const iso = new Date(now).toISOString();
  const today = iso.slice(0, 10);

  const rawItems: Array<{
    id: string;
    accessionNo: string;
    category: LibraryCategoryId;
    title: string;
    titleEn: string;
    author: string;
    publisher: string;
    publicationYear: string;
    edition?: string;
    isbn?: string;
    language: LibraryBookLanguage;
    pages: number;
    format: LibraryBookFormat;
    totalCopies: number;
    courseTags?: string;
    subjects: string[];
    description: string;
    deweyCode?: string;
    lcClass?: string;
    shelfLocation?: string;
  }> = [
    {
      id: 'lib_seed_001',
      accessionNo: 'WES-LIB-0001',
      category: 'BIBLICAL_TEXTS',
      title: 'መጽሐፍ ቅዱስ — አዲሱ መደበኛ ትርጉም (Amharic Standard Version)',
      titleEn: 'The Holy Bible (Amharic Standard Version)',
      author: 'Bible Society of Ethiopia',
      publisher: 'የኢትዮጵያ መጽሐፍ ቅዱስ ማኅበር',
      publicationYear: '2001',
      language: 'am',
      pages: 1480,
      format: 'HARDCOVER',
      totalCopies: 15,
      courseTags: 'BS101, BS102, BS106',
      subjects: ['Holy Bible', 'Amharic Scripture', 'Core Text'],
      description: 'ለሁሉም የብሉይና የአዲስ ኪዳን ኮርሶች መሠረታዊ መማሪያ የሚያገለግል የአማርኛ መጽሐፍ ቅዱስ።'
    },
    {
      id: 'lib_seed_002',
      accessionNo: 'WES-LIB-0002',
      category: 'HERMENEUTICS',
      title: 'How to Read the Bible for All Its Worth',
      titleEn: 'How to Read the Bible for All Its Worth',
      author: 'Gordon D. Fee & Douglas Stuart',
      publisher: 'Zondervan Academic',
      publicationYear: '2014',
      edition: '4th Edition',
      isbn: '978-0310517825',
      language: 'en',
      pages: 304,
      format: 'PAPERBACK',
      totalCopies: 6,
      courseTags: 'BS101',
      subjects: ['Hermeneutics', 'Biblical Interpretation', 'Genre Analysis'],
      description: 'Foundational textbook on biblical hermeneutics across Scripture genres.'
    },
    {
      id: 'lib_seed_003',
      accessionNo: 'WES-LIB-0003',
      category: 'HERMENEUTICS',
      title: 'የመጽሐፍ ቅዱስ አፈታት መርሆዎች (Biblical Hermeneutics)',
      titleEn: 'Principles of Biblical Interpretation (Amharic)',
      author: 'መ/ር ታደሰ ዋቅጋሪ / KHC Literature',
      publisher: 'ቃለ ሕይወት ሥነ-ጽሑፍ አገልግሎት',
      publicationYear: '2016',
      language: 'am',
      pages: 215,
      format: 'PAPERBACK',
      totalCopies: 10,
      courseTags: 'BS101',
      subjects: ['አፈታት', 'Hermeneutics', 'Exegesis'],
      description: 'በአማርኛ የተዘጋጀ የመጽሐፍ ቅዱስ አፈታትና ታሪካዊ-ሰዋሰዋዊ ጥናት መማሪያ።'
    },
    {
      id: 'lib_seed_004',
      accessionNo: 'WES-LIB-0004',
      category: 'OLD_TESTAMENT',
      title: 'Old Testament Survey: The Message, Form, and Background of the OT',
      titleEn: 'Old Testament Survey (LaSor, Hubbard, Bush)',
      author: 'William Sanford LaSor, David Allan Hubbard & Frederic Wm. Bush',
      publisher: 'Eerdmans',
      publicationYear: '1996',
      edition: '2nd Edition',
      isbn: '978-0802837882',
      language: 'en',
      pages: 880,
      format: 'HARDCOVER',
      totalCopies: 5,
      courseTags: 'BS102, BS103',
      subjects: ['Old Testament', 'Pentateuch', 'Prophets'],
      description: 'Comprehensive Bible college survey of Old Testament books, history, and theology.'
    },
    {
      id: 'lib_seed_005',
      accessionNo: 'WES-LIB-0005',
      category: 'OLD_TESTAMENT',
      title: 'የኦሪትና የታሪክ መጻሕፍት ጥናት (Pentateuch & OT Survey)',
      titleEn: 'Pentateuch and Old Testament Survey (Amharic)',
      author: 'SIM / Kale Heywet Theological Department',
      publisher: 'ቃለ ሕይወት ሥነ-ጽሑፍ',
      publicationYear: '2015',
      language: 'am',
      pages: 340,
      format: 'PAPERBACK',
      totalCopies: 8,
      courseTags: 'BS102',
      subjects: ['ብሉይ ኪዳን', 'ኦሪት', 'Pentateuch'],
      description: 'የአምስቱ የሙሴ መጻሕፍት (ኦሪት) መሠረታዊ ትምህርትና ነገረ-መለኮታዊ ጭብጦች።'
    },
    {
      id: 'lib_seed_006',
      accessionNo: 'WES-LIB-0006',
      category: 'NEW_TESTAMENT',
      title: 'New Testament Survey',
      titleEn: 'New Testament Survey',
      author: 'Merrill C. Tenney',
      publisher: 'Eerdmans',
      publicationYear: '1985',
      edition: 'Revised',
      isbn: '978-0802836113',
      language: 'en',
      pages: 464,
      format: 'HARDCOVER',
      totalCopies: 5,
      courseTags: 'BS106, BS108',
      subjects: ['New Testament', 'Gospels', 'Pauline Epistles'],
      description: 'Classic seminary survey tracing historical setting and content of every NT book.'
    },
    {
      id: 'lib_seed_007',
      accessionNo: 'WES-LIB-0007',
      category: 'SYSTEMATIC_THEOLOGY',
      title: 'Systematic Theology: An Introduction to Biblical Doctrine',
      titleEn: 'Systematic Theology',
      author: 'Wayne Grudem',
      publisher: 'Zondervan',
      publicationYear: '2020',
      edition: '2nd Edition',
      isbn: '978-0310517979',
      language: 'en',
      pages: 1616,
      format: 'HARDCOVER',
      totalCopies: 4,
      courseTags: 'TS201, TS209',
      subjects: ['Systematic Theology', 'Doctrine', 'Christology', 'Soteriology'],
      description: 'Standard evangelical systematic theology textbook with Scripture memory & application.'
    },
    {
      id: 'lib_seed_008',
      accessionNo: 'WES-LIB-0008',
      category: 'SYSTEMATIC_THEOLOGY',
      title: 'ስልታዊ ነገረ መለኮት (ክፍል 1 እና 2)',
      titleEn: 'Systematic Theology in Amharic (Vol. 1 & 2)',
      author: 'Dr. Bruce Nicholls / KHC Translation Team',
      publisher: 'ቃለ ሕይወት ቤተ ክርስቲያን',
      publicationYear: '2014',
      language: 'am',
      pages: 512,
      format: 'PAPERBACK',
      totalCopies: 9,
      courseTags: 'TS201, TS209',
      subjects: ['ነገረ መለኮት', 'Doctrine', 'Trinity', 'Salvation'],
      description: 'መጽሐፍ ቅዱሳዊ አስተምህሮ በአማርኛ ለመጽሐፍ ቅዱስ ትምህርት ቤቶች የተዘጋጀ።'
    },
    {
      id: 'lib_seed_009',
      accessionNo: 'WES-LIB-0009',
      category: 'COMMENTARIES_REFERENCE',
      title: 'New Bible Commentary (21st Century Edition)',
      titleEn: 'New Bible Commentary',
      author: 'D. A. Carson, R. T. France, J. A. Motyer, G. J. Wenham',
      publisher: 'InterVarsity Press',
      publicationYear: '1994',
      isbn: '978-0830814428',
      language: 'en',
      pages: 1455,
      format: 'REFERENCE_ONLY',
      totalCopies: 3,
      courseTags: 'BS101, AM118',
      subjects: ['Commentary', 'Exegesis', 'Reference'],
      description: 'Single-volume whole-Bible reference commentary for library research.'
    },
    {
      id: 'lib_seed_010',
      accessionNo: 'WES-LIB-0010',
      category: 'COMMENTARIES_REFERENCE',
      title: 'New Bible Dictionary',
      titleEn: 'New Bible Dictionary (3rd Edition)',
      author: 'I. Howard Marshall, A. R. Millard, J. I. Packer, D. J. Wiseman',
      publisher: 'InterVarsity Press',
      publicationYear: '1996',
      edition: '3rd Edition',
      isbn: '978-0830814398',
      language: 'en',
      pages: 1326,
      format: 'REFERENCE_ONLY',
      totalCopies: 2,
      courseTags: 'GS605',
      subjects: ['Bible Dictionary', 'Reference', 'Biblical History'],
      description: 'Essential A–Z theological & historical dictionary for seminary assignments.'
    },
    {
      id: 'lib_seed_011',
      accessionNo: 'WES-LIB-0011',
      category: 'BIBLICAL_LANGUAGES',
      title: 'Basics of Biblical Greek Grammar',
      titleEn: 'Basics of Biblical Greek Grammar',
      author: 'William D. Mounce',
      publisher: 'Zondervan Academic',
      publicationYear: '2019',
      edition: '4th Edition',
      isbn: '978-0310537434',
      language: 'multi',
      pages: 464,
      format: 'HARDCOVER',
      totalCopies: 6,
      courseTags: 'BL700',
      subjects: ['Koine Greek', 'NT Grammar', 'Biblical Languages'],
      description: 'Introductory Koine Greek grammar for Bible college degree programs.'
    },
    {
      id: 'lib_seed_012',
      accessionNo: 'WES-LIB-0012',
      category: 'CHURCH_HISTORY',
      title: 'Church History in Plain Language',
      titleEn: 'Church History in Plain Language',
      author: 'Bruce L. Shelley',
      publisher: 'Thomas Nelson',
      publicationYear: '2020',
      edition: '5th Edition',
      isbn: '978-0310115960',
      language: 'en',
      pages: 560,
      format: 'PAPERBACK',
      totalCopies: 5,
      courseTags: 'CH201',
      subjects: ['Church History', 'Reformation', 'Patristics'],
      description: 'Accessible narrative history of Christianity from the Apostles to the modern church.'
    },
    {
      id: 'lib_seed_013',
      accessionNo: 'WES-LIB-0013',
      category: 'CHURCH_HISTORY',
      title: 'የኢትዮጵያ ቃለ ሕይወት ቤተ ክርስቲያን ታሪክና የወንጌል እንቅስቃሴ',
      titleEn: 'History of Ethiopian Kale Heywet Church',
      author: 'KHC Historical Commission',
      publisher: 'ቃለ ሕይወት ቤተ ክርስቲያን',
      publicationYear: '2012',
      language: 'am',
      pages: 380,
      format: 'HARDCOVER',
      totalCopies: 7,
      subjects: ['Ethiopian Church History', 'Kale Heywet', 'Wolaita Missions'],
      description: 'የወንጌል መስፋፋት ታሪክ በደቡብ ኢትዮጵያና በቃለ ሕይወት አብያተ ክርስቲያናት።'
    },
    {
      id: 'lib_seed_014',
      accessionNo: 'WES-LIB-0014',
      category: 'PASTORAL_HOMILETICS',
      title: 'Biblical Preaching: The Development and Delivery of Expository Messages',
      titleEn: 'Biblical Preaching (Homiletics)',
      author: 'Haddon W. Robinson',
      publisher: 'Baker Academic',
      publicationYear: '2014',
      edition: '3rd Edition',
      isbn: '978-0801049125',
      language: 'en',
      pages: 256,
      format: 'PAPERBACK',
      totalCopies: 6,
      courseTags: 'AM320',
      subjects: ['Homiletics', 'Expository Preaching', 'Pastoral Ministry'],
      description: 'Standard textbook on preparing and delivering biblical expository sermons.'
    },
    {
      id: 'lib_seed_015',
      accessionNo: 'WES-LIB-0015',
      category: 'MISSIONS_EVANGELISM',
      title: 'የወንጌል ስርጭትና ቤተ ክርስቲያን ተከላ (Evangelism & Church Planting)',
      titleEn: 'Evangelism and Church Planting Manual',
      author: 'መ/ር አበበ ተስፋዬ / SIM Mission Press',
      publisher: 'ቃለ ሕይወት ማሰልጠኛ ጽ/ቤት',
      publicationYear: '2017',
      language: 'am',
      pages: 230,
      format: 'PAPERBACK',
      totalCopies: 8,
      courseTags: 'LPR714',
      subjects: ['Evangelism', 'Church Planting', 'Missions'],
      description: 'ለአካባቢያዊና ባህል-ተሻጋሪ ወንጌል ስርጭትና ቤተ ክርስቲያን ተከላ መመሪያ።'
    },
    {
      id: 'lib_seed_016',
      accessionNo: 'WES-LIB-0016',
      category: 'CHRISTIAN_ED_LEADERSHIP',
      title: 'Introducing Christian Education: Foundations for the Twenty-first Century',
      titleEn: 'Introducing Christian Education',
      author: 'Michael J. Anthony',
      publisher: 'Baker Academic',
      publicationYear: '2001',
      isbn: '978-0801022753',
      language: 'en',
      pages: 416,
      format: 'PAPERBACK',
      totalCopies: 4,
      courseTags: 'CE309, CE311, CE312',
      subjects: ['Christian Education', 'Teaching Methods', 'Administration'],
      description: 'Foundational text for Christian Education theory, curriculum, and church teaching.'
    },
    {
      id: 'lib_seed_017',
      accessionNo: 'WES-LIB-0017',
      category: 'APOLOGETICS_ETHICS',
      title: 'Christian Ethics: Contemporary Issues & Options',
      titleEn: 'Christian Ethics',
      author: 'Norman L. Geisler',
      publisher: 'Baker Academic',
      publicationYear: '2010',
      edition: '2nd Edition',
      isbn: '978-0801038792',
      language: 'en',
      pages: 448,
      format: 'PAPERBACK',
      totalCopies: 4,
      courseTags: 'GS613',
      subjects: ['Christian Ethics', 'Apologetics', 'Moral Theology'],
      description: 'Comprehensive biblical evaluation of ethical systems and modern moral issues.'
    },
    {
      id: 'lib_seed_018',
      accessionNo: 'WES-LIB-0018',
      category: 'DEVOTIONAL_GENERAL',
      title: 'Quality Research Papers for Students of Religion and Theology',
      titleEn: 'Quality Research Papers (Theology & Seminary)',
      author: 'Nancy Jean Vyhmeister & Terry Dwain Robertson',
      publisher: 'Zondervan Academic',
      publicationYear: '2020',
      edition: '4th Edition',
      isbn: '978-0310104025',
      language: 'en',
      pages: 288,
      format: 'PAPERBACK',
      totalCopies: 5,
      courseTags: 'GS601, GS605, GS609',
      subjects: ['Research Methods', 'Thesis Writing', 'Academic English'],
      description: 'Standard seminary guide to theological research, Turabian citations, and thesis writing.'
    }
  ];

  return rawItems.map((item, idx) => {
    const suggested = suggestLibraryCallNumber(item.category, item.author, item.publicationYear);
    const isRef = item.format === 'REFERENCE_ONLY';
    return {
      id: item.id,
      accessionNo: item.accessionNo,
      callNumber: suggested.callNumber,
      deweyCode: item.deweyCode || suggested.deweyCode,
      lcClass: item.lcClass || suggested.lcClass,
      category: item.category,
      title: item.title,
      titleEn: item.titleEn,
      author: item.author,
      publisher: item.publisher,
      publicationYear: item.publicationYear,
      edition: item.edition,
      isbn: item.isbn,
      language: item.language,
      pages: item.pages,
      format: item.format,
      shelfLocation: item.shelfLocation || suggested.shelfLocation,
      totalCopies: item.totalCopies,
      availableCopies: item.totalCopies,
      status: isRef ? 'REFERENCE_ONLY' : 'AVAILABLE',
      condition: 'GOOD',
      subjects: item.subjects,
      description: item.description,
      courseTags: item.courseTags,
      acquiredDate: today,
      donorOrSource: 'Seminary Core Curriculum Collection',
      addedBy,
      createdAtIso: iso,
      createdAtMs: now - idx * 1000,
      updatedAtIso: iso,
      updatedAtMs: now - idx * 1000
    };
  });
}
