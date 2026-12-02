import React, { useMemo, useState } from 'react';
import {
  Wallet,
  TrendingUp,
  TrendingDown,
  DollarSign,
  Plus,
  Edit,
  Trash2,
  CheckCircle2,
  Clock,
  AlertCircle,
  Search,
  Download,
  Printer,
  X,
  Save,
  GraduationCap,
  Receipt,
  Calendar
} from 'lucide-react';
import {
  DEFAULT_DEGREE_SEMESTER_FEE,
  DEFAULT_DIPLOMA_SEMESTER_FEE,
  FinancialLedgerEntry,
  getDefaultSemesterFee,
  LedgerCategory,
  LedgerEntryType,
  PaymentMethodType,
  ProgramType,
  Student,
  StudentFeePayment,
  StudentFeeStatus
} from '../types.ts';
import { makeStudentFeePaymentId } from '../services/firebaseSync.ts';
import { sortStudentsByAmharicName } from '../utils/amharicSort.ts';
import { formatCalendarYear, formatProgram, formatSemester, formatStudentName, useLanguage } from '../utils/i18n.tsx';

interface FinanceManagerProps {
  students: Student[];
  currentYear: string;
  currentSemester: string;
  availableYears: string[];
  feePayments: StudentFeePayment[];
  ledgerEntries: FinancialLedgerEntry[];
  onSaveFeePayment: (payment: StudentFeePayment) => Promise<void> | void;
  onDeleteFeePayment?: (paymentId: string) => Promise<void> | void;
  onSaveLedgerEntry: (entry: FinancialLedgerEntry) => Promise<void> | void;
  onDeleteLedgerEntry: (entryId: string) => Promise<void> | void;
  portalRole: 'ADMIN' | 'DEAN';
  recordedByName: string;
  showNotify: (msg: string, type?: 'success' | 'error' | 'warning' | 'info') => void;
}

const INCOME_CATEGORIES: Array<{ value: LedgerCategory; am: string; en: string }> = [
  { value: 'DONATION', am: 'ስጦታ / ድጋፍ (Donation)', en: 'Donation / Support' },
  { value: 'OFFERING', am: 'መባ / አስራት (Offering / Tithe)', en: 'Offering / Tithe' },
  { value: 'BOOK_SALES', am: 'የመጻሕፍትና ሞጁል ሽያጭ', en: 'Books & Module Sales' },
  { value: 'TUITION', am: 'ተጨማሪ የትምህርት ክፍያ', en: 'Extra Tuition Income' },
  { value: 'OTHER_INCOME', am: 'ሌላ ገቢ', en: 'Other Income' }
];

const EXPENSE_CATEGORIES: Array<{ value: LedgerCategory; am: string; en: string }> = [
  { value: 'INSTRUCTOR_ALLOWANCE', am: 'የመምህራን አበል / ደመወዝ', en: 'Instructor Allowance / Stipend' },
  { value: 'TEACHING_MATERIALS', am: 'የመማሪያ ቁሳቁስና ህትመት', en: 'Teaching Materials & Printing' },
  { value: 'UTILITIES_RENT', am: 'መብራት / ውሃ / ኢንተርኔት / ኪራይ', en: 'Utilities & Rent' },
  { value: 'STUDENT_SUPPORT', am: 'የተማሪዎች ድጋፍ / መስተንግዶ', en: 'Student Support & Hospitality' },
  { value: 'MAINTENANCE', am: 'ጥገናና ዕድሳት', en: 'Maintenance & Repairs' },
  { value: 'OTHER_EXPENSE', am: 'ሌላ ወጪ', en: 'Other Expense' }
];

const PAYMENT_METHODS: Array<{ value: PaymentMethodType; am: string; en: string }> = [
  { value: 'CASH', am: 'በጥሬ ገንዘብ (Cash)', en: 'Cash' },
  { value: 'TELEBIRR', am: 'ቴሌብር (Telebirr)', en: 'Telebirr' },
  { value: 'CBE_BIRR', am: 'ሲቢኢ ብር (CBE Birr)', en: 'CBE Birr' },
  { value: 'BANK_TRANSFER', am: 'የባንክ ዝውውር (Bank)', en: 'Bank Transfer' },
  { value: 'OTHER', am: 'ሌላ', en: 'Other' }
];

function formatBirr(amount: number, lang: 'am' | 'en'): string {
  const num = Number.isFinite(amount) ? amount : 0;
  const formatted = num.toLocaleString('en-US', { maximumFractionDigits: 2 });
  return lang === 'en' ? `${formatted} ETB` : `${formatted} ብር`;
}

export const FinanceManager: React.FC<FinanceManagerProps> = ({
  students,
  currentYear,
  currentSemester,
  availableYears,
  feePayments,
  ledgerEntries,
  onSaveFeePayment,
  onDeleteFeePayment,
  onSaveLedgerEntry,
  onDeleteLedgerEntry,
  portalRole,
  recordedByName,
  showNotify
}) => {
  const { lang, t } = useLanguage();
  const [subTab, setSubTab] = useState<'tuition' | 'ledger'>('tuition');

  // Tuition Filters
  const [feeYear, setFeeYear] = useState<string>(currentYear);
  const [feeSemester, setFeeSemester] = useState<string>(currentSemester);
  const [feeProgramFilter, setFeeProgramFilter] = useState<'ALL' | ProgramType>('ALL');
  const [feeStatusFilter, setFeeStatusFilter] = useState<'ALL' | StudentFeeStatus>('ALL');
  const [feeSearch, setFeeSearch] = useState<string>('');

  // Fee Modal
  const [editingFeeStudent, setEditingFeeStudent] = useState<Student | null>(null);
  const [feeExpectedInput, setFeeExpectedInput] = useState<string>('4000');
  const [feePaidInput, setFeePaidInput] = useState<string>('0');
  const [feeDateInput, setFeeDateInput] = useState<string>(new Date().toISOString().slice(0, 10));
  const [feeMethodInput, setFeeMethodInput] = useState<PaymentMethodType>('CASH');
  const [feeReceiptInput, setFeeReceiptInput] = useState<string>('');
  const [feeNotesInput, setFeeNotesInput] = useState<string>('');
  const [isSavingFee, setIsSavingFee] = useState<boolean>(false);

  // Ledger Filters
  const [ledgerScope, setLedgerScope] = useState<'TERM' | 'ALL'>('TERM');
  const [ledgerYear, setLedgerYear] = useState<string>(currentYear);
  const [ledgerSemester, setLedgerSemester] = useState<string>(currentSemester);
  const [ledgerTypeFilter, setLedgerTypeFilter] = useState<'ALL' | LedgerEntryType>('ALL');
  const [ledgerCategoryFilter, setLedgerCategoryFilter] = useState<string>('ALL');
  const [ledgerSearch, setLedgerSearch] = useState<string>('');

  // Ledger Entry Modal
  const [ledgerModalOpen, setLedgerModalOpen] = useState<boolean>(false);
  const [editingLedgerId, setEditingLedgerId] = useState<string | null>(null);
  const [editingLedgerCreatedIso, setEditingLedgerCreatedIso] = useState<string | null>(null);
  const [editingLedgerCreatedMs, setEditingLedgerCreatedMs] = useState<number | null>(null);
  const [entryType, setEntryType] = useState<LedgerEntryType>('INCOME');
  const [entryCategory, setEntryCategory] = useState<LedgerCategory>('DONATION');
  const [entryTitle, setEntryTitle] = useState<string>('');
  const [entryAmount, setEntryAmount] = useState<string>('');
  const [entryDate, setEntryDate] = useState<string>(new Date().toISOString().slice(0, 10));
  const [entryYear, setEntryYear] = useState<string>(currentYear);
  const [entrySemester, setEntrySemester] = useState<string>(currentSemester);
  const [entryMethod, setEntryMethod] = useState<PaymentMethodType>('CASH');
  const [entryRef, setEntryRef] = useState<string>('');
  const [entryParty, setEntryParty] = useState<string>('');
  const [entryNotes, setEntryNotes] = useState<string>('');
  const [isSavingEntry, setIsSavingEntry] = useState<boolean>(false);

  // Lookup map of student payments for selected (feeYear, feeSemester)
  const termFeeMap = useMemo(() => {
    const map = new Map<string, StudentFeePayment>();
    feePayments.forEach((p) => {
      if (p.academicYear === feeYear && p.semester === feeSemester) {
        map.set(p.studentUid, p);
      }
    });
    return map;
  }, [feePayments, feeYear, feeSemester]);

  const sortedStudents = useMemo(
    () =>
      sortStudentsByAmharicName(
        students.filter((s) => s.graduationStatus !== 'DROPPED_OUT' && s.studyMode !== 'SELECTIVE')
      ),
    [students]
  );

  const studentFeeRows = useMemo(() => {
    const q = feeSearch.trim().toLowerCase();
    return sortedStudents
      .map((s) => {
        const rec = termFeeMap.get(s.uid);
        const expectedFee = rec?.expectedFee ?? getDefaultSemesterFee(s.program);
        const amountPaid = rec?.amountPaid ?? 0;
        const status: StudentFeeStatus =
          amountPaid >= expectedFee && expectedFee > 0 ? 'PAID' : amountPaid > 0 ? 'PARTIAL' : 'UNPAID';
        const balance = Math.max(0, expectedFee - amountPaid);
        return {
          student: s,
          record: rec,
          expectedFee,
          amountPaid,
          balance,
          status
        };
      })
      .filter((row) => {
        if (feeProgramFilter !== 'ALL' && row.student.program !== feeProgramFilter) return false;
        if (feeStatusFilter !== 'ALL' && row.status !== feeStatusFilter) return false;
        if (q) {
          const matchesName =
            row.student.name.toLowerCase().includes(q) ||
            (row.student.nameEn || '').toLowerCase().includes(q);
          const matchesId = row.student.id.toLowerCase().includes(q);
          const matchesReceipt = (row.record?.receiptNumber || '').toLowerCase().includes(q);
          if (!matchesName && !matchesId && !matchesReceipt) return false;
        }
        return true;
      });
  }, [sortedStudents, termFeeMap, feeProgramFilter, feeStatusFilter, feeSearch]);

  const tuitionSummary = useMemo(() => {
    let expectedTotal = 0;
    let collectedTotal = 0;
    let degreeExpected = 0;
    let degreeCollected = 0;
    let diplomaExpected = 0;
    let diplomaCollected = 0;
    let paidCount = 0;
    let partialCount = 0;
    let unpaidCount = 0;

    sortedStudents.forEach((s) => {
      const rec = termFeeMap.get(s.uid);
      const exp = rec?.expectedFee ?? getDefaultSemesterFee(s.program);
      const paid = rec?.amountPaid ?? 0;
      const st: StudentFeeStatus = paid >= exp && exp > 0 ? 'PAID' : paid > 0 ? 'PARTIAL' : 'UNPAID';

      expectedTotal += exp;
      collectedTotal += paid;
      if (s.program === 'Degree') {
        degreeExpected += exp;
        degreeCollected += paid;
      } else {
        diplomaExpected += exp;
        diplomaCollected += paid;
      }

      if (st === 'PAID') paidCount += 1;
      else if (st === 'PARTIAL') partialCount += 1;
      else unpaidCount += 1;
    });

    return {
      expectedTotal,
      collectedTotal,
      remainingTotal: Math.max(0, expectedTotal - collectedTotal),
      degreeExpected,
      degreeCollected,
      diplomaExpected,
      diplomaCollected,
      paidCount,
      partialCount,
      unpaidCount,
      totalStudents: sortedStudents.length
    };
  }, [sortedStudents, termFeeMap]);

  // Ledger summary (automatically includes Student Tuition collected for the chosen scope!)
  const scopedTuitionCollected = useMemo(() => {
    return feePayments
      .filter((p) => (ledgerScope === 'ALL' ? true : p.academicYear === ledgerYear && p.semester === ledgerSemester))
      .reduce((sum, p) => sum + (Number(p.amountPaid) || 0), 0);
  }, [feePayments, ledgerScope, ledgerYear, ledgerSemester]);

  const filteredLedgerEntries = useMemo(() => {
    const q = ledgerSearch.trim().toLowerCase();
    return [...ledgerEntries]
      .filter((e) => {
        if (ledgerScope === 'TERM' && (e.academicYear !== ledgerYear || e.semester !== ledgerSemester)) {
          return false;
        }
        if (ledgerTypeFilter !== 'ALL' && e.type !== ledgerTypeFilter) return false;
        if (ledgerCategoryFilter !== 'ALL' && e.category !== ledgerCategoryFilter) return false;
        if (q) {
          const textMatch =
            e.title.toLowerCase().includes(q) ||
            (e.partyName || '').toLowerCase().includes(q) ||
            (e.referenceNo || '').toLowerCase().includes(q) ||
            (e.notes || '').toLowerCase().includes(q);
          if (!textMatch) return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (b.date !== a.date) return b.date.localeCompare(a.date);
        return b.updatedAtMs - a.updatedAtMs;
      });
  }, [ledgerEntries, ledgerScope, ledgerYear, ledgerSemester, ledgerTypeFilter, ledgerCategoryFilter, ledgerSearch]);

  const ledgerSummary = useMemo(() => {
    const scopedAll = ledgerEntries.filter((e) =>
      ledgerScope === 'ALL' ? true : e.academicYear === ledgerYear && e.semester === ledgerSemester
    );
    const otherIncome = scopedAll
      .filter((e) => e.type === 'INCOME')
      .reduce((sum, e) => sum + (Number(e.amount) || 0), 0);
    const totalExpense = scopedAll
      .filter((e) => e.type === 'EXPENSE')
      .reduce((sum, e) => sum + (Number(e.amount) || 0), 0);
    const totalIncome = scopedTuitionCollected + otherIncome;
    const netBalance = totalIncome - totalExpense;
    return {
      tuitionIncome: scopedTuitionCollected,
      otherIncome,
      totalIncome,
      totalExpense,
      netBalance
    };
  }, [ledgerEntries, ledgerScope, ledgerYear, ledgerSemester, scopedTuitionCollected]);

  const getCategoryLabel = (cat: LedgerCategory) => {
    const found = [...INCOME_CATEGORIES, ...EXPENSE_CATEGORIES].find((c) => c.value === cat);
    if (!found) return cat;
    return lang === 'en' ? found.en : found.am;
  };

  const getMethodLabel = (m?: PaymentMethodType) => {
    const found = PAYMENT_METHODS.find((item) => item.value === (m || 'CASH'));
    return found ? (lang === 'en' ? found.en : found.am) : 'Cash';
  };

  const openFeeModal = (student: Student) => {
    const existing = termFeeMap.get(student.uid);
    const defFee = getDefaultSemesterFee(student.program);
    setEditingFeeStudent(student);
    setFeeExpectedInput(String(existing?.expectedFee ?? defFee));
    setFeePaidInput(String(existing?.amountPaid ?? defFee));
    setFeeDateInput(existing?.paymentDate || new Date().toISOString().slice(0, 10));
    setFeeMethodInput(existing?.paymentMethod || 'CASH');
    setFeeReceiptInput(existing?.receiptNumber || '');
    setFeeNotesInput(existing?.notes || '');
  };

  const handleSaveFeeModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingFeeStudent) return;
    const expectedFee = Math.max(0, Math.round(Number(feeExpectedInput) || 0));
    const amountPaid = Math.max(0, Math.round(Number(feePaidInput) || 0));
    const now = Date.now();
    const status: StudentFeeStatus =
      amountPaid >= expectedFee && expectedFee > 0 ? 'PAID' : amountPaid > 0 ? 'PARTIAL' : 'UNPAID';

    const payload: StudentFeePayment = {
      id: makeStudentFeePaymentId(editingFeeStudent.uid, feeYear, feeSemester),
      studentUid: editingFeeStudent.uid,
      studentId: editingFeeStudent.id,
      studentName: editingFeeStudent.name,
      program: editingFeeStudent.program,
      academicYear: feeYear,
      semester: feeSemester,
      expectedFee,
      amountPaid,
      status,
      paymentDate: feeDateInput || new Date(now).toISOString().slice(0, 10),
      paymentMethod: feeMethodInput,
      receiptNumber: feeReceiptInput.trim() || undefined,
      notes: feeNotesInput.trim() || undefined,
      recordedBy: recordedByName,
      updatedAtIso: new Date(now).toISOString(),
      updatedAtMs: now
    };

    setIsSavingFee(true);
    try {
      await onSaveFeePayment(payload);
      showNotify(
        t(
          `የ${editingFeeStudent.name} የሴሚስተር ክፍያ (${formatBirr(amountPaid, lang)}) በስኬት ተመዝግቧል!`,
          `Tuition payment for ${editingFeeStudent.name} (${formatBirr(amountPaid, lang)}) saved!`
        ),
        'success'
      );
      setEditingFeeStudent(null);
    } finally {
      setIsSavingFee(false);
    }
  };

  const handleQuickPayFull = async (student: Student) => {
    const existing = termFeeMap.get(student.uid);
    const expectedFee = existing?.expectedFee ?? getDefaultSemesterFee(student.program);
    const now = Date.now();
    const payload: StudentFeePayment = {
      id: makeStudentFeePaymentId(student.uid, feeYear, feeSemester),
      studentUid: student.uid,
      studentId: student.id,
      studentName: student.name,
      program: student.program,
      academicYear: feeYear,
      semester: feeSemester,
      expectedFee,
      amountPaid: expectedFee,
      status: 'PAID',
      paymentDate: new Date(now).toISOString().slice(0, 10),
      paymentMethod: existing?.paymentMethod || 'CASH',
      receiptNumber: existing?.receiptNumber || undefined,
      notes: existing?.notes || undefined,
      recordedBy: recordedByName,
      updatedAtIso: new Date(now).toISOString(),
      updatedAtMs: now
    };
    await onSaveFeePayment(payload);
    showNotify(
      t(
        `የ${student.name} ሙሉ ሴሚስተር ክፍያ (${formatBirr(expectedFee, lang)}) እንደተከፈለ ተመዝግቧል!`,
        `Marked full semester tuition (${formatBirr(expectedFee, lang)}) as paid for ${student.name}!`
      ),
      'success'
    );
  };

  const handleResetFee = async (student: Student) => {
    const existing = termFeeMap.get(student.uid);
    if (!existing) return;
    if (onDeleteFeePayment) {
      await onDeleteFeePayment(existing.id);
    } else {
      const now = Date.now();
      await onSaveFeePayment({
        ...existing,
        amountPaid: 0,
        status: 'UNPAID',
        recordedBy: recordedByName,
        updatedAtIso: new Date(now).toISOString(),
        updatedAtMs: now
      });
    }
    showNotify(
      t(`የ${student.name} ክፍያ መዝገብ ባዶ ሆኗል።`, `Cleared payment record for ${student.name}.`),
      'info'
    );
  };

  const openNewLedgerModal = (type: LedgerEntryType) => {
    setEditingLedgerId(null);
    setEditingLedgerCreatedIso(null);
    setEditingLedgerCreatedMs(null);
    setEntryType(type);
    setEntryCategory(type === 'INCOME' ? 'DONATION' : 'INSTRUCTOR_ALLOWANCE');
    setEntryTitle('');
    setEntryAmount('');
    setEntryDate(new Date().toISOString().slice(0, 10));
    setEntryYear(ledgerYear);
    setEntrySemester(ledgerSemester);
    setEntryMethod('CASH');
    setEntryRef('');
    setEntryParty('');
    setEntryNotes('');
    setLedgerModalOpen(true);
  };

  const openEditLedgerModal = (entry: FinancialLedgerEntry) => {
    setEditingLedgerId(entry.id);
    setEditingLedgerCreatedIso(entry.createdAtIso);
    setEditingLedgerCreatedMs(entry.createdAtMs);
    setEntryType(entry.type);
    setEntryCategory(entry.category);
    setEntryTitle(entry.title);
    setEntryAmount(String(entry.amount));
    setEntryDate(entry.date);
    setEntryYear(entry.academicYear);
    setEntrySemester(entry.semester);
    setEntryMethod(entry.paymentMethod || 'CASH');
    setEntryRef(entry.referenceNo || '');
    setEntryParty(entry.partyName || '');
    setEntryNotes(entry.notes || '');
    setLedgerModalOpen(true);
  };

  const handleSaveLedgerModal = async (e: React.FormEvent) => {
    e.preventDefault();
    const numericAmount = Math.round((Number(entryAmount) || 0) * 100) / 100;
    if (numericAmount <= 0 || !entryTitle.trim()) {
      showNotify(
        t('እባክዎ ትክክለኛ ርዕስና ከ0 የበለጠ የገንዘብ መጠን ያስገቡ!', 'Please enter a valid title and amount greater than 0!'),
        'warning'
      );
      return;
    }
    const now = Date.now();
    const nowIso = new Date(now).toISOString();
    const payload: FinancialLedgerEntry = {
      id: editingLedgerId || `fin_${now}_${Math.random().toString(36).slice(2, 7)}`,
      type: entryType,
      category: entryCategory,
      title: entryTitle.trim(),
      amount: numericAmount,
      date: entryDate || nowIso.slice(0, 10),
      academicYear: entryYear,
      semester: entrySemester,
      paymentMethod: entryMethod,
      referenceNo: entryRef.trim() || undefined,
      partyName: entryParty.trim() || undefined,
      notes: entryNotes.trim() || undefined,
      recordedBy: recordedByName,
      recordedByRole: portalRole,
      createdAtIso: editingLedgerCreatedIso || nowIso,
      createdAtMs: editingLedgerCreatedMs || now,
      updatedAtIso: nowIso,
      updatedAtMs: now
    };

    setIsSavingEntry(true);
    try {
      await onSaveLedgerEntry(payload);
      showNotify(
        entryType === 'INCOME'
          ? t(`የገቢ መዝገብ "${payload.title}" (${formatBirr(numericAmount, lang)}) ተመዝግቧል!`, `Income "${payload.title}" (${formatBirr(numericAmount, lang)}) recorded!`)
          : t(`የወጪ መዝገብ "${payload.title}" (${formatBirr(numericAmount, lang)}) ተመዝግቧል!`, `Expense "${payload.title}" (${formatBirr(numericAmount, lang)}) recorded!`),
        'success'
      );
      setLedgerModalOpen(false);
    } finally {
      setIsSavingEntry(false);
    }
  };

  const handleExportTuitionCsv = () => {
    let csv = `\uFEFF${t('ተ.ቁ', 'No.')},${t('መለያ ቁጥር', 'Student ID')},${t('የተማሪ ስም', 'Student Name')},${t('መርሐ ግብር', 'Program')},${t('የትምህርት ዘመን', 'Year')},${t('ሴሚስተር', 'Semester')},${t('የሚከፈል (ብር)', 'Expected Fee (ETB)')},${t('የተከፈለ (ብር)', 'Amount Paid (ETB)')},${t('ቀሪ (ብር)', 'Balance (ETB)')},${t('ሁኔታ', 'Status')},${t('የክፍያ ዘዴ', 'Method')},${t('ደረሰኝ ቁጥር', 'Receipt No')},${t('ቀን', 'Date')}\n`;
    studentFeeRows.forEach((row, idx) => {
      const statusText =
        row.status === 'PAID'
          ? t('ሙሉ ተከፍሏል', 'Paid')
          : row.status === 'PARTIAL'
          ? t('በከፊል ተከፍሏል', 'Partial')
          : t('አልተከፈለም', 'Unpaid');
      csv += `${idx + 1},"${row.student.id}","${row.student.name}","${formatProgram(row.student.program, lang)}","${feeYear}","${feeSemester}",${row.expectedFee},${row.amountPaid},${row.balance},"${statusText}","${getMethodLabel(row.record?.paymentMethod)}","${row.record?.receiptNumber || ''}","${row.record?.paymentDate || ''}"\n`;
    });
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `Student_Semester_Fees_${feeYear}_S${feeSemester}.csv`;
    link.click();
    URL.revokeObjectURL(url);
    showNotify(t('የተማሪዎች ሴሚስተር ክፍያ CSV ፋይል ወርዷል!', 'Student semester fees CSV exported!'), 'success');
  };

  const handleExportLedgerCsv = () => {
    let csv = `\uFEFF${t('ተ.ቁ', 'No.')},${t('ቀን', 'Date')},${t('ዓይነት', 'Type')},${t('ምድብ', 'Category')},${t('ርዕስ / መግለጫ', 'Description')},${t('መጠን (ብር)', 'Amount (ETB)')},${t('ዘመን/ሴሚስተር', 'Term')},${t('የክፍያ ዘዴ', 'Method')},${t('ከፋይ / ተቀባይ', 'Party')},${t('ደረሰኝ ቁጥር', 'Ref No')},${t('መዝጋቢ', 'Recorded By')}\n`;
    filteredLedgerEntries.forEach((entry, idx) => {
      const typeLabel = entry.type === 'INCOME' ? t('ገቢ', 'INCOME') : t('ወጪ', 'EXPENSE');
      csv += `${idx + 1},"${entry.date}","${typeLabel}","${getCategoryLabel(entry.category)}","${entry.title.replace(/"/g, '""')}",${entry.amount},"${entry.academicYear} S${entry.semester}","${getMethodLabel(entry.paymentMethod)}","${(entry.partyName || '').replace(/"/g, '""')}","${entry.referenceNo || ''}","${entry.recordedBy}"\n`;
    });
    csv += `\n"","","","","${t('የተማሪዎች ሴሚስተር ክፍያ ገቢ (ራስ-ሰር ድምር)', 'Student Tuition Collected (Auto)')}",${ledgerSummary.tuitionIncome},"","","","",""\n`;
    csv += `"","","","","${t('ጠቅላላ ገቢ (Total Income)', 'Total Income')}",${ledgerSummary.totalIncome},"","","","",""\n`;
    csv += `"","","","","${t('ጠቅላላ ወጪ (Total Expense)', 'Total Expense')}",${ledgerSummary.totalExpense},"","","","",""\n`;
    csv += `"","","","","${t('የተጣራ ቀሪ ሂሳብ (Net Balance)', 'Net Balance')}",${ledgerSummary.netBalance},"","","","",""\n`;

    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `Financial_Ledger_${ledgerScope === 'ALL' ? 'AllTime' : `${ledgerYear}_S${ledgerSemester}`}.csv`;
    link.click();
    URL.revokeObjectURL(url);
    showNotify(t('የገቢና ወጪ መዝገብ CSV ፋይል ወርዷል!', 'Income & Expense Ledger CSV exported!'), 'success');
  };

  return (
    <div className="space-y-5">
      {/* Header Banner + Tuition Schedule Notice */}
      <div className="bg-gradient-to-r from-emerald-950 via-teal-900 to-slate-900 text-white rounded-3xl p-5 sm:p-6 shadow-md border border-emerald-800/80 flex flex-col lg:flex-row justify-between items-start lg:items-center gap-4">
        <div className="space-y-1.5">
          <h3 className="text-lg sm:text-xl font-bold flex items-center gap-2.5 text-amber-300">
            <Wallet className="w-6 h-6 text-amber-400 shrink-0" />
            <span>{t('የተማሪዎች ሴሚስተር ክፍያ እና የገቢ/ወጪ አስተዳደር', 'Student Semester Tuition & Income/Expense Ledger')}</span>
          </h3>
          <p className="text-xs sm:text-sm text-emerald-100/90 max-w-2xl">
            {t(
              'ለድግሪ እና ለዲፕሎማ ተማሪዎች የሴሚስተር ክፍያ መመዝገቢያ እንዲሁም የትምህርት ቤቱን አጠቃላይ ገቢና ወጪ መቆጣጠሪያ።',
              'Manage semester tuition fees for Degree & Diploma programs alongside the school income and expense ledger.'
            )}
          </p>
        </div>

        {/* Standard Fee Rate Badges */}
        <div className="flex flex-wrap items-center gap-2.5 w-full lg:w-auto">
          <div className="flex-1 sm:flex-initial bg-indigo-900/70 border border-indigo-400/50 rounded-2xl px-4 py-2.5">
            <p className="text-[10px] font-bold uppercase tracking-wider text-indigo-200">
              {t('የድግሪ ሴሚስተር ክፍያ', 'Degree Semester Fee')}
            </p>
            <p className="text-base sm:text-lg font-black font-mono text-amber-300">
              {DEFAULT_DEGREE_SEMESTER_FEE.toLocaleString()} {t('ብር', 'ETB')}
            </p>
          </div>
          <div className="flex-1 sm:flex-initial bg-emerald-900/70 border border-emerald-400/50 rounded-2xl px-4 py-2.5">
            <p className="text-[10px] font-bold uppercase tracking-wider text-emerald-200">
              {t('የዲፕሎማ ሴሚስተር ክፍያ', 'Diploma Semester Fee')}
            </p>
            <p className="text-base sm:text-lg font-black font-mono text-amber-300">
              {DEFAULT_DIPLOMA_SEMESTER_FEE.toLocaleString()} {t('ብር', 'ETB')}
            </p>
          </div>
        </div>
      </div>

      {/* Sub-navigation Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white p-2 rounded-2xl border border-slate-200 shadow-xs">
        <div className="flex items-center gap-2 w-full sm:w-auto">
          <button
            type="button"
            onClick={() => setSubTab('tuition')}
            className={`flex-1 sm:flex-initial inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold transition-all cursor-pointer min-h-[42px] ${
              subTab === 'tuition'
                ? 'bg-emerald-800 text-white shadow-sm'
                : 'bg-slate-50 text-slate-700 hover:bg-slate-100'
            }`}
          >
            <GraduationCap className="w-4 h-4 shrink-0" />
            <span>{t('የተማሪዎች ሴሚስተር ክፍያ', 'Student Semester Fees')}</span>
            <span className={`px-2 py-0.5 rounded-full text-[10px] font-black ${subTab === 'tuition' ? 'bg-amber-400 text-slate-950' : 'bg-slate-200 text-slate-700'}`}>
              {tuitionSummary.paidCount}/{tuitionSummary.totalStudents}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setSubTab('ledger')}
            className={`flex-1 sm:flex-initial inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold transition-all cursor-pointer min-h-[42px] ${
              subTab === 'ledger'
                ? 'bg-emerald-800 text-white shadow-sm'
                : 'bg-slate-50 text-slate-700 hover:bg-slate-100'
            }`}
          >
            <Receipt className="w-4 h-4 shrink-0" />
            <span>{t('የገቢና ወጪ መመዝገቢያ', 'Income & Expense Ledger')}</span>
            <span className={`px-2 py-0.5 rounded-full text-[10px] font-black ${subTab === 'ledger' ? 'bg-amber-400 text-slate-950' : 'bg-slate-200 text-slate-700'}`}>
              {filteredLedgerEntries.length}
            </span>
          </button>
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto justify-end">
          <button
            type="button"
            onClick={() => openNewLedgerModal('INCOME')}
            className="inline-flex items-center gap-1.5 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold px-3.5 py-2 rounded-xl shadow-xs cursor-pointer min-h-[40px]"
          >
            <Plus className="w-4 h-4 text-amber-300" />
            <span>{t('ገቢ መዝግብ', 'Record Income')}</span>
          </button>
          <button
            type="button"
            onClick={() => openNewLedgerModal('EXPENSE')}
            className="inline-flex items-center gap-1.5 bg-rose-700 hover:bg-rose-800 text-white text-xs font-bold px-3.5 py-2 rounded-xl shadow-xs cursor-pointer min-h-[40px]"
          >
            <Plus className="w-4 h-4 text-amber-300" />
            <span>{t('ወጪ መዝግብ', 'Record Expense')}</span>
          </button>
        </div>
      </div>

      {/* SUB-TAB 1: STUDENT SEMESTER TUITION FEES */}
      {subTab === 'tuition' && (
        <div className="space-y-4">
          {/* Tuition KPI Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs">
              <p className="text-[11px] font-bold text-slate-500 uppercase">{t('የሚጠበቅ ጠቅላላ ክፍያ', 'Expected Tuition')}</p>
              <p className="text-lg sm:text-xl font-black font-mono text-slate-900 mt-1">
                {formatBirr(tuitionSummary.expectedTotal, lang)}
              </p>
              <p className="text-[10px] text-slate-500 mt-1">
                {t(`ድግሪ: ${tuitionSummary.degreeExpected.toLocaleString()} | ዲፕሎማ: ${tuitionSummary.diplomaExpected.toLocaleString()}`, `Deg: ${tuitionSummary.degreeExpected.toLocaleString()} | Dip: ${tuitionSummary.diplomaExpected.toLocaleString()}`)}
              </p>
            </div>

            <div className="bg-emerald-50/80 rounded-2xl border border-emerald-200 p-4 shadow-xs">
              <p className="text-[11px] font-bold text-emerald-800 uppercase">{t('የተሰበሰበ ክፍያ', 'Collected Tuition')}</p>
              <p className="text-lg sm:text-xl font-black font-mono text-emerald-900 mt-1">
                {formatBirr(tuitionSummary.collectedTotal, lang)}
              </p>
              <p className="text-[10px] text-emerald-700 mt-1">
                {t(`ድግሪ: ${tuitionSummary.degreeCollected.toLocaleString()} | ዲፕሎማ: ${tuitionSummary.diplomaCollected.toLocaleString()}`, `Deg: ${tuitionSummary.degreeCollected.toLocaleString()} | Dip: ${tuitionSummary.diplomaCollected.toLocaleString()}`)}
              </p>
            </div>

            <div className="bg-amber-50/80 rounded-2xl border border-amber-200 p-4 shadow-xs">
              <p className="text-[11px] font-bold text-amber-800 uppercase">{t('ያልተከፈለ ቀሪ ሂሳብ', 'Outstanding Balance')}</p>
              <p className="text-lg sm:text-xl font-black font-mono text-amber-900 mt-1">
                {formatBirr(tuitionSummary.remainingTotal, lang)}
              </p>
              <p className="text-[10px] text-amber-700 mt-1">
                {formatCalendarYear(feeYear, lang)} · {formatSemester(feeSemester, lang)}
              </p>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs">
              <p className="text-[11px] font-bold text-slate-500 uppercase">{t('የተማሪዎች የክፍያ ሁኔታ', 'Payment Breakdown')}</p>
              <div className="flex flex-wrap items-center gap-1.5 mt-2">
                <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-emerald-100 text-emerald-800">
                  {t('የከፈሉ:', 'Paid:')} {tuitionSummary.paidCount}
                </span>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-amber-100 text-amber-800">
                  {t('በከፊል:', 'Partial:')} {tuitionSummary.partialCount}
                </span>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-rose-100 text-rose-800">
                  {t('ያልከፈሉ:', 'Unpaid:')} {tuitionSummary.unpaidCount}
                </span>
              </div>
            </div>
          </div>

          {/* Filters Bar */}
          <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1.5 bg-slate-50 border border-slate-300 rounded-xl px-2.5 py-1.5 text-xs">
                <Calendar className="w-3.5 h-3.5 text-emerald-700" />
                <select
                  value={feeYear}
                  onChange={(e) => setFeeYear(e.target.value)}
                  className="bg-transparent font-bold text-slate-800 focus:outline-none cursor-pointer"
                >
                  {availableYears.map((y) => (
                    <option key={y} value={y}>{formatCalendarYear(y, lang)}</option>
                  ))}
                </select>
              </div>

              <select
                value={feeSemester}
                onChange={(e) => setFeeSemester(e.target.value)}
                className="bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-xs font-bold text-slate-800 cursor-pointer"
              >
                <option value="1">{formatSemester('1', lang)}</option>
                <option value="2">{formatSemester('2', lang)}</option>
              </select>

              <select
                value={feeProgramFilter}
                onChange={(e) => setFeeProgramFilter(e.target.value as 'ALL' | ProgramType)}
                className="bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-xs font-bold text-slate-800 cursor-pointer"
              >
                <option value="ALL">{t('ሁሉም መርሐ ግብር', 'All Programs')}</option>
                <option value="Degree">{t('ድግሪ (4,000 ብር)', 'Degree (4,000 ETB)')}</option>
                <option value="Diploma">{t('ዲፕሎማ (2,500 ብር)', 'Diploma (2,500 ETB)')}</option>
              </select>

              <select
                value={feeStatusFilter}
                onChange={(e) => setFeeStatusFilter(e.target.value as 'ALL' | StudentFeeStatus)}
                className="bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-xs font-bold text-slate-800 cursor-pointer"
              >
                <option value="ALL">{t('ሁሉም ሁኔታ', 'All Statuses')}</option>
                <option value="PAID">{t('ሙሉ የከፈሉ', 'Paid')}</option>
                <option value="PARTIAL">{t('በከፊል የከፈሉ', 'Partial')}</option>
                <option value="UNPAID">{t('ያልከፈሉ', 'Unpaid')}</option>
              </select>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative flex-1 sm:w-56">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={feeSearch}
                  onChange={(e) => setFeeSearch(e.target.value)}
                  placeholder={t('በስም፣ ID ወይም ደረሰኝ ፈልግ...', 'Search name, ID or receipt...')}
                  className="w-full pl-8 pr-3 py-2 text-xs border border-slate-300 rounded-xl bg-slate-50 focus:ring-2 focus:ring-emerald-700"
                />
              </div>

              <button
                type="button"
                onClick={handleExportTuitionCsv}
                className="inline-flex items-center gap-1.5 bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-300 text-xs font-bold px-3 py-2 rounded-xl cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>CSV</span>
              </button>
            </div>
          </div>

          {/* Mobile Cards (< md) */}
          <div className="grid grid-cols-1 gap-3 md:hidden">
            {studentFeeRows.map((row) => (
              <div key={row.student.uid} className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <h4 className="font-bold text-slate-900 text-sm truncate">{formatStudentName(row.student, lang)}</h4>
                      {row.student.graduationStatus === 'DROPPED_OUT' && (
                        <span className="text-[9.5px] bg-rose-100 text-rose-800 border border-rose-300 px-1.5 py-0.5 rounded font-black">
                          {t('⚠️ ያቋረጠ', '⚠️ Dropped Out')}
                        </span>
                      )}
                      {row.student.studyMode === 'SELECTIVE' && (
                        <span className="text-[9.5px] bg-violet-100 text-violet-800 border border-violet-300 px-1.5 py-0.5 rounded font-black">
                          {t('🎯 መርጦ', '🎯 Selective')}
                        </span>
                      )}
                    </div>
                    {row.student.nameEn && (
                      <p className="text-[11px] text-slate-500 truncate">
                        {lang === 'en' ? row.student.name : row.student.nameEn}
                      </p>
                    )}
                    <p className="text-[11px] font-mono text-slate-500">
                      {row.student.id} ·{' '}
                      <span className={row.student.program === 'Degree' ? 'text-indigo-700 font-bold' : 'text-emerald-700 font-bold'}>
                        {formatProgram(row.student.program, lang)}
                      </span>
                    </p>
                  </div>
                  <span
                    className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-black shrink-0 ${
                      row.status === 'PAID'
                        ? 'bg-emerald-100 text-emerald-800'
                        : row.status === 'PARTIAL'
                        ? 'bg-amber-100 text-amber-800'
                        : 'bg-rose-100 text-rose-800'
                    }`}
                  >
                    {row.status === 'PAID' ? <CheckCircle2 className="w-3 h-3" /> : row.status === 'PARTIAL' ? <Clock className="w-3 h-3" /> : <AlertCircle className="w-3 h-3" />}
                    {row.status === 'PAID' ? t('ተከፍሏል', 'Paid') : row.status === 'PARTIAL' ? t('በከፊል', 'Partial') : t('አልተከፈለም', 'Unpaid')}
                  </span>
                </div>

                <div className="grid grid-cols-3 gap-2 bg-slate-50 rounded-xl p-2.5 text-center border border-slate-200/70">
                  <div>
                    <p className="text-[10px] text-slate-500">{t('የሚከፈል', 'Expected')}</p>
                    <p className="font-mono font-bold text-xs text-slate-800">{row.expectedFee.toLocaleString()}</p>
                  </div>
                  <div>
                    <p className="text-[10px] text-slate-500">{t('የተከፈለ', 'Paid')}</p>
                    <p className="font-mono font-bold text-xs text-emerald-700">{row.amountPaid.toLocaleString()}</p>
                  </div>
                  <div>
                    <p className="text-[10px] text-slate-500">{t('ቀሪ', 'Balance')}</p>
                    <p className={`font-mono font-bold text-xs ${row.balance > 0 ? 'text-rose-700' : 'text-slate-500'}`}>{row.balance.toLocaleString()}</p>
                  </div>
                </div>

                {row.record?.receiptNumber && (
                  <p className="text-[11px] text-slate-600">
                    {t('ደረሰኝ:', 'Receipt:')} <span className="font-mono font-bold">{row.record.receiptNumber}</span> · {getMethodLabel(row.record.paymentMethod)}
                  </p>
                )}

                <div className="flex items-center gap-2 pt-1">
                  {row.status !== 'PAID' && (
                    <button
                      type="button"
                      onClick={() => handleQuickPayFull(row.student)}
                      className="flex-1 inline-flex items-center justify-center gap-1 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold px-3 py-2 rounded-xl cursor-pointer min-h-[38px]"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>{t(`ሙሉ ክፈል (${row.expectedFee.toLocaleString()})`, `Pay Full (${row.expectedFee.toLocaleString()})`)}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => openFeeModal(row.student)}
                    className="flex-1 inline-flex items-center justify-center gap-1 bg-slate-800 hover:bg-slate-900 text-white text-xs font-bold px-3 py-2 rounded-xl cursor-pointer min-h-[38px]"
                  >
                    <Edit className="w-3.5 h-3.5 text-amber-300" />
                    <span>{t('ክፍያ መዝግብ', 'Record / Edit')}</span>
                  </button>
                  {row.amountPaid > 0 && (
                    <button
                      type="button"
                      onClick={() => handleResetFee(row.student)}
                      className="p-2 text-rose-600 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-xl cursor-pointer min-h-[38px]"
                      title={t('ክፍያ ሰርዝ', 'Reset Payment')}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>

          {/* Desktop Table (md+) */}
          <div className="hidden md:block bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs text-slate-700">
                <thead className="bg-slate-50 border-b border-slate-200 font-bold uppercase text-[11px] text-slate-700">
                  <tr>
                    <th className="p-3.5">{t('ተ.ቁ', '#')}</th>
                    <th className="p-3.5">{t('ተማሪ (Student)', 'Student')}</th>
                    <th className="p-3.5">{t('መርሐ ግብር', 'Program')}</th>
                    <th className="p-3.5 text-right">{t('የሴሚስተር ክፍያ', 'Expected Fee')}</th>
                    <th className="p-3.5 text-right">{t('የተከፈለ', 'Paid')}</th>
                    <th className="p-3.5 text-right">{t('ቀሪ ሂሳብ', 'Balance')}</th>
                    <th className="p-3.5">{t('ሁኔታ', 'Status')}</th>
                    <th className="p-3.5">{t('ዘዴና ደረሰኝ', 'Method & Receipt')}</th>
                    <th className="p-3.5 text-right">{t('ተግባር', 'Action')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {studentFeeRows.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="p-8 text-center text-slate-400">
                        {t('በዚህ ማጣሪያ የሚገኝ ተማሪ የለም።', 'No students match the selected filters.')}
                      </td>
                    </tr>
                  ) : (
                    studentFeeRows.map((row, idx) => (
                      <tr key={row.student.uid} className="hover:bg-slate-50/80 transition-colors">
                        <td className="p-3.5 font-mono text-slate-400 font-bold">{idx + 1}</td>
                        <td className="p-3.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-bold text-slate-900">{formatStudentName(row.student, lang)}</span>
                            {row.student.graduationStatus === 'DROPPED_OUT' && (
                              <span className="text-[9.5px] bg-rose-100 text-rose-800 border border-rose-300 px-1.5 py-0.5 rounded font-black">
                                {t('⚠️ ያቋረጠ', '⚠️ Dropped Out')}
                              </span>
                            )}
                            {row.student.studyMode === 'SELECTIVE' && (
                              <span className="text-[9.5px] bg-violet-100 text-violet-800 border border-violet-300 px-1.5 py-0.5 rounded font-black">
                                {t('🎯 መርጦ', '🎯 Selective')}
                              </span>
                            )}
                          </div>
                          {row.student.nameEn && (
                            <div className="text-[10px] text-slate-500">
                              {lang === 'en' ? row.student.name : row.student.nameEn}
                            </div>
                          )}
                          <div className="text-[11px] font-mono text-slate-500">{row.student.id}</div>
                        </td>
                        <td className="p-3.5">
                          <span
                            className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                              row.student.program === 'Degree'
                                ? 'bg-indigo-100 text-indigo-800'
                                : 'bg-emerald-100 text-emerald-800'
                            }`}
                          >
                            {formatProgram(row.student.program, lang)}
                          </span>
                        </td>
                        <td className="p-3.5 text-right font-mono font-bold text-slate-800">
                          {formatBirr(row.expectedFee, lang)}
                        </td>
                        <td className="p-3.5 text-right font-mono font-bold text-emerald-700">
                          {formatBirr(row.amountPaid, lang)}
                        </td>
                        <td className={`p-3.5 text-right font-mono font-bold ${row.balance > 0 ? 'text-rose-700' : 'text-slate-400'}`}>
                          {formatBirr(row.balance, lang)}
                        </td>
                        <td className="p-3.5">
                          <span
                            className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-black ${
                              row.status === 'PAID'
                                ? 'bg-emerald-100 text-emerald-800'
                                : row.status === 'PARTIAL'
                                ? 'bg-amber-100 text-amber-800'
                                : 'bg-rose-100 text-rose-800'
                            }`}
                          >
                            {row.status === 'PAID' ? t('ሙሉ ተከፍሏል', 'Paid') : row.status === 'PARTIAL' ? t('በከፊል', 'Partial') : t('አልተከፈለም', 'Unpaid')}
                          </span>
                        </td>
                        <td className="p-3.5 text-[11px] text-slate-600">
                          {row.record && row.amountPaid > 0 ? (
                            <div>
                              <div className="font-semibold">{getMethodLabel(row.record.paymentMethod)}</div>
                              <div className="font-mono text-[10px] text-slate-500">
                                {row.record.receiptNumber ? `#${row.record.receiptNumber}` : ''} {row.record.paymentDate || ''}
                              </div>
                            </div>
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </td>
                        <td className="p-3.5 text-right whitespace-nowrap space-x-1.5 space-x-reverse">
                          {row.status !== 'PAID' && (
                            <button
                              type="button"
                              onClick={() => handleQuickPayFull(row.student)}
                              className="inline-flex items-center gap-1 bg-emerald-700 hover:bg-emerald-800 text-white text-[11px] font-bold px-2.5 py-1.5 rounded-lg cursor-pointer"
                              title={t('ሙሉ ክፍያ በአንድ ጠቅታ መዝግብ', 'Mark full tuition paid')}
                            >
                              <CheckCircle2 className="w-3 h-3" />
                              <span>{t('ሙሉ ክፈል', 'Pay Full')}</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => openFeeModal(row.student)}
                            className="inline-flex items-center gap-1 bg-slate-800 hover:bg-slate-900 text-white text-[11px] font-bold px-2.5 py-1.5 rounded-lg cursor-pointer"
                          >
                            <Edit className="w-3 h-3 text-amber-300" />
                            <span>{t('መዝግብ / አስተካክል', 'Record / Edit')}</span>
                          </button>
                          {row.amountPaid > 0 && (
                            <button
                              type="button"
                              onClick={() => handleResetFee(row.student)}
                              className="inline-flex items-center p-1.5 text-rose-600 hover:bg-rose-50 rounded-lg border border-transparent hover:border-rose-200 cursor-pointer"
                              title={t('ክፍያ ሰርዝ', 'Reset')}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* SUB-TAB 2: INCOME & EXPENSE LEDGER */}
      {subTab === 'ledger' && (
        <div className="space-y-4">
          {/* Combined Income, Expense & Net Balance Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            <div className="bg-indigo-50/80 rounded-2xl border border-indigo-200 p-4 shadow-xs">
              <p className="text-[10px] font-bold text-indigo-800 uppercase">{t('ከተማሪ ክፍያ (ራስ-ሰር ገቢ)', 'Student Tuition (Auto)')}</p>
              <p className="text-lg font-black font-mono text-indigo-950 mt-1">
                {formatBirr(ledgerSummary.tuitionIncome, lang)}
              </p>
              <p className="text-[10px] text-indigo-700 mt-0.5">{t('ከተማሪዎች ሴሚስተር ክፍያ የተገኘ', 'From student tuition payments')}</p>
            </div>

            <div className="bg-teal-50/80 rounded-2xl border border-teal-200 p-4 shadow-xs">
              <p className="text-[10px] font-bold text-teal-800 uppercase">{t('ሌሎች የተመዘገቡ ገቢዎች', 'Other Recorded Income')}</p>
              <p className="text-lg font-black font-mono text-teal-950 mt-1">
                {formatBirr(ledgerSummary.otherIncome, lang)}
              </p>
              <p className="text-[10px] text-teal-700 mt-0.5">{t('ስጦታ፣ መባ፣ ሽያጭ ወዘተ', 'Donations, offerings, books, etc.')}</p>
            </div>

            <div className="bg-emerald-700 text-white rounded-2xl p-4 shadow-sm">
              <div className="flex items-center justify-between">
                <p className="text-[10px] font-bold text-emerald-100 uppercase">{t('ጠቅላላ ገቢ', 'Total Income')}</p>
                <TrendingUp className="w-4 h-4 text-amber-300" />
              </div>
              <p className="text-xl font-black font-mono text-white mt-1">
                {formatBirr(ledgerSummary.totalIncome, lang)}
              </p>
              <p className="text-[10px] text-emerald-200 mt-0.5">{t('የተማሪ ክፍያ + ሌሎች ገቢዎች', 'Tuition + Other Income')}</p>
            </div>

            <div className="bg-rose-700 text-white rounded-2xl p-4 shadow-sm">
              <div className="flex items-center justify-between">
                <p className="text-[10px] font-bold text-rose-100 uppercase">{t('ጠቅላላ ወጪ', 'Total Expense')}</p>
                <TrendingDown className="w-4 h-4 text-amber-300" />
              </div>
              <p className="text-xl font-black font-mono text-white mt-1">
                {formatBirr(ledgerSummary.totalExpense, lang)}
              </p>
              <p className="text-[10px] text-rose-200 mt-0.5">{t('አበል፣ ቁሳቁስ፣ ኪራይ፣ ጥገና', 'Allowances, materials, utilities')}</p>
            </div>

            <div
              className={`rounded-2xl p-4 shadow-sm border ${
                ledgerSummary.netBalance >= 0
                  ? 'bg-slate-900 text-white border-emerald-500/40'
                  : 'bg-rose-950 text-white border-rose-400/50'
              }`}
            >
              <div className="flex items-center justify-between">
                <p className="text-[10px] font-bold text-amber-300 uppercase">{t('የተጣራ ቀሪ ሂሳብ', 'Net Balance')}</p>
                <DollarSign className="w-4 h-4 text-amber-300" />
              </div>
              <p className="text-xl font-black font-mono text-white mt-1">
                {formatBirr(ledgerSummary.netBalance, lang)}
              </p>
              <p className="text-[10px] text-slate-300 mt-0.5">{t('ጠቅላላ ገቢ − ጠቅላላ ወጪ', 'Total Income − Total Expense')}</p>
            </div>
          </div>

          {/* Ledger Filters */}
          <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={ledgerScope}
                onChange={(e) => setLedgerScope(e.target.value as 'TERM' | 'ALL')}
                className="bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-xs font-bold text-slate-800 cursor-pointer"
              >
                <option value="TERM">{t('በተመረጠው ዘመንና ሴሚስተር', 'Selected Year & Semester')}</option>
                <option value="ALL">{t('የሁሉም ጊዜ ጠቅላላ መዝገብ', 'All Academic Terms')}</option>
              </select>

              {ledgerScope === 'TERM' && (
                <>
                  <select
                    value={ledgerYear}
                    onChange={(e) => setLedgerYear(e.target.value)}
                    className="bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-xs font-bold text-slate-800 cursor-pointer"
                  >
                    {availableYears.map((y) => (
                      <option key={y} value={y}>{formatCalendarYear(y, lang)}</option>
                    ))}
                  </select>
                  <select
                    value={ledgerSemester}
                    onChange={(e) => setLedgerSemester(e.target.value)}
                    className="bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-xs font-bold text-slate-800 cursor-pointer"
                  >
                    <option value="1">{formatSemester('1', lang)}</option>
                    <option value="2">{formatSemester('2', lang)}</option>
                  </select>
                </>
              )}

              <select
                value={ledgerTypeFilter}
                onChange={(e) => setLedgerTypeFilter(e.target.value as 'ALL' | LedgerEntryType)}
                className="bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-xs font-bold text-slate-800 cursor-pointer"
              >
                <option value="ALL">{t('ገቢም ወጪም (ሁሉም)', 'All (Income & Expense)')}</option>
                <option value="INCOME">{t('ገቢ ብቻ (Income)', 'Income Only')}</option>
                <option value="EXPENSE">{t('ወጪ ብቻ (Expense)', 'Expense Only')}</option>
              </select>

              <select
                value={ledgerCategoryFilter}
                onChange={(e) => setLedgerCategoryFilter(e.target.value)}
                className="bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-xs font-bold text-slate-800 cursor-pointer"
              >
                <option value="ALL">{t('ሁሉም ምድብ', 'All Categories')}</option>
                {[...INCOME_CATEGORIES, ...EXPENSE_CATEGORIES].map((cat) => (
                  <option key={cat.value} value={cat.value}>{lang === 'en' ? cat.en : cat.am}</option>
                ))}
              </select>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative flex-1 sm:w-52">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={ledgerSearch}
                  onChange={(e) => setLedgerSearch(e.target.value)}
                  placeholder={t('በርዕስ፣ ስም ወይም ደረሰኝ ፈልግ...', 'Search title, party, ref...')}
                  className="w-full pl-8 pr-3 py-2 text-xs border border-slate-300 rounded-xl bg-slate-50 focus:ring-2 focus:ring-emerald-700"
                />
              </div>

              <button
                type="button"
                onClick={handleExportLedgerCsv}
                className="inline-flex items-center gap-1.5 bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-300 text-xs font-bold px-3 py-2 rounded-xl cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>CSV</span>
              </button>

              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold px-3 py-2 rounded-xl cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5 text-amber-300" />
                <span>{t('አትም', 'Print')}</span>
              </button>
            </div>
          </div>

          {/* Mobile Ledger Cards (< md) */}
          <div className="grid grid-cols-1 gap-3 md:hidden">
            {filteredLedgerEntries.length === 0 ? (
              <div className="bg-white rounded-2xl border border-slate-200 p-6 text-center text-xs text-slate-500">
                {t('ምንም የገቢ ወይም የወጪ መዝገብ አልተገኘም። ከላይ ያለውን «ገቢ መዝግብ» ወይም «ወጪ መዝግብ» ይጫኑ።', 'No income or expense entries found. Click Record Income or Record Expense above.')}
              </div>
            ) : (
              filteredLedgerEntries.map((entry) => (
                <div
                  key={entry.id}
                  className={`p-4 rounded-2xl border shadow-xs space-y-2.5 ${
                    entry.type === 'INCOME' ? 'bg-emerald-50/40 border-emerald-200' : 'bg-rose-50/40 border-rose-200'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <span
                        className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-black mb-1 ${
                          entry.type === 'INCOME' ? 'bg-emerald-700 text-white' : 'bg-rose-700 text-white'
                        }`}
                      >
                        {entry.type === 'INCOME' ? t('ገቢ (INCOME)', 'INCOME') : t('ወጪ (EXPENSE)', 'EXPENSE')}
                      </span>
                      <h4 className="font-bold text-slate-900 text-sm">{entry.title}</h4>
                      <p className="text-[11px] text-slate-600">{getCategoryLabel(entry.category)}</p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className={`font-mono font-black text-sm ${entry.type === 'INCOME' ? 'text-emerald-800' : 'text-rose-800'}`}>
                        {entry.type === 'INCOME' ? '+' : '-'}{formatBirr(entry.amount, lang)}
                      </p>
                      <p className="text-[10px] font-mono text-slate-500">{entry.date}</p>
                    </div>
                  </div>
                  {(entry.partyName || entry.referenceNo || entry.notes) && (
                    <p className="text-[11px] text-slate-600">
                      {entry.partyName ? `${t('ስም:', 'Party:')} ${entry.partyName} · ` : ''}
                      {entry.referenceNo ? `#${entry.referenceNo} · ` : ''}
                      {entry.notes || ''}
                    </p>
                  )}
                  <div className="flex items-center justify-between pt-2 border-t border-slate-200/70">
                    <span className="text-[10px] text-slate-500">
                      {formatCalendarYear(entry.academicYear, lang)} · {formatSemester(entry.semester, lang)} · {entry.recordedBy}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => openEditLedgerModal(entry)}
                        className="p-1.5 bg-white hover:bg-slate-100 border border-slate-300 rounded-lg text-slate-700 cursor-pointer"
                      >
                        <Edit className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteLedgerEntry(entry.id)}
                        className="p-1.5 bg-white hover:bg-rose-100 border border-rose-200 rounded-lg text-rose-600 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>

          {/* Desktop Ledger Table (md+) */}
          <div className="hidden md:block bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs text-slate-700">
                <thead className="bg-slate-50 border-b border-slate-200 font-bold uppercase text-[11px] text-slate-700">
                  <tr>
                    <th className="p-3.5">{t('ቀን', 'Date')}</th>
                    <th className="p-3.5">{t('ዓይነት', 'Type')}</th>
                    <th className="p-3.5">{t('ምድብ', 'Category')}</th>
                    <th className="p-3.5">{t('ርዕስ / መግለጫ', 'Description')}</th>
                    <th className="p-3.5">{t('ከፋይ / ተቀባይ', 'Party & Ref')}</th>
                    <th className="p-3.5 text-right">{t('መጠን (ብር)', 'Amount')}</th>
                    <th className="p-3.5">{t('መዝጋቢ', 'Recorded By')}</th>
                    <th className="p-3.5 text-right">{t('ተግባር', 'Actions')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredLedgerEntries.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="p-8 text-center text-slate-400">
                        {t('ምንም የገቢ ወይም የወጪ መዝገብ አልተገኘም።', 'No income or expense entries recorded for this filter.')}
                      </td>
                    </tr>
                  ) : (
                    filteredLedgerEntries.map((entry) => (
                      <tr key={entry.id} className="hover:bg-slate-50/80 transition-colors">
                        <td className="p-3.5 font-mono text-[11px] whitespace-nowrap">
                          <div className="font-bold text-slate-800">{entry.date}</div>
                          <div className="text-[10px] text-slate-400">{entry.academicYear} S{entry.semester}</div>
                        </td>
                        <td className="p-3.5 whitespace-nowrap">
                          <span
                            className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-black ${
                              entry.type === 'INCOME' ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'
                            }`}
                          >
                            {entry.type === 'INCOME' ? t('ገቢ', 'INCOME') : t('ወጪ', 'EXPENSE')}
                          </span>
                        </td>
                        <td className="p-3.5 text-[11px] font-semibold text-slate-700">
                          {getCategoryLabel(entry.category)}
                        </td>
                        <td className="p-3.5">
                          <div className="font-bold text-slate-900">{entry.title}</div>
                          {entry.notes && <div className="text-[11px] text-slate-500 max-w-xs truncate">{entry.notes}</div>}
                        </td>
                        <td className="p-3.5 text-[11px] text-slate-600">
                          <div>{entry.partyName || '—'}</div>
                          <div className="font-mono text-[10px] text-slate-400">
                            {getMethodLabel(entry.paymentMethod)} {entry.referenceNo ? `· #${entry.referenceNo}` : ''}
                          </div>
                        </td>
                        <td
                          className={`p-3.5 text-right font-mono font-black whitespace-nowrap ${
                            entry.type === 'INCOME' ? 'text-emerald-700' : 'text-rose-700'
                          }`}
                        >
                          {entry.type === 'INCOME' ? '+' : '-'}{formatBirr(entry.amount, lang)}
                        </td>
                        <td className="p-3.5 text-[11px] text-slate-600">
                          <div className="font-semibold">{entry.recordedBy}</div>
                          <div className="text-[10px] text-slate-400">{entry.recordedByRole}</div>
                        </td>
                        <td className="p-3.5 text-right whitespace-nowrap space-x-1.5 space-x-reverse">
                          <button
                            type="button"
                            onClick={() => openEditLedgerModal(entry)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-lg text-[11px] font-bold cursor-pointer"
                          >
                            <Edit className="w-3 h-3" />
                            <span>{t('አስተካክል', 'Edit')}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteLedgerEntry(entry.id)}
                            className="inline-flex items-center p-1.5 text-rose-600 hover:bg-rose-50 rounded-lg cursor-pointer"
                            title={t('ሰርዝ', 'Delete')}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: Record / Edit Student Semester Tuition Payment */}
      {editingFeeStudent && (
        <div className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl p-6 max-w-md w-full shadow-2xl border border-slate-200 space-y-4">
            <div className="flex items-center justify-between border-b pb-3">
              <div>
                <h4 className="font-bold text-sm text-slate-900">
                  {t('የተማሪ ሴሚስተር ክፍያ መመዝገቢያ', 'Record Student Semester Fee')}
                </h4>
                <p className="text-xs text-slate-500 mt-0.5">
                  {editingFeeStudent.name} ({editingFeeStudent.id}) · {formatProgram(editingFeeStudent.program, lang)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingFeeStudent(null)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveFeeModal} className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    {t('የሚከፈል መደበኛ ክፍያ (ብር)', 'Expected Semester Fee (ETB)')}
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={1000000}
                    value={feeExpectedInput}
                    onChange={(e) => setFeeExpectedInput(e.target.value)}
                    className="w-full p-2.5 border border-slate-300 rounded-xl bg-slate-50 font-mono font-bold"
                    required
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    {t('የተከፈለ መጠን (ብር)', 'Amount Paid (ETB)')}
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={1000000}
                    value={feePaidInput}
                    onChange={(e) => setFeePaidInput(e.target.value)}
                    className="w-full p-2.5 border border-slate-300 rounded-xl bg-white font-mono font-bold text-emerald-800 focus:ring-2 focus:ring-emerald-700"
                    required
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">{t('የተከፈለበት ቀን', 'Payment Date')}</label>
                  <input
                    type="date"
                    value={feeDateInput}
                    onChange={(e) => setFeeDateInput(e.target.value)}
                    className="w-full p-2.5 border border-slate-300 rounded-xl bg-slate-50"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">{t('የክፍያ ዘዴ', 'Payment Method')}</label>
                  <select
                    value={feeMethodInput}
                    onChange={(e) => setFeeMethodInput(e.target.value as PaymentMethodType)}
                    className="w-full p-2.5 border border-slate-300 rounded-xl bg-slate-50 font-semibold"
                  >
                    {PAYMENT_METHODS.map((m) => (
                      <option key={m.value} value={m.value}>{lang === 'en' ? m.en : m.am}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">{t('የደረሰኝ / ትራንዛክሽን ቁጥር', 'Receipt / Transaction Ref')}</label>
                <input
                  type="text"
                  value={feeReceiptInput}
                  onChange={(e) => setFeeReceiptInput(e.target.value)}
                  placeholder={t('ምሳሌ: REC-2019-014', 'e.g. REC-2019-014')}
                  maxLength={80}
                  className="w-full p-2.5 border border-slate-300 rounded-xl bg-slate-50 font-mono"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">{t('ማስታወሻ (አማራጭ)', 'Notes (Optional)')}</label>
                <textarea
                  rows={2}
                  value={feeNotesInput}
                  onChange={(e) => setFeeNotesInput(e.target.value)}
                  maxLength={400}
                  className="w-full p-2.5 border border-slate-300 rounded-xl bg-slate-50"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingFeeStudent(null)}
                  className="px-4 py-2 border border-slate-300 rounded-xl font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
                >
                  {t('ሰርዝ', 'Cancel')}
                </button>
                <button
                  type="submit"
                  disabled={isSavingFee}
                  className="inline-flex items-center gap-1.5 px-4 py-2 bg-emerald-800 hover:bg-emerald-900 disabled:opacity-60 text-white font-bold rounded-xl shadow-xs cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{isSavingFee ? t('በማስቀመጥ ላይ...', 'Saving...') : t('ክፍያ አስቀምጥ', 'Save Payment')}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: Add / Edit Income or Expense Ledger Entry */}
      {ledgerModalOpen && (
        <div className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl p-6 max-w-lg w-full shadow-2xl border border-slate-200 space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b pb-3">
              <h4 className="font-bold text-sm text-slate-900 flex items-center gap-2">
                {entryType === 'INCOME' ? (
                  <TrendingUp className="w-4 h-4 text-emerald-700" />
                ) : (
                  <TrendingDown className="w-4 h-4 text-rose-700" />
                )}
                <span>
                  {editingLedgerId
                    ? t('የገቢ/ወጪ መዝገብ ማስተካከያ', 'Edit Financial Entry')
                    : entryType === 'INCOME'
                    ? t('አዲስ ገቢ መመዝገቢያ', 'Record New Income')
                    : t('አዲስ ወጪ መመዝገቢያ', 'Record New Expense')}
                </span>
              </h4>
              <button
                type="button"
                onClick={() => setLedgerModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveLedgerModal} className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setEntryType('INCOME');
                    setEntryCategory('DONATION');
                  }}
                  className={`py-2 px-3 rounded-xl font-bold border cursor-pointer ${
                    entryType === 'INCOME'
                      ? 'bg-emerald-700 text-white border-emerald-700'
                      : 'bg-slate-50 text-slate-700 border-slate-300'
                  }`}
                >
                  {t('ገቢ (INCOME)', 'INCOME')}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setEntryType('EXPENSE');
                    setEntryCategory('INSTRUCTOR_ALLOWANCE');
                  }}
                  className={`py-2 px-3 rounded-xl font-bold border cursor-pointer ${
                    entryType === 'EXPENSE'
                      ? 'bg-rose-700 text-white border-rose-700'
                      : 'bg-slate-50 text-slate-700 border-slate-300'
                  }`}
                >
                  {t('ወጪ (EXPENSE)', 'EXPENSE')}
                </button>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">{t('ምድብ (Category)', 'Category')}</label>
                <select
                  value={entryCategory}
                  onChange={(e) => setEntryCategory(e.target.value as LedgerCategory)}
                  className="w-full p-2.5 border border-slate-300 rounded-xl bg-slate-50 font-semibold"
                >
                  {(entryType === 'INCOME' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES).map((c) => (
                    <option key={c.value} value={c.value}>{lang === 'en' ? c.en : c.am}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">{t('ርዕስ / መግለጫ *', 'Title / Description *')}</label>
                <input
                  type="text"
                  value={entryTitle}
                  onChange={(e) => setEntryTitle(e.target.value)}
                  placeholder={
                    entryType === 'INCOME'
                      ? t('ምሳሌ: ከቤተ ክርስቲያን አባላት የተሰበሰበ ስጦታ', 'e.g. Church member donation for Bible School')
                      : t('ምሳሌ: የመምህር አበል ክፍያ', 'e.g. Instructor monthly allowance')
                  }
                  maxLength={200}
                  className="w-full p-2.5 border border-slate-300 rounded-xl bg-slate-50"
                  required
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">{t('የገንዘብ መጠን (ብር) *', 'Amount (ETB) *')}</label>
                  <input
                    type="number"
                    min={1}
                    step="0.01"
                    max={100000000}
                    value={entryAmount}
                    onChange={(e) => setEntryAmount(e.target.value)}
                    placeholder="0.00"
                    className="w-full p-2.5 border border-slate-300 rounded-xl bg-white font-mono font-bold text-slate-900 focus:ring-2 focus:ring-emerald-700"
                    required
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">{t('ቀን *', 'Date *')}</label>
                  <input
                    type="date"
                    value={entryDate}
                    onChange={(e) => setEntryDate(e.target.value)}
                    className="w-full p-2.5 border border-slate-300 rounded-xl bg-slate-50"
                    required
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">{t('ዘመን', 'Year')}</label>
                  <select
                    value={entryYear}
                    onChange={(e) => setEntryYear(e.target.value)}
                    className="w-full p-2.5 border border-slate-300 rounded-xl bg-slate-50 font-semibold"
                  >
                    {availableYears.map((y) => (
                      <option key={y} value={y}>{y}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">{t('ሴሚስተር', 'Semester')}</label>
                  <select
                    value={entrySemester}
                    onChange={(e) => setEntrySemester(e.target.value)}
                    className="w-full p-2.5 border border-slate-300 rounded-xl bg-slate-50 font-semibold"
                  >
                    <option value="1">1</option>
                    <option value="2">2</option>
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">{t('የክፍያ ዘዴ', 'Method')}</label>
                  <select
                    value={entryMethod}
                    onChange={(e) => setEntryMethod(e.target.value as PaymentMethodType)}
                    className="w-full p-2.5 border border-slate-300 rounded-xl bg-slate-50 font-semibold"
                  >
                    {PAYMENT_METHODS.map((m) => (
                      <option key={m.value} value={m.value}>{lang === 'en' ? m.en : m.am}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    {entryType === 'INCOME' ? t('ከፋይ / ሰጪ ስም', 'Payer / Donor') : t('ተቀባይ ስም', 'Payee / Recipient')}
                  </label>
                  <input
                    type="text"
                    value={entryParty}
                    onChange={(e) => setEntryParty(e.target.value)}
                    maxLength={160}
                    className="w-full p-2.5 border border-slate-300 rounded-xl bg-slate-50"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">{t('ደረሰኝ / ቫውቸር ቁጥር', 'Receipt / Voucher No')}</label>
                  <input
                    type="text"
                    value={entryRef}
                    onChange={(e) => setEntryRef(e.target.value)}
                    maxLength={80}
                    className="w-full p-2.5 border border-slate-300 rounded-xl bg-slate-50 font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">{t('ተጨማሪ ማስታወሻ', 'Notes')}</label>
                <textarea
                  rows={2}
                  value={entryNotes}
                  onChange={(e) => setEntryNotes(e.target.value)}
                  maxLength={600}
                  className="w-full p-2.5 border border-slate-300 rounded-xl bg-slate-50"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setLedgerModalOpen(false)}
                  className="px-4 py-2 border border-slate-300 rounded-xl font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
                >
                  {t('ሰርዝ', 'Cancel')}
                </button>
                <button
                  type="submit"
                  disabled={isSavingEntry}
                  className={`inline-flex items-center gap-1.5 px-4 py-2 text-white font-bold rounded-xl shadow-xs cursor-pointer disabled:opacity-60 ${
                    entryType === 'INCOME' ? 'bg-emerald-800 hover:bg-emerald-900' : 'bg-rose-700 hover:bg-rose-800'
                  }`}
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{isSavingEntry ? t('በማስቀመጥ ላይ...', 'Saving...') : t('መዝግብ', 'Save Entry')}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
