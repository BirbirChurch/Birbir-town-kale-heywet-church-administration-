import React, { useMemo, useRef, useState } from 'react';
import {
  GraduationCap,
  Wallet,
  UserCheck,
  Plus,
  Search,
  Download,
  Printer,
  Edit2,
  Trash2,
  X,
  CheckCircle2,
  FileSpreadsheet,
  Phone,
  Mail,
  BookOpen,
  Calendar,
  Award,
  Eye,
  LayoutGrid,
  List,
  Upload,
  AlertCircle,
  SlidersHorizontal,
  ChevronDown,
  ChevronUp
} from 'lucide-react';
import {
  BibleSchoolProgram,
  BibleSchoolSemesterFeeDecision,
  BibleSchoolSemesterKey,
  BibleSchoolStudentRecord,
  BibleSchoolTeacherRecord,
  ChurchHRRecord,
  ChurchMember,
  DepartmentFinanceRecord
} from '../types';
import { useLanguage } from '../context/LanguageContext';
import { generateUniqueId } from '../utils/idGenerator';
import { normalizeAmharicSearchText } from '../utils/amharicSearchAndChapel';
import { PersonPhotoField, PersonPhotoValue } from './PersonPhotoField';
import { PersonAvatarBadge } from './PersonAvatarBadge';
import { DualDateInput, DualDateBadge } from './DualDate';
import { ExportPhotoButton } from './ExportPhotoButton';
import {
  StudentSpreadsheetSheet,
  StudentColumnMapping,
  StudentImportDefaults,
  readStudentSpreadsheetFile,
  detectBibleSchoolStudentColumns,
  parseBibleSchoolStudentRows,
  exportBibleSchoolStudentsCsv,
  downloadBibleSchoolSampleCsv,
  downloadBibleSchoolSampleExcel
} from '../utils/bibleSchoolStudentImport';

export type BibleSchoolActiveMode = 'students' | 'fee_decisions' | 'teachers';

interface BibleSchoolWorkspacePanelProps {
  mode: BibleSchoolActiveMode;
  currentYear: string;
  students: BibleSchoolStudentRecord[];
  feeDecisions: BibleSchoolSemesterFeeDecision[];
  teachers: BibleSchoolTeacherRecord[];
  finances: DepartmentFinanceRecord[];
  churchMembers: ChurchMember[];
  hrRecords?: ChurchHRRecord[];
  chapelList: string[];
  compactTables?: boolean;
  onSaveStudents: (next: BibleSchoolStudentRecord[]) => void;
  onSaveFeeDecisions: (next: BibleSchoolSemesterFeeDecision[]) => void;
  onSaveTeachers: (next: BibleSchoolTeacherRecord[]) => void;
  onAddFinanceEntry: (entry: Omit<DepartmentFinanceRecord, 'id'>) => void;
  onNavigateToFinanceLedger?: () => void;
}

const SEMESTER_OPTIONS: { key: BibleSchoolSemesterKey; labelAm: string; labelEn: string }[] = [
  { key: 'sem1', labelAm: '1ኛ ሰሚስተር', labelEn: 'Semester 1' },
  { key: 'sem2', labelAm: '2ኛ ሰሚስተር', labelEn: 'Semester 2' },
  { key: 'summer', labelAm: 'ክረምት / ልዩ', labelEn: 'Summer / Special' }
];

const PROGRAM_OPTIONS: { key: BibleSchoolProgram; labelAm: string; labelEn: string }[] = [
  { key: 'degree', labelAm: 'የድግሪ ፕሮግራም (Degree)', labelEn: 'Degree Program' },
  { key: 'diploma', labelAm: 'የድፕሎማ ፕሮግራም (Diploma)', labelEn: 'Diploma Program' }
];

const YEAR_LEVEL_OPTIONS = ['1ኛ ዓመት', '2ኛ ዓመት', '3ኛ ዓመት', '4ኛ ዓመት', 'ተከታታይ / ልዩ'];
const STUDY_MODES = ['ቀን (Regular)', 'ማታ (Evening)', 'ቅዳሜና እሁድ (Weekend)'];
const SCHOLARSHIP_STATUSES = ['መደበኛ ከፋይ', 'ግማሽ ነጻ (50%)', 'ሙሉ ነጻ (Scholarship)'];
const STUDENT_STATUSES = ['ንቁ (በመማር ላይ)', 'የተመረቀ', 'በእረፍት', 'የተቋረጠ'];

const TEACHER_QUALIFICATIONS = [
  'ዶክትሬት (PhD / D.Min)',
  'ማስተርስ (M.Th / M.Div / M.A.)',
  'ባችለር ድግሪ (B.Th / B.A.)',
  'ድፕሎማ (Bible Diploma)',
  'ሰርተፊኬት (Certificate)'
];
const TEACHER_EMPLOYMENT_TYPES = ['ቋሚ መምህር', 'ተጋባዥ መምህር', 'በፈቃደኝነት አገልጋይ'];
const TEACHER_STATUSES = ['ንቁ', 'በእረፍት', 'የተጠናቀቀ'];

const getSemesterLabel = (key: BibleSchoolSemesterKey, lang: 'am' | 'en') => {
  const found = SEMESTER_OPTIONS.find((s) => s.key === key) || SEMESTER_OPTIONS[0];
  return lang === 'en' ? found.labelEn : found.labelAm;
};

const getProgramShort = (p: BibleSchoolProgram, lang: 'am' | 'en') =>
  p === 'degree' ? (lang === 'en' ? 'Degree' : 'ድግሪ') : lang === 'en' ? 'Diploma' : 'ድፕሎማ';

export const BibleSchoolWorkspacePanel: React.FC<BibleSchoolWorkspacePanelProps> = ({
  mode,
  currentYear,
  students,
  feeDecisions,
  teachers,
  finances,
  churchMembers,
  hrRecords = [],
  chapelList,
  compactTables = false,
  onSaveStudents,
  onSaveFeeDecisions,
  onSaveTeachers,
  onAddFinanceEntry,
  onNavigateToFinanceLedger
}) => {
  const { lang, t, chapelLabel } = useLanguage();
  const rowPad = compactTables ? 'py-2' : 'py-2.5';

  // ==================== SHARED FEE DECISION RESOLVER ====================
  const resolveDecidedFeeForStudent = (st: BibleSchoolStudentRecord): number => {
    if (st.scholarshipStatus === 'ሙሉ ነጻ (Scholarship)') return 0;
    if (typeof st.decidedFeeOverride === 'number' && !Number.isNaN(st.decidedFeeOverride)) {
      return Math.max(0, st.decidedFeeOverride);
    }
    const matchingDecision =
      feeDecisions.find(
        (d) =>
          String(d.year) === String(st.academicYear || currentYear) &&
          d.semester === st.semester &&
          d.program === st.program
      ) ||
      feeDecisions.find(
        (d) => d.semester === st.semester && d.program === st.program
      ) ||
      feeDecisions.find((d) => d.program === st.program);

    const baseTotal = matchingDecision
      ? (Number(matchingDecision.tuitionAmount) || 0) +
        (Number(matchingDecision.registrationFee) || 0) +
        (Number(matchingDecision.bookAndExamFee) || 0)
      : 0;
    if (st.scholarshipStatus === 'ግማሽ ነጻ (50%)') {
      return Math.round(baseTotal * 0.5);
    }
    return baseTotal;
  };

  // ==================== 1. DEGREE & DIPLOMA STUDENTS STATE ====================
  const studentsRef = useRef<HTMLDivElement>(null);
  const [programFilter, setProgramFilter] = useState<'all' | BibleSchoolProgram>('all');
  const [semesterFilter, setSemesterFilter] = useState<'all' | BibleSchoolSemesterKey>('all');
  const [studentChapelFilter, setStudentChapelFilter] = useState<string>('all');
  const [studentSearch, setStudentSearch] = useState('');
  const [feedbackBanner, setFeedbackBanner] = useState('');

  // Add/Edit Student Modal
  const [isStudentModalOpen, setIsStudentModalOpen] = useState(false);
  const [editingStudentId, setEditingStudentId] = useState<number | null>(null);
  const [stName, setStName] = useState('');
  const [stCode, setStCode] = useState('');
  const [stLinkedMemberId, setStLinkedMemberId] = useState<number | undefined>(undefined);
  const [stGender, setStGender] = useState<'ወ' | 'ሴ'>('ወ');
  const [stAge, setStAge] = useState('');
  const [stPhone, setStPhone] = useState('');
  const [stChapel, setStChapel] = useState(chapelList[0] || '');
  const [stProgram, setStProgram] = useState<BibleSchoolProgram>('degree');
  const [stYearLevel, setStYearLevel] = useState(YEAR_LEVEL_OPTIONS[0]);
  const [stAcademicYear, setStAcademicYear] = useState(currentYear);
  const [stSemester, setStSemester] = useState<BibleSchoolSemesterKey>('sem1');
  const [stStudyMode, setStStudyMode] = useState(STUDY_MODES[0]);
  const [stScholarship, setStScholarship] = useState(SCHOLARSHIP_STATUSES[0]);
  const [stFeeOverride, setStFeeOverride] = useState('');
  const [stPaidAmount, setStPaidAmount] = useState('0');
  const [stReceipt, setStReceipt] = useState('');
  const [stPaymentDate, setStPaymentDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [stStatus, setStStatus] = useState(STUDENT_STATUSES[0]);
  const [stNotes, setStNotes] = useState('');
  const [stAlsoSyncToFinance, setStAlsoSyncToFinance] = useState(false);

  // Quick Payment Modal
  const [payingStudent, setPayingStudent] = useState<BibleSchoolStudentRecord | null>(null);
  const [payAddAmount, setPayAddAmount] = useState('');
  const [payReceiptNo, setPayReceiptNo] = useState('');
  const [payDate, setPayDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [paySyncLedger, setPaySyncLedger] = useState(true);

  // CSV / Excel Student Import Modal
  const importFileInputRef = useRef<HTMLInputElement>(null);
  const [isImportModalOpen, setIsImportModalOpen] = useState(false);
  const [importFileName, setImportFileName] = useState('');
  const [importLoading, setImportLoading] = useState(false);
  const [importError, setImportError] = useState('');
  const [isImportDragging, setIsImportDragging] = useState(false);
  const [importSheets, setImportSheets] = useState<StudentSpreadsheetSheet[]>([]);
  const [selectedImportSheet, setSelectedImportSheet] = useState('');
  const [columnMapping, setColumnMapping] = useState<StudentColumnMapping | null>(null);
  const [showColumnMapper, setShowColumnMapper] = useState(false);
  const [importMode, setImportMode] = useState<'skip_duplicates' | 'update_existing' | 'replace_all'>('skip_duplicates');
  const [syncImportPaidToFinance, setSyncImportPaidToFinance] = useState(false);
  const [excludedCandidateRows, setExcludedCandidateRows] = useState<number[]>([]);
  const [importDefaults, setImportDefaults] = useState<StudentImportDefaults>(() => ({
    academicYear: currentYear,
    program: 'degree',
    semester: 'sem1',
    yearLevel: YEAR_LEVEL_OPTIONS[0],
    studyMode: STUDY_MODES[0],
    chapel: chapelList[0] || '',
    scholarshipStatus: SCHOLARSHIP_STATUSES[0],
    status: STUDENT_STATUSES[0]
  }));

  const memberSuggestions = useMemo(() => {
    const q = normalizeAmharicSearchText(stName);
    if (!q || q.length < 2) return [];
    return churchMembers
      .filter((m) => normalizeAmharicSearchText(m.name).includes(q))
      .slice(0, 7);
  }, [stName, churchMembers]);

  const filteredStudents = useMemo(() => {
    const q = normalizeAmharicSearchText(studentSearch);
    return students.filter((st) => {
      if (programFilter !== 'all' && st.program !== programFilter) return false;
      if (semesterFilter !== 'all' && st.semester !== semesterFilter) return false;
      if (studentChapelFilter !== 'all' && (st.chapel || '') !== studentChapelFilter) return false;
      if (q) {
        const hay = `${normalizeAmharicSearchText(st.name)} ${normalizeAmharicSearchText(st.studentCode || '')} ${normalizeAmharicSearchText(st.phone || '')} ${normalizeAmharicSearchText(st.chapel || '')}`;
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [students, programFilter, semesterFilter, studentChapelFilter, studentSearch]);

  const studentStats = useMemo(() => {
    let degreeTotal = 0;
    let degreeMale = 0;
    let degreeFemale = 0;
    let diplomaTotal = 0;
    let diplomaMale = 0;
    let diplomaFemale = 0;
    let totalDecidedFee = 0;
    let totalPaid = 0;

    students.forEach((st) => {
      const isF = st.gender === 'ሴ';
      if (st.program === 'degree') {
        degreeTotal += 1;
        if (isF) degreeFemale += 1;
        else degreeMale += 1;
      } else {
        diplomaTotal += 1;
        if (isF) diplomaFemale += 1;
        else diplomaMale += 1;
      }
      totalDecidedFee += resolveDecidedFeeForStudent(st);
      totalPaid += Number(st.paidAmount) || 0;
    });

    const remaining = Math.max(0, totalDecidedFee - totalPaid);
    const pct = totalDecidedFee > 0 ? Math.min(100, Math.round((totalPaid / totalDecidedFee) * 100)) : 0;

    return {
      degreeTotal,
      degreeMale,
      degreeFemale,
      diplomaTotal,
      diplomaMale,
      diplomaFemale,
      totalStudents: students.length,
      totalDecidedFee,
      totalPaid,
      remaining,
      pct
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [students, feeDecisions, currentYear]);

  const openAddStudentModal = (defaultProgram: BibleSchoolProgram = 'degree') => {
    setEditingStudentId(null);
    setStName('');
    setStCode(`BS-${defaultProgram === 'degree' ? 'DEG' : 'DIP'}-${String(students.length + 1).padStart(3, '0')}`);
    setStLinkedMemberId(undefined);
    setStGender('ወ');
    setStAge('');
    setStPhone('');
    setStChapel(chapelList[0] || '');
    setStProgram(defaultProgram);
    setStYearLevel(YEAR_LEVEL_OPTIONS[0]);
    setStAcademicYear(currentYear);
    setStSemester(semesterFilter === 'all' ? 'sem1' : semesterFilter);
    setStStudyMode(STUDY_MODES[0]);
    setStScholarship(SCHOLARSHIP_STATUSES[0]);
    setStFeeOverride('');
    setStPaidAmount('0');
    setStReceipt('');
    setStPaymentDate(new Date().toISOString().split('T')[0]);
    setStStatus(STUDENT_STATUSES[0]);
    setStNotes('');
    setStAlsoSyncToFinance(false);
    setIsStudentModalOpen(true);
  };

  const openEditStudentModal = (st: BibleSchoolStudentRecord) => {
    setEditingStudentId(st.id);
    setStName(st.name);
    setStCode(st.studentCode || '');
    setStLinkedMemberId(st.linkedMemberId);
    setStGender(st.gender === 'ሴ' ? 'ሴ' : 'ወ');
    setStAge(st.age ? String(st.age) : '');
    setStPhone(st.phone || '');
    setStChapel(st.chapel || '');
    setStProgram(st.program);
    setStYearLevel(st.yearLevel || YEAR_LEVEL_OPTIONS[0]);
    setStAcademicYear(st.academicYear || currentYear);
    setStSemester(st.semester || 'sem1');
    setStStudyMode(st.studyMode || STUDY_MODES[0]);
    setStScholarship(st.scholarshipStatus || SCHOLARSHIP_STATUSES[0]);
    setStFeeOverride(
      typeof st.decidedFeeOverride === 'number' ? String(st.decidedFeeOverride) : ''
    );
    setStPaidAmount(String(st.paidAmount || 0));
    setStReceipt(st.receiptNumber || '');
    setStPaymentDate(st.paymentDate || new Date().toISOString().split('T')[0]);
    setStStatus(st.status || STUDENT_STATUSES[0]);
    setStNotes(st.notes || '');
    setStAlsoSyncToFinance(false);
    setIsStudentModalOpen(true);
  };

  const handleSaveStudentSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!stName.trim()) return;
    const paidNum = Math.max(0, Number(stPaidAmount) || 0);
    const overrideNum = stFeeOverride.trim() !== '' ? Math.max(0, Number(stFeeOverride) || 0) : undefined;

    const record: BibleSchoolStudentRecord = {
      id: editingStudentId ?? generateUniqueId(),
      studentCode: stCode.trim() || undefined,
      linkedMemberId: stLinkedMemberId,
      name: stName.trim(),
      gender: stGender,
      age: stAge.trim() || undefined,
      phone: stPhone.trim() || undefined,
      chapel: stChapel.trim() || undefined,
      program: stProgram,
      yearLevel: stYearLevel,
      academicYear: stAcademicYear.trim() || currentYear,
      semester: stSemester,
      studyMode: stStudyMode,
      decidedFeeOverride: overrideNum,
      paidAmount: paidNum,
      receiptNumber: stReceipt.trim() || undefined,
      paymentDate: paidNum > 0 ? stPaymentDate : undefined,
      scholarshipStatus: stScholarship,
      status: stStatus,
      enrolledDate: new Date().toISOString().split('T')[0],
      notes: stNotes.trim() || undefined
    };

    if (editingStudentId !== null) {
      onSaveStudents(students.map((s) => (s.id === editingStudentId ? record : s)));
      setFeedbackBanner(t(`✓ የተማሪ "${record.name}" መረጃ ተዘምኗል።`, `✓ Updated student "${record.name}".`));
    } else {
      onSaveStudents([record, ...students]);
      if (stAlsoSyncToFinance && paidNum > 0) {
        onAddFinanceEntry({
          date: stPaymentDate || new Date().toISOString().split('T')[0],
          type: 'ገቢ',
          category: 'የምዝገባና ወርሃዊ ክፍያ',
          description: `${getProgramShort(stProgram, 'am')} ተማሪ ${record.name} (${getSemesterLabel(stSemester, 'am')}) ክፍያ`,
          amount: paidNum,
          receiptOrRef: stReceipt.trim() || record.studentCode || ''
        });
      }
      setFeedbackBanner(t(`✓ ተማሪ "${record.name}" ተመዝግቧል።`, `✓ Added student "${record.name}".`));
    }
    setIsStudentModalOpen(false);
    setTimeout(() => setFeedbackBanner(''), 4000);
  };

  const handleConfirmQuickPayment = (e: React.FormEvent) => {
    e.preventDefault();
    if (!payingStudent) return;
    const addAmt = Number(payAddAmount) || 0;
    if (addAmt <= 0) return;

    const updatedPaid = (Number(payingStudent.paidAmount) || 0) + addAmt;
    onSaveStudents(
      students.map((s) =>
        s.id === payingStudent.id
          ? {
              ...s,
              paidAmount: updatedPaid,
              receiptNumber: payReceiptNo.trim() || s.receiptNumber,
              paymentDate: payDate || s.paymentDate
            }
          : s
      )
    );

    if (paySyncLedger) {
      onAddFinanceEntry({
        date: payDate || new Date().toISOString().split('T')[0],
        type: 'ገቢ',
        category: 'የምዝገባና ወርሃዊ ክፍያ',
        description: `${getProgramShort(payingStudent.program, 'am')} ተማሪ ${payingStudent.name} — ${getSemesterLabel(payingStudent.semester, 'am')} ክፍያ`,
        amount: addAmt,
        receiptOrRef: payReceiptNo.trim() || payingStudent.studentCode || ''
      });
    }

    setFeedbackBanner(
      t(
        `✓ ለ${payingStudent.name} ${addAmt.toLocaleString()} ብር ክፍያ ተመዝግቧል${paySyncLedger ? ' (ወደ ገቢ መዝገብም ገብቷል)' : ''}።`,
        `✓ Recorded ${addAmt.toLocaleString()} ETB payment for ${payingStudent.name}.`
      )
    );
    setPayingStudent(null);
    setPayAddAmount('');
    setPayReceiptNo('');
    setTimeout(() => setFeedbackBanner(''), 4500);
  };

  const handleExportStudentsExcel = async () => {
    const XLSX = await import('xlsx');
    const wb = XLSX.utils.book_new();
    const mapRows = (list: BibleSchoolStudentRecord[]) =>
      list.map((st, idx) => {
        const decided = resolveDecidedFeeForStudent(st);
        const paid = Number(st.paidAmount) || 0;
        const bal = Math.max(0, decided - paid);
        return {
          'ተ.ቁ': idx + 1,
          'መለያ ቁጥር': st.studentCode || '-',
          'ሙሉ ስም': st.name,
          'ጾታ': st.gender,
          'ስልክ': st.phone || '-',
          'ቻፕል': st.chapel || '-',
          'ፕሮግራም': getProgramShort(st.program, 'am'),
          'ደረጃ / ዓመት': st.yearLevel,
          'ዓ/ም': st.academicYear,
          'ሰሚስተር': getSemesterLabel(st.semester, 'am'),
          'የተወሰነ ክፍያ (ብር)': decided,
          'የተከፈለ (ብር)': paid,
          'ቀሪ ዕዳ (ብር)': bal,
          'ደረሰኝ ቁጥር': st.receiptNumber || '-',
          'የክፍያ ሁኔታ': st.scholarshipStatus || 'መደበኛ ከፋይ',
          'ሁኔታ': st.status
        };
      });

    const degreeRows = mapRows(filteredStudents.filter((s) => s.program === 'degree'));
    const diplomaRows = mapRows(filteredStudents.filter((s) => s.program === 'diploma'));
    const allRows = mapRows(filteredStudents);

    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet(allRows.length ? allRows : [{ መልዕክት: 'ምንም ተማሪ የለም' }]),
      'ሁሉም_ተማሪዎች'
    );
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet(degreeRows.length ? degreeRows : [{ መልዕክት: 'ምንም የድግሪ ተማሪ የለም' }]),
      'የድግሪ_ተማሪዎች'
    );
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet(diplomaRows.length ? diplomaRows : [{ መልዕክት: 'ምንም የድፕሎማ ተማሪ የለም' }]),
      'የድፕሎማ_ተማሪዎች'
    );

    XLSX.writeFile(wb, `የመጽሐፍ_ቅዱስ_ትቤት_ድግሪና_ድፕሎማ_ተማሪዎች_${currentYear}.xlsx`);
  };

  const handleExportStudentsCsv = () => {
    exportBibleSchoolStudentsCsv(
      filteredStudents,
      resolveDecidedFeeForStudent,
      `የመጽሐፍ_ቅዱስ_ትቤት_ተማሪዎች_${currentYear}.csv`
    );
  };

  const activeImportSheet = useMemo(
    () => importSheets.find((s) => s.name === selectedImportSheet) || importSheets[0] || null,
    [importSheets, selectedImportSheet]
  );

  const parsedImportCandidates = useMemo(() => {
    if (!activeImportSheet || !columnMapping) return [];
    return parseBibleSchoolStudentRows({
      rows: activeImportSheet.rows,
      sheetName: activeImportSheet.name,
      mapping: columnMapping,
      defaults: importDefaults,
      chapelList,
      churchMembers,
      existingStudents: students
    });
  }, [activeImportSheet, columnMapping, importDefaults, chapelList, churchMembers, students]);

  const selectedImportCandidates = useMemo(() => {
    const excludedSet = new Set(excludedCandidateRows);
    return parsedImportCandidates.filter((c) => !excludedSet.has(c.rowNumber));
  }, [parsedImportCandidates, excludedCandidateRows]);

  const openStudentImportModal = () => {
    setImportFileName('');
    setImportError('');
    setImportLoading(false);
    setIsImportDragging(false);
    setImportSheets([]);
    setSelectedImportSheet('');
    setColumnMapping(null);
    setShowColumnMapper(false);
    setImportMode('skip_duplicates');
    setSyncImportPaidToFinance(false);
    setExcludedCandidateRows([]);
    setImportDefaults({
      academicYear: currentYear,
      program: programFilter === 'all' ? 'degree' : programFilter,
      semester: semesterFilter === 'all' ? 'sem1' : semesterFilter,
      yearLevel: YEAR_LEVEL_OPTIONS[0],
      studyMode: STUDY_MODES[0],
      chapel: studentChapelFilter !== 'all' ? studentChapelFilter : chapelList[0] || '',
      scholarshipStatus: SCHOLARSHIP_STATUSES[0],
      status: STUDENT_STATUSES[0]
    });
    setIsImportModalOpen(true);
  };

  const handleStudentImportFile = async (file: File | undefined) => {
    if (!file) return;
    setImportLoading(true);
    setImportError('');
    setImportFileName(file.name);
    setExcludedCandidateRows([]);

    try {
      const { sheets, defaultSheetName } = await readStudentSpreadsheetFile(file);
      if (sheets.length === 0) {
        setImportSheets([]);
        setSelectedImportSheet('');
        setColumnMapping(null);
        setImportError(
          t(
            'በተመረጠው ፋይል ውስጥ ምንም መረጃ አልተገኘም። እባክዎ ትክክለኛ CSV ወይም Excel ፋይል ይምረጡ።',
            'No data rows were found in the selected file. Please check the CSV or Excel file.'
          )
        );
        return;
      }

      const targetSheet = sheets.find((s) => s.name === defaultSheetName) || sheets[0];
      const detected = detectBibleSchoolStudentColumns(targetSheet.rows);
      setImportSheets(sheets);
      setSelectedImportSheet(targetSheet.name);
      setColumnMapping(detected);
      if (detected.nameIdx === -1) {
        setShowColumnMapper(true);
      }
    } catch (err) {
      console.error('Bible school student import error:', err);
      setImportSheets([]);
      setColumnMapping(null);
      setImportError(
        t(
          'ፋይሉን ማንበብ አልተቻለም። እባክዎ ፋይሉ .xlsx, .xls, .csv ወይም .tsv መሆኑን ያረጋግጡ።',
          'Could not read this file. Please ensure it is a valid .xlsx, .xls, .csv, or .tsv file.'
        )
      );
    } finally {
      setImportLoading(false);
    }
  };

  const handleImportSheetSwitch = (sheetName: string) => {
    setSelectedImportSheet(sheetName);
    setExcludedCandidateRows([]);
    const found = importSheets.find((s) => s.name === sheetName);
    if (found) {
      const detected = detectBibleSchoolStudentColumns(found.rows);
      setColumnMapping(detected);
      if (detected.nameIdx === -1) {
        setShowColumnMapper(true);
      }
    }
  };

  const toggleImportCandidateRow = (rowNumber: number) => {
    setExcludedCandidateRows((prev) =>
      prev.includes(rowNumber) ? prev.filter((r) => r !== rowNumber) : [...prev, rowNumber]
    );
  };

  const handleConfirmStudentImport = () => {
    if (selectedImportCandidates.length === 0) return;

    let addedCount = 0;
    let updatedCount = 0;
    let skippedCount = 0;
    let nextStudents: BibleSchoolStudentRecord[] = [];
    let importedPaidSum = 0;

    if (importMode === 'replace_all') {
      nextStudents = selectedImportCandidates.map((c) => {
        importedPaidSum += Number(c.record.paidAmount) || 0;
        return c.record;
      });
      addedCount = nextStudents.length;
    } else if (importMode === 'update_existing') {
      const updatesById = new Map<number, BibleSchoolStudentRecord>();
      const newRecords: BibleSchoolStudentRecord[] = [];

      selectedImportCandidates.forEach((c) => {
        if (c.matchedExistingId !== undefined) {
          updatesById.set(c.matchedExistingId, {
            ...c.record,
            id: c.matchedExistingId
          });
          updatedCount += 1;
          importedPaidSum += Number(c.record.paidAmount) || 0;
        } else {
          newRecords.push(c.record);
          addedCount += 1;
          importedPaidSum += Number(c.record.paidAmount) || 0;
        }
      });

      const updatedExisting = students.map((st) =>
        updatesById.has(st.id) ? updatesById.get(st.id)! : st
      );
      nextStudents = [...newRecords, ...updatedExisting];
    } else {
      // skip_duplicates
      const newRecords: BibleSchoolStudentRecord[] = [];
      selectedImportCandidates.forEach((c) => {
        if (c.matchedExistingId !== undefined) {
          skippedCount += 1;
        } else {
          newRecords.push(c.record);
          addedCount += 1;
          importedPaidSum += Number(c.record.paidAmount) || 0;
        }
      });
      nextStudents = [...newRecords, ...students];
    }

    onSaveStudents(nextStudents);

    if (syncImportPaidToFinance && importedPaidSum > 0) {
      onAddFinanceEntry({
        date: new Date().toISOString().split('T')[0],
        type: 'ገቢ',
        category: 'የምዝገባና ወርሃዊ ክፍያ',
        description: `በCSV/Excel የገቡ ${addedCount + updatedCount} ተማሪዎች ክፍያ (${importFileName || 'Import'})`,
        amount: importedPaidSum,
        receiptOrRef: importFileName || 'BULK-IMPORT'
      });
    }

    setIsImportModalOpen(false);
    setFeedbackBanner(
      t(
        `✓ ከ${importFileName || 'ፋይሉ'} ${addedCount} አዲስ ተማሪዎች ገብተዋል${
          updatedCount > 0 ? `፣ ${updatedCount} ተዘምነዋል` : ''
        }${skippedCount > 0 ? ` (${skippedCount} ተመሳሳይ ተዘሏል)` : ''}።`,
        `✓ Imported ${addedCount} new students${
          updatedCount > 0 ? `, updated ${updatedCount}` : ''
        }${skippedCount > 0 ? ` (${skippedCount} duplicates skipped)` : ''}.`
      )
    );
    setTimeout(() => setFeedbackBanner(''), 5500);
  };

  // ==================== 2. SEMESTER FEE DECISIONS STATE ====================
  const feeDecisionsRef = useRef<HTMLDivElement>(null);
  const [isFeeModalOpen, setIsFeeModalOpen] = useState(false);
  const [editingFeeId, setEditingFeeId] = useState<number | null>(null);
  const [fdYear, setFdYear] = useState(currentYear);
  const [fdSemester, setFdSemester] = useState<BibleSchoolSemesterKey>('sem1');
  const [fdProgram, setFdProgram] = useState<BibleSchoolProgram>('degree');
  const [fdTuition, setFdTuition] = useState('1500');
  const [fdRegFee, setFdRegFee] = useState('200');
  const [fdBookFee, setFdBookFee] = useState('300');
  const [fdDueDate, setFdDueDate] = useState('');
  const [fdRef, setFdRef] = useState('');
  const [fdApprovedBy, setFdApprovedBy] = useState('የመጽሐፍ ቅዱስ ት/ቤት ቦርድና መንፈሳዊ ዘርፍ');
  const [fdNotes, setFdNotes] = useState('');

  const openAddFeeDecisionModal = (presetProgram?: BibleSchoolProgram, presetSemester?: BibleSchoolSemesterKey) => {
    setEditingFeeId(null);
    setFdYear(currentYear);
    setFdSemester(presetSemester || 'sem1');
    setFdProgram(presetProgram || 'degree');
    setFdTuition(presetProgram === 'diploma' ? '1000' : '1500');
    setFdRegFee('200');
    setFdBookFee('300');
    setFdDueDate('');
    setFdRef(`BS-FEE-${currentYear}-${feeDecisions.length + 1}`);
    setFdApprovedBy('የመጽሐፍ ቅዱስ ት/ቤት ቦርድና መንፈሳዊ ዘርፍ');
    setFdNotes('');
    setIsFeeModalOpen(true);
  };

  const openEditFeeDecisionModal = (fd: BibleSchoolSemesterFeeDecision) => {
    setEditingFeeId(fd.id);
    setFdYear(fd.year);
    setFdSemester(fd.semester);
    setFdProgram(fd.program);
    setFdTuition(String(fd.tuitionAmount || 0));
    setFdRegFee(String(fd.registrationFee || 0));
    setFdBookFee(String(fd.bookAndExamFee || 0));
    setFdDueDate(fd.dueDate || '');
    setFdRef(fd.decisionRef || '');
    setFdApprovedBy(fd.approvedBy || '');
    setFdNotes(fd.decisionNotes || '');
    setIsFeeModalOpen(true);
  };

  const handleSaveFeeDecisionSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const record: BibleSchoolSemesterFeeDecision = {
      id: editingFeeId ?? generateUniqueId(),
      year: fdYear.trim() || currentYear,
      semester: fdSemester,
      semesterLabel: getSemesterLabel(fdSemester, 'am'),
      program: fdProgram,
      tuitionAmount: Math.max(0, Number(fdTuition) || 0),
      registrationFee: Math.max(0, Number(fdRegFee) || 0),
      bookAndExamFee: Math.max(0, Number(fdBookFee) || 0),
      dueDate: fdDueDate || undefined,
      decisionRef: fdRef.trim() || undefined,
      approvedBy: fdApprovedBy.trim() || undefined,
      decisionNotes: fdNotes.trim() || undefined,
      updatedAt: new Date().toISOString()
    };

    if (editingFeeId !== null) {
      onSaveFeeDecisions(feeDecisions.map((d) => (d.id === editingFeeId ? record : d)));
    } else {
      onSaveFeeDecisions([record, ...feeDecisions]);
    }
    setIsFeeModalOpen(false);
    setFeedbackBanner(
      t(
        `✓ የ${record.year} ዓ/ም (${getSemesterLabel(record.semester, 'am')} · ${getProgramShort(record.program, 'am')}) የክፍያ ውሳኔ ተቀምጧል።`,
        `✓ Saved semester fee decision for ${record.year}.`
      )
    );
    setTimeout(() => setFeedbackBanner(''), 4000);
  };

  const handleExportFeeDecisionsExcel = async () => {
    const XLSX = await import('xlsx');
    const rows = feeDecisions.map((d, i) => {
      const total =
        (Number(d.tuitionAmount) || 0) +
        (Number(d.registrationFee) || 0) +
        (Number(d.bookAndExamFee) || 0);
      return {
        'ተ.ቁ': i + 1,
        'ዓ/ም': d.year,
        'ሰሚስተር': getSemesterLabel(d.semester, 'am'),
        'ፕሮግራም': getProgramShort(d.program, 'am'),
        'የትምህርት ክፍያ (ብር)': d.tuitionAmount || 0,
        'የምዝገባ ክፍያ (ብር)': d.registrationFee || 0,
        'የመጽሐፍ/ፈተና ክፍያ (ብር)': d.bookAndExamFee || 0,
        'ጠቅላላ የተወሰነ ክፍያ (ብር)': total,
        'የመጨረሻ ቀን': d.dueDate || '-',
        'የውሳኔ ቁጥር': d.decisionRef || '-',
        'ያጸደቀው አካል': d.approvedBy || '-',
        'ዝርዝር ውሳኔ': d.decisionNotes || '-'
      };
    });
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet(rows.length ? rows : [{ መልዕክት: 'ምንም ውሳኔ አልተመዘገበም' }]),
      'የሰሚስተር_ክፍያ_ውሳኔ'
    );
    XLSX.writeFile(wb, `የመጽሐፍ_ቅዱስ_ትቤት_የሰሚስተር_ክፍያ_ውሳኔ_${currentYear}.xlsx`);
  };

  // ==================== 3. BIBLE SCHOOL TEACHERS PROFILE STATE ====================
  const teachersRef = useRef<HTMLDivElement>(null);
  const [teacherSearch, setTeacherSearch] = useState('');
  const [teacherProgramFilter, setTeacherProgramFilter] = useState<'all' | 'degree' | 'diploma' | 'both'>('all');
  const [teacherViewMode, setTeacherViewMode] = useState<'cards' | 'table'>('cards');
  const [viewingTeacher, setViewingTeacher] = useState<BibleSchoolTeacherRecord | null>(null);

  const [isTeacherModalOpen, setIsTeacherModalOpen] = useState(false);
  const [editingTeacherId, setEditingTeacherId] = useState<number | null>(null);
  const [tName, setTName] = useState('');
  const [tLinkedMemberId, setTLinkedMemberId] = useState<number | undefined>(undefined);
  const [tGender, setTGender] = useState<'ወ' | 'ሴ'>('ወ');
  const [tPhone, setTPhone] = useState('');
  const [tEmail, setTEmail] = useState('');
  const [tChapel, setTChapel] = useState('');
  const [tQual, setTQual] = useState(TEACHER_QUALIFICATIONS[2]);
  const [tProgScope, setTProgScope] = useState<'degree' | 'diploma' | 'both'>('both');
  const [tCourses, setTCourses] = useState('');
  const [tEmpType, setTEmpType] = useState(TEACHER_EMPLOYMENT_TYPES[0]);
  const [tComp, setTComp] = useState('');
  const [tStartDate, setTStartDate] = useState('');
  const [tExpYears, setTExpYears] = useState('');
  const [tBio, setTBio] = useState('');
  const [tStatus, setTStatus] = useState(TEACHER_STATUSES[0]);
  const [tPhoto, setTPhoto] = useState<PersonPhotoValue | undefined>(undefined);

  const teacherMemberSuggestions = useMemo(() => {
    const q = normalizeAmharicSearchText(tName);
    if (!q || q.length < 2) return [];
    const hrMatches = hrRecords
      .filter((h) => normalizeAmharicSearchText(h.name).includes(q))
      .slice(0, 4)
      .map((h) => ({
        key: `hr_${h.id}`,
        linkedMemberId: undefined as number | undefined,
        name: h.name,
        gender: h.gender === 'ሴ' ? ('ሴ' as const) : ('ወ' as const),
        phone: h.phone || '',
        chapel: '',
        qualification: h.educationLevel || '',
        photoDataUrl: h.photoDataUrl,
        sourceLabel: 'HR አገልጋይ'
      }));
    const memMatches = churchMembers
      .filter((m) => normalizeAmharicSearchText(m.name).includes(q))
      .slice(0, 5)
      .map((m) => ({
        key: `mem_${m.id}`,
        linkedMemberId: m.id,
        name: m.name,
        gender: m.gender === 'ሴ' ? ('ሴ' as const) : ('ወ' as const),
        phone: m.phone || '',
        chapel: m.chapel || '',
        qualification: m.educationLevel || '',
        photoDataUrl: m.photoDataUrl,
        sourceLabel: m.chapel || 'የቤ/ክ አባል'
      }));
    return [...hrMatches, ...memMatches].slice(0, 7);
  }, [tName, churchMembers, hrRecords]);

  const filteredTeachers = useMemo(() => {
    const q = normalizeAmharicSearchText(teacherSearch);
    return teachers.filter((bt) => {
      if (teacherProgramFilter !== 'all' && bt.programScope !== teacherProgramFilter) return false;
      if (q) {
        const hay = `${normalizeAmharicSearchText(bt.name)} ${normalizeAmharicSearchText(bt.coursesTaught || '')} ${normalizeAmharicSearchText(bt.qualification || '')} ${normalizeAmharicSearchText(bt.phone || '')}`;
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [teachers, teacherProgramFilter, teacherSearch]);

  const openAddTeacherModal = () => {
    setEditingTeacherId(null);
    setTName('');
    setTLinkedMemberId(undefined);
    setTGender('ወ');
    setTPhone('');
    setTEmail('');
    setTChapel('');
    setTQual(TEACHER_QUALIFICATIONS[2]);
    setTProgScope('both');
    setTCourses('');
    setTEmpType(TEACHER_EMPLOYMENT_TYPES[0]);
    setTComp('');
    setTStartDate('');
    setTExpYears('');
    setTBio('');
    setTStatus(TEACHER_STATUSES[0]);
    setTPhoto(undefined);
    setIsTeacherModalOpen(true);
  };

  const openEditTeacherModal = (bt: BibleSchoolTeacherRecord) => {
    setEditingTeacherId(bt.id);
    setTName(bt.name);
    setTLinkedMemberId(bt.linkedMemberId);
    setTGender(bt.gender === 'ሴ' ? 'ሴ' : 'ወ');
    setTPhone(bt.phone || '');
    setTEmail(bt.email || '');
    setTChapel(bt.chapel || '');
    setTQual(bt.qualification || TEACHER_QUALIFICATIONS[2]);
    setTProgScope(bt.programScope || 'both');
    setTCourses(bt.coursesTaught || '');
    setTEmpType(bt.employmentType || TEACHER_EMPLOYMENT_TYPES[0]);
    setTComp(bt.monthlyCompensation ? String(bt.monthlyCompensation) : '');
    setTStartDate(bt.startDate || '');
    setTExpYears(bt.serviceExperienceYears || '');
    setTBio(bt.bio || '');
    setTStatus(bt.status || TEACHER_STATUSES[0]);
    setTPhoto(
      bt.photoDataUrl || bt.photoStorageKey
        ? {
            photoDataUrl: bt.photoDataUrl,
            photoStorageKey: bt.photoStorageKey,
            photoName: bt.photoName,
            photoUpdatedAt: bt.photoUpdatedAt
          }
        : undefined
    );
    setIsTeacherModalOpen(true);
  };

  const handleSaveTeacherSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!tName.trim()) return;
    const record: BibleSchoolTeacherRecord = {
      id: editingTeacherId ?? generateUniqueId(),
      linkedMemberId: tLinkedMemberId,
      name: tName.trim(),
      gender: tGender,
      phone: tPhone.trim() || undefined,
      email: tEmail.trim() || undefined,
      chapel: tChapel.trim() || undefined,
      qualification: tQual,
      programScope: tProgScope,
      coursesTaught: tCourses.trim() || '-',
      employmentType: tEmpType,
      monthlyCompensation: tComp ? Math.max(0, Number(tComp) || 0) : undefined,
      startDate: tStartDate || undefined,
      serviceExperienceYears: tExpYears.trim() || undefined,
      bio: tBio.trim() || undefined,
      status: tStatus,
      photoDataUrl: tPhoto?.photoDataUrl,
      photoStorageKey: tPhoto?.photoStorageKey,
      photoName: tPhoto?.photoName,
      photoUpdatedAt: tPhoto?.photoUpdatedAt
    };

    if (editingTeacherId !== null) {
      onSaveTeachers(teachers.map((item) => (item.id === editingTeacherId ? record : item)));
      setFeedbackBanner(t(`✓ የመምህር "${record.name}" ፕሮፋይል ተዘምኗል።`, `✓ Updated teacher "${record.name}".`));
    } else {
      onSaveTeachers([record, ...teachers]);
      setFeedbackBanner(t(`✓ መምህር "${record.name}" ተመዝግቧል።`, `✓ Added teacher "${record.name}".`));
    }
    setIsTeacherModalOpen(false);
    setTimeout(() => setFeedbackBanner(''), 4000);
  };

  const handleExportTeachersExcel = async () => {
    const XLSX = await import('xlsx');
    const rows = filteredTeachers.map((bt, idx) => ({
      'ተ.ቁ': idx + 1,
      'ሙሉ ስም': bt.name,
      'ጾታ': bt.gender,
      'የትምህርት ደረጃ': bt.qualification,
      'የሚያስተምሩበት ፕሮግራም':
        bt.programScope === 'both' ? 'ድግሪና ድፕሎማ' : bt.programScope === 'degree' ? 'ድግሪ' : 'ድፕሎማ',
      'የሚያስተምሯቸው ትምህርቶች': bt.coursesTaught,
      'የቅጥር ሁኔታ': bt.employmentType,
      'ወርሃዊ አበል/ደመወዝ (ብር)': bt.monthlyCompensation || 0,
      'የአገልግሎት ዘመን': bt.serviceExperienceYears || '-',
      'ስልክ': bt.phone || '-',
      'ኢሜይል': bt.email || '-',
      'ቻፕል': bt.chapel || '-',
      'ሁኔታ': bt.status
    }));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet(rows.length ? rows : [{ መልዕክት: 'ምንም መምህር የለም' }]),
      'የትምህርት_ቤት_መምህራን'
    );
    XLSX.writeFile(wb, `የመጽሐፍ_ቅዱስ_ትቤት_መምህራን_ፕሮፋይል_${currentYear}.xlsx`);
  };

  // ==================== FINANCE QUICK RECONCILIATION STRIP ====================
  const ledgerSummary = useMemo(() => {
    let inc = 0;
    let exp = 0;
    finances.forEach((f) => {
      const amt = Number(f.amount) || 0;
      if (f.type === 'ገቢ') inc += amt;
      else exp += amt;
    });
    return { inc, exp, bal: inc - exp };
  }, [finances]);

  return (
    <div className="space-y-5 min-w-0 max-w-full">
      {feedbackBanner && (
        <div className="bg-emerald-50 border border-emerald-200 rounded-xl px-4 py-2.5 text-xs font-bold text-emerald-950 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
          <span>{feedbackBanner}</span>
        </div>
      )}

      {/* ===================== MODE 1: DEGREE & DIPLOMA STUDENTS ===================== */}
      {mode === 'students' && (
        <div ref={studentsRef} className="space-y-5">
          <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div>
                <h3 className="text-base sm:text-lg font-extrabold text-slate-900 flex items-center gap-2">
                  <GraduationCap className="w-5 h-5 text-blue-900" />
                  <span>
                    {t(
                      'የድግሪ እና የድፕሎማ ተማሪዎች ስም ዝርዝርና የሰሚስተር ክፍያ ክትትል',
                      'Degree & Diploma Students Roster and Tuition Tracking'
                    )}
                  </span>
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {t(
                    'የመጽሐፍ ቅዱስ ትምህርት ቤት ድግሪ እና ድፕሎማ ተማሪዎች መዝገብ ከቤተክርስቲያን ቋት ጋር የተገናኘ',
                    'Manage Bible School Degree & Diploma students with automated semester fee reconciliation'
                  )}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 print:hidden">
                <button
                  type="button"
                  onClick={() => openAddStudentModal('degree')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-blue-900 hover:bg-blue-800 text-white text-xs font-extrabold cursor-pointer whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{t('የድግሪ ተማሪ ጨምር', 'Add Degree Student')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => openAddStudentModal('diploma')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-xs font-extrabold cursor-pointer whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{t('የድፕሎማ ተማሪ ጨምር', 'Add Diploma Student')}</span>
                </button>
                <button
                  type="button"
                  onClick={openStudentImportModal}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-indigo-700 hover:bg-indigo-600 text-white text-xs font-extrabold cursor-pointer whitespace-nowrap"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>{t('CSV / Excel አስገባ', 'Import CSV / Excel')}</span>
                </button>
                <button
                  type="button"
                  onClick={handleExportStudentsExcel}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-600 text-white text-xs font-bold cursor-pointer whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>{t('Excel', 'Excel')}</span>
                </button>
                <button
                  type="button"
                  onClick={handleExportStudentsCsv}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-xs font-bold cursor-pointer whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>CSV</span>
                </button>
                <ExportPhotoButton
                  targetRef={studentsRef}
                  fileName={`የመጽሐፍ_ቅዱስ_ተማሪዎች_${currentYear}`}
                  labelAm="በፎቶ (PNG)"
                  labelEn="Photo (PNG)"
                  variant="secondary"
                  compact
                />
              </div>
            </div>

            {/* KPI Strip */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 pt-3 border-t border-slate-100">
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5">
                <div className="text-[11px] font-bold text-slate-500">{t('የድግሪ ተማሪዎች (Degree)', 'Degree Students')}</div>
                <div className="text-xl font-extrabold text-blue-950 tabular-nums mt-0.5">
                  {studentStats.degreeTotal.toLocaleString()}
                </div>
                <div className="text-[11px] font-semibold text-slate-600 tabular-nums">
                  {t('ወንድ', 'M')} {studentStats.degreeMale} · {t('ሴት', 'F')} {studentStats.degreeFemale}
                </div>
              </div>
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5">
                <div className="text-[11px] font-bold text-slate-500">{t('የድፕሎማ ተማሪዎች (Diploma)', 'Diploma Students')}</div>
                <div className="text-xl font-extrabold text-amber-900 tabular-nums mt-0.5">
                  {studentStats.diplomaTotal.toLocaleString()}
                </div>
                <div className="text-[11px] font-semibold text-slate-600 tabular-nums">
                  {t('ወንድ', 'M')} {studentStats.diplomaMale} · {t('ሴት', 'F')} {studentStats.diplomaFemale}
                </div>
              </div>
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5">
                <div className="text-[11px] font-bold text-slate-500">{t('የተሰበሰበ የሰሚስተር ክፍያ', 'Collected Tuition')}</div>
                <div className="text-xl font-extrabold text-emerald-800 tabular-nums mt-0.5">
                  {studentStats.totalPaid.toLocaleString()} {t('ብር', 'ETB')}
                </div>
                <div className="text-[11px] font-semibold text-slate-600 tabular-nums">
                  {t('ከተወሰነው', 'of')} {studentStats.totalDecidedFee.toLocaleString()} {t('ብር', 'ETB')} ({studentStats.pct}%)
                </div>
              </div>
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5">
                <div className="text-[11px] font-bold text-slate-500">{t('ቀሪ ያልተከፈለ / የትቤቱ ገቢ ሚዛን', 'Remaining Due / School Ledger')}</div>
                <div className="text-xl font-extrabold text-rose-700 tabular-nums mt-0.5">
                  {studentStats.remaining.toLocaleString()} {t('ብር', 'ETB')}
                </div>
                <div className="text-[11px] font-semibold text-slate-600 tabular-nums">
                  {onNavigateToFinanceLedger ? (
                    <button
                      type="button"
                      onClick={onNavigateToFinanceLedger}
                      className="text-blue-800 hover:underline font-bold cursor-pointer"
                    >
                      {t(
                        `የገቢና ወጪ መዝገብ ቀሪ፦ ${ledgerSummary.bal.toLocaleString()} ብር →`,
                        `Ledger Bal: ${ledgerSummary.bal.toLocaleString()} ETB →`
                      )}
                    </button>
                  ) : (
                    <span>{t(`ጠቅላላ ተማሪ፦ ${studentStats.totalStudents}`, `Total: ${studentStats.totalStudents}`)}</span>
                  )}
                </div>
              </div>
            </div>

            {/* Filters Bar */}
            <div className="flex flex-wrap items-center gap-2 pt-2 print:hidden">
              <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl">
                {(
                  [
                    { id: 'all', label: t(`ሁሉም (${students.length})`, `All (${students.length})`) },
                    { id: 'degree', label: t(`ድግሪ (${studentStats.degreeTotal})`, `Degree (${studentStats.degreeTotal})`) },
                    { id: 'diploma', label: t(`ድፕሎማ (${studentStats.diplomaTotal})`, `Diploma (${studentStats.diplomaTotal})`) }
                  ] as const
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setProgramFilter(item.id)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-extrabold transition cursor-pointer whitespace-nowrap ${
                      programFilter === item.id
                        ? 'bg-blue-900 text-white'
                        : 'text-slate-700 hover:bg-white'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>

              <select
                value={semesterFilter}
                onChange={(e) => setSemesterFilter(e.target.value as 'all' | BibleSchoolSemesterKey)}
                className="px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-bold"
              >
                <option value="all">{t('ሁሉም ሰሚስተሮች', 'All Semesters')}</option>
                {SEMESTER_OPTIONS.map((s) => (
                  <option key={s.key} value={s.key}>
                    {lang === 'en' ? s.labelEn : s.labelAm}
                  </option>
                ))}
              </select>

              <select
                value={studentChapelFilter}
                onChange={(e) => setStudentChapelFilter(e.target.value)}
                className="px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-bold"
              >
                <option value="all">{t('ሁሉም ቻፕሎች', 'All Chapels')}</option>
                {chapelList.map((ch) => (
                  <option key={ch} value={ch}>
                    {chapelLabel(ch)}
                  </option>
                ))}
              </select>

              <div className="relative flex-1 min-w-[200px]">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={studentSearch}
                  onChange={(e) => setStudentSearch(e.target.value)}
                  placeholder={t('በስም፣ በመለያ ቁጥር ወይም በስልክ ፈልግ...', 'Search by name, code, or phone...')}
                  className="w-full pl-8 pr-3 py-1.5 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white text-xs"
                />
              </div>
            </div>

            {/* Students Mobile/Tablet Card View (fits 100% inside viewport) */}
            <div className="lg:hidden space-y-2.5">
              {filteredStudents.length === 0 ? (
                <div className="border border-dashed border-slate-200 rounded-xl p-6 text-center text-xs text-slate-500 space-y-2">
                  <p className="font-bold">
                    {t(
                      'እስካሁን የተመዘገበ የድግሪ ወይም የድፕሎማ ተማሪ የለም።',
                      'No Degree or Diploma students registered yet.'
                    )}
                  </p>
                  <div className="flex flex-wrap justify-center gap-2">
                    <button
                      type="button"
                      onClick={() => openAddStudentModal('degree')}
                      className="px-3 py-1.5 rounded-lg bg-blue-900 text-white text-xs font-bold cursor-pointer"
                    >
                      {t('+ የድግሪ ተማሪ መዝግብ', '+ Add Degree Student')}
                    </button>
                    <button
                      type="button"
                      onClick={() => openAddStudentModal('diploma')}
                      className="px-3 py-1.5 rounded-lg bg-amber-600 text-white text-xs font-bold cursor-pointer"
                    >
                      {t('+ የድፕሎማ ተማሪ መዝግብ', '+ Add Diploma Student')}
                    </button>
                    <button
                      type="button"
                      onClick={openStudentImportModal}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-indigo-700 text-white text-xs font-bold cursor-pointer"
                    >
                      <Upload className="w-3 h-3" />
                      <span>{t('በCSV / Excel አስገባ', 'Import CSV / Excel')}</span>
                    </button>
                  </div>
                </div>
              ) : (
                filteredStudents.map((st, idx) => {
                  const decided = resolveDecidedFeeForStudent(st);
                  const paid = Number(st.paidAmount) || 0;
                  const bal = Math.max(0, decided - paid);
                  const isFree = st.scholarshipStatus === 'ሙሉ ነጻ (Scholarship)';
                  return (
                    <div key={st.id} className="border border-slate-200 rounded-xl p-3.5 bg-white space-y-2.5 text-xs">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="font-extrabold text-slate-900 break-words">
                            {idx + 1}. {st.name}
                          </div>
                          <div className="text-[11px] text-slate-500 mt-0.5 flex flex-wrap gap-x-2">
                            {st.studentCode && <span className="font-mono">{st.studentCode}</span>}
                            <span>{st.gender}</span>
                            {st.chapel && <span>{chapelLabel(st.chapel)}</span>}
                            {st.phone && <span className="font-mono">{st.phone}</span>}
                          </div>
                        </div>
                        <span
                          className={`px-2 py-0.5 rounded-lg text-[10px] font-extrabold shrink-0 ${
                            st.program === 'degree'
                              ? 'bg-blue-50 text-blue-900 border border-blue-200'
                              : 'bg-amber-50 text-amber-900 border border-amber-200'
                          }`}
                        >
                          {getProgramShort(st.program, lang)} · {st.yearLevel}
                        </span>
                      </div>

                      <div className="grid grid-cols-3 gap-2 bg-slate-50 rounded-lg p-2 border border-slate-100 tabular-nums">
                        <div>
                          <div className="text-[10px] text-slate-500">{t('የተወሰነ', 'Decided')}</div>
                          <div className="font-bold text-slate-900">
                            {isFree ? t('ነጻ', 'Free') : `${decided.toLocaleString()} ብር`}
                          </div>
                        </div>
                        <div>
                          <div className="text-[10px] text-slate-500">{t('የተከፈለ', 'Paid')}</div>
                          <div className="font-bold text-emerald-700">{paid.toLocaleString()} ብር</div>
                        </div>
                        <div>
                          <div className="text-[10px] text-slate-500">{t('ቀሪ', 'Balance')}</div>
                          <div className={`font-extrabold ${bal === 0 ? 'text-emerald-700' : 'text-rose-700'}`}>
                            {bal.toLocaleString()} ብር
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-100 print:hidden">
                        <div className="text-[11px] text-slate-600">
                          {getSemesterLabel(st.semester, lang)} · {st.academicYear} ·{' '}
                          <span className="font-bold">{st.status}</span>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setPayingStudent(st);
                              setPayAddAmount(bal > 0 ? String(bal) : '');
                              setPayReceiptNo('');
                              setPayDate(new Date().toISOString().split('T')[0]);
                              setPaySyncLedger(true);
                            }}
                            className="px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 font-bold cursor-pointer"
                          >
                            {t('ክፍያ', 'Pay')}
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditStudentModal(st)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 font-bold cursor-pointer"
                          >
                            <Edit2 className="w-3 h-3" />
                            <span>{t('አርትዕ', 'Edit')}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => onSaveStudents(students.filter((item) => item.id !== st.id))}
                            className="p-1.5 rounded-lg bg-rose-50 text-rose-600 cursor-pointer"
                            title={t('ሰርዝ', 'Delete')}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* Students Desktop Table (Sticky Actions & Responsive Fit) */}
            <div className="hidden lg:block overflow-x-auto max-w-full border border-slate-200 rounded-xl">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="bg-slate-900 text-white">
                  <tr>
                    <th className="px-2.5 py-2.5 font-bold whitespace-nowrap">#</th>
                    <th className="px-2.5 py-2.5 font-bold whitespace-nowrap">{t('መለያ', 'Code')}</th>
                    <th className="px-2.5 py-2.5 font-bold">{t('የተማሪ ሙሉ ስም', 'Full Name')}</th>
                    <th className="px-2.5 py-2.5 font-bold whitespace-nowrap">{t('ጾታ', 'Sex')}</th>
                    <th className="px-2.5 py-2.5 font-bold">{t('ፕሮግራም / ሰሚስተር', 'Program & Sem')}</th>
                    <th className="px-2.5 py-2.5 font-bold text-right whitespace-nowrap">{t('የተወሰነ', 'Decided')}</th>
                    <th className="px-2.5 py-2.5 font-bold text-right whitespace-nowrap">{t('የተከፈለ', 'Paid')}</th>
                    <th className="px-2.5 py-2.5 font-bold text-right whitespace-nowrap">{t('ቀሪ', 'Balance')}</th>
                    <th className="px-2.5 py-2.5 font-bold whitespace-nowrap">{t('ሁኔታ', 'Status')}</th>
                    <th className="px-2.5 py-2.5 font-bold text-right sticky right-0 bg-slate-900 print:hidden">{t('ተግባራት', 'Actions')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 bg-white">
                  {filteredStudents.length === 0 ? (
                    <tr>
                      <td colSpan={10} className="px-4 py-8 text-center text-slate-500">
                        <div className="space-y-2">
                          <p className="font-bold">
                            {t(
                              'እስካሁን የተመዘገበ የድግሪ ወይም የድፕሎማ ተማሪ የለም።',
                              'No Degree or Diploma students registered yet.'
                            )}
                          </p>
                          <div className="flex justify-center gap-2">
                            <button
                              type="button"
                              onClick={() => openAddStudentModal('degree')}
                              className="px-3 py-1.5 rounded-lg bg-blue-900 text-white text-xs font-bold cursor-pointer"
                            >
                              {t('+ የድግሪ ተማሪ መዝግብ', '+ Add Degree Student')}
                            </button>
                            <button
                              type="button"
                              onClick={() => openAddStudentModal('diploma')}
                              className="px-3 py-1.5 rounded-lg bg-amber-600 text-white text-xs font-bold cursor-pointer"
                            >
                              {t('+ የድፕሎማ ተማሪ መዝግብ', '+ Add Diploma Student')}
                            </button>
                            <button
                              type="button"
                              onClick={openStudentImportModal}
                              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-indigo-700 text-white text-xs font-bold cursor-pointer"
                            >
                              <Upload className="w-3 h-3" />
                              <span>{t('በCSV / Excel አስገባ', 'Import CSV / Excel')}</span>
                            </button>
                          </div>
                        </div>
                      </td>
                    </tr>
                  ) : (
                    filteredStudents.map((st, idx) => {
                      const decided = resolveDecidedFeeForStudent(st);
                      const paid = Number(st.paidAmount) || 0;
                      const bal = Math.max(0, decided - paid);
                      const isFree = st.scholarshipStatus === 'ሙሉ ነጻ (Scholarship)';
                      return (
                        <tr key={st.id} className="hover:bg-slate-50 group">
                          <td className={`px-2.5 ${rowPad} tabular-nums text-slate-500`}>{idx + 1}</td>
                          <td className={`px-2.5 ${rowPad} font-mono text-[11px] text-slate-700 whitespace-nowrap`}>
                            {st.studentCode || '-'}
                          </td>
                          <td className={`px-2.5 ${rowPad}`}>
                            <div className="font-bold text-slate-900">{st.name}</div>
                            <div className="text-[11px] text-slate-500">
                              {st.chapel ? chapelLabel(st.chapel) : ''}
                              {st.chapel && st.phone ? ' · ' : ''}
                              {st.phone || ''}
                            </div>
                          </td>
                          <td className={`px-2.5 ${rowPad} font-bold text-slate-700`}>{st.gender}</td>
                          <td className={`px-2.5 ${rowPad}`}>
                            <div
                              className={`font-extrabold ${
                                st.program === 'degree' ? 'text-blue-900' : 'text-amber-800'
                              }`}
                            >
                              {getProgramShort(st.program, lang)} · {st.yearLevel}
                            </div>
                            <div className="text-[10px] text-slate-500">
                              {getSemesterLabel(st.semester, lang)} · {st.academicYear}
                            </div>
                          </td>
                          <td className={`px-2.5 ${rowPad} text-right tabular-nums font-bold text-slate-800 whitespace-nowrap`}>
                            {isFree ? (
                              <span className="text-emerald-700">{t('ነጻ', 'Free')}</span>
                            ) : (
                              `${decided.toLocaleString()} ብር`
                            )}
                          </td>
                          <td className={`px-2.5 ${rowPad} text-right tabular-nums font-bold text-emerald-700 whitespace-nowrap`}>
                            {paid.toLocaleString()} ብር
                          </td>
                          <td
                            className={`px-2.5 ${rowPad} text-right tabular-nums font-extrabold whitespace-nowrap ${
                              bal === 0 ? 'text-emerald-700' : 'text-rose-700'
                            }`}
                          >
                            {bal.toLocaleString()} ብር
                          </td>
                          <td className={`px-2.5 ${rowPad}`}>
                            <div className="text-[11px] font-bold text-slate-800">{st.status}</div>
                            <div
                              className={`text-[10px] font-bold ${
                                isFree || bal === 0
                                  ? 'text-emerald-700'
                                  : paid > 0
                                  ? 'text-amber-700'
                                  : 'text-rose-700'
                              }`}
                            >
                              {isFree
                                ? t('ሙሉ ነጻ', 'Scholarship')
                                : bal === 0 && decided > 0
                                ? t('ሙሉ ከፍሏል', 'Paid in Full')
                                : paid > 0
                                ? t('በከፊል የከፈለ', 'Partial')
                                : decided === 0
                                ? t('ውሳኔ አልተሞላም', 'No Fee Set')
                                : t('አልከፈለም', 'Unpaid')}
                            </div>
                          </td>
                          <td className={`px-2.5 ${rowPad} text-right sticky right-0 bg-white group-hover:bg-slate-50 border-l border-slate-100 print:hidden`}>
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => {
                                  setPayingStudent(st);
                                  setPayAddAmount(bal > 0 ? String(bal) : '');
                                  setPayReceiptNo('');
                                  setPayDate(new Date().toISOString().split('T')[0]);
                                  setPaySyncLedger(true);
                                }}
                                className="px-2 py-1 rounded-lg bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 text-emerald-800 text-[11px] font-bold cursor-pointer whitespace-nowrap"
                                title={t('የሰሚስተር ክፍያ መዝግብ', 'Record Fee Payment')}
                              >
                                {t('ክፍያ', 'Pay')}
                              </button>
                              <button
                                type="button"
                                onClick={() => openEditStudentModal(st)}
                                className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-600 cursor-pointer"
                                title={t('አርትዕ', 'Edit')}
                              >
                                <Edit2 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  onSaveStudents(students.filter((item) => item.id !== st.id))
                                }
                                className="p-1.5 rounded-lg hover:bg-rose-50 text-rose-600 cursor-pointer"
                                title={t('ሰርዝ', 'Delete')}
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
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
        </div>
      )}

      {/* ===================== MODE 2: SEMESTER FEE DECISIONS ===================== */}
      {mode === 'fee_decisions' && (
        <div ref={feeDecisionsRef} className="space-y-5">
          <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div>
                <h3 className="text-base sm:text-lg font-extrabold text-slate-900 flex items-center gap-2">
                  <Wallet className="w-5 h-5 text-blue-900" />
                  <span>
                    {t(
                      'የሰሚስተሩ ክፍያ ውሳኔ (ለድግሪ እና ለድፕሎማ)',
                      'Semester Fee Decisions (Degree & Diploma Tuition Policy)'
                    )}
                  </span>
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {t(
                    'በየሰሚስተሩ ለድግሪ እና ለድፕሎማ ተማሪዎች የሚወሰነውን የትምህርት፣ የምዝገባ እና የመጽሐፍ/ፈተና ክፍያ በግልጽ ይመዝግቡ። ውሳኔው ከተማሪዎች ዕዳ ስሌት ጋር በቀጥታ ይያያዛል።',
                    'Record official per-semester fee schedules approved for Degree and Diploma students; automatically computes every student’s balance.'
                  )}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 print:hidden">
                <button
                  type="button"
                  onClick={() => openAddFeeDecisionModal('degree')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-blue-900 hover:bg-blue-800 text-white text-xs font-extrabold cursor-pointer whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{t('የድግሪ ክፍያ ውሳኔ ጨምር', 'Add Degree Decision')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => openAddFeeDecisionModal('diploma')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-xs font-extrabold cursor-pointer whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{t('የድፕሎማ ክፍያ ውሳኔ ጨምር', 'Add Diploma Decision')}</span>
                </button>
                <button
                  type="button"
                  onClick={handleExportFeeDecisionsExcel}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-600 text-white text-xs font-bold cursor-pointer whitespace-nowrap"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                  <span>{t('Excel', 'Excel')}</span>
                </button>
                <ExportPhotoButton
                  targetRef={feeDecisionsRef}
                  fileName={`የሰሚስተሩ_ክፍያ_ውሳኔ_${currentYear}`}
                  labelAm="በፎቶ (PNG)"
                  labelEn="Photo (PNG)"
                  variant="secondary"
                  compact
                />
              </div>
            </div>

            {/* Decisions Responsive Card Layout (Mobile, Tablet & Compact Screens) */}
            <div className="lg:hidden space-y-3">
              {feeDecisions.length === 0 ? (
                <div className="border border-dashed border-slate-200 rounded-xl p-6 text-center text-xs text-slate-500">
                  <p className="font-bold">
                    {t(
                      'እስካሁን የሰሚስተሩ ክፍያ ውሳኔ አልተመዘገበም። ከላይ ባሉት አዝራሮች የድግሪና የድፕሎማ ክፍያ ውሳኔ ይመዝግቡ።',
                      'No semester fee decisions recorded yet.'
                    )}
                  </p>
                </div>
              ) : (
                feeDecisions.map((fd) => {
                  const total =
                    (Number(fd.tuitionAmount) || 0) +
                    (Number(fd.registrationFee) || 0) +
                    (Number(fd.bookAndExamFee) || 0);
                  const matchedStudents = students.filter(
                    (s) =>
                      s.program === fd.program &&
                      s.semester === fd.semester &&
                      String(s.academicYear || currentYear) === String(fd.year)
                  );
                  const collectedInDecision = matchedStudents.reduce(
                    (acc, s) => acc + (Number(s.paidAmount) || 0),
                    0
                  );
                  return (
                    <div
                      key={fd.id}
                      className="border border-slate-200 rounded-xl p-3.5 bg-white space-y-2.5 text-xs"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span
                              className={`px-2 py-0.5 rounded-lg text-[11px] font-extrabold ${
                                fd.program === 'degree'
                                  ? 'bg-blue-50 text-blue-900 border border-blue-200'
                                  : 'bg-amber-50 text-amber-900 border border-amber-200'
                              }`}
                            >
                              {getProgramShort(fd.program, lang)}
                            </span>
                            <span className="font-extrabold text-slate-900">
                              {fd.year} ዓ/ም · {getSemesterLabel(fd.semester, lang)}
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-500 mt-1">
                            {t(`${matchedStudents.length} ተማሪዎች`, `${matchedStudents.length} students`)}
                            {fd.decisionRef ? ` · ${fd.decisionRef}` : ''}
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 print:hidden shrink-0">
                          <button
                            type="button"
                            onClick={() => openEditFeeDecisionModal(fd)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-blue-50 border border-blue-200 hover:bg-blue-100 text-blue-900 font-bold cursor-pointer"
                            title={t('አርትዕ', 'Edit')}
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                            <span>{t('አርትዕ', 'Edit')}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              onSaveFeeDecisions(feeDecisions.filter((d) => d.id !== fd.id))
                            }
                            className="p-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-600 cursor-pointer"
                            title={t('ሰርዝ', 'Delete')}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 bg-slate-50 border border-slate-100 rounded-xl p-2.5 tabular-nums">
                        <div>
                          <div className="text-[10px] text-slate-500">{t('የትምህርት ክፍያ', 'Tuition')}</div>
                          <div className="font-bold text-slate-800">{(fd.tuitionAmount || 0).toLocaleString()}</div>
                        </div>
                        <div>
                          <div className="text-[10px] text-slate-500">{t('ምዝገባ', 'Reg. Fee')}</div>
                          <div className="font-bold text-slate-800">{(fd.registrationFee || 0).toLocaleString()}</div>
                        </div>
                        <div>
                          <div className="text-[10px] text-slate-500">{t('መጽሐፍ/ፈተና', 'Book/Exam')}</div>
                          <div className="font-bold text-slate-800">{(fd.bookAndExamFee || 0).toLocaleString()}</div>
                        </div>
                        <div>
                          <div className="text-[10px] text-slate-500">{t('ጠቅላላ ውሳኔ', 'Total Decided')}</div>
                          <div className="font-extrabold text-blue-950">{total.toLocaleString()} {t('ብር', 'ETB')}</div>
                          <div className="text-[10px] font-semibold text-emerald-700">
                            {t('የተሰበሰበ፦', 'Paid:')} {collectedInDecision.toLocaleString()}
                          </div>
                        </div>
                      </div>

                      {(fd.dueDate || fd.approvedBy || fd.decisionNotes) && (
                        <div className="text-[11px] text-slate-600 space-y-1 pt-1 border-t border-slate-100">
                          {fd.dueDate && (
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-bold text-slate-700">{t('የመጨረሻ ቀን፦', 'Due:')}</span>
                              <DualDateBadge value={fd.dueDate} mode="inline" />
                            </div>
                          )}
                          {fd.approvedBy && (
                            <div className="break-words">
                              <span className="font-bold text-slate-700">{t('ያጸደቀው፦ ', 'Approved by: ')}</span>
                              <span>{fd.approvedBy}</span>
                            </div>
                          )}
                          {fd.decisionNotes && (
                            <div className="text-slate-600 break-words">{fd.decisionNotes}</div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>

            {/* Decisions Desktop Table (Compact 6-column Screen-Fit Layout with Sticky Actions) */}
            <div className="hidden lg:block overflow-x-auto max-w-full border border-slate-200 rounded-xl">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="bg-slate-900 text-white">
                  <tr>
                    <th className="px-3 py-2.5 font-bold">{t('ዓ/ም እና ሰሚስተር', 'Year & Semester')}</th>
                    <th className="px-3 py-2.5 font-bold">{t('ፕሮግራም', 'Program')}</th>
                    <th className="px-3 py-2.5 font-bold">{t('የክፍያ ዝርዝር (ብር)', 'Fee Breakdown')}</th>
                    <th className="px-3 py-2.5 font-bold text-right">{t('ጠቅላላ እና የተሰበሰበ', 'Total & Collected')}</th>
                    <th className="px-3 py-2.5 font-bold">{t('ውሳኔ ቁጥር፣ ቀን እና ያጸደቀው', 'Ref, Due Date & Approval')}</th>
                    <th className="px-3 py-2.5 font-bold text-right sticky right-0 bg-slate-900 print:hidden">{t('ተግባር', 'Actions')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 bg-white">
                  {feeDecisions.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
                        <div className="space-y-2">
                          <p className="font-bold">
                            {t(
                              'እስካሁን የሰሚስተሩ ክፍያ ውሳኔ አልተመዘገበም። ከላይ ባሉት አዝራሮች የድግሪና የድፕሎማ ክፍያ ውሳኔ ይመዝግቡ።',
                              'No semester fee decisions recorded yet.'
                            )}
                          </p>
                        </div>
                      </td>
                    </tr>
                  ) : (
                    feeDecisions.map((fd) => {
                      const total =
                        (Number(fd.tuitionAmount) || 0) +
                        (Number(fd.registrationFee) || 0) +
                        (Number(fd.bookAndExamFee) || 0);
                      const matchedStudents = students.filter(
                        (s) =>
                          s.program === fd.program &&
                          s.semester === fd.semester &&
                          String(s.academicYear || currentYear) === String(fd.year)
                      );
                      const collectedInDecision = matchedStudents.reduce(
                        (acc, s) => acc + (Number(s.paidAmount) || 0),
                        0
                      );
                      return (
                        <tr key={fd.id} className="hover:bg-slate-50 group">
                          <td className={`px-3 ${rowPad} align-top`}>
                            <div className="font-extrabold tabular-nums text-slate-900">{fd.year} ዓ/ም</div>
                            <div className="text-[11px] font-semibold text-slate-600 mt-0.5">
                              {getSemesterLabel(fd.semester, lang)}
                            </div>
                          </td>
                          <td className={`px-3 ${rowPad} align-top`}>
                            <span
                              className={`inline-block font-extrabold ${
                                fd.program === 'degree' ? 'text-blue-900' : 'text-amber-800'
                              }`}
                            >
                              {getProgramShort(fd.program, lang)}
                            </span>
                            <div className="text-[10px] text-slate-500 tabular-nums mt-0.5">
                              {t(`${matchedStudents.length} ተማሪ`, `${matchedStudents.length} students`)}
                            </div>
                          </td>
                          <td className={`px-3 ${rowPad} align-top tabular-nums text-[11px] text-slate-700 space-y-0.5`}>
                            <div>{t('ትምህርት፦', 'Tuition:')} <span className="font-bold text-slate-900">{(fd.tuitionAmount || 0).toLocaleString()}</span></div>
                            <div>{t('ምዝገባ፦', 'Reg:')} <span className="font-bold text-slate-900">{(fd.registrationFee || 0).toLocaleString()}</span> · {t('መጽሐፍ፦', 'Book:')} <span className="font-bold text-slate-900">{(fd.bookAndExamFee || 0).toLocaleString()}</span></div>
                          </td>
                          <td className={`px-3 ${rowPad} align-top text-right tabular-nums`}>
                            <div className="font-extrabold text-blue-950">
                              {total.toLocaleString()} {t('ብር', 'ETB')}
                            </div>
                            <div className="text-[10px] font-semibold text-emerald-700 mt-0.5">
                              {t('የተሰበሰበ፦', 'Paid:')} {collectedInDecision.toLocaleString()}
                            </div>
                          </td>
                          <td className={`px-3 ${rowPad} align-top max-w-xs`}>
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                              {fd.decisionRef && <span className="font-mono text-[11px] text-slate-700">{fd.decisionRef}</span>}
                              {fd.dueDate && <DualDateBadge value={fd.dueDate} mode="inline" />}
                            </div>
                            <div className="font-bold text-slate-800 mt-0.5 break-words">{fd.approvedBy || '-'}</div>
                            {fd.decisionNotes && (
                              <div className="text-[11px] text-slate-600 mt-0.5 break-words">{fd.decisionNotes}</div>
                            )}
                          </td>
                          <td className={`px-3 ${rowPad} align-top text-right sticky right-0 bg-white group-hover:bg-slate-50 border-l border-slate-100 print:hidden`}>
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => openEditFeeDecisionModal(fd)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-blue-50 border border-blue-200 hover:bg-blue-100 text-blue-900 text-[11px] font-bold cursor-pointer whitespace-nowrap"
                                title={t('አርትዕ', 'Edit')}
                              >
                                <Edit2 className="w-3.5 h-3.5" />
                                <span>{t('አርትዕ', 'Edit')}</span>
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  onSaveFeeDecisions(feeDecisions.filter((d) => d.id !== fd.id))
                                }
                                className="p-1.5 rounded-lg hover:bg-rose-50 text-rose-600 cursor-pointer"
                                title={t('ሰርዝ', 'Delete')}
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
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
        </div>
      )}

      {/* ===================== MODE 3: BIBLE SCHOOL TEACHERS PROFILE ===================== */}
      {mode === 'teachers' && (
        <div ref={teachersRef} className="space-y-5">
          <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div>
                <h3 className="text-base sm:text-lg font-extrabold text-slate-900 flex items-center gap-2">
                  <UserCheck className="w-5 h-5 text-blue-900" />
                  <span>
                    {t(
                      'የመጽሐፍ ቅዱስ ትምህርት ቤት መምህራን ፕሮፋይል',
                      'Bible School Instructors Profile Directory'
                    )}
                  </span>
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {t(
                    'የመምህራን የትምህርት ደረጃ፣ የሚያስተምሯቸው ኮርሶች፣ ፕሮግራም (ድግሪ/ድፕሎማ)፣ ፎቶ እና ሙሉ የአገልግሎት ፕሮፋይል',
                    'Full academic credentials, assigned courses, Degree/Diploma teaching scope, photos & instructor profiles'
                  )}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 print:hidden">
                <button
                  type="button"
                  onClick={openAddTeacherModal}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-blue-900 hover:bg-blue-800 text-white text-xs font-extrabold cursor-pointer whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{t('አዲስ መምህር ጨምር', 'Add Instructor Profile')}</span>
                </button>
                <button
                  type="button"
                  onClick={handleExportTeachersExcel}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-600 text-white text-xs font-bold cursor-pointer whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>{t('Excel', 'Excel')}</span>
                </button>
                <div className="flex items-center gap-0.5 bg-slate-100 rounded-xl p-0.5">
                  <button
                    type="button"
                    onClick={() => setTeacherViewMode('cards')}
                    className={`p-1.5 rounded-lg cursor-pointer ${
                      teacherViewMode === 'cards' ? 'bg-white text-blue-900 shadow-xs' : 'text-slate-600'
                    }`}
                    title={t('በካርድ እይታ', 'Card View')}
                  >
                    <LayoutGrid className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setTeacherViewMode('table')}
                    className={`p-1.5 rounded-lg cursor-pointer ${
                      teacherViewMode === 'table' ? 'bg-white text-blue-900 shadow-xs' : 'text-slate-600'
                    }`}
                    title={t('በሠንጠረዥ እይታ', 'Table View')}
                  >
                    <List className="w-3.5 h-3.5" />
                  </button>
                </div>
                <ExportPhotoButton
                  targetRef={teachersRef}
                  fileName={`የመጽሐፍ_ቅዱስ_ትቤት_መምህራን_${currentYear}`}
                  labelAm="በፎቶ (PNG)"
                  labelEn="Photo (PNG)"
                  variant="secondary"
                  compact
                />
              </div>
            </div>

            {/* Filter & Search Bar */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-100 print:hidden">
              <div className="flex flex-wrap gap-1 p-1 bg-slate-100 rounded-xl">
                {(
                  [
                    { id: 'all', label: t(`ሁሉም (${teachers.length})`, `All (${teachers.length})`) },
                    { id: 'degree', label: t('ለድግሪ ብቻ', 'Degree Only') },
                    { id: 'diploma', label: t('ለድፕሎማ ብቻ', 'Diploma Only') },
                    { id: 'both', label: t('ለሁለቱም', 'Both Programs') }
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setTeacherProgramFilter(tab.id)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer whitespace-nowrap ${
                      teacherProgramFilter === tab.id
                        ? 'bg-blue-900 text-white'
                        : 'text-slate-700 hover:bg-white'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
              <div className="relative min-w-[220px]">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={teacherSearch}
                  onChange={(e) => setTeacherSearch(e.target.value)}
                  placeholder={t('መምህር፣ ኮርስ ወይም የትምህርት ደረጃ ፈልግ...', 'Search instructor, course, degree...')}
                  className="w-full pl-8 pr-3 py-1.5 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white text-xs"
                />
              </div>
            </div>

            {/* Instructors Content */}
            {filteredTeachers.length === 0 ? (
              <div className="border border-dashed border-slate-200 rounded-xl p-8 text-center text-xs text-slate-500 space-y-2">
                <p className="font-bold">
                  {t('እስካሁን የመጽሐፍ ቅዱስ ትምህርት ቤት መምህር አልተመዘገበም።', 'No instructors registered yet.')}
                </p>
                <button
                  type="button"
                  onClick={openAddTeacherModal}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-blue-900 text-white font-bold cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{t('የመጀመሪያውን መምህር ፕሮፋይል ፍጠር', 'Add First Instructor Profile')}</span>
                </button>
              </div>
            ) : teacherViewMode === 'cards' ? (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {filteredTeachers.map((bt) => (
                  <div
                    key={bt.id}
                    className="border border-slate-200 rounded-xl p-4 bg-white flex flex-col justify-between gap-3"
                  >
                    <div className="space-y-3">
                      <div className="flex items-start gap-3">
                        <PersonAvatarBadge
                          name={bt.name}
                          gender={bt.gender}
                          photoDataUrl={bt.photoDataUrl}
                          photoStorageKey={bt.photoStorageKey}
                          size="lg"
                        />
                        <div className="min-w-0 flex-1">
                          <h4 className="text-sm font-extrabold text-slate-900 break-words leading-snug">{bt.name}</h4>
                          <div className="text-[11px] font-bold text-blue-900 mt-0.5 break-words leading-snug">
                            {bt.qualification}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            {bt.employmentType} · {bt.status}
                          </div>
                        </div>
                      </div>

                      <div className="space-y-1.5 pt-2 border-t border-slate-100 text-xs">
                        <div>
                          <span className="text-slate-500 font-semibold">{t('ፕሮግራም፦ ', 'Program: ')}</span>
                          <span className="font-bold text-slate-900">
                            {bt.programScope === 'both'
                              ? t('ድግሪ እና ድፕሎማ', 'Degree & Diploma')
                              : getProgramShort(bt.programScope, lang)}
                          </span>
                        </div>
                        <div>
                          <span className="text-slate-500 font-semibold">{t('ትምህርቶች፦ ', 'Courses: ')}</span>
                          <span className="font-semibold text-slate-800">{bt.coursesTaught}</span>
                        </div>
                        {(bt.phone || bt.email) && (
                          <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-600 pt-0.5">
                            {bt.phone && (
                              <span className="inline-flex items-center gap-1 font-mono">
                                <Phone className="w-3 h-3" />
                                {bt.phone}
                              </span>
                            )}
                            {bt.email && (
                              <span className="inline-flex items-center gap-1 break-words leading-snug">
                                <Mail className="w-3 h-3" />
                                {bt.email}
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-2 print:hidden">
                      <button
                        type="button"
                        onClick={() => setViewingTeacher(bt)}
                        className="inline-flex items-center gap-1 text-xs font-extrabold text-blue-900 hover:underline cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>{t('ሙሉ ፕሮፋይል እይ', 'View Profile')}</span>
                      </button>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openEditTeacherModal(bt)}
                          className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-600 cursor-pointer"
                          title={t('አርትዕ', 'Edit')}
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onSaveTeachers(teachers.filter((item) => item.id !== bt.id))}
                          className="p-1.5 rounded-lg hover:bg-rose-50 text-rose-600 cursor-pointer"
                          title={t('ሰርዝ', 'Delete')}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="overflow-x-auto max-w-full border border-slate-200 rounded-xl">
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="bg-slate-900 text-white">
                    <tr>
                      <th className="px-3 py-2.5 font-bold">#</th>
                      <th className="px-3 py-2.5 font-bold">{t('የመምህር ስም', 'Instructor')}</th>
                      <th className="px-3 py-2.5 font-bold">{t('የትምህርት ደረጃ', 'Qualification')}</th>
                      <th className="px-3 py-2.5 font-bold">{t('ፕሮግራም', 'Program')}</th>
                      <th className="px-3 py-2.5 font-bold">{t('የሚያስተምሯቸው ትምህርቶች', 'Courses')}</th>
                      <th className="px-3 py-2.5 font-bold">{t('ቅጥር / አበል', 'Type & Pay')}</th>
                      <th className="px-3 py-2.5 font-bold">{t('ስልክ / ኢሜይል', 'Contact')}</th>
                      <th className="px-3 py-2.5 font-bold text-right sticky right-0 bg-slate-900 print:hidden">{t('ተግባር', 'Actions')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 bg-white">
                    {filteredTeachers.map((bt, idx) => (
                      <tr key={bt.id} className="hover:bg-slate-50 group">
                        <td className={`px-3 ${rowPad} tabular-nums text-slate-500`}>{idx + 1}</td>
                        <td className={`px-3 ${rowPad}`}>
                          <div className="flex items-center gap-2">
                            <PersonAvatarBadge
                              name={bt.name}
                              gender={bt.gender}
                              photoDataUrl={bt.photoDataUrl}
                              photoStorageKey={bt.photoStorageKey}
                              size="sm"
                            />
                            <div>
                              <div className="font-bold text-slate-900">{bt.name}</div>
                              <div className="text-[10px] text-slate-500">{bt.gender} · {bt.status}</div>
                            </div>
                          </div>
                        </td>
                        <td className={`px-3 ${rowPad} font-bold text-blue-900`}>{bt.qualification}</td>
                        <td className={`px-3 ${rowPad} font-semibold text-slate-800 whitespace-nowrap`}>
                          {bt.programScope === 'both'
                            ? t('ድግሪና ድፕሎማ', 'Both')
                            : getProgramShort(bt.programScope, lang)}
                        </td>
                        <td className={`px-3 ${rowPad} text-slate-700 max-w-xs`}>{bt.coursesTaught}</td>
                        <td className={`px-3 ${rowPad} tabular-nums`}>
                          <div className="font-semibold text-slate-800">{bt.employmentType}</div>
                          {bt.monthlyCompensation ? (
                            <div className="text-[11px] text-emerald-700 font-bold">
                              {bt.monthlyCompensation.toLocaleString()} ብር
                            </div>
                          ) : null}
                        </td>
                        <td className={`px-3 ${rowPad}`}>
                          <div className="font-mono text-[11px] text-slate-700">{bt.phone || '-'}</div>
                          {bt.email && <div className="text-[10px] text-slate-500">{bt.email}</div>}
                        </td>
                        <td className={`px-3 ${rowPad} text-right sticky right-0 bg-white group-hover:bg-slate-50 border-l border-slate-100 print:hidden`}>
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => setViewingTeacher(bt)}
                              className="p-1.5 rounded-lg hover:bg-blue-50 text-blue-800 cursor-pointer"
                              title={t('ፕሮፋይል እይ', 'View Profile')}
                            >
                              <Eye className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => openEditTeacherModal(bt)}
                              className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-600 cursor-pointer"
                              title={t('አርትዕ', 'Edit')}
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onSaveTeachers(teachers.filter((item) => item.id !== bt.id))}
                              className="p-1.5 rounded-lg hover:bg-rose-50 text-rose-600 cursor-pointer"
                              title={t('ሰርዝ', 'Delete')}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ===================== MODAL: ADD/EDIT STUDENT ===================== */}
      {isStudentModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-3">
          <div className="bg-white rounded-2xl border border-slate-200 w-full max-w-2xl max-h-[90dvh] flex flex-col overflow-hidden">
            <div className="bg-slate-900 text-white px-5 py-3.5 flex items-center justify-between">
              <h4 className="text-sm font-extrabold">
                {editingStudentId !== null
                  ? t('የተማሪ መረጃ አርትዕ', 'Edit Bible School Student')
                  : t('አዲስ የድግሪ / የድፕሎማ ተማሪ መዝግብ', 'Register Degree / Diploma Student')}
              </h4>
              <button
                type="button"
                onClick={() => setIsStudentModalOpen(false)}
                className="p-1.5 rounded-lg hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveStudentSubmit} className="p-5 overflow-y-auto space-y-3.5 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2 relative">
                  <label className="block font-bold text-slate-700 mb-1">
                    {t('የተማሪ ሙሉ ስም * (ከቤ/ክ ቋት መምረጥ ይችላሉ)', 'Student Full Name * (searches Church Registry)')}
                  </label>
                  <input
                    type="text"
                    required
                    value={stName}
                    onChange={(e) => {
                      setStName(e.target.value);
                      setStLinkedMemberId(undefined);
                    }}
                    placeholder={t('ስም ይጻፉ...', 'Enter student full name...')}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-slate-50 focus:bg-white font-bold"
                  />
                  {memberSuggestions.length > 0 && stLinkedMemberId === undefined && (
                    <div className="mt-1 border border-blue-200 rounded-xl bg-white divide-y divide-slate-100 max-h-40 overflow-y-auto shadow-md">
                      {memberSuggestions.map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => {
                            setStName(m.name);
                            setStLinkedMemberId(m.id);
                            setStGender(m.gender === 'ሴ' ? 'ሴ' : 'ወ');
                            if (m.phone) setStPhone(m.phone);
                            if (m.age) setStAge(String(m.age));
                            if (m.chapel) setStChapel(m.chapel);
                          }}
                          className="w-full text-left px-3 py-1.5 hover:bg-blue-50 flex items-center justify-between gap-2 cursor-pointer"
                        >
                          <span className="font-bold text-slate-900">{m.name}</span>
                          <span className="text-[11px] text-slate-500">
                            {m.chapel} · {m.memberCode || ''}
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">{t('መለያ ቁጥር', 'Student Code')}</label>
                  <input
                    type="text"
                    value={stCode}
                    onChange={(e) => setStCode(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-slate-50 font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">{t('ፕሮግራም *', 'Program *')}</label>
                  <select
                    value={stProgram}
                    onChange={(e) => setStProgram(e.target.value as BibleSchoolProgram)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-slate-50 font-bold"
                  >
                    {PROGRAM_OPTIONS.map((p) => (
                      <option key={p.key} value={p.key}>
                        {lang === 'en' ? p.labelEn : p.labelAm}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">{t('ደረጃ / ዓመት', 'Year Level')}</label>
                  <select
                    value={stYearLevel}
                    onChange={(e) => setStYearLevel(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-slate-50 font-bold"
                  >
                    {YEAR_LEVEL_OPTIONS.map((yl) => (
                      <option key={yl} value={yl}>
                        {yl}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">{t('ሰሚስተር', 'Semester')}</label>
                  <select
                    value={stSemester}
                    onChange={(e) => setStSemester(e.target.value as BibleSchoolSemesterKey)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-slate-50 font-bold"
                  >
                    {SEMESTER_OPTIONS.map((s) => (
                      <option key={s.key} value={s.key}>
                        {lang === 'en' ? s.labelEn : s.labelAm}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">{t('የትምህርት ዓ/ም', 'Acad. Year')}</label>
                  <input
                    type="text"
                    value={stAcademicYear}
                    onChange={(e) => setStAcademicYear(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-slate-50 font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">{t('ጾታ', 'Gender')}</label>
                  <select
                    value={stGender}
                    onChange={(e) => setStGender(e.target.value === 'ሴ' ? 'ሴ' : 'ወ')}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-slate-50 font-bold"
                  >
                    <option value="ወ">{t('ወንድ (ወ)', 'Male (ወ)')}</option>
                    <option value="ሴ">{t('ሴት (ሴ)', 'Female (ሴ)')}</option>
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">{t('ስልክ', 'Phone')}</label>
                  <input
                    type="text"
                    value={stPhone}
                    onChange={(e) => setStPhone(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-slate-50 font-mono"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">{t('ቻፕል', 'Chapel')}</label>
                  <select
                    value={stChapel}
                    onChange={(e) => setStChapel(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-slate-50"
                  >
                    <option value="">{t('— ይምረጡ —', '— Select —')}</option>
                    {chapelList.map((ch) => (
                      <option key={ch} value={ch}>
                        {chapelLabel(ch)}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">{t('መርሐግብር', 'Schedule')}</label>
                  <select
                    value={stStudyMode}
                    onChange={(e) => setStStudyMode(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-slate-50"
                  >
                    {STUDY_MODES.map((sm) => (
                      <option key={sm} value={sm}>
                        {sm}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-slate-100">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">{t('የክፍያ ምድብ / ነጻ', 'Fee Status')}</label>
                  <select
                    value={stScholarship}
                    onChange={(e) => setStScholarship(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-slate-50 font-bold"
                  >
                    {SCHOLARSHIP_STATUSES.map((ss) => (
                      <option key={ss} value={ss}>
                        {ss}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    {t('ልዩ የተወሰነ ክፍያ (ባዶ ከተተወ ከውሳኔው ይወስዳል)', 'Custom Fee Override (Optional)')}
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={stFeeOverride}
                    onChange={(e) => setStFeeOverride(e.target.value)}
                    placeholder={t('በሰሚስተሩ ውሳኔ መሰረት', 'Uses Semester Decision')}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-slate-50 font-mono"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">{t('እስካሁን የተከፈለ (ብር)', 'Paid Amount (ETB)')}</label>
                  <input
                    type="number"
                    min="0"
                    value={stPaidAmount}
                    onChange={(e) => setStPaidAmount(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-slate-50 font-mono font-bold text-emerald-800"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">{t('ደረሰኝ ቁጥር', 'Receipt No.')}</label>
                  <input
                    type="text"
                    value={stReceipt}
                    onChange={(e) => setStReceipt(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-slate-50 font-mono"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">{t('የተማሪ ሁኔታ', 'Status')}</label>
                  <select
                    value={stStatus}
                    onChange={(e) => setStStatus(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-slate-50 font-bold"
                  >
                    {STUDENT_STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">{t('የክፍያ ቀን', 'Payment Date')}</label>
                  <DualDateInput value={stPaymentDate} onChange={setStPaymentDate} />
                </div>
              </div>

              {editingStudentId === null && Number(stPaidAmount) > 0 && (
                <label className="inline-flex items-center gap-2 font-bold text-emerald-900 bg-emerald-50 border border-emerald-200 px-3 py-2 rounded-xl cursor-pointer w-full">
                  <input
                    type="checkbox"
                    checked={stAlsoSyncToFinance}
                    onChange={(e) => setStAlsoSyncToFinance(e.target.checked)}
                  />
                  <span>
                    {t(
                      'ይህን ክፍያ ወደ ትምህርት ቤቱ የገቢ እና ወጪ መዝገብ (Finance) በቀጥታ መዝግብ',
                      'Also record this tuition payment directly into Bible School Finance Ledger'
                    )}
                  </span>
                </label>
              )}

              <div>
                <label className="block font-bold text-slate-700 mb-1">{t('ማስታወሻ', 'Notes')}</label>
                <input
                  type="text"
                  value={stNotes}
                  onChange={(e) => setStNotes(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-slate-50"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsStudentModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 bg-white text-slate-700 font-bold cursor-pointer"
                >
                  {t('ተው', 'Cancel')}
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-blue-900 hover:bg-blue-800 text-white font-extrabold cursor-pointer"
                >
                  {editingStudentId !== null ? t('አዘምን', 'Save Changes') : t('መዝግብ', 'Register Student')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ===================== MODAL: QUICK PAYMENT ===================== */}
      {payingStudent && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-2 sm:p-4">
          <div className="bg-white rounded-2xl border border-slate-200 w-full max-w-md max-h-[92dvh] flex flex-col overflow-hidden">
            <div className="bg-emerald-900 text-white px-4 sm:px-5 py-3.5 flex items-center justify-between shrink-0">
              <h4 className="text-sm font-extrabold">
                {t('የሰሚስተር ክፍያ መመዝገቢያ', 'Record Semester Fee Payment')}
              </h4>
              <button
                type="button"
                onClick={() => setPayingStudent(null)}
                className="p-1 rounded-lg hover:bg-emerald-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleConfirmQuickPayment} className="p-4 sm:p-5 space-y-3 text-xs overflow-y-auto">
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-3">
                <div className="font-extrabold text-slate-900">{payingStudent.name}</div>
                <div className="text-slate-600 mt-0.5 tabular-nums">
                  {getProgramShort(payingStudent.program, lang)} · {getSemesterLabel(payingStudent.semester, lang)} ·{' '}
                  {t('የተከፈለ፦', 'Paid:')} {(payingStudent.paidAmount || 0).toLocaleString()} {t('ብር', 'ETB')}
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">{t('የሚከፈለው የብር መጠን *', 'Payment Amount (ETB) *')}</label>
                <input
                  type="number"
                  required
                  min="1"
                  value={payAddAmount}
                  onChange={(e) => setPayAddAmount(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-white font-mono font-bold text-emerald-800"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">{t('ደረሰኝ ቁጥር', 'Receipt No.')}</label>
                  <input
                    type="text"
                    value={payReceiptNo}
                    onChange={(e) => setPayReceiptNo(e.target.value)}
                    placeholder="REC-..."
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-slate-50 font-mono"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">{t('የክፍያ ቀን', 'Date')}</label>
                  <DualDateInput value={payDate} onChange={setPayDate} />
                </div>
              </div>

              <label className="inline-flex items-center gap-2 font-bold text-slate-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={paySyncLedger}
                  onChange={(e) => setPaySyncLedger(e.target.checked)}
                />
                <span>{t('ወደ ትምህርት ቤቱ የገቢ መዝገብም በራስ-ሰር አስገባ', 'Automatically add to Income Ledger')}</span>
              </label>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setPayingStudent(null)}
                  className="px-4 py-2 rounded-xl border border-slate-200 bg-white text-slate-700 font-bold cursor-pointer"
                >
                  {t('ተው', 'Cancel')}
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-600 text-white font-extrabold cursor-pointer"
                >
                  {t('ክፍያ አረጋግጥ', 'Confirm Payment')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ===================== MODAL: ADD/EDIT SEMESTER FEE DECISION ===================== */}
      {isFeeModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-2 sm:p-4">
          <div className="bg-white rounded-2xl border border-slate-200 w-full max-w-xl max-h-[92dvh] flex flex-col overflow-hidden">
            <div className="bg-slate-900 text-white px-4 sm:px-5 py-3.5 flex items-center justify-between shrink-0">
              <h4 className="text-sm font-extrabold">
                {editingFeeId !== null
                  ? t('የሰሚስተሩ ክፍያ ውሳኔ አርትዕ', 'Edit Semester Fee Decision')
                  : t('አዲስ የሰሚስተር ክፍያ ውሳኔ መዝግብ', 'Record Semester Fee Decision')}
              </h4>
              <button
                type="button"
                onClick={() => setIsFeeModalOpen(false)}
                className="p-1.5 rounded-lg hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveFeeDecisionSubmit} className="p-4 sm:p-5 space-y-3.5 text-xs overflow-y-auto">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">{t('ዓ/ም', 'Year')}</label>
                  <input
                    type="text"
                    required
                    value={fdYear}
                    onChange={(e) => setFdYear(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-slate-50 font-mono font-bold"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">{t('ሰሚስተር', 'Semester')}</label>
                  <select
                    value={fdSemester}
                    onChange={(e) => setFdSemester(e.target.value as BibleSchoolSemesterKey)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-slate-50 font-bold"
                  >
                    {SEMESTER_OPTIONS.map((s) => (
                      <option key={s.key} value={s.key}>
                        {lang === 'en' ? s.labelEn : s.labelAm}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">{t('ፕሮግራም', 'Program')}</label>
                  <select
                    value={fdProgram}
                    onChange={(e) => setFdProgram(e.target.value as BibleSchoolProgram)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-slate-50 font-bold"
                  >
                    {PROGRAM_OPTIONS.map((p) => (
                      <option key={p.key} value={p.key}>
                        {lang === 'en' ? p.labelEn : p.labelAm}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">{t('የትምህርት ክፍያ (ብር)', 'Tuition Fee')}</label>
                  <input
                    type="number"
                    min="0"
                    required
                    value={fdTuition}
                    onChange={(e) => setFdTuition(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-slate-50 font-mono font-bold"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">{t('የምዝገባ ክፍያ (ብር)', 'Reg. Fee')}</label>
                  <input
                    type="number"
                    min="0"
                    value={fdRegFee}
                    onChange={(e) => setFdRegFee(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-slate-50 font-mono font-bold"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">{t('መጽሐፍ / ፈተና (ብር)', 'Books / Exam')}</label>
                  <input
                    type="number"
                    min="0"
                    value={fdBookFee}
                    onChange={(e) => setFdBookFee(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-slate-50 font-mono font-bold"
                  />
                </div>
              </div>

              <div className="bg-blue-50 border border-blue-200 rounded-xl px-4 py-2.5 flex items-center justify-between">
                <span className="font-bold text-blue-950">{t('ጠቅላላ የሰሚስተሩ ውሳኔ ድምር፦', 'Total Semester Decision:')}</span>
                <span className="text-base font-extrabold text-blue-950 tabular-nums">
                  {((Number(fdTuition) || 0) + (Number(fdRegFee) || 0) + (Number(fdBookFee) || 0)).toLocaleString()}{' '}
                  {t('ብር', 'ETB')}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">{t('የውሳኔ ቁጥር', 'Decision Ref No.')}</label>
                  <input
                    type="text"
                    value={fdRef}
                    onChange={(e) => setFdRef(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-slate-50 font-mono"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">{t('የመጨረሻ የክፍያ ቀን', 'Payment Due Date')}</label>
                  <DualDateInput value={fdDueDate} onChange={setFdDueDate} />
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">{t('ውሳኔውን ያጸደቀው አካል', 'Approved By')}</label>
                <input
                  type="text"
                  value={fdApprovedBy}
                  onChange={(e) => setFdApprovedBy(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-slate-50"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">{t('የውሳኔ ዝርዝር / መመሪያ', 'Decision Notes & Scholarship Policy')}</label>
                <textarea
                  rows={2}
                  value={fdNotes}
                  onChange={(e) => setFdNotes(e.target.value)}
                  placeholder={t('ለምሳሌ፦ በ2 ክፍፍል የሚከፈል፣ ለሙሉ ጊዜ አገልጋዮች 50% ቅናሽ...', 'Installments, discount rules, etc.')}
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-slate-50"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsFeeModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 bg-white text-slate-700 font-bold cursor-pointer"
                >
                  {t('ተው', 'Cancel')}
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-blue-900 hover:bg-blue-800 text-white font-extrabold cursor-pointer"
                >
                  {t('ውሳኔውን አስቀምጥ', 'Save Decision')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ===================== MODAL: ADD/EDIT TEACHER PROFILE ===================== */}
      {isTeacherModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-3">
          <div className="bg-white rounded-2xl border border-slate-200 w-full max-w-2xl max-h-[90dvh] flex flex-col overflow-hidden">
            <div className="bg-slate-900 text-white px-5 py-3.5 flex items-center justify-between">
              <h4 className="text-sm font-extrabold">
                {editingTeacherId !== null
                  ? t('የትምህርት ቤት መምህር ፕሮፋይል አርትዕ', 'Edit Bible School Teacher Profile')
                  : t('አዲስ የትምህርት ቤት መምህር ፕሮፋይል መዝግብ', 'Add Bible School Teacher Profile')}
              </h4>
              <button
                type="button"
                onClick={() => setIsTeacherModalOpen(false)}
                className="p-1.5 rounded-lg hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveTeacherSubmit} className="p-5 overflow-y-auto space-y-3.5 text-xs">
              <PersonPhotoField
                storagePrefix="bible_school_teacher"
                personId={editingTeacherId ?? (tName || 'new')}
                name={tName}
                value={tPhoto || {}}
                onChange={setTPhoto}
                compact
                labelAm="የመምህሩ ፎቶ (Photo)"
                labelEn="Instructor Photo"
              />

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label className="block font-bold text-slate-700 mb-1">
                    {t('የመምህሩ ሙሉ ስም * (ከቋት / ከHR መምረጥ ይችላሉ)', 'Instructor Full Name *')}
                  </label>
                  <input
                    type="text"
                    required
                    value={tName}
                    onChange={(e) => {
                      setTName(e.target.value);
                      setTLinkedMemberId(undefined);
                    }}
                    placeholder={t('ሙሉ ስም...', 'Enter full name...')}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-slate-50 focus:bg-white font-bold"
                  />
                  {teacherMemberSuggestions.length > 0 && tLinkedMemberId === undefined && (
                    <div className="mt-1 border border-blue-200 rounded-xl bg-white divide-y divide-slate-100 max-h-36 overflow-y-auto shadow-md">
                      {teacherMemberSuggestions.map((s) => (
                        <button
                          key={s.key}
                          type="button"
                          onClick={() => {
                            setTName(s.name);
                            if ('linkedMemberId' in s && s.linkedMemberId) {
                              setTLinkedMemberId(s.linkedMemberId);
                            }
                            setTGender(s.gender);
                            if (s.phone) setTPhone(s.phone);
                            if (s.chapel) setTChapel(s.chapel);
                            if (s.photoDataUrl) {
                              setTPhoto({ photoDataUrl: s.photoDataUrl });
                            }
                          }}
                          className="w-full text-left px-3 py-1.5 hover:bg-blue-50 flex items-center justify-between gap-2 cursor-pointer"
                        >
                          <span className="font-bold text-slate-900">{s.name}</span>
                          <span className="text-[10px] text-slate-500">{s.sourceLabel}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">{t('ጾታ', 'Gender')}</label>
                  <select
                    value={tGender}
                    onChange={(e) => setTGender(e.target.value === 'ሴ' ? 'ሴ' : 'ወ')}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-slate-50 font-bold"
                  >
                    <option value="ወ">{t('ወንድ (ወ)', 'Male (ወ)')}</option>
                    <option value="ሴ">{t('ሴት (ሴ)', 'Female (ሴ)')}</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">{t('የትምህርት ደረጃ *', 'Qualification *')}</label>
                  <select
                    value={tQual}
                    onChange={(e) => setTQual(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-slate-50 font-bold"
                  >
                    {TEACHER_QUALIFICATIONS.map((q) => (
                      <option key={q} value={q}>
                        {q}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">{t('የሚያስተምሩበት ፕሮግራም', 'Program Scope')}</label>
                  <select
                    value={tProgScope}
                    onChange={(e) => setTProgScope(e.target.value as 'degree' | 'diploma' | 'both')}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-slate-50 font-bold"
                  >
                    <option value="both">{t('ለሁለቱም (ድግሪና ድፕሎማ)', 'Both Degree & Diploma')}</option>
                    <option value="degree">{t('ለድግሪ ብቻ (Degree)', 'Degree Only')}</option>
                    <option value="diploma">{t('ለድፕሎማ ብቻ (Diploma)', 'Diploma Only')}</option>
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">{t('የቅጥር / አገልግሎት ሁኔታ', 'Employment Type')}</label>
                  <select
                    value={tEmpType}
                    onChange={(e) => setTEmpType(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-slate-50 font-bold"
                  >
                    {TEACHER_EMPLOYMENT_TYPES.map((et) => (
                      <option key={et} value={et}>
                        {et}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  {t('የሚያስተምሯቸው ትምህርቶች / ኮርሶች *', 'Assigned Courses / Subjects *')}
                </label>
                <input
                  type="text"
                  required
                  value={tCourses}
                  onChange={(e) => setTCourses(e.target.value)}
                  placeholder={t('ምሳሌ፦ ስልታዊ ነገረ መለኮት፣ የአዲስ ኪዳን ጥናት፣ የስብከት ዘዴ (Homiletics)...', 'e.g., Systematic Theology, New Testament Survey...')}
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-slate-50"
                />
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">{t('ስልክ', 'Phone')}</label>
                  <input
                    type="text"
                    value={tPhone}
                    onChange={(e) => setTPhone(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-slate-50 font-mono"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">{t('ኢሜይል', 'Email')}</label>
                  <input
                    type="email"
                    value={tEmail}
                    onChange={(e) => setTEmail(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-slate-50"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">{t('ወርሃዊ አበል/ደመወዝ', 'Compensation')}</label>
                  <input
                    type="number"
                    min="0"
                    value={tComp}
                    onChange={(e) => setTComp(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-slate-50 font-mono"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">{t('የአገልግሎት ዘመን', 'Experience')}</label>
                  <input
                    type="text"
                    value={tExpYears}
                    onChange={(e) => setTExpYears(e.target.value)}
                    placeholder={t('ለምሳሌ 8 ዓመት', 'e.g., 8 yrs')}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-slate-50"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">{t('ቻፕል', 'Chapel')}</label>
                  <select
                    value={tChapel}
                    onChange={(e) => setTChapel(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-slate-50"
                  >
                    <option value="">{t('— ይምረጡ —', '— Select —')}</option>
                    {chapelList.map((ch) => (
                      <option key={ch} value={ch}>
                        {chapelLabel(ch)}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">{t('የጀመሩበት ቀን', 'Start Date')}</label>
                  <DualDateInput value={tStartDate} onChange={setTStartDate} />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">{t('ሁኔታ', 'Status')}</label>
                  <select
                    value={tStatus}
                    onChange={(e) => setTStatus(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-slate-50 font-bold"
                  >
                    {TEACHER_STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">{t('የትምህርትና የአገልግሎት ታሪክ (Bio)', 'Academic & Ministry Bio')}</label>
                <textarea
                  rows={3}
                  value={tBio}
                  onChange={(e) => setTBio(e.target.value)}
                  placeholder={t('የተማሩበት ሴሚናሪ / ኮሌጅ፣ የቀድሞ አገልግሎት እና ልዩ ብቃቶች...', 'Seminary graduated from, teaching experience, etc.')}
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-slate-50"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsTeacherModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 bg-white text-slate-700 font-bold cursor-pointer"
                >
                  {t('ተው', 'Cancel')}
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-blue-900 hover:bg-blue-800 text-white font-extrabold cursor-pointer"
                >
                  {editingTeacherId !== null ? t('አዘምን', 'Save Changes') : t('መምህሩን መዝግብ', 'Save Profile')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ===================== MODAL: VIEW & PRINT TEACHER FULL PROFILE ===================== */}
      {viewingTeacher && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-2 sm:p-4">
          <div className="bg-white rounded-2xl border border-slate-200 w-full max-w-lg max-h-[92dvh] flex flex-col overflow-hidden">
            <div className="bg-slate-900 text-white px-4 sm:px-5 py-3.5 flex items-center justify-between shrink-0 print:hidden">
              <h4 className="text-sm font-extrabold flex items-center gap-2">
                <Award className="w-4 h-4 text-amber-300" />
                <span>{t('የመምህር ሙሉ ፕሮፋይል', 'Instructor Full Profile')}</span>
              </h4>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-bold cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>{t('አትም', 'Print')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setViewingTeacher(null)}
                  className="p-1.5 rounded-lg hover:bg-slate-800 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <div className="p-4 sm:p-6 space-y-4 text-xs overflow-y-auto">
              <div className="flex items-center gap-4 pb-4 border-b border-slate-200">
                <PersonAvatarBadge
                  name={viewingTeacher.name}
                  gender={viewingTeacher.gender}
                  photoDataUrl={viewingTeacher.photoDataUrl}
                  photoStorageKey={viewingTeacher.photoStorageKey}
                  size="lg"
                />
                <div className="min-w-0">
                  <h3 className="text-lg font-extrabold text-slate-900 break-words">{viewingTeacher.name}</h3>
                  <div className="font-bold text-blue-900 mt-0.5">{viewingTeacher.qualification}</div>
                  <div className="text-slate-500 mt-0.5">
                    {viewingTeacher.employmentType} · {viewingTeacher.status}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <div className="text-slate-500 font-semibold">{t('የሚያስተምሩበት ፕሮግራም', 'Program Scope')}</div>
                  <div className="font-bold text-slate-900 mt-0.5">
                    {viewingTeacher.programScope === 'both'
                      ? t('ለድግሪ እና ለድፕሎማ', 'Degree & Diploma')
                      : getProgramShort(viewingTeacher.programScope, lang)}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500 font-semibold">{t('የአገልግሎት ዘመን', 'Experience')}</div>
                  <div className="font-bold text-slate-900 mt-0.5">{viewingTeacher.serviceExperienceYears || '-'}</div>
                </div>
                <div>
                  <div className="text-slate-500 font-semibold">{t('ስልክ', 'Phone')}</div>
                  <div className="font-mono font-bold text-slate-900 mt-0.5">{viewingTeacher.phone || '-'}</div>
                </div>
                <div>
                  <div className="text-slate-500 font-semibold">{t('ኢሜይል', 'Email')}</div>
                  <div className="font-bold text-slate-900 mt-0.5">{viewingTeacher.email || '-'}</div>
                </div>
                {viewingTeacher.chapel && (
                  <div>
                    <div className="text-slate-500 font-semibold">{t('ቻፕል', 'Chapel')}</div>
                    <div className="font-bold text-slate-900 mt-0.5">{chapelLabel(viewingTeacher.chapel)}</div>
                  </div>
                )}
                {viewingTeacher.monthlyCompensation ? (
                  <div>
                    <div className="text-slate-500 font-semibold">{t('ወርሃዊ አበል/ደመወዝ', 'Compensation')}</div>
                    <div className="font-bold text-emerald-800 tabular-nums mt-0.5">
                      {viewingTeacher.monthlyCompensation.toLocaleString()} {t('ብር', 'ETB')}
                    </div>
                  </div>
                ) : null}
              </div>

              <div className="pt-3 border-t border-slate-100">
                <div className="text-slate-500 font-semibold flex items-center gap-1">
                  <BookOpen className="w-3.5 h-3.5" />
                  <span>{t('የሚያስተምሯቸው ትምህርቶች', 'Assigned Courses')}</span>
                </div>
                <div className="font-bold text-slate-900 mt-1">{viewingTeacher.coursesTaught}</div>
              </div>

              {viewingTeacher.bio && (
                <div className="pt-3 border-t border-slate-100">
                  <div className="text-slate-500 font-semibold">{t('የትምህርትና የአገልግሎት ታሪክ', 'Academic & Ministry Bio')}</div>
                  <p className="text-slate-700 leading-relaxed mt-1 whitespace-pre-wrap">{viewingTeacher.bio}</p>
                </div>
              )}

              {viewingTeacher.startDate && (
                <div className="pt-2 border-t border-slate-100 flex items-center gap-2 text-slate-500">
                  <Calendar className="w-3.5 h-3.5" />
                  <span>{t('የጀመሩበት ቀን፦', 'Started:')}</span>
                  <DualDateBadge value={viewingTeacher.startDate} mode="inline" />
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ===================== MODAL: CSV & EXCEL BULK STUDENT ACCEPTANCE ===================== */}
      {isImportModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-2 sm:p-4">
          <div className="bg-white rounded-2xl border border-slate-200 w-full max-w-4xl max-h-[92dvh] flex flex-col overflow-hidden">
            {/* Header */}
            <div className="bg-indigo-950 text-white px-4 sm:px-5 py-3.5 flex items-center justify-between gap-2 shrink-0">
              <div className="min-w-0">
                <h4 className="text-sm sm:text-base font-extrabold flex items-center gap-2">
                  <FileSpreadsheet className="w-4 h-4 text-amber-300 shrink-0" />
                  <span className="break-words leading-snug">
                    {t(
                      'የመጽሐፍ ቅዱስ ትምህርት ቤት ተማሪዎችን በCSV / Excel መቀበያ',
                      'Bible School CSV & Excel Student Acceptance'
                    )}
                  </span>
                </h4>
                <p className="text-[11px] text-indigo-200 mt-0.5 break-words leading-snug">
                  {t(
                    'የድግሪ እና የድፕሎማ ተማሪዎችን ዝርዝር (.xlsx, .xls, .csv) በአንድ ጊዜ አረጋግጠው ይመዝግቡ',
                    'Upload, preview, map columns, and bulk-enroll Degree & Diploma students from Excel or CSV'
                  )}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsImportModalOpen(false)}
                className="p-1.5 rounded-lg hover:bg-indigo-900 cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Scrollable Body */}
            <div className="p-4 sm:p-5 space-y-4 text-xs overflow-y-auto flex-1 min-h-0">
              {/* Step 1: Template Download & File Upload */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
                <div className="lg:col-span-5 bg-slate-50 border border-slate-200 rounded-xl p-3.5 space-y-2.5 flex flex-col justify-between">
                  <div>
                    <div className="font-extrabold text-slate-900 flex items-center gap-1.5">
                      <Download className="w-3.5 h-3.5 text-emerald-700" />
                      <span>{t('1. የናሙና ቅጽ ያውርዱ (አማራጭ)', '1. Download Sample Templates')}</span>
                    </div>
                    <p className="text-[11px] text-slate-600 mt-1 leading-relaxed">
                      {t(
                        'በናሙናው መሰረት ሙሉ ስም፣ ጾታ፣ ስልክ፣ ቻፕል፣ ፕሮግራም (ድግሪ/ድፕሎማ) እና የተከፈለ ብር ሞልተው መጫን ይችላሉ፤ ወይም የራስዎን ነባር ፋይል በቀጥታ ይምረጡ።',
                        'Fill the sample template with student details or upload any existing Excel/CSV spreadsheet.'
                      )}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => downloadBibleSchoolSampleExcel(currentYear, chapelList[0] || '')}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-600 text-white font-bold cursor-pointer"
                    >
                      <FileSpreadsheet className="w-3.5 h-3.5" />
                      <span>{t('የExcel ናሙና (.xlsx)', 'Excel Sample (.xlsx)')}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => downloadBibleSchoolSampleCsv(currentYear, chapelList[0] || '')}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-white font-bold cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>{t('የCSV ናሙና (.csv)', 'CSV Sample (.csv)')}</span>
                    </button>
                  </div>
                </div>

                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setIsImportDragging(true);
                  }}
                  onDragLeave={() => setIsImportDragging(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setIsImportDragging(false);
                    const file = e.dataTransfer.files?.[0];
                    if (file) void handleStudentImportFile(file);
                  }}
                  onClick={() => importFileInputRef.current?.click()}
                  className={`lg:col-span-7 border-2 border-dashed rounded-xl p-4 flex flex-col items-center justify-center text-center cursor-pointer transition ${
                    isImportDragging
                      ? 'border-indigo-600 bg-indigo-50'
                      : 'border-slate-300 bg-slate-50/70 hover:border-indigo-500 hover:bg-indigo-50/40'
                  }`}
                >
                  <input
                    ref={importFileInputRef}
                    type="file"
                    accept=".xlsx,.xls,.xlsm,.xlsb,.ods,.csv,.tsv,.txt"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      e.target.value = '';
                      if (file) void handleStudentImportFile(file);
                    }}
                  />
                  <div className="w-10 h-10 rounded-xl bg-indigo-100 text-indigo-800 flex items-center justify-center mb-2">
                    <Upload className="w-5 h-5" />
                  </div>
                  <div className="font-extrabold text-slate-900">
                    {importLoading
                      ? t('ፋይሉ በመነበብ ላይ ነው...', 'Reading spreadsheet file...')
                      : importFileName
                        ? t(`የተመረጠ ፋይል፦ ${importFileName}`, `Selected: ${importFileName}`)
                        : t(
                            '2. CSV ወይም Excel ፋይል እዚህ ጎትተው ይጣሉ ወይም ለመምረጥ ይጫኑ',
                            '2. Drag & drop CSV / Excel file here or click to browse'
                          )}
                  </div>
                  <div className="text-[11px] text-slate-500 mt-1">
                    {t(
                      'የሚደገፉ ፋይሎች፦ .xlsx, .xls, .csv, .tsv (አማርኛ UTF-8 ሙሉ በሙሉ ይደግፋል)',
                      'Supported formats: .xlsx, .xls, .csv, .tsv (Full Amharic UTF-8 support)'
                    )}
                  </div>
                </div>
              </div>

              {importError && (
                <div className="bg-rose-50 border border-rose-200 text-rose-800 rounded-xl p-3 flex items-start gap-2 font-bold">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
                  <span>{importError}</span>
                </div>
              )}

              {/* Sheet & Fallback Defaults */}
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="font-extrabold text-slate-900">
                    {t(
                      'ነባሪ የምዝገባ ቅንብሮች (በፋይሉ ውስጥ ያልተጠቀሱ ዓምዶች ካሉ)',
                      'Default Enrollment Fallbacks (Used when columns are omitted in file)'
                    )}
                  </div>
                  {importSheets.length > 1 && (
                    <div className="flex items-center gap-2">
                      <label className="font-bold text-slate-700">{t('Sheet / ገጽ፦', 'Sheet:')}</label>
                      <select
                        value={selectedImportSheet}
                        onChange={(e) => handleImportSheetSwitch(e.target.value)}
                        className="px-2.5 py-1 rounded-lg border border-slate-300 bg-white font-bold text-slate-900"
                      >
                        {importSheets.map((s) => (
                          <option key={s.name} value={s.name}>
                            {s.name} ({s.rows.length})
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 mb-1">
                      {t('ነባሪ ፕሮግራም', 'Default Program')}
                    </label>
                    <select
                      value={importDefaults.program}
                      onChange={(e) =>
                        setImportDefaults((p) => ({ ...p, program: e.target.value as BibleSchoolProgram }))
                      }
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white font-bold"
                    >
                      {PROGRAM_OPTIONS.map((po) => (
                        <option key={po.key} value={po.key}>
                          {getProgramShort(po.key, lang)}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 mb-1">
                      {t('ነባሪ ሰሚስተር', 'Default Semester')}
                    </label>
                    <select
                      value={importDefaults.semester}
                      onChange={(e) =>
                        setImportDefaults((p) => ({ ...p, semester: e.target.value as BibleSchoolSemesterKey }))
                      }
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white font-bold"
                    >
                      {SEMESTER_OPTIONS.map((so) => (
                        <option key={so.key} value={so.key}>
                          {lang === 'en' ? so.labelEn : so.labelAm}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 mb-1">
                      {t('የትምህርት ዓ/ም', 'Acad. Year')}
                    </label>
                    <input
                      type="text"
                      value={importDefaults.academicYear}
                      onChange={(e) =>
                        setImportDefaults((p) => ({ ...p, academicYear: e.target.value }))
                      }
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white font-mono font-bold"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 mb-1">
                      {t('ነባሪ ደረጃ', 'Default Level')}
                    </label>
                    <select
                      value={importDefaults.yearLevel}
                      onChange={(e) =>
                        setImportDefaults((p) => ({ ...p, yearLevel: e.target.value }))
                      }
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white font-bold"
                    >
                      {YEAR_LEVEL_OPTIONS.map((yl) => (
                        <option key={yl} value={yl}>
                          {yl}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 mb-1">
                      {t('ነባሪ ቻፕል', 'Default Chapel')}
                    </label>
                    <select
                      value={importDefaults.chapel}
                      onChange={(e) =>
                        setImportDefaults((p) => ({ ...p, chapel: e.target.value }))
                      }
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white font-bold"
                    >
                      <option value="">{t('— ባዶ —', '— None —')}</option>
                      {chapelList.map((ch) => (
                        <option key={ch} value={ch}>
                          {chapelLabel(ch)}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 mb-1">
                      {t('ነባሪ መርሐግብር', 'Study Mode')}
                    </label>
                    <select
                      value={importDefaults.studyMode}
                      onChange={(e) =>
                        setImportDefaults((p) => ({ ...p, studyMode: e.target.value }))
                      }
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white font-bold"
                    >
                      {STUDY_MODES.map((sm) => (
                        <option key={sm} value={sm}>
                          {sm}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>

              {/* Column Mapping & Parsed Results */}
              {activeImportSheet && columnMapping && (
                <>
                  {/* Collapsible Column Mapping */}
                  <div className="border border-slate-200 rounded-xl overflow-hidden">
                    <button
                      type="button"
                      onClick={() => setShowColumnMapper((v) => !v)}
                      className="w-full px-3.5 py-2.5 bg-slate-100 hover:bg-slate-200/70 flex items-center justify-between font-bold text-slate-800 cursor-pointer"
                    >
                      <span className="flex items-center gap-1.5">
                        <SlidersHorizontal className="w-3.5 h-3.5 text-indigo-700" />
                        <span>
                          {t(
                            'የዓምዶች ማዛመጃ (Column Mapping) — ካስፈለገ ያስተካክሉ',
                            'Column Mapping (Auto-detected — adjust if needed)'
                          )}
                        </span>
                      </span>
                      {showColumnMapper ? (
                        <ChevronUp className="w-4 h-4 text-slate-500" />
                      ) : (
                        <ChevronDown className="w-4 h-4 text-slate-500" />
                      )}
                    </button>

                    {showColumnMapper && (
                      <div className="p-3.5 bg-white grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5 border-t border-slate-200">
                        {(
                          [
                            { key: 'nameIdx', label: t('ሙሉ ስም *', 'Full Name *') },
                            { key: 'fatherNameIdx', label: t('የአባት ስም (ተጨማሪ)', 'Father Name') },
                            { key: 'codeIdx', label: t('መለያ ቁጥር', 'Student Code') },
                            { key: 'genderIdx', label: t('ጾታ', 'Gender') },
                            { key: 'phoneIdx', label: t('ስልክ', 'Phone') },
                            { key: 'chapelIdx', label: t('ቻፕል', 'Chapel') },
                            { key: 'programIdx', label: t('ፕሮግራም (ድግሪ/ድፕሎማ)', 'Program') },
                            { key: 'yearLevelIdx', label: t('ደረጃ / ዓመት', 'Year Level') },
                            { key: 'semesterIdx', label: t('ሰሚስተር', 'Semester') },
                            { key: 'academicYearIdx', label: t('ዓ/ም', 'Acad. Year') },
                            { key: 'studyModeIdx', label: t('መርሐግብር', 'Study Mode') },
                            { key: 'decidedFeeIdx', label: t('የተወሰነ ክፍያ', 'Decided Fee') },
                            { key: 'paidAmountIdx', label: t('የተከፈለ ብር', 'Paid Amount') },
                            { key: 'receiptIdx', label: t('ደረሰኝ ቁጥር', 'Receipt No.') },
                            { key: 'statusIdx', label: t('ሁኔታ', 'Status') }
                          ] as const
                        ).map((field) => {
                          const headerSampleRow =
                            columnMapping.hasHeader && columnMapping.headerRowIndex >= 0
                              ? activeImportSheet.rows[columnMapping.headerRowIndex] || []
                              : activeImportSheet.rows[0] || [];
                          const maxCols = Math.max(
                            headerSampleRow.length,
                            activeImportSheet.rows[1]?.length || 0
                          );
                          return (
                            <div key={field.key}>
                              <label className="block text-[10px] font-bold text-slate-600 mb-1 break-words leading-snug">
                                {field.label}
                              </label>
                              <select
                                value={columnMapping[field.key]}
                                onChange={(e) => {
                                  const nextVal = Number(e.target.value);
                                  setColumnMapping((prev) =>
                                    prev ? { ...prev, [field.key]: nextVal } : prev
                                  );
                                }}
                                className="w-full px-2 py-1 rounded-lg border border-slate-200 bg-slate-50 text-[11px] font-semibold"
                              >
                                <option value={-1}>{t('— አልተመረጠም —', '— None —')}</option>
                                {Array.from({ length: maxCols }).map((_, idx) => (
                                  <option key={idx} value={idx}>
                                    {t(`ዓምድ ${idx + 1}`, `Col ${idx + 1}`)}
                                    {headerSampleRow[idx] ? `: ${headerSampleRow[idx].slice(0, 22)}` : ''}
                                  </option>
                                ))}
                              </select>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* Summary Stats & Import Mode Options */}
                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
                    <div className="bg-indigo-50 border border-indigo-200 rounded-xl p-2.5">
                      <div className="text-[10px] font-bold text-indigo-800">{t('የተነበቡ ተማሪዎች', 'Parsed Students')}</div>
                      <div className="text-lg font-extrabold text-indigo-950 tabular-nums">
                        {parsedImportCandidates.length}
                      </div>
                    </div>
                    <div className="bg-blue-50 border border-blue-200 rounded-xl p-2.5">
                      <div className="text-[10px] font-bold text-blue-800">{t('ድግሪ / ድፕሎማ', 'Degree / Diploma')}</div>
                      <div className="text-sm font-extrabold text-blue-950 tabular-nums mt-0.5">
                        {selectedImportCandidates.filter((c) => c.record.program === 'degree').length} /{' '}
                        {selectedImportCandidates.filter((c) => c.record.program === 'diploma').length}
                      </div>
                    </div>
                    <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-2.5">
                      <div className="text-[10px] font-bold text-emerald-800">{t('ከአባላት ቋት የተዛመዱ', 'Matched Members')}</div>
                      <div className="text-lg font-extrabold text-emerald-950 tabular-nums">
                        {selectedImportCandidates.filter((c) => Boolean(c.matchedMemberName)).length}
                      </div>
                    </div>
                    <div className="bg-amber-50 border border-amber-200 rounded-xl p-2.5">
                      <div className="text-[10px] font-bold text-amber-800">{t('ቀድመው የተመዘገቡ', 'Existing Matches')}</div>
                      <div className="text-lg font-extrabold text-amber-950 tabular-nums">
                        {selectedImportCandidates.filter((c) => c.matchedExistingId !== undefined).length}
                      </div>
                    </div>
                    <div className="bg-slate-100 border border-slate-200 rounded-xl p-2.5 col-span-2 sm:col-span-1">
                      <div className="text-[10px] font-bold text-slate-600">{t('ጠቅላላ የተከፈለ', 'Total Paid')}</div>
                      <div className="text-sm font-extrabold text-slate-900 tabular-nums mt-0.5">
                        {selectedImportCandidates
                          .reduce((acc, c) => acc + (Number(c.record.paidAmount) || 0), 0)
                          .toLocaleString()}{' '}
                        {t('ብር', 'ETB')}
                      </div>
                    </div>
                  </div>

                  {/* Handling Existing Students + Finance Ledger Toggle */}
                  <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-2.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-extrabold text-slate-800">{t('የአመዘጋገብ ሁኔታ፦', 'Import Strategy:')}</span>
                      {(
                        [
                          {
                            id: 'skip_duplicates',
                            label: t('አዲሶችን ብቻ ጨምር (ነባሮችን ዝለል)', 'Add New Only (Skip Existing)')
                          },
                          {
                            id: 'update_existing',
                            label: t('አዲሶችን ጨምር እና ነባሮችን አዘምን', 'Add New & Update Existing')
                          },
                          {
                            id: 'replace_all',
                            label: t('ነባሩን ዝርዝር ሙሉ በሙሉ ተካ', 'Replace Entire Roster')
                          }
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setImportMode(opt.id)}
                          className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold cursor-pointer border transition ${
                            importMode === opt.id
                              ? 'bg-indigo-900 text-white border-indigo-900'
                              : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>

                    {selectedImportCandidates.some((c) => (Number(c.record.paidAmount) || 0) > 0) && (
                      <label className="inline-flex items-center gap-2 font-bold text-emerald-900 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={syncImportPaidToFinance}
                          onChange={(e) => setSyncImportPaidToFinance(e.target.checked)}
                        />
                        <span>
                          {t(
                            'በዚህ ፋይል ውስጥ ያለውን የተከፈለ ክፍያ ወደ ትምህርት ቤቱ የገቢ መዝገብ (Finance Ledger) አስገባ',
                            'Also record imported tuition payments as a batch entry in Bible School Finance Ledger'
                          )}
                        </span>
                      </label>
                    )}
                  </div>

                  {/* Preview Table / Mobile Cards */}
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="font-extrabold text-slate-900">
                        {t(
                          `ቅድመ-ዕይታ (${selectedImportCandidates.length} / ${parsedImportCandidates.length} ተመርጠዋል)`,
                          `Preview (${selectedImportCandidates.length} / ${parsedImportCandidates.length} selected)`
                        )}
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setExcludedCandidateRows([])}
                          className="text-[11px] font-bold text-indigo-800 hover:underline cursor-pointer"
                        >
                          {t('ሁሉንም ምረጥ', 'Select All')}
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setExcludedCandidateRows(parsedImportCandidates.map((c) => c.rowNumber))
                          }
                          className="text-[11px] font-bold text-slate-500 hover:underline cursor-pointer"
                        >
                          {t('ሁሉንም አንሳ', 'Deselect All')}
                        </button>
                      </div>
                    </div>

                    {parsedImportCandidates.length === 0 ? (
                      <div className="border border-dashed border-slate-300 rounded-xl p-6 text-center text-slate-500 font-bold">
                        {t(
                          'በተመረጠው ገጽ ውስጥ ትክክለኛ የተማሪ ስም አልተገኘም። እባክዎ ከላይ ያለውን "የዓምዶች ማዛመጃ" ይመልከቱ።',
                          'No valid student names detected. Please verify the Column Mapping panel above.'
                        )}
                      </div>
                    ) : (
                      <>
                        {/* Mobile cards */}
                        <div className="md:hidden space-y-2 max-h-64 overflow-y-auto pr-1">
                          {parsedImportCandidates.map((c) => {
                            const isSelected = !excludedCandidateRows.includes(c.rowNumber);
                            const st = c.record;
                            return (
                              <div
                                key={c.rowNumber}
                                onClick={() => toggleImportCandidateRow(c.rowNumber)}
                                className={`border rounded-xl p-2.5 cursor-pointer space-y-1 ${
                                  isSelected
                                    ? 'bg-white border-indigo-300'
                                    : 'bg-slate-50 border-slate-200 opacity-60'
                                }`}
                              >
                                <div className="flex items-start justify-between gap-2">
                                  <label
                                    className="flex items-center gap-2 font-extrabold text-slate-900 min-w-0 cursor-pointer"
                                    onClick={(e) => e.stopPropagation()}
                                  >
                                    <input
                                      type="checkbox"
                                      checked={isSelected}
                                      onChange={() => toggleImportCandidateRow(c.rowNumber)}
                                    />
                                    <span className="break-words leading-snug">{st.name}</span>
                                  </label>
                                  <span
                                    className={`px-1.5 py-0.5 rounded text-[10px] font-extrabold shrink-0 ${
                                      st.program === 'degree'
                                        ? 'bg-blue-50 text-blue-900'
                                        : 'bg-amber-50 text-amber-900'
                                    }`}
                                  >
                                    {getProgramShort(st.program, lang)}
                                  </span>
                                </div>
                                <div className="text-[11px] text-slate-600 flex flex-wrap gap-x-2">
                                  <span>{st.gender}</span>
                                  {st.chapel && <span>{chapelLabel(st.chapel)}</span>}
                                  <span>{getSemesterLabel(st.semester, lang)}</span>
                                  <span className="font-mono font-bold text-emerald-700">
                                    {(st.paidAmount || 0).toLocaleString()} {t('ብር', 'ETB')}
                                  </span>
                                </div>
                                {(c.matchedExistingId || c.matchedMemberName) && (
                                  <div className="flex flex-wrap gap-1.5 pt-0.5">
                                    {c.matchedMemberName && (
                                      <span className="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-800 text-[10px] font-bold">
                                        {t('ከአባላት ተዛምዷል', 'Member Match')}
                                      </span>
                                    )}
                                    {c.matchedExistingId && (
                                      <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 text-[10px] font-bold">
                                        {t('ቀድሞ የተመዘገበ', 'Already Exists')}
                                      </span>
                                    )}
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>

                        {/* Desktop compact preview table */}
                        <div className="hidden md:block border border-slate-200 rounded-xl overflow-hidden">
                          <div className="max-h-64 overflow-y-auto overflow-x-auto">
                            <table className="w-full text-left border-collapse text-[11px]">
                              <thead className="bg-slate-900 text-white sticky top-0 z-10">
                                <tr>
                                  <th className="px-2.5 py-2 w-8">#</th>
                                  <th className="px-2.5 py-2">{t('ሙሉ ስም', 'Full Name')}</th>
                                  <th className="px-2 py-2">{t('ጾታ', 'Sex')}</th>
                                  <th className="px-2 py-2">{t('ቻፕል / ስልክ', 'Chapel & Phone')}</th>
                                  <th className="px-2 py-2">{t('ፕሮግራም / ደረጃ', 'Program & Level')}</th>
                                  <th className="px-2 py-2 text-right">{t('የተከፈለ', 'Paid')}</th>
                                  <th className="px-2.5 py-2">{t('ማዛመጃ', 'Match Status')}</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-100 bg-white">
                                {parsedImportCandidates.map((c) => {
                                  const isSelected = !excludedCandidateRows.includes(c.rowNumber);
                                  const st = c.record;
                                  return (
                                    <tr
                                      key={c.rowNumber}
                                      className={`${isSelected ? 'hover:bg-slate-50' : 'opacity-50 bg-slate-50'}`}
                                    >
                                      <td className="px-2.5 py-2">
                                        <input
                                          type="checkbox"
                                          checked={isSelected}
                                          onChange={() => toggleImportCandidateRow(c.rowNumber)}
                                        />
                                      </td>
                                      <td className="px-2.5 py-2">
                                        <div className="font-bold text-slate-900">{st.name}</div>
                                        {st.studentCode && (
                                          <div className="font-mono text-[10px] text-slate-500">
                                            {st.studentCode}
                                          </div>
                                        )}
                                      </td>
                                      <td className="px-2 py-2 font-bold">{st.gender}</td>
                                      <td className="px-2 py-2 text-slate-600">
                                        <div>{st.chapel ? chapelLabel(st.chapel) : '-'}</div>
                                        {st.phone && <div className="font-mono text-[10px]">{st.phone}</div>}
                                      </td>
                                      <td className="px-2 py-2">
                                        <span
                                          className={`font-extrabold ${
                                            st.program === 'degree' ? 'text-blue-900' : 'text-amber-800'
                                          }`}
                                        >
                                          {getProgramShort(st.program, lang)} · {st.yearLevel}
                                        </span>
                                        <div className="text-[10px] text-slate-500">
                                          {getSemesterLabel(st.semester, lang)} · {st.academicYear}
                                        </div>
                                      </td>
                                      <td className="px-2 py-2 text-right font-mono font-bold text-emerald-700 whitespace-nowrap">
                                        {(st.paidAmount || 0).toLocaleString()} {t('ብር', 'ETB')}
                                      </td>
                                      <td className="px-2.5 py-2">
                                        <div className="flex flex-wrap gap-1">
                                          {c.matchedExistingId ? (
                                            <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 font-bold text-[10px]">
                                              {t('ቀድሞ አለ', 'Existing')}
                                            </span>
                                          ) : (
                                            <span className="px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-800 font-bold text-[10px]">
                                              {t('አዲስ', 'New')}
                                            </span>
                                          )}
                                          {c.matchedMemberName && (
                                            <span className="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-800 font-bold text-[10px]">
                                              {t('አባል', 'Member')}
                                            </span>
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
                      </>
                    )}
                  </div>
                </>
              )}
            </div>

            {/* Footer */}
            <div className="px-4 sm:px-5 py-3 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2 shrink-0 text-xs">
              <div className="text-slate-600 font-semibold">
                {selectedImportCandidates.length > 0
                  ? t(
                      `${selectedImportCandidates.length} ተማሪዎች ለምዝገባ ተዘጋጅተዋል።`,
                      `${selectedImportCandidates.length} students ready to import.`
                    )
                  : t('ለመቀበል CSV ወይም Excel ፋይል ይምረጡ።', 'Select a CSV or Excel file to continue.')}
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setIsImportModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 bg-white text-slate-700 font-bold cursor-pointer"
                >
                  {t('ተው', 'Cancel')}
                </button>
                <button
                  type="button"
                  disabled={selectedImportCandidates.length === 0 || importLoading}
                  onClick={handleConfirmStudentImport}
                  className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-indigo-700 hover:bg-indigo-600 disabled:opacity-40 disabled:cursor-not-allowed text-white font-extrabold cursor-pointer"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>
                    {t(
                      `ተማሪዎቹን ተቀበል (${selectedImportCandidates.length})`,
                      `Accept & Enroll (${selectedImportCandidates.length})`
                    )}
                  </span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
