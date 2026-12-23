import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Activity,
  Check,
  Copy,
  Cpu,
  Dices,
  Download,
  KeyRound,
  Link2,
  Lock,
  LogOut,
  MessageSquare,
  Moon,
  Music2,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  ShieldAlert,
  ShieldCheck,
  Sun,
  Trash2,
  UserPlus,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { useAdminRealtime } from '../hooks/useAdminRealtime';
import type { AppLanguage } from '../lib/i18n';
import { downloadRsvpPdfReport } from '../lib/pdf-export';
import { releaseScrollLock } from '../lib/scroll-lock';
import { AdminMusicPlayer } from './AdminMusicPlayer';
import { CreditsEditor } from './CreditsEditor';
import { FrontPageEditor } from './FrontPageEditor';
import { AdminHamburgerMenu } from './AdminHamburgerMenu';
import { HamburgerMenu } from './HamburgerMenu';
import { PostCountAvatar } from './PostCountAvatar';
import type {
  AccessRequestDTO,
  GuestDTO,
  GuestRole,
  GuestTier,
  RecoveryBinItemDTO,
  ServerComponentDTO,
  SiteRuntimeStateDTO,
  UserReportDTO,
  WeddingSettingsDTO,
} from '../types/wedding';
import vineyardEstateImg from '../assets/images/wedding_vineyard_estate_1794661586460.jpg';

export type AdminTab =
  | 'guests'
  | 'requests'
  | 'responses'
  | 'reports'
  | 'recovery'
  | 'music'
  | 'server'
  | 'runtime'
  | 'frontpage'
  | 'credits';

interface AdminDashboardProps {
  token: string | null;
  adminEmail: string | null;
  settings: WeddingSettingsDTO;
  initialTab?: AdminTab;
  isDark: boolean;
  language?: AppLanguage;
  onToggleTheme: () => void;
  onSettingsUpdated: (settings: WeddingSettingsDTO) => void;
  onRequestAuth: () => void;
  onExitToPortal: () => void;
  onNavigatePath?: (path: string) => void;
  onSignOut: () => void;
}

type StatusFilter =
  | 'all'
  | 'invited'
  | 'vip'
  | 'admin'
  | 'developer'
  | 'attending'
  | 'declined'
  | 'pending'
  | 'blacklist';

type UnifiedGuestOption =
  | 'whitelist:normal'
  | 'unknown:normal'
  | 'blacklist:normal'
  | 'whitelist:vip'
  | 'whitelist:admin'
  | 'whitelist:developer';

function encodeUnifiedStatus(tier: GuestTier, role?: GuestRole): UnifiedGuestOption {
  if (tier === 'blacklist') return 'blacklist:normal';
  if (tier === 'unknown') return 'unknown:normal';
  if (role === 'vip') return 'whitelist:vip';
  if (role === 'admin') return 'whitelist:admin';
  if (role === 'developer') return 'whitelist:developer';
  return 'whitelist:normal';
}

function decodeUnifiedStatus(value: UnifiedGuestOption): { tier: GuestTier; role: GuestRole } {
  const [tier, role] = value.split(':') as [GuestTier, GuestRole];
  return {
    tier: ['whitelist', 'unknown', 'blacklist'].includes(tier) ? tier : 'whitelist',
    role: ['normal', 'vip', 'admin', 'developer'].includes(role) ? role : 'normal',
  };
}

function randomSixDigitCode(): string {
  return String(Math.floor(100000 + Math.random() * 900000));
}

export function AdminDashboard({
  token,
  adminEmail,
  settings,
  initialTab = 'guests',
  isDark,
  language = 'en',
  onToggleTheme,
  onSettingsUpdated,
  onRequestAuth,
  onExitToPortal,
  onNavigatePath,
  onSignOut,
}: AdminDashboardProps) {
  const {
    snapshot,
    connectionState,
    loading,
    error,
    liveNotice,
    dismissNotice,
    highlightedGuestIds,
    highlightedRequestIds,
    manualRefresh,
  } = useAdminRealtime(token, onSettingsUpdated);

  const [activeTab, setActiveTab] = useState<AdminTab>(initialTab);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [venueImageError, setVenueImageError] = useState(false);

  useEffect(() => {
    releaseScrollLock('guest-gate');
    releaseScrollLock('hamburger-menu');
  }, []);

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  // Add Guest form (First or Last Name + 6-Digit Unique Code + Unified Status/Role)
  const [newName, setNewName] = useState('');
  const [newInviteCode, setNewInviteCode] = useState<string>(() => randomSixDigitCode());
  const [newUnifiedStatus, setNewUnifiedStatus] = useState<UnifiedGuestOption>('whitelist:normal');
  const [newAdminMsg, setNewAdminMsg] = useState('');
  const [newPasscode, setNewPasscode] = useState('');
  const [newBypassPasscode, setNewBypassPasscode] = useState(false);
  const [addGuestSuccessBanner, setAddGuestSuccessBanner] = useState<string | null>(null);
  const [addingGuest, setAddingGuest] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [copiedGuestLinkId, setCopiedGuestLinkId] = useState<number | null>(null);
  const [regeneratingCodeId, setRegeneratingCodeId] = useState<number | null>(null);

  // User Reports, 48h Recovery Bin, Server Components, and Developer Runtime State
  const [reports, setReports] = useState<UserReportDTO[]>([]);
  const [reportsLoading, setReportsLoading] = useState(false);
  const [reportFilter, setReportFilter] = useState<
    'all' | 'open' | 'reviewing' | 'resolved' | 'dismissed' | 'false_report'
  >('all');
  const [replyDrafts, setReplyDrafts] = useState<Record<number, string>>({});
  const [statusDrafts, setStatusDrafts] = useState<Record<number, UserReportDTO['status']>>({});
  const [replyingReportId, setReplyingReportId] = useState<number | null>(null);

  const [recoveryItems, setRecoveryItems] = useState<RecoveryBinItemDTO[]>([]);
  const [recoveryLoading, setRecoveryLoading] = useState(false);
  const [recoveryBusyId, setRecoveryBusyId] = useState<number | null>(null);
  const [recoveryNotice, setRecoveryNotice] = useState<string | null>(null);

  const [serverComponents, setServerComponents] = useState<ServerComponentDTO[]>([]);
  const [serverLoading, setServerLoading] = useState(false);
  const [updatingServerSlug, setUpdatingServerSlug] = useState<string | null>(null);
  const [serverNoteDrafts, setServerNoteDrafts] = useState<Record<string, string>>({});

  const [runtimeState, setRuntimeState] = useState<SiteRuntimeStateDTO | null>(null);
  const [runtimeSaving, setRuntimeSaving] = useState(false);
  const [globalMessageDraft, setGlobalMessageDraft] = useState('');
  const [globalMessageNotice, setGlobalMessageNotice] = useState<string | null>(null);

  // Edit Guest Messages & 4-Digit Passcode modal
  const [editingGuest, setEditingGuest] = useState<GuestDTO | null>(null);
  const [editMessageValue, setEditMessageValue] = useState('');
  const [editDevMessageValue, setEditDevMessageValue] = useState('');
  const [editDevMessageMode, setEditDevMessageMode] = useState<'message' | 'popup'>('message');
  const [editDevPopupHeadline, setEditDevPopupHeadline] = useState('');
  const [editPasscodeInput, setEditPasscodeInput] = useState('');
  const [passcodeBusy, setPasscodeBusy] = useState(false);
  const [passcodeNotice, setPasscodeNotice] = useState<string | null>(null);
  const [savingMessage, setSavingMessage] = useState(false);

  // Reject Request modal (optional custom message)
  const [rejectingRequest, setRejectingRequest] = useState<AccessRequestDTO | null>(null);
  const [rejectAdminMsg, setRejectAdminMsg] = useState('');
  const [resolvingId, setResolvingId] = useState<number | null>(null);

  // Confirm delete state
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);

  // Change password & Recovery Secret modal state
  const [passwordModalOpen, setPasswordModalOpen] = useState(false);
  const [securityTab, setSecurityTab] = useState<'password' | 'recovery'>('password');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [changingPassword, setChangingPassword] = useState(false);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [passwordSuccess, setPasswordSuccess] = useState<string | null>(null);
  const [recoverySecretConfigured, setRecoverySecretConfigured] = useState<boolean | null>(null);
  const [recoveryEnvConfigured, setRecoveryEnvConfigured] = useState(false);
  const [recoveryDbConfigured, setRecoveryDbConfigured] = useState(false);
  const [recoverySecretInput, setRecoverySecretInput] = useState('');
  const [confirmRecoverySecretInput, setConfirmRecoverySecretInput] = useState('');
  const [savingRecoverySecret, setSavingRecoverySecret] = useState(false);
  const [recoverySecretError, setRecoverySecretError] = useState<string | null>(null);
  const [recoverySecretSuccess, setRecoverySecretSuccess] = useState<string | null>(null);
  const [zoomedReportImage, setZoomedReportImage] = useState<string | null>(null);

  const loadReports = async () => {
    if (!token) return;
    setReportsLoading(true);
    try {
      const res = await fetch('/api/reports', {
        cache: 'no-store',
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (res.ok && Array.isArray(data.reports)) {
        setReports(data.reports);
      }
    } catch {
      // ignore transient error
    } finally {
      setReportsLoading(false);
    }
  };

  const loadRecoveryBin = async () => {
    if (!token) return;
    setRecoveryLoading(true);
    try {
      const res = await fetch('/api/admin/recovery-bin', {
        cache: 'no-store',
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (res.ok && Array.isArray(data.items)) {
        setRecoveryItems(data.items);
      }
    } catch {
      // ignore transient error
    } finally {
      setRecoveryLoading(false);
    }
  };

  const loadServerComponents = async () => {
    setServerLoading(true);
    try {
      const res = await fetch('/api/server/status', { cache: 'no-store' });
      const data = await res.json();
      if (res.ok && Array.isArray(data.components)) {
        setServerComponents(data.components);
      }
    } catch {
      // ignore transient error
    } finally {
      setServerLoading(false);
    }
  };

  const loadRuntimeState = async () => {
    try {
      const res = await fetch('/api/runtime-state', { cache: 'no-store' });
      const data = await res.json();
      if (res.ok && data.state) {
        setRuntimeState(data.state);
        setGlobalMessageDraft(data.state.globalMessage ?? '');
      }
    } catch {
      // ignore transient error
    }
  };

  useEffect(() => {
    if (!token) return;
    if (activeTab === 'reports') void loadReports();
    if (activeTab === 'recovery') void loadRecoveryBin();
    if (activeTab === 'server') void loadServerComponents();
    if (activeTab === 'runtime' || activeTab === 'music') void loadRuntimeState();
  }, [activeTab, token]);

  useEffect(() => {
    if (!passwordModalOpen) return;
    let cancelled = false;
    fetch('/api/admin/recovery-status', { cache: 'no-store' })
      .then((res) => res.json())
      .then((data) => {
        if (!cancelled) {
          setRecoverySecretConfigured(Boolean(data?.configured ?? data?.recoverySecretConfigured));
          setRecoveryEnvConfigured(Boolean(data?.hasEnvSecret ?? data?.envConfigured));
          setRecoveryDbConfigured(Boolean(data?.hasDbSecret ?? data?.dbConfigured));
        }
      })
      .catch(() => {
        if (!cancelled) {
          setRecoverySecretConfigured(null);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [passwordModalOpen]);

  const responseByGuestId = useMemo(() => {
    const map = new Map<number, (typeof snapshot.responses)[number]>();
    for (const r of snapshot.responses) {
      map.set(r.guestId, r);
    }
    return map;
  }, [snapshot.responses]);

  const filteredGuests = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return snapshot.guests.filter((g) => {
      const resp = responseByGuestId.get(g.id);
      if (statusFilter === 'invited' && g.tier !== 'whitelist') return false;
      if (statusFilter === 'vip' && g.role !== 'vip') return false;
      if (statusFilter === 'admin' && g.role !== 'admin') return false;
      if (statusFilter === 'developer' && g.role !== 'developer' && !g.isDeveloper) return false;
      if (statusFilter === 'attending' && !(g.surveySubmitted && resp?.attending)) return false;
      if (statusFilter === 'declined' && !(g.surveySubmitted && resp && !resp.attending)) return false;
      if (statusFilter === 'pending' && g.tier !== 'unknown') return false;
      if (statusFilter === 'blacklist' && g.tier !== 'blacklist') return false;
      if (
        q &&
        !g.fullName.toLowerCase().includes(q) &&
        !(g.inviteCode ?? '').toLowerCase().includes(q) &&
        !(g.role ?? '').toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [snapshot.guests, responseByGuestId, searchQuery, statusFilter]);

  const pendingRequests = useMemo(
    () => snapshot.requests.filter((r) => r.status === 'pending'),
    [snapshot.requests]
  );

  const reviewedRequests = useMemo(
    () => snapshot.requests.filter((r) => r.status !== 'pending'),
    [snapshot.requests]
  );

  if (!token) {
    return (
      <main className="relative z-10 flex min-h-screen flex-col px-4 py-8">
        <div className="mx-auto flex w-full max-w-5xl items-center justify-between pb-6">
          <div className="flex items-center gap-3">
            <HamburgerMenu
              language={language}
              partnerNames={settings.partnerNames}
              activeRoute="admin"
              onOpenHome={() => (onNavigatePath ? onNavigatePath('/idontwanttobehere') : onExitToPortal())}
              onOpenLogs={() => onNavigatePath?.('/update')}
              onOpenCredits={() => onNavigatePath?.('/credits')}
              onOpenAdmin={() => onNavigatePath?.('/iacceptyourconfession')}
            />
            <span className="font-serif text-lg font-medium text-[#2A080C] dark:text-[#FAF2F2]">
              Admin Console
            </span>
          </div>
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
            className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-[#E5C28E] bg-white text-[#2A080C] dark:border-[#47242A] dark:bg-[#1C0D11] dark:text-[#FAF2F2]"
          >
            {isDark ? <Sun className="h-4 w-4 text-[#C49243]" /> : <Moon className="h-4 w-4" />}
          </button>
        </div>

        <div className="flex flex-1 items-center justify-center">
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            className="w-full max-w-md rounded-2xl border border-[#E5C28E]/60 bg-white p-8 text-center shadow-lg dark:border-[#3B1E23] dark:bg-[#1C0D11]"
          >
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[#FCE7E5] text-[#6B0F1A] dark:bg-[#261116] dark:text-[#D47A84]">
              <Lock className="h-5 w-5" />
            </div>
            <h1 className="mt-4 font-serif text-3xl font-medium text-[#2A080C] dark:text-[#FAF2F2]">
              Organizer Access Required
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-[#6D3840] dark:text-[#CBB0B4]">
              Please authenticate with your organizer passcode to view real-time guest updates and
              customize the front page.
            </p>
            <div className="mt-6 flex flex-col gap-3">
              <button
                type="button"
                onClick={onRequestAuth}
                className="h-11 w-full rounded-lg bg-[#6B0F1A] px-4 text-sm font-medium text-white transition-colors hover:bg-[#520B13] dark:bg-[#D47A84] dark:text-[#110709] dark:hover:bg-[#E598A0] whitespace-nowrap shrink-0"
              >
                Sign In to Admin Console
              </button>
              <p className="text-xs text-[#6D3840] dark:text-[#CBB0B4]">
                Use the Hamburger Menu to switch pages.
              </p>
            </div>
          </motion.div>
        </div>
      </main>
    );
  }

  const handleAddGuest = async (e: FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) {
      setActionError('Please enter a First or Last Name.');
      return;
    }

    const cleanedCode = newInviteCode.trim();
    if (cleanedCode && !/^\d{6}$/.test(cleanedCode)) {
      setActionError('Unique code must be exactly 6 digits.');
      return;
    }

    const cleanedPin = newPasscode.trim();
    if (!newBypassPasscode && cleanedPin && !/^\d{4}$/.test(cleanedPin)) {
      setActionError('4-digit passcode must be exactly 4 digits (or leave blank so the guest creates their own).');
      return;
    }

    setAddingGuest(true);
    setActionError(null);
    setAddGuestSuccessBanner(null);
    const { tier, role } = decodeUnifiedStatus(newUnifiedStatus);
    try {
      const res = await fetch('/api/admin/guests', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          fullName: newName.trim(),
          inviteCode: cleanedCode || undefined,
          tier,
          role,
          adminMessage: newAdminMsg.trim() || null,
          passcode: newBypassPasscode ? undefined : cleanedPin || undefined,
          bypassPasscode: newBypassPasscode,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setActionError(data?.error || 'Could not add guest.');
        return;
      }
      const createdGuest = data?.guest as GuestDTO | undefined;
      if (createdGuest?.assignedPasscode) {
        setAddGuestSuccessBanner(
          `Added ${createdGuest.fullName}. Pre-assigned 4-Digit Passcode: ${createdGuest.assignedPasscode}`
        );
      } else if (createdGuest) {
        setAddGuestSuccessBanner(
          `Added ${createdGuest.fullName}${
            createdGuest.passcodeBypassed
              ? ' (4-digit passcode bypassed).'
              : '. They will create their own 4-digit passcode on first sign-in.'
          }`
        );
      }
      setNewName('');
      setNewInviteCode(randomSixDigitCode());
      setNewAdminMsg('');
      setNewPasscode('');
      setNewBypassPasscode(false);
    } catch {
      setActionError('Network error while adding guest.');
    } finally {
      setAddingGuest(false);
    }
  };

  const handleCopyInviteLink = async (guest: GuestDTO) => {
    if (!guest.inviteCode) return;
    const fullUrl = `${window.location.origin}/${guest.inviteCode}`;
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(fullUrl);
      } else {
        const textarea = document.createElement('textarea');
        textarea.value = fullUrl;
        textarea.style.position = 'fixed';
        textarea.style.opacity = '0';
        document.body.appendChild(textarea);
        textarea.focus();
        textarea.select();
        document.execCommand('copy');
        document.body.removeChild(textarea);
      }
      setCopiedGuestLinkId(guest.id);
      window.setTimeout(() => {
        setCopiedGuestLinkId((curr) => (curr === guest.id ? null : curr));
      }, 2000);
    } catch {
      setCopiedGuestLinkId(null);
    }
  };

  const handleRegenerateInviteCode = async (guestId: number) => {
    setRegeneratingCodeId(guestId);
    setActionError(null);
    try {
      const res = await fetch(`/api/admin/guests/${guestId}/regenerate-code`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        const data = await res.json();
        setActionError(data?.error || 'Could not regenerate 6-digit code.');
      }
    } catch {
      setActionError('Network error while regenerating invitation code.');
    } finally {
      setRegeneratingCodeId(null);
    }
  };

  const handleChangeUnifiedStatus = async (guestId: number, option: UnifiedGuestOption) => {
    setActionError(null);
    const { tier, role } = decodeUnifiedStatus(option);
    try {
      const res = await fetch(`/api/admin/guests/${guestId}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ tier, role }),
      });
      if (!res.ok) {
        const data = await res.json();
        setActionError(data?.error || 'Could not update guest status and role.');
      }
    } catch {
      setActionError('Network error while updating guest status and role.');
    }
  };

  const handleReplyReport = async (reportId: number) => {
    const existing = reports.find((r) => r.id === reportId);
    const status = statusDrafts[reportId] || existing?.status || 'resolved';
    const rawReply = (replyDrafts[reportId] ?? existing?.adminReply ?? '').trim();
    const reply =
      rawReply || (status === 'false_report' ? 'Marked as False Report.' : '');
    if (!reply) {
      setActionError('Please enter a reply message before sending.');
      return;
    }
    setReplyingReportId(reportId);
    setActionError(null);
    try {
      const res = await fetch(`/api/admin/reports/${reportId}/reply`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ reply, status }),
      });
      const data = await res.json();
      if (!res.ok) {
        setActionError(data?.error || 'Could not send admin reply.');
        return;
      }
      await loadReports();
    } catch {
      setActionError('Network error while replying to report.');
    } finally {
      setReplyingReportId(null);
    }
  };

  const handleRestoreRecoveryItem = async (item: RecoveryBinItemDTO) => {
    if (!token) return;
    setRecoveryBusyId(item.id);
    setActionError(null);
    setRecoveryNotice(null);
    try {
      const res = await fetch(`/api/admin/recovery-bin/${item.id}/restore`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setActionError(data?.error || 'Could not restore deleted item.');
        return;
      }
      setRecoveryNotice(`Restored "${item.itemLabel}".`);
      await loadRecoveryBin();
    } catch {
      setActionError('Network error while restoring item.');
    } finally {
      setRecoveryBusyId(null);
    }
  };

  const handlePermanentDeleteRecoveryItem = async (item: RecoveryBinItemDTO) => {
    if (!token) return;
    setRecoveryBusyId(item.id);
    setActionError(null);
    setRecoveryNotice(null);
    try {
      const res = await fetch(`/api/admin/recovery-bin/${item.id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setActionError(data?.error || 'Could not permanently delete recovery item.');
        return;
      }
      setRecoveryNotice(`Permanently removed "${item.itemLabel}" from Recovery Bin.`);
      await loadRecoveryBin();
    } catch {
      setActionError('Network error while deleting recovery item.');
    } finally {
      setRecoveryBusyId(null);
    }
  };

  const handleUpdateServerComponent = async (
    slug: string,
    patch: Partial<{ workingProperly: boolean; status: ServerComponentDTO['status']; note: string }>
  ) => {
    setUpdatingServerSlug(slug);
    setActionError(null);
    try {
      const res = await fetch(`/api/admin/server/status/${slug}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(patch),
      });
      if (!res.ok) {
        const data = await res.json();
        setActionError(data?.error || 'Could not update server component status.');
        return;
      }
      await loadServerComponents();
    } catch {
      setActionError('Network error while updating server component.');
    } finally {
      setUpdatingServerSlug(null);
    }
  };

  const handleUpdateRuntime = async (patch: Partial<SiteRuntimeStateDTO>) => {
    setRuntimeSaving(true);
    setActionError(null);
    try {
      const res = await fetch('/api/admin/runtime-state', {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(patch),
      });
      const data = await res.json();
      if (!res.ok) {
        setActionError(data?.error || 'Could not update site runtime state.');
        return;
      }
      if (data.state) {
        setRuntimeState(data.state);
      }
    } catch {
      setActionError('Network error while updating site runtime state.');
    } finally {
      setRuntimeSaving(false);
    }
  };

  const handleSaveAdminMessage = async (e: FormEvent) => {
    e.preventDefault();
    if (!editingGuest) return;
    const trimmedDevMsg = editDevMessageValue.trim();
    const trimmedHeadline = editDevPopupHeadline.trim();
    if (trimmedDevMsg && editDevMessageMode === 'popup' && !trimmedHeadline) {
      setActionError('Please enter a Headline when sending a Developer Pop Up.');
      return;
    }
    setSavingMessage(true);
    setActionError(null);
    try {
      const res = await fetch(`/api/admin/guests/${editingGuest.id}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          adminMessage: editMessageValue.trim() || null,
          developerMessage: trimmedDevMsg || null,
          developerMessageMode: trimmedDevMsg ? editDevMessageMode : 'message',
          developerPopupHeadline:
            trimmedDevMsg && editDevMessageMode === 'popup' ? trimmedHeadline : null,
        }),
      });
      if (!res.ok) {
        const data = await res.json();
        setActionError(data?.error || 'Could not save message.');
        return;
      }
      setEditingGuest(null);
    } catch {
      setActionError('Network error while saving guest messages.');
    } finally {
      setSavingMessage(false);
    }
  };

  const handleAdminPasscodeAction = async (
    guestId: number,
    action: 'set' | 'remove',
    customPasscode?: string
  ) => {
    if (action === 'set' && customPasscode && !/^\d{4}$/.test(customPasscode.trim())) {
      setPasscodeNotice('Enter exactly 4 digits, or leave blank to auto-generate.');
      return;
    }
    setPasscodeBusy(true);
    setPasscodeNotice(null);
    setActionError(null);
    try {
      const res = await fetch(`/api/admin/guests/${guestId}/passcode`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          action,
          passcode: action === 'set' ? customPasscode?.trim() || undefined : undefined,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setPasscodeNotice(data?.error || 'Could not update 4-digit passcode.');
        return;
      }
      const updated = data?.guest as GuestDTO | undefined;
      if (updated) {
        setEditingGuest(updated);
      }
      setEditPasscodeInput('');
      if (action === 'remove') {
        const msg = `Removed 4-digit passcode for ${updated?.fullName || 'guest'} (passcode gate bypassed).`;
        setPasscodeNotice(msg);
        setAddGuestSuccessBanner(msg);
      } else {
        const pin = updated?.assignedPasscode || customPasscode?.trim() || '••••';
        const msg = `Updated 4-digit passcode for ${updated?.fullName || 'guest'}: ${pin}`;
        setPasscodeNotice(msg);
        setAddGuestSuccessBanner(msg);
      }
    } catch {
      setPasscodeNotice('Network error while updating passcode.');
    } finally {
      setPasscodeBusy(false);
    }
  };

  const handleDeleteGuest = async (guestId: number) => {
    setActionError(null);
    try {
      const res = await fetch(`/api/admin/guests/${guestId}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        const data = await res.json();
        setActionError(data?.error || 'Could not delete guest.');
      }
      setConfirmDeleteId(null);
    } catch {
      setActionError('Network error while removing guest.');
    }
  };

  const handleResolveRequest = async (
    requestId: number,
    action: 'approve' | 'reject',
    adminMessage?: string
  ) => {
    setResolvingId(requestId);
    setActionError(null);
    try {
      const res = await fetch(`/api/admin/requests/${requestId}/resolve`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ action, adminMessage }),
      });
      if (!res.ok) {
        const data = await res.json();
        setActionError(data?.error || 'Failed to resolve access request.');
      }
      setRejectingRequest(null);
      setRejectAdminMsg('');
    } catch {
      setActionError('Network error while resolving request.');
    } finally {
      setResolvingId(null);
    }
  };

  const handleExportPdf = () => {
    downloadRsvpPdfReport({
      partnerNames: settings.partnerNames,
      eventDate: settings.eventDate,
      venueName: settings.venueName,
      stats: snapshot.stats,
      responses: snapshot.responses,
    });
  };

  const handleChangePassword = async (e: FormEvent) => {
    e.preventDefault();
    setPasswordError(null);
    setPasswordSuccess(null);

    if (!currentPassword.trim() || !newPassword.trim()) {
      setPasswordError('Please fill in your current and new passwords.');
      return;
    }
    if (newPassword.trim().length < 4) {
      setPasswordError('New password must be at least 4 characters.');
      return;
    }
    if (newPassword.trim() !== confirmNewPassword.trim()) {
      setPasswordError('New password and confirmation do not match.');
      return;
    }

    setChangingPassword(true);
    try {
      const res = await fetch('/api/admin/change-password', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          currentPassword: currentPassword.trim(),
          newPassword: newPassword.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setPasswordError(data?.error || 'Could not update password.');
        return;
      }
      setCurrentPassword('');
      setNewPassword('');
      setConfirmNewPassword('');
      setPasswordSuccess('Password updated. Use your new password next time you sign in.');
    } catch {
      setPasswordError('Connection error while updating password.');
    } finally {
      setChangingPassword(false);
    }
  };

  const handleSaveRecoverySecret = async (e: FormEvent) => {
    e.preventDefault();
    setRecoverySecretError(null);
    setRecoverySecretSuccess(null);

    if (!currentPassword.trim()) {
      setRecoverySecretError('Please enter your current admin password to verify.');
      return;
    }
    if (recoverySecretInput.trim().length < 6) {
      setRecoverySecretError('Recovery secret must be at least 6 characters.');
      return;
    }
    if (recoverySecretInput.trim() !== confirmRecoverySecretInput.trim()) {
      setRecoverySecretError('Recovery secret and confirmation do not match.');
      return;
    }

    setSavingRecoverySecret(true);
    try {
      const res = await fetch('/api/admin/recovery-secret', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          currentPassword: currentPassword.trim(),
          recoverySecret: recoverySecretInput.trim(),
          confirmRecoverySecret: confirmRecoverySecretInput.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setRecoverySecretError(data?.error || 'Could not update recovery secret.');
        return;
      }
      setCurrentPassword('');
      setRecoverySecretInput('');
      setConfirmRecoverySecretInput('');
      setRecoverySecretConfigured(true);
      setRecoveryDbConfigured(true);
      setRecoverySecretSuccess(
        'Recovery secret saved. You can now use it via "Forgot Password?" on the Admin Login dialog.'
      );
    } catch {
      setRecoverySecretError('Connection error while saving recovery secret.');
    } finally {
      setSavingRecoverySecret(false);
    }
  };

  const activeVenuePhoto = settings.venuePhotoData || vineyardEstateImg;

  return (
    <div className="relative z-10 min-h-screen bg-[#FFFFFF]/95 transition-colors duration-300 dark:bg-[#110709]/95">
      {/* Clean 3-Zone Top Bar Contract with Admin Hamburger Menu */}
      <header className="sticky top-0 z-30 border-b border-[#E5C28E]/50 bg-[#FFFFFF]/95 backdrop-blur-md dark:border-[#3B1E23] dark:bg-[#160A0D]/95">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-3.5 sm:px-8">
          {/* Zone 1: Admin Hamburger Menu + Single-line Wordmark */}
          <div className="flex min-w-0 flex-1 items-center gap-3">
            <AdminHamburgerMenu
              language={language}
              activeTab={activeTab}
              onSelectTab={(tab) => setActiveTab(tab)}
              onNavigate={(path) => {
                if (onNavigatePath) {
                  onNavigatePath(path);
                } else if (path === '/' || path === '/idontwanttobehere') {
                  onExitToPortal();
                } else {
                  window.history.pushState({}, '', path);
                  window.dispatchEvent(new PopStateEvent('popstate'));
                }
              }}
              onSignOut={onSignOut}
            />
            <span
              title={settings.partnerNames}
              className="min-w-0 truncate font-serif text-xl sm:text-2xl font-medium tracking-tight text-[#1c1917] dark:text-[#f5ede4]"
            >
              {settings.partnerNames}
            </span>
          </div>

          {/* Zone 2: Clean Single-line Navigation Links */}
          <nav className="hidden items-center gap-4 overflow-x-auto lg:flex">
            {(
              [
                { id: 'guests', label: `Guests (${snapshot.guests.length})` },
                { id: 'requests', label: `Requests (${snapshot.stats.pendingRequests})` },
                { id: 'responses', label: `RSVPs (${snapshot.responses.length})` },
                { id: 'reports', label: 'User Report' },
                { id: 'recovery', label: 'Recovery (48h)' },
                { id: 'music', label: 'Music Player' },
                { id: 'server', label: 'Server' },
                { id: 'runtime', label: 'Dev Runtime' },
                { id: 'frontpage', label: 'Front Page' },
                { id: 'credits', label: 'Credits' },
              ] as Array<{ id: AdminTab; label: string }>
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`border-b-2 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  activeTab === tab.id
                    ? 'border-[#8f4f46] text-[#1c1917] dark:border-[#e09a8e] dark:text-[#f5ede4]'
                    : 'border-transparent text-[#78716c] hover:text-[#1c1917] dark:text-[#a89b91] dark:hover:text-[#f5ede4]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </nav>

          {/* Zone 3: Real-time Connection, Theme & Sign Out */}
          <div className="flex items-center gap-3 shrink-0">
            <div
              className="hidden items-center gap-1.5 text-xs text-[#57534e] sm:flex dark:text-[#bfb3a9] whitespace-nowrap shrink-0"
              title="Real-time WebSocket connection status"
            >
              {connectionState === 'live' ? (
                <>
                  <Wifi className="h-3.5 w-3.5 text-[#2f6f4e] dark:text-[#74c69d]" />
                  <span className="font-medium text-[#2f6f4e] dark:text-[#74c69d]">Live Sync</span>
                </>
              ) : (
                <>
                  <WifiOff className="h-3.5 w-3.5 text-[#b45309] dark:text-[#fbbf24]" />
                  <span className="font-medium text-[#b45309] dark:text-[#fbbf24]">
                    {connectionState === 'reconnecting' ? 'Reconnecting' : 'Connecting'}
                  </span>
                </>
              )}
            </div>

            <button
              type="button"
              onClick={onToggleTheme}
              aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[#dfd5c8] bg-white text-[#44403c] transition-colors hover:bg-[#f6efe6] dark:border-[#3b302c] dark:bg-[#1c1614] dark:text-[#efe7dd] dark:hover:bg-[#2a211e] shrink-0"
            >
              {isDark ? <Sun className="h-4 w-4 text-[#e6b89c]" /> : <Moon className="h-4 w-4" />}
            </button>

            <button
              type="button"
              onClick={onSignOut}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#dfd5c8] bg-white px-3.5 text-xs font-medium text-[#44403c] transition-colors hover:bg-[#f6efe6] dark:border-[#3b302c] dark:bg-[#1c1614] dark:text-[#efe7dd] dark:hover:bg-[#2a211e] whitespace-nowrap shrink-0"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Sign Out</span>
            </button>
          </div>
        </div>

        {/* Tablet/Mobile Tab Row */}
        <div className="flex items-center gap-3 overflow-x-auto border-t border-[#efe7dc] px-4 py-2 lg:hidden dark:border-[#2a211e]">
          {(
            [
              { id: 'guests', label: `Guests (${snapshot.guests.length})` },
              { id: 'requests', label: `Pending (${snapshot.stats.pendingRequests})` },
              { id: 'responses', label: `RSVPs (${snapshot.responses.length})` },
              { id: 'reports', label: 'User Report' },
              { id: 'recovery', label: 'Recovery (48h)' },
              { id: 'music', label: 'Music Player' },
              { id: 'server', label: 'Server' },
              { id: 'runtime', label: 'Dev Runtime' },
              { id: 'frontpage', label: 'Front Page' },
              { id: 'credits', label: 'Credits' },
            ] as Array<{ id: AdminTab; label: string }>
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`text-xs font-medium whitespace-nowrap shrink-0 ${
                activeTab === tab.id
                  ? 'text-[#8f4f46] underline underline-offset-4 dark:text-[#e09a8e]'
                  : 'text-[#78716c] dark:text-[#a89b91]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 pt-8 pb-16 sm:px-8">
        {/* Live WebSocket Event Notification Banner */}
        <AnimatePresence>
          {liveNotice && (
            <motion.div
              key={liveNotice.id}
              initial={{ opacity: 0, y: -8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              className="mb-6 flex items-center justify-between gap-4 rounded-xl border border-[#2f6f4e]/25 bg-[#eef6f1] px-4 py-3 text-sm text-[#1f5137] dark:border-[#74c69d]/25 dark:bg-[#143322]/45 dark:text-[#bbf7d0]"
            >
              <div className="flex items-center gap-3">
                <Wifi className="h-4 w-4 shrink-0" />
                <span>{liveNotice.message}</span>
                <span className="font-mono text-xs opacity-80 tabular-nums">
                  {liveNotice.timestamp}
                </span>
              </div>
              <button
                type="button"
                onClick={dismissNotice}
                className="text-xs font-medium hover:underline whitespace-nowrap shrink-0"
              >
                Dismiss
              </button>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Editorial Venue Banner + Metadata Header */}
        <section className="mb-8 grid grid-cols-1 overflow-hidden rounded-xl border border-[#e5ddd2] bg-white lg:grid-cols-12 lg:items-stretch dark:border-[#342a27] dark:bg-[#1c1614]">
          <div className="flex flex-col justify-between p-6 sm:p-8 lg:col-span-7">
            <div>
              <div className="flex flex-wrap items-center gap-2 text-xs text-[#78716c] dark:text-[#a89b91]">
                <span>Guest Management Console</span>
                <span aria-hidden="true">·</span>
                <span>{adminEmail || 'Wedding Organizer'}</span>
                <span aria-hidden="true">·</span>
                <span>{settings.eventDate}</span>
              </div>
              <h1 className="mt-2 font-serif text-3xl font-medium text-[#1c1917] sm:text-4xl dark:text-[#f5ede4]">
                Wedding Guest Registry &amp; Live RSVPs
              </h1>
              <p className="mt-2 max-w-xl text-sm leading-relaxed text-[#57534e] dark:text-[#bfb3a9]">
                Changes from guest RSVPs and access requests appear here immediately without
                refreshing. Switch to Front Page Studio anytime to rewrite texts, recolor, or swap
                photos.
              </p>
            </div>

            <div className="mt-6 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={manualRefresh}
                className="inline-flex h-10 items-center gap-2 rounded-lg border border-[#dfd5c8] bg-white px-4 text-xs font-medium text-[#57534e] transition-colors hover:bg-[#f6efe6] dark:border-[#3b302c] dark:bg-[#1c1614] dark:text-[#cfc3b8] dark:hover:bg-[#2a211e] whitespace-nowrap shrink-0"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Resync Snapshot
              </button>
              <button
                type="button"
                onClick={() => {
                  setSecurityTab('password');
                  setPasswordError(null);
                  setPasswordSuccess(null);
                  setRecoverySecretError(null);
                  setRecoverySecretSuccess(null);
                  setCurrentPassword('');
                  setNewPassword('');
                  setConfirmNewPassword('');
                  setRecoverySecretInput('');
                  setConfirmRecoverySecretInput('');
                  setPasswordModalOpen(true);
                }}
                className="inline-flex h-10 items-center gap-2 rounded-lg border border-[#E5C28E]/70 bg-white px-4 text-xs font-medium text-[#6B0F1A] transition-colors hover:bg-[#FFF5F5] dark:border-[#47242A] dark:bg-[#1C0D11] dark:text-[#F3B6BE] dark:hover:bg-[#261116] whitespace-nowrap shrink-0"
              >
                <KeyRound className="h-3.5 w-3.5" />
                Password &amp; Recovery
              </button>
            </div>
          </div>

          <div className="relative min-h-[180px] border-t border-[#e5ddd2] bg-[#f4ece2] lg:col-span-5 lg:border-t-0 lg:border-l dark:border-[#342a27] dark:bg-[#241d1b]">
            {!venueImageError ? (
              <img
                src={activeVenuePhoto}
                alt={`${settings.venueName} wedding venue scene`}
                referrerPolicy="no-referrer"
                onError={() => setVenueImageError(true)}
                className="h-full w-full object-cover"
              />
            ) : (
              <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-[#f2e6dc] to-[#e6d5c8] p-6 text-center dark:from-[#2c221f] dark:to-[#1d1614]">
                <span className="font-serif text-xl text-[#57534e] dark:text-[#cfc3b8]">
                  {settings.venueName} · {settings.venueLocation}
                </span>
              </div>
            )}
          </div>
        </section>

        {/* 4-Column Tabular KPI Strip with Live Transitions */}
        <section
          aria-label="Guest overview analytics"
          className="mb-8 grid grid-cols-2 divide-y divide-[#e5ddd2] overflow-hidden rounded-xl border border-[#e5ddd2] bg-white sm:grid-cols-4 sm:divide-x sm:divide-y-0 dark:divide-[#342a27] dark:border-[#342a27] dark:bg-[#1c1614]"
        >
          <div className="p-5 sm:p-6">
            <p className="text-xs font-medium text-[#78716c] dark:text-[#a89b91]">Invited</p>
            <motion.p
              key={`invited-${snapshot.stats.totalInvited}`}
              initial={{ scale: 1.08, opacity: 0.65 }}
              animate={{ scale: 1, opacity: 1 }}
              transition={{ duration: 0.28 }}
              className="mt-2 font-mono text-3xl font-medium text-[#1c1917] tabular-nums dark:text-[#f5ede4]"
            >
              {snapshot.stats.totalInvited}
            </motion.p>
          </div>
          <div className="p-5 sm:p-6">
            <p className="text-xs font-medium text-[#2f6f4e] dark:text-[#74c69d]">
              Attending
            </p>
            <motion.p
              key={`attending-${snapshot.stats.confirmedAttending}`}
              initial={{ scale: 1.08, opacity: 0.65 }}
              animate={{ scale: 1, opacity: 1 }}
              transition={{ duration: 0.28 }}
              className="mt-2 font-mono text-3xl font-medium text-[#2f6f4e] tabular-nums dark:text-[#74c69d]"
            >
              {snapshot.stats.confirmedAttending}
            </motion.p>
          </div>
          <div className="p-5 sm:p-6">
            <p className="text-xs font-medium text-[#78716c] dark:text-[#a89b91]">Declined</p>
            <motion.p
              key={`declined-${snapshot.stats.declined}`}
              initial={{ scale: 1.08, opacity: 0.65 }}
              animate={{ scale: 1, opacity: 1 }}
              transition={{ duration: 0.28 }}
              className="mt-2 font-mono text-3xl font-medium text-[#57534e] tabular-nums dark:text-[#cfc3b8]"
            >
              {snapshot.stats.declined}
            </motion.p>
          </div>
          <div className="p-5 sm:p-6">
            <p className="text-xs font-medium text-[#b45309] dark:text-[#fbbf24]">
              Pending Requests
            </p>
            <motion.p
              key={`pending-${snapshot.stats.pendingRequests}`}
              initial={{ scale: 1.08, opacity: 0.65 }}
              animate={{ scale: 1, opacity: 1 }}
              transition={{ duration: 0.28 }}
              className="mt-2 font-mono text-3xl font-medium text-[#b45309] tabular-nums dark:text-[#fbbf24]"
            >
              {snapshot.stats.pendingRequests}
            </motion.p>
          </div>
        </section>

        {(error || actionError) && (
          <div className="mb-6 rounded-xl border border-[#dc2626]/25 bg-[#dc2626]/5 px-4 py-3 text-sm text-[#991b1b] dark:border-[#f87171]/30 dark:bg-[#7f1d1d]/25 dark:text-[#fecaca]">
            {error || actionError}
          </div>
        )}

        {/* Tab 1: Guest List Manager */}
        {activeTab === 'guests' && (
          <section className="space-y-6">
            {/* Add Guest Toolbar (First or Last Name + 6-Digit Unique Code) */}
            <form
              onSubmit={handleAddGuest}
              className="rounded-xl border border-[#e5ddd2] bg-white p-5 sm:p-6 dark:border-[#342a27] dark:bg-[#1c1614]"
            >
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="font-serif text-2xl font-medium text-[#1c1917] dark:text-[#f5ede4]">
                    Add Guest &amp; Assign Unique ID
                  </h2>
                  <p className="text-xs text-[#78716c] dark:text-[#a89b91]">
                    Enter a First or Last Name (e.g. Maria Santos) and assign a 6-digit Unique ID (e.g. 482910).
                  </p>
                </div>
                <span className="font-mono text-xs text-[#78716c] dark:text-[#a89b91]">
                  Survey Link: /Startsurvey · /&#123;unique-id&#125;
                </span>
              </div>

              <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
                <div className="md:col-span-4">
                  <input
                    type="text"
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    placeholder="First or Last Name (e.g. Maria)"
                    className="h-10 w-full rounded-lg border border-[#dfd5c8] bg-[#fdfbf7] px-3.5 text-sm text-[#1c1917] placeholder:text-[#a8a29e] focus:border-[#b06d63] focus:outline-none dark:border-[#3b302c] dark:bg-[#120f0e] dark:text-[#f5ede4] dark:placeholder:text-[#7a6f67]"
                  />
                </div>
                <div className="md:col-span-3">
                  <div className="flex h-10 items-center overflow-hidden rounded-lg border border-[#dfd5c8] bg-[#fdfbf7] focus-within:border-[#b06d63] dark:border-[#3b302c] dark:bg-[#120f0e]">
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={6}
                      value={newInviteCode}
                      onChange={(e) =>
                        setNewInviteCode(e.target.value.replace(/\D/g, '').slice(0, 6))
                      }
                      placeholder="Unique ID (6-Digit)"
                      className="h-full w-full bg-transparent px-3 font-mono text-sm tracking-widest text-[#1c1917] tabular-nums placeholder:font-sans placeholder:tracking-normal placeholder:text-[#a8a29e] focus:outline-none dark:text-[#f5ede4] dark:placeholder:text-[#7a6f67]"
                    />
                    <button
                      type="button"
                      onClick={() => setNewInviteCode(randomSixDigitCode())}
                      title="Generate a fresh 6-digit Unique ID"
                      className="inline-flex h-full items-center gap-1 border-l border-[#dfd5c8] px-2.5 text-xs font-medium text-[#57534e] transition-colors hover:bg-[#f2ebe1] dark:border-[#3b302c] dark:text-[#cfc3b8] dark:hover:bg-[#231c1a] whitespace-nowrap shrink-0"
                    >
                      <Dices className="h-3.5 w-3.5" />
                      <span>New</span>
                    </button>
                  </div>
                </div>
                <div className="md:col-span-2">
                  <select
                    aria-label="Select initial guest status and role"
                    value={newUnifiedStatus}
                    onChange={(e) => setNewUnifiedStatus(e.target.value as UnifiedGuestOption)}
                    className="h-10 w-full rounded-lg border border-[#dfd5c8] bg-[#fdfbf7] px-3 text-sm text-[#1c1917] focus:border-[#b06d63] focus:outline-none dark:border-[#3b302c] dark:bg-[#120f0e] dark:text-[#f5ede4]"
                  >
                    <option value="whitelist:normal">Invited (Normal Guest)</option>
                    <option value="whitelist:vip">VIP Guest</option>
                    <option value="whitelist:admin">Admin</option>
                    <option value="whitelist:developer">Developer</option>
                    <option value="unknown:normal">Pending</option>
                    <option value="blacklist:normal">Restricted</option>
                  </select>
                </div>
                <div className="md:col-span-3">
                  <button
                    type="submit"
                    disabled={addingGuest}
                    className="flex h-10 w-full items-center justify-center gap-1.5 rounded-lg bg-[#63212B] px-4 text-sm font-medium text-white transition-colors hover:bg-[#4e1820] disabled:opacity-60 dark:bg-[#984A57] dark:hover:bg-[#7d3944] whitespace-nowrap shrink-0"
                  >
                    <Plus className="h-4 w-4" />
                    {addingGuest ? 'Saving...' : 'Add Guest'}
                  </button>
                </div>
              </div>

              <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-12">
                <div className="md:col-span-5">
                  <input
                    type="text"
                    value={newAdminMsg}
                    onChange={(e) => setNewAdminMsg(e.target.value)}
                    placeholder="Optional organizer message"
                    className="h-9 w-full rounded-lg border border-[#dfd5c8] bg-[#fdfbf7] px-3.5 text-xs text-[#1c1917] placeholder:text-[#a8a29e] focus:border-[#b06d63] focus:outline-none dark:border-[#3b302c] dark:bg-[#120f0e] dark:text-[#f5ede4] dark:placeholder:text-[#7a6f67]"
                  />
                </div>
                <div className="md:col-span-4">
                  <div className="flex h-9 items-center overflow-hidden rounded-lg border border-[#dfd5c8] bg-[#fdfbf7] focus-within:border-[#b06d63] dark:border-[#3b302c] dark:bg-[#120f0e]">
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={4}
                      disabled={newBypassPasscode}
                      value={newPasscode}
                      onChange={(e) => setNewPasscode(e.target.value.replace(/\D/g, '').slice(0, 4))}
                      placeholder={
                        newBypassPasscode ? 'PIN Bypassed' : 'Optional PIN (blank = user creates own)'
                      }
                      className="h-full w-full bg-transparent px-3 font-mono text-xs tracking-widest text-[#1c1917] tabular-nums placeholder:font-sans placeholder:tracking-normal placeholder:text-[#a8a29e] focus:outline-none disabled:opacity-50 dark:text-[#f5ede4] dark:placeholder:text-[#7a6f67]"
                    />
                  </div>
                </div>
                <label className="md:col-span-3 flex h-9 cursor-pointer items-center gap-2 rounded-lg border border-[#dfd5c8] bg-[#fdfbf7] px-3 text-xs font-medium text-[#57534e] dark:border-[#3b302c] dark:bg-[#120f0e] dark:text-[#cfc3b8]">
                  <input
                    type="checkbox"
                    checked={newBypassPasscode}
                    onChange={(e) => setNewBypassPasscode(e.target.checked)}
                    className="h-3.5 w-3.5 accent-[#6B0F1A]"
                  />
                  <span>No PIN (Bypass)</span>
                </label>
              </div>

              {addGuestSuccessBanner && (
                <div className="mt-3 flex items-center justify-between gap-3 rounded-lg border border-[#2f6f4e]/35 bg-[#eef6f1] px-3.5 py-2 text-xs font-medium text-[#1f5137] dark:border-[#74c69d]/35 dark:bg-[#143322]/45 dark:text-[#bbf7d0]">
                  <span>{addGuestSuccessBanner}</span>
                  <button
                    type="button"
                    onClick={() => setAddGuestSuccessBanner(null)}
                    className="rounded p-0.5 opacity-75 hover:opacity-100"
                    aria-label="Dismiss passcode notice"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}
            </form>

            {/* Filter & Search Bar + Guest Table */}
            <div className="overflow-hidden rounded-xl border border-[#e5ddd2] bg-white dark:border-[#342a27] dark:bg-[#1c1614]">
              <div className="flex flex-col justify-between gap-4 border-b border-[#e5ddd2] p-4 sm:flex-row sm:items-center sm:px-6 dark:border-[#342a27]">
                <div className="flex flex-wrap items-center gap-1 rounded-lg bg-[#f6efe6] p-1 dark:bg-[#14100f]">
                  {(
                    [
                      { key: 'all', label: 'All' },
                      { key: 'invited', label: 'Invited' },
                      { key: 'vip', label: 'VIP' },
                      { key: 'admin', label: 'Admin' },
                      { key: 'developer', label: 'Developer' },
                      { key: 'attending', label: 'Attending' },
                      { key: 'declined', label: 'Declined' },
                      { key: 'pending', label: 'Pending' },
                      { key: 'blacklist', label: 'Restricted' },
                    ] as Array<{ key: StatusFilter; label: string }>
                  ).map((item) => (
                    <button
                      key={item.key}
                      type="button"
                      onClick={() => setStatusFilter(item.key)}
                      className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                        statusFilter === item.key
                          ? 'bg-white text-[#1c1917] shadow-xs dark:bg-[#2a211e] dark:text-[#f5ede4]'
                          : 'text-[#78716c] hover:text-[#1c1917] dark:text-[#a89b91] dark:hover:text-[#f5ede4]'
                      }`}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>

                <div className="relative w-full sm:w-64">
                  <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#a8a29e]" />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search name or Unique ID..."
                    className="h-9 w-full rounded-lg border border-[#dfd5c8] bg-[#fdfbf7] pr-3 pl-9 text-sm text-[#1c1917] placeholder:text-[#a8a29e] focus:border-[#b06d63] focus:outline-none dark:border-[#3b302c] dark:bg-[#120f0e] dark:text-[#f5ede4] dark:placeholder:text-[#7a6f67]"
                  />
                </div>
              </div>

              {loading ? (
                <div className="space-y-3 p-6">
                  {[1, 2, 3, 4].map((row) => (
                    <div
                      key={row}
                      className="h-10 animate-pulse rounded-lg bg-[#f5efe6] dark:bg-[#261f1c]"
                    />
                  ))}
                </div>
              ) : filteredGuests.length === 0 ? (
                <div className="p-12 text-center">
                  <p className="font-serif text-2xl text-[#1c1917] dark:text-[#f5ede4]">
                    No guests match this view
                  </p>
                  <p className="mt-1 text-sm text-[#78716c] dark:text-[#a89b91]">
                    Try clearing your search or add a new guest above.
                  </p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-left text-sm">
                    <thead>
                      <tr className="border-b border-[#e5ddd2] bg-[#faf6f0] text-xs font-medium text-[#78716c] dark:border-[#342a27] dark:bg-[#161110] dark:text-[#a89b91]">
                        <th className="px-6 py-3">Guest Name</th>
                        <th className="px-4 py-3">Unique ID &amp; Invitation Link</th>
                        <th className="px-4 py-3">Passcode (PIN)</th>
                        <th className="px-4 py-3">Link Usage</th>
                        <th className="px-4 py-3">Status</th>
                        <th className="px-4 py-3">RSVP</th>
                        <th className="px-4 py-3">Messages</th>
                        <th className="px-6 py-3 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#efe7dc] dark:divide-[#2c2320]">
                      <AnimatePresence initial={false}>
                        {filteredGuests.map((guest) => {
                          const resp = responseByGuestId.get(guest.id);
                          const isHighlighted = highlightedGuestIds.has(guest.id);
                          const isCopied = copiedGuestLinkId === guest.id;
                          const isRegenerating = regeneratingCodeId === guest.id;

                          return (
                            <motion.tr
                              key={guest.id}
                              layout
                              initial={{ opacity: 0, y: -6 }}
                              animate={{ opacity: 1, y: 0 }}
                              exit={{ opacity: 0, y: -6 }}
                              transition={{ duration: 0.22 }}
                              className={`transition-colors duration-500 ${
                                isHighlighted
                                  ? 'bg-[#eef6f1] dark:bg-[#173222]/45'
                                  : 'hover:bg-[#fdfbf7] dark:hover:bg-[#231c1a]'
                              }`}
                            >
                              <td className="px-6 py-3 font-medium text-[#1c1917] dark:text-[#f5ede4]">
                                <div className="flex items-center gap-2.5">
                                  <PostCountAvatar
                                    name={guest.isDeveloper ? 'Developer' : guest.fullName}
                                    avatarData={guest.avatarData}
                                    postCount={guest.postCount}
                                    size="sm"
                                  />
                                  {guest.isDeveloper ? (
                                    <span className="inline-flex items-center gap-2">
                                      <span className="font-semibold text-[#63212B] dark:text-[#E8C1CA]">
                                        Developer
                                      </span>
                                      <span className="text-xs font-normal text-[#78716c] dark:text-[#a89b91]">
                                        · Name Hidden
                                      </span>
                                    </span>
                                  ) : (
                                    <span>{guest.fullName}</span>
                                  )}
                                </div>
                              </td>
                              <td className="px-4 py-3">
                                {guest.isDeveloper ? (
                                  <span className="inline-flex items-center gap-1.5 font-mono text-xs text-[#78716c] dark:text-[#a89b91]">
                                    <Lock className="h-3 w-3 opacity-75" />
                                    <span>/•••••• · Code Hidden</span>
                                  </span>
                                ) : (
                                  <div className="flex items-center gap-2">
                                    <span className="inline-flex items-center gap-1 font-mono text-xs font-medium tracking-wider text-[#63212B] tabular-nums dark:text-[#E8C1CA]">
                                      <Link2 className="h-3 w-3 opacity-75" />
                                      /{guest.inviteCode || '------'}
                                    </span>
                                    <button
                                      type="button"
                                      disabled={!guest.inviteCode}
                                      onClick={() => handleCopyInviteLink(guest)}
                                      className={`inline-flex h-7 items-center gap-1 rounded-md border px-2 text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 ${
                                        isCopied
                                          ? 'border-[#2f6f4e]/35 bg-[#eef6f1] text-[#2f6f4e] dark:border-[#74c69d]/35 dark:bg-[#143322]/45 dark:text-[#74c69d]'
                                          : 'border-[#dfd5c8] bg-white text-[#44403c] hover:bg-[#f6efe6] dark:border-[#3b302c] dark:bg-[#14100f] dark:text-[#dfd3c7] dark:hover:bg-[#231c1a]'
                                      }`}
                                    >
                                      {isCopied ? (
                                        <>
                                          <Check className="h-3 w-3" />
                                          Copied
                                        </>
                                      ) : (
                                        <>
                                          <Copy className="h-3 w-3" />
                                          Copy Link
                                        </>
                                      )}
                                    </button>
                                    <button
                                      type="button"
                                      disabled={isRegenerating}
                                      onClick={() => handleRegenerateInviteCode(guest.id)}
                                      title="Generate a new 6-digit code"
                                      aria-label={`Regenerate 6-digit code for ${guest.fullName}`}
                                      className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-[#dfd5c8] bg-white text-[#57534e] transition-colors hover:bg-[#f6efe6] disabled:opacity-50 dark:border-[#3b302c] dark:bg-[#14100f] dark:text-[#cfc3b8] dark:hover:bg-[#231c1a] shrink-0"
                                    >
                                      <Dices className={`h-3.5 w-3.5 ${isRegenerating ? 'animate-spin' : ''}`} />
                                    </button>
                                  </div>
                                )}
                              </td>
                              <td className="px-4 py-3 text-xs">
                                {guest.isDeveloper ? (
                                  <span className="text-[#a8a29e] dark:text-[#6e625b]">—</span>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditingGuest(guest);
                                      setEditMessageValue(guest.adminMessage ?? '');
                                      setEditDevMessageValue(guest.developerMessage ?? '');
                                      setEditDevMessageMode(guest.developerMessageMode ?? 'message');
                                      setEditDevPopupHeadline(guest.developerPopupHeadline ?? '');
                                      setEditPasscodeInput('');
                                      setPasscodeNotice(null);
                                    }}
                                    className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-medium transition-colors whitespace-nowrap ${
                                      guest.hasPasscode
                                        ? 'border-[#2f6f4e]/35 bg-[#eef6f1] text-[#1f5137] dark:border-[#74c69d]/35 dark:bg-[#143322]/45 dark:text-[#bbf7d0]'
                                        : guest.passcodeBypassed
                                          ? 'border-[#d97706]/35 bg-[#fbf6ec] text-[#92400e] dark:border-[#fbbf24]/35 dark:bg-[#451a03]/30 dark:text-[#fde68a]'
                                          : 'border-[#63212B]/35 bg-[#FAF4F2] text-[#63212B] dark:border-[#E8C1CA]/35 dark:bg-[#2a1a1d] dark:text-[#E8C1CA]'
                                    }`}
                                  >
                                    <KeyRound className="h-3 w-3" />
                                    <span>
                                      {guest.hasPasscode
                                        ? '4-Digit PIN Set'
                                        : guest.passcodeBypassed
                                          ? 'Bypassed'
                                          : 'Guest Sets Own'}
                                    </span>
                                  </button>
                                )}
                              </td>
                              <td className="px-4 py-3 text-xs">
                                {guest.linkClicks > 0 ? (
                                  <div className="space-y-0.5">
                                    <span className="font-mono font-medium text-[#1c1917] tabular-nums dark:text-[#f5ede4]">
                                      Opened {guest.linkClicks}×
                                    </span>
                                    {guest.lastLinkUsedAt && (
                                      <p className="font-mono text-[11px] text-[#78716c] tabular-nums dark:text-[#a89b91]">
                                        {new Date(guest.lastLinkUsedAt).toLocaleString([], {
                                          month: 'short',
                                          day: 'numeric',
                                          hour: '2-digit',
                                          minute: '2-digit',
                                        })}
                                      </p>
                                    )}
                                  </div>
                                ) : (
                                  <span className="text-[#a8a29e] dark:text-[#6e625b]">
                                    Not opened
                                  </span>
                                )}
                              </td>
                              <td className="px-4 py-3">
                                {guest.isDeveloper ? (
                                  <span className="inline-flex h-8 items-center rounded-md border border-[#63212B]/30 bg-[#FAF4F2] px-2.5 text-xs font-semibold text-[#63212B] dark:border-[#E8C1CA]/30 dark:bg-[#2a1a1d] dark:text-[#E8C1CA]">
                                    Developer · Hidden
                                  </span>
                                ) : (
                                  <select
                                    aria-label={`Change status and role for ${guest.fullName}`}
                                    value={encodeUnifiedStatus(guest.tier, guest.role)}
                                    onChange={(e) =>
                                      handleChangeUnifiedStatus(
                                        guest.id,
                                        e.target.value as UnifiedGuestOption
                                      )
                                    }
                                    className={`h-8 rounded-md border px-2.5 text-xs font-medium focus:outline-none ${
                                      guest.tier === 'blacklist'
                                        ? 'border-[#dc2626]/30 bg-[#fef2f2] text-[#991b1b] dark:border-[#f87171]/30 dark:bg-[#7f1d1d]/30 dark:text-[#fca5a5]'
                                        : guest.tier === 'unknown'
                                          ? 'border-[#d97706]/30 bg-[#fbf6ec] text-[#b45309] dark:border-[#fbbf24]/30 dark:bg-[#451a03]/30 dark:text-[#fbbf24]'
                                          : guest.role === 'developer' || guest.role === 'admin'
                                            ? 'border-[#63212B]/40 bg-[#FAF4F2] text-[#63212B] dark:border-[#E8C1CA]/40 dark:bg-[#2a1a1d] dark:text-[#E8C1CA]'
                                            : guest.role === 'vip'
                                              ? 'border-[#b45309]/35 bg-[#fef9ec] text-[#92400e] dark:border-[#fbbf24]/35 dark:bg-[#3a250a]/50 dark:text-[#fde68a]'
                                              : 'border-[#2f6f4e]/30 bg-[#eef6f1] text-[#2f6f4e] dark:border-[#74c69d]/30 dark:bg-[#143322]/40 dark:text-[#74c69d]'
                                    }`}
                                  >
                                    <option value="whitelist:normal">Invited</option>
                                    <option value="whitelist:vip">VIP</option>
                                    <option value="whitelist:admin">Admin</option>
                                    <option value="whitelist:developer">Developer</option>
                                    <option value="unknown:normal">Pending</option>
                                    <option value="blacklist:normal">Restricted</option>
                                  </select>
                                )}
                              </td>
                              <td className="px-4 py-3 text-xs">
                                <AnimatePresence mode="wait" initial={false}>
                                  {guest.surveySubmitted && resp ? (
                                    <motion.span
                                      key={resp.attending ? 'attending' : 'declined'}
                                      initial={{ opacity: 0, y: 4 }}
                                      animate={{ opacity: 1, y: 0 }}
                                      exit={{ opacity: 0, y: -4 }}
                                      className={
                                        resp.attending
                                          ? 'font-medium text-[#2f6f4e] dark:text-[#74c69d]'
                                          : 'font-medium text-[#991b1b] dark:text-[#fca5a5]'
                                      }
                                    >
                                      {resp.attending ? 'Attending' : 'Declined'}
                                    </motion.span>
                                  ) : guest.tier === 'whitelist' ? (
                                    <motion.span
                                      key="awaiting"
                                      initial={{ opacity: 0 }}
                                      animate={{ opacity: 1 }}
                                      className="text-[#78716c] dark:text-[#a89b91]"
                                    >
                                      Awaiting RSVP
                                    </motion.span>
                                  ) : (
                                    <motion.span
                                      key="none"
                                      initial={{ opacity: 0 }}
                                      animate={{ opacity: 1 }}
                                      className="text-[#a8a29e] dark:text-[#6e625b]"
                                    >
                                      —
                                    </motion.span>
                                  )}
                                </AnimatePresence>
                              </td>
                              <td className="max-w-xs px-4 py-3">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingGuest(guest);
                                    setEditMessageValue(guest.adminMessage ?? '');
                                    setEditDevMessageValue(guest.developerMessage ?? '');
                                    setEditDevMessageMode(guest.developerMessageMode ?? 'message');
                                    setEditDevPopupHeadline(guest.developerPopupHeadline ?? '');
                                    setEditPasscodeInput('');
                                    setPasscodeNotice(null);
                                  }}
                                  className="inline-flex max-w-full flex-col items-start gap-0.5 text-left text-xs text-[#57534e] transition-colors hover:text-[#8f4f46] dark:text-[#bfb3a9] dark:hover:text-[#e09a8e]"
                                >
                                  <span className="inline-flex max-w-full items-center gap-1.5">
                                    <MessageSquare className="h-3.5 w-3.5 shrink-0 text-[#a8a29e]" />
                                    <span className="truncate">
                                      {guest.adminMessage || 'Add message / PIN...'}
                                    </span>
                                  </span>
                                  {guest.developerMessage && (
                                    <span className="truncate pl-5 text-[11px] font-medium text-[#6B0F1A] dark:text-[#F3B6BE]">
                                      {guest.developerMessageMode === 'popup' ? 'Pop Up: ' : 'Dev Msg: '}
                                      {guest.developerPopupHeadline
                                        ? `${guest.developerPopupHeadline} — ${guest.developerMessage}`
                                        : guest.developerMessage}
                                    </span>
                                  )}
                                </button>
                              </td>
                              <td className="px-6 py-3 text-right">
                                {confirmDeleteId === guest.id ? (
                                  <div className="inline-flex items-center gap-2">
                                    <button
                                      type="button"
                                      onClick={() => handleDeleteGuest(guest.id)}
                                      className="rounded-md bg-[#dc2626] px-2.5 py-1 text-xs font-medium text-white hover:bg-[#b91c1c] whitespace-nowrap shrink-0"
                                    >
                                      Confirm
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setConfirmDeleteId(null)}
                                      className="text-xs text-[#78716c] hover:text-[#1c1917] dark:text-[#a89b91] dark:hover:text-[#f5ede4] whitespace-nowrap shrink-0"
                                    >
                                      Cancel
                                    </button>
                                  </div>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteId(guest.id)}
                                    aria-label={`Remove ${guest.fullName}`}
                                    className="inline-flex h-8 w-8 items-center justify-center rounded-md text-[#78716c] transition-colors hover:bg-[#fef2f2] hover:text-[#dc2626] dark:text-[#a8a29e] dark:hover:bg-[#7f1d1d]/30 dark:hover:text-[#fca5a5]"
                                  >
                                    <Trash2 className="h-4 w-4" />
                                  </button>
                                )}
                              </td>
                            </motion.tr>
                          );
                        })}
                      </AnimatePresence>
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </section>
        )}

        {/* Tab 2: Pending Requests Review */}
        {activeTab === 'requests' && (
          <section className="space-y-6">
            <div className="overflow-hidden rounded-xl border border-[#e5ddd2] bg-white dark:border-[#342a27] dark:bg-[#1c1614]">
              <div className="flex items-center justify-between border-b border-[#e5ddd2] px-6 py-4 dark:border-[#342a27]">
                <div>
                  <h2 className="font-serif text-2xl font-medium text-[#1c1917] dark:text-[#f5ede4]">
                    Pending Access Requests
                  </h2>
                  <p className="text-xs text-[#78716c] dark:text-[#a89b91]">
                    Approving moves the guest straight to Whitelist so they can take the RSVP survey.
                  </p>
                </div>
                <span className="font-mono text-xs text-[#78716c] tabular-nums dark:text-[#a89b91]">
                  {pendingRequests.length} pending
                </span>
              </div>

              {pendingRequests.length === 0 ? (
                <div className="p-12 text-center">
                  <UserPlus className="mx-auto h-7 w-7 text-[#a8a29e]" />
                  <p className="mt-3 font-serif text-2xl text-[#1c1917] dark:text-[#f5ede4]">
                    No pending guest requests
                  </p>
                  <p className="mt-1 text-sm text-[#78716c] dark:text-[#a89b91]">
                    New requests from unrecognized visitors will appear here in real time.
                  </p>
                </div>
              ) : (
                <ul className="divide-y divide-[#efe7dc] dark:divide-[#2c2320]">
                  <AnimatePresence initial={false}>
                    {pendingRequests.map((req) => {
                      const isHighlighted = highlightedRequestIds.has(req.id);
                      const isBusy = resolvingId === req.id;

                      return (
                        <motion.li
                          key={req.id}
                          layout
                          initial={{ opacity: 0, y: -8 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, x: 16 }}
                          transition={{ duration: 0.24 }}
                          className={`flex flex-col justify-between gap-4 px-6 py-5 transition-colors duration-500 sm:flex-row sm:items-center ${
                            isHighlighted ? 'bg-[#fbf6ec] dark:bg-[#2a2117]' : ''
                          }`}
                        >
                          <div className="space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-base font-medium text-[#1c1917] dark:text-[#f5ede4]">
                                {req.guestName}
                              </span>
                              <span aria-hidden="true" className="text-[#d6c9b8] dark:text-[#4d3f3a]">
                                ·
                              </span>
                              <span className="font-mono text-xs text-[#78716c] tabular-nums dark:text-[#a89b91]">
                                {new Date(req.createdAt).toLocaleString([], {
                                  month: 'short',
                                  day: 'numeric',
                                  hour: '2-digit',
                                  minute: '2-digit',
                                })}
                              </span>
                            </div>
                            {req.note && (
                              <p className="text-sm text-[#57534e] dark:text-[#bfb3a9]">{req.note}</p>
                            )}
                          </div>

                          <div className="flex items-center gap-2.5 shrink-0">
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleResolveRequest(req.id, 'approve')}
                              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#2f6f4e] px-4 text-xs font-medium text-white transition-colors hover:bg-[#25593e] disabled:opacity-60 whitespace-nowrap shrink-0"
                            >
                              <Check className="h-3.5 w-3.5" />
                              Approve
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => {
                                setRejectingRequest(req);
                                setRejectAdminMsg('');
                              }}
                              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#dfd5c8] bg-white px-4 text-xs font-medium text-[#991b1b] transition-colors hover:bg-[#fef2f2] disabled:opacity-60 dark:border-[#3b302c] dark:bg-[#14100f] dark:text-[#fca5a5] dark:hover:bg-[#7f1d1d]/30 whitespace-nowrap shrink-0"
                            >
                              <X className="h-3.5 w-3.5" />
                              Reject
                            </button>
                          </div>
                        </motion.li>
                      );
                    })}
                  </AnimatePresence>
                </ul>
              )}
            </div>

            {reviewedRequests.length > 0 && (
              <div className="overflow-hidden rounded-xl border border-[#e5ddd2] bg-white dark:border-[#342a27] dark:bg-[#1c1614]">
                <div className="border-b border-[#e5ddd2] px-6 py-3.5 dark:border-[#342a27]">
                  <h3 className="text-xs font-medium tracking-wider text-[#78716c] uppercase dark:text-[#a89b91]">
                    Recently Reviewed
                  </h3>
                </div>
                <ul className="divide-y divide-[#efe7dc] text-sm dark:divide-[#2c2320]">
                  {reviewedRequests.map((req) => (
                    <li
                      key={req.id}
                      className="flex items-center justify-between gap-4 px-6 py-3"
                    >
                      <span className="font-medium text-[#1c1917] dark:text-[#f5ede4]">
                        {req.guestName}
                      </span>
                      <div className="flex items-center gap-3 text-xs">
                        <span
                          className={
                            req.status === 'approved'
                              ? 'font-medium text-[#2f6f4e] dark:text-[#74c69d]'
                              : 'font-medium text-[#991b1b] dark:text-[#fca5a5]'
                          }
                        >
                          {req.status === 'approved' ? 'Approved · Whitelisted' : 'Rejected'}
                        </span>
                        <span aria-hidden="true" className="text-[#d6c9b8] dark:text-[#4d3f3a]">
                          ·
                        </span>
                        <span className="font-mono text-[#78716c] tabular-nums dark:text-[#a89b91]">
                          {req.reviewedAt ? new Date(req.reviewedAt).toLocaleDateString() : '—'}
                        </span>
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </section>
        )}

        {/* Tab 3: Survey Responses & Export */}
        {activeTab === 'responses' && (
          <section className="overflow-hidden rounded-xl border border-[#e5ddd2] bg-white dark:border-[#342a27] dark:bg-[#1c1614]">
            <div className="flex flex-col justify-between gap-4 border-b border-[#e5ddd2] px-6 py-4 sm:flex-row sm:items-center dark:border-[#342a27]">
              <div>
                <h2 className="font-serif text-2xl font-medium text-[#1c1917] dark:text-[#f5ede4]">
                  RSVP Survey Responses
                </h2>
                <p className="text-xs text-[#78716c] dark:text-[#a89b91]">
                  Final locked guest responses synced live from Cloud SQL.
                </p>
              </div>
              <button
                type="button"
                onClick={handleExportPdf}
                disabled={snapshot.responses.length === 0}
                className="inline-flex h-9 items-center gap-2 rounded-lg bg-[#6B0F1A] px-4 text-xs font-medium text-white transition-opacity hover:opacity-90 disabled:opacity-50 dark:bg-[#D47A84] dark:text-[#110709] whitespace-nowrap shrink-0"
              >
                <Download className="h-3.5 w-3.5" />
                Export PDF
              </button>
            </div>

            {snapshot.responses.length === 0 ? (
              <div className="p-12 text-center">
                <p className="font-serif text-2xl text-[#1c1917] dark:text-[#f5ede4]">
                  No responses recorded yet
                </p>
                <p className="mt-1 text-sm text-[#78716c] dark:text-[#a89b91]">
                  Submitted RSVPs will stream in here automatically.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-[#e5ddd2] bg-[#faf6f0] text-xs font-medium text-[#78716c] dark:border-[#342a27] dark:bg-[#161110] dark:text-[#a89b91]">
                      <th className="px-6 py-3">Guest Name</th>
                      <th className="px-4 py-3">Attendance</th>
                      <th className="px-4 py-3">Party &amp; Joining</th>
                      <th className="px-4 py-3">Dietary &amp; Song</th>
                      <th className="px-4 py-3">Reason / Couple Message</th>
                      <th className="px-6 py-3 text-right">Submitted</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#efe7dc] dark:divide-[#2c2320]">
                    {snapshot.responses.map((resp) => (
                      <tr
                        key={resp.id}
                        className={`transition-colors duration-500 ${
                          highlightedGuestIds.has(resp.guestId)
                            ? 'bg-[#eef6f1] dark:bg-[#173222]/45'
                            : 'hover:bg-[#fdfbf7] dark:hover:bg-[#231c1a]'
                        }`}
                      >
                        <td className="px-6 py-3.5 font-medium text-[#1c1917] whitespace-nowrap dark:text-[#f5ede4]">
                          {resp.guestName}
                        </td>
                        <td className="px-4 py-3.5 whitespace-nowrap">
                          <span
                            className={`text-xs font-medium ${
                              resp.attending
                                ? 'text-[#2f6f4e] dark:text-[#74c69d]'
                                : 'text-[#991b1b] dark:text-[#fca5a5]'
                            }`}
                          >
                            {resp.attending ? 'Attending' : 'Declined'}
                          </span>
                        </td>
                        <td className="px-4 py-3.5 text-xs text-[#44403c] dark:text-[#dfd3c7]">
                          {resp.attending ? (
                            <div className="space-y-0.5">
                              {resp.partySize != null && (
                                <div className="font-mono font-medium tabular-nums">
                                  {resp.partySize} {resp.partySize === 1 ? 'Seat' : 'Seats'}
                                </div>
                              )}
                              <div className="text-[#78716c] dark:text-[#a89b91]">
                                {resp.attendanceScope || 'Ceremony & Reception'}
                              </div>
                            </div>
                          ) : (
                            <span className="text-[#a8a29e] dark:text-[#6e625b]">—</span>
                          )}
                        </td>
                        <td className="max-w-xs px-4 py-3.5 text-xs text-[#57534e] dark:text-[#bfb3a9]">
                          {resp.attending && (resp.dietaryNotes || resp.songRequest) ? (
                            <div className="space-y-0.5">
                              {resp.dietaryNotes && (
                                <div>
                                  <span className="font-medium text-[#44403c] dark:text-[#dfd3c7]">
                                    Meal:{' '}
                                  </span>
                                  {resp.dietaryNotes}
                                </div>
                              )}
                              {resp.songRequest && (
                                <div>
                                  <span className="font-medium text-[#44403c] dark:text-[#dfd3c7]">
                                    Song:{' '}
                                  </span>
                                  {resp.songRequest}
                                </div>
                              )}
                            </div>
                          ) : (
                            <span className="text-[#a8a29e] dark:text-[#6e625b]">—</span>
                          )}
                        </td>
                        <td className="max-w-sm px-4 py-3.5 text-sm text-[#44403c] dark:text-[#dfd3c7]">
                          <div className="space-y-1">
                            {!resp.attending && resp.absenceReason && (
                              <p className="text-xs text-[#57534e] dark:text-[#bfb3a9]">
                                Reason: {resp.absenceReason}
                              </p>
                            )}
                            {resp.coupleMessage ? (
                              <span className="font-serif text-base italic">
                                “{resp.coupleMessage}”
                              </span>
                            ) : !resp.absenceReason ? (
                              <span className="text-xs text-[#a8a29e] dark:text-[#6e625b]">—</span>
                            ) : null}
                          </div>
                        </td>
                        <td className="px-6 py-3.5 text-right font-mono text-xs text-[#78716c] tabular-nums whitespace-nowrap dark:text-[#a89b91]">
                          {new Date(resp.submittedAt).toLocaleString([], {
                            month: 'short',
                            day: 'numeric',
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}

        {/* Tab 4: User Reports Management */}
        {activeTab === 'reports' && (
          <section className="space-y-5">
            <div className="flex flex-col justify-between gap-4 rounded-xl border border-[#e5ddd2] bg-white p-5 sm:flex-row sm:items-center sm:p-6 dark:border-[#342a27] dark:bg-[#1c1614]">
              <div>
                <h2 className="font-serif text-2xl font-medium text-[#1c1917] dark:text-[#f5ede4]">
                  User Reports &amp; Bug Inbox
                </h2>
                <p className="text-xs text-[#78716c] dark:text-[#a89b91]">
                  Submissions from Report. Send official responses directly to reporters.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {(['all', 'open', 'reviewing', 'resolved', 'dismissed', 'false_report'] as const).map(
                  (st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => setReportFilter(st)}
                      className={`rounded-lg px-3 py-1.5 text-xs font-medium capitalize ${
                        reportFilter === st
                          ? 'bg-[#63212B] text-white dark:bg-[#E8C1CA] dark:text-[#120f0e]'
                          : 'bg-[#f6efe6] text-[#57534e] dark:bg-[#14100f] dark:text-[#a89b91]'
                      }`}
                    >
                      {st === 'false_report' ? 'False Report' : st}
                    </button>
                  )
                )}
                <button
                  type="button"
                  onClick={() => void loadReports()}
                  className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#dfd5c8] px-3 text-xs font-medium text-[#44403c] dark:border-[#3b302c] dark:text-[#cfc3b8]"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${reportsLoading ? 'animate-spin' : ''}`} />
                  Refresh
                </button>
              </div>
            </div>

            {reportsLoading && reports.length === 0 ? (
              <div className="rounded-xl border border-[#e5ddd2] bg-white p-8 text-center text-sm text-[#78716c] dark:border-[#342a27] dark:bg-[#1c1614]">
                Loading reports...
              </div>
            ) : (
              <div className="space-y-4">
                {reports
                  .filter((r) => reportFilter === 'all' || r.status === reportFilter)
                  .map((report) => (
                    <div
                      key={report.id}
                      className="rounded-xl border border-[#e5ddd2] bg-white p-5 sm:p-6 dark:border-[#342a27] dark:bg-[#1c1614]"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div>
                          <div className="flex flex-wrap items-center gap-2 text-xs text-[#78716c] dark:text-[#a89b91]">
                            <span className="font-mono font-semibold text-[#63212B] dark:text-[#E8C1CA]">
                              {report.reportCode}
                            </span>
                            <span>·</span>
                            <span className="uppercase">{report.category}</span>
                            <span>·</span>
                            <span>From {report.reporterLabel}</span>
                            {report.targetRef && (
                              <>
                                <span>·</span>
                                <span>Target: {report.targetRef}</span>
                              </>
                            )}
                          </div>
                          <h3 className="mt-1 font-serif text-xl font-medium text-[#1c1917] dark:text-[#f5ede4]">
                            {report.subject}
                          </h3>
                        </div>
                        <span className="font-mono text-xs uppercase text-[#57534e] dark:text-[#bfb3a9]">
                          {report.status === 'false_report' ? 'False Report' : report.status}
                        </span>
                      </div>

                      <p className="mt-3 text-sm leading-relaxed text-[#44403c] dark:text-[#dfd3c7]">
                        {report.details}
                      </p>

                      {report.attachments && report.attachments.length > 0 && (
                        <div className="mt-4 space-y-2 border-t border-[#efe7dc] pt-3 dark:border-[#2c2320]">
                          <p className="text-[11px] font-semibold uppercase tracking-wider text-[#63212B] dark:text-[#E8C1CA]">
                            Attached Media ({report.attachments.length})
                          </p>
                          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                            {report.attachments.map((att) =>
                              att.mediaType === 'image' && att.dataUrl ? (
                                <button
                                  key={att.id}
                                  type="button"
                                  onClick={() => setZoomedReportImage(att.dataUrl || null)}
                                  className="overflow-hidden rounded-lg border border-[#dfd5c8] bg-[#fdfbf7] text-left hover:opacity-90 dark:border-[#342a27] dark:bg-[#120f0e]"
                                >
                                  <img
                                    src={att.dataUrl}
                                    alt={att.name || 'Report screenshot'}
                                    className="h-44 w-full object-cover"
                                  />
                                </button>
                              ) : att.mediaUrl ? (
                                <div
                                  key={att.id}
                                  className="overflow-hidden rounded-lg border border-[#dfd5c8] bg-black dark:border-[#342a27]"
                                >
                                  <video
                                    controls
                                    preload="metadata"
                                    playsInline
                                    src={`${att.mediaUrl}?at=${encodeURIComponent(token || '')}`}
                                    className="h-44 w-full object-contain"
                                  />
                                </div>
                              ) : null
                            )}
                          </div>
                        </div>
                      )}

                      {report.adminReply && (
                        <div className="mt-3 rounded-lg border border-[#2f6f4e]/25 bg-[#eef6f1] p-3 text-xs text-[#1f5137] dark:border-[#74c69d]/25 dark:bg-[#143322]/35 dark:text-[#bbf7d0]">
                          <strong>Sent Reply:</strong> {report.adminReply}
                        </div>
                      )}

                      <div className="mt-4 flex flex-col gap-3 border-t border-[#efe7dc] pt-4 sm:flex-row sm:items-center dark:border-[#2c2320]">
                        <select
                          aria-label={`Report status for ${report.reportCode}`}
                          value={statusDrafts[report.id] || report.status}
                          onChange={(e) =>
                            setStatusDrafts((prev) => ({
                              ...prev,
                              [report.id]: e.target.value as UserReportDTO['status'],
                            }))
                          }
                          className="h-9 rounded-lg border border-[#dfd5c8] bg-[#fdfbf7] px-3 text-xs text-[#1c1917] dark:border-[#3b302c] dark:bg-[#120f0e] dark:text-[#f5ede4]"
                        >
                          <option value="open">Open</option>
                          <option value="reviewing">Reviewing</option>
                          <option value="resolved">Resolved</option>
                          <option value="dismissed">Dismissed</option>
                          <option value="false_report">False Report</option>
                        </select>

                        <input
                          type="text"
                          value={replyDrafts[report.id] ?? report.adminReply ?? ''}
                          onChange={(e) =>
                            setReplyDrafts((prev) => ({ ...prev, [report.id]: e.target.value }))
                          }
                          placeholder="Write response to reporter..."
                          className="h-9 flex-1 rounded-lg border border-[#dfd5c8] bg-[#fdfbf7] px-3.5 text-xs text-[#1c1917] dark:border-[#3b302c] dark:bg-[#120f0e] dark:text-[#f5ede4]"
                        />

                        <button
                          type="button"
                          disabled={replyingReportId === report.id}
                          onClick={() => void handleReplyReport(report.id)}
                          className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#63212B] px-4 text-xs font-semibold text-white hover:bg-[#4e1820] disabled:opacity-60 dark:bg-[#984A57] whitespace-nowrap shrink-0"
                        >
                          <Send className="h-3.5 w-3.5" />
                          {replyingReportId === report.id ? 'Sending...' : 'Send Reply'}
                        </button>
                      </div>
                    </div>
                  ))}
                {reports.length === 0 && (
                  <div className="rounded-xl border border-[#e5ddd2] bg-white p-10 text-center text-sm text-[#78716c] dark:border-[#342a27] dark:bg-[#1c1614]">
                    No user reports submitted yet.
                  </div>
                )}
              </div>
            )}
          </section>
        )}

        {/* Tab 4B: 48-Hour Recovery Bin (Accounts, Posts, Messages) */}
        {activeTab === 'recovery' && (
          <section className="space-y-5">
            <div className="flex flex-col justify-between gap-4 rounded-xl border border-[#e5ddd2] bg-white p-5 sm:flex-row sm:items-center sm:p-6 dark:border-[#342a27] dark:bg-[#1c1614]">
              <div>
                <h2 className="font-serif text-2xl font-medium text-[#1c1917] dark:text-[#f5ede4]">
                  48-Hour Recovery Bin
                </h2>
                <p className="text-xs text-[#78716c] dark:text-[#a89b91]">
                  Deleted guest accounts, posts, and messages stay recoverable for 48 hours before permanent removal.
                </p>
              </div>
              <button
                type="button"
                onClick={() => void loadRecoveryBin()}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#dfd5c8] px-3.5 text-xs font-medium text-[#44403c] dark:border-[#3b302c] dark:text-[#cfc3b8]"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${recoveryLoading ? 'animate-spin' : ''}`} />
                Refresh Bin
              </button>
            </div>

            {recoveryNotice && (
              <div className="rounded-xl border border-[#2f6f4e]/30 bg-[#eef6f1] px-4 py-3 text-xs font-medium text-[#1f5137] dark:border-[#74c69d]/30 dark:bg-[#143322]/40 dark:text-[#bbf7d0]">
                {recoveryNotice}
              </div>
            )}

            {recoveryLoading && recoveryItems.length === 0 ? (
              <div className="rounded-xl border border-[#e5ddd2] bg-white p-8 text-center text-sm text-[#78716c] dark:border-[#342a27] dark:bg-[#1c1614]">
                Loading recovery bin...
              </div>
            ) : recoveryItems.length === 0 ? (
              <div className="rounded-xl border border-[#e5ddd2] bg-white p-10 text-center text-sm text-[#78716c] dark:border-[#342a27] dark:bg-[#1c1614]">
                No deleted accounts, posts, or messages are waiting in the 48-hour recovery bin.
              </div>
            ) : (
              <div className="space-y-3">
                {recoveryItems.map((item) => {
                  const remainingMs = Math.max(0, new Date(item.expiresAt).getTime() - Date.now());
                  const remainingHours = Math.floor(remainingMs / 3_600_000);
                  const remainingMins = Math.floor((remainingMs % 3_600_000) / 60_000);
                  const typeLabel =
                    item.itemType === 'guest'
                      ? 'Account'
                      : item.itemType === 'post'
                        ? 'Post'
                        : 'Message';
                  return (
                    <div
                      key={item.id}
                      className="flex flex-col justify-between gap-4 rounded-xl border border-[#e5ddd2] bg-white p-5 sm:flex-row sm:items-center dark:border-[#342a27] dark:bg-[#1c1614]"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-[#6B0F1A] dark:text-[#E8C1CA]">
                          <span>{typeLabel}</span>
                          <span>·</span>
                          <span className="font-mono text-[#78716c] dark:text-[#a89b91]">
                            Deleted by {item.deletedBy}
                          </span>
                          <span>·</span>
                          <span className="font-mono text-[#b45309] dark:text-[#fbbf24]">
                            {remainingHours}h {remainingMins}m left
                          </span>
                        </div>
                        <p className="mt-1 font-serif text-lg font-medium text-[#1c1917] dark:text-[#f5ede4]">
                          {item.itemLabel}
                        </p>
                        {item.summary && (
                          <p className="mt-0.5 line-clamp-2 text-xs text-[#57534e] dark:text-[#bfb3a9]">
                            {item.summary}
                          </p>
                        )}
                        <p className="mt-1 font-mono text-[11px] text-[#78716c] dark:text-[#a89b91]">
                          Deleted {new Date(item.deletedAt).toLocaleString()} · Expires{' '}
                          {new Date(item.expiresAt).toLocaleString()}
                        </p>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          disabled={recoveryBusyId === item.id}
                          onClick={() => void handleRestoreRecoveryItem(item)}
                          className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#2f6f4e] px-3.5 text-xs font-semibold text-white hover:bg-[#25593e] disabled:opacity-50"
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                          <span>Recover</span>
                        </button>
                        <button
                          type="button"
                          disabled={recoveryBusyId === item.id}
                          onClick={() => void handlePermanentDeleteRecoveryItem(item)}
                          className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#dc2626]/30 bg-white px-3 text-xs font-semibold text-[#991b1b] hover:bg-[#fef2f2] disabled:opacity-50 dark:border-[#f87171]/30 dark:bg-[#14100f] dark:text-[#fca5a5]"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          <span>Delete Permanently</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        )}

        {/* Tab 4C: Admin-Only Music Player (YouTube & Audio Sync) */}
        {activeTab === 'music' && (
          <AdminMusicPlayer
            adminToken={token || ''}
            music={
              runtimeState?.music || {
                sourceType: null,
                url: null,
                title: null,
                isPlaying: false,
                positionMs: 0,
                updatedAt: null,
                queue: [],
              }
            }
            onRuntimeStateUpdated={(next) => setRuntimeState(next)}
          />
        )}

        {/* Tab 5: Server & Component Status */}
        {activeTab === 'server' && (
          <section className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[#e5ddd2] bg-white p-5 sm:p-6 dark:border-[#342a27] dark:bg-[#1c1614]">
              <div>
                <h2 className="font-serif text-2xl font-medium text-[#1c1917] dark:text-[#f5ede4]">
                  Server Health &amp; Component Monitor
                </h2>
                <p className="text-xs text-[#78716c] dark:text-[#a89b91]">
                  Manage live Feature, Design, and System health displayed on the public Server status page.
                </p>
              </div>
              <button
                type="button"
                onClick={() => void loadServerComponents()}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#dfd5c8] px-3.5 text-xs font-medium text-[#44403c] dark:border-[#3b302c] dark:text-[#cfc3b8]"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${serverLoading ? 'animate-spin' : ''}`} />
                Refresh
              </button>
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {serverComponents.map((comp) => {
                const isBusy = updatingServerSlug === comp.slug;
                return (
                  <div
                    key={comp.slug}
                    className="rounded-xl border border-[#e5ddd2] bg-white p-5 dark:border-[#342a27] dark:bg-[#1c1614]"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="text-[11px] font-semibold tracking-wider uppercase text-[#78716c] dark:text-[#a89b91]">
                          {comp.category} · {comp.slug}
                        </p>
                        <h3 className="mt-0.5 font-serif text-xl font-medium text-[#1c1917] dark:text-[#f5ede4]">
                          {comp.name}
                        </h3>
                      </div>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() =>
                          void handleUpdateServerComponent(comp.slug, {
                            workingProperly: !comp.workingProperly,
                            status: !comp.workingProperly ? 'operational' : 'degraded',
                          })
                        }
                        className={`rounded-lg px-3 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 ${
                          comp.workingProperly
                            ? 'bg-[#eef6f1] text-[#2f6f4e] dark:bg-[#143322]/50 dark:text-[#74c69d]'
                            : 'bg-[#fef2f2] text-[#991b1b] dark:bg-[#7f1d1d]/40 dark:text-[#fca5a5]'
                        }`}
                      >
                        {comp.workingProperly ? 'Working Normally' : 'Issue Flagged'}
                      </button>
                    </div>

                    <div className="mt-4 flex flex-wrap items-center gap-2">
                      <select
                        aria-label={`Status for ${comp.name}`}
                        value={comp.status}
                        disabled={isBusy}
                        onChange={(e) =>
                          void handleUpdateServerComponent(comp.slug, {
                            status: e.target.value as ServerComponentDTO['status'],
                          })
                        }
                        className="h-8 rounded-lg border border-[#dfd5c8] bg-[#fdfbf7] px-2.5 text-xs text-[#1c1917] dark:border-[#3b302c] dark:bg-[#120f0e] dark:text-[#f5ede4]"
                      >
                        <option value="operational">Operational</option>
                        <option value="degraded">Degraded</option>
                        <option value="maintenance">Maintenance</option>
                        <option value="offline">Offline</option>
                      </select>

                      <input
                        type="text"
                        value={serverNoteDrafts[comp.slug] ?? comp.note ?? ''}
                        onChange={(e) =>
                          setServerNoteDrafts((prev) => ({
                            ...prev,
                            [comp.slug]: e.target.value,
                          }))
                        }
                        placeholder="Status note..."
                        className="h-8 flex-1 rounded-lg border border-[#dfd5c8] bg-[#fdfbf7] px-3 text-xs text-[#1c1917] dark:border-[#3b302c] dark:bg-[#120f0e] dark:text-[#f5ede4]"
                      />
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() =>
                          void handleUpdateServerComponent(comp.slug, {
                            note: serverNoteDrafts[comp.slug] ?? comp.note ?? '',
                          })
                        }
                        className="h-8 rounded-lg border border-[#dfd5c8] px-3 text-xs font-medium text-[#1c1917] hover:bg-[#f6efe6] dark:border-[#3b302c] dark:text-[#f5ede4] dark:hover:bg-[#2a211e]"
                      >
                        Save Note
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* Tab 6: Developer Runtime & Experimental Controls */}
        {activeTab === 'runtime' && (
          <section className="space-y-5">
            <div className="rounded-xl border border-[#e5ddd2] bg-white p-6 dark:border-[#342a27] dark:bg-[#1c1614]">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2 text-xs font-semibold tracking-wider uppercase text-[#63212B] dark:text-[#E8C1CA]">
                    <Cpu className="h-4 w-4" />
                    <span>Developer Experimental Controls</span>
                  </div>
                  <h2 className="mt-1 font-serif text-2xl font-medium text-[#1c1917] dark:text-[#f5ede4]">
                    END SESSION, RESET_SESSION &amp; Runtime Toggles
                  </h2>
                  <p className="mt-1 text-xs text-[#78716c] dark:text-[#a89b91]">
                    Manage live site lockdown (Live Session bypass for Developers), 10-second session reset notices, and experimental flags.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void loadRuntimeState()}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#dfd5c8] px-3.5 text-xs font-medium text-[#44403c] dark:border-[#3b302c] dark:text-[#cfc3b8]"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  Sync State
                </button>
              </div>

              {runtimeState && (
                <div className="mt-6 space-y-5">
                  <div className="flex flex-wrap items-center gap-3 border-b border-[#efe7dc] pb-5 dark:border-[#2c2320]">
                    <button
                      type="button"
                      disabled={runtimeSaving}
                      onClick={() =>
                        void handleUpdateRuntime({ sessionEnded: !runtimeState.sessionEnded })
                      }
                      className={`inline-flex h-10 items-center gap-2 rounded-xl px-5 text-xs font-bold text-white transition-colors ${
                        runtimeState.sessionEnded
                          ? 'bg-[#2f6f4e] hover:bg-[#25593e]'
                          : 'bg-[#991b1b] hover:bg-[#7f1d1d]'
                      }`}
                    >
                      {runtimeState.sessionEnded ? 'Resume Live Session' : 'END SESSION (Maintenance)'}
                    </button>

                    <button
                      type="button"
                      disabled={runtimeSaving}
                      onClick={() =>
                        void handleUpdateRuntime({
                          resetActiveUntil: new Date(Date.now() + 10_000).toISOString(),
                          resetSessionId: String(Date.now()),
                          resetNoticeMessage: 'Developer has reset the session. Returning to normal in 10 seconds...',
                        })
                      }
                      className="inline-flex h-10 items-center gap-2 rounded-xl border border-[#b45309]/40 bg-[#fbf6ec] px-5 text-xs font-bold text-[#b45309] hover:bg-[#f5ebd6] dark:border-[#fbbf24]/40 dark:bg-[#451a03]/40 dark:text-[#fbbf24]"
                    >
                      RESET_SESSION (10s Notice)
                    </button>
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    {(
                      [
                        { key: 'pictureUploadFreeze', label: 'Freeze Legacy Picture Uploads' },
                        { key: 'guardianStrictWeddingOnly', label: 'Strict Wedding-Only Guardian' },
                        { key: 'allowVipDuringMaintenance', label: 'Allow VIP During Maintenance' },
                        { key: 'disablePublicReports', label: 'Pause Public Report Submissions' },
                        { key: 'showLiveLatencyHud', label: 'Show Live Latency HUD' },
                        { key: 'justMonikaEnabled', label: 'Just.Monika (Upper-Left Black Corner & Page)' },
                      ] as Array<{ key: keyof SiteRuntimeStateDTO; label: string }>
                    ).map((toggle) => {
                      const active = Boolean(runtimeState[toggle.key]);
                      return (
                        <button
                          key={toggle.key}
                          type="button"
                          disabled={runtimeSaving}
                          onClick={() =>
                            void handleUpdateRuntime({ [toggle.key]: !active } as Partial<SiteRuntimeStateDTO>)
                          }
                          className={`flex items-center justify-between rounded-xl border px-4 py-3 text-xs font-semibold transition-colors ${
                            active
                              ? 'border-[#63212B] bg-[#FAF4F2] text-[#63212B] dark:border-[#E8C1CA] dark:bg-[#2a1a1d] dark:text-[#E8C1CA]'
                              : 'border-[#e5ddd2] bg-[#fdfbf7] text-[#57534e] dark:border-[#342a27] dark:bg-[#14100f] dark:text-[#bfb3a9]'
                          }`}
                        >
                          <span>{toggle.label}</span>
                          <span>{active ? 'ON' : 'OFF'}</span>
                        </button>
                      );
                    })}
                  </div>

                  {/* Message Global Editor */}
                  <div className="border-t border-[#efe7dc] pt-5 dark:border-[#2c2320]">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="text-xs font-semibold tracking-wider uppercase text-[#63212B] dark:text-[#E8C1CA]">
                          Message Global
                        </p>
                        <p className="mt-0.5 text-xs text-[#78716c] dark:text-[#a89b91]">
                          Broadcast a notice visible as &quot;Message from Global&quot; on both logged-in and non-logged-in pages.
                        </p>
                      </div>
                      {runtimeState.globalMessage && (
                        <span className="font-mono text-[11px] font-medium text-[#2f6f4e] dark:text-[#74c69d]">
                          Active
                        </span>
                      )}
                    </div>

                    <textarea
                      rows={3}
                      value={globalMessageDraft}
                      onChange={(e) => {
                        setGlobalMessageDraft(e.target.value);
                        if (globalMessageNotice) setGlobalMessageNotice(null);
                      }}
                      placeholder="Write a Message Global announcement for all visitors and logged-in guests..."
                      className="mt-3 w-full rounded-lg border border-[#dfd5c8] bg-[#fdfbf7] p-3 text-sm text-[#1c1917] focus:border-[#b06d63] focus:outline-none dark:border-[#3b302c] dark:bg-[#120f0e] dark:text-[#f5ede4]"
                    />

                    {globalMessageNotice && (
                      <p className="mt-2 text-xs font-medium text-[#2f6f4e] dark:text-[#74c69d]">
                        {globalMessageNotice}
                      </p>
                    )}

                    <div className="mt-3 flex flex-wrap items-center gap-2.5">
                      <button
                        type="button"
                        disabled={runtimeSaving}
                        onClick={async () => {
                          await handleUpdateRuntime({
                            globalMessage: globalMessageDraft.trim() || null,
                          });
                          setGlobalMessageNotice(
                            globalMessageDraft.trim()
                              ? 'Message Global published live to all screens.'
                              : 'Message Global cleared.'
                          );
                        }}
                        className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#63212B] px-4 text-xs font-semibold text-white hover:bg-[#4e1820] disabled:opacity-60 dark:bg-[#984A57] whitespace-nowrap shrink-0"
                      >
                        <Send className="h-3.5 w-3.5" />
                        <span>Publish Global Message</span>
                      </button>

                      {runtimeState.globalMessage && (
                        <button
                          type="button"
                          disabled={runtimeSaving}
                          onClick={async () => {
                            setGlobalMessageDraft('');
                            await handleUpdateRuntime({ globalMessage: null });
                            setGlobalMessageNotice('Message Global cleared.');
                          }}
                          className="inline-flex h-9 items-center rounded-lg border border-[#dfd5c8] px-3.5 text-xs font-medium text-[#57534e] hover:bg-[#f6efe6] disabled:opacity-60 dark:border-[#3b302c] dark:text-[#cfc3b8] dark:hover:bg-[#2a211e] whitespace-nowrap shrink-0"
                        >
                          Clear Global Message
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </div>
          </section>
        )}

        {/* Tab 7: Interactive Front Page Studio */}
        {activeTab === 'frontpage' && (
          <FrontPageEditor
            token={token}
            settings={settings}
            isDark={isDark}
            onSettingsChange={onSettingsUpdated}
          />
        )}

        {/* Tab 8: Editable Credits, Others & Facebook Links */}
        {activeTab === 'credits' && (
          <CreditsEditor
            token={token}
            settings={settings}
            onSettingsChange={onSettingsUpdated}
          />
        )}
      </main>

      {/* Edit Guest & Developer Message Modal */}
      <AnimatePresence>
        {editingGuest && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-[#1c1917]/40 px-4 py-6 backdrop-blur-xs dark:bg-black/65"
            onClick={() => setEditingGuest(null)}
          >
            <motion.form
              initial={{ opacity: 0, scale: 0.96, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 8 }}
              onClick={(e) => e.stopPropagation()}
              onSubmit={handleSaveAdminMessage}
              className="my-auto w-full max-w-md rounded-xl border border-[#e5ddd2] bg-[#fdfbf7] p-6 shadow-xl dark:border-[#342a27] dark:bg-[#1c1614]"
            >
              <h3 className="font-serif text-2xl font-medium text-[#1c1917] dark:text-[#f5ede4]">
                Manage {editingGuest.isDeveloper ? 'Developer' : editingGuest.fullName}
              </h3>

              <div className="mt-4 space-y-4">
                {!editingGuest.isDeveloper && (
                  <div className="rounded-lg border border-[#e5ddd2] bg-white p-3.5 dark:border-[#342a27] dark:bg-[#14100f]">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1c1917] dark:text-[#f5ede4]">
                        <KeyRound className="h-3.5 w-3.5 text-[#6B0F1A] dark:text-[#F3B6BE]" />
                        <span>4-Digit Account Passcode</span>
                      </span>
                      <span className="text-[11px] font-medium text-[#57534e] dark:text-[#bfb3a9]">
                        {editingGuest.hasPasscode
                          ? 'PIN Active'
                          : editingGuest.passcodeBypassed
                            ? 'Removed (Bypassed)'
                            : 'Guest Creates Own on Login'}
                      </span>
                    </div>
                    <div className="mt-2.5 flex flex-wrap gap-2">
                      <input
                        type="text"
                        inputMode="numeric"
                        maxLength={4}
                        value={editPasscodeInput}
                        onChange={(e) =>
                          setEditPasscodeInput(e.target.value.replace(/\D/g, '').slice(0, 4))
                        }
                        placeholder="4 digits (or blank = random)"
                        className="h-9 min-w-[140px] flex-1 rounded-lg border border-[#dfd5c8] bg-[#fdfbf7] px-3 font-mono text-xs tracking-widest text-[#1c1917] placeholder:font-sans placeholder:tracking-normal focus:border-[#6B0F1A] focus:outline-none dark:border-[#3b302c] dark:bg-[#120f0e] dark:text-[#f5ede4]"
                      />
                      <button
                        type="button"
                        disabled={passcodeBusy}
                        onClick={() =>
                          void handleAdminPasscodeAction(
                            editingGuest.id,
                            'set',
                            editPasscodeInput.trim() || undefined
                          )
                        }
                        className="h-9 rounded-lg bg-[#6B0F1A] px-3 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-50 whitespace-nowrap"
                      >
                        {editPasscodeInput.trim() ? 'Set 4-Digit PIN' : 'Random PIN'}
                      </button>
                      <button
                        type="button"
                        disabled={passcodeBusy}
                        onClick={() => void handleAdminPasscodeAction(editingGuest.id, 'remove')}
                        className="h-9 rounded-lg border border-[#dc2626]/35 bg-[#fef2f2] px-3 text-xs font-semibold text-[#991b1b] hover:bg-[#fee2e2] disabled:opacity-50 dark:border-[#f87171]/35 dark:bg-[#7f1d1d]/30 dark:text-[#fca5a5] whitespace-nowrap"
                      >
                        Remove PIN
                      </button>
                    </div>
                    {passcodeNotice && (
                      <p className="mt-2 text-[11px] font-medium text-[#1f5137] dark:text-[#74c69d]">
                        {passcodeNotice}
                      </p>
                    )}
                  </div>
                )}

                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="block text-xs font-semibold text-[#1c1917] dark:text-[#f5ede4]">
                      Message from Developer (No Name)
                    </label>
                    <div className="flex items-center gap-2">
                      <div className="inline-flex rounded-md border border-[#dfd5c8] bg-white p-0.5 dark:border-[#3b302c] dark:bg-[#120f0e]">
                        <button
                          type="button"
                          onClick={() => setEditDevMessageMode('message')}
                          className={`rounded px-2 py-0.5 text-[11px] font-semibold ${
                            editDevMessageMode === 'message'
                              ? 'bg-[#6B0F1A] text-white'
                              : 'text-[#57534e] dark:text-[#bfb3a9]'
                          }`}
                        >
                          Message
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditDevMessageMode('popup')}
                          className={`rounded px-2 py-0.5 text-[11px] font-semibold ${
                            editDevMessageMode === 'popup'
                              ? 'bg-[#6B0F1A] text-white'
                              : 'text-[#57534e] dark:text-[#bfb3a9]'
                          }`}
                        >
                          Pop Up
                        </button>
                      </div>
                      {editDevMessageValue && (
                        <button
                          type="button"
                          onClick={() => {
                            setEditDevMessageValue('');
                            setEditDevPopupHeadline('');
                            setEditDevMessageMode('message');
                          }}
                          className="text-[11px] font-medium text-[#6B0F1A] hover:underline dark:text-[#E8C1CA]"
                        >
                          Clear
                        </button>
                      )}
                    </div>
                  </div>
                  <p className="mt-0.5 text-[11px] text-[#57534e] dark:text-[#bfb3a9]">
                    {editDevMessageMode === 'popup'
                      ? 'Shows a Pop Up screen upon login requiring a Headline and Description.'
                      : 'Shown immediately upon login under "Message from Developer" with no sender name.'}
                  </p>
                  {editDevMessageMode === 'popup' && (
                    <input
                      type="text"
                      maxLength={140}
                      value={editDevPopupHeadline}
                      onChange={(e) => setEditDevPopupHeadline(e.target.value)}
                      placeholder="Pop Up Headline..."
                      className="mt-1.5 h-9 w-full rounded-lg border border-[#dfd5c8] bg-white px-3 text-sm font-medium text-[#1c1917] focus:border-[#63212B] focus:outline-none dark:border-[#3b302c] dark:bg-[#120f0e] dark:text-[#f5ede4]"
                    />
                  )}
                  <textarea
                    rows={3}
                    value={editDevMessageValue}
                    onChange={(e) => setEditDevMessageValue(e.target.value)}
                    placeholder={
                      editDevMessageMode === 'popup'
                        ? 'Pop Up Description...'
                        : 'Send a direct message from Developer...'
                    }
                    className="mt-1.5 w-full rounded-lg border border-[#dfd5c8] bg-white p-3 text-sm text-[#1c1917] focus:border-[#63212B] focus:outline-none dark:border-[#3b302c] dark:bg-[#120f0e] dark:text-[#f5ede4]"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between gap-2">
                    <label className="block text-xs font-semibold text-[#1c1917] dark:text-[#f5ede4]">
                      Organizer Restriction Note
                    </label>
                    {editMessageValue && (
                      <button
                        type="button"
                        onClick={() => setEditMessageValue('')}
                        className="text-[11px] font-medium text-[#6B0F1A] hover:underline dark:text-[#E8C1CA]"
                      >
                        Clear
                      </button>
                    )}
                  </div>
                  <p className="mt-0.5 text-[11px] text-[#57534e] dark:text-[#bfb3a9]">
                    Displayed if this guest&apos;s tier is set to Blacklist / Restricted. Clearing saves to 48h Recovery Bin.
                  </p>
                  <textarea
                    rows={3}
                    value={editMessageValue}
                    onChange={(e) => setEditMessageValue(e.target.value)}
                    placeholder="Write an organizer explanation..."
                    className="mt-1.5 w-full rounded-lg border border-[#dfd5c8] bg-white p-3 text-sm text-[#1c1917] focus:border-[#b06d63] focus:outline-none dark:border-[#3b302c] dark:bg-[#120f0e] dark:text-[#f5ede4]"
                  />
                </div>
              </div>

              <div className="mt-5 flex justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setEditingGuest(null)}
                  className="h-9 rounded-lg border border-[#dfd5c8] bg-white px-4 text-xs font-medium text-[#57534e] hover:bg-[#f6efe6] dark:border-[#3b302c] dark:bg-[#14100f] dark:text-[#cfc3b8] dark:hover:bg-[#2a211e] whitespace-nowrap shrink-0"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingMessage}
                  className="h-9 rounded-lg bg-[#6B0F1A] px-4 text-xs font-medium text-white hover:opacity-90 disabled:opacity-60 dark:bg-[#D47A84] dark:text-[#110709] whitespace-nowrap shrink-0"
                >
                  {savingMessage ? 'Saving...' : 'Save Messages'}
                </button>
              </div>
            </motion.form>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Reject Access Request Modal */}
      <AnimatePresence>
        {rejectingRequest && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-[#1c1917]/40 px-4 py-6 backdrop-blur-xs dark:bg-black/65"
            onClick={() => setRejectingRequest(null)}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 8 }}
              onClick={(e) => e.stopPropagation()}
              className="my-auto w-full max-w-md rounded-xl border border-[#e5ddd2] bg-[#fdfbf7] p-6 shadow-xl dark:border-[#342a27] dark:bg-[#1c1614]"
            >
              <h3 className="font-serif text-2xl font-medium text-[#1c1917] dark:text-[#f5ede4]">
                Reject Request from {rejectingRequest.guestName}
              </h3>
              <p className="mt-1 text-xs text-[#57534e] dark:text-[#bfb3a9]">
                Optionally add a restriction message to move this guest to Blacklist with a
                personalized note, or leave blank to simply reject.
              </p>
              <textarea
                rows={3}
                value={rejectAdminMsg}
                onChange={(e) => setRejectAdminMsg(e.target.value)}
                placeholder="Optional organizer message..."
                className="mt-4 w-full rounded-lg border border-[#dfd5c8] bg-white p-3.5 text-sm text-[#1c1917] focus:border-[#b06d63] focus:outline-none dark:border-[#3b302c] dark:bg-[#120f0e] dark:text-[#f5ede4]"
              />
              <div className="mt-5 flex justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setRejectingRequest(null)}
                  className="h-9 rounded-lg border border-[#dfd5c8] bg-white px-4 text-xs font-medium text-[#57534e] hover:bg-[#f6efe6] dark:border-[#3b302c] dark:bg-[#14100f] dark:text-[#cfc3b8] dark:hover:bg-[#2a211e] whitespace-nowrap shrink-0"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={resolvingId === rejectingRequest.id}
                  onClick={() =>
                    handleResolveRequest(
                      rejectingRequest.id,
                      'reject',
                      rejectAdminMsg.trim() || undefined
                    )
                  }
                  className="h-9 rounded-lg bg-[#991b1b] px-4 text-xs font-medium text-white hover:bg-[#7f1d1d] disabled:opacity-60 whitespace-nowrap shrink-0"
                >
                  Confirm Reject
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Change Admin Password & Recovery Secret Modal */}
      <AnimatePresence>
        {passwordModalOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-[#2A080C]/45 px-4 py-6 backdrop-blur-xs dark:bg-black/70"
            onClick={() => setPasswordModalOpen(false)}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 8 }}
              onClick={(e) => e.stopPropagation()}
              className="my-auto w-full max-w-md rounded-xl border border-[#E5C28E]/65 bg-white p-6 shadow-xl dark:border-[#3B1E23] dark:bg-[#1C0D11]"
            >
              <div className="flex items-start justify-between gap-4">
                <div>
                  <h3 className="font-serif text-2xl font-medium text-[#2A080C] dark:text-[#FAF2F2]">
                    Admin Password &amp; Recovery
                  </h3>
                  <p className="mt-1 text-xs text-[#6D3840] dark:text-[#CBB0B4]">
                    Update your organizer password or configure a backup recovery secret in case you forget it.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setPasswordModalOpen(false)}
                  aria-label="Close admin security dialog"
                  className="flex h-8 w-8 items-center justify-center rounded-lg text-[#6D3840] hover:bg-[#FCE7E5] dark:text-[#CBB0B4] dark:hover:bg-[#261116]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="mt-4 grid grid-cols-2 gap-1.5 rounded-lg border border-[#E5C28E]/55 bg-[#FFF5F5] p-1 dark:border-[#3B1E23] dark:bg-[#110709]">
                <button
                  type="button"
                  onClick={() => {
                    setSecurityTab('password');
                    setPasswordError(null);
                    setPasswordSuccess(null);
                  }}
                  className={`inline-flex h-8 items-center justify-center gap-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                    securityTab === 'password'
                      ? 'bg-[#6B0F1A] text-white dark:bg-[#D47A84] dark:text-[#110709]'
                      : 'text-[#6D3840] hover:text-[#2A080C] dark:text-[#CBB0B4] dark:hover:text-[#FAF2F2]'
                  }`}
                >
                  <KeyRound className="h-3.5 w-3.5" />
                  <span>Change Password</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSecurityTab('recovery');
                    setRecoverySecretError(null);
                    setRecoverySecretSuccess(null);
                  }}
                  className={`inline-flex h-8 items-center justify-center gap-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                    securityTab === 'recovery'
                      ? 'bg-[#6B0F1A] text-white dark:bg-[#D47A84] dark:text-[#110709]'
                      : 'text-[#6D3840] hover:text-[#2A080C] dark:text-[#CBB0B4] dark:hover:text-[#FAF2F2]'
                  }`}
                >
                  <ShieldCheck className="h-3.5 w-3.5" />
                  <span>Recovery Secret</span>
                </button>
              </div>

              {securityTab === 'password' ? (
                <form onSubmit={handleChangePassword} className="mt-5 space-y-3.5">
                  <div>
                    <label
                      htmlFor="current-admin-password"
                      className="mb-1 block text-xs font-medium text-[#4A1C23] dark:text-[#E7D4D7]"
                    >
                      Current Password
                    </label>
                    <input
                      id="current-admin-password"
                      type="password"
                      value={currentPassword}
                      onChange={(e) => setCurrentPassword(e.target.value)}
                      placeholder="Enter current password"
                      className="h-10 w-full rounded-lg border border-[#E5C28E]/70 bg-[#FFF5F5]/40 px-3.5 text-sm text-[#2A080C] focus:border-[#6B0F1A] focus:outline-none dark:border-[#47242A] dark:bg-[#110709] dark:text-[#FAF2F2]"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="new-admin-password"
                      className="mb-1 block text-xs font-medium text-[#4A1C23] dark:text-[#E7D4D7]"
                    >
                      New Password
                    </label>
                    <input
                      id="new-admin-password"
                      type="password"
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="Minimum 4 characters"
                      className="h-10 w-full rounded-lg border border-[#E5C28E]/70 bg-[#FFF5F5]/40 px-3.5 text-sm text-[#2A080C] focus:border-[#6B0F1A] focus:outline-none dark:border-[#47242A] dark:bg-[#110709] dark:text-[#FAF2F2]"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="confirm-admin-password"
                      className="mb-1 block text-xs font-medium text-[#4A1C23] dark:text-[#E7D4D7]"
                    >
                      Confirm New Password
                    </label>
                    <input
                      id="confirm-admin-password"
                      type="password"
                      value={confirmNewPassword}
                      onChange={(e) => setConfirmNewPassword(e.target.value)}
                      placeholder="Re-enter new password"
                      className="h-10 w-full rounded-lg border border-[#E5C28E]/70 bg-[#FFF5F5]/40 px-3.5 text-sm text-[#2A080C] focus:border-[#6B0F1A] focus:outline-none dark:border-[#47242A] dark:bg-[#110709] dark:text-[#FAF2F2]"
                    />
                  </div>

                  {passwordError && (
                    <p className="rounded-lg border border-[#dc2626]/25 bg-[#dc2626]/5 px-3.5 py-2.5 text-xs text-[#991b1b] dark:border-[#f87171]/30 dark:bg-[#7f1d1d]/25 dark:text-[#fecaca]">
                      {passwordError}
                    </p>
                  )}

                  {passwordSuccess && (
                    <p className="rounded-lg border border-[#2f6f4e]/25 bg-[#eef6f1] px-3.5 py-2.5 text-xs text-[#1f5137] dark:border-[#4ade80]/25 dark:bg-[#143322]/40 dark:text-[#bbf7d0]">
                      {passwordSuccess}
                    </p>
                  )}

                  <div className="flex justify-end gap-2.5 pt-1">
                    <button
                      type="button"
                      onClick={() => setPasswordModalOpen(false)}
                      className="h-9 rounded-lg border border-[#E5C28E]/70 bg-white px-4 text-xs font-medium text-[#6D3840] hover:bg-[#FFF5F5] dark:border-[#47242A] dark:bg-[#110709] dark:text-[#CBB0B4] dark:hover:bg-[#261116] whitespace-nowrap shrink-0"
                    >
                      Close
                    </button>
                    <button
                      type="submit"
                      disabled={changingPassword}
                      className="h-9 rounded-lg bg-[#6B0F1A] px-4 text-xs font-medium text-white hover:bg-[#520B13] disabled:opacity-60 dark:bg-[#D47A84] dark:text-[#110709] dark:hover:bg-[#E598A0] whitespace-nowrap shrink-0"
                    >
                      {changingPassword ? 'Updating...' : 'Update Password'}
                    </button>
                  </div>
                </form>
              ) : (
                <form onSubmit={handleSaveRecoverySecret} className="mt-5 space-y-3.5">
                  <div className="rounded-lg border border-[#E5C28E]/60 bg-[#FFF5F5]/70 px-3.5 py-2.5 text-xs text-[#6D3840] dark:border-[#3B1E23] dark:bg-[#261116] dark:text-[#CBB0B4]">
                    <span className="font-semibold text-[#2A080C] dark:text-[#FAF2F2]">
                      Status:{' '}
                    </span>
                    {recoverySecretConfigured === null
                      ? 'Checking...'
                      : recoverySecretConfigured
                        ? recoveryDbConfigured && recoveryEnvConfigured
                          ? 'Configured (Database & Environment Secret active)'
                          : recoveryDbConfigured
                            ? 'Configured (Saved securely in database)'
                            : 'Configured (Environment secret active)'
                        : 'Not set yet'}
                  </div>

                  <div>
                    <label
                      htmlFor="verify-admin-password-for-secret"
                      className="mb-1 block text-xs font-medium text-[#4A1C23] dark:text-[#E7D4D7]"
                    >
                      Current Admin Password
                    </label>
                    <input
                      id="verify-admin-password-for-secret"
                      type="password"
                      value={currentPassword}
                      onChange={(e) => setCurrentPassword(e.target.value)}
                      placeholder="Verify current admin password"
                      className="h-10 w-full rounded-lg border border-[#E5C28E]/70 bg-[#FFF5F5]/40 px-3.5 text-sm text-[#2A080C] focus:border-[#6B0F1A] focus:outline-none dark:border-[#47242A] dark:bg-[#110709] dark:text-[#FAF2F2]"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="new-recovery-secret"
                      className="mb-1 block text-xs font-medium text-[#4A1C23] dark:text-[#E7D4D7]"
                    >
                      {recoveryDbConfigured ? 'Replace Recovery Secret' : 'New Recovery Secret'}
                    </label>
                    <input
                      id="new-recovery-secret"
                      type="password"
                      value={recoverySecretInput}
                      onChange={(e) => setRecoverySecretInput(e.target.value)}
                      placeholder="Minimum 6 characters"
                      className="h-10 w-full rounded-lg border border-[#E5C28E]/70 bg-[#FFF5F5]/40 px-3.5 text-sm text-[#2A080C] focus:border-[#6B0F1A] focus:outline-none dark:border-[#47242A] dark:bg-[#110709] dark:text-[#FAF2F2]"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="confirm-recovery-secret"
                      className="mb-1 block text-xs font-medium text-[#4A1C23] dark:text-[#E7D4D7]"
                    >
                      Confirm Recovery Secret
                    </label>
                    <input
                      id="confirm-recovery-secret"
                      type="password"
                      value={confirmRecoverySecretInput}
                      onChange={(e) => setConfirmRecoverySecretInput(e.target.value)}
                      placeholder="Re-enter recovery secret"
                      className="h-10 w-full rounded-lg border border-[#E5C28E]/70 bg-[#FFF5F5]/40 px-3.5 text-sm text-[#2A080C] focus:border-[#6B0F1A] focus:outline-none dark:border-[#47242A] dark:bg-[#110709] dark:text-[#FAF2F2]"
                    />
                  </div>

                  {recoverySecretError && (
                    <p className="rounded-lg border border-[#dc2626]/25 bg-[#dc2626]/5 px-3.5 py-2.5 text-xs text-[#991b1b] dark:border-[#f87171]/30 dark:bg-[#7f1d1d]/25 dark:text-[#fecaca]">
                      {recoverySecretError}
                    </p>
                  )}

                  {recoverySecretSuccess && (
                    <p className="rounded-lg border border-[#2f6f4e]/25 bg-[#eef6f1] px-3.5 py-2.5 text-xs text-[#1f5137] dark:border-[#4ade80]/25 dark:bg-[#143322]/40 dark:text-[#bbf7d0]">
                      {recoverySecretSuccess}
                    </p>
                  )}

                  <div className="flex justify-end gap-2.5 pt-1">
                    <button
                      type="button"
                      onClick={() => setPasswordModalOpen(false)}
                      className="h-9 rounded-lg border border-[#E5C28E]/70 bg-white px-4 text-xs font-medium text-[#6D3840] hover:bg-[#FFF5F5] dark:border-[#47242A] dark:bg-[#110709] dark:text-[#CBB0B4] dark:hover:bg-[#261116] whitespace-nowrap shrink-0"
                    >
                      Close
                    </button>
                    <button
                      type="submit"
                      disabled={savingRecoverySecret}
                      className="h-9 rounded-lg bg-[#6B0F1A] px-4 text-xs font-medium text-white hover:bg-[#520B13] disabled:opacity-60 dark:bg-[#D47A84] dark:text-[#110709] dark:hover:bg-[#E598A0] whitespace-nowrap shrink-0"
                    >
                      {savingRecoverySecret ? 'Saving...' : 'Save Recovery Secret'}
                    </button>
                  </div>
                </form>
              )}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {zoomedReportImage && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={() => setZoomedReportImage(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-xs"
        >
          <button
            type="button"
            onClick={() => setZoomedReportImage(null)}
            aria-label="Close image preview"
            className="fixed top-4 right-4 inline-flex h-10 w-10 items-center justify-center rounded-full bg-white/15 text-white hover:bg-white/25"
          >
            <X className="h-5 w-5" />
          </button>
          <img
            src={zoomedReportImage}
            alt="Zoomed report attachment"
            onClick={(e) => e.stopPropagation()}
            className="max-h-[90vh] max-w-[95vw] rounded-xl object-contain shadow-2xl"
          />
        </div>
      )}
    </div>
  );
}
