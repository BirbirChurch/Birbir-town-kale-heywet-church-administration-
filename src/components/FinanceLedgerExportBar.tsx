import React, { useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  FileDown,
  FileSpreadsheet,
  FileText,
  Loader2
} from 'lucide-react';
import { DepartmentFinanceRecord } from '../types';
import { useLanguage } from '../context/LanguageContext';
import {
  exportFinanceLedgerToExcel,
  exportFinanceLedgerToPdf,
  exportFinanceLedgerToWord
} from '../utils/financeLedgerExport';

interface FinanceLedgerExportBarProps {
  records: DepartmentFinanceRecord[];
  unitName: string;
  academicYear: string;
  filterLabel?: string;
  searchQuery?: string;
  ledgerTitle?: string;
}

export const FinanceLedgerExportBar: React.FC<FinanceLedgerExportBarProps> = ({
  records,
  unitName,
  academicYear,
  filterLabel,
  searchQuery,
  ledgerTitle
}) => {
  const { t } = useLanguage();
  const [busyFormat, setBusyFormat] = useState<
    null | 'pdf_landscape' | 'pdf_portrait' | 'word' | 'excel'
  >(null);
  const [isPdfMenuOpen, setIsPdfMenuOpen] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isPdfMenuOpen) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setIsPdfMenuOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsPdfMenuOpen(false);
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isPdfMenuOpen]);

  const baseOptions = {
    records,
    unitName,
    academicYear,
    filterLabel,
    searchQuery,
    ledgerTitle
  };

  const handleExportPdf = async (orientation: 'landscape' | 'portrait') => {
    if (busyFormat) return;
    setIsPdfMenuOpen(false);
    setErrorMsg(null);
    setBusyFormat(orientation === 'portrait' ? 'pdf_portrait' : 'pdf_landscape');
    try {
      await exportFinanceLedgerToPdf({ ...baseOptions, orientation });
    } catch {
      setErrorMsg(t('PDF ማውረድ አልተቻለም። እባክዎ ድጋሚ ይሞክሩ።', 'Failed to export PDF.'));
    } finally {
      setBusyFormat(null);
    }
  };

  const handleExportWord = async () => {
    if (busyFormat) return;
    setErrorMsg(null);
    setBusyFormat('word');
    try {
      await exportFinanceLedgerToWord(baseOptions);
    } catch {
      setErrorMsg(t('Word ማውረድ አልተቻለም። እባክዎ ድጋሚ ይሞክሩ።', 'Failed to export Word.'));
    } finally {
      setBusyFormat(null);
    }
  };

  const handleExportExcel = async () => {
    if (busyFormat) return;
    setErrorMsg(null);
    setBusyFormat('excel');
    try {
      await exportFinanceLedgerToExcel(baseOptions);
    } catch {
      setErrorMsg(t('Excel ማውረድ አልተቻለም። እባክዎ ድጋሚ ይሞክሩ።', 'Failed to export Excel.'));
    } finally {
      setBusyFormat(null);
    }
  };

  const isPdfBusy =
    busyFormat === 'pdf_landscape' || busyFormat === 'pdf_portrait';

  return (
    <div className="inline-flex flex-wrap items-center gap-1.5 print:hidden">
      {/* PDF (Landscape & Portrait A4 Table) */}
      <div className="relative" ref={menuRef}>
        <button
          type="button"
          disabled={Boolean(busyFormat)}
          onClick={() => setIsPdfMenuOpen((prev) => !prev)}
          title={t('የገቢ እና የወጪ መዝገብን በPDF ሰንጠረዥ አውርድ', 'Download Income & Expense Table as PDF')}
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold bg-rose-700 hover:bg-rose-800 disabled:opacity-60 text-white transition cursor-pointer whitespace-nowrap"
        >
          {isPdfBusy ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <FileDown className="w-3.5 h-3.5" />
          )}
          <span>PDF</span>
          <ChevronDown className="w-3 h-3 opacity-85" />
        </button>

        {isPdfMenuOpen && (
          <div className="absolute right-0 mt-1.5 w-52 bg-white border border-slate-200 rounded-xl shadow-lg py-1 z-30">
            <button
              type="button"
              onClick={() => handleExportPdf('landscape')}
              className="w-full text-left px-3 py-2 text-xs font-bold text-slate-800 hover:bg-rose-50 hover:text-rose-900 flex items-center justify-between cursor-pointer"
            >
              <span>{t('PDF — ላንድስኬፕ (A4)', 'PDF — Landscape (A4)')}</span>
              <span className="text-[10px] font-semibold text-slate-500">Wide</span>
            </button>
            <button
              type="button"
              onClick={() => handleExportPdf('portrait')}
              className="w-full text-left px-3 py-2 text-xs font-bold text-slate-800 hover:bg-rose-50 hover:text-rose-900 flex items-center justify-between cursor-pointer"
            >
              <span>{t('PDF — ፖርትሬት (A4)', 'PDF — Portrait (A4)')}</span>
              <span className="text-[10px] font-semibold text-slate-500">Tall</span>
            </button>
          </div>
        )}
      </div>

      {/* Word (.doc) */}
      <button
        type="button"
        disabled={Boolean(busyFormat)}
        onClick={handleExportWord}
        title={t('የገቢ እና የወጪ መዝገብን በWord (.doc) ሰንጠረዥ አውርድ', 'Download Income & Expense Table as Word (.doc)')}
        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold bg-indigo-700 hover:bg-indigo-800 disabled:opacity-60 text-white transition cursor-pointer whitespace-nowrap"
      >
        {busyFormat === 'word' ? (
          <Loader2 className="w-3.5 h-3.5 animate-spin" />
        ) : (
          <FileText className="w-3.5 h-3.5" />
        )}
        <span>Word</span>
      </button>

      {/* Excel (.xlsx) */}
      <button
        type="button"
        disabled={Boolean(busyFormat)}
        onClick={handleExportExcel}
        title={t('የገቢ እና የወጪ መዝገብን በExcel (.xlsx) ሰንጠረዥ አውርድ', 'Download Income & Expense Table as Excel (.xlsx)')}
        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white transition cursor-pointer whitespace-nowrap"
      >
        {busyFormat === 'excel' ? (
          <Loader2 className="w-3.5 h-3.5 animate-spin" />
        ) : (
          <FileSpreadsheet className="w-3.5 h-3.5" />
        )}
        <span>Excel</span>
      </button>

      {errorMsg && (
        <span className="text-[11px] font-bold text-rose-700 px-1">
          {errorMsg}
        </span>
      )}
    </div>
  );
};
