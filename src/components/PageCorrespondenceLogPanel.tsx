import React, { useMemo, useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Building2,
  CalendarClock,
  CheckCircle2,
  Clock,
  Download,
  Edit2,
  Eye,
  FileSpreadsheet,
  FileText,
  Lock,
  Mail,
  Paperclip,
  PenTool,
  Plus,
  Printer,
  RefreshCw,
  ScanLine,
  Search,
  Send,
  ShieldCheck,
  Trash2,
  Unlock,
  Upload,
  X
} from 'lucide-react';
import {
  LetterRecipientCategory,
  OfficialSignatureRoleKey,
  OrgUnitId,
  PageCorrespondenceLetterRecord,
  PageLetterSignatureRecord,
  SignatureActorControl
} from '../types';
import { useLanguage } from '../context/LanguageContext';
import { DualDateBadge, DualDateInput } from './DualDate';
import { formatDualDateText, getTodayIsoDate } from '../utils/ethiopianDate';
import { matchesAmharicSearch } from '../utils/amharicSearchAndChapel';
import { generateUniqueId } from '../utils/idGenerator';
import {
  deleteAttachmentFile,
  loadAttachmentDataUrl,
  saveAttachmentFile
} from '../services/attachmentStorage';
import {
  addDaysIsoDate,
  addHoursIsoTimestamp,
  evaluateSignatureActorAuthority,
  isIsoDateOrTimestampExpired,
  OFFICIAL_SIGNATURE_ROLE_META,
  SignatureActorIdentity
} from '../utils/signaturePermissions';
import { SignaturePadModal } from './SignaturePadModal';
import {
  buildLetterRecipientGroups,
  isActorExecutiveOrAdmin,
  isActorSpiritualCouncilAdminOrLead,
  isPageScopeUnderSpiritualCouncil,
  resolveUnitIdFromPageScopeKey
} from '../utils/letterRecipients';

const LETTER_CATEGORIES = [
  'መደበኛ ደብዳቤ',
  'መንፈሳዊ / አገልግሎት',
  'አስተዳደርና ፋይናንስ',
  'ድጋፍ / ምስክርነት',
  'ስብሰባ / ጥሪ',
  'ሪፖርት',
  'ውጫዊ / መንግሥታዊ',
  'ሌላ'
];

const DELIVERY_CHANNELS = [
  'በእጅ / በመዝገብ',
  'በቴሌግራም / ኦንላይን',
  'በኢሜይል',
  'በፖስታ',
  'በስካን / ፋክስ'
];

interface PageCorrespondenceLogPanelProps {
  pageScopeKey: string;
  pageLabelAm: string;
  pageLabelEn: string;
  currentYear: string;
  records: PageCorrespondenceLetterRecord[];
  allPageLogs?: { [pageKey: string]: PageCorrespondenceLetterRecord[] };
  pageLabelsMap?: Record<string, string>;
  chapelsList?: string[];
  defaultHandledBy?: string;
  currentActor: SignatureActorIdentity;
  actorControls: { [scopeKey: string]: SignatureActorControl };
  onSaveRecords: (next: PageCorrespondenceLetterRecord[], targetPageKey?: string) => void;
  onSaveActorControl: (scopeKey: string, next: SignatureActorControl) => void;
}

const suggestNextRefNo = (
  records: PageCorrespondenceLetterRecord[],
  direction: 'outgoing' | 'incoming',
  year: string
): string => {
  const prefix = direction === 'outgoing' ? 'ወጪ' : 'ገቢ';
  const sameDir = records.filter((r) => r.direction === direction);
  let maxSeq = sameDir.length;
  sameDir.forEach((r) => {
    const m = String(r.refNo || '').match(/(\d+)\s*$/);
    if (m) {
      const n = parseInt(m[1], 10);
      if (Number.isFinite(n) && n > maxSeq) maxSeq = n;
    }
  });
  return `${prefix}-${year}-${String(maxSeq + 1).padStart(3, '0')}`;
};

export const PageCorrespondenceLogPanel: React.FC<PageCorrespondenceLogPanelProps> = ({
  pageScopeKey,
  pageLabelAm,
  pageLabelEn,
  currentYear,
  records,
  allPageLogs,
  pageLabelsMap,
  chapelsList,
  defaultHandledBy = '',
  currentActor,
  actorControls,
  onSaveRecords,
  onSaveActorControl
}) => {
  const { t } = useLanguage();

  const currentUnitId = useMemo(
    () => resolveUnitIdFromPageScopeKey(pageScopeKey),
    [pageScopeKey]
  );
  const isSpiritualSubordinatePage = useMemo(
    () => !currentActor.isAdmin && isPageScopeUnderSpiritualCouncil(pageScopeKey),
    [currentActor.isAdmin, pageScopeKey]
  );
  const canForwardToExecutive = useMemo(
    () =>
      isActorSpiritualCouncilAdminOrLead(
        pageScopeKey,
        currentActor.isAdmin,
        currentUnitId
      ),
    [pageScopeKey, currentActor.isAdmin, currentUnitId]
  );
  const isExecutiveOrAdminPage = useMemo(
    () =>
      isActorExecutiveOrAdmin(currentActor.isAdmin, currentUnitId) ||
      pageScopeKey === 'unit:elders_council' ||
      pageScopeKey === 'unit:general_assembly' ||
      pageScopeKey === 'unit:office',
    [currentActor.isAdmin, currentUnitId, pageScopeKey]
  );

  const [viewScope, setViewScope] = useState<
    'page' | 'spiritual_inbox' | 'executive_inbox' | 'all_pages'
  >('page');
  const [directionFilter, setDirectionFilter] = useState<'all' | 'outgoing' | 'incoming'>('all');
  const [originFilter, setOriginFilter] = useState<'all' | 'internal' | 'external'>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'open' | 'routed' | 'filed'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);

  // Add/Edit Modal State
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editingHomePageKey, setEditingHomePageKey] = useState<string | null>(null);
  const [direction, setDirection] = useState<'outgoing' | 'incoming'>('outgoing');
  const [letterOrigin, setLetterOrigin] = useState<'internal' | 'external'>('internal');
  const [refNo, setRefNo] = useState('');
  const [date, setDate] = useState(() => getTodayIsoDate());
  const [senderOrRecipient, setSenderOrRecipient] = useState('');
  const [selectedRecipientPreset, setSelectedRecipientPreset] = useState('');
  const [recipientCategory, setRecipientCategory] = useState<LetterRecipientCategory>('subordinate');
  const [targetUnitId, setTargetUnitId] = useState<OrgUnitId | 'all' | ''>('');
  const [subject, setSubject] = useState('');
  const [letterBody, setLetterBody] = useState('');
  const [showComposePreview, setShowComposePreview] = useState(false);
  const [category, setCategory] = useState(LETTER_CATEGORIES[0]);
  const [deliveryChannel, setDeliveryChannel] = useState(DELIVERY_CHANNELS[0]);
  const [handledBy, setHandledBy] = useState(defaultHandledBy);
  const [status, setStatus] = useState<'open' | 'routed' | 'filed'>('filed');
  const [notes, setNotes] = useState('');
  const [attachmentName, setAttachmentName] = useState('');
  const [attachmentStorageKey, setAttachmentStorageKey] = useState('');
  const [pendingAttachmentDataUrl, setPendingAttachmentDataUrl] = useState<string>('');
  const [scanMimeType, setScanMimeType] = useState<string>('');
  const [formError, setFormError] = useState('');
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const quickScanInputRef = useRef<HTMLInputElement | null>(null);
  const [quickScanTargetLetter, setQuickScanTargetLetter] =
    useState<PageCorrespondenceLetterRecord | null>(null);

  // Full Internal Letter Viewer & Quick Editor Modal
  const [viewingLetter, setViewingLetter] = useState<PageCorrespondenceLetterRecord | null>(null);
  const [viewingLetterAttachmentUrl, setViewingLetterAttachmentUrl] = useState<string>('');
  const [isInlineEditingInViewer, setIsInlineEditingInViewer] = useState(false);
  const [viewerDraftSubject, setViewerDraftSubject] = useState('');
  const [viewerDraftRecipient, setViewerDraftRecipient] = useState('');
  const [viewerDraftBody, setViewerDraftBody] = useState('');
  const [viewerDraftNotes, setViewerDraftNotes] = useState('');

  // Attachment Preview Modal State
  const [previewFile, setPreviewFile] = useState<{
    name: string;
    dataUrl: string;
  } | null>(null);
  const [previewLoadingId, setPreviewLoadingId] = useState<number | null>(null);
  const [inlineNotice, setInlineNotice] = useState('');

  // Per-letter signature modal state
  const [signingLetterContext, setSigningLetterContext] = useState<{
    letter: PageCorrespondenceLetterRecord;
    editingSig?: PageLetterSignatureRecord;
    adminRoleKey?: OfficialSignatureRoleKey | 'custom';
    customRoleLabel?: string;
  } | null>(null);

  // Admin role-picker modal before signing on a letter as Admin
  const [adminAddSigLetter, setAdminAddSigLetter] = useState<PageCorrespondenceLetterRecord | null>(null);
  const [adminPickedRoleKey, setAdminPickedRoleKey] = useState<OfficialSignatureRoleKey | 'custom'>(
    'chairperson'
  );
  const [adminCustomRoleLabel, setAdminCustomRoleLabel] = useState('');

  // Non-admin inline edit permission request state
  const [requestEditLetterId, setRequestEditLetterId] = useState<number | null>(null);
  const [requestEditReason, setRequestEditReason] = useState('');

  // Admin inline signature delete confirm
  const [confirmDeleteSigKey, setConfirmDeleteSigKey] = useState<string | null>(null);

  // Admin Full Renew state for a specific letter signature
  const [renewLetterSigTarget, setRenewLetterSigTarget] = useState<{
    letter: PageCorrespondenceLetterRecord;
    sig: PageLetterSignatureRecord;
  } | null>(null);
  const [renewSigHolderName, setRenewSigHolderName] = useState('');
  const [renewSigEndDate, setRenewSigEndDate] = useState(() => addDaysIsoDate(365));
  const [renewSigNote, setRenewSigNote] = useState('');
  const [renewSigClearDrawing, setRenewSigClearDrawing] = useState(false);

  const flashNotice = (msg: string) => {
    setInlineNotice(msg);
    window.setTimeout(() => setInlineNotice(''), 4500);
  };

  const allPagesList = useMemo<PageCorrespondenceLetterRecord[]>(() => {
    if (!allPageLogs) {
      return [...records].sort((a, b) => (b.date || '').localeCompare(a.date || '') || b.id - a.id);
    }
    const list: PageCorrespondenceLetterRecord[] = [];
    Object.values(allPageLogs).forEach((arr) => {
      if (Array.isArray(arr)) list.push(...arr);
    });
    return list.sort((a, b) => (b.date || '').localeCompare(a.date || '') || b.id - a.id);
  }, [allPageLogs, records]);

  const spiritualInboxList = useMemo(() => {
    return allPagesList.filter(
      (r) =>
        r.routedToUnitId === 'spiritual_council' ||
        r.targetUnitId === 'spiritual_council' ||
        r.routingStage === 'submitted_to_spiritual' ||
        r.routingStage === 'spiritual_reviewed'
    );
  }, [allPagesList]);

  const executiveInboxList = useMemo(() => {
    return allPagesList.filter(
      (r) =>
        r.routingStage === 'forwarded_to_executive' ||
        r.routingStage === 'executive_reviewed' ||
        r.routedToUnitId === 'elders_council'
    );
  }, [allPagesList]);

  const activeSourceList = useMemo(() => {
    if (viewScope === 'all_pages') return allPagesList;
    if (viewScope === 'spiritual_inbox') return spiritualInboxList;
    if (viewScope === 'executive_inbox') return executiveInboxList;
    return [...records].sort((a, b) => (b.date || '').localeCompare(a.date || '') || b.id - a.id);
  }, [allPagesList, executiveInboxList, records, spiritualInboxList, viewScope]);

  const stats = useMemo(() => {
    const total = activeSourceList.length;
    const outgoing = activeSourceList.filter((r) => r.direction === 'outgoing').length;
    const incoming = activeSourceList.filter((r) => r.direction === 'incoming').length;
    const externalScans = activeSourceList.filter(
      (r) => r.letterOrigin === 'external' || (r.direction === 'incoming' && Boolean(r.attachmentStorageKey))
    ).length;
    const open = activeSourceList.filter((r) => r.status === 'open').length;
    return { total, outgoing, incoming, externalScans, open };
  }, [activeSourceList]);

  const filteredList = useMemo(() => {
    return activeSourceList.filter((rec) => {
      if (directionFilter !== 'all' && rec.direction !== directionFilter) return false;
      if (originFilter === 'external' && rec.letterOrigin !== 'external') return false;
      if (originFilter === 'internal' && rec.letterOrigin === 'external') return false;
      if (statusFilter !== 'all' && rec.status !== statusFilter) return false;
      if (searchQuery.trim()) {
        return matchesAmharicSearch(
          searchQuery,
          rec.refNo,
          rec.senderOrRecipient,
          rec.subject,
          rec.letterBody,
          rec.category,
          rec.handledBy,
          rec.deliveryChannel,
          rec.notes,
          pageLabelsMap?.[rec.pageScopeKey] || rec.pageScopeKey
        );
      }
      return true;
    });
  }, [
    activeSourceList,
    directionFilter,
    originFilter,
    statusFilter,
    searchQuery,
    pageLabelsMap
  ]);

  const recipientGroups = useMemo(
    () =>
      buildLetterRecipientGroups({
        pageScopeKey,
        isAdmin: currentActor.isAdmin,
        chapels: chapelsList,
        internalOnly: letterOrigin === 'internal'
      }),
    [chapelsList, currentActor.isAdmin, letterOrigin, pageScopeKey]
  );

  // Helper to update a single letter's signatures cleanly on its home page array
  const updateLetterSignatures = (
    letter: PageCorrespondenceLetterRecord,
    updater: (prevSigs: PageLetterSignatureRecord[]) => PageLetterSignatureRecord[]
  ) => {
    const targetPageKey = letter.pageScopeKey || pageScopeKey;
    const targetList =
      targetPageKey === pageScopeKey ? records : allPageLogs?.[targetPageKey] || [];
    const nowIso = new Date().toISOString();
    const nextList = targetList.map((item) =>
      item.id === letter.id
        ? {
            ...item,
            letterSignatures: updater(item.letterSignatures || []),
            updatedAt: nowIso
          }
        : item
    );
    onSaveRecords(nextList, targetPageKey);
  };

  const openCreateModal = (
    initialDirection: 'outgoing' | 'incoming',
    initialOrigin: 'internal' | 'external' = 'internal'
  ) => {
    setEditingId(null);
    setEditingHomePageKey(null);
    setDirection(initialDirection);
    setLetterOrigin(initialOrigin);
    setRefNo(suggestNextRefNo(records, initialDirection, currentYear));
    setDate(getTodayIsoDate());

    const forceSpiritualTarget =
      isSpiritualSubordinatePage && initialDirection === 'outgoing' && initialOrigin === 'internal';
    setSenderOrRecipient(
      forceSpiritualTarget ? 'ለመንፈሳዊ ዘርፍ ጉባኤ (Spiritual Council)' : ''
    );
    setSelectedRecipientPreset(forceSpiritualTarget ? 'unit_spiritual_council' : '');
    setRecipientCategory(
      initialOrigin === 'external'
        ? 'organization'
        : forceSpiritualTarget
        ? 'subordinate'
        : 'subordinate'
    );
    setTargetUnitId(forceSpiritualTarget ? 'spiritual_council' : '');
    setSubject('');
    setLetterBody('');
    setShowComposePreview(false);
    setCategory(
      initialOrigin === 'external' ? 'ውጫዊ / መንግሥታዊ' : LETTER_CATEGORIES[0]
    );
    setDeliveryChannel(
      initialOrigin === 'external' ? 'በስካን / ፋክስ' : DELIVERY_CHANNELS[0]
    );
    setHandledBy(defaultHandledBy);
    setStatus(forceSpiritualTarget ? 'routed' : 'filed');
    setNotes('');
    setAttachmentName('');
    setAttachmentStorageKey('');
    setPendingAttachmentDataUrl('');
    setScanMimeType('');
    setFormError('');
    setIsFormOpen(true);
  };

  const openEditModal = (rec: PageCorrespondenceLetterRecord) => {
    setEditingId(rec.id);
    setEditingHomePageKey(rec.pageScopeKey || pageScopeKey);
    setDirection(rec.direction);
    setLetterOrigin(rec.letterOrigin || 'internal');
    setRefNo(rec.refNo);
    setDate(rec.date || getTodayIsoDate());
    setSenderOrRecipient(rec.senderOrRecipient);
    setSelectedRecipientPreset('');
    setRecipientCategory(rec.recipientCategory || 'subordinate');
    setTargetUnitId(rec.targetUnitId || '');
    setSubject(rec.subject);
    setLetterBody(rec.letterBody || '');
    setShowComposePreview(false);
    setCategory(rec.category || LETTER_CATEGORIES[0]);
    setDeliveryChannel(rec.deliveryChannel || DELIVERY_CHANNELS[0]);
    setHandledBy(rec.handledBy || '');
    setStatus(rec.status);
    setNotes(rec.notes || '');
    setAttachmentName(rec.attachmentName || '');
    setAttachmentStorageKey(rec.attachmentStorageKey || '');
    setPendingAttachmentDataUrl('');
    setScanMimeType(rec.scanMimeType || '');
    setFormError('');
    if (rec.attachmentStorageKey) {
      void loadAttachmentDataUrl(rec.attachmentStorageKey).then((url) => {
        if (url) setPendingAttachmentDataUrl(url);
      });
    }
    setIsFormOpen(true);
  };

  const handleOpenFullLetterViewer = async (rec: PageCorrespondenceLetterRecord) => {
    setViewingLetter(rec);
    setIsInlineEditingInViewer(false);
    setViewerDraftSubject(rec.subject);
    setViewerDraftRecipient(rec.senderOrRecipient);
    setViewerDraftBody(rec.letterBody || rec.notes || '');
    setViewerDraftNotes(rec.notes || '');
    setViewingLetterAttachmentUrl('');
    if (rec.attachmentStorageKey) {
      const url = await loadAttachmentDataUrl(rec.attachmentStorageKey);
      if (url) setViewingLetterAttachmentUrl(url);
    }
  };

  const handleSaveViewerInlineEdit = () => {
    if (!viewingLetter) return;
    const homeKey = viewingLetter.pageScopeKey || pageScopeKey;
    const homeList = homeKey === pageScopeKey ? records : allPageLogs?.[homeKey] || [];
    const nowIso = new Date().toISOString();
    const updatedRecord: PageCorrespondenceLetterRecord = {
      ...viewingLetter,
      subject: viewerDraftSubject.trim() || viewingLetter.subject,
      senderOrRecipient: viewerDraftRecipient.trim() || viewingLetter.senderOrRecipient,
      letterBody: viewerDraftBody,
      notes: viewerDraftNotes.trim() || undefined,
      updatedAt: nowIso
    };
    const nextList = homeList.map((r) => (r.id === viewingLetter.id ? updatedRecord : r));
    onSaveRecords(nextList, homeKey);
    setViewingLetter(updatedRecord);
    setIsInlineEditingInViewer(false);
    flashNotice(t('የውስጥ ደብዳቤው ማስተካከያ ተቀምጧል።', 'Internal letter changes saved.'));
  };

  const handleForwardLetterToExecutive = (rec: PageCorrespondenceLetterRecord) => {
    if (!canForwardToExecutive) return;
    const homeKey = rec.pageScopeKey || pageScopeKey;
    const homeList = homeKey === pageScopeKey ? records : allPageLogs?.[homeKey] || [];
    const nowIso = new Date().toISOString();
    const updatedRecord: PageCorrespondenceLetterRecord = {
      ...rec,
      status: 'routed',
      routingStage: 'forwarded_to_executive',
      routedToUnitId: 'elders_council',
      forwardedToExecutiveBy: currentActor.labelAm,
      forwardedToExecutiveAt: nowIso,
      updatedAt: nowIso
    };
    onSaveRecords(
      homeList.map((r) => (r.id === rec.id ? updatedRecord : r)),
      homeKey
    );
    if (viewingLetter?.id === rec.id) {
      setViewingLetter(updatedRecord);
    }
    flashNotice(
      t(
        `ደብዳቤ "${rec.refNo}" በመንፈሳዊ ዘርፍ ተገምግሞ ወደ ስራ አስፈጻሚ ጉባኤ ተላልፏል።`,
        `Letter "${rec.refNo}" forwarded to Executive Council by Spiritual Council.`
      )
    );
  };

  const handleQuickScanPicked = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    const target = quickScanTargetLetter;
    e.target.value = '';
    setQuickScanTargetLetter(null);
    if (!file || !target) return;
    if (file.size > 12 * 1024 * 1024) {
      flashNotice(t('የፋይሉ መጠን ከ12MB መብለጥ የለበትም።', 'File size must not exceed 12MB.'));
      return;
    }
    const reader = new FileReader();
    reader.onload = async (ev) => {
      const result = ev.target?.result;
      if (typeof result !== 'string') return;
      const storageKey =
        target.attachmentStorageKey ||
        `scan_${(target.pageScopeKey || pageScopeKey).replace(/[^a-zA-Z0-9_-]/g, '_')}_${Date.now()}_${Math.random()
          .toString(36)
          .slice(2, 6)}`;
      await saveAttachmentFile(storageKey, file.name, result);
      const homeKey = target.pageScopeKey || pageScopeKey;
      const homeList = homeKey === pageScopeKey ? records : allPageLogs?.[homeKey] || [];
      const nowIso = new Date().toISOString();
      onSaveRecords(
        homeList.map((r) =>
          r.id === target.id
            ? {
                ...r,
                attachmentName: file.name,
                attachmentStorageKey: storageKey,
                scanMimeType: file.type || undefined,
                letterOrigin: r.direction === 'incoming' ? 'external' : r.letterOrigin,
                updatedAt: nowIso
              }
            : r
        ),
        homeKey
      );
      flashNotice(
        t(`ስካን የተደረገ ፋይል "${file.name}" በደብዳቤው ላይ ተቀምጧል።`, `Scanned file "${file.name}" saved.`)
      );
    };
    reader.readAsDataURL(file);
  };

  const handleAttachmentPicked = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 12 * 1024 * 1024) {
      setFormError(t('የፋይሉ መጠን ከ12MB መብለጥ የለበትም።', 'File size must not exceed 12MB.'));
      e.target.value = '';
      return;
    }
    const reader = new FileReader();
    reader.onload = (ev) => {
      const result = ev.target?.result;
      if (typeof result === 'string') {
        setPendingAttachmentDataUrl(result);
        setAttachmentName(file.name);
        setScanMimeType(file.type || '');
        if (!attachmentStorageKey) {
          setAttachmentStorageKey(
            `letter_${pageScopeKey.replace(/[^a-zA-Z0-9_-]/g, '_')}_${Date.now()}_${Math.random()
              .toString(36)
              .slice(2, 6)}`
          );
        }
        setFormError('');
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleSaveLetter = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanRef = refNo.trim() || suggestNextRefNo(records, direction, currentYear);

    // Enforce Spiritual Council rule on save
    const enforceSpiritualLock =
      isSpiritualSubordinatePage && direction === 'outgoing' && letterOrigin === 'internal';
    const cleanParty = enforceSpiritualLock
      ? 'ለመንፈሳዊ ዘርፍ ጉባኤ (Spiritual Council)'
      : senderOrRecipient.trim();
    const resolvedTargetUnitId = enforceSpiritualLock
      ? 'spiritual_council'
      : targetUnitId || undefined;

    const cleanSubject = subject.trim();

    if (!cleanParty || !cleanSubject) {
      setFormError(
        t(
          'እባክዎ የተላከለት/የላከው አካል እና የደብዳቤውን ርዕስ ያስገቡ።',
          'Please enter the party name and letter subject.'
        )
      );
      return;
    }

    let finalStorageKey = attachmentStorageKey;
    if (pendingAttachmentDataUrl) {
      if (!finalStorageKey) {
        finalStorageKey = `letter_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      }
      await saveAttachmentFile(
        finalStorageKey,
        attachmentName || 'letter_file',
        pendingAttachmentDataUrl
      );
    }

    const nowIso = new Date().toISOString();
    const computedRoutingStage: PageCorrespondenceLetterRecord['routingStage'] = enforceSpiritualLock
      ? 'submitted_to_spiritual'
      : resolvedTargetUnitId === 'spiritual_council' && direction === 'outgoing' && letterOrigin === 'internal'
      ? 'submitted_to_spiritual'
      : undefined;

    if (editingId !== null) {
      const homeKey = editingHomePageKey || pageScopeKey;
      const homeList = homeKey === pageScopeKey ? records : allPageLogs?.[homeKey] || [];
      const next = homeList.map((r) =>
        r.id === editingId
          ? {
              ...r,
              direction,
              letterOrigin,
              refNo: cleanRef,
              date: date || getTodayIsoDate(),
              senderOrRecipient: cleanParty,
              recipientCategory,
              targetUnitId: resolvedTargetUnitId,
              subject: cleanSubject,
              letterBody: letterBody.trim() || undefined,
              category: category || undefined,
              deliveryChannel: deliveryChannel || undefined,
              handledBy: handledBy.trim() || undefined,
              status: enforceSpiritualLock ? 'routed' : status,
              notes: notes.trim() || undefined,
              attachmentName: attachmentName || undefined,
              attachmentStorageKey: attachmentName ? finalStorageKey || undefined : undefined,
              scanMimeType: scanMimeType || undefined,
              routedToUnitId:
                enforceSpiritualLock
                  ? ('spiritual_council' as OrgUnitId)
                  : r.routedToUnitId,
              routingStage: r.routingStage || computedRoutingStage,
              routedToSpiritualAt:
                enforceSpiritualLock && !r.routedToSpiritualAt
                  ? nowIso
                  : r.routedToSpiritualAt,
              updatedAt: nowIso
            }
          : r
      );
      onSaveRecords(next, homeKey);
    } else {
      const created: PageCorrespondenceLetterRecord = {
        id: generateUniqueId(),
        pageScopeKey,
        year: currentYear,
        direction,
        letterOrigin,
        refNo: cleanRef,
        date: date || getTodayIsoDate(),
        senderOrRecipient: cleanParty,
        recipientCategory,
        targetUnitId: resolvedTargetUnitId,
        subject: cleanSubject,
        letterBody: letterBody.trim() || undefined,
        category: category || undefined,
        deliveryChannel: deliveryChannel || undefined,
        handledBy: handledBy.trim() || undefined,
        status: enforceSpiritualLock ? 'routed' : status,
        notes: notes.trim() || undefined,
        attachmentName: attachmentName || undefined,
        attachmentStorageKey: attachmentName ? finalStorageKey || undefined : undefined,
        scanMimeType: scanMimeType || undefined,
        routedFromPageKey: pageScopeKey,
        routedFromUnitId: currentUnitId || undefined,
        routedToUnitId: enforceSpiritualLock
          ? 'spiritual_council'
          : resolvedTargetUnitId && resolvedTargetUnitId !== 'all'
          ? resolvedTargetUnitId
          : undefined,
        routingStage: computedRoutingStage || 'local',
        routedToSpiritualAt: enforceSpiritualLock ? nowIso : undefined,
        letterSignatures: [],
        createdAt: nowIso,
        updatedAt: nowIso
      };
      onSaveRecords([created, ...records]);
    }

    setIsFormOpen(false);
    flashNotice(
      enforceSpiritualLock
        ? t(
            'የውስጥ ደብዳቤው ተመዝግቦ ለመንፈሳዊ ዘርፍ ጉባኤ ቀርቧል። (ወደ ስራ አስፈጻሚ የሚያስተላልፈው መንፈሳዊ ዘርፍ ብቻ ነው።)',
            'Internal letter submitted to Spiritual Council.'
          )
        : letterOrigin === 'external' && direction === 'incoming'
        ? t('ከውጭ ገቢ የሆነው ደብዳቤ ከነስካኑ ተቀምጧል።', 'External incoming scanned letter saved.')
        : direction === 'outgoing'
        ? t('ወጪ ደብዳቤው በመዝገቡ ውስጥ ተመዝግቧል።', 'Outgoing letter saved to registry.')
        : t('ገቢ ደብዳቤው በመዝገቡ ውስጥ ተመዝግቧል።', 'Incoming letter saved to registry.')
    );
  };

  const handleDeleteLetter = (rec: PageCorrespondenceLetterRecord) => {
    if (rec.attachmentStorageKey) {
      void deleteAttachmentFile(rec.attachmentStorageKey);
    }
    onSaveRecords(records.filter((r) => r.id !== rec.id));
    setConfirmDeleteId(null);
  };

  const handleOpenAttachment = async (rec: PageCorrespondenceLetterRecord) => {
    if (!rec.attachmentStorageKey) return;
    setPreviewLoadingId(rec.id);
    try {
      const dataUrl = await loadAttachmentDataUrl(rec.attachmentStorageKey);
      if (dataUrl) {
        setPreviewFile({
          name: rec.attachmentName || 'letter_attachment',
          dataUrl
        });
      } else {
        flashNotice(t('ፋይሉ በአሁኑ መሣሪያ ላይ አልተገኘም።', 'Attachment file could not be loaded.'));
      }
    } finally {
      setPreviewLoadingId(null);
    }
  };

  const handleExportExcel = () => {
    const rows = filteredList.map((r, idx) => {
      const base: Record<string, string | number> = {
        '#': idx + 1,
        'ዓይነት (ወጪ/ገቢ)': r.direction === 'outgoing' ? 'ወጪ (Outgoing)' : 'ገቢ (Incoming)',
        'የደብዳቤ ቁጥር': r.refNo,
        'ቀን (ኢትዮጵያ & ግርጎሪያን)': formatDualDateText(r.date) || r.date,
        'የላከው / የተላከለት አካል': r.senderOrRecipient,
        'የደብዳቤው ርዕስ / ጉዳይ': r.subject,
        'ምድብ': r.category || '',
        'መላኪያ / መቀበያ': r.deliveryChannel || '',
        'ያስተናገደው': r.handledBy || '',
        'ሁኔታ': r.status === 'open' ? 'ክፍት' : r.status === 'routed' ? 'ተላልፏል' : 'ተመዝግቧል',
        'ገጽ / ክፍል': pageLabelsMap?.[r.pageScopeKey] || pageLabelAm,
        'ማስታወሻ': r.notes || ''
      };
      if (currentActor.isAdmin) {
        base['ፊርማዎች (አዲሚን)'] = (r.letterSignatures || [])
          .map((s) => `${s.signerUnitOrRoleLabel}: ${s.signerName} (${s.signedAt})`)
          .join(' | ');
      } else {
        const ownSig = (r.letterSignatures || []).find(
          (s) => s.signerScopeKey === currentActor.scopeKey
        );
        base['የራሴ ፊርማ'] = ownSig ? `${ownSig.signerName} (${ownSig.signedAt})` : '';
      }
      return base;
    });

    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Letters_Registry');
    const safeName = pageLabelAm.replace(/[^\w\u1200-\u137F]+/g, '_');
    XLSX.writeFile(wb, `የደብዳቤ_ወጪ_እና_ገቢ_መዝገብ_${safeName}_${currentYear}.xlsx`);
  };

  const getStatusLabel = (st: PageCorrespondenceLetterRecord['status']) => {
    if (st === 'open') return t('ክፍት', 'Open');
    if (st === 'routed') return t('ተላልፏል', 'Routed');
    return t('ተመዝግቧል', 'Filed');
  };

  // Handle saving signature on a letter (both Admin & Non-Admin)
  const handleSaveLetterSignatureFromModal = (payload: {
    signerName: string;
    signedAt: string;
    note?: string;
    signatureDataUrl?: string;
  }) => {
    if (!signingLetterContext) return;
    const { letter, editingSig, adminRoleKey, customRoleLabel } = signingLetterContext;
    const nowIso = new Date().toISOString();
    const signaturePng = payload.signatureDataUrl || editingSig?.signatureDataUrl || '';
    if (!signaturePng) return;

    if (editingSig) {
      updateLetterSignatures(letter, (prev) =>
        prev.map((s) =>
          s.id === editingSig.id
            ? {
                ...s,
                signerName: payload.signerName,
                signatureDataUrl: signaturePng,
                signedAt: payload.signedAt,
                note: payload.note,
                // Re-lock after edit unless Admin is editing directly (still stays locked to non-admins)
                isLocked: true,
                editAllowedByAdmin: false,
                permissionExpiresAt: undefined,
                editRequestedAt: undefined,
                editRequestNote: undefined,
                updatedAt: nowIso
              }
            : s
        )
      );
      flashNotice(
        t(
          `በደብዳቤ ${letter.refNo} ላይ ፊርማው ተስተካክሎ ተቀምጧል።`,
          `Signature updated on letter ${letter.refNo}.`
        )
      );
    } else {
      let roleKey: OfficialSignatureRoleKey | undefined = currentActor.roleKey;
      let scopeKey = currentActor.scopeKey;
      let roleLabel = currentActor.labelAm;

      if (currentActor.isAdmin && adminRoleKey) {
        if (adminRoleKey === 'custom') {
          roleKey = undefined;
          roleLabel = customRoleLabel?.trim() || t('አዲሚን / ልዩ ፈራሚ', 'Admin / Special Signatory');
          scopeKey = `admin_custom:${roleLabel}`;
        } else {
          roleKey = adminRoleKey;
          const meta = OFFICIAL_SIGNATURE_ROLE_META.find((m) => m.key === adminRoleKey);
          roleLabel = meta?.labelAm || adminRoleKey;
          scopeKey = `role:${adminRoleKey}`;
        }
      }

      const actorCtrl = actorControls[scopeKey];
      const newSig: PageLetterSignatureRecord = {
        id: generateUniqueId(),
        roleKey,
        signerScopeKey: scopeKey,
        signerUnitOrRoleLabel: roleLabel,
        signerName: payload.signerName,
        signatureDataUrl: signaturePng,
        signedAt: payload.signedAt,
        note: payload.note,
        isLocked: true,
        editAllowedByAdmin: false,
        termStartDate: actorCtrl?.termStartDate,
        termEndDate: actorCtrl?.termEndDate,
        renewalCount: actorCtrl?.renewalCount || 0,
        updatedAt: nowIso
      };

      updateLetterSignatures(letter, (prev) => [...prev, newSig]);
      flashNotice(
        t(
          `በደብዳቤ ${letter.refNo} ላይ ፊርማው በተሳካ ሁኔታ ገብቷል።`,
          `Signature saved onto letter ${letter.refNo}.`
        )
      );
    }
    setSigningLetterContext(null);
  };

  // Non-admin sends an edit request for their own locked signature on a letter
  const handleSendLetterSigEditRequest = (
    letter: PageCorrespondenceLetterRecord,
    sig: PageLetterSignatureRecord
  ) => {
    const nowIso = new Date().toISOString();
    const cleanReason = requestEditReason.trim();
    updateLetterSignatures(letter, (prev) =>
      prev.map((s) =>
        s.id === sig.id
          ? {
              ...s,
              editRequestedAt: nowIso,
              editRequestNote: cleanReason || undefined,
              updatedAt: nowIso
            }
          : s
      )
    );

    const existingCtrl = actorControls[currentActor.scopeKey];
    onSaveActorControl(currentActor.scopeKey, {
      scopeKey: currentActor.scopeKey,
      actorLabel: currentActor.labelAm,
      roleKey: currentActor.roleKey,
      holderName: sig.signerName || existingCtrl?.holderName,
      termStartDate: existingCtrl?.termStartDate,
      termEndDate: existingCtrl?.termEndDate,
      termStatus: existingCtrl?.termStatus || 'active',
      canEditExistingSignature: existingCtrl?.canEditExistingSignature ?? false,
      editPermissionExpiresAt: existingCtrl?.editPermissionExpiresAt,
      editRequestedAt: nowIso,
      editRequestNote:
        cleanReason || t(`በደብዳቤ ${letter.refNo} ላይ የማስተካከያ ጥያቄ`, `Edit request on ${letter.refNo}`),
      renewalCount: existingCtrl?.renewalCount || 0,
      renewalHistory: existingCtrl?.renewalHistory || [],
      updatedAt: nowIso
    });

    setRequestEditLetterId(null);
    setRequestEditReason('');
    flashNotice(
      t(
        'የማስተካከያ ፈቃድ ጥያቄዎ ለዋና አዲሚን ተልኳል። አዲሚኑ ሲፈቅድ ብቻ ማስተካከል ይችላሉ።',
        'Edit permission request sent to Super Admin.'
      )
    );
  };

  const handleConfirmLetterSigFullRenewal = (e: React.FormEvent) => {
    e.preventDefault();
    if (!renewLetterSigTarget) return;
    const { letter, sig } = renewLetterSigTarget;
    const nowIso = new Date().toISOString();
    const nextRenewalCount = (sig.renewalCount || 0) + 1;

    const histEntry = {
      previousSignerName: sig.signerName,
      previousSignedAt: sig.signedAt,
      previousTermEndDate: sig.termEndDate,
      renewedAt: nowIso,
      renewedBy: 'ዋና አዲሚን (Super Admin)',
      note: renewSigNote.trim() || t('በአዲሚን ሙሉ በሙሉ ታድሷል', 'Renewed by Super Admin')
    };

    if (renewSigClearDrawing) {
      // Remove signature slot drawing so user can sign fresh while keeping actor term renewed
      updateLetterSignatures(letter, (prev) => prev.filter((s) => s.id !== sig.id));
    } else {
      updateLetterSignatures(letter, (prev) =>
        prev.map((s) =>
          s.id === sig.id
            ? {
                ...s,
                signerName: renewSigHolderName.trim() || s.signerName,
                termEndDate: renewSigEndDate || undefined,
                isLocked: false,
                editAllowedByAdmin: true,
                permissionGrantedAt: nowIso,
                permissionExpiresAt: undefined,
                editRequestedAt: undefined,
                editRequestNote: undefined,
                renewalCount: nextRenewalCount,
                lastRenewedAt: nowIso,
                renewalHistory: [histEntry, ...(s.renewalHistory || [])].slice(0, 10),
                updatedAt: nowIso
              }
            : s
        )
      );
    }

    // Also renew the corresponding actorControl if not admin_custom
    if (sig.signerScopeKey && !sig.signerScopeKey.startsWith('admin_custom:')) {
      const prevCtrl = actorControls[sig.signerScopeKey];
      onSaveActorControl(sig.signerScopeKey, {
        scopeKey: sig.signerScopeKey,
        actorLabel: sig.signerUnitOrRoleLabel || prevCtrl?.actorLabel || sig.signerScopeKey,
        roleKey: sig.roleKey || prevCtrl?.roleKey,
        holderName: renewSigHolderName.trim() || sig.signerName || prevCtrl?.holderName,
        termStartDate: getTodayIsoDate(),
        termEndDate: renewSigEndDate || undefined,
        termStatus: 'renewed',
        canEditExistingSignature: false,
        editPermissionExpiresAt: undefined,
        editRequestedAt: undefined,
        editRequestNote: undefined,
        lastRenewedAt: nowIso,
        renewalCount: Math.max(prevCtrl?.renewalCount || 0, nextRenewalCount),
        renewalHistory: [histEntry, ...(prevCtrl?.renewalHistory || [])].slice(0, 15),
        updatedAt: nowIso
      });
    }

    setRenewLetterSigTarget(null);
    flashNotice(
      t(
        `በደብዳቤ ${letter.refNo} ላይ የ"${sig.signerName}" ፈቃድና ጊዜ በአዲሚን ሙሉ በሙሉ ታድሷል።`,
        `Fully renewed signature authority on letter ${letter.refNo}.`
      )
    );
  };

  return (
    <section className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-4">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 pb-3 border-b border-slate-200">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-base sm:text-lg font-extrabold text-slate-900 flex items-center gap-2">
              <Mail className="w-4 h-4 text-blue-900 shrink-0" />
              <span>{t('የደብዳቤ ወጪ እና ገቢ መዝገብ', 'Outgoing & Incoming Letters Registry')}</span>
            </h3>
            <span className="text-xs font-bold text-slate-500">
              · {t(pageLabelAm, pageLabelEn)}
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            {currentActor.isAdmin
              ? t(
                  'ዋና አዲሚን ሁሉንም ፊርማዎች በደብዳቤ ላይ ማየት፣ ማስገባት፣ ፈቃድ መስጠትና ጊዜ ሲያልቅ ማደስ ይችላል።',
                  'Super Admin can view, insert, approve edits, and renew all signatures on letters.'
                )
              : t(
                  'የራስዎን ፊርማ ብቻ በደብዳቤ ላይ በማውዝ/በስልክ ማስገባት ይችላሉ (ከተፈረመ በኋላ ለማስተካከል የአዲሚን ፈቃድ ያስፈልጋል)።',
                  'You can view and insert only your own signature on letters. Editing after signing requires Admin permission.'
                )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 print:hidden">
          <button
            type="button"
            onClick={() => openCreateModal('outgoing', 'internal')}
            data-hover-info={t('አዲስ ወጪ ደብዳቤ ለውስጥ ክፍሎች፣ ለበላይ መዋቅር፣ ለመንግሥት መስሪያ ቤት ወይም ለድርጅት ይጻፉ', 'Log or compose a new outgoing letter')}
            className="min-h-[40px] px-3.5 py-2 rounded-xl bg-blue-900 hover:bg-blue-800 text-white text-xs font-extrabold inline-flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap"
          >
            <ArrowUpRight className="w-4 h-4 shrink-0" />
            <span>{t('+ ወጪ ደብዳቤ', '+ Outgoing Letter')}</span>
          </button>
          <button
            type="button"
            onClick={() => openCreateModal('incoming', 'internal')}
            data-hover-info={t('ከውስጥ ክፍሎች ወይም ከአመራር የመጣ ገቢ ደብዳቤ ይመዝግቡ', 'Log an internal incoming letter')}
            className="min-h-[40px] px-3.5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-extrabold inline-flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap"
          >
            <ArrowDownLeft className="w-4 h-4 shrink-0" />
            <span>{t('+ ገቢ ደብዳቤ', '+ Incoming Letter')}</span>
          </button>
          <button
            type="button"
            onClick={() => openCreateModal('incoming', 'external')}
            data-hover-info={t('ከውጭ ድርጅት፣ ከመንግሥት ወይም ከበላይ መዋቅር የመጣ ደብዳቤን ስካን (ፎቶ/PDF) አድርገው ያስቀምጡ', 'Upload & archive a scanned external incoming letter')}
            className="min-h-[40px] px-3.5 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-extrabold inline-flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap"
          >
            <ScanLine className="w-4 h-4 shrink-0" />
            <span>{t('+ ከውጭ ገቢ (ስካን)', '+ External Scan In')}</span>
          </button>
          {filteredList.length > 0 && (
            <button
              type="button"
              onClick={handleExportExcel}
              data-hover-info={t('የተጣሩትን የደብዳቤ መዝገቦች በExcel ፋይል ያወርዳል', 'Export filtered letters registry to Excel')}
              className="min-h-[40px] px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold inline-flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap"
            >
              <FileSpreadsheet className="w-4 h-4 text-emerald-700 shrink-0" />
              <span>Excel</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => window.print()}
            data-hover-info={t('የደብዳቤ መዝገቡን ወደ ወረቀት / PDF ያትማል', 'Print letters registry')}
            className="min-h-[40px] px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold inline-flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap"
          >
            <Printer className="w-4 h-4 text-slate-600 shrink-0" />
            <span>{t('አትም', 'Print')}</span>
          </button>
        </div>
      </div>

      {/* Spiritual Sector & Executive Routing Rule Banner */}
      {isSpiritualSubordinatePage && (
        <div className="rounded-xl border border-indigo-200 bg-indigo-50/70 px-3.5 py-2.5 text-xs text-indigo-950 flex items-start gap-2">
          <ShieldCheck className="w-4 h-4 text-indigo-700 shrink-0 mt-0.5" />
          <div>
            <span className="font-extrabold">
              {t('የመንፈሳዊ ዘርፍ የደብዳቤ መስመር፦ ', 'Spiritual Sector Routing Rule: ')}
            </span>
            <span>
              {t(
                'በመንፈሳዊ ዘርፍ ስር ያሉ ክፍሎችና ቻፕሎች የሚጽፉት የውስጥ ደብዳቤ በቀጥታ ለመንፈሳዊ ዘርፍ ጉባኤ ይቀርባል። ወደ ስራ አስፈጻሚ መሄድ ያለበት ከሆነ የሚያስተላልፈው መንፈሳዊ ዘርፍ ብቻ ነው። ከውጭ ለገጹ የሚመለከታቸው ገቢ ደብዳቤዎችን በ"+ ከውጭ ገቢ (ስካን)" ማስቀመጥ ይቻላል።',
                'Subordinate units under Spiritual Council present internal letters to Spiritual Council only. Only Spiritual Council can escalate to Executive.'
              )}
            </span>
          </div>
        </div>
      )}

      {inlineNotice && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-bold text-emerald-900 flex items-center justify-between gap-2 print:hidden">
          <span>{inlineNotice}</span>
          <button
            type="button"
            onClick={() => setInlineNotice('')}
            className="text-emerald-700 hover:text-emerald-950 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Hidden Quick Scan File Picker for Row Attachment */}
      <input
        ref={quickScanInputRef}
        type="file"
        accept="image/*,application/pdf,.doc,.docx"
        onChange={handleQuickScanPicked}
        className="hidden"
      />

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <div
          data-kpi="true"
          data-hover-info={t('በተመረጠው እይታ ውስጥ ያሉ ጠቅላላ የደብዳቤ ብዛት', 'Total letters in active view')}
          className="rounded-xl border border-slate-200 bg-slate-50/70 p-3"
        >
          <div className="text-[11px] font-bold text-slate-500">
            {t('ጠቅላላ ደብዳቤዎች', 'Total Letters')}
          </div>
          <div className="text-2xl font-extrabold text-slate-900 tabular-nums mt-0.5">
            {stats.total}
          </div>
        </div>
        <div
          data-kpi="true"
          data-hover-info={t('ከዚህ ክፍል/ገጽ ወደ ሌሎች የተላኩ ወጪ ደብዳቤዎች ብዛት', 'Total outgoing letters')}
          className="rounded-xl border border-slate-200 bg-slate-50/70 p-3"
        >
          <div className="text-[11px] font-bold text-blue-900 flex items-center gap-1">
            <ArrowUpRight className="w-3.5 h-3.5 shrink-0" />
            <span>{t('ወጪ ደብዳቤ', 'Outgoing Letters')}</span>
          </div>
          <div className="text-2xl font-extrabold text-blue-950 tabular-nums mt-0.5">
            {stats.outgoing}
          </div>
        </div>
        <div
          data-kpi="true"
          data-hover-info={t('ወደዚህ ገጽ የገቡ ገቢ ደብዳቤዎች ብዛት', 'Total incoming letters')}
          className="rounded-xl border border-slate-200 bg-slate-50/70 p-3"
        >
          <div className="text-[11px] font-bold text-emerald-800 flex items-center gap-1">
            <ArrowDownLeft className="w-3.5 h-3.5 shrink-0" />
            <span>{t('ገቢ ደብዳቤ', 'Incoming Letters')}</span>
          </div>
          <div className="text-2xl font-extrabold text-emerald-900 tabular-nums mt-0.5">
            {stats.incoming}
          </div>
        </div>
        <div
          data-kpi="true"
          data-hover-info={t('ከውጭ ተቀብለው በስካን / PDF የተቀመጡ ደብዳቤዎች', 'External incoming scanned documents archived')}
          className="rounded-xl border border-slate-200 bg-slate-50/70 p-3"
        >
          <div className="text-[11px] font-bold text-amber-800 flex items-center gap-1">
            <ScanLine className="w-3.5 h-3.5 shrink-0" />
            <span>{t('የውጭ ስካን ማህደር', 'External Scans')}</span>
          </div>
          <div className="text-2xl font-extrabold text-amber-900 tabular-nums mt-0.5">
            {stats.externalScans}
          </div>
        </div>
        <div
          data-kpi="true"
          data-hover-info={t('ምላሽ ወይም ክትትል የሚጠብቁ ክፍት ደብዳቤዎች', 'Open letters awaiting response')}
          className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 col-span-2 lg:col-span-1"
        >
          <div className="text-[11px] font-bold text-rose-800">
            {t('ክፍት / ክትትል የሚሹ', 'Open / Pending')}
          </div>
          <div className="text-2xl font-extrabold text-rose-900 tabular-nums mt-0.5">
            {stats.open}
          </div>
        </div>
      </div>

      {/* Filters & Search */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-2.5 print:hidden">
        <div className="flex flex-wrap items-center gap-1.5">
          <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-0.5">
            {(['all', 'outgoing', 'incoming'] as const).map((dir) => (
              <button
                key={dir}
                type="button"
                onClick={() => setDirectionFilter(dir)}
                data-hover-info={
                  dir === 'all'
                    ? t('ወጪና ገቢ ደብዳቤዎችን በሙሉ ያሳያል', 'Show all directions')
                    : dir === 'outgoing'
                    ? t('ወጪ ደብዳቤዎችን ብቻ ያጣራል', 'Filter outgoing letters only')
                    : t('ገቢ ደብዳቤዎችን ብቻ ያጣራል', 'Filter incoming letters only')
                }
                className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer transition whitespace-nowrap ${
                  directionFilter === dir
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {dir === 'all'
                  ? t('ሁሉም', 'All')
                  : dir === 'outgoing'
                  ? t('ወጪ', 'Outgoing')
                  : t('ገቢ', 'Incoming')}
              </button>
            ))}
          </div>

          <select
            aria-label={t('ምንጭ ማጣሪያ', 'Origin Filter')}
            value={originFilter}
            onChange={(e) => setOriginFilter(e.target.value as 'all' | 'internal' | 'external')}
            data-hover-info={t('የውስጥ ደብዳቤ ወይም ከውጭ ስካን የተደረገን ይለያል', 'Filter internal vs external scanned letters')}
            className="px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-bold text-slate-700 cursor-pointer"
          >
            <option value="all">{t('የውስጥ + የውጭ', 'Internal + External')}</option>
            <option value="internal">{t('የውስጥ ደብዳቤ ብቻ', 'Internal Letters')}</option>
            <option value="external">{t('ከውጭ ስካን / ውጫዊ ብቻ', 'External / Scanned')}</option>
          </select>

          <select
            aria-label={t('ሁኔታ ማጣሪያ', 'Status Filter')}
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'all' | 'open' | 'routed' | 'filed')}
            className="px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-bold text-slate-700 cursor-pointer"
          >
            <option value="all">{t('ሁሉም ሁኔታ', 'All Statuses')}</option>
            <option value="open">{t('ክፍት', 'Open')}</option>
            <option value="routed">{t('ተላልፏል', 'Routed')}</option>
            <option value="filed">{t('ተመዝግቧል', 'Filed')}</option>
          </select>

          {(allPageLogs || canForwardToExecutive || isExecutiveOrAdminPage) && (
            <div className="inline-flex flex-wrap rounded-xl border border-slate-200 bg-slate-50 p-0.5 gap-0.5">
              <button
                type="button"
                onClick={() => setViewScope('page')}
                className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold cursor-pointer whitespace-nowrap ${
                  viewScope === 'page' ? 'bg-blue-900 text-white' : 'text-slate-600'
                }`}
              >
                {t(`ይህ ገጽ (${records.length})`, `This Page (${records.length})`)}
              </button>
              {canForwardToExecutive && (
                <button
                  type="button"
                  onClick={() => setViewScope('spiritual_inbox')}
                  data-hover-info={t('ከመንፈሳዊ ዘርፍ ስር ካሉ ክፍሎች የቀረቡ ደብዳቤዎች (መንፈሳዊ ዘርፍ ብቻ ወደ ስራ አስፈጻሚ ያስተላልፋል)', 'Internal letters submitted by spiritual sub-units')}
                  className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold cursor-pointer whitespace-nowrap ${
                    viewScope === 'spiritual_inbox'
                      ? 'bg-indigo-800 text-white'
                      : 'text-indigo-900 hover:bg-indigo-50'
                  }`}
                >
                  {t(
                    `ከስር ክፍሎች የቀረቡ (${spiritualInboxList.length})`,
                    `Spiritual Inbox (${spiritualInboxList.length})`
                  )}
                </button>
              )}
              {isExecutiveOrAdminPage && (
                <button
                  type="button"
                  onClick={() => setViewScope('executive_inbox')}
                  data-hover-info={t('በመንፈሳዊ ዘርፍ በኩል ወደ ስራ አስፈጻሚ የተላለፉ ደብዳቤዎች', 'Letters escalated to Executive by Spiritual Council')}
                  className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold cursor-pointer whitespace-nowrap ${
                    viewScope === 'executive_inbox'
                      ? 'bg-amber-700 text-white'
                      : 'text-amber-900 hover:bg-amber-50'
                  }`}
                >
                  {t(
                    `ለስራ አስፈጻሚ የተላለፉ (${executiveInboxList.length})`,
                    `Executive Escalations (${executiveInboxList.length})`
                  )}
                </button>
              )}
              {allPageLogs && (
                <button
                  type="button"
                  onClick={() => setViewScope('all_pages')}
                  className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold cursor-pointer whitespace-nowrap ${
                    viewScope === 'all_pages' ? 'bg-blue-900 text-white' : 'text-slate-600'
                  }`}
                >
                  {t(`ሁሉም ገጾች (${allPagesList.length})`, `All Pages (${allPagesList.length})`)}
                </button>
              )}
            </div>
          )}
        </div>

        <div className="relative w-full xl:w-72">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={t('በቁጥር፣ በርዕስ፣ በይዘት ወይም በአካል ፈልግ...', 'Search ref, subject, body, party...')}
            className="w-full min-h-[38px] pl-9 pr-3 py-1.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-700"
          />
        </div>
      </div>

      {/* Table / Empty State */}
      {filteredList.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50/50 p-6 text-center space-y-2.5">
          <FileText className="w-8 h-8 text-slate-300 mx-auto" />
          <p className="text-xs sm:text-sm font-bold text-slate-700">
            {searchQuery || directionFilter !== 'all' || statusFilter !== 'all' || originFilter !== 'all'
              ? t('ከተመረጠው ማጣሪያ ጋር የሚዛመድ ደብዳቤ አልተገኘም።', 'No letters match the active filters.')
              : t(
                  `በ"${pageLabelAm}" ገጽ ላይ እስካሁን የተመዘገበ ወጪ ወይም ገቢ ደብዳቤ የለም።`,
                  `No outgoing or incoming letters logged on "${pageLabelEn}" yet.`
                )}
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2 pt-1 print:hidden">
            <button
              type="button"
              onClick={() => openCreateModal('outgoing', 'internal')}
              className="px-3.5 py-2 rounded-xl bg-blue-900 hover:bg-blue-800 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{t('የመጀመሪያ ወጪ ደብዳቤ መዝግብ', 'Log First Outgoing Letter')}</span>
            </button>
            <button
              type="button"
              onClick={() => openCreateModal('incoming', 'external')}
              className="px-3.5 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <ScanLine className="w-3.5 h-3.5" />
              <span>{t('ከውጭ ገቢ ደብዳቤ ስካን አስቀምጥ', 'Upload External Incoming Scan')}</span>
            </button>
          </div>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-slate-200">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-extrabold">
                <th className="py-2.5 px-3 whitespace-nowrap">{t('ዓይነት / ምንጭ', 'Direction & Origin')}</th>
                <th className="py-2.5 px-3 whitespace-nowrap">{t('ቁጥር', 'Ref No.')}</th>
                <th className="py-2.5 px-3 whitespace-nowrap">{t('ቀን', 'Date')}</th>
                <th className="py-2.5 px-3">{t('ለማን / ከማን', 'Recipient / Sender')}</th>
                <th className="py-2.5 px-3">{t('ርዕስ፣ ይዘት እና ስካን', 'Subject, Body & Scan')}</th>
                {viewScope !== 'page' && (
                  <th className="py-2.5 px-3 whitespace-nowrap">{t('ገጽ', 'Page')}</th>
                )}
                <th className="py-2.5 px-3 min-w-[230px]">
                  {currentActor.isAdmin
                    ? t('የደብዳቤው ፊርማዎች (አዲሚን)', 'Letter Signatures (Admin)')
                    : t('የራሴ ፊርማ (በደብዳቤ ላይ)', 'My Signature on Letter')}
                </th>
                <th className="py-2.5 px-3 whitespace-nowrap">{t('ሁኔታ እና መስመር', 'Status & Routing')}</th>
                <th className="py-2.5 px-3 whitespace-nowrap text-right print:hidden">
                  {t('ተግባር', 'Actions')}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredList.map((rec) => {
                const isOwnPage = rec.pageScopeKey === pageScopeKey;
                const canModifyRow = isOwnPage || currentActor.isAdmin;
                const isConfirmingDel = confirmDeleteId === rec.id;

                const allSigs = rec.letterSignatures || [];
                const mySig = allSigs.find((s) => s.signerScopeKey === currentActor.scopeKey) || null;
                const nonAdminAuth = evaluateSignatureActorAuthority(
                  currentActor,
                  actorControls,
                  mySig
                );

                return (
                  <tr key={rec.id} className="hover:bg-slate-50/70 align-top">
                    <td className="py-2.5 px-3 whitespace-nowrap space-y-1">
                      <div
                        className={`inline-flex items-center gap-1 font-extrabold ${
                          rec.direction === 'outgoing' ? 'text-blue-900' : 'text-emerald-800'
                        }`}
                      >
                        {rec.direction === 'outgoing' ? (
                          <ArrowUpRight className="w-3.5 h-3.5 shrink-0" />
                        ) : (
                          <ArrowDownLeft className="w-3.5 h-3.5 shrink-0" />
                        )}
                        <span>
                          {rec.direction === 'outgoing'
                            ? t('ወጪ', 'Outgoing')
                            : t('ገቢ', 'Incoming')}
                        </span>
                      </div>
                      <div className="text-[11px] font-bold text-slate-500">
                        {rec.letterOrigin === 'external'
                          ? t('ከውጭ / ውጫዊ', 'External')
                          : t('የውስጥ ደብዳቤ', 'Internal')}
                      </div>
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap font-mono font-bold text-slate-800 tabular-nums">
                      {rec.refNo}
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap">
                      <DualDateBadge value={rec.date} mode="stacked" />
                    </td>
                    <td className="py-2.5 px-3 font-bold text-slate-900 min-w-[155px]">
                      <div>{rec.senderOrRecipient}</div>
                      {(rec.handledBy || rec.deliveryChannel) && (
                        <div className="text-[11px] font-normal text-slate-500 mt-0.5">
                          {[rec.deliveryChannel, rec.handledBy].filter(Boolean).join(' · ')}
                        </div>
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-slate-800 min-w-[200px] space-y-1">
                      <button
                        type="button"
                        onClick={() => void handleOpenFullLetterViewer(rec)}
                        data-hover-info={t('ሙሉውን ደብዳቤ ለማየት እና በቀላሉ ለማስተካከል ይጫኑ', 'Click to read full letter & edit quickly')}
                        className="font-bold text-slate-950 hover:text-blue-900 hover:underline text-left cursor-pointer"
                      >
                        {rec.subject}
                      </button>
                      {rec.letterBody && (
                        <p className="text-[11px] text-slate-600 line-clamp-2 leading-snug">
                          {rec.letterBody}
                        </p>
                      )}
                      <div className="text-[11px] text-slate-500 flex flex-wrap items-center gap-2">
                        {rec.category && <span>{rec.category}</span>}
                        {rec.notes && <span>· {rec.notes}</span>}
                      </div>
                      <div className="flex flex-wrap items-center gap-2 pt-0.5 print:hidden">
                        <button
                          type="button"
                          onClick={() => void handleOpenFullLetterViewer(rec)}
                          data-hover-info={t('ደብዳቤውን በሙሉ ቅርጽ (Letterhead) ያሳያል፤ እዛው ማስተካከልም ያስችላል', 'Open full formatted letter viewer & inline editor')}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-blue-200 bg-blue-50/70 hover:bg-blue-100 text-[11px] font-bold text-blue-900 cursor-pointer whitespace-nowrap"
                        >
                          <FileText className="w-3 h-3 shrink-0" />
                          <span>{t('ሙሉ ደብዳቤ / አስተካክል', 'View / Edit Letter')}</span>
                        </button>

                        {rec.attachmentStorageKey ? (
                          <button
                            type="button"
                            onClick={() => void handleOpenAttachment(rec)}
                            disabled={previewLoadingId === rec.id}
                            data-hover-info={t('ስካን የተደረገውን ወይም የተያያዘውን ፋይል ከፍቶ ያሳያል', 'Open scanned letter file')}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-amber-200 bg-amber-50/80 hover:bg-amber-100 text-[11px] font-bold text-amber-950 cursor-pointer whitespace-nowrap"
                          >
                            <ScanLine className="w-3 h-3 shrink-0" />
                            <span>
                              {previewLoadingId === rec.id
                                ? t('በመክፈት ላይ...', 'Opening...')
                                : rec.attachmentName || t('ስካን ተመልከት', 'View Scan')}
                            </span>
                          </button>
                        ) : (
                          canModifyRow && (
                            <button
                              type="button"
                              onClick={() => {
                                setQuickScanTargetLetter(rec);
                                quickScanInputRef.current?.click();
                              }}
                              data-hover-info={t('ስካን የተደረገ ፋይል ወይም ፎቶ ከኮምፒውተር/ስልክ በቀጥታ ያያይዙ', 'Attach a scanned PDF or image directly')}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-slate-200 bg-white hover:bg-slate-100 text-[11px] font-bold text-slate-600 cursor-pointer whitespace-nowrap"
                            >
                              <Upload className="w-3 h-3 shrink-0" />
                              <span>{t('+ ስካን አያይዝ', '+ Attach Scan')}</span>
                            </button>
                          )
                        )}
                      </div>
                    </td>
                    {viewScope !== 'page' && (
                      <td className="py-2.5 px-3 text-[11px] font-bold text-slate-600 whitespace-nowrap">
                        {pageLabelsMap?.[rec.pageScopeKey] || rec.pageScopeKey}
                      </td>
                    )}

                    {/* SIGNATURES CELL (STRICT ROLE ACCESS CONTROL) */}
                    <td className="py-2.5 px-3 min-w-[235px] space-y-2">
                      {currentActor.isAdmin ? (
                        <div className="space-y-2">
                          {allSigs.length === 0 ? (
                            <div className="text-[11px] text-slate-400 font-semibold">
                              {t('እስካሁን ፊርማ አልገባም', 'No signatures attached yet')}
                            </div>
                          ) : (
                            <div className="space-y-1.5">
                              {allSigs.map((sig) => {
                                const delKey = `${rec.id}_${sig.id}`;
                                const editGranted =
                                  sig.editAllowedByAdmin &&
                                  !isIsoDateOrTimestampExpired(sig.permissionExpiresAt);
                                const sigExpired = Boolean(
                                  sig.termEndDate && isIsoDateOrTimestampExpired(sig.termEndDate)
                                );

                                return (
                                  <div
                                    key={sig.id}
                                    className={`rounded-lg border p-2 space-y-1.5 ${
                                      sig.editRequestedAt
                                        ? 'border-amber-300 bg-amber-50/70'
                                        : sigExpired
                                        ? 'border-rose-200 bg-rose-50/50'
                                        : 'border-slate-200 bg-slate-50/60'
                                    }`}
                                  >
                                    <div className="flex items-start justify-between gap-2">
                                      <div className="min-w-0">
                                        <div className="text-[11px] font-extrabold text-slate-900 truncate">
                                          {sig.signerUnitOrRoleLabel}
                                        </div>
                                        <div className="text-[11px] font-semibold text-slate-700 truncate">
                                          {sig.signerName} ·{' '}
                                          <DualDateBadge value={sig.signedAt} mode="inline" />
                                        </div>
                                      </div>
                                      <img
                                        src={sig.signatureDataUrl}
                                        alt={sig.signerName}
                                        className="h-8 w-20 object-contain rounded border border-slate-200 bg-white px-1 shrink-0"
                                      />
                                    </div>

                                    {sig.editRequestedAt && (
                                      <div className="text-[11px] font-bold text-amber-900">
                                        {t('የማስተካከያ ፈቃድ ጠይቋል', 'Edit requested')}
                                        {sig.editRequestNote ? `: "${sig.editRequestNote}"` : ''}
                                      </div>
                                    )}

                                    <div className="flex flex-wrap items-center gap-1 text-[10px] font-bold print:hidden">
                                      <span
                                        className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded ${
                                          sigExpired
                                            ? 'bg-rose-100 text-rose-800'
                                            : editGranted
                                            ? 'bg-emerald-100 text-emerald-900'
                                            : 'bg-slate-200/80 text-slate-700'
                                        }`}
                                      >
                                        {sigExpired ? (
                                          <Clock className="w-2.5 h-2.5" />
                                        ) : editGranted ? (
                                          <Unlock className="w-2.5 h-2.5" />
                                        ) : (
                                          <Lock className="w-2.5 h-2.5" />
                                        )}
                                        <span>
                                          {sigExpired
                                            ? t('ጊዜው አልቋል', 'Expired')
                                            : editGranted
                                            ? t('ፈቃድ አለው', 'Edit Allowed')
                                            : t('ተቆልፏል', 'Locked')}
                                        </span>
                                      </span>

                                      <button
                                        type="button"
                                        onClick={() =>
                                          setSigningLetterContext({ letter: rec, editingSig: sig })
                                        }
                                        className="px-1.5 py-0.5 rounded border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 cursor-pointer"
                                      >
                                        {t('አስተካክል', 'Edit')}
                                      </button>

                                      {!editGranted ? (
                                        <button
                                          type="button"
                                          onClick={() => {
                                            updateLetterSignatures(rec, (prev) =>
                                              prev.map((item) =>
                                                item.id === sig.id
                                                  ? {
                                                      ...item,
                                                      editAllowedByAdmin: true,
                                                      permissionGrantedAt: new Date().toISOString(),
                                                      permissionExpiresAt: addHoursIsoTimestamp(24),
                                                      editRequestedAt: undefined,
                                                      editRequestNote: undefined
                                                    }
                                                  : item
                                              )
                                            );
                                            flashNotice(
                                              t(
                                                `ለ"${sig.signerName}" የ24 ሰዓት የማስተካከያ ፈቃድ ተሰጥቷል።`,
                                                'Granted 24h edit permission.'
                                              )
                                            );
                                          }}
                                          className="px-1.5 py-0.5 rounded bg-emerald-700 hover:bg-emerald-800 text-white cursor-pointer"
                                        >
                                          {t('ፈቃድ 24ሰ', 'Allow 24h')}
                                        </button>
                                      ) : (
                                        <button
                                          type="button"
                                          onClick={() => {
                                            updateLetterSignatures(rec, (prev) =>
                                              prev.map((item) =>
                                                item.id === sig.id
                                                  ? {
                                                      ...item,
                                                      editAllowedByAdmin: false,
                                                      permissionExpiresAt: undefined
                                                    }
                                                  : item
                                              )
                                            );
                                          }}
                                          className="px-1.5 py-0.5 rounded border border-slate-300 bg-white text-slate-700 cursor-pointer"
                                        >
                                          {t('ዝጋ/ቆልፍ', 'Lock')}
                                        </button>
                                      )}

                                      <button
                                        type="button"
                                        onClick={() => {
                                          setRenewLetterSigTarget({ letter: rec, sig });
                                          setRenewSigHolderName(sig.signerName);
                                          setRenewSigEndDate(addDaysIsoDate(365));
                                          setRenewSigNote('');
                                          setRenewSigClearDrawing(false);
                                        }}
                                        className="px-1.5 py-0.5 rounded bg-amber-500 hover:bg-amber-600 text-slate-950 cursor-pointer"
                                      >
                                        {t('አድስ', 'Renew')}
                                      </button>

                                      {confirmDeleteSigKey !== delKey ? (
                                        <button
                                          type="button"
                                          onClick={() => setConfirmDeleteSigKey(delKey)}
                                          className="px-1.5 py-0.5 rounded border border-rose-200 bg-white hover:bg-rose-50 text-rose-700 cursor-pointer"
                                        >
                                          {t('አጥፋ', 'Del')}
                                        </button>
                                      ) : (
                                        <>
                                          <button
                                            type="button"
                                            onClick={() => {
                                              updateLetterSignatures(rec, (prev) =>
                                                prev.filter((item) => item.id !== sig.id)
                                              );
                                              setConfirmDeleteSigKey(null);
                                            }}
                                            className="px-1.5 py-0.5 rounded bg-rose-700 text-white cursor-pointer"
                                          >
                                            {t('አረጋግጥ', 'Yes')}
                                          </button>
                                          <button
                                            type="button"
                                            onClick={() => setConfirmDeleteSigKey(null)}
                                            className="px-1.5 py-0.5 rounded border border-slate-200 bg-white text-slate-600 cursor-pointer"
                                          >
                                            {t('ተው', 'No')}
                                          </button>
                                        </>
                                      )}
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          )}

                          <button
                            type="button"
                            onClick={() => {
                              setAdminAddSigLetter(rec);
                              setAdminPickedRoleKey('chairperson');
                              setAdminCustomRoleLabel('');
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-blue-900 hover:bg-blue-800 text-white text-[11px] font-bold cursor-pointer print:hidden"
                          >
                            <PenTool className="w-3 h-3" />
                            <span>{t('+ ፊርማ ጨምር (አዲሚን)', '+ Add Signature')}</span>
                          </button>
                        </div>
                      ) : (
                        /* NON-ADMIN: ONLY sees and manages their OWN signature */
                        <div className="space-y-1.5">
                          {mySig ? (
                            <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-2 space-y-1.5">
                              <div className="flex items-start justify-between gap-2">
                                <div className="min-w-0">
                                  <div className="text-[11px] font-extrabold text-slate-900 truncate">
                                    {mySig.signerUnitOrRoleLabel}
                                  </div>
                                  <div className="text-[11px] font-semibold text-slate-700 truncate">
                                    {mySig.signerName}
                                  </div>
                                  <div className="text-[10px] text-slate-500">
                                    <DualDateBadge value={mySig.signedAt} mode="inline" />
                                  </div>
                                </div>
                                <img
                                  src={mySig.signatureDataUrl}
                                  alt={mySig.signerName}
                                  className="h-9 w-24 object-contain rounded border border-slate-200 bg-white px-1 shrink-0"
                                />
                              </div>

                              <div className="pt-1 border-t border-slate-200/70 print:hidden">
                                {nonAdminAuth.termExpired ? (
                                  <div className="text-[11px] font-bold text-rose-700 flex items-center gap-1">
                                    <Clock className="w-3 h-3 shrink-0" />
                                    <span>
                                      {t(
                                        'የተፈቀደልዎ ጊዜ አብቅቷል — አዲሚን እስኪያድስ ይጠብቁ',
                                        'Term expired — waiting for Admin renewal'
                                      )}
                                    </span>
                                  </div>
                                ) : nonAdminAuth.canEditExistingSignature ? (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setSigningLetterContext({ letter: rec, editingSig: mySig })
                                    }
                                    className="w-full px-2.5 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-[11px] font-bold inline-flex items-center justify-center gap-1 cursor-pointer"
                                  >
                                    <PenTool className="w-3 h-3" />
                                    <span>
                                      {t('✏️ ፊርማ አስተካክል (በአዲሚን ተፈቅዷል)', 'Edit Signature (Approved)')}
                                    </span>
                                  </button>
                                ) : mySig.editRequestedAt ? (
                                  <div className="text-[11px] font-bold text-amber-800 flex items-center gap-1">
                                    <Clock className="w-3 h-3 shrink-0" />
                                    <span>
                                      {t(
                                        '⏳ የማስተካከያ ፈቃድ ተጠይቋል (አዲሚን በመጠባበቅ ላይ)',
                                        'Edit permission requested (awaiting Admin)'
                                      )}
                                    </span>
                                  </div>
                                ) : requestEditLetterId === rec.id ? (
                                  <div className="space-y-1.5">
                                    <input
                                      type="text"
                                      value={requestEditReason}
                                      onChange={(e) => setRequestEditReason(e.target.value)}
                                      placeholder={t('ምክንያት (አማራጭ)...', 'Reason (optional)...')}
                                      className="w-full px-2 py-1 rounded-lg border border-slate-300 bg-white text-[11px] font-semibold"
                                    />
                                    <div className="flex items-center gap-1">
                                      <button
                                        type="button"
                                        onClick={() => handleSendLetterSigEditRequest(rec, mySig)}
                                        className="flex-1 px-2 py-1 rounded-lg bg-blue-900 text-white text-[11px] font-bold inline-flex items-center justify-center gap-1 cursor-pointer"
                                      >
                                        <Send className="w-3 h-3" />
                                        <span>{t('ጥያቄ ላክ', 'Send')}</span>
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setRequestEditLetterId(null);
                                          setRequestEditReason('');
                                        }}
                                        className="px-2 py-1 rounded-lg border border-slate-200 bg-white text-slate-600 text-[11px] font-bold cursor-pointer"
                                      >
                                        {t('ተው', 'Cancel')}
                                      </button>
                                    </div>
                                  </div>
                                ) : (
                                  <div className="flex items-center justify-between gap-1.5">
                                    <span className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-600">
                                      <Lock className="w-3 h-3" />
                                      <span>{t('ተቆልፏል', 'Locked')}</span>
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setRequestEditLetterId(rec.id);
                                        setRequestEditReason('');
                                      }}
                                      className="px-2 py-1 rounded-lg border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-950 text-[11px] font-bold cursor-pointer"
                                    >
                                      {t('የማስተካከያ ፈቃድ ጠይቅ', 'Request Edit')}
                                    </button>
                                  </div>
                                )}
                              </div>
                            </div>
                          ) : nonAdminAuth.termExpired ? (
                            <div className="rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-2 text-[11px] font-bold text-rose-800 print:hidden">
                              {t(
                                '⛔ የተፈቀደልዎ ጊዜ አብቅቷል — አዲሚን እስኪያድስ መፈረም አይችሉም',
                                'Term expired — wait for Super Admin renewal'
                              )}
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setSigningLetterContext({ letter: rec })}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-900 hover:bg-blue-800 text-white text-[11px] font-extrabold cursor-pointer print:hidden"
                            >
                              <PenTool className="w-3.5 h-3.5" />
                              <span>{t('የራሴን ፊርማ አስገባ', 'Sign Letter (My Signature)')}</span>
                            </button>
                          )}
                        </div>
                      )}
                    </td>

                    <td className="py-2.5 px-3 whitespace-nowrap space-y-1">
                      <span
                        className={`text-xs font-extrabold block ${
                          rec.status === 'open'
                            ? 'text-amber-700'
                            : rec.status === 'routed'
                            ? 'text-blue-800'
                            : 'text-emerald-700'
                        }`}
                      >
                        {getStatusLabel(rec.status)}
                      </span>
                      {rec.routingStage === 'submitted_to_spiritual' && (
                        <span className="text-[10px] font-bold text-indigo-800 block">
                          {t('ለመንፈሳዊ ዘርፍ ቀርቧል', 'At Spiritual Council')}
                        </span>
                      )}
                      {rec.routingStage === 'forwarded_to_executive' && (
                        <span className="text-[10px] font-bold text-amber-800 block">
                          {t('ወደ ስራ አስፈጻሚ ተላልፏል', 'Forwarded to Executive')}
                        </span>
                      )}
                      {canForwardToExecutive &&
                        rec.routingStage !== 'forwarded_to_executive' &&
                        (rec.routingStage === 'submitted_to_spiritual' ||
                          rec.routedToUnitId === 'spiritual_council' ||
                          rec.targetUnitId === 'spiritual_council') && (
                          <button
                            type="button"
                            onClick={() => handleForwardLetterToExecutive(rec)}
                            data-hover-info={t(
                              'መንፈሳዊ ዘርፍ ብቻ ወደ ስራ አስፈጻሚ ጉባኤ ያስተላልፋል',
                              'Only Spiritual Council forwards to Executive'
                            )}
                            className="mt-1 inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-amber-700 hover:bg-amber-800 text-white text-[10px] font-extrabold cursor-pointer whitespace-nowrap print:hidden"
                          >
                            <Send className="w-3 h-3" />
                            <span>{t('ወደ ስራ አስፈጻሚ አስተላልፍ', 'To Executive')}</span>
                          </button>
                        )}
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap text-right print:hidden">
                      <div className="inline-flex items-center justify-end gap-1">
                        <button
                          type="button"
                          onClick={() => void handleOpenFullLetterViewer(rec)}
                          className="p-1.5 rounded-lg border border-blue-200 bg-blue-50/70 hover:bg-blue-100 text-blue-900 cursor-pointer"
                          title={t('ሙሉ ደብዳቤ ክፈትና አስተካክል', 'Open Full Letter & Edit')}
                        >
                          <Eye className="w-3.5 h-3.5" />
                        </button>
                        {canModifyRow && (
                          <button
                            type="button"
                            onClick={() => openEditModal(rec)}
                            className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-100 text-slate-700 cursor-pointer"
                            title={t('አስተካክል', 'Edit')}
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {canModifyRow &&
                          (!isConfirmingDel ? (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(rec.id)}
                              className="p-1.5 rounded-lg border border-slate-200 hover:bg-rose-50 hover:border-rose-200 text-slate-500 hover:text-rose-700 cursor-pointer"
                              title={t('አጥፋ', 'Delete')}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          ) : (
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => handleDeleteLetter(rec)}
                                className="px-2 py-1 rounded-lg bg-rose-700 hover:bg-rose-800 text-white text-[11px] font-bold cursor-pointer"
                              >
                                {t('አረጋግጥ', 'Delete')}
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="px-2 py-1 rounded-lg border border-slate-200 bg-white text-slate-600 text-[11px] font-bold cursor-pointer"
                              >
                                {t('ተው', 'No')}
                              </button>
                            </div>
                          ))}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Admin Role Selector Before Adding a Signature to a Letter */}
      {adminAddSigLetter && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-[1px] flex items-end sm:items-center justify-center p-0 sm:p-4 overscroll-contain print:hidden"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full sm:max-w-md bg-white sm:rounded-2xl rounded-t-2xl border border-slate-200 shadow-2xl overflow-hidden">
            <div className="px-4 py-3 bg-slate-900 text-white flex items-center justify-between">
              <div>
                <div className="text-[11px] text-amber-300 font-bold">
                  {adminAddSigLetter.refNo} · {adminAddSigLetter.subject}
                </div>
                <h4 className="text-sm font-extrabold">
                  {t('የማንን ፊርማ ማስገባት ይፈልጋሉ?', 'Select Role / Signatory')}
                </h4>
              </div>
              <button
                type="button"
                onClick={() => setAdminAddSigLetter(null)}
                className="w-9 h-9 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 space-y-3 text-xs">
              <div className="space-y-1.5">
                <label className="block font-extrabold text-slate-700">
                  {t('የኃላፊነት ክፍል / ዘርፍ ይምረጡ', 'Role / Coordinator')}
                </label>
                <select
                  value={adminPickedRoleKey}
                  onChange={(e) =>
                    setAdminPickedRoleKey(e.target.value as OfficialSignatureRoleKey | 'custom')
                  }
                  className="w-full min-h-[42px] px-3 py-2 border border-slate-300 rounded-xl font-bold text-slate-900 bg-white"
                >
                  {OFFICIAL_SIGNATURE_ROLE_META.map((r) => (
                    <option key={r.key} value={r.key}>
                      #{r.order} · {r.labelAm}
                    </option>
                  ))}
                  <option value="custom">{t('ሌላ / ብጁ ክፍል ወይም ስም', 'Other / Custom Unit')}</option>
                </select>
              </div>
              {adminPickedRoleKey === 'custom' && (
                <div>
                  <label className="block font-extrabold text-slate-700 mb-1">
                    {t('የክፍሉ / የኃላፊነቱ ስም', 'Custom Role / Unit Label')}
                  </label>
                  <input
                    type="text"
                    value={adminCustomRoleLabel}
                    onChange={(e) => setAdminCustomRoleLabel(e.target.value)}
                    placeholder={t('ለምሳሌ፦ ጸሐፊ / ኦዲተር', 'e.g. Secretary / Auditor')}
                    className="w-full min-h-[40px] px-3 py-1.5 border border-slate-300 rounded-xl font-semibold text-slate-900"
                  />
                </div>
              )}
            </div>
            <div className="px-4 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setAdminAddSigLetter(null)}
                className="min-h-[40px] px-3.5 py-1.5 rounded-xl border border-slate-300 bg-white text-xs font-bold text-slate-700 cursor-pointer"
              >
                {t('ተው', 'Cancel')}
              </button>
              <button
                type="button"
                onClick={() => {
                  const targetLetter = adminAddSigLetter;
                  const roleChoice = adminPickedRoleKey;
                  const customLbl = adminCustomRoleLabel;
                  setAdminAddSigLetter(null);
                  setSigningLetterContext({
                    letter: targetLetter,
                    adminRoleKey: roleChoice,
                    customRoleLabel: customLbl
                  });
                }}
                className="min-h-[40px] px-4 py-1.5 rounded-xl bg-blue-900 hover:bg-blue-800 text-white text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <PenTool className="w-3.5 h-3.5" />
                <span>{t('ወደ ፊርማ ሳጥን ቀጥል', 'Open Signature Pad')}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Mouse & Touch Signature Pad Modal for Letter Signing */}
      {signingLetterContext && (
        <SignaturePadModal
          isOpen
          requireDrawnSignature
          subtitle={`${signingLetterContext.letter.refNo} · ${signingLetterContext.letter.subject}`}
          title={
            signingLetterContext.editingSig
              ? t(
                  `${signingLetterContext.editingSig.signerUnitOrRoleLabel} — ፊርማ ማስተካከያ`,
                  `${signingLetterContext.editingSig.signerUnitOrRoleLabel} — Edit Signature`
                )
              : currentActor.isAdmin && signingLetterContext.adminRoleKey
              ? t(
                  `${
                    signingLetterContext.adminRoleKey === 'custom'
                      ? signingLetterContext.customRoleLabel || 'ብጁ ፈራሚ'
                      : OFFICIAL_SIGNATURE_ROLE_META.find(
                          (m) => m.key === signingLetterContext.adminRoleKey
                        )?.labelAm || ''
                  } — በደብዳቤ ላይ ፊርማ አስገባ`,
                  'Sign Letter (Super Admin)'
                )
              : t(
                  `${currentActor.labelAm} — በደብዳቤ ላይ የራሴን ፊርማ አስገባ`,
                  `${currentActor.labelEn} — Sign Letter`
                )
          }
          initialSignerName={
            signingLetterContext.editingSig?.signerName ||
            (currentActor.isAdmin &&
            signingLetterContext.adminRoleKey &&
            signingLetterContext.adminRoleKey !== 'custom'
              ? actorControls[`role:${signingLetterContext.adminRoleKey}`]?.holderName || ''
              : actorControls[currentActor.scopeKey]?.holderName ||
                currentActor.defaultSignerName ||
                '')
          }
          initialSignedDate={signingLetterContext.editingSig?.signedAt}
          initialNote={signingLetterContext.editingSig?.note || ''}
          initialSignatureDataUrl={signingLetterContext.editingSig?.signatureDataUrl}
          onClose={() => setSigningLetterContext(null)}
          onSave={handleSaveLetterSignatureFromModal}
        />
      )}

      {/* Admin Full Renewal Modal for a Letter Signature */}
      {renewLetterSigTarget && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-[1px] flex items-end sm:items-center justify-center p-0 sm:p-4 overscroll-contain print:hidden"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleConfirmLetterSigFullRenewal}
            className="w-full sm:max-w-md bg-white sm:rounded-2xl rounded-t-2xl border border-slate-200 shadow-2xl overflow-hidden"
          >
            <div className="px-4 py-3 bg-slate-900 text-white flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="text-[11px] text-amber-300 font-bold truncate">
                  {renewLetterSigTarget.letter.refNo} ·{' '}
                  {renewLetterSigTarget.sig.signerUnitOrRoleLabel}
                </div>
                <h4 className="text-sm font-extrabold truncate">
                  {t('የፊርማ ጊዜ ሙሉ እድሳት (ዋና አዲሚን)', 'Full Signature Renewal (Admin)')}
                </h4>
              </div>
              <button
                type="button"
                onClick={() => setRenewLetterSigTarget(null)}
                className="w-9 h-9 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 space-y-3 text-xs">
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-2.5 text-amber-950 flex items-center gap-1.5 font-bold">
                <CalendarClock className="w-4 h-4 text-amber-700 shrink-0" />
                <span>
                  {t(
                    'የቀድሞው ፊርማ ታሪክ ተመዝግቦ አዲስ የፊርማ ዘመን እና ፈቃድ ይከፈታል።',
                    'Archives previous cycle and renews active term for this signatory.'
                  )}
                </span>
              </div>

              <div>
                <label className="block font-extrabold text-slate-700 mb-1">
                  {t('የፈራሚው ስም', 'Holder / Signatory Name')}
                </label>
                <input
                  type="text"
                  value={renewSigHolderName}
                  onChange={(e) => setRenewSigHolderName(e.target.value)}
                  className="w-full min-h-[40px] px-3 py-1.5 border border-slate-300 rounded-xl font-semibold text-slate-900"
                />
              </div>

              <div>
                <label className="block font-extrabold text-slate-700 mb-1">
                  {t('አዲሱ የጊዜ ገደብ (Term End)', 'New Term Expiry Date')}
                </label>
                <DualDateInput value={renewSigEndDate} onChange={setRenewSigEndDate} compact />
              </div>

              <label className="flex items-start gap-2 cursor-pointer pt-1">
                <input
                  type="checkbox"
                  checked={renewSigClearDrawing}
                  onChange={(e) => setRenewSigClearDrawing(e.target.checked)}
                  className="mt-0.5 w-4 h-4 rounded border-slate-300"
                />
                <span className="font-bold text-slate-700">
                  {t(
                    'የቀድሞውን ፊርማ ከደብዳቤው አጽድተህ እንደ አዲስ እንዲፈርም ክፈት',
                    'Clear existing signature drawing so user can sign fresh'
                  )}
                </span>
              </label>

              <div>
                <label className="block font-extrabold text-slate-700 mb-1">
                  {t('የእድሳት ማስታወሻ (አማራጭ)', 'Renewal Note (Optional)')}
                </label>
                <input
                  type="text"
                  value={renewSigNote}
                  onChange={(e) => setRenewSigNote(e.target.value)}
                  className="w-full min-h-[38px] px-3 py-1.5 border border-slate-300 rounded-xl font-semibold text-slate-900"
                />
              </div>
            </div>

            <div className="px-4 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setRenewLetterSigTarget(null)}
                className="min-h-[40px] px-3.5 py-1.5 rounded-xl border border-slate-300 bg-white text-xs font-bold text-slate-700 cursor-pointer"
              >
                {t('ተው', 'Cancel')}
              </button>
              <button
                type="submit"
                className="min-h-[40px] px-4 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>{t('ሙሉ በሙሉ አድስ', 'Confirm Renew')}</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Add / Edit Letter Modal with Structured Recipient Picker, External Scan Dropzone & Live Internal Preview */}
      {isFormOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-[1px] flex items-end sm:items-center justify-center p-0 sm:p-4 overscroll-contain print:hidden"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleSaveLetter}
            className={`w-full ${
              showComposePreview ? 'sm:max-w-5xl' : 'sm:max-w-2xl'
            } bg-white sm:rounded-2xl rounded-t-2xl border border-slate-200 shadow-2xl overflow-hidden max-h-[94dvh] flex flex-col`}
          >
            <div className="px-4 sm:px-5 py-3.5 bg-slate-900 text-white flex items-center justify-between gap-3 shrink-0">
              <div className="min-w-0">
                <div className="text-[11px] text-amber-300 font-bold">{pageLabelAm}</div>
                <h4 className="text-sm sm:text-base font-extrabold truncate">
                  {editingId !== null
                    ? t('የደብዳቤ መረጃ ማስተካከያ', 'Edit Letter Record')
                    : direction === 'outgoing'
                    ? t('አዲስ ወጪ ደብዳቤ መዝግብ / ጻፍ', 'Write & Log Outgoing Letter')
                    : letterOrigin === 'external'
                    ? t('ከውጭ ገቢ የሆነ ደብዳቤ ስካን ማስቀመጫ', 'Archive External Incoming Scanned Letter')
                    : t('አዲስ ገቢ ደብዳቤ መዝግብ', 'Log Incoming Letter')}
                </h4>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {letterOrigin === 'internal' && (
                  <button
                    type="button"
                    onClick={() => setShowComposePreview((v) => !v)}
                    data-hover-info={t('የውስጥ ደብዳቤውን በሙሉ ቅርጽ በጎን ያሳያል / ይደብቃል', 'Toggle live formatted letter preview')}
                    className={`px-3 py-1.5 rounded-xl text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer transition whitespace-nowrap ${
                      showComposePreview
                        ? 'bg-amber-400 text-slate-950'
                        : 'bg-slate-800 hover:bg-slate-700 text-white border border-slate-700'
                    }`}
                  >
                    <Eye className="w-3.5 h-3.5" />
                    <span>{showComposePreview ? t('ቅድመ-እይታ ዝጋ', 'Hide Preview') : t('ሙሉ ደብዳቤ እይታ', 'Live Letter View')}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setIsFormOpen(false)}
                  className="w-9 h-9 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 flex items-center justify-center cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div className="overflow-y-auto flex-1">
              <div
                className={`p-4 sm:p-5 grid gap-5 ${
                  showComposePreview ? 'grid-cols-1 lg:grid-cols-12' : 'grid-cols-1'
                }`}
              >
                {/* Left / Main Form */}
                <div
                  className={`space-y-3.5 text-xs ${
                    showComposePreview ? 'lg:col-span-6' : ''
                  }`}
                >
                  {/* Direction + Origin Selectors */}
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setDirection('outgoing');
                        if (editingId === null) {
                          setRefNo(suggestNextRefNo(records, 'outgoing', currentYear));
                        }
                        if (isSpiritualSubordinatePage && letterOrigin === 'internal') {
                          setSenderOrRecipient('ለመንፈሳዊ ዘርፍ ጉባኤ (Spiritual Council)');
                          setTargetUnitId('spiritual_council');
                          setStatus('routed');
                        }
                      }}
                      className={`min-h-[42px] px-3 py-2 rounded-xl border font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer transition ${
                        direction === 'outgoing'
                          ? 'bg-blue-900 text-white border-blue-900'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      <ArrowUpRight className="w-4 h-4" />
                      <span>{t('ወጪ ደብዳቤ', 'Outgoing Letter')}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setDirection('incoming');
                        if (editingId === null) {
                          setRefNo(suggestNextRefNo(records, 'incoming', currentYear));
                        }
                      }}
                      className={`min-h-[42px] px-3 py-2 rounded-xl border font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer transition ${
                        direction === 'incoming'
                          ? 'bg-emerald-700 text-white border-emerald-700'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      <ArrowDownLeft className="w-4 h-4" />
                      <span>{t('ገቢ ደብዳቤ', 'Incoming Letter')}</span>
                    </button>
                  </div>

                  {/* Origin Switch: Internal Letter vs External/Scanned */}
                  <div className="grid grid-cols-2 gap-2 rounded-xl bg-slate-100 p-1 border border-slate-200">
                    <button
                      type="button"
                      onClick={() => {
                        setLetterOrigin('internal');
                        if (
                          isSpiritualSubordinatePage &&
                          direction === 'outgoing'
                        ) {
                          setSenderOrRecipient('ለመንፈሳዊ ዘርፍ ጉባኤ (Spiritual Council)');
                          setTargetUnitId('spiritual_council');
                          setStatus('routed');
                        }
                      }}
                      className={`py-1.5 px-2.5 rounded-lg font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer transition ${
                        letterOrigin === 'internal'
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      <Building2 className="w-3.5 h-3.5" />
                      <span>{t('የውስጥ ደብዳቤ (Internal)', 'Internal Letter')}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setLetterOrigin('external');
                        setShowComposePreview(false);
                      }}
                      className={`py-1.5 px-2.5 rounded-lg font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer transition ${
                        letterOrigin === 'external'
                          ? 'bg-amber-600 text-white shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      <ScanLine className="w-3.5 h-3.5" />
                      <span>
                        {direction === 'incoming'
                          ? t('ከውጭ ገቢ (ስካን)', 'External Incoming (Scan)')
                          : t('ወደ ውጭ የሚላክ (External)', 'External Outgoing')}
                      </span>
                    </button>
                  </div>

                  {isSpiritualSubordinatePage &&
                    direction === 'outgoing' &&
                    letterOrigin === 'internal' && (
                      <div className="rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-2 text-[11px] font-bold text-indigo-950 flex items-start gap-1.5">
                        <ShieldCheck className="w-4 h-4 text-indigo-700 shrink-0 mt-0.5" />
                        <span>
                          {t(
                            'ከመንፈሳዊ ዘርፍ ስር ያሉ ክፍሎች የውስጥ ደብዳቤያቸውን ለመንፈሳዊ ዘርፍ ጉባኤ ብቻ ያቀርባሉ። ወደ ስራ አስፈጻሚ የሚያስተላልፈው መንፈሳዊ ዘርፍ ብቻ ነው።',
                            'Internal letters from Spiritual sub-units go exclusively to Spiritual Council.'
                          )}
                        </span>
                      </div>
                    )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block font-extrabold text-slate-700 mb-1">
                        {t('የደብዳቤ ቁጥር (Ref No.)', 'Reference Number')}
                      </label>
                      <input
                        type="text"
                        required
                        value={refNo}
                        onChange={(e) => setRefNo(e.target.value)}
                        className="w-full min-h-[40px] px-3 py-2 border border-slate-300 rounded-xl font-mono font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-700"
                      />
                    </div>
                    <div>
                      <label className="block font-extrabold text-slate-700 mb-1">
                        {t('ሁኔታ', 'Status')}
                      </label>
                      <select
                        value={status}
                        onChange={(e) => setStatus(e.target.value as 'open' | 'routed' | 'filed')}
                        className="w-full min-h-[40px] px-3 py-2 border border-slate-300 rounded-xl font-bold text-slate-900 bg-white cursor-pointer"
                      >
                        <option value="filed">{t('ተመዝግቧል / ተቀምጧል', 'Filed')}</option>
                        <option value="routed">{t('ለሚመለከተው ተላልፏል', 'Routed')}</option>
                        <option value="open">{t('ክፍት (ምላሽ/ክትትል የሚሻ)', 'Open / Pending')}</option>
                      </select>
                    </div>
                  </div>

                  <div>
                    <label className="block font-extrabold text-slate-700 mb-1">
                      {t('ቀን (በኢትዮጵያና ግርጎሪያን)', 'Date (Ethiopian & Gregorian)')}
                    </label>
                    <DualDateInput value={date} onChange={setDate} compact />
                  </div>

                  {/* Structured "ለማን" / "ከማን" Selector + Custom Field */}
                  <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/70 p-3">
                    <div>
                      <label className="block font-extrabold text-slate-800 mb-1">
                        {direction === 'outgoing'
                          ? t(
                              'ለማን (ምርጫ ዝርዝር፦ ከስር ላሉት፣ ለበላይ መዋቅር፣ ለመንግሥት፣ ለድርጅቶች)',
                              'To Whom (Select Category & Recipient)'
                            )
                          : t('ከማን / የላከው አካል ምርጫ (አማራጭ)', 'Quick Pick Sender (Optional)')}
                      </label>
                      <select
                        value={selectedRecipientPreset}
                        disabled={
                          isSpiritualSubordinatePage &&
                          direction === 'outgoing' &&
                          letterOrigin === 'internal'
                        }
                        onChange={(e) => {
                          const pickedId = e.target.value;
                          setSelectedRecipientPreset(pickedId);
                          for (const grp of recipientGroups) {
                            const found = grp.options.find((opt) => opt.id === pickedId);
                            if (found) {
                              setSenderOrRecipient(found.labelAm);
                              setRecipientCategory(found.category);
                              setTargetUnitId(found.targetUnitId || '');
                              if (
                                found.category === 'government' ||
                                found.category === 'upper_structure' ||
                                found.category === 'organization'
                              ) {
                                setCategory('ውጫዊ / መንግሥታዊ');
                              }
                              break;
                            }
                          }
                        }}
                        className="w-full min-h-[40px] px-3 py-2 border border-slate-300 rounded-xl font-bold text-slate-900 bg-white cursor-pointer disabled:bg-slate-100"
                      >
                        <option value="">
                          {t('— ከዝርዝሩ ይምረጡ ወይም ከታች በእጅ ይጻፉ —', '— Choose from grouped list or type below —')}
                        </option>
                        {recipientGroups.map((grp) => (
                          <optgroup key={grp.category} label={grp.groupLabelAm}>
                            {grp.options.map((opt) => (
                              <option key={opt.id} value={opt.id}>
                                {opt.labelAm}
                              </option>
                            ))}
                          </optgroup>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block font-extrabold text-slate-700 mb-1">
                        {direction === 'outgoing'
                          ? t('ለማን (የተላከለት አካል ስም) *', 'Recipient Organization / Person *')
                          : t('የላከው አካል / ድርጅት ስም *', 'Sender Organization / Person *')}
                      </label>
                      <input
                        type="text"
                        required
                        readOnly={
                          isSpiritualSubordinatePage &&
                          direction === 'outgoing' &&
                          letterOrigin === 'internal'
                        }
                        value={senderOrRecipient}
                        onChange={(e) => setSenderOrRecipient(e.target.value)}
                        placeholder={
                          direction === 'outgoing'
                            ? t('ለምሳሌ፦ ለብርብር ከተማ አስተዳደር / ለደቡብ ምዕራብ ቀጠና...', 'e.g. City Admin / Zonal Office...')
                            : t('ለምሳሌ፦ ከወረዳ ፍትሕ ጽ/ቤት / ከዋናው ጽ/ቤት...', 'e.g. Government Office / Head Office...')
                        }
                        className="w-full min-h-[40px] px-3 py-2 border border-slate-300 rounded-xl font-semibold text-slate-900 bg-white read-only:bg-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-700"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block font-extrabold text-slate-700 mb-1">
                      {t('የደብዳቤው ርዕስ / ጉዳይ *', 'Subject / Summary *')}
                    </label>
                    <input
                      type="text"
                      required
                      value={subject}
                      onChange={(e) => setSubject(e.target.value)}
                      placeholder={t('ዋናው የደብዳቤው ጉዳይ...', 'Main subject of the letter...')}
                      className="w-full min-h-[40px] px-3 py-2 border border-slate-300 rounded-xl font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-700"
                    />
                  </div>

                  {/* Full Internal Letter Body Editor */}
                  {letterOrigin === 'internal' && (
                    <div>
                      <div className="flex items-center justify-between gap-2 mb-1">
                        <label className="font-extrabold text-slate-700">
                          {t('የውስጥ ደብዳቤው ሙሉ ጽሑፍ (Body)', 'Full Internal Letter Body')}
                        </label>
                        {!showComposePreview && (
                          <button
                            type="button"
                            onClick={() => setShowComposePreview(true)}
                            className="text-[11px] font-extrabold text-blue-800 hover:underline cursor-pointer"
                          >
                            {t('በሙሉ ደብዳቤ እይታ ክፈት →', 'Show Live Preview →')}
                          </button>
                        )}
                      </div>
                      <textarea
                        rows={5}
                        value={letterBody}
                        onChange={(e) => setLetterBody(e.target.value)}
                        placeholder={t(
                          'የውስጥ ደብዳቤውን ሙሉ መልዕክት እዚህ ይጻፉ... ከላይ "ሙሉ ደብዳቤ እይታ" በመጫን ደብዳቤውን እያዩ ማስተካከል ይችላሉ።',
                          'Write the full internal letter content here...'
                        )}
                        className="w-full px-3 py-2 border border-slate-300 rounded-xl font-medium text-slate-900 leading-relaxed focus:outline-none focus:ring-2 focus:ring-blue-700"
                      />
                    </div>
                  )}

                  {/* Dedicated External Incoming Scan / Attachment Upload Zone */}
                  <div
                    className={`rounded-xl border p-3.5 space-y-2.5 ${
                      direction === 'incoming' || letterOrigin === 'external'
                        ? 'border-amber-300 bg-amber-50/70'
                        : 'border-slate-200 bg-slate-50/60'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="font-extrabold text-slate-900 inline-flex items-center gap-1.5">
                          <ScanLine className="w-4 h-4 text-amber-700 shrink-0" />
                          <span>
                            {direction === 'incoming'
                              ? t(
                                  'ከውጭ ገቢ የሆነ ደብዳቤ ስካን ማስቀመጫ (PDF / ምስል / ካሜራ)',
                                  'External Incoming Letter Scan Storage (PDF / Image / Camera)'
                                )
                              : t(
                                  'የደብዳቤው ስካን / አባሪ ፋይል (አማራጭ)',
                                  'Scanned Letter / PDF (Optional)'
                                )}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-600 mt-0.5">
                          {t(
                            'በስካነር ወይም በስልክ ካሜራ የተነሳውን ደብዳቤ እስከ 12MB ድረስ እዚህ ያስቀምጡ።',
                            'Upload scanned image or PDF (up to 12MB).'
                          )}
                        </p>
                      </div>
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept="image/*,application/pdf,.doc,.docx"
                        onChange={handleAttachmentPicked}
                        className="hidden"
                      />
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                      >
                        <Upload className="w-3.5 h-3.5" />
                        <span>
                          {attachmentName
                            ? t('ስካን ቀይር', 'Replace Scan')
                            : t('ስካን / PDF አስገባ', 'Upload Scan / PDF')}
                        </span>
                      </button>
                    </div>

                    {attachmentName && (
                      <div className="space-y-2 bg-white border border-slate-200 rounded-xl p-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-slate-800 truncate inline-flex items-center gap-1.5">
                            <Paperclip className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                            <span>{attachmentName}</span>
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              setAttachmentName('');
                              setPendingAttachmentDataUrl('');
                              setScanMimeType('');
                            }}
                            className="text-rose-600 hover:text-rose-800 text-[11px] font-bold cursor-pointer shrink-0"
                          >
                            {t('አስወግድ', 'Remove')}
                          </button>
                        </div>
                        {pendingAttachmentDataUrl.startsWith('data:image/') && (
                          <img
                            src={pendingAttachmentDataUrl}
                            alt={attachmentName}
                            className="max-h-48 w-auto rounded-lg border border-slate-200 object-contain mx-auto"
                          />
                        )}
                      </div>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <div>
                      <label className="block font-extrabold text-slate-700 mb-1">
                        {t('ምድብ', 'Category')}
                      </label>
                      <select
                        value={category}
                        onChange={(e) => setCategory(e.target.value)}
                        className="w-full min-h-[40px] px-2.5 py-1.5 border border-slate-300 rounded-xl font-bold text-slate-800 bg-white cursor-pointer"
                      >
                        {LETTER_CATEGORIES.map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block font-extrabold text-slate-700 mb-1">
                        {t('መላኪያ/መቀበያ መንገድ', 'Channel')}
                      </label>
                      <select
                        value={deliveryChannel}
                        onChange={(e) => setDeliveryChannel(e.target.value)}
                        className="w-full min-h-[40px] px-2.5 py-1.5 border border-slate-300 rounded-xl font-bold text-slate-800 bg-white cursor-pointer"
                      >
                        {DELIVERY_CHANNELS.map((ch) => (
                          <option key={ch} value={ch}>
                            {ch}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block font-extrabold text-slate-700 mb-1">
                        {t('ያስተናገደው ስም', 'Handled By')}
                      </label>
                      <input
                        type="text"
                        value={handledBy}
                        onChange={(e) => setHandledBy(e.target.value)}
                        placeholder={t('የመዘገበው ስም', 'Recorded by')}
                        className="w-full min-h-[40px] px-2.5 py-1.5 border border-slate-300 rounded-xl font-semibold text-slate-900"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block font-extrabold text-slate-700 mb-1">
                      {t('ተጨማሪ ማስታወሻ (አማራጭ)', 'Notes (Optional)')}
                    </label>
                    <textarea
                      rows={2}
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      placeholder={t('ተጨማሪ ዝርዝር ወይም መምሪያ...', 'Additional details...')}
                      className="w-full px-3 py-2 border border-slate-300 rounded-xl font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-700"
                    />
                  </div>

                  {formError && (
                    <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 font-bold text-rose-800">
                      {formError}
                    </div>
                  )}
                </div>

                {/* Right Column: Live Internal Letter Preview Sheet */}
                {showComposePreview && letterOrigin === 'internal' && (
                  <div className="lg:col-span-6 bg-slate-100 rounded-2xl border border-slate-200 p-4 overflow-y-auto">
                    <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5 shadow-xs min-h-[440px] text-slate-900">
                      <div className="border-b-2 border-slate-900 pb-3 text-center">
                        <div className="text-[10px] font-bold tracking-wide text-slate-500 uppercase">
                          Ethiopian Kale Heywet Church · Birbir Town
                        </div>
                        <h5 className="text-sm font-extrabold text-slate-950 mt-0.5">
                          የኢትዮጵያ ቃለ ሕይወት ቤተ ክርስቲያን — የብርብር ከተማ አጥቢያ
                        </h5>
                        <div className="text-[11px] font-bold text-blue-900 mt-0.5">
                          {pageLabelAm} · {direction === 'outgoing' ? 'ወጪ የውስጥ ደብዳቤ' : 'ገቢ የውስጥ ደብዳቤ'}
                        </div>
                      </div>

                      <div className="flex items-start justify-between gap-3 text-xs">
                        <div>
                          <span className="font-bold text-slate-500">
                            {direction === 'outgoing' ? 'ለ፦ ' : 'ከ፦ '}
                          </span>
                          <span className="font-extrabold text-slate-950">
                            {senderOrRecipient.trim() || '____________________'}
                          </span>
                        </div>
                        <div className="text-right space-y-0.5 shrink-0">
                          <div className="font-mono font-bold text-slate-800">
                            ቁጥር፦ {refNo || '---'}
                          </div>
                          <div className="text-[11px] text-slate-600">
                            ቀን፦ {formatDualDateText(date)}
                          </div>
                        </div>
                      </div>

                      <div className="text-center">
                        <span className="inline-block text-xs sm:text-sm font-extrabold border-b-2 border-slate-900 pb-0.5">
                          ጉዳዩ፦ {subject.trim() || 'የደብዳቤው ርዕስ እዚህ ይታያል'}
                        </span>
                      </div>

                      <div className="text-xs leading-relaxed whitespace-pre-wrap text-slate-800 min-h-[160px]">
                        {letterBody.trim() ||
                          notes.trim() ||
                          t(
                            'በግራ በኩል ባለው ሳጥን ውስጥ የደብዳቤውን ሙሉ ጽሑፍ ሲጽፉ እዚህ በቀጥታ ይታያል።',
                            'Type the letter body on the left to see it formatted live here.'
                          )}
                      </div>

                      <div className="pt-6 border-t border-slate-200 flex items-end justify-between text-[11px] text-slate-600">
                        <div>ያዘጋጀው፦ {handledBy || currentActor.labelAm}</div>
                        <div className="text-right">
                          <div className="font-bold text-slate-800">ከሰላምታ ጋር</div>
                          <div className="mt-4 border-t border-slate-400 pt-1">
                            {pageLabelAm}
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>

            <div className="px-4 sm:px-5 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setIsFormOpen(false)}
                className="min-h-[42px] px-4 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-xs font-bold text-slate-700 cursor-pointer"
              >
                {t('ተው', 'Cancel')}
              </button>
              <button
                type="submit"
                className="min-h-[42px] px-5 py-2 rounded-xl bg-blue-900 hover:bg-blue-800 text-white text-xs font-extrabold cursor-pointer"
              >
                {editingId !== null
                  ? t('ለውጡን አስቀምጥ', 'Save Changes')
                  : t('በመዝገብ አስቀምጥ', 'Save to Registry')}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Full Internal Letter Viewer + Convenient Inline Edit Modal */}
      {viewingLetter && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-[1px] flex items-center justify-center p-3 sm:p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-4xl bg-white rounded-2xl border border-slate-200 shadow-2xl overflow-hidden flex flex-col max-h-[94dvh]">
            <div className="px-4 sm:px-5 py-3 bg-slate-900 text-white flex flex-wrap items-center justify-between gap-2 print:hidden">
              <div className="min-w-0">
                <div className="text-[11px] font-bold text-amber-300 truncate">
                  {pageLabelsMap?.[viewingLetter.pageScopeKey] || pageLabelAm} · {viewingLetter.refNo}
                </div>
                <h4 className="text-sm font-extrabold truncate">{viewingLetter.subject}</h4>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {(viewingLetter.pageScopeKey === pageScopeKey || currentActor.isAdmin) && (
                  <button
                    type="button"
                    onClick={() => setIsInlineEditingInViewer((v) => !v)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                      isInlineEditingInViewer
                        ? 'bg-amber-400 text-slate-950'
                        : 'bg-blue-700 hover:bg-blue-600 text-white'
                    }`}
                  >
                    <Edit2 className="w-3.5 h-3.5" />
                    <span>
                      {isInlineEditingInViewer
                        ? t('እይታውን ብቻ አሳይ', 'Back to View')
                        : t('ደብዳቤውን አስተካክል', 'Edit Letter')}
                    </span>
                  </button>
                )}
                {(viewingLetter.pageScopeKey === pageScopeKey || currentActor.isAdmin) && (
                  <button
                    type="button"
                    onClick={() => {
                      const target = viewingLetter;
                      setViewingLetter(null);
                      openEditModal(target);
                    }}
                    className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-100 border border-slate-700 text-xs font-bold cursor-pointer whitespace-nowrap"
                  >
                    {t('ሙሉ ቅጽ ክፈት', 'Full Form')}
                  </button>
                )}
                {canForwardToExecutive &&
                  viewingLetter.routingStage !== 'forwarded_to_executive' &&
                  (viewingLetter.routingStage === 'submitted_to_spiritual' ||
                    viewingLetter.routedToUnitId === 'spiritual_council' ||
                    viewingLetter.targetUnitId === 'spiritual_council') && (
                    <button
                      type="button"
                      onClick={() => handleForwardLetterToExecutive(viewingLetter)}
                      className="px-3 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>{t('ወደ ስራ አስፈጻሚ አስተላልፍ', 'Forward to Executive')}</span>
                    </button>
                  )}
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="px-2.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>{t('አትም', 'Print')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setViewingLetter(null)}
                  className="p-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="p-4 sm:p-6 overflow-y-auto bg-slate-100 flex-1 space-y-4">
              {isInlineEditingInViewer ? (
                <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3 text-xs">
                  <div className="font-extrabold text-slate-900 text-sm">
                    {t('የውስጥ ደብዳቤ ፈጣን ማስተካከያ', 'Quick Edit Internal Letter')}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">
                        {t('ለማን / ከማን', 'Recipient / Sender')}
                      </label>
                      <input
                        type="text"
                        value={viewerDraftRecipient}
                        onChange={(e) => setViewerDraftRecipient(e.target.value)}
                        className="w-full px-3 py-2 border border-slate-300 rounded-xl font-bold text-slate-900"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">
                        {t('ጉዳዩ / ርዕስ', 'Subject')}
                      </label>
                      <input
                        type="text"
                        value={viewerDraftSubject}
                        onChange={(e) => setViewerDraftSubject(e.target.value)}
                        className="w-full px-3 py-2 border border-slate-300 rounded-xl font-bold text-slate-900"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">
                      {t('የደብዳቤው ሙሉ ጽሑፍ', 'Full Letter Body')}
                    </label>
                    <textarea
                      rows={8}
                      value={viewerDraftBody}
                      onChange={(e) => setViewerDraftBody(e.target.value)}
                      className="w-full px-3 py-2.5 border border-slate-300 rounded-xl leading-relaxed text-slate-900"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">
                      {t('ማስታወሻ', 'Notes')}
                    </label>
                    <input
                      type="text"
                      value={viewerDraftNotes}
                      onChange={(e) => setViewerDraftNotes(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-300 rounded-xl text-slate-900"
                    />
                  </div>
                  <div className="flex justify-end gap-2 pt-2">
                    <button
                      type="button"
                      onClick={() => setIsInlineEditingInViewer(false)}
                      className="px-4 py-2 rounded-xl border border-slate-300 bg-white text-slate-700 font-bold cursor-pointer"
                    >
                      {t('ተው', 'Cancel')}
                    </button>
                    <button
                      type="button"
                      onClick={handleSaveViewerInlineEdit}
                      className="px-5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-600 text-white font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      <span>{t('ለውጡን አስቀምጥ', 'Save Letter Changes')}</span>
                    </button>
                  </div>
                </div>
              ) : (
                <div className="bg-white border border-slate-200 rounded-xl p-6 sm:p-10 max-w-3xl mx-auto shadow-xs space-y-6 text-slate-900">
                  {/* Letterhead */}
                  <div className="border-b-2 border-slate-900 pb-4 text-center">
                    <div className="text-[11px] font-bold tracking-wide text-slate-500 uppercase">
                      Ethiopian Kale Heywet Church · Birbir Town Local Church
                    </div>
                    <h2 className="text-base sm:text-lg font-extrabold text-slate-950 mt-0.5">
                      የኢትዮጵያ ቃለ ሕይወት ቤተ ክርስቲያን — የብርብር ከተማ አጥቢያ
                    </h2>
                    <div className="text-xs font-bold text-blue-900 mt-1">
                      {pageLabelsMap?.[viewingLetter.pageScopeKey] || pageLabelAm} ·{' '}
                      {viewingLetter.letterOrigin === 'external'
                        ? t('ከውጭ ገቢ / ውጫዊ ደብዳቤ', 'External Letter')
                        : t('የውስጥ ደብዳቤ', 'Internal Official Letter')}
                    </div>
                  </div>

                  {/* Metadata Row */}
                  <div className="flex flex-wrap items-start justify-between gap-4 text-xs">
                    <div className="space-y-1">
                      <div>
                        <span className="font-bold text-slate-500">
                          {viewingLetter.direction === 'outgoing' ? 'ለ፦ ' : 'ከ፦ '}
                        </span>
                        <span className="font-extrabold text-sm text-slate-950">
                          {viewingLetter.senderOrRecipient}
                        </span>
                      </div>
                      {viewingLetter.routingStage === 'submitted_to_spiritual' && (
                        <div className="text-[11px] font-bold text-indigo-800">
                          መስመር፦ ለመንፈሳዊ ዘርፍ ጉባኤ የቀረበ
                        </div>
                      )}
                      {viewingLetter.routingStage === 'forwarded_to_executive' && (
                        <div className="text-[11px] font-bold text-amber-800">
                          መስመር፦ በመንፈሳዊ ዘርፍ ተገምግሞ ወደ ስራ አስፈጻሚ የተላለፈ
                        </div>
                      )}
                    </div>
                    <div className="text-right space-y-1">
                      <div className="font-mono font-bold text-slate-900">
                        የደብዳቤ ቁጥር፦ {viewingLetter.refNo}
                      </div>
                      <div className="text-slate-700 font-semibold">
                        ቀን፦ {formatDualDateText(viewingLetter.date)}
                      </div>
                    </div>
                  </div>

                  {/* Subject */}
                  <div className="text-center">
                    <span className="inline-block text-sm sm:text-base font-extrabold border-b-2 border-slate-900 pb-1">
                      ጉዳዩ፦ {viewingLetter.subject}
                    </span>
                  </div>

                  {/* Body */}
                  <div className="text-xs sm:text-sm leading-relaxed whitespace-pre-wrap text-slate-800 min-h-[120px]">
                    {viewingLetter.letterBody ||
                      viewingLetter.notes ||
                      t('ሙሉ የደብዳቤ ጽሑፍ አልተጻፈም — ከላይ "ደብዳቤውን አስተካክል" በመጫን መጻፍ ይችላሉ።', 'No full body text yet — click Edit Letter above to compose.')}
                  </div>

                  {/* Scanned External File Embedded Preview */}
                  {viewingLetterAttachmentUrl && (
                    <div className="border border-slate-200 rounded-xl p-3 bg-slate-50 space-y-2">
                      <div className="text-xs font-extrabold text-slate-700 flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5">
                          <ScanLine className="w-4 h-4 text-amber-700" />
                          <span>{viewingLetter.attachmentName || t('የተያያዘ ስካን', 'Scanned Attachment')}</span>
                        </span>
                        <a
                          href={viewingLetterAttachmentUrl}
                          download={viewingLetter.attachmentName || 'letter_scan'}
                          className="text-blue-800 hover:underline inline-flex items-center gap-1"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>{t('አውርድ', 'Download')}</span>
                        </a>
                      </div>
                      {viewingLetterAttachmentUrl.startsWith('data:image/') ? (
                        <img
                          src={viewingLetterAttachmentUrl}
                          alt={viewingLetter.attachmentName || 'Scan'}
                          className="max-h-[420px] w-auto mx-auto rounded-lg border border-slate-200 bg-white object-contain"
                        />
                      ) : viewingLetterAttachmentUrl.startsWith('data:application/pdf') ? (
                        <iframe
                          src={viewingLetterAttachmentUrl}
                          title={viewingLetter.attachmentName || 'Scan PDF'}
                          className="w-full h-[380px] rounded-lg border border-slate-200 bg-white"
                        />
                      ) : null}
                    </div>
                  )}

                  {/* Visible Signatures on the Letter */}
                  {(viewingLetter.letterSignatures || []).length > 0 && (
                    <div className="pt-4 border-t border-slate-200 space-y-2">
                      <div className="text-[11px] font-extrabold text-slate-500">
                        {t('በደብዳቤው ላይ የገቡ ፊርማዎች', 'Signatures on Letter')}
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        {(viewingLetter.letterSignatures || [])
                          .filter(
                            (sig) =>
                              currentActor.isAdmin ||
                              sig.signerScopeKey === currentActor.scopeKey
                          )
                          .map((sig) => (
                            <div
                              key={sig.id}
                              className="border border-slate-200 rounded-xl p-2.5 flex items-center justify-between gap-2 text-xs"
                            >
                              <div>
                                <div className="font-extrabold text-slate-900">
                                  {sig.signerUnitOrRoleLabel}
                                </div>
                                <div className="font-semibold text-slate-700">{sig.signerName}</div>
                                <div className="text-[10px] text-slate-500">
                                  <DualDateBadge value={sig.signedAt} mode="inline" />
                                </div>
                              </div>
                              <img
                                src={sig.signatureDataUrl}
                                alt={sig.signerName}
                                className="h-10 w-24 object-contain border border-slate-200 rounded bg-white px-1"
                              />
                            </div>
                          ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Attachment Preview Modal */}
      {previewFile && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/70 flex items-center justify-center p-4 print:hidden"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-3xl bg-white rounded-2xl border border-slate-200 shadow-2xl overflow-hidden flex flex-col max-h-[90dvh]">
            <div className="px-4 py-3 bg-slate-900 text-white flex items-center justify-between gap-3">
              <span className="text-xs font-extrabold truncate">{previewFile.name}</span>
              <div className="flex items-center gap-2 shrink-0">
                <a
                  href={previewFile.dataUrl}
                  download={previewFile.name}
                  className="px-3 py-1.5 rounded-lg bg-blue-700 hover:bg-blue-600 text-white text-xs font-bold inline-flex items-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>{t('አውርድ', 'Download')}</span>
                </a>
                <button
                  type="button"
                  onClick={() => setPreviewFile(null)}
                  className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <div className="p-4 overflow-auto flex-1 bg-slate-100 flex items-center justify-center">
              {previewFile.dataUrl.startsWith('data:image/') ? (
                <img
                  src={previewFile.dataUrl}
                  alt={previewFile.name}
                  className="max-w-full max-h-[70dvh] rounded-lg border border-slate-200 bg-white object-contain"
                />
              ) : previewFile.dataUrl.startsWith('data:application/pdf') ? (
                <iframe
                  src={previewFile.dataUrl}
                  title={previewFile.name}
                  className="w-full h-[68dvh] rounded-lg border border-slate-200 bg-white"
                />
              ) : (
                <div className="text-center space-y-2 p-6">
                  <FileText className="w-10 h-10 text-slate-400 mx-auto" />
                  <p className="text-xs font-bold text-slate-700">{previewFile.name}</p>
                  <a
                    href={previewFile.dataUrl}
                    download={previewFile.name}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-900 text-white text-xs font-bold"
                  >
                    <Download className="w-4 h-4" />
                    <span>{t('ፋይሉን አውርድ', 'Download File')}</span>
                  </a>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
