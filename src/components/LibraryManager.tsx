import React, { useMemo, useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  BookOpen,
  Search,
  Plus,
  Edit3,
  Trash2,
  Library,
  Layers,
  BookMarked,
  Upload,
  Download,
  Printer,
  CheckCircle2,
  Clock,
  AlertTriangle,
  ExternalLink,
  RotateCcw,
  ArrowLeftRight,
  ChevronLeft,
  ChevronRight,
  X,
  FileSpreadsheet,
  Sparkles,
  Tag,
  Users,
  Eye,
  LayoutGrid,
  List,
  Compass
} from 'lucide-react';
import {
  LibraryBook,
  LibraryBookCondition,
  LibraryBookFormat,
  LibraryBookLanguage,
  LibraryBookStatus,
  LibraryCategoryId,
  LibraryLoan,
  LibraryLoanBorrowerType,
  Student
} from '../types.ts';
import {
  BIBLE_LIBRARY_CATEGORIES,
  buildStandardBibleSchoolSeedBooks,
  getLibraryCategoryMeta,
  getNextLibraryAccessionNo,
  LIBRARY_CONDITION_LABELS,
  LIBRARY_FORMAT_LABELS,
  LIBRARY_LANGUAGE_LABELS,
  LIBRARY_STATUS_LABELS,
  suggestLibraryCallNumber
} from '../data/bibleLibraryStandards.ts';
import { printElementDirectly } from '../utils/pdfExport.ts';
import { useLanguage, formatProgram } from '../utils/i18n.tsx';

interface LibraryManagerProps {
  books: LibraryBook[];
  loans: LibraryLoan[];
  students: Student[];
  teachers: string[];
  canManageLibrary: boolean;
  currentUserName: string;
  currentBorrowerId?: string;
  currentBorrowerCode?: string;
  onSaveBook: (book: LibraryBook) => Promise<void> | void;
  onBatchImportBooks: (books: LibraryBook[]) => Promise<void> | void;
  onDeleteBook: (bookId: string) => Promise<void> | void;
  onIssueLoan: (loan: LibraryLoan, updatedBook: LibraryBook) => Promise<void> | void;
  onReturnLoan: (loan: LibraryLoan, updatedBook?: LibraryBook) => Promise<void> | void;
  onDeleteLoan: (loanId: string) => Promise<void> | void;
  showNotify?: (msg: string, type?: 'success' | 'error' | 'warning' | 'info') => void;
}

type LibrarySubTab = 'catalog' | 'circulation' | 'standards' | 'bulk';

const ITEMS_PER_PAGE_OPTIONS = [25, 50, 100];

function resolveCategoryFromText(raw: string): LibraryCategoryId {
  const s = String(raw || '').trim().toUpperCase();
  const direct = BIBLE_LIBRARY_CATEGORIES.find(
    (c) =>
      c.id === s ||
      c.nameEn.toUpperCase() === s ||
      c.nameAm === raw.trim()
  );
  if (direct) return direct.id;
  if (/OLD TESTAMENT|PENTATEUCH|GENESIS|PROPHET|ብሉይ|ኦሪት/.test(s)) return 'OLD_TESTAMENT';
  if (/NEW TESTAMENT|GOSPEL|PAUL|REVELATION|አዲስ ኪዳን|ወንጌል/.test(s)) return 'NEW_TESTAMENT';
  if (/HERMENEUT|EXEGESIS|INTERPRET|አፈታት/.test(s)) return 'HERMENEUTICS';
  if (/COMMENTAR|DICTIONAR|CONCORDANCE|ATLAS|ENCYCLOP|ማብራሪያ|መዝገበ/.test(s)) return 'COMMENTARIES_REFERENCE';
  if (/THEOLOG|DOCTRINE|CHRISTOLOGY|SOTERIOLOGY|TRINITY|ነገረ መለኮት/.test(s)) return 'SYSTEMATIC_THEOLOGY';
  if (/GREEK|HEBREW|GE.?EZ|LEXICON|GRAMMAR|ግሪክ|ዕብራይስጥ|ግዕዝ/.test(s)) return 'BIBLICAL_LANGUAGES';
  if (/HISTORY|PATRISTIC|REFORMATION|ታሪክ/.test(s)) return 'CHURCH_HISTORY';
  if (/PREACH|HOMILET|PASTORAL|COUNSEL|ስብከት|እረኝነት/.test(s)) return 'PASTORAL_HOMILETICS';
  if (/MISSION|EVANGEL|CHURCH PLANT|ሚሲዮን|ወንጌል ስርጭት/.test(s)) return 'MISSIONS_EVANGELISM';
  if (/EDUCATION|TEACHING|LEADERSHIP|YOUTH|CHILDREN|ክርስቲያናዊ ትምህርት|አመራር/.test(s)) return 'CHRISTIAN_ED_LEADERSHIP';
  if (/APOLOGET|ETHICS|WORLDVIEW|ሥነ-ምግባር/.test(s)) return 'APOLOGETICS_ETHICS';
  if (/BIBLE|SCRIPTURE|መጽሐፍ ቅዱስ/.test(s)) return 'BIBLICAL_TEXTS';
  return 'DEVOTIONAL_GENERAL';
}

export const LibraryManager: React.FC<LibraryManagerProps> = ({
  books,
  loans,
  students,
  teachers,
  canManageLibrary,
  currentUserName,
  currentBorrowerId,
  currentBorrowerCode,
  onSaveBook,
  onBatchImportBooks,
  onDeleteBook,
  onIssueLoan,
  onReturnLoan,
  onDeleteLoan,
  showNotify
}) => {
  const { lang, t } = useLanguage();
  const [subTab, setSubTab] = useState<LibrarySubTab>('catalog');
  const [viewMode, setViewMode] = useState<'table' | 'grid'>('table');
  const [searchTerm, setSearchTerm] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'ALL' | LibraryCategoryId>('ALL');
  const [languageFilter, setLanguageFilter] = useState<'ALL' | LibraryBookLanguage>('ALL');
  const [availabilityFilter, setAvailabilityFilter] = useState<
    'ALL' | 'AVAILABLE' | 'CHECKED_OUT' | 'REFERENCE_ONLY' | 'DIGITAL'
  >('ALL');
  const [pageSize, setPageSize] = useState<number>(25);
  const [currentPage, setCurrentPage] = useState<number>(1);

  // Circulation filters
  const [loanFilter, setLoanFilter] = useState<'ACTIVE' | 'OVERDUE' | 'RETURNED' | 'ALL'>('ACTIVE');
  const [loanSearch, setLoanSearch] = useState('');

  // Modals state
  const [editingBook, setEditingBook] = useState<LibraryBook | null>(null);
  const [isBookModalOpen, setIsBookModalOpen] = useState(false);
  const [inspectingBook, setInspectingBook] = useState<LibraryBook | null>(null);
  const [confirmDeleteBook, setConfirmDeleteBook] = useState<LibraryBook | null>(null);
  const [isLoanModalOpen, setIsLoanModalOpen] = useState(false);
  const [loanInitialBookId, setLoanInitialBookId] = useState<string>('');
  const [confirmDeleteLoan, setConfirmDeleteLoan] = useState<LibraryLoan | null>(null);

  // Bulk Import State
  const bulkInputRef = useRef<HTMLInputElement | null>(null);
  const [isImporting, setIsImporting] = useState(false);

  const todayIso = useMemo(() => new Date().toISOString().slice(0, 10), []);

  // Book Form State
  const [formAccessionNo, setFormAccessionNo] = useState('');
  const [formCategory, setFormCategory] = useState<LibraryCategoryId>('BIBLICAL_TEXTS');
  const [formDeweyCode, setFormDeweyCode] = useState('220.5');
  const [formLcClass, setFormLcClass] = useState('BS315');
  const [formCallNumber, setFormCallNumber] = useState('');
  const [formTitle, setFormTitle] = useState('');
  const [formTitleEn, setFormTitleEn] = useState('');
  const [formAuthor, setFormAuthor] = useState('');
  const [formCoAuthors, setFormCoAuthors] = useState('');
  const [formPublisher, setFormPublisher] = useState('');
  const [formYear, setFormYear] = useState('');
  const [formEdition, setFormEdition] = useState('');
  const [formIsbn, setFormIsbn] = useState('');
  const [formLanguage, setFormLanguage] = useState<LibraryBookLanguage>('am');
  const [formPages, setFormPages] = useState('');
  const [formFormat, setFormFormat] = useState<LibraryBookFormat>('PAPERBACK');
  const [formShelfLocation, setFormShelfLocation] = useState('Shelf A-1');
  const [formTotalCopies, setFormTotalCopies] = useState('1');
  const [formAvailableCopies, setFormAvailableCopies] = useState('1');
  const [formCondition, setFormCondition] = useState<LibraryBookCondition>('GOOD');
  const [formCourseTags, setFormCourseTags] = useState('');
  const [formSubjects, setFormSubjects] = useState('');
  const [formResourceUrl, setFormResourceUrl] = useState('');
  const [formDonorOrSource, setFormDonorOrSource] = useState('');
  const [formDescription, setFormDescription] = useState('');
  const [formStatus, setFormStatus] = useState<LibraryBookStatus>('AVAILABLE');

  // Loan Issue Form State
  const [loanBookId, setLoanBookId] = useState('');
  const [loanBorrowerType, setLoanBorrowerType] = useState<LibraryLoanBorrowerType>('STUDENT');
  const [loanBorrowerSearch, setLoanBorrowerSearch] = useState('');
  const [loanBorrowerId, setLoanBorrowerId] = useState('');
  const [loanBorrowerCode, setLoanBorrowerCode] = useState('');
  const [loanBorrowerName, setLoanBorrowerName] = useState('');
  const [loanBorrowerProgram, setLoanBorrowerProgram] = useState<'Degree' | 'Diploma' | ''>('');
  const [loanBorrowerPhone, setLoanBorrowerPhone] = useState('');
  const [loanDueDate, setLoanDueDate] = useState(() => {
    const d = new Date(Date.now() + 14 * 86400000);
    return d.toISOString().slice(0, 10);
  });
  const [loanNotes, setLoanNotes] = useState('');

  // Stats
  const stats = useMemo(() => {
    const totalTitles = books.length;
    const totalCopies = books.reduce((sum, b) => sum + (b.totalCopies || 0), 0);
    const availableCopies = books.reduce((sum, b) => sum + (b.availableCopies || 0), 0);
    const digitalCount = books.filter((b) => b.format === 'DIGITAL_PDF' || Boolean(b.resourceUrl)).length;
    const activeLoans = loans.filter((l) => l.status !== 'RETURNED');
    const overdueLoans = activeLoans.filter((l) => l.dueDate < todayIso || l.status === 'OVERDUE');
    const myLoansCount = currentBorrowerId
      ? activeLoans.filter(
          (l) =>
            l.borrowerId === currentBorrowerId ||
            (currentBorrowerCode && l.borrowerCode === currentBorrowerCode)
        ).length
      : 0;
    return {
      totalTitles,
      totalCopies,
      availableCopies,
      digitalCount,
      activeLoansCount: activeLoans.length,
      overdueLoansCount: overdueLoans.length,
      myLoansCount
    };
  }, [books, loans, todayIso, currentBorrowerId, currentBorrowerCode]);

  // Filtered Books
  const filteredBooks = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return books.filter((b) => {
      if (categoryFilter !== 'ALL' && b.category !== categoryFilter) return false;
      if (languageFilter !== 'ALL' && b.language !== languageFilter) return false;
      if (availabilityFilter === 'AVAILABLE' && !(b.availableCopies > 0 && b.status !== 'REFERENCE_ONLY' && b.status !== 'ARCHIVED')) {
        return false;
      }
      if (availabilityFilter === 'CHECKED_OUT' && !(b.availableCopies === 0 || b.status === 'CHECKED_OUT')) {
        return false;
      }
      if (availabilityFilter === 'REFERENCE_ONLY' && b.format !== 'REFERENCE_ONLY' && b.status !== 'REFERENCE_ONLY') {
        return false;
      }
      if (availabilityFilter === 'DIGITAL' && b.format !== 'DIGITAL_PDF' && !b.resourceUrl) {
        return false;
      }
      if (!q) return true;
      const catMeta = getLibraryCategoryMeta(b.category);
      const haystack = [
        b.accessionNo,
        b.callNumber,
        b.deweyCode,
        b.lcClass,
        b.title,
        b.titleEn,
        b.subtitle,
        b.author,
        b.coAuthors,
        b.publisher,
        b.isbn,
        b.shelfLocation,
        b.courseTags,
        ...(b.subjects || []),
        catMeta.nameAm,
        catMeta.nameEn
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [books, searchTerm, categoryFilter, languageFilter, availabilityFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredBooks.length / pageSize));
  const safePage = Math.min(currentPage, totalPages);
  const paginatedBooks = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return filteredBooks.slice(start, start + pageSize);
  }, [filteredBooks, safePage, pageSize]);

  // Visible loans (Managers see all; students/teachers see their own)
  const visibleLoans = useMemo(() => {
    const base = canManageLibrary
      ? loans
      : loans.filter(
          (l) =>
            (currentBorrowerId && l.borrowerId === currentBorrowerId) ||
            (currentBorrowerCode && l.borrowerCode === currentBorrowerCode) ||
            l.borrowerName === currentUserName
        );
    const q = loanSearch.trim().toLowerCase();
    return base.filter((l) => {
      const isOverdue = l.status !== 'RETURNED' && l.dueDate < todayIso;
      if (loanFilter === 'ACTIVE' && l.status === 'RETURNED') return false;
      if (loanFilter === 'OVERDUE' && !isOverdue) return false;
      if (loanFilter === 'RETURNED' && l.status !== 'RETURNED') return false;
      if (!q) return true;
      return [
        l.bookTitle,
        l.accessionNo,
        l.callNumber,
        l.borrowerName,
        l.borrowerCode,
        l.issuedBy
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
  }, [loans, canManageLibrary, currentBorrowerId, currentBorrowerCode, currentUserName, loanFilter, loanSearch, todayIso]);

  // Open Add Book Modal
  const openAddBookModal = (presetCategory?: LibraryCategoryId) => {
    const cat = presetCategory || 'BIBLICAL_TEXTS';
    const sug = suggestLibraryCallNumber(cat, '', '');
    setEditingBook(null);
    setFormAccessionNo(getNextLibraryAccessionNo(books));
    setFormCategory(cat);
    setFormDeweyCode(sug.deweyCode);
    setFormLcClass(sug.lcClass);
    setFormCallNumber(sug.callNumber);
    setFormShelfLocation(sug.shelfLocation);
    setFormTitle('');
    setFormTitleEn('');
    setFormAuthor('');
    setFormCoAuthors('');
    setFormPublisher('');
    setFormYear('');
    setFormEdition('');
    setFormIsbn('');
    setFormLanguage('am');
    setFormPages('');
    setFormFormat('PAPERBACK');
    setFormTotalCopies('1');
    setFormAvailableCopies('1');
    setFormCondition('GOOD');
    setFormCourseTags('');
    setFormSubjects('');
    setFormResourceUrl('');
    setFormDonorOrSource('');
    setFormDescription('');
    setFormStatus('AVAILABLE');
    setIsBookModalOpen(true);
  };

  // Open Edit Book Modal
  const openEditBookModal = (book: LibraryBook) => {
    setEditingBook(book);
    setFormAccessionNo(book.accessionNo);
    setFormCategory(book.category);
    setFormDeweyCode(book.deweyCode || getLibraryCategoryMeta(book.category).deweyDefault);
    setFormLcClass(book.lcClass || getLibraryCategoryMeta(book.category).lcDefault);
    setFormCallNumber(book.callNumber);
    setFormShelfLocation(book.shelfLocation);
    setFormTitle(book.title);
    setFormTitleEn(book.titleEn || '');
    setFormAuthor(book.author);
    setFormCoAuthors(book.coAuthors || '');
    setFormPublisher(book.publisher || '');
    setFormYear(book.publicationYear || '');
    setFormEdition(book.edition || '');
    setFormIsbn(book.isbn || '');
    setFormLanguage(book.language);
    setFormPages(book.pages ? String(book.pages) : '');
    setFormFormat(book.format);
    setFormTotalCopies(String(book.totalCopies));
    setFormAvailableCopies(String(book.availableCopies));
    setFormCondition(book.condition || 'GOOD');
    setFormCourseTags(book.courseTags || '');
    setFormSubjects((book.subjects || []).join(', '));
    setFormResourceUrl(book.resourceUrl || '');
    setFormDonorOrSource(book.donorOrSource || '');
    setFormDescription(book.description || '');
    setFormStatus(book.status);
    setIsBookModalOpen(true);
  };

  const handleAutoSuggestCallNumber = (nextCat?: LibraryCategoryId, nextAuthor?: string, nextYear?: string) => {
    const c = nextCat ?? formCategory;
    const a = nextAuthor ?? formAuthor;
    const y = nextYear ?? formYear;
    const sug = suggestLibraryCallNumber(c, a, y);
    setFormDeweyCode(sug.deweyCode);
    setFormLcClass(sug.lcClass);
    setFormCallNumber(sug.callNumber);
    setFormShelfLocation(sug.shelfLocation);
  };

  const handleSubmitBookForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formTitle.trim() || !formAuthor.trim()) {
      showNotify?.(
        t('እባክዎ የመጽሐፉን ርዕስ እና ደራሲ ያስገቡ!', 'Please enter the book title and author!'),
        'warning'
      );
      return;
    }

    const now = Date.now();
    const iso = new Date(now).toISOString();
    const total = Math.max(0, Math.min(10000, parseInt(formTotalCopies, 10) || 1));
    const availRaw = parseInt(formAvailableCopies, 10);
    const avail = Number.isFinite(availRaw) ? Math.max(0, Math.min(total, availRaw)) : total;
    const parsedPages = parseInt(formPages, 10);
    const subjectList = formSubjects
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 10);

    const computedStatus: LibraryBookStatus =
      formFormat === 'REFERENCE_ONLY'
        ? 'REFERENCE_ONLY'
        : formStatus === 'ARCHIVED' || formStatus === 'RESERVED'
        ? formStatus
        : avail === 0
        ? 'CHECKED_OUT'
        : 'AVAILABLE';

    const bookPayload: LibraryBook = {
      id: editingBook?.id || `lib_${now}_${Math.random().toString(36).slice(2, 7)}`,
      accessionNo: formAccessionNo.trim() || getNextLibraryAccessionNo(books),
      callNumber:
        formCallNumber.trim() ||
        suggestLibraryCallNumber(formCategory, formAuthor, formYear).callNumber,
      deweyCode: formDeweyCode.trim() || undefined,
      lcClass: formLcClass.trim() || undefined,
      category: formCategory,
      title: formTitle.trim(),
      titleEn: formTitleEn.trim() || undefined,
      author: formAuthor.trim(),
      coAuthors: formCoAuthors.trim() || undefined,
      publisher: formPublisher.trim() || undefined,
      publicationYear: formYear.trim() || undefined,
      edition: formEdition.trim() || undefined,
      isbn: formIsbn.trim() || undefined,
      language: formLanguage,
      pages: Number.isFinite(parsedPages) && parsedPages > 0 ? parsedPages : undefined,
      format: formFormat,
      shelfLocation: formShelfLocation.trim() || getLibraryCategoryMeta(formCategory).shelfDefault,
      totalCopies: total,
      availableCopies: avail,
      status: computedStatus,
      condition: formCondition,
      subjects: subjectList.length > 0 ? subjectList : undefined,
      description: formDescription.trim() || undefined,
      resourceUrl: formResourceUrl.trim() || undefined,
      donorOrSource: formDonorOrSource.trim() || undefined,
      acquiredDate: editingBook?.acquiredDate || todayIso,
      courseTags: formCourseTags.trim() || undefined,
      addedBy: editingBook?.addedBy || currentUserName,
      createdAtIso: editingBook?.createdAtIso || iso,
      createdAtMs: editingBook?.createdAtMs || now,
      updatedAtIso: iso,
      updatedAtMs: now
    };

    await onSaveBook(bookPayload);
    setIsBookModalOpen(false);
    setEditingBook(null);
  };

  // Open Issue Loan Modal
  const openIssueLoanModal = (book?: LibraryBook) => {
    const firstAvail =
      book ||
      books.find((b) => b.availableCopies > 0 && b.format !== 'REFERENCE_ONLY' && b.status !== 'ARCHIVED');
    setLoanInitialBookId(firstAvail?.id || '');
    setLoanBookId(firstAvail?.id || '');
    setLoanBorrowerType('STUDENT');
    setLoanBorrowerSearch('');
    setLoanBorrowerId('');
    setLoanBorrowerCode('');
    setLoanBorrowerName('');
    setLoanBorrowerProgram('');
    setLoanBorrowerPhone('');
    setLoanDueDate(new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10));
    setLoanNotes('');
    setIsLoanModalOpen(true);
  };

  const filteredBorrowerCandidates = useMemo(() => {
    const q = loanBorrowerSearch.trim().toLowerCase();
    if (loanBorrowerType === 'STUDENT') {
      return students
        .filter((s) => s.graduationStatus !== 'DROPPED_OUT')
        .filter((s) => {
          if (!q) return true;
          return (
            s.name.toLowerCase().includes(q) ||
            (s.nameEn && s.nameEn.toLowerCase().includes(q)) ||
            s.id.toLowerCase().includes(q)
          );
        })
        .slice(0, 20);
    }
    if (loanBorrowerType === 'TEACHER') {
      return teachers
        .filter((trName) => !trName.includes('—'))
        .filter((trName) => (!q ? true : trName.toLowerCase().includes(q)))
        .slice(0, 20);
    }
    return [];
  }, [loanBorrowerType, loanBorrowerSearch, students, teachers]);

  const handleSubmitLoan = async (e: React.FormEvent) => {
    e.preventDefault();
    const book = books.find((b) => b.id === loanBookId);
    if (!book) {
      showNotify?.(t('እባክዎ የሚዋሰውን መጽሐፍ ይምረጡ!', 'Please select a book to loan!'), 'warning');
      return;
    }
    if (book.format === 'REFERENCE_ONLY' || book.status === 'REFERENCE_ONLY') {
      showNotify?.(
        t('ይህ መጽሐፍ ለውስጥ ንባብ ብቻ (Reference Only) ስለሆነ አይዋስም!', 'Reference-only books cannot be checked out!'),
        'warning'
      );
      return;
    }
    if (book.availableCopies <= 0) {
      showNotify?.(
        t('በአሁኑ ጊዜ ሁሉም የዚህ መጽሐፍ ቅጂዎች ተውሰዋል!', 'All copies of this book are currently checked out!'),
        'warning'
      );
      return;
    }
    if (!loanBorrowerName.trim()) {
      showNotify?.(t('እባክዎ የመጽሐፉን ተዋሽ ስም ይምረጡ ወይም ያስገቡ!', 'Please select or enter the borrower name!'), 'warning');
      return;
    }

    const now = Date.now();
    const iso = new Date(now).toISOString();
    const nextAvail = Math.max(0, book.availableCopies - 1);
    const updatedBook: LibraryBook = {
      ...book,
      availableCopies: nextAvail,
      status: nextAvail === 0 ? 'CHECKED_OUT' : 'AVAILABLE',
      updatedAtIso: iso,
      updatedAtMs: now
    };

    const newLoan: LibraryLoan = {
      id: `loan_${now}_${Math.random().toString(36).slice(2, 7)}`,
      bookId: book.id,
      accessionNo: book.accessionNo,
      callNumber: book.callNumber,
      bookTitle: book.title,
      borrowerType: loanBorrowerType,
      borrowerId: loanBorrowerId.trim() || `staff_${now}`,
      borrowerCode: loanBorrowerCode.trim() || undefined,
      borrowerName: loanBorrowerName.trim(),
      program: loanBorrowerProgram === 'Degree' || loanBorrowerProgram === 'Diploma' ? loanBorrowerProgram : undefined,
      borrowerPhone: loanBorrowerPhone.trim() || undefined,
      borrowedAtDate: todayIso,
      dueDate: loanDueDate || new Date(now + 14 * 86400000).toISOString().slice(0, 10),
      status: 'BORROWED',
      notes: loanNotes.trim() || undefined,
      issuedBy: currentUserName,
      createdAtIso: iso,
      createdAtMs: now,
      updatedAtIso: iso,
      updatedAtMs: now
    };

    await onIssueLoan(newLoan, updatedBook);
    setIsLoanModalOpen(false);
  };

  const handleReturnLoanClick = async (loan: LibraryLoan) => {
    const now = Date.now();
    const iso = new Date(now).toISOString();
    const book = books.find((b) => b.id === loan.bookId);
    let updatedBook: LibraryBook | undefined;
    if (book) {
      const nextAvail = Math.min(book.totalCopies, book.availableCopies + 1);
      updatedBook = {
        ...book,
        availableCopies: nextAvail,
        status:
          book.format === 'REFERENCE_ONLY'
            ? 'REFERENCE_ONLY'
            : nextAvail > 0
            ? 'AVAILABLE'
            : 'CHECKED_OUT',
        updatedAtIso: iso,
        updatedAtMs: now
      };
    }

    const updatedLoan: LibraryLoan = {
      ...loan,
      status: 'RETURNED',
      returnedAtDate: todayIso,
      returnedTo: currentUserName,
      updatedAtIso: iso,
      updatedAtMs: now
    };
    await onReturnLoan(updatedLoan, updatedBook);
  };

  // Load 18 standard Bible School Core Textbooks
  const handleLoadStarterCatalog = async () => {
    const starter = buildStandardBibleSchoolSeedBooks(currentUserName);
    const existingIds = new Set(books.map((b) => b.id));
    const existingAcc = new Set(books.map((b) => b.accessionNo.toUpperCase()));
    const toAdd = starter.filter(
      (b) => !existingIds.has(b.id) && !existingAcc.has(b.accessionNo.toUpperCase())
    );
    if (toAdd.length === 0) {
      showNotify?.(
        t('መደበኛዎቹ 18 የመጽሐፍ ቅዱስ ትምህርት ቤት መጻሕፍት ቀድሞውኑ በካታሎግ ውስጥ አሉ!', 'All 18 standard Bible school starter books are already in the catalog!'),
        'info'
      );
      return;
    }
    setIsImporting(true);
    try {
      await onBatchImportBooks(toAdd);
    } finally {
      setIsImporting(false);
    }
  };

  // Download Excel Template
  const handleDownloadTemplate = () => {
    const templateRows = [
      {
        AccessionNo: 'WES-LIB-0101',
        Title: 'የአዲስ ኪዳን መግቢያ (Introduction to the New Testament)',
        TitleEn: 'Introduction to the New Testament',
        Author: 'D. A. Carson & Douglas J. Moo',
        Category: 'NEW_TESTAMENT',
        DeweyCode: '225.6',
        LCClass: 'BS2330',
        CallNumber: '225.6 / BS2330 .CAR 2005',
        Publisher: 'Zondervan',
        PublicationYear: '2005',
        Edition: '2nd Edition',
        ISBN: '978-0310238591',
        Language: 'en',
        Pages: 784,
        Format: 'HARDCOVER',
        ShelfLocation: 'Shelf A-3',
        TotalCopies: 4,
        CourseTags: 'BS106, BS108',
        Subjects: 'New Testament, Gospels, Epistles',
        ResourceUrl: '',
        DonorOrSource: 'Seminary Donation',
        Description: 'Comprehensive evangelical introduction to the New Testament.'
      }
    ];
    const ws = XLSX.utils.json_to_sheet(templateRows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Bible_Library_Template');
    XLSX.writeFile(wb, 'bible_school_library_import_template.xlsx');
    showNotify?.(
      t('የላይብረሪ የመጽሐፍት መጫኛ ኤክሴል አብነት ወርዷል!', 'Bible School Library Excel import template downloaded!'),
      'success'
    );
  };

  // Export full catalog to Excel
  const handleExportCatalogExcel = () => {
    const rows = books.map((b) => ({
      AccessionNo: b.accessionNo,
      CallNumber: b.callNumber,
      DeweyCode: b.deweyCode || '',
      LCClass: b.lcClass || '',
      Category: b.category,
      CategoryAm: getLibraryCategoryMeta(b.category).nameAm,
      CategoryEn: getLibraryCategoryMeta(b.category).nameEn,
      Title: b.title,
      TitleEn: b.titleEn || '',
      Author: b.author,
      CoAuthors: b.coAuthors || '',
      Publisher: b.publisher || '',
      PublicationYear: b.publicationYear || '',
      Edition: b.edition || '',
      ISBN: b.isbn || '',
      Language: b.language,
      Pages: b.pages || '',
      Format: b.format,
      ShelfLocation: b.shelfLocation,
      TotalCopies: b.totalCopies,
      AvailableCopies: b.availableCopies,
      Status: b.status,
      Condition: b.condition || 'GOOD',
      CourseTags: b.courseTags || '',
      Subjects: (b.subjects || []).join('; '),
      ResourceUrl: b.resourceUrl || '',
      DonorOrSource: b.donorOrSource || '',
      Description: b.description || ''
    }));
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Library_Catalog');
    XLSX.writeFile(wb, `birbir_bible_library_catalog_${todayIso}.xlsx`);
    showNotify?.(
      t(`የ${books.length} መጽሐፍት ካታሎግ በኤክሴል ወርዷል!`, `Exported ${books.length} cataloged books to Excel!`),
      'success'
    );
  };

  // Export catalog to JSON
  const handleExportCatalogJson = () => {
    const blob = new Blob([JSON.stringify({ exportedAt: new Date().toISOString(), books, loans }, null, 2)], {
      type: 'application/json'
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `birbir_bible_library_backup_${todayIso}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showNotify?.(t('የላይብረሪ JSON መጠባበቂያ ወርዷል!', 'Library JSON backup downloaded!'), 'success');
  };

  // Parse Bulk Excel / CSV / JSON file
  const handleBulkFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setIsImporting(true);
    try {
      const now = Date.now();
      const iso = new Date(now).toISOString();
      let importedBooks: LibraryBook[] = [];
      let nextAccNum = (() => {
        let maxNum = 0;
        books.forEach((b) => {
          const m = String(b.accessionNo || '').match(/(\d+)\s*$/);
          if (m) maxNum = Math.max(maxNum, parseInt(m[1], 10) || 0);
        });
        return maxNum + 1;
      })();

      if (file.name.toLowerCase().endsWith('.json')) {
        const text = await file.text();
        const parsed = JSON.parse(text);
        const list = Array.isArray(parsed) ? parsed : Array.isArray(parsed.books) ? parsed.books : [];
        importedBooks = list
          .filter((raw: any) => raw && (raw.title || raw.Title))
          .map((raw: any, idx: number) => {
            const cat = resolveCategoryFromText(raw.category || raw.Category || raw.subject || '');
            const author = String(raw.author || raw.Author || 'Unknown Author').trim();
            const yr = raw.publicationYear || raw.PublicationYear || raw.year || '';
            const sug = suggestLibraryCallNumber(cat, author, yr);
            const acc = String(raw.accessionNo || raw.AccessionNo || '').trim() || `WES-LIB-${String(nextAccNum++).padStart(4, '0')}`;
            const total = Math.max(1, parseInt(raw.totalCopies ?? raw.TotalCopies ?? 1, 10) || 1);
            const avail = raw.availableCopies !== undefined ? Math.min(total, Math.max(0, parseInt(raw.availableCopies, 10) || 0)) : total;
            return {
              id: String(raw.id || `lib_${now}_${idx}_${Math.random().toString(36).slice(2, 6)}`),
              accessionNo: acc,
              callNumber: String(raw.callNumber || raw.CallNumber || sug.callNumber).trim(),
              deweyCode: String(raw.deweyCode || raw.DeweyCode || sug.deweyCode).trim(),
              lcClass: String(raw.lcClass || raw.LCClass || sug.lcClass).trim(),
              category: cat,
              title: String(raw.title || raw.Title).trim(),
              titleEn: raw.titleEn || raw.TitleEn ? String(raw.titleEn || raw.TitleEn).trim() : undefined,
              author,
              coAuthors: raw.coAuthors ? String(raw.coAuthors).trim() : undefined,
              publisher: raw.publisher || raw.Publisher ? String(raw.publisher || raw.Publisher).trim() : undefined,
              publicationYear: yr ? String(yr).trim() : undefined,
              edition: raw.edition || raw.Edition ? String(raw.edition || raw.Edition).trim() : undefined,
              isbn: raw.isbn || raw.ISBN ? String(raw.isbn || raw.ISBN).trim() : undefined,
              language: (['am', 'en', 'gz', 'el', 'he', 'multi'].includes(String(raw.language || raw.Language).toLowerCase())
                ? String(raw.language || raw.Language).toLowerCase()
                : /[\u1200-\u137F]/.test(String(raw.title || raw.Title))
                ? 'am'
                : 'en') as LibraryBookLanguage,
              pages: parseInt(raw.pages || raw.Pages, 10) || undefined,
              format: (['HARDCOVER', 'PAPERBACK', 'REFERENCE_ONLY', 'DIGITAL_PDF', 'AUDIO'].includes(String(raw.format || raw.Format).toUpperCase())
                ? String(raw.format || raw.Format).toUpperCase()
                : 'PAPERBACK') as LibraryBookFormat,
              shelfLocation: String(raw.shelfLocation || raw.ShelfLocation || sug.shelfLocation).trim(),
              totalCopies: total,
              availableCopies: avail,
              status: avail === 0 ? 'CHECKED_OUT' : 'AVAILABLE',
              condition: 'GOOD',
              subjects: Array.isArray(raw.subjects)
                ? raw.subjects
                : typeof raw.Subjects === 'string'
                ? raw.Subjects.split(/[;,]/).map((s: string) => s.trim()).filter(Boolean)
                : undefined,
              description: raw.description || raw.Description ? String(raw.description || raw.Description).trim() : undefined,
              resourceUrl: raw.resourceUrl || raw.ResourceUrl ? String(raw.resourceUrl || raw.ResourceUrl).trim() : undefined,
              donorOrSource: raw.donorOrSource || raw.DonorOrSource ? String(raw.donorOrSource || raw.DonorOrSource).trim() : undefined,
              courseTags: raw.courseTags || raw.CourseTags ? String(raw.courseTags || raw.CourseTags).trim() : undefined,
              acquiredDate: todayIso,
              addedBy: currentUserName,
              createdAtIso: iso,
              createdAtMs: now + idx,
              updatedAtIso: iso,
              updatedAtMs: now + idx
            };
          });
      } else {
        const buffer = await file.arrayBuffer();
        const wb = XLSX.read(buffer, { type: 'array' });
        const sheet = wb.Sheets[wb.SheetNames[0]];
        const rows = XLSX.utils.sheet_to_json<Record<string, any>>(sheet, { defval: '' });
        importedBooks = rows
          .filter((r) => String(r.Title || r.title || r['ርዕስ'] || '').trim().length > 0)
          .map((r, idx) => {
            const title = String(r.Title || r.title || r['ርዕስ']).trim();
            const titleEn = String(r.TitleEn || r.titleEn || '').trim();
            const author = String(r.Author || r.author || r['ደራሲ'] || 'Unknown Author').trim();
            const yr = String(r.PublicationYear || r.Year || r.publicationYear || r['ዓመት'] || '').trim();
            const cat = resolveCategoryFromText(String(r.Category || r.category || r['ዘርፍ'] || title));
            const sug = suggestLibraryCallNumber(cat, author, yr);
            const acc = String(r.AccessionNo || r.accessionNo || r['መዝገብ ቁጥር'] || '').trim() || `WES-LIB-${String(nextAccNum++).padStart(4, '0')}`;
            const total = Math.max(1, parseInt(String(r.TotalCopies || r.Copies || r.totalCopies || '1'), 10) || 1);
            const rawLang = String(r.Language || r.language || '').trim().toLowerCase();
            const langVal: LibraryBookLanguage = (['am', 'en', 'gz', 'el', 'he', 'multi'].includes(rawLang)
              ? rawLang
              : /[\u1200-\u137F]/.test(title)
              ? 'am'
              : 'en') as LibraryBookLanguage;
            const rawFmt = String(r.Format || r.format || '').trim().toUpperCase();
            const fmt: LibraryBookFormat = (['HARDCOVER', 'PAPERBACK', 'REFERENCE_ONLY', 'DIGITAL_PDF', 'AUDIO'].includes(rawFmt)
              ? rawFmt
              : 'PAPERBACK') as LibraryBookFormat;
            const subjectsRaw = String(r.Subjects || r.subjects || '');
            const subjects = subjectsRaw
              .split(/[;,]/)
              .map((s) => s.trim())
              .filter(Boolean)
              .slice(0, 10);

            return {
              id: `lib_${now}_${idx}_${Math.random().toString(36).slice(2, 6)}`,
              accessionNo: acc,
              callNumber: String(r.CallNumber || r.callNumber || sug.callNumber).trim(),
              deweyCode: String(r.DeweyCode || r.deweyCode || sug.deweyCode).trim(),
              lcClass: String(r.LCClass || r.lcClass || sug.lcClass).trim(),
              category: cat,
              title,
              titleEn: titleEn || undefined,
              author,
              coAuthors: String(r.CoAuthors || r.coAuthors || '').trim() || undefined,
              publisher: String(r.Publisher || r.publisher || '').trim() || undefined,
              publicationYear: yr || undefined,
              edition: String(r.Edition || r.edition || '').trim() || undefined,
              isbn: String(r.ISBN || r.isbn || '').trim() || undefined,
              language: langVal,
              pages: parseInt(String(r.Pages || r.pages || ''), 10) || undefined,
              format: fmt,
              shelfLocation: String(r.ShelfLocation || r.shelfLocation || sug.shelfLocation).trim(),
              totalCopies: total,
              availableCopies: total,
              status: fmt === 'REFERENCE_ONLY' ? 'REFERENCE_ONLY' : 'AVAILABLE',
              condition: 'GOOD',
              subjects: subjects.length > 0 ? subjects : undefined,
              description: String(r.Description || r.description || '').trim() || undefined,
              resourceUrl: String(r.ResourceUrl || r.resourceUrl || '').trim() || undefined,
              donorOrSource: String(r.DonorOrSource || r.donorOrSource || '').trim() || undefined,
              courseTags: String(r.CourseTags || r.courseTags || '').trim() || undefined,
              acquiredDate: todayIso,
              addedBy: currentUserName,
              createdAtIso: iso,
              createdAtMs: now + idx,
              updatedAtIso: iso,
              updatedAtMs: now + idx
            };
          });
      }

      if (importedBooks.length === 0) {
        showNotify?.(
          t('በተመረጠው ፋይል ውስጥ ሊጫን የሚችል መጽሐፍ አልተገኘም!', 'No valid books found in the uploaded file!'),
          'warning'
        );
      } else {
        await onBatchImportBooks(importedBooks);
        setSubTab('catalog');
      }
    } catch (err: any) {
      showNotify?.(
        t(`ፋይሉን ማንበብ አልተቻለም፦ ${err?.message || err}`, `Failed to parse file: ${err?.message || err}`),
        'error'
      );
    } finally {
      setIsImporting(false);
      if (bulkInputRef.current) bulkInputRef.current.value = '';
    }
  };

  return (
    <div className="space-y-5">
      {/* Header Banner */}
      <div className="bg-white border border-slate-200 rounded-3xl p-4 sm:p-6 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <div className="p-3 bg-emerald-900 text-amber-300 rounded-2xl shrink-0">
            <Library className="w-6 h-6" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-lg sm:text-xl font-black text-slate-900">
                {t('የመጽሐፍ ቅዱስ ትምህርት ቤት ላይብረሪ (Bible School Library)', 'Bible School Theological Library & Catalog')}
              </h2>
              <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-lg bg-slate-100 text-slate-700 border border-slate-200">
                Dewey 220–299 &amp; LC BS/BR/BT/BV
              </span>
            </div>
            <p className="text-xs sm:text-sm text-slate-500 mt-1">
              {t(
                'በመጽሐፍ ቅዱስ ትምህርት ቤቶች የላይብረሪ ካታሎግ ስታንዳርድ መሰረት የተደራጀ የብዙ መጽሐፍት ማከማቻና የውሰት መዝገብ',
                'Standardized theological catalog supporting thousands of volumes, Dewey/LC call numbers, and book circulation.'
              )}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {canManageLibrary && (
            <>
              <button
                type="button"
                onClick={() => openAddBookModal()}
                className="min-h-[42px] px-4 py-2 rounded-xl bg-emerald-800 hover:bg-emerald-900 text-white text-xs font-bold flex items-center gap-1.5 shadow-xs cursor-pointer whitespace-nowrap shrink-0"
              >
                <Plus className="w-4 h-4" />
                <span>{t('አዲስ መጽሐፍ መዝግብ', 'Catalog New Book')}</span>
              </button>
              <button
                type="button"
                onClick={() => openIssueLoanModal()}
                className="min-h-[42px] px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-extrabold flex items-center gap-1.5 shadow-xs cursor-pointer whitespace-nowrap shrink-0"
              >
                <ArrowLeftRight className="w-4 h-4" />
                <span>{t('መጽሐፍ አውስ', 'Issue Loan')}</span>
              </button>
            </>
          )}
          <button
            type="button"
            onClick={() => printElementDirectly('printable-library-catalog', { orientation: 'landscape' })}
            className="min-h-[42px] px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-300 text-xs font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Printer className="w-4 h-4" />
            <span>{t('ካታሎግ አትም', 'Print Catalog')}</span>
          </button>
        </div>
      </div>

      {/* Summary Metric Strip (Tabular Figures) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white border border-slate-200 rounded-2xl p-3.5 sm:p-4">
          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
            {t('የተመዘገቡ ርዕሶች (Titles)', 'Cataloged Titles')}
          </p>
          <p className="text-2xl font-black text-slate-900 mt-1 tabular-nums">{stats.totalTitles}</p>
          <p className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
            {t('በ13 ቲዎሎጂካል ዘርፎች', 'Across 13 theological classes')}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-3.5 sm:p-4">
          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
            {t('ጠቅላላ ቅጂዎች / የሚገኙ', 'Copies Available / Total')}
          </p>
          <p className="text-2xl font-black text-emerald-800 mt-1 tabular-nums">
            {stats.availableCopies} <span className="text-sm font-bold text-slate-400">/ {stats.totalCopies}</span>
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
            {stats.digitalCount} {t('ዲጂታል ፒዲኤፍ/ኢ-መጽሐፍት', 'digital e-book links')}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-3.5 sm:p-4">
          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
            {canManageLibrary
              ? t('በውሰት ላይ ያሉ (Active Loans)', 'Active Checkouts')
              : t('የተዋስኳቸው መጽሐፍት', 'My Active Loans')}
          </p>
          <p className="text-2xl font-black text-amber-700 mt-1 tabular-nums">
            {canManageLibrary ? stats.activeLoansCount : stats.myLoansCount}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">
            {t('መደበኛ የውሰት ጊዜ፡ 14 ቀናት', 'Standard loan term: 14 days')}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-3.5 sm:p-4">
          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
            {t('ጊዜያቸው ያለፈባቸው (Overdue)', 'Overdue Returns')}
          </p>
          <p
            className={`text-2xl font-black mt-1 tabular-nums ${
              stats.overdueLoansCount > 0 ? 'text-rose-700' : 'text-slate-800'
            }`}
          >
            {stats.overdueLoansCount}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">
            {stats.overdueLoansCount > 0
              ? t('ተመላሽ ክትትል የሚያስፈልጋቸው', 'Needs return follow-up')
              : t('ሁሉም በሰዓቱ የተያዙ ናቸው', 'All returns on schedule')}
          </p>
        </div>
      </div>

      {/* Sub-navigation Tabs */}
      <div className="bg-white border border-slate-200 rounded-2xl p-1.5 flex items-center gap-1.5 overflow-x-auto no-scrollbar">
        <button
          type="button"
          onClick={() => setSubTab('catalog')}
          className={`min-h-[42px] px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
            subTab === 'catalog'
              ? 'bg-emerald-800 text-white'
              : 'text-slate-700 hover:bg-slate-100'
          }`}
        >
          <BookOpen className="w-4 h-4" />
          <span>{t('የመጽሐፍት ካታሎግ', 'Book Catalog')} ({books.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setSubTab('circulation')}
          className={`min-h-[42px] px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
            subTab === 'circulation'
              ? 'bg-emerald-800 text-white'
              : 'text-slate-700 hover:bg-slate-100'
          }`}
        >
          <ArrowLeftRight className="w-4 h-4" />
          <span>
            {canManageLibrary
              ? t('የውሰትና መመለሻ መዝገብ', 'Circulation (Issue & Return)')
              : t('የተዋስኳቸው መጽሐፍት', 'My Borrowed Books')}
          </span>
          {(canManageLibrary ? stats.activeLoansCount : stats.myLoansCount) > 0 && (
            <span className="px-1.5 py-0.5 rounded-full text-[10px] font-black bg-amber-400 text-slate-950 tabular-nums">
              {canManageLibrary ? stats.activeLoansCount : stats.myLoansCount}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => setSubTab('standards')}
          className={`min-h-[42px] px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
            subTab === 'standards'
              ? 'bg-emerald-800 text-white'
              : 'text-slate-700 hover:bg-slate-100'
          }`}
        >
          <Compass className="w-4 h-4" />
          <span>{t('የመጽሐፍ ቅዱስ ት/ቤት ስታንዳርድ (Dewey / LC)', 'Bible School Cataloging Standard')}</span>
        </button>

        {canManageLibrary && (
          <button
            type="button"
            onClick={() => setSubTab('bulk')}
            className={`min-h-[42px] px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              subTab === 'bulk'
                ? 'bg-emerald-800 text-white'
                : 'text-slate-700 hover:bg-slate-100'
            }`}
          >
            <FileSpreadsheet className="w-4 h-4" />
            <span>{t('ብዙ መጽሐፍት መጫኛ / ማውረጃ', 'Bulk Import & Backup')}</span>
          </button>
        )}
      </div>

      {/* TAB 1: CATALOG */}
      {subTab === 'catalog' && (
        <div className="space-y-4">
          {/* Empty-state Starter Helper */}
          {books.length === 0 && (
            <div className="bg-amber-50/70 border border-amber-200 rounded-3xl p-6 text-center space-y-3">
              <div className="w-12 h-12 rounded-2xl bg-amber-100 text-amber-900 mx-auto flex items-center justify-center">
                <BookMarked className="w-6 h-6" />
              </div>
              <h3 className="text-base font-black text-slate-900">
                {t('የላይብረሪ ካታሎጉ ገና ባዶ ነው', 'The Bible School Library Catalog Is Empty')}
              </h3>
              <p className="text-xs text-slate-600 max-w-xl mx-auto">
                {canManageLibrary
                  ? t(
                      'መጽሐፍትን በአንድ ጊዜ ለመጀመር ከታች ያለውን «መደበኛ የመጽሐፍ ቅዱስ ት/ቤት 18 መጽሐፍትን ጫን» የሚለውን ይጫኑ፣ ወይም በኤክሴል በጥቅል ያስገቡ።',
                      'Load our 18 curated standard Bible College & Seminary core textbooks in one click, add individual books, or bulk-import hundreds of titles via Excel.'
                    )
                  : t(
                      'አስተዳደሩ መጽሐፍትን ወደ ላይብረሪው ካታሎግ ሲያስገባ እዚህ ተደርድረው ይታያሉ።',
                      'Books cataloged by the administration or librarian will appear here.'
                    )}
              </p>
              {canManageLibrary && (
                <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
                  <button
                    type="button"
                    disabled={isImporting}
                    onClick={handleLoadStarterCatalog}
                    className="min-h-[44px] px-4 py-2 rounded-xl bg-emerald-800 hover:bg-emerald-900 text-white text-xs font-bold flex items-center gap-2 cursor-pointer disabled:opacity-60"
                  >
                    <Sparkles className="w-4 h-4 text-amber-300" />
                    <span>{t('መደበኛ 18 የመጽሐፍ ቅዱስ ት/ቤት መጽሐፍትን ጫን', 'Load 18 Standard Bible School Core Books')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => openAddBookModal()}
                    className="min-h-[44px] px-4 py-2 rounded-xl bg-white border border-slate-300 hover:bg-slate-50 text-slate-800 text-xs font-bold flex items-center gap-2 cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    <span>{t('አዲስ መጽሐፍ መዝግብ', 'Add Single Book')}</span>
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Filter Bar */}
          {books.length > 0 && (
            <div className="bg-white border border-slate-200 rounded-2xl p-3.5 sm:p-4 space-y-3">
              <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5">
                <div className="md:col-span-5 relative">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={searchTerm}
                    onChange={(e) => {
                      setSearchTerm(e.target.value);
                      setCurrentPage(1);
                    }}
                    placeholder={t(
                      'በርዕስ፣ በደራሲ፣ በCall No.፣ በመዝገብ ቁጥር፣ በISBN ወይም በኮርስ ኮድ ይፈልጉ...',
                      'Search title, author, Call No., Accession No., ISBN, shelf, or course...'
                    )}
                    className="w-full min-h-[42px] pl-10 pr-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-700"
                  />
                </div>

                <div className="md:col-span-3">
                  <select
                    value={categoryFilter}
                    onChange={(e) => {
                      setCategoryFilter(e.target.value as 'ALL' | LibraryCategoryId);
                      setCurrentPage(1);
                    }}
                    className="w-full min-h-[42px] px-3 py-2 text-xs font-semibold bg-slate-50 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-700 cursor-pointer"
                  >
                    <option value="ALL">{t('ሁሉም የትምህርት ዘርፎች (All Subjects)', 'All Theological Categories')}</option>
                    {BIBLE_LIBRARY_CATEGORIES.map((c) => (
                      <option key={c.id} value={c.id}>
                        {lang === 'en' ? `${c.deweyDefault} — ${c.nameEn}` : `${c.deweyDefault} — ${c.nameAm}`}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="md:col-span-2">
                  <select
                    value={languageFilter}
                    onChange={(e) => {
                      setLanguageFilter(e.target.value as 'ALL' | LibraryBookLanguage);
                      setCurrentPage(1);
                    }}
                    className="w-full min-h-[42px] px-3 py-2 text-xs font-semibold bg-slate-50 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-700 cursor-pointer"
                  >
                    <option value="ALL">{t('ሁሉም ቋንቋዎች', 'All Languages')}</option>
                    {(Object.keys(LIBRARY_LANGUAGE_LABELS) as LibraryBookLanguage[]).map((lk) => (
                      <option key={lk} value={lk}>
                        {lang === 'en' ? LIBRARY_LANGUAGE_LABELS[lk].en : LIBRARY_LANGUAGE_LABELS[lk].am}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="md:col-span-2 flex items-center gap-2">
                  <select
                    value={availabilityFilter}
                    onChange={(e) => {
                      setAvailabilityFilter(e.target.value as typeof availabilityFilter);
                      setCurrentPage(1);
                    }}
                    className="w-full min-h-[42px] px-2.5 py-2 text-xs font-semibold bg-slate-50 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-700 cursor-pointer"
                  >
                    <option value="ALL">{t('ሁሉም ሁኔታ', 'All Status')}</option>
                    <option value="AVAILABLE">{t('ለውሰት ዝግጁ', 'Available')}</option>
                    <option value="CHECKED_OUT">{t('ተውሷል', 'Checked Out')}</option>
                    <option value="REFERENCE_ONLY">{t('ለውስጥ ንባብ ብቻ', 'Reference Only')}</option>
                    <option value="DIGITAL">{t('ዲጂታል / ፒዲኤፍ', 'Digital / PDF')}</option>
                  </select>

                  <div className="flex border border-slate-300 rounded-xl overflow-hidden shrink-0">
                    <button
                      type="button"
                      onClick={() => setViewMode('table')}
                      title={t('ሰንጠረዥ እይታ', 'Table View')}
                      className={`min-h-[40px] px-2.5 flex items-center justify-center cursor-pointer ${
                        viewMode === 'table' ? 'bg-emerald-800 text-white' : 'bg-white text-slate-600 hover:bg-slate-100'
                      }`}
                    >
                      <List className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setViewMode('grid')}
                      title={t('ካርድ እይታ', 'Shelf Card View')}
                      className={`min-h-[40px] px-2.5 flex items-center justify-center cursor-pointer ${
                        viewMode === 'grid' ? 'bg-emerald-800 text-white' : 'bg-white text-slate-600 hover:bg-slate-100'
                      }`}
                    >
                      <LayoutGrid className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 pt-1 border-t border-slate-100">
                <span className="tabular-nums">
                  {t(
                    `ከ${books.length} መጻሕፍት ${filteredBooks.length} ተገኝተዋል`,
                    `Showing ${filteredBooks.length} of ${books.length} cataloged titles`
                  )}
                </span>
                <div className="flex items-center gap-2">
                  <span>{t('በገጽ ብዛት:', 'Per page:')}</span>
                  {ITEMS_PER_PAGE_OPTIONS.map((sz) => (
                    <button
                      key={sz}
                      type="button"
                      onClick={() => {
                        setPageSize(sz);
                        setCurrentPage(1);
                      }}
                      className={`px-2.5 py-1 rounded-lg text-xs font-bold tabular-nums cursor-pointer ${
                        pageSize === sz ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                      }`}
                    >
                      {sz}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* Table View */}
          {books.length > 0 && viewMode === 'table' && (
            <div id="printable-library-catalog" className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
              <div className="hidden print:block p-4 border-b border-slate-300 text-center">
                <h1 className="text-lg font-black">Birbir City Kale Heywet Church Bible Training School — Library Catalog</h1>
                <p className="text-xs text-slate-600">Standard Dewey (220–299) &amp; Library of Congress (BS/BR/BT/BV) Inventory · Printed {todayIso}</p>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-[11px] uppercase tracking-wider text-slate-600">
                      <th className="py-3 px-3.5 font-bold whitespace-nowrap">{t('መዝገብ & Call No.', 'Acc. & Call No.')}</th>
                      <th className="py-3 px-3.5 font-bold">{t('ርዕስ እና ደራሲ', 'Title & Author')}</th>
                      <th className="py-3 px-3.5 font-bold whitespace-nowrap">{t('ዘርፍ / መደርደሪያ', 'Subject & Shelf')}</th>
                      <th className="py-3 px-3.5 font-bold whitespace-nowrap">{t('ቋንቋ / ዓይነት', 'Lang & Format')}</th>
                      <th className="py-3 px-3.5 font-bold text-right whitespace-nowrap">{t('ቅጂዎች', 'Copies')}</th>
                      <th className="py-3 px-3.5 font-bold whitespace-nowrap">{t('ሁኔታ', 'Status')}</th>
                      <th className="py-3 px-3.5 font-bold text-right whitespace-nowrap no-print">{t('ተግባር', 'Actions')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {paginatedBooks.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="py-10 text-center text-slate-500">
                          {t('በዚህ ማጣሪያ የተገኘ መጽሐፍ የለም።', 'No books match your current search or filter.')}
                        </td>
                      </tr>
                    ) : (
                      paginatedBooks.map((book) => {
                        const catMeta = getLibraryCategoryMeta(book.category);
                        const isRef = book.format === 'REFERENCE_ONLY' || book.status === 'REFERENCE_ONLY';
                        const statusColor = isRef
                          ? 'bg-amber-50 text-amber-900 border-amber-200'
                          : book.availableCopies > 0
                          ? 'bg-emerald-50 text-emerald-900 border-emerald-200'
                          : 'bg-rose-50 text-rose-900 border-rose-200';
                        return (
                          <tr key={book.id} className="hover:bg-slate-50/80 transition-colors">
                            <td className="py-2.5 px-3.5 align-top whitespace-nowrap">
                              <div className="font-mono font-bold text-slate-900 tabular-nums">{book.accessionNo}</div>
                              <div className="font-mono text-[11px] text-emerald-800 font-semibold mt-0.5 tabular-nums">
                                {book.callNumber}
                              </div>
                            </td>
                            <td className="py-2.5 px-3.5 align-top min-w-[240px]">
                              <button
                                type="button"
                                onClick={() => setInspectingBook(book)}
                                className="text-left font-bold text-slate-900 hover:text-emerald-800 cursor-pointer block"
                              >
                                {book.title}
                              </button>
                              {book.titleEn && book.titleEn !== book.title && (
                                <div className="text-[11px] text-slate-500">{book.titleEn}</div>
                              )}
                              <div className="text-[11px] text-slate-600 mt-0.5">
                                {book.author}
                                {book.publicationYear ? ` · ${book.publicationYear}` : ''}
                                {book.isbn ? ` · ISBN ${book.isbn}` : ''}
                              </div>
                              {book.courseTags && (
                                <div className="mt-1 inline-flex items-center gap-1 text-[10px] font-mono font-semibold text-indigo-800 bg-indigo-50 border border-indigo-200 px-1.5 py-0.5 rounded">
                                  <Tag className="w-2.5 h-2.5" />
                                  <span>{book.courseTags}</span>
                                </div>
                              )}
                            </td>
                            <td className="py-2.5 px-3.5 align-top whitespace-nowrap">
                              <div className="font-semibold text-slate-800">
                                {lang === 'en' ? catMeta.nameEn : catMeta.nameAm}
                              </div>
                              <div className="text-[11px] text-slate-500 mt-0.5 font-mono">
                                📍 {book.shelfLocation}
                              </div>
                            </td>
                            <td className="py-2.5 px-3.5 align-top whitespace-nowrap">
                              <div className="font-semibold text-slate-800">
                                {lang === 'en'
                                  ? LIBRARY_LANGUAGE_LABELS[book.language].en
                                  : LIBRARY_LANGUAGE_LABELS[book.language].am}
                              </div>
                              <div className="text-[11px] text-slate-500 mt-0.5">
                                {lang === 'en'
                                  ? LIBRARY_FORMAT_LABELS[book.format].en
                                  : LIBRARY_FORMAT_LABELS[book.format].am}
                              </div>
                            </td>
                            <td className="py-2.5 px-3.5 align-top text-right whitespace-nowrap font-mono tabular-nums">
                              <span className="font-black text-slate-900">{book.availableCopies}</span>
                              <span className="text-slate-400"> / {book.totalCopies}</span>
                            </td>
                            <td className="py-2.5 px-3.5 align-top whitespace-nowrap">
                              <span className={`inline-flex px-2 py-0.5 rounded-lg border text-[10px] font-bold ${statusColor}`}>
                                {lang === 'en'
                                  ? LIBRARY_STATUS_LABELS[book.status].en
                                  : LIBRARY_STATUS_LABELS[book.status].am}
                              </span>
                            </td>
                            <td className="py-2.5 px-3.5 align-top text-right whitespace-nowrap no-print">
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => setInspectingBook(book)}
                                  title={t('ዝርዝር ይመልከቱ', 'View Details')}
                                  className="min-h-[34px] px-2 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer"
                                >
                                  <Eye className="w-3.5 h-3.5" />
                                </button>
                                {book.resourceUrl && (
                                  <a
                                    href={book.resourceUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    title={t('ዲጂታል ቅጂ ክፈት', 'Open Digital PDF/Resource')}
                                    className="min-h-[34px] px-2 py-1 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border border-indigo-200 inline-flex items-center gap-1 text-[11px] font-bold"
                                  >
                                    <ExternalLink className="w-3.5 h-3.5" />
                                  </a>
                                )}
                                {canManageLibrary && (
                                  <>
                                    {!isRef && book.availableCopies > 0 && (
                                      <button
                                        type="button"
                                        onClick={() => openIssueLoanModal(book)}
                                        title={t('ለተማሪ/መምህር አውስ', 'Issue Loan')}
                                        className="min-h-[34px] px-2 py-1 rounded-lg bg-amber-100 hover:bg-amber-200 text-amber-950 text-[11px] font-bold cursor-pointer"
                                      >
                                        {t('አውስ', 'Loan')}
                                      </button>
                                    )}
                                    <button
                                      type="button"
                                      onClick={() => openEditBookModal(book)}
                                      title={t('አርም', 'Edit')}
                                      className="min-h-[34px] px-2 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer"
                                    >
                                      <Edit3 className="w-3.5 h-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setConfirmDeleteBook(book)}
                                      title={t('ሰርዝ', 'Delete')}
                                      className="min-h-[34px] px-2 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 cursor-pointer"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  </>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Grid Card View */}
          {books.length > 0 && viewMode === 'grid' && (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
              {paginatedBooks.map((book) => {
                const catMeta = getLibraryCategoryMeta(book.category);
                const isRef = book.format === 'REFERENCE_ONLY' || book.status === 'REFERENCE_ONLY';
                return (
                  <div
                    key={book.id}
                    className="bg-white border border-slate-200 rounded-2xl p-4 flex flex-col justify-between gap-3"
                  >
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2 text-[11px]">
                        <span className="font-mono font-bold text-emerald-900 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-lg tabular-nums">
                          {book.callNumber}
                        </span>
                        <span className="font-mono text-slate-500 tabular-nums">{book.accessionNo}</span>
                      </div>
                      <h4
                        onClick={() => setInspectingBook(book)}
                        className="font-black text-sm text-slate-900 hover:text-emerald-800 cursor-pointer line-clamp-2"
                      >
                        {book.title}
                      </h4>
                      <p className="text-xs text-slate-600 font-medium">{book.author}</p>
                      <div className="flex flex-wrap gap-1.5 text-[11px] text-slate-600 pt-1">
                        <span className="bg-slate-100 px-2 py-0.5 rounded-md font-semibold">
                          {lang === 'en' ? catMeta.nameEn : catMeta.nameAm}
                        </span>
                        <span className="bg-slate-100 px-2 py-0.5 rounded-md font-mono">
                          📍 {book.shelfLocation}
                        </span>
                        <span className="bg-slate-100 px-2 py-0.5 rounded-md tabular-nums">
                          {book.availableCopies}/{book.totalCopies} {t('ቅጂ', 'copies')}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-2.5 border-t border-slate-100">
                      <button
                        type="button"
                        onClick={() => setInspectingBook(book)}
                        className="text-xs font-bold text-slate-700 hover:text-emerald-800 flex items-center gap-1 cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>{t('ዝርዝር እይ', 'Details')}</span>
                      </button>

                      <div className="flex items-center gap-1.5">
                        {book.resourceUrl && (
                          <a
                            href={book.resourceUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="px-2.5 py-1 rounded-lg bg-indigo-50 text-indigo-800 border border-indigo-200 text-[11px] font-bold flex items-center gap-1"
                          >
                            <ExternalLink className="w-3 h-3" />
                            <span>PDF</span>
                          </a>
                        )}
                        {canManageLibrary && !isRef && book.availableCopies > 0 && (
                          <button
                            type="button"
                            onClick={() => openIssueLoanModal(book)}
                            className="px-2.5 py-1 rounded-lg bg-amber-100 hover:bg-amber-200 text-amber-950 text-[11px] font-bold cursor-pointer"
                          >
                            {t('አውስ', 'Loan')}
                          </button>
                        )}
                        {canManageLibrary && (
                          <button
                            type="button"
                            onClick={() => openEditBookModal(book)}
                            className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Pagination */}
          {filteredBooks.length > pageSize && (
            <div className="flex items-center justify-between bg-white border border-slate-200 rounded-2xl px-4 py-2.5 text-xs">
              <span className="text-slate-600 tabular-nums">
                {t(`ገጽ ${safePage} ከ ${totalPages}`, `Page ${safePage} of ${totalPages}`)}
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={safePage <= 1}
                  onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                  className="min-h-[36px] px-3 py-1 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-40 cursor-pointer flex items-center gap-1 font-bold"
                >
                  <ChevronLeft className="w-4 h-4" />
                  <span>{t('ቀዳሚ', 'Prev')}</span>
                </button>
                <button
                  type="button"
                  disabled={safePage >= totalPages}
                  onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                  className="min-h-[36px] px-3 py-1 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-40 cursor-pointer flex items-center gap-1 font-bold"
                >
                  <span>{t('ቀጣይ', 'Next')}</span>
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: CIRCULATION */}
      {subTab === 'circulation' && (
        <div className="space-y-4">
          <div className="bg-white border border-slate-200 rounded-2xl p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: 'ACTIVE', am: 'በውሰት ላይ ያሉ', en: 'Active Loans' },
                  { id: 'OVERDUE', am: 'ጊዜያቸው ያለፈባቸው', en: 'Overdue' },
                  { id: 'RETURNED', am: 'የተመለሱ', en: 'Returned History' },
                  { id: 'ALL', am: 'ሁሉም መዝገብ', en: 'All Records' }
                ] as const
              ).map((tabItem) => (
                <button
                  key={tabItem.id}
                  type="button"
                  onClick={() => setLoanFilter(tabItem.id)}
                  className={`min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer whitespace-nowrap ${
                    loanFilter === tabItem.id
                      ? 'bg-emerald-800 text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  {lang === 'en' ? tabItem.en : tabItem.am}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2">
              <div className="relative flex-1 sm:w-64">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={loanSearch}
                  onChange={(e) => setLoanSearch(e.target.value)}
                  placeholder={t('በመጽሐፍ ወይም በተዋሽ ስም ፈልግ...', 'Search book or borrower...')}
                  className="w-full min-h-[38px] pl-9 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-700"
                />
              </div>
              {canManageLibrary && (
                <button
                  type="button"
                  onClick={() => openIssueLoanModal()}
                  className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-extrabold flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Plus className="w-4 h-4" />
                  <span>{t('አዲስ ውሰት', 'New Loan')}</span>
                </button>
              )}
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-[11px] uppercase tracking-wider text-slate-600">
                    <th className="py-3 px-3.5 font-bold">{t('መጽሐፍ', 'Book')}</th>
                    <th className="py-3 px-3.5 font-bold">{t('ተዋሽ (Borrower)', 'Borrower')}</th>
                    <th className="py-3 px-3.5 font-bold whitespace-nowrap">{t('የተዋሰበት ቀን', 'Borrowed')}</th>
                    <th className="py-3 px-3.5 font-bold whitespace-nowrap">{t('መመለሻ ቀን', 'Due Date')}</th>
                    <th className="py-3 px-3.5 font-bold whitespace-nowrap">{t('ሁኔታ', 'Status')}</th>
                    {canManageLibrary && (
                      <th className="py-3 px-3.5 font-bold text-right whitespace-nowrap">{t('ተግባር', 'Action')}</th>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {visibleLoans.length === 0 ? (
                    <tr>
                      <td colSpan={canManageLibrary ? 6 : 5} className="py-10 text-center text-slate-500">
                        {t('ምንም የውሰት መዝገብ የለም።', 'No circulation records match this filter.')}
                      </td>
                    </tr>
                  ) : (
                    visibleLoans.map((loan) => {
                      const isOverdue = loan.status !== 'RETURNED' && loan.dueDate < todayIso;
                      return (
                        <tr key={loan.id} className="hover:bg-slate-50/70">
                          <td className="py-2.5 px-3.5">
                            <div className="font-bold text-slate-900">{loan.bookTitle}</div>
                            <div className="text-[11px] font-mono text-slate-500 tabular-nums">
                              {loan.accessionNo} · {loan.callNumber}
                            </div>
                          </td>
                          <td className="py-2.5 px-3.5">
                            <div className="font-bold text-slate-900">{loan.borrowerName}</div>
                            <div className="text-[11px] text-slate-500">
                              {loan.borrowerType === 'STUDENT'
                                ? t('ተማሪ', 'Student')
                                : loan.borrowerType === 'TEACHER'
                                ? t('መምህር', 'Instructor')
                                : t('ሰራተኛ', 'Staff')}
                              {loan.borrowerCode ? ` · ${loan.borrowerCode}` : ''}
                              {loan.program ? ` (${formatProgram(loan.program, lang)})` : ''}
                            </div>
                          </td>
                          <td className="py-2.5 px-3.5 font-mono tabular-nums text-slate-700">
                            {loan.borrowedAtDate}
                          </td>
                          <td className="py-2.5 px-3.5 font-mono tabular-nums">
                            <span className={isOverdue ? 'text-rose-700 font-bold' : 'text-slate-700'}>
                              {loan.dueDate}
                            </span>
                            {loan.returnedAtDate && (
                              <div className="text-[11px] text-emerald-700">
                                {t('ተመለሰ:', 'Ret:')} {loan.returnedAtDate}
                              </div>
                            )}
                          </td>
                          <td className="py-2.5 px-3.5 whitespace-nowrap">
                            {loan.status === 'RETURNED' ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-emerald-50 text-emerald-800 border border-emerald-200 text-[10px] font-bold">
                                <CheckCircle2 className="w-3 h-3" />
                                <span>{t('ተመልሷል', 'Returned')}</span>
                              </span>
                            ) : isOverdue ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-rose-50 text-rose-800 border border-rose-200 text-[10px] font-bold">
                                <AlertTriangle className="w-3 h-3" />
                                <span>{t('ጊዜው ያለፈበት', 'Overdue')}</span>
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-amber-50 text-amber-900 border border-amber-200 text-[10px] font-bold">
                                <Clock className="w-3 h-3" />
                                <span>{t('በውሰት ላይ', 'Checked Out')}</span>
                              </span>
                            )}
                          </td>
                          {canManageLibrary && (
                            <td className="py-2.5 px-3.5 text-right whitespace-nowrap">
                              <div className="inline-flex items-center gap-1.5">
                                {loan.status !== 'RETURNED' && (
                                  <button
                                    type="button"
                                    onClick={() => handleReturnLoanClick(loan)}
                                    className="min-h-[34px] px-2.5 py-1 rounded-lg bg-emerald-800 hover:bg-emerald-900 text-white text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                                  >
                                    <RotateCcw className="w-3 h-3" />
                                    <span>{t('መልስ', 'Return')}</span>
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteLoan(loan)}
                                  className="min-h-[34px] px-2 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 cursor-pointer"
                                  title={t('ሰርዝ', 'Delete Record')}
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </td>
                          )}
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: BIBLE SCHOOL CATALOG STANDARDS */}
      {subTab === 'standards' && (
        <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
          <div className="p-4 sm:p-5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h3 className="text-sm sm:text-base font-black text-slate-900">
                {t(
                  'የመጽሐፍ ቅዱስ ትምህርት ቤቶች ዓለም አቀፍ የላይብረሪ ካታሎግ ስታንዳርድ (Dewey 200–299 & LC BS–BX)',
                  'Bible College & Seminary Library Classification Schema (Dewey & Library of Congress)'
                )}
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                {t(
                  'እያንዳንዱ መጽሐፍ በዲዊ ዴሲማል (Dewey) እና በላይብረሪ ኦፍ ኮንግረስ (LC) የመደርደሪያ ቁጥር ተለይቶ ይቀመጣል።',
                  'Each division maps subject matter to standardized Dewey Decimal and Library of Congress (BS/BR/BT/BV) shelf ranges.'
                )}
              </p>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] uppercase tracking-wider text-slate-600">
                  <th className="py-3 px-4 font-bold">{t('Dewey ቁጥር', 'Dewey Class')}</th>
                  <th className="py-3 px-4 font-bold">{t('LC ቁጥር', 'LC Class')}</th>
                  <th className="py-3 px-4 font-bold">{t('የትምህርት ዘርፍ', 'Theological Subject Division')}</th>
                  <th className="py-3 px-4 font-bold">{t('መደርደሪያ', 'Shelf')}</th>
                  <th className="py-3 px-4 font-bold text-right">{t('መጻሕፍት ብዛት', 'Titles Held')}</th>
                  <th className="py-3 px-4 font-bold text-right">{t('ክፈት', 'Browse')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {BIBLE_LIBRARY_CATEGORIES.map((cat) => {
                  const catBooks = books.filter((b) => b.category === cat.id);
                  const catCopies = catBooks.reduce((s, b) => s + (b.totalCopies || 0), 0);
                  return (
                    <tr key={cat.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4 font-mono font-bold text-emerald-900 tabular-nums whitespace-nowrap">
                        {cat.deweyRange}
                      </td>
                      <td className="py-3 px-4 font-mono font-bold text-indigo-900 tabular-nums whitespace-nowrap">
                        {cat.lcRange}
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-bold text-slate-900">
                          {lang === 'en' ? cat.nameEn : cat.nameAm}
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5">
                          {lang === 'en' ? cat.descriptionEn : cat.descriptionAm}
                        </div>
                      </td>
                      <td className="py-3 px-4 font-mono text-slate-700 whitespace-nowrap">
                        {cat.shelfDefault}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums whitespace-nowrap">
                        <span className="font-black text-slate-900">{catBooks.length}</span>
                        <span className="text-slate-400"> ({catCopies} {t('ቅጂ', 'cp')})</span>
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setCategoryFilter(cat.id);
                              setCurrentPage(1);
                              setSubTab('catalog');
                            }}
                            className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-[11px] font-bold cursor-pointer"
                          >
                            {t('እይ', 'Filter')}
                          </button>
                          {canManageLibrary && (
                            <button
                              type="button"
                              onClick={() => openAddBookModal(cat.id)}
                              className="px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-900 border border-emerald-200 text-[11px] font-bold cursor-pointer"
                            >
                              + {t('ጨምር', 'Add')}
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 4: BULK IMPORT & BACKUP */}
      {subTab === 'bulk' && canManageLibrary && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
            <div className="flex items-start gap-3">
              <div className="p-2.5 bg-emerald-50 text-emerald-800 rounded-xl border border-emerald-200 shrink-0">
                <Upload className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm font-black text-slate-900">
                  {t('በመቶዎች እና በሺዎች የሚቆጠሩ መጽሐፍትን በጥቅል መጫን (Bulk Import)', 'Bulk Catalog Import (Excel, CSV, or JSON)')}
                </h3>
                <p className="text-xs text-slate-500 mt-1">
                  {t(
                    'የመጽሐፍ ቅዱስ ትምህርት ቤቱን የመጽሐፍት ዝርዝር በኤክሴል (.xlsx) ወይም በJSON በአንድ ጊዜ ወደ ክላውድ ዳታቤዝ ያስገቡ። Call Number እና Dewey/LC ኮዶች ባዶ ከሆኑ በራሱ ይሞላሉ።',
                    'Upload hundreds or thousands of titles from Excel (.xlsx), CSV, or JSON. Missing Call Numbers & Dewey/LC codes are auto-assigned by subject.'
                  )}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap gap-2.5 pt-1">
              <button
                type="button"
                onClick={handleDownloadTemplate}
                className="min-h-[42px] px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-300 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-4 h-4" />
                <span>{t('የኤክሴል አብነት አውርድ (.xlsx)', 'Download Excel Template (.xlsx)')}</span>
              </button>

              <label className="min-h-[42px] px-4 py-2 rounded-xl bg-emerald-800 hover:bg-emerald-900 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer">
                <Upload className="w-4 h-4" />
                <span>{isImporting ? t('በመጫን ላይ...', 'Importing...') : t('ኤክሴል / CSV / JSON ፋይል ጫን', 'Upload Excel / CSV / JSON')}</span>
                <input
                  ref={bulkInputRef}
                  type="file"
                  accept=".xlsx,.xls,.csv,.json"
                  onChange={handleBulkFileChange}
                  disabled={isImporting}
                  className="hidden"
                />
              </label>
            </div>

            <div className="pt-3 border-t border-slate-100">
              <button
                type="button"
                disabled={isImporting}
                onClick={handleLoadStarterCatalog}
                className="min-h-[42px] px-4 py-2 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-950 border border-amber-300 text-xs font-bold flex items-center gap-2 cursor-pointer disabled:opacity-60"
              >
                <Sparkles className="w-4 h-4 text-amber-700" />
                <span>{t('መደበኛ 18 የመጽሐፍ ቅዱስ ት/ቤት መጽሐፍትን ጨምር', 'Load 18 Standard Bible School Core Textbooks')}</span>
              </button>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
            <div className="flex items-start gap-3">
              <div className="p-2.5 bg-indigo-50 text-indigo-800 rounded-xl border border-indigo-200 shrink-0">
                <Download className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm font-black text-slate-900">
                  {t('የካታሎግ መጠባበቂያ እና ኤክስፖርት (Export & Backup)', 'Catalog Export & Offline Backup')}
                </h3>
                <p className="text-xs text-slate-500 mt-1">
                  {t(
                    'ሙሉውን የላይብረሪ ካታሎግ፣ የመደርደሪያ ቁጥሮች እና የውሰት መዝገብ ወደ ኤክሴል ወይም JSON ፋይል ያውርዱ።',
                    'Download the entire Bible School catalog and circulation log as an Excel spreadsheet or JSON archive.'
                  )}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap gap-2.5 pt-1">
              <button
                type="button"
                onClick={handleExportCatalogExcel}
                className="min-h-[42px] px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <FileSpreadsheet className="w-4 h-4 text-emerald-400" />
                <span>{t('ካታሎግ በኤክሴል አውርድ (.xlsx)', 'Export Catalog (.xlsx)')}</span>
              </button>

              <button
                type="button"
                onClick={handleExportCatalogJson}
                className="min-h-[42px] px-4 py-2 rounded-xl bg-white hover:bg-slate-50 text-slate-800 border border-slate-300 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-4 h-4" />
                <span>{t('ሙሉ JSON መጠባበቂያ አውርድ', 'Download JSON Backup')}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ADD / EDIT BOOK MODAL */}
      {isBookModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
          <div className="bg-white rounded-3xl max-w-3xl w-full max-h-[92dvh] flex flex-col shadow-2xl border border-slate-200">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <BookOpen className="w-5 h-5 text-emerald-800" />
                <h3 className="text-base font-black text-slate-900">
                  {editingBook
                    ? t('የመጽሐፍ ካታሎግ መረጃ ማስተካከያ', 'Edit Library Catalog Entry')
                    : t('አዲስ መጽሐፍ በመጽሐፍ ቅዱስ ት/ቤት ስታንዳርድ መመዝገቢያ', 'Catalog New Book (Bible School Standard)')}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setIsBookModalOpen(false)}
                className="p-2 rounded-xl hover:bg-slate-100 text-slate-500 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmitBookForm} className="p-5 overflow-y-auto space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    {t('የመዝገብ ቁጥር (Accession No.) *', 'Accession No. *')}
                  </label>
                  <input
                    type="text"
                    required
                    value={formAccessionNo}
                    onChange={(e) => setFormAccessionNo(e.target.value)}
                    className="w-full min-h-[40px] px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl font-mono font-bold"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block font-bold text-slate-700 mb-1">
                    {t('የትምህርት ዘርፍ (Theological Category) *', 'Theological Subject Category *')}
                  </label>
                  <select
                    value={formCategory}
                    onChange={(e) => {
                      const nextCat = e.target.value as LibraryCategoryId;
                      setFormCategory(nextCat);
                      handleAutoSuggestCallNumber(nextCat, formAuthor, formYear);
                    }}
                    className="w-full min-h-[40px] px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl font-semibold cursor-pointer"
                  >
                    {BIBLE_LIBRARY_CATEGORIES.map((c) => (
                      <option key={c.id} value={c.id}>
                        {lang === 'en' ? `${c.deweyRange} | ${c.nameEn}` : `${c.deweyRange} | ${c.nameAm}`}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 bg-slate-50 border border-slate-200 rounded-2xl p-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Dewey Code</label>
                  <input
                    type="text"
                    value={formDeweyCode}
                    onChange={(e) => setFormDeweyCode(e.target.value)}
                    placeholder="220.6"
                    className="w-full min-h-[38px] px-2.5 py-1.5 bg-white border border-slate-300 rounded-xl font-mono"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">LC Class</label>
                  <input
                    type="text"
                    value={formLcClass}
                    onChange={(e) => setFormLcClass(e.target.value)}
                    placeholder="BS476"
                    className="w-full min-h-[38px] px-2.5 py-1.5 bg-white border border-slate-300 rounded-xl font-mono"
                  />
                </div>
                <div className="sm:col-span-2">
                  <div className="flex items-center justify-between mb-1">
                    <label className="font-bold text-slate-700">{t('Call Number *', 'Call Number *')}</label>
                    <button
                      type="button"
                      onClick={() => handleAutoSuggestCallNumber()}
                      className="text-[11px] font-bold text-emerald-800 hover:underline cursor-pointer"
                    >
                      {t('በራሱ አመንጭ', 'Auto-generate')}
                    </button>
                  </div>
                  <input
                    type="text"
                    required
                    value={formCallNumber}
                    onChange={(e) => setFormCallNumber(e.target.value)}
                    className="w-full min-h-[38px] px-2.5 py-1.5 bg-white border border-slate-300 rounded-xl font-mono font-bold text-emerald-900"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    {t('የመጽሐፉ ርዕስ *', 'Book Title (Primary) *')}
                  </label>
                  <input
                    type="text"
                    required
                    value={formTitle}
                    onChange={(e) => setFormTitle(e.target.value)}
                    placeholder={t('ምሳሌ፡ የመጽሐፍ ቅዱስ አፈታት መርሆዎች', 'e.g. Systematic Theology')}
                    className="w-full min-h-[40px] px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl font-semibold"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    {t('የእንግሊዝኛ ርዕስ (አማራጭ)', 'English Title (Optional)')}
                  </label>
                  <input
                    type="text"
                    value={formTitleEn}
                    onChange={(e) => setFormTitleEn(e.target.value)}
                    className="w-full min-h-[40px] px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">{t('ደራሲ (Author) *', 'Primary Author *')}</label>
                  <input
                    type="text"
                    required
                    value={formAuthor}
                    onChange={(e) => setFormAuthor(e.target.value)}
                    className="w-full min-h-[40px] px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">{t('ተባባሪ ደራሲ / ተርጓሚ', 'Co-Authors / Translator')}</label>
                  <input
                    type="text"
                    value={formCoAuthors}
                    onChange={(e) => setFormCoAuthors(e.target.value)}
                    className="w-full min-h-[40px] px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="col-span-2 sm:col-span-1">
                  <label className="block font-bold text-slate-700 mb-1">{t('አሳታሚ', 'Publisher')}</label>
                  <input
                    type="text"
                    value={formPublisher}
                    onChange={(e) => setFormPublisher(e.target.value)}
                    className="w-full min-h-[40px] px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">{t('የታተመበት ዓመት', 'Year')}</label>
                  <input
                    type="text"
                    value={formYear}
                    onChange={(e) => setFormYear(e.target.value)}
                    placeholder="2020"
                    className="w-full min-h-[40px] px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl font-mono"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">ISBN</label>
                  <input
                    type="text"
                    value={formIsbn}
                    onChange={(e) => setFormIsbn(e.target.value)}
                    placeholder="978-..."
                    className="w-full min-h-[40px] px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl font-mono"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">{t('ገጾች', 'Pages')}</label>
                  <input
                    type="number"
                    min={0}
                    value={formPages}
                    onChange={(e) => setFormPages(e.target.value)}
                    className="w-full min-h-[40px] px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">{t('ቋንቋ', 'Language')}</label>
                  <select
                    value={formLanguage}
                    onChange={(e) => setFormLanguage(e.target.value as LibraryBookLanguage)}
                    className="w-full min-h-[40px] px-2.5 py-2 bg-slate-50 border border-slate-300 rounded-xl cursor-pointer"
                  >
                    {(Object.keys(LIBRARY_LANGUAGE_LABELS) as LibraryBookLanguage[]).map((lk) => (
                      <option key={lk} value={lk}>
                        {lang === 'en' ? LIBRARY_LANGUAGE_LABELS[lk].en : LIBRARY_LANGUAGE_LABELS[lk].am}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">{t('ዓይነት (Format)', 'Format')}</label>
                  <select
                    value={formFormat}
                    onChange={(e) => setFormFormat(e.target.value as LibraryBookFormat)}
                    className="w-full min-h-[40px] px-2.5 py-2 bg-slate-50 border border-slate-300 rounded-xl cursor-pointer"
                  >
                    {(Object.keys(LIBRARY_FORMAT_LABELS) as LibraryBookFormat[]).map((fk) => (
                      <option key={fk} value={fk}>
                        {lang === 'en' ? LIBRARY_FORMAT_LABELS[fk].en : LIBRARY_FORMAT_LABELS[fk].am}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">{t('መደርደሪያ (Shelf) *', 'Shelf Location *')}</label>
                  <input
                    type="text"
                    required
                    value={formShelfLocation}
                    onChange={(e) => setFormShelfLocation(e.target.value)}
                    placeholder="Shelf A-1"
                    className="w-full min-h-[40px] px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl font-mono"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">{t('ሁኔታ (Condition)', 'Condition')}</label>
                  <select
                    value={formCondition}
                    onChange={(e) => setFormCondition(e.target.value as LibraryBookCondition)}
                    className="w-full min-h-[40px] px-2.5 py-2 bg-slate-50 border border-slate-300 rounded-xl cursor-pointer"
                  >
                    {(Object.keys(LIBRARY_CONDITION_LABELS) as LibraryBookCondition[]).map((ck) => (
                      <option key={ck} value={ck}>
                        {lang === 'en' ? LIBRARY_CONDITION_LABELS[ck].en : LIBRARY_CONDITION_LABELS[ck].am}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">{t('ጠቅላላ ቅጂዎች *', 'Total Copies *')}</label>
                  <input
                    type="number"
                    min={0}
                    max={10000}
                    required
                    value={formTotalCopies}
                    onChange={(e) => {
                      setFormTotalCopies(e.target.value);
                      if (!editingBook) setFormAvailableCopies(e.target.value);
                    }}
                    className="w-full min-h-[40px] px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl font-mono font-bold"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">{t('አሁን የሚገኙ ቅጂዎች', 'Available Copies')}</label>
                  <input
                    type="number"
                    min={0}
                    max={10000}
                    value={formAvailableCopies}
                    onChange={(e) => setFormAvailableCopies(e.target.value)}
                    className="w-full min-h-[40px] px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl font-mono font-bold"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">{t('የተዛመዱ ኮርሶች', 'Course Codes')}</label>
                  <input
                    type="text"
                    value={formCourseTags}
                    onChange={(e) => setFormCourseTags(e.target.value)}
                    placeholder="BS101, TS201"
                    className="w-full min-h-[40px] px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl font-mono"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">{t('እትም (Edition)', 'Edition')}</label>
                  <input
                    type="text"
                    value={formEdition}
                    onChange={(e) => setFormEdition(e.target.value)}
                    placeholder="2nd Ed."
                    className="w-full min-h-[40px] px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">{t('የርዕሰ ጉዳይ መለያዎች (በኮማ የተለዩ)', 'Subject Headings (comma-separated)')}</label>
                  <input
                    type="text"
                    value={formSubjects}
                    onChange={(e) => setFormSubjects(e.target.value)}
                    placeholder="Hermeneutics, Exegesis, Scripture"
                    className="w-full min-h-[40px] px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">{t('ዲጂታል PDF/ኢ-መጽሐፍ ሊንክ (አማራጭ)', 'Digital PDF / Resource URL (https://...)')}</label>
                  <input
                    type="url"
                    value={formResourceUrl}
                    onChange={(e) => setFormResourceUrl(e.target.value)}
                    placeholder="https://..."
                    className="w-full min-h-[40px] px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">{t('ምንጭ / ለጋሽ', 'Donor or Acquisition Source')}</label>
                  <input
                    type="text"
                    value={formDonorOrSource}
                    onChange={(e) => setFormDonorOrSource(e.target.value)}
                    className="w-full min-h-[40px] px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">{t('አጭር ማብራሪያ', 'Annotation / Description')}</label>
                  <input
                    type="text"
                    value={formDescription}
                    onChange={(e) => setFormDescription(e.target.value)}
                    className="w-full min-h-[40px] px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2.5 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setIsBookModalOpen(false)}
                  className="min-h-[42px] px-4 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 font-bold cursor-pointer"
                >
                  {t('ተው', 'Cancel')}
                </button>
                <button
                  type="submit"
                  className="min-h-[42px] px-5 py-2 rounded-xl bg-emerald-800 hover:bg-emerald-900 text-white font-bold cursor-pointer"
                >
                  {editingBook ? t('ለውጡን አስቀምጥ', 'Save Changes') : t('በካታሎግ መዝግብ', 'Save Book to Catalog')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ISSUE LOAN MODAL */}
      {isLoanModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
          <div className="bg-white rounded-3xl max-w-xl w-full max-h-[90dvh] flex flex-col shadow-2xl border border-slate-200">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ArrowLeftRight className="w-5 h-5 text-amber-600" />
                <h3 className="text-base font-black text-slate-900">
                  {t('የመጽሐፍ ውሰት መመዝገቢያ (Issue Book Loan)', 'Issue Library Book Loan')}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setIsLoanModalOpen(false)}
                className="p-2 rounded-xl hover:bg-slate-100 text-slate-500 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmitLoan} className="p-5 overflow-y-auto space-y-4 text-xs">
              <div>
                <label className="block font-bold text-slate-700 mb-1">{t('የሚዋሰው መጽሐፍ *', 'Select Book *')}</label>
                <select
                  required
                  value={loanBookId || loanInitialBookId}
                  onChange={(e) => setLoanBookId(e.target.value)}
                  className="w-full min-h-[42px] px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl font-semibold cursor-pointer"
                >
                  <option value="">{t('መጽሐፍ ይምረጡ...', 'Select an available book...')}</option>
                  {books
                    .filter((b) => b.availableCopies > 0 && b.format !== 'REFERENCE_ONLY' && b.status !== 'ARCHIVED')
                    .map((b) => (
                      <option key={b.id} value={b.id}>
                        [{b.accessionNo}] {b.title} ({b.availableCopies}/{b.totalCopies})
                      </option>
                    ))}
                </select>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">{t('የተዋሽ ዓይነት', 'Borrower Type')}</label>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      { id: 'STUDENT', am: 'ተማሪ', en: 'Student' },
                      { id: 'TEACHER', am: 'መምህር', en: 'Instructor' },
                      { id: 'STAFF', am: 'ሰራተኛ / ሌላ', en: 'Staff / Guest' }
                    ] as const
                  ).map((bt) => (
                    <button
                      key={bt.id}
                      type="button"
                      onClick={() => {
                        setLoanBorrowerType(bt.id);
                        setLoanBorrowerId('');
                        setLoanBorrowerCode('');
                        setLoanBorrowerName('');
                        setLoanBorrowerProgram('');
                        setLoanBorrowerPhone('');
                      }}
                      className={`min-h-[38px] rounded-xl font-bold border cursor-pointer ${
                        loanBorrowerType === bt.id
                          ? 'bg-emerald-800 text-white border-emerald-800'
                          : 'bg-slate-50 text-slate-700 border-slate-300'
                      }`}
                    >
                      {lang === 'en' ? bt.en : bt.am}
                    </button>
                  ))}
                </div>
              </div>

              {loanBorrowerType !== 'STAFF' && (
                <div className="space-y-2 bg-slate-50 border border-slate-200 rounded-2xl p-3">
                  <div className="relative">
                    <Users className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={loanBorrowerSearch}
                      onChange={(e) => setLoanBorrowerSearch(e.target.value)}
                      placeholder={
                        loanBorrowerType === 'STUDENT'
                          ? t('በተማሪ ስም ወይም መለያ ቁጥር ፈልግ...', 'Search student by name or ID...')
                          : t('በመምህር ስም ፈልግ...', 'Search instructor name...')
                      }
                      className="w-full min-h-[38px] pl-9 pr-3 py-1.5 bg-white border border-slate-300 rounded-xl"
                    />
                  </div>
                  <div className="max-h-36 overflow-y-auto divide-y divide-slate-100 bg-white border border-slate-200 rounded-xl">
                    {loanBorrowerType === 'STUDENT'
                      ? (filteredBorrowerCandidates as Student[]).map((s) => (
                          <button
                            key={s.uid}
                            type="button"
                            onClick={() => {
                              setLoanBorrowerId(s.uid);
                              setLoanBorrowerCode(s.id);
                              setLoanBorrowerName(s.name);
                              setLoanBorrowerProgram(s.program);
                              setLoanBorrowerPhone(s.phone || '');
                            }}
                            className={`w-full text-left px-3 py-2 flex items-center justify-between hover:bg-emerald-50 cursor-pointer ${
                              loanBorrowerId === s.uid ? 'bg-emerald-50 font-bold text-emerald-900' : ''
                            }`}
                          >
                            <span>{s.name}</span>
                            <span className="font-mono text-[11px] text-slate-500">
                              {s.id} · {formatProgram(s.program, lang)}
                            </span>
                          </button>
                        ))
                      : (filteredBorrowerCandidates as string[]).map((tName) => (
                          <button
                            key={tName}
                            type="button"
                            onClick={() => {
                              setLoanBorrowerId(tName);
                              setLoanBorrowerCode('FACULTY');
                              setLoanBorrowerName(tName);
                              setLoanBorrowerProgram('');
                            }}
                            className={`w-full text-left px-3 py-2 hover:bg-emerald-50 cursor-pointer ${
                              loanBorrowerName === tName ? 'bg-emerald-50 font-bold text-emerald-900' : ''
                            }`}
                          >
                            {tName}
                          </button>
                        ))}
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">{t('የተዋሽ ስም *', 'Borrower Full Name *')}</label>
                  <input
                    type="text"
                    required
                    value={loanBorrowerName}
                    onChange={(e) => setLoanBorrowerName(e.target.value)}
                    className="w-full min-h-[40px] px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl font-semibold"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">{t('መመለሻ ቀን *', 'Due Date *')}</label>
                  <input
                    type="date"
                    required
                    value={loanDueDate}
                    onChange={(e) => setLoanDueDate(e.target.value)}
                    className="w-full min-h-[40px] px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">{t('ማስታወሻ (አማራጭ)', 'Loan Notes (Optional)')}</label>
                <input
                  type="text"
                  value={loanNotes}
                  onChange={(e) => setLoanNotes(e.target.value)}
                  className="w-full min-h-[40px] px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl"
                />
              </div>

              <div className="flex justify-end gap-2.5 pt-2 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setIsLoanModalOpen(false)}
                  className="min-h-[42px] px-4 py-2 rounded-xl border border-slate-300 bg-white font-bold cursor-pointer"
                >
                  {t('ተው', 'Cancel')}
                </button>
                <button
                  type="submit"
                  className="min-h-[42px] px-5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold cursor-pointer"
                >
                  {t('ውሰቱን መዝግብ', 'Confirm & Issue Book')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* BOOK DETAIL MODAL */}
      {inspectingBook && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
          <div className="bg-white rounded-3xl max-w-xl w-full max-h-[90dvh] flex flex-col shadow-2xl border border-slate-200">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <span className="font-mono text-[11px] font-bold text-emerald-800 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded">
                  {inspectingBook.callNumber}
                </span>
                <h3 className="text-base font-black text-slate-900 mt-1">{inspectingBook.title}</h3>
              </div>
              <button
                type="button"
                onClick={() => setInspectingBook(null)}
                className="p-2 rounded-xl hover:bg-slate-100 text-slate-500 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 overflow-y-auto space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-2.5 bg-slate-50 border border-slate-200 rounded-2xl p-3.5">
                <div>
                  <span className="text-slate-500 block">{t('መዝገብ ቁጥር', 'Accession No.')}</span>
                  <strong className="font-mono">{inspectingBook.accessionNo}</strong>
                </div>
                <div>
                  <span className="text-slate-500 block">{t('መደርደሪያ', 'Shelf Location')}</span>
                  <strong className="font-mono">{inspectingBook.shelfLocation}</strong>
                </div>
                <div>
                  <span className="text-slate-500 block">{t('ደራሲ', 'Author')}</span>
                  <strong>{inspectingBook.author}</strong>
                </div>
                <div>
                  <span className="text-slate-500 block">{t('ዘርፍ', 'Category')}</span>
                  <strong>
                    {lang === 'en'
                      ? getLibraryCategoryMeta(inspectingBook.category).nameEn
                      : getLibraryCategoryMeta(inspectingBook.category).nameAm}
                  </strong>
                </div>
                <div>
                  <span className="text-slate-500 block">Dewey / LC</span>
                  <strong className="font-mono">
                    {inspectingBook.deweyCode || '—'} / {inspectingBook.lcClass || '—'}
                  </strong>
                </div>
                <div>
                  <span className="text-slate-500 block">{t('ቅጂዎች', 'Copies Available')}</span>
                  <strong className="font-mono tabular-nums">
                    {inspectingBook.availableCopies} / {inspectingBook.totalCopies}
                  </strong>
                </div>
                {inspectingBook.publisher && (
                  <div>
                    <span className="text-slate-500 block">{t('አሳታሚና ዓመት', 'Publisher & Year')}</span>
                    <strong>
                      {inspectingBook.publisher} {inspectingBook.publicationYear ? `(${inspectingBook.publicationYear})` : ''}
                    </strong>
                  </div>
                )}
                {inspectingBook.isbn && (
                  <div>
                    <span className="text-slate-500 block">ISBN</span>
                    <strong className="font-mono">{inspectingBook.isbn}</strong>
                  </div>
                )}
              </div>

              {inspectingBook.description && (
                <p className="text-slate-700 leading-relaxed bg-white border border-slate-200 rounded-xl p-3">
                  {inspectingBook.description}
                </p>
              )}

              {inspectingBook.subjects && inspectingBook.subjects.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {inspectingBook.subjects.map((subj) => (
                    <span key={subj} className="px-2 py-0.5 rounded-lg bg-slate-100 text-slate-700 font-semibold">
                      {subj}
                    </span>
                  ))}
                </div>
              )}

              {inspectingBook.resourceUrl && (
                <a
                  href={inspectingBook.resourceUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[42px] px-4 py-2 rounded-xl bg-indigo-700 hover:bg-indigo-800 text-white font-bold inline-flex items-center gap-2"
                >
                  <ExternalLink className="w-4 h-4" />
                  <span>{t('ዲጂታል ቅጂ / PDF ክፈት', 'Open Digital Resource / PDF')}</span>
                </a>
              )}
            </div>
          </div>
        </div>
      )}

      {/* DELETE BOOK CONFIRMATION MODAL */}
      {confirmDeleteBook && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-5 space-y-4 border border-slate-200 shadow-2xl text-xs">
            <h4 className="text-sm font-black text-slate-900">
              {t('መጽሐፉን ከካታሎግ ማጥፋት ይፈልጋሉ?', 'Remove Book from Catalog?')}
            </h4>
            <p className="text-slate-600">
              <strong>{confirmDeleteBook.title}</strong> ({confirmDeleteBook.accessionNo})
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDeleteBook(null)}
                className="min-h-[38px] px-3.5 py-1.5 rounded-xl border border-slate-300 font-bold cursor-pointer"
              >
                {t('ተው', 'Cancel')}
              </button>
              <button
                type="button"
                onClick={async () => {
                  const id = confirmDeleteBook.id;
                  setConfirmDeleteBook(null);
                  await onDeleteBook(id);
                }}
                className="min-h-[38px] px-4 py-1.5 rounded-xl bg-rose-700 hover:bg-rose-800 text-white font-bold cursor-pointer"
              >
                {t('አዎ፣ ሰርዝ', 'Yes, Delete')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* DELETE LOAN CONFIRMATION MODAL */}
      {confirmDeleteLoan && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-5 space-y-4 border border-slate-200 shadow-2xl text-xs">
            <h4 className="text-sm font-black text-slate-900">
              {t('የውሰት መዝገቡን ማጥፋት ይፈልጋሉ?', 'Delete Circulation Record?')}
            </h4>
            <p className="text-slate-600">
              <strong>{confirmDeleteLoan.bookTitle}</strong> — {confirmDeleteLoan.borrowerName}
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDeleteLoan(null)}
                className="min-h-[38px] px-3.5 py-1.5 rounded-xl border border-slate-300 font-bold cursor-pointer"
              >
                {t('ተው', 'Cancel')}
              </button>
              <button
                type="button"
                onClick={async () => {
                  const id = confirmDeleteLoan.id;
                  setConfirmDeleteLoan(null);
                  await onDeleteLoan(id);
                }}
                className="min-h-[38px] px-4 py-1.5 rounded-xl bg-rose-700 hover:bg-rose-800 text-white font-bold cursor-pointer"
              >
                {t('አዎ፣ ሰርዝ', 'Yes, Delete')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
