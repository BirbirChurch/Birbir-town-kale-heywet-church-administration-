import * as XLSX from 'xlsx';
import { DepartmentFinanceRecord } from '../types';
import { formatDualDateText, formatDualDateTimeText, getTodayIsoDate } from './ethiopianDate';
import { getSafeFontCaptureOptions } from './exportToImage';
import churchLogoImg from '../assets/church-logo.jpg';

export interface FinanceLedgerExportOptions {
  records: DepartmentFinanceRecord[];
  unitName: string;
  academicYear: string;
  filterLabel?: string;
  searchQuery?: string;
  ledgerTitle?: string;
  lang?: 'am' | 'en';
}

const sanitizeFileName = (raw: string): string =>
  String(raw || 'የገቢ_እና_የወጪ_መዝገብ')
    .trim()
    .replace(/[\\/:*?"<>|]+/g, '_')
    .replace(/\s+/g, '_');

const escapeHtml = (value: string | number | undefined | null): string =>
  String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const triggerDownloadBlob = (blob: Blob, fileName: string) => {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }, 1000);
};

async function getChurchLogoDataUrl(): Promise<string> {
  try {
    if (typeof churchLogoImg === 'string' && churchLogoImg.startsWith('data:')) {
      return churchLogoImg;
    }
    const resp = await fetch(churchLogoImg);
    const blob = await resp.blob();
    return await new Promise<string>((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () =>
        resolve(typeof reader.result === 'string' ? reader.result : '');
      reader.onerror = () => resolve('');
      reader.readAsDataURL(blob);
    });
  } catch {
    return '';
  }
}

const getAuditLabelAm = (status?: DepartmentFinanceRecord['auditStatus']): string => {
  if (status === 'verified') return 'በኦዲተር የተረጋገጠ';
  if (status === 'flagged') return 'ኦዲት ምልክት';
  return 'ኦዲት ይጠብቃል';
};

const computeTotals = (records: DepartmentFinanceRecord[]) => {
  let totalIncome = 0;
  let totalExpense = 0;
  let incomeCount = 0;
  let expenseCount = 0;

  records.forEach((r) => {
    const amt = Number(r.amount) || 0;
    if (r.type === 'ገቢ') {
      totalIncome += amt;
      incomeCount += 1;
    } else {
      totalExpense += amt;
      expenseCount += 1;
    }
  });

  return {
    totalIncome,
    totalExpense,
    netBalance: totalIncome - totalExpense,
    incomeCount,
    expenseCount
  };
};

// =========================================================================
// 1. EXCEL EXPORT (.xlsx)
// =========================================================================
export async function exportFinanceLedgerToExcel(
  options: FinanceLedgerExportOptions
): Promise<void> {
  const {
    records,
    unitName,
    academicYear,
    filterLabel = 'ሁሉም (ገቢ እና ወጪ)',
    searchQuery = '',
    ledgerTitle
  } = options;

  const totals = computeTotals(records);
  const titleText = ledgerTitle || `${unitName} — የገቢ እና የወጪ መዝገብ`;
  const todayText = formatDualDateText(getTodayIsoDate(), '-');

  const wb = XLSX.utils.book_new();

  const headerRows: (string | number)[][] = [
    ['የኢትዮጵያ ቃለ ሕይወት ቤተ ክርስቲያን — የብርብር ከተማ አጥቢያ'],
    [titleText],
    [
      `ዘመን፦ ${academicYear} ዓ/ም`,
      `ማጣሪያ፦ ${filterLabel}${searchQuery.trim() ? ` (ፍለጋ፦ "${searchQuery.trim()}")` : ''}`,
      `የወጣበት ቀን፦ ${todayText}`
    ],
    [
      `ጠቅላላ ገቢ፦ ${totals.totalIncome.toLocaleString()} ብር (${totals.incomeCount})`,
      `ጠቅላላ ወጪ፦ ${totals.totalExpense.toLocaleString()} ብር (${totals.expenseCount})`,
      `ቀሪ ሂሳብ (የተጣራ)፦ ${totals.netBalance.toLocaleString()} ብር`
    ],
    [],
    [
      'ተ.ቁ',
      'ቀንና ሰዓት',
      'ዓይነት',
      'የሂሳብ ምድብ',
      'ዝርዝር መግለጫ',
      'ደረሰኝ / ማጣቀሻ',
      'የኦዲት / የፍቃድ ሁኔታ',
      'ገቢ (ብር)',
      'ወጪ (ብር)'
    ]
  ];

  const dataRows: (string | number)[][] = records.map((f, idx) => {
    const amt = Number(f.amount) || 0;
    const statusParts = [getAuditLabelAm(f.auditStatus)];
    if (f.type === 'ወጪ' && f.approvalStatus === 'approved_chair') {
      statusParts.push('በሰብሳቢ የተፈቀደ');
    }
    return [
      idx + 1,
      formatDualDateTimeText(f.date, f.date || '-'),
      f.type,
      f.category || '-',
      f.description || '-',
      f.receiptOrRef || '-',
      statusParts.join(' · '),
      f.type === 'ገቢ' ? amt : 0,
      f.type === 'ወጪ' ? amt : 0
    ];
  });

  const footerRows: (string | number)[][] = [
    [
      '',
      '',
      '',
      '',
      `ጠቅላላ ድምር (${records.length} መዝገቦች)`,
      '',
      '',
      totals.totalIncome,
      totals.totalExpense
    ],
    [
      '',
      '',
      '',
      '',
      'ቀሪ ሂሳብ (ጠቅላላ ገቢ − ጠቅላላ ወጪ)',
      '',
      '',
      totals.netBalance,
      ''
    ]
  ];

  const wsMain = XLSX.utils.aoa_to_sheet([
    ...headerRows,
    ...dataRows,
    ...footerRows
  ]);
  wsMain['!cols'] = [
    { wch: 7 },
    { wch: 24 },
    { wch: 9 },
    { wch: 22 },
    { wch: 36 },
    { wch: 16 },
    { wch: 24 },
    { wch: 15 },
    { wch: 15 }
  ];
  XLSX.utils.book_append_sheet(wb, wsMain, 'የገቢና_ወጪ_መዝገብ');

  // Category Breakdown Sheet
  const catMap = new Map<
    string,
    { category: string; income: number; expense: number; count: number }
  >();
  records.forEach((r) => {
    const key = (r.category || 'ጠቅላላ').trim();
    const entry = catMap.get(key) || {
      category: key,
      income: 0,
      expense: 0,
      count: 0
    };
    const amt = Number(r.amount) || 0;
    if (r.type === 'ገቢ') entry.income += amt;
    else entry.expense += amt;
    entry.count += 1;
    catMap.set(key, entry);
  });

  const categoryRows: (string | number)[][] = [
    [`${titleText} — በሂሳብ ምድብ ማጠቃለያ (${academicYear} ዓ/ም)`],
    [],
    ['ተ.ቁ', 'የሂሳብ ምድብ', 'የመዝገቦች ብዛት', 'ጠቅላላ ገቢ (ብር)', 'ጠቅላላ ወጪ (ብር)', 'ልዩነት (ብር)'],
    ...Array.from(catMap.values()).map((c, idx) => [
      idx + 1,
      c.category,
      c.count,
      c.income,
      c.expense,
      c.income - c.expense
    ]),
    [
      '',
      'ጠቅላላ ድምር',
      records.length,
      totals.totalIncome,
      totals.totalExpense,
      totals.netBalance
    ]
  ];
  const wsCat = XLSX.utils.aoa_to_sheet(categoryRows);
  wsCat['!cols'] = [
    { wch: 7 },
    { wch: 28 },
    { wch: 16 },
    { wch: 18 },
    { wch: 18 },
    { wch: 18 }
  ];
  XLSX.utils.book_append_sheet(wb, wsCat, 'በምድብ_ማጠቃለያ');

  const safeUnit = sanitizeFileName(unitName);
  XLSX.writeFile(wb, `${safeUnit}_የገቢና_ወጪ_መዝገብ_${academicYear}.xlsx`);
}

// =========================================================================
// 2. WORD EXPORT (.doc)
// =========================================================================
export async function exportFinanceLedgerToWord(
  options: FinanceLedgerExportOptions
): Promise<void> {
  const {
    records,
    unitName,
    academicYear,
    filterLabel = 'ሁሉም (ገቢ እና ወጪ)',
    searchQuery = '',
    ledgerTitle
  } = options;

  const logoDataUrl = await getChurchLogoDataUrl();
  const totals = computeTotals(records);
  const titleText = ledgerTitle || `${unitName} — የገቢ እና የወጪ መዝገብ`;
  const todayText = formatDualDateText(getTodayIsoDate(), '-');

  const rowsHtml =
    records.length === 0
      ? `<tr><td colspan="8" style="text-align:center;padding:18pt;color:#64748b;">ምንም የተመዘገበ የገቢ ወይም የወጪ መዝገብ የለም።</td></tr>`
      : records
          .map((f, idx) => {
            const amt = Number(f.amount) || 0;
            const isIncome = f.type === 'ገቢ';
            const auditTxt = getAuditLabelAm(f.auditStatus);
            const chairTxt =
              f.type === 'ወጪ' && f.approvalStatus === 'approved_chair'
                ? ' · ✓ በሰብሳቢ የተፈቀደ'
                : '';
            return `
            <tr>
              <td class="num">${idx + 1}</td>
              <td>${escapeHtml(formatDualDateTimeText(f.date, f.date || '—'))}</td>
              <td class="num" style="font-weight:bold;color:${isIncome ? '#047857' : '#be123c'};">${escapeHtml(f.type)}</td>
              <td style="font-weight:bold;">${escapeHtml(f.category || '—')}</td>
              <td>${escapeHtml(f.description || '—')}${chairTxt ? `<div style="font-size:8.5pt;color:#1e40af;">${escapeHtml(chairTxt)}</div>` : ''}</td>
              <td style="font-size:9pt;">
                <div>${escapeHtml(f.receiptOrRef || '—')}</div>
                <div style="color:#475569;font-size:8pt;">${escapeHtml(auditTxt)}</div>
              </td>
              <td class="amt" style="color:#065f46;font-weight:bold;">${isIncome ? escapeHtml(amt.toLocaleString()) : '—'}</td>
              <td class="amt" style="color:#9f1239;font-weight:bold;">${!isIncome ? escapeHtml(amt.toLocaleString()) : '—'}</td>
            </tr>`;
          })
          .join('');

  const htmlDoc = `<!DOCTYPE html>
<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" lang="am">
<head>
<meta charset="utf-8" />
<title>${escapeHtml(titleText)}</title>
<style>
  @page { size: A4 landscape; margin: 12mm; }
  body { font-family: "Nyala", "Abyssinica SIL", "Ebrima", Arial, sans-serif; color: #0f172a; margin: 0; padding: 8px; }
  .header-box { border-bottom: 2px solid #0f172a; padding-bottom: 8pt; margin-bottom: 10pt; overflow: hidden; }
  h1 { text-align: center; font-size: 14pt; font-weight: bold; margin: 3px 0 4px 0; }
  .sub-meta { text-align: center; font-size: 9.5pt; color: #334155; }
  table.summary { width: 100%; border-collapse: collapse; margin-bottom: 10pt; font-size: 10pt; }
  table.summary td { border: 1px solid #cbd5e1; padding: 6pt 8pt; background: #f8fafc; width: 25%; }
  table.ledger { width: 100%; border-collapse: collapse; font-size: 9.5pt; }
  table.ledger th, table.ledger td { border: 1px solid #334155; padding: 4.5pt 6pt; vertical-align: middle; }
  table.ledger th { background: #e2e8f0; color: #0f172a; font-weight: bold; text-align: center; }
  .num { text-align: center; font-variant-numeric: tabular-nums; }
  .amt { text-align: right; font-variant-numeric: tabular-nums; }
  .total-row td { font-weight: bold; background: #f1f5f9; }
  .net-row td { font-weight: bold; background: #0f172a; color: #ffffff; }
  table.sigs { width: 100%; border-collapse: collapse; margin-top: 20pt; font-size: 10pt; }
  table.sigs td { width: 33.33%; vertical-align: top; padding: 4pt 8pt; }
</style>
</head>
<body>
  <div class="header-box">
    ${
      logoDataUrl
        ? `<img src="${logoDataUrl}" width="54" height="54" style="float:left;width:54px;height:54px;border-radius:8px;border:1.5pt solid #fcd34d;margin-right:10pt;" alt="Church Logo" />`
        : ''
    }
    <div style="text-align:center;">
      <div style="font-size:10.5pt;font-weight:bold;color:#1e3a8a;">የኢትዮጵያ ቃለ ሕይወት ቤተ ክርስቲያን — የብርብር ከተማ አጥቢያ</div>
      <h1>${escapeHtml(titleText)}</h1>
      <div class="sub-meta">
        ዘመን፦ ${escapeHtml(academicYear)} ዓ/ም · ማጣሪያ፦ ${escapeHtml(filterLabel)}${
    searchQuery.trim() ? ` (ፍለጋ፦ "${escapeHtml(searchQuery.trim())}")` : ''
  } · የወጣበት ቀን፦ ${escapeHtml(todayText)}
      </div>
    </div>
  </div>

  <table class="summary">
    <tr>
      <td><div style="font-size:8.5pt;color:#475569;">ጠቅላላ መዝገቦች</div><div style="font-size:12pt;font-weight:bold;">${records.length} (${totals.incomeCount} ገቢ / ${totals.expenseCount} ወጪ)</div></td>
      <td><div style="font-size:8.5pt;color:#065f46;">ጠቅላላ ገቢ (ብር)</div><div style="font-size:12pt;font-weight:bold;color:#065f46;">+${escapeHtml(totals.totalIncome.toLocaleString())}</div></td>
      <td><div style="font-size:8.5pt;color:#9f1239;">ጠቅላላ ወጪ (ብር)</div><div style="font-size:12pt;font-weight:bold;color:#9f1239;">−${escapeHtml(totals.totalExpense.toLocaleString())}</div></td>
      <td><div style="font-size:8.5pt;color:#1e3a8a;">ቀሪ ሂሳብ (ብር)</div><div style="font-size:12pt;font-weight:bold;color:#1e3a8a;">${escapeHtml(totals.netBalance.toLocaleString())}</div></td>
    </tr>
  </table>

  <table class="ledger">
    <thead>
      <tr>
        <th style="width:36px;">ተ.ቁ</th>
        <th style="width:128px;">ቀንና ሰዓት</th>
        <th style="width:52px;">ዓይነት</th>
        <th style="width:130px;">የሂሳብ ምድብ</th>
        <th>ዝርዝር መግለጫ</th>
        <th style="width:125px;">ደረሰኝ / ኦዲት</th>
        <th style="width:92px;">ገቢ (ብር)</th>
        <th style="width:92px;">ወጪ (ብር)</th>
      </tr>
    </thead>
    <tbody>
      ${rowsHtml}
      <tr class="total-row">
        <td colspan="6" style="text-align:right;padding-right:8pt;">ጠቅላላ ድምር (${records.length} መዝገቦች)</td>
        <td class="amt" style="color:#065f46;">+${escapeHtml(totals.totalIncome.toLocaleString())}</td>
        <td class="amt" style="color:#9f1239;">−${escapeHtml(totals.totalExpense.toLocaleString())}</td>
      </tr>
      <tr class="net-row">
        <td colspan="6" style="text-align:right;padding-right:8pt;">ቀሪ ሂሳብ (ጠቅላላ ገቢ − ጠቅላላ ወጪ)</td>
        <td colspan="2" class="amt">${escapeHtml(totals.netBalance.toLocaleString())} ብር</td>
      </tr>
    </tbody>
  </table>

  <table class="sigs">
    <tr>
      <td>
        <div style="font-weight:bold;margin-bottom:6pt;">ያዘጋጀው</div>
        <div>ስም፦ ______________________</div>
        <div style="margin-top:6pt;">ፊርማ፦ ____________________</div>
        <div style="margin-top:6pt;">ቀን፦ _____________________</div>
      </td>
      <td>
        <div style="font-weight:bold;margin-bottom:6pt;">ሂሳብ ሹም / ኦዲተር</div>
        <div>ስም፦ ______________________</div>
        <div style="margin-top:6pt;">ፊርማ፦ ____________________</div>
        <div style="margin-top:6pt;">ቀን፦ _____________________</div>
      </td>
      <td>
        <div style="font-weight:bold;margin-bottom:6pt;">ያጸደቀው</div>
        <div>ስም፦ ______________________</div>
        <div style="margin-top:6pt;">ፊርማ፦ ____________________</div>
        <div style="margin-top:6pt;">ቀን፦ _____________________</div>
      </td>
    </tr>
  </table>
</body>
</html>`;

  const blob = new Blob(['\ufeff', htmlDoc], {
    type: 'application/msword;charset=utf-8'
  });
  const safeUnit = sanitizeFileName(unitName);
  triggerDownloadBlob(blob, `${safeUnit}_የገቢና_ወጪ_መዝገብ_${academicYear}.doc`);
}

// =========================================================================
// 3. PDF EXPORT (.pdf) — Clean Paginated A4 Table (Landscape or Portrait)
// =========================================================================
export async function exportFinanceLedgerToPdf(
  options: FinanceLedgerExportOptions & { orientation?: 'landscape' | 'portrait' }
): Promise<void> {
  const {
    records,
    unitName,
    academicYear,
    filterLabel = 'ሁሉም (ገቢ እና ወጪ)',
    searchQuery = '',
    ledgerTitle,
    orientation = 'landscape'
  } = options;

  const isPortrait = orientation === 'portrait';
  const pageWidthPx = isPortrait ? 794 : 1123;
  const rowsPerPage = isPortrait ? 18 : 13;
  const logoDataUrl = await getChurchLogoDataUrl();
  const totals = computeTotals(records);
  const titleText = ledgerTitle || `${unitName} — የገቢ እና የወጪ መዝገብ`;
  const todayText = formatDualDateText(getTodayIsoDate(), '-');

  // Split records cleanly into chunks so no table row is ever sliced across pages
  const chunks: { items: DepartmentFinanceRecord[]; startIndex: number }[] = [];
  if (records.length === 0) {
    chunks.push({ items: [], startIndex: 0 });
  } else {
    for (let i = 0; i < records.length; i += rowsPerPage) {
      chunks.push({ items: records.slice(i, i + rowsPerPage), startIndex: i });
    }
  }
  const totalPages = chunks.length;

  const container = document.createElement('div');
  container.style.position = 'fixed';
  container.style.left = '-14000px';
  container.style.top = '0';
  container.style.zIndex = '-1';
  container.style.pointerEvents = 'none';
  container.style.backgroundColor = '#ffffff';
  document.body.appendChild(container);

  try {
    const pageElements: HTMLElement[] = chunks.map((chunk, pageIdx) => {
      const isFirstPage = pageIdx === 0;
      const isLastPage = pageIdx === totalPages - 1;

      const pageEl = document.createElement('div');
      pageEl.style.width = `${pageWidthPx}px`;
      pageEl.style.padding = isPortrait ? '24px 26px' : '24px 30px';
      pageEl.style.backgroundColor = '#ffffff';
      pageEl.style.color = '#0f172a';
      pageEl.style.fontFamily =
        '"Noto Sans Ethiopic", "Nyala", "Abyssinica SIL", "Ebrima", Arial, sans-serif';
      pageEl.style.boxSizing = 'border-box';

      const rowsHtml =
        chunk.items.length === 0
          ? `<tr><td colspan="8" style="padding:28px;text-align:center;color:#64748b;font-size:12px;">ምንም የተመዘገበ የገቢ ወይም የወጪ መዝገብ የለም።</td></tr>`
          : chunk.items
              .map((f, localIdx) => {
                const amt = Number(f.amount) || 0;
                const isIncome = f.type === 'ገቢ';
                const auditTxt = getAuditLabelAm(f.auditStatus);
                const chairTxt =
                  f.type === 'ወጪ' && f.approvalStatus === 'approved_chair'
                    ? '✓ በሰብሳቢ የተፈቀደ'
                    : '';
                const rowBg = localIdx % 2 === 1 ? '#f8fafc' : '#ffffff';
                return `
                <tr style="background:${rowBg};">
                  <td style="border:1px solid #cbd5e1;padding:6px 5px;text-align:center;font-variant-numeric:tabular-nums;font-weight:700;color:#475569;">${chunk.startIndex + localIdx + 1}</td>
                  <td style="border:1px solid #cbd5e1;padding:6px 7px;white-space:nowrap;color:#334155;font-size:${isPortrait ? '9.5px' : '10.5px'};">${escapeHtml(formatDualDateTimeText(f.date, f.date || '—'))}</td>
                  <td style="border:1px solid #cbd5e1;padding:6px 6px;text-align:center;font-weight:800;color:${isIncome ? '#047857' : '#be123c'};">${escapeHtml(f.type)}</td>
                  <td style="border:1px solid #cbd5e1;padding:6px 7px;font-weight:700;color:#0f172a;">${escapeHtml(f.category || '—')}</td>
                  <td style="border:1px solid #cbd5e1;padding:6px 7px;color:#1e293b;">
                    <div>${escapeHtml(f.description || '—')}</div>
                    ${chairTxt ? `<div style="font-size:9px;font-weight:700;color:#1e40af;margin-top:2px;">${escapeHtml(chairTxt)}</div>` : ''}
                  </td>
                  <td style="border:1px solid #cbd5e1;padding:6px 7px;font-size:${isPortrait ? '9.5px' : '10px'};color:#475569;">
                    <div style="font-family:monospace;">${escapeHtml(f.receiptOrRef || '—')}</div>
                    <div style="font-size:9px;font-weight:700;color:${f.auditStatus === 'verified' ? '#047857' : f.auditStatus === 'flagged' ? '#be123c' : '#64748b'};">${escapeHtml(auditTxt)}</div>
                  </td>
                  <td style="border:1px solid #cbd5e1;padding:6px 8px;text-align:right;font-weight:800;font-variant-numeric:tabular-nums;color:#065f46;">${isIncome ? escapeHtml(amt.toLocaleString()) : '—'}</td>
                  <td style="border:1px solid #cbd5e1;padding:6px 8px;text-align:right;font-weight:800;font-variant-numeric:tabular-nums;color:#9f1239;">${!isIncome ? escapeHtml(amt.toLocaleString()) : '—'}</td>
                </tr>`;
              })
              .join('');

      const footerRowsHtml = isLastPage
        ? `
          <tr style="background:#e2e8f0;font-weight:800;">
            <td colspan="6" style="border:1px solid #334155;padding:7px 10px;text-align:right;color:#0f172a;">
              ጠቅላላ ድምር (${records.length} መዝገቦች)
            </td>
            <td style="border:1px solid #334155;padding:7px 8px;text-align:right;font-variant-numeric:tabular-nums;color:#065f46;">+${escapeHtml(totals.totalIncome.toLocaleString())}</td>
            <td style="border:1px solid #334155;padding:7px 8px;text-align:right;font-variant-numeric:tabular-nums;color:#9f1239;">−${escapeHtml(totals.totalExpense.toLocaleString())}</td>
          </tr>
          <tr style="background:#0f172a;color:#ffffff;font-weight:800;">
            <td colspan="6" style="border:1px solid #0f172a;padding:8px 10px;text-align:right;">
              ቀሪ ሂሳብ (ጠቅላላ ገቢ − ጠቅላላ ወጪ)
            </td>
            <td colspan="2" style="border:1px solid #0f172a;padding:8px 10px;text-align:right;font-variant-numeric:tabular-nums;">
              ${escapeHtml(totals.netBalance.toLocaleString())} ብር
            </td>
          </tr>`
        : '';

      const summaryStripHtml = isFirstPage
        ? `
        <div style="display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px;margin-bottom:14px;">
          <div style="border:1px solid #cbd5e1;border-radius:8px;padding:8px 10px;background:#f8fafc;">
            <div style="font-size:10px;font-weight:700;color:#475569;">ጠቅላላ መዝገቦች</div>
            <div style="font-size:14px;font-weight:800;color:#0f172a;margin-top:2px;font-variant-numeric:tabular-nums;">${records.length} <span style="font-size:10px;font-weight:600;color:#475569;">(${totals.incomeCount} ገቢ · ${totals.expenseCount} ወጪ)</span></div>
          </div>
          <div style="border:1px solid #a7f3d0;border-radius:8px;padding:8px 10px;background:#ecfdf5;">
            <div style="font-size:10px;font-weight:700;color:#065f46;">ጠቅላላ ገቢ (ብር)</div>
            <div style="font-size:15px;font-weight:800;color:#047857;margin-top:2px;font-variant-numeric:tabular-nums;">+${escapeHtml(totals.totalIncome.toLocaleString())}</div>
          </div>
          <div style="border:1px solid #fecdd3;border-radius:8px;padding:8px 10px;background:#fff1f2;">
            <div style="font-size:10px;font-weight:700;color:#9f1239;">ጠቅላላ ወጪ (ብር)</div>
            <div style="font-size:15px;font-weight:800;color:#be123c;margin-top:2px;font-variant-numeric:tabular-nums;">−${escapeHtml(totals.totalExpense.toLocaleString())}</div>
          </div>
          <div style="border:1px solid #bfdbfe;border-radius:8px;padding:8px 10px;background:#eff6ff;">
            <div style="font-size:10px;font-weight:700;color:#1e3a8a;">ቀሪ ሂሳብ (ብር)</div>
            <div style="font-size:15px;font-weight:800;color:#1e3a8a;margin-top:2px;font-variant-numeric:tabular-nums;">${escapeHtml(totals.netBalance.toLocaleString())}</div>
          </div>
        </div>`
        : '';

      const signaturesHtml = isLastPage
        ? `
        <div style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:18px;margin-top:22px;padding-top:12px;border-top:1px solid #cbd5e1;font-size:11px;color:#0f172a;">
          <div>
            <div style="font-weight:800;margin-bottom:8px;">ያዘጋጀው</div>
            <div style="margin-bottom:6px;">ስም፦ ______________________</div>
            <div style="margin-bottom:6px;">ፊርማ፦ ____________________</div>
            <div>ቀን፦ _____________________</div>
          </div>
          <div>
            <div style="font-weight:800;margin-bottom:8px;">ሂሳብ ሹም / ኦዲተር</div>
            <div style="margin-bottom:6px;">ስም፦ ______________________</div>
            <div style="margin-bottom:6px;">ፊርማ፦ ____________________</div>
            <div>ቀን፦ _____________________</div>
          </div>
          <div>
            <div style="font-weight:800;margin-bottom:8px;">ያጸደቀው</div>
            <div style="margin-bottom:6px;">ስም፦ ______________________</div>
            <div style="margin-bottom:6px;">ፊርማ፦ ____________________</div>
            <div>ቀን፦ _____________________</div>
          </div>
        </div>`
        : '';

      pageEl.innerHTML = `
        <div style="display:flex;align-items:center;justify-content:space-between;border-bottom:2px solid #0f172a;padding-bottom:10px;margin-bottom:12px;gap:12px;">
          <div style="display:flex;align-items:center;gap:10px;">
            ${
              logoDataUrl
                ? `<img src="${logoDataUrl}" style="width:46px;height:46px;border-radius:10px;border:2px solid #fcd34d;object-fit:cover;flex-shrink:0;" alt="Logo" />`
                : ''
            }
            <div>
              <div style="font-size:11px;font-weight:800;color:#1e3a8a;">የኢትዮጵያ ቃለ ሕይወት ቤተ ክርስቲያን — የብርብር ከተማ አጥቢያ</div>
              <div style="font-size:${isPortrait ? '15px' : '17px'};font-weight:800;color:#0f172a;margin-top:2px;">${escapeHtml(titleText)}</div>
            </div>
          </div>
          <div style="text-align:right;font-size:10px;color:#334155;line-height:1.5;flex-shrink:0;">
            <div><strong>ዘመን፦</strong> ${escapeHtml(academicYear)} ዓ/ም</div>
            <div><strong>ማጣሪያ፦</strong> ${escapeHtml(filterLabel)}${searchQuery.trim() ? ` ("${escapeHtml(searchQuery.trim())}")` : ''}</div>
            <div><strong>ቀን፦</strong> ${escapeHtml(todayText)} · <strong>ገጽ ${pageIdx + 1}/${totalPages}</strong></div>
          </div>
        </div>

        ${summaryStripHtml}

        <table style="width:100%;border-collapse:collapse;font-size:${isPortrait ? '10px' : '11px'};">
          <thead>
            <tr style="background:#f1f5f9;color:#0f172a;font-weight:800;">
              <th style="border:1px solid #334155;padding:7px 4px;text-align:center;width:32px;">ተ.ቁ</th>
              <th style="border:1px solid #334155;padding:7px 6px;text-align:left;width:${isPortrait ? '96px' : '126px'};">ቀንና ሰዓት</th>
              <th style="border:1px solid #334155;padding:7px 5px;text-align:center;width:44px;">ዓይነት</th>
              <th style="border:1px solid #334155;padding:7px 6px;text-align:left;width:${isPortrait ? '96px' : '145px'};">የሂሳብ ምድብ</th>
              <th style="border:1px solid #334155;padding:7px 6px;text-align:left;">ዝርዝር መግለጫ</th>
              <th style="border:1px solid #334155;padding:7px 6px;text-align:left;width:${isPortrait ? '92px' : '130px'};">ደረሰኝ / ኦዲት</th>
              <th style="border:1px solid #334155;padding:7px 6px;text-align:right;width:${isPortrait ? '74px' : '95px'};">ገቢ (ብር)</th>
              <th style="border:1px solid #334155;padding:7px 6px;text-align:right;width:${isPortrait ? '74px' : '95px'};">ወጪ (ብር)</th>
            </tr>
          </thead>
          <tbody>
            ${rowsHtml}
            ${footerRowsHtml}
          </tbody>
        </table>

        ${signaturesHtml}
      `;

      container.appendChild(pageEl);
      return pageEl;
    });

    // Wait for images & layout paint
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
    );

    const [{ toPng }, { jsPDF }] = await Promise.all([
      import('html-to-image'),
      import('jspdf')
    ]);

    const pdf = new jsPDF({
      orientation,
      unit: 'mm',
      format: 'a4',
      compress: true
    });

    const pageWidthMm = pdf.internal.pageSize.getWidth();
    const pageHeightMm = pdf.internal.pageSize.getHeight();
    const marginMm = 7;
    const availW = pageWidthMm - marginMm * 2;
    const availH = pageHeightMm - marginMm * 2;
    const safeFontOpts = getSafeFontCaptureOptions();

    for (let i = 0; i < pageElements.length; i++) {
      const el = pageElements[i];
      const opts = {
        backgroundColor: '#ffffff',
        pixelRatio: 2,
        width: pageWidthPx,
        height: el.scrollHeight,
        cacheBust: true,
        ...safeFontOpts
      };
      let dataUrl: string;
      try {
        dataUrl = await toPng(el, opts);
      } catch {
        dataUrl = await toPng(el, { ...opts, skipFonts: true });
      }

      const img = new Image();
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = (err) => reject(err);
        img.src = dataUrl;
      });

      const scale = Math.min(availW / (img.width || pageWidthPx), availH / (img.height || el.scrollHeight));
      const drawW = (img.width || pageWidthPx) * scale;
      const drawH = (img.height || el.scrollHeight) * scale;
      const x = (pageWidthMm - drawW) / 2;
      const y = marginMm;

      if (i > 0) pdf.addPage();
      pdf.addImage(dataUrl, 'PNG', x, y, drawW, drawH, undefined, 'FAST');
    }

    const orientationLabel = isPortrait ? 'ፖርትሬት' : 'ላንድስኬፕ';
    const safeUnit = sanitizeFileName(unitName);
    pdf.save(`${safeUnit}_የገቢና_ወጪ_መዝገብ_${academicYear}_${orientationLabel}.pdf`);
  } finally {
    if (container.parentNode) {
      container.parentNode.removeChild(container);
    }
  }
}
