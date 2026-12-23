import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
  type KeyboardEvent,
} from 'react';
import {
  ArrowLeft,
  Check,
  Download,
  FileText,
  Film,
  Globe,
  Image as ImageIcon,
  Lock,
  MessageCircle,
  Moon,
  Paperclip,
  Search,
  Send,
  ShieldCheck,
  Sun,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import { useGuestSession } from '../lib/guest-session-context';
import type { AppLanguage } from '../lib/i18n';
import type {
  ChatActiveStatus,
  ChatAttachmentDTO,
  ChatMessageDTO,
  ChatOverviewResponseDTO,
  DirectChatResponseDTO,
  WeddingSettingsDTO,
} from '../types/wedding';
import { HamburgerMenu } from './HamburgerMenu';
import { PortalFooter } from './PortalFooter';
import { PostCountAvatar } from './PostCountAvatar';

interface ChatPageProps {
  settings: WeddingSettingsDTO;
  isDark: boolean;
  language: AppLanguage;
  chatVersion?: number;
  onToggleTheme: () => void;
  onOpenHome: () => void;
  onOpenLogs: () => void;
  onOpenCredits: () => void;
  onOpenAdmin: () => void;
  onOpenTerms?: () => void;
  onOpenPrivacy?: () => void;
}

function formatFileSize(bytes?: number): string {
  if (!bytes || bytes <= 0) return 'File';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatMessageTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString([], {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function StatusDot({ status }: { status: ChatActiveStatus }) {
  const colorClass =
    status === 'active'
      ? 'bg-emerald-500 ring-white dark:ring-[#1C0D11]'
      : status === 'recent'
        ? 'bg-amber-500 ring-white dark:ring-[#1C0D11]'
        : 'bg-stone-400 ring-white dark:ring-[#1C0D11]';
  return (
    <span
      aria-hidden="true"
      className={`h-2.5 w-2.5 rounded-full ring-2 ${colorClass}`}
    />
  );
}

function statusTextColor(status: ChatActiveStatus): string {
  if (status === 'active') return 'text-emerald-700 dark:text-emerald-400';
  if (status === 'recent') return 'text-amber-700 dark:text-amber-400';
  return 'text-[#6D3840]/75 dark:text-[#CBB0B4]/70';
}

export function ChatPage({
  settings,
  isDark,
  language,
  chatVersion = 0,
  onToggleTheme,
  onOpenHome,
  onOpenLogs,
  onOpenCredits,
  onOpenAdmin,
  onOpenTerms,
  onOpenPrivacy,
}: ChatPageProps) {
  const { guestProfile, guestToken } = useGuestSession();
  const [overview, setOverview] = useState<ChatOverviewResponseDTO | null>(null);
  const [selectedRoom, setSelectedRoom] = useState<'public' | number>('public');
  const [publicMessages, setPublicMessages] = useState<ChatMessageDTO[]>([]);
  const [directData, setDirectData] = useState<DirectChatResponseDTO | null>(null);
  const [loadingOverview, setLoadingOverview] = useState(false);
  const [loadingThread, setLoadingThread] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [mobileShowThread, setMobileShowThread] = useState(false);

  const [messageDraft, setMessageDraft] = useState('');
  const [pendingAttachments, setPendingAttachments] = useState<ChatAttachmentDTO[]>([]);
  const [uploadingFiles, setUploadingFiles] = useState(false);
  const [sending, setSending] = useState(false);
  const [trustBusy, setTrustBusy] = useState(false);
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [zoomedImageUrl, setZoomedImageUrl] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  const loadOverview = useCallback(async (silent = false) => {
    if (!guestToken) return;
    if (!silent) setLoadingOverview(true);
    try {
      const res = await fetch('/api/chat/overview', {
        cache: 'no-store',
        headers: { 'x-guest-token': guestToken },
      });
      const data = await res.json().catch(() => null);
      if (res.ok && data && Array.isArray(data.threads)) {
        setOverview(data as ChatOverviewResponseDTO);
      }
    } catch {
      // Ignore transient errors
    } finally {
      if (!silent) setLoadingOverview(false);
    }
  }, [guestToken]);

  const loadActiveThread = useCallback(
    async (silent = false) => {
      if (!guestToken) return;
      if (!silent) setLoadingThread(true);
      try {
        if (selectedRoom === 'public') {
          const res = await fetch('/api/chat/public', {
            cache: 'no-store',
            headers: { 'x-guest-token': guestToken },
          });
          const data = await res.json().catch(() => null);
          if (res.ok && Array.isArray(data?.messages)) {
            setPublicMessages(data.messages);
          } else if (!res.ok && data?.error) {
            setErrorMsg(data.error);
          }
        } else {
          const res = await fetch(`/api/chat/direct/${selectedRoom}`, {
            cache: 'no-store',
            headers: { 'x-guest-token': guestToken },
          });
          const data = await res.json().catch(() => null);
          if (res.ok && data?.pairKey) {
            setDirectData(data as DirectChatResponseDTO);
          } else if (!res.ok && data?.error) {
            setErrorMsg(data.error);
          }
        }
      } catch {
        if (!silent) setErrorMsg('Connection error while loading messages.');
      } finally {
        if (!silent) setLoadingThread(false);
      }
    },
    [guestToken, selectedRoom]
  );

  useEffect(() => {
    if (!guestToken) return;
    void loadOverview(false);
    const interval = window.setInterval(() => {
      void loadOverview(true);
    }, 20000);
    return () => window.clearInterval(interval);
  }, [guestToken, chatVersion, loadOverview]);

  useEffect(() => {
    if (!guestToken) return;
    setErrorMsg(null);
    void loadActiveThread(chatVersion > 0);
  }, [guestToken, selectedRoom, chatVersion, loadActiveThread]);

  const activeMessages = useMemo(
    () => (selectedRoom === 'public' ? publicMessages : directData?.messages || []),
    [selectedRoom, publicMessages, directData?.messages]
  );

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [activeMessages.length, selectedRoom]);

  // Filter strictly by status or message preview — never expose or match real guest names
  const filteredThreads = useMemo(() => {
    const list = overview?.threads || [];
    const q = searchQuery.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (th) =>
        th.otherGuest.activeLabel.toLowerCase().includes(q) ||
        th.otherGuest.activeStatus.toLowerCase().includes(q) ||
        th.status.toLowerCase().includes(q) ||
        (th.unreadPendingRequest && 'request'.includes(q)) ||
        (th.lastMessagePreview || '').toLowerCase().includes(q)
    );
  }, [overview?.threads, searchQuery]);

  const selectedThreadSummary = useMemo(() => {
    if (selectedRoom === 'public') return null;
    return (overview?.threads || []).find((th) => th.otherGuest.id === selectedRoom) || null;
  }, [overview?.threads, selectedRoom]);

  const selectedGuest = useMemo(() => {
    if (selectedRoom === 'public') return null;
    return directData?.otherGuest || selectedThreadSummary?.otherGuest || null;
  }, [selectedRoom, directData?.otherGuest, selectedThreadSummary?.otherGuest]);

  const pendingRequestThreads = useMemo(
    () => (overview?.threads || []).filter((t) => t.unreadPendingRequest),
    [overview?.threads]
  );

  const handleSelectFiles = async (e: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (!files.length || !guestToken) return;

    setUploadingFiles(true);
    setErrorMsg(null);
    try {
      const uploaded: ChatAttachmentDTO[] = [];
      for (const file of files) {
        if (file.size > 50 * 1024 * 1024) {
          setErrorMsg(`"${file.name}" exceeds the 50 MB upload limit.`);
          continue;
        }
        const buffer = await file.arrayBuffer();
        const res = await fetch('/api/chat/upload', {
          method: 'POST',
          headers: {
            'x-guest-token': guestToken,
            'x-file-name': encodeURIComponent(file.name || 'attachment'),
            'Content-Type': file.type || 'application/octet-stream',
          },
          body: buffer,
        });
        const data = await res.json().catch(() => null);
        if (!res.ok || !data?.attachment) {
          setErrorMsg(data?.error || `Failed to upload ${file.name}.`);
          continue;
        }
        uploaded.push(data.attachment as ChatAttachmentDTO);
      }
      if (uploaded.length > 0) {
        setPendingAttachments((prev) => [...prev, ...uploaded]);
      }
    } catch {
      setErrorMsg('Network error while uploading attachment.');
    } finally {
      setUploadingFiles(false);
    }
  };

  const handleSendMessage = async (e?: FormEvent) => {
    e?.preventDefault();
    if (!guestToken || sending || uploadingFiles) return;
    const text = messageDraft.trim();
    if (!text && pendingAttachments.length === 0) return;

    if (selectedRoom !== 'public' && directData) {
      if (directData.status === 'pending' || directData.status === 'none') {
        const isInitiator =
          directData.initiatorGuestId === guestProfile?.id || directData.status === 'none';
        if (isInitiator) {
          const itemCost = pendingAttachments.length > 0 ? pendingAttachments.length : 1;
          if (itemCost > directData.remainingFirstTextItems) {
            setErrorMsg(
              `First Text limit: ${directData.remainingFirstTextItems} item(s) remaining (texts, files, photos, or videos) until this Guest clicks Accept & Trust.`
            );
            return;
          }
        }
      }
    }

    setSending(true);
    setErrorMsg(null);
    try {
      const endpoint =
        selectedRoom === 'public'
          ? '/api/chat/public'
          : `/api/chat/direct/${selectedRoom}`;
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-guest-token': guestToken,
        },
        body: JSON.stringify({
          body: text,
          attachments: pendingAttachments,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setErrorMsg(data?.error || 'Could not send message.');
        return;
      }
      setMessageDraft('');
      setPendingAttachments([]);
      if (selectedRoom === 'public' && data?.message) {
        setPublicMessages((prev) => [...prev, data.message as ChatMessageDTO]);
      } else if (selectedRoom !== 'public') {
        await loadActiveThread(true);
      }
      await loadOverview(true);
    } catch {
      setErrorMsg('Connection error while sending message.');
    } finally {
      setSending(false);
    }
  };

  const handleRespondTrust = async (decision: 'accept' | 'decline') => {
    if (!guestToken || selectedRoom === 'public' || trustBusy) return;
    setTrustBusy(true);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/chat/direct/${selectedRoom}/trust`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-guest-token': guestToken,
        },
        body: JSON.stringify({ action: decision }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setErrorMsg(data?.error || 'Could not update chat trust status.');
        return;
      }
      await loadActiveThread(true);
      await loadOverview(true);
    } catch {
      setErrorMsg('Network error updating trust decision.');
    } finally {
      setTrustBusy(false);
    }
  };

  const handleDeleteMessage = async (msgId: number) => {
    if (!guestToken || deletingId) return;
    setDeletingId(msgId);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/chat/messages/${msgId}`, {
        method: 'DELETE',
        headers: { 'x-guest-token': guestToken },
      });
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        setErrorMsg(data?.error || 'Could not delete message.');
        return;
      }
      if (selectedRoom === 'public') {
        setPublicMessages((prev) => prev.filter((m) => m.id !== msgId));
      } else {
        setDirectData((prev) =>
          prev
            ? { ...prev, messages: prev.messages.filter((m) => m.id !== msgId) }
            : prev
        );
      }
      await loadOverview(true);
    } catch {
      setErrorMsg('Network error deleting message.');
    } finally {
      setDeletingId(null);
    }
  };

  const handleComposerKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void handleSendMessage();
    }
  };

  const directThread = selectedRoom !== 'public' ? directData : null;
  const directCanSend = directThread ? directThread.canSend : true;

  return (
    <div className="relative z-10 flex min-h-screen flex-col transition-colors duration-300">
      <header className="sticky top-0 z-30 border-b border-[#E5C28E]/50 bg-[#FFFFFF]/95 backdrop-blur-md dark:border-[#3B1E23] dark:bg-[#160A0D]/95">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3.5 sm:px-8">
          <div className="flex min-w-0 flex-1 items-center gap-3">
            <HamburgerMenu
              language={language}
              partnerNames={settings.partnerNames}
              activeRoute="chat"
              onOpenHome={onOpenHome}
              onOpenLogs={onOpenLogs}
              onOpenCredits={onOpenCredits}
              onOpenAdmin={onOpenAdmin}
            />
            <div className="min-w-0">
              <p className="text-[10px] font-semibold tracking-[0.18em] uppercase text-[#6B0F1A] dark:text-[#C49243]">
                Anonymous Guest Chat
              </p>
              <h1 className="truncate font-serif text-lg font-medium text-[#2A080C] sm:text-xl dark:text-[#FAF2F2]">
                Public &amp; Direct Chat
              </h1>
            </div>
          </div>

          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-[#E5C28E]/60 bg-white text-[#2A080C] transition-colors hover:bg-[#FCE7E5]/65 dark:border-[#47242A] dark:bg-[#1C0D11] dark:text-[#FAF2F2] dark:hover:bg-[#261116]"
          >
            {isDark ? <Sun className="h-4 w-4 text-[#C49243]" /> : <Moon className="h-4 w-4 text-[#6B0F1A]" />}
          </button>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col px-4 py-6 sm:px-8">
        {!guestToken || !guestProfile ? (
          <div className="mx-auto my-auto w-full max-w-md rounded-2xl border border-[#E5C28E]/60 bg-white p-8 text-center shadow-sm dark:border-[#3B1E23] dark:bg-[#1C0D11]">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[#FCE7E5] text-[#6B0F1A] dark:bg-[#261116] dark:text-[#F3B6BE]">
              <Lock className="h-5 w-5" />
            </div>
            <h2 className="mt-4 font-serif text-2xl font-medium text-[#2A080C] dark:text-[#FAF2F2]">
              Please Log In First
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-[#6D3840] dark:text-[#CBB0B4]">
              Sign in on the Guest Portal with your Name or 6-Digit Unique ID and 4-Digit Passcode to join anonymous Public Chat or send First Text direct messages.
            </p>
            <button
              type="button"
              onClick={onOpenHome}
              className="mt-6 inline-flex h-11 items-center justify-center gap-2 rounded-lg bg-[#6B0F1A] px-6 text-sm font-medium text-white hover:opacity-90"
            >
              <MessageCircle className="h-4 w-4" />
              <span>Go to Guest Portal</span>
            </button>
          </div>
        ) : (
          <div className="flex flex-1 flex-col gap-4">
            {pendingRequestThreads.length > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-500/40 bg-amber-50/85 px-4 py-2.5 text-xs text-amber-950 dark:border-amber-500/35 dark:bg-amber-950/35 dark:text-amber-100">
                <span className="font-medium">
                  You have {pendingRequestThreads.length} pending First Text request
                  {pendingRequestThreads.length === 1 ? '' : 's'} awaiting your acceptance.
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {pendingRequestThreads.map((th) => (
                    <button
                      key={th.pairKey}
                      type="button"
                      onClick={() => {
                        setSelectedRoom(th.otherGuest.id);
                        setMobileShowThread(true);
                      }}
                      className="rounded-md bg-amber-900 px-2.5 py-1 text-[11px] font-semibold text-white hover:opacity-90 dark:bg-amber-500 dark:text-black"
                    >
                      Review Guest ({th.otherGuest.activeLabel})
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="grid min-h-[580px] flex-1 grid-cols-1 overflow-hidden rounded-2xl border border-[#E5C28E]/60 bg-white shadow-xs lg:grid-cols-12 dark:border-[#3B1E23] dark:bg-[#1C0D11]">
              {/* Left Sidebar: Public Room + Anonymous Guest List */}
              <aside
                className={`flex flex-col border-b border-[#E5C28E]/45 lg:col-span-4 lg:border-r lg:border-b-0 dark:border-[#3B1E23] ${
                  mobileShowThread ? 'hidden lg:flex' : 'flex'
                }`}
              >
                <div className="border-b border-[#E5C28E]/45 p-3.5 dark:border-[#3B1E23]">
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedRoom('public');
                      setMobileShowThread(true);
                    }}
                    className={`flex w-full items-center justify-between gap-3 rounded-xl border px-3.5 py-3 text-left transition-colors ${
                      selectedRoom === 'public'
                        ? 'border-[#6B0F1A]/45 bg-[#FCE7E5] text-[#6B0F1A] dark:border-[#C49243]/50 dark:bg-[#2B141A] dark:text-[#F3B6BE]'
                        : 'border-transparent bg-[#FAF7F5] text-[#2A080C] hover:bg-[#FFF5F5] dark:bg-[#140B0D] dark:text-[#FAF2F2] dark:hover:bg-[#241216]'
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#6B0F1A] text-white dark:bg-[#9E2A3B]">
                        <Globe className="h-4 w-4" />
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold">Public Chat</p>
                        <p className="truncate text-[11px] opacity-80">
                          {overview
                            ? `${overview.publicMessageCount} message${overview.publicMessageCount === 1 ? '' : 's'} · Names hidden`
                            : 'Open anonymous room for all guests'}
                        </p>
                      </div>
                    </div>
                  </button>

                  <div className="relative mt-3">
                    <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-[#A97B82]" />
                    <input
                      type="search"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Filter by status (Active, Offline, Request)..."
                      className="h-9 w-full rounded-lg border border-[#E5C28E]/60 bg-[#FAF7F5] pr-3 pl-8 text-xs text-[#2A080C] placeholder:text-[#A97B82] focus:border-[#6B0F1A] focus:outline-none dark:border-[#3B1E23] dark:bg-[#140B0D] dark:text-[#FAF2F2]"
                    />
                  </div>
                </div>

                <div className="flex-1 space-y-1 overflow-y-auto p-2.5">
                  <p className="px-2 pb-1 text-[10px] font-semibold tracking-wider uppercase text-[#6D3840] dark:text-[#C49243]">
                    Guests ({filteredThreads.length})
                  </p>
                  {loadingOverview && !overview ? (
                    <div className="p-4 text-center text-xs text-[#6D3840] dark:text-[#CBB0B4]">
                      Loading guest statuses...
                    </div>
                  ) : filteredThreads.length === 0 ? (
                    <div className="p-4 text-center text-xs text-[#6D3840] dark:text-[#CBB0B4]">
                      No matching guests found.
                    </div>
                  ) : (
                    filteredThreads.map((th) => {
                      const guest = th.otherGuest;
                      const isActive = selectedRoom === guest.id;
                      return (
                        <button
                          key={guest.id}
                          type="button"
                          onClick={() => {
                            setSelectedRoom(guest.id);
                            setMobileShowThread(true);
                          }}
                          className={`flex w-full items-center justify-between gap-2.5 rounded-xl px-3 py-2.5 text-left transition-colors ${
                            isActive
                              ? 'bg-[#FCE7E5] text-[#6B0F1A] dark:bg-[#2B141A] dark:text-[#F3B6BE]'
                              : 'text-[#2A080C] hover:bg-[#FFF5F5] dark:text-[#FAF2F2] dark:hover:bg-[#241216]'
                          }`}
                        >
                          <div className="flex min-w-0 items-center gap-2.5">
                            <div className="relative shrink-0">
                              <PostCountAvatar
                                name="Guest"
                                avatarData={guest.avatarData}
                                postCount={0}
                                size="sm"
                              />
                              <span className="absolute -right-0.5 -bottom-0.5 flex">
                                <StatusDot status={guest.activeStatus} />
                              </span>
                            </div>
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <span className="truncate text-xs font-semibold">Guest</span>
                                <span
                                  className={`truncate text-[10px] font-medium ${statusTextColor(guest.activeStatus)}`}
                                >
                                  · {guest.activeLabel}
                                </span>
                              </div>
                              <p className="truncate text-[11px] opacity-75">
                                {th.lastMessagePreview
                                  ? th.lastMessagePreview
                                  : th.status === 'trusted'
                                    ? 'Trusted · Direct chat open'
                                    : 'First Text (3 items until trusted)'}
                              </p>
                            </div>
                          </div>

                          {th.unreadPendingRequest ? (
                            <span className="shrink-0 rounded-md bg-amber-600 px-1.5 py-0.5 text-[10px] font-semibold text-white">
                              Request
                            </span>
                          ) : th.status === 'trusted' ? (
                            <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                          ) : th.status === 'pending' ? (
                            <span className="shrink-0 font-mono text-[10px] opacity-70">
                              {th.firstTextCount}/{th.maxFirstTextItems}
                            </span>
                          ) : null}
                        </button>
                      );
                    })
                  )}
                </div>
              </aside>

              {/* Right Pane: Active Chat Thread */}
              <section
                className={`flex min-h-[540px] flex-col lg:col-span-8 ${
                  mobileShowThread ? 'flex' : 'hidden lg:flex'
                }`}
              >
                {/* Thread Header */}
                <div className="flex items-center justify-between gap-3 border-b border-[#E5C28E]/45 px-4 py-3 dark:border-[#3B1E23]">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => setMobileShowThread(false)}
                      className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#E5C28E]/60 text-[#6B0F1A] lg:hidden dark:border-[#47242A] dark:text-[#F3B6BE]"
                      aria-label="Back to chat rooms"
                    >
                      <ArrowLeft className="h-4 w-4" />
                    </button>
                    {selectedRoom === 'public' ? (
                      <>
                        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#6B0F1A] text-white dark:bg-[#9E2A3B]">
                          <Globe className="h-4 w-4" />
                        </span>
                        <div className="min-w-0">
                          <h2 className="truncate text-sm font-semibold text-[#2A080C] dark:text-[#FAF2F2]">
                            Public Chat Room
                          </h2>
                          <p className="truncate text-[11px] text-[#6D3840] dark:text-[#CBB0B4]">
                            Names stay private — everyone appears as Guest with their active status.
                          </p>
                        </div>
                      </>
                    ) : (
                      <>
                        <div className="relative shrink-0">
                          <PostCountAvatar
                            name="Guest"
                            avatarData={selectedGuest?.avatarData}
                            postCount={0}
                            size="sm"
                          />
                          {selectedGuest && (
                            <span className="absolute -right-0.5 -bottom-0.5 flex">
                              <StatusDot status={selectedGuest.activeStatus} />
                            </span>
                          )}
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <h2 className="truncate text-sm font-semibold text-[#2A080C] dark:text-[#FAF2F2]">
                              Guest
                            </h2>
                            {selectedGuest && (
                              <span
                                className={`text-[11px] font-medium ${statusTextColor(selectedGuest.activeStatus)}`}
                              >
                                · {selectedGuest.activeLabel}
                              </span>
                            )}
                          </div>
                          <p className="truncate text-[11px] text-[#6D3840] dark:text-[#CBB0B4]">
                            {directThread?.status === 'trusted'
                              ? 'Trusted · Unlimited messages, files, photos & videos'
                              : directThread?.status === 'declined'
                                ? 'First Text Declined'
                                : `First Text Gate · ${directThread?.remainingFirstTextItems ?? 3} of 3 items left before acceptance`}
                          </p>
                        </div>
                      </>
                    )}
                  </div>
                </div>

                {/* First Text Trust Controls Banner */}
                {selectedRoom !== 'public' && directThread && (
                  <div className="border-b border-[#E5C28E]/45 bg-[#FFF9F5] px-4 py-2.5 text-xs dark:border-[#3B1E23] dark:bg-[#170B0E]">
                    {directThread.canRespondToTrust ? (
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2 text-[#2A080C] dark:text-[#FAF2F2]">
                          <UserCheck className="h-4 w-4 shrink-0 text-[#6B0F1A] dark:text-[#F3B6BE]" />
                          <span>
                            <strong>First Text Request:</strong> Accept and trust this{' '}
                            <strong>Guest</strong> so they can send unlimited texts, files, photos &amp; videos?
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            disabled={trustBusy}
                            onClick={() => void handleRespondTrust('accept')}
                            className="inline-flex h-8 items-center gap-1 rounded-lg bg-[#2f6f4e] px-3 text-[11px] font-semibold text-white hover:opacity-90 disabled:opacity-50"
                          >
                            <Check className="h-3.5 w-3.5" />
                            <span>Accept &amp; Trust</span>
                          </button>
                          <button
                            type="button"
                            disabled={trustBusy}
                            onClick={() => void handleRespondTrust('decline')}
                            className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#dc2626]/35 bg-[#fef2f2] px-3 text-[11px] font-semibold text-[#991b1b] hover:bg-[#fee2e2] disabled:opacity-50 dark:border-[#f87171]/35 dark:bg-[#7f1d1d]/30 dark:text-[#fca5a5]"
                          >
                            <X className="h-3.5 w-3.5" />
                            <span>Decline</span>
                          </button>
                        </div>
                      </div>
                    ) : directThread.status === 'trusted' ? (
                      <div className="flex items-center gap-2 text-[#1f5137] dark:text-[#74c69d]">
                        <ShieldCheck className="h-4 w-4 shrink-0" />
                        <span>
                          Trusted conversation active — unlimited texts, files, photos, and videos enabled.
                        </span>
                      </div>
                    ) : directThread.status === 'declined' ? (
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[#991b1b] dark:text-[#fca5a5]">
                        <span>
                          {directThread.recipientGuestId === guestProfile.id
                            ? 'You declined this First Text request. You can still Accept & Trust to open chat.'
                            : 'Your First Text request was declined by the recipient.'}
                        </span>
                        {directThread.recipientGuestId === guestProfile.id && (
                          <button
                            type="button"
                            disabled={trustBusy}
                            onClick={() => void handleRespondTrust('accept')}
                            className="rounded-lg bg-[#2f6f4e] px-3 py-1 text-[11px] font-semibold text-white hover:opacity-90"
                          >
                            Accept &amp; Trust
                          </button>
                        )}
                      </div>
                    ) : (
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[#6D3840] dark:text-[#CBB0B4]">
                        <span>
                          <strong>First Text Limit:</strong> When texting first, you can send up to{' '}
                          <strong>3 items</strong> (texts, files, photos, or videos) until this Guest clicks Accept &amp; Trust.
                        </span>
                        <span className="font-mono text-[11px] font-semibold text-[#6B0F1A] dark:text-[#F3B6BE]">
                          {directThread.remainingFirstTextItems}/{directThread.maxFirstTextItems} left
                        </span>
                      </div>
                    )}
                  </div>
                )}

                {/* Message List */}
                <div className="flex-1 space-y-3 overflow-y-auto bg-[#FAF7F5]/65 p-4 dark:bg-[#12080A]/60">
                  {loadingThread ? (
                    <div className="py-12 text-center text-xs text-[#6D3840] dark:text-[#CBB0B4]">
                      Loading conversation...
                    </div>
                  ) : activeMessages.length === 0 ? (
                    <div className="py-16 text-center">
                      <MessageCircle className="mx-auto h-8 w-8 text-[#A97B82] opacity-70" />
                      <p className="mt-2 font-serif text-lg text-[#2A080C] dark:text-[#FAF2F2]">
                        No messages yet
                      </p>
                      <p className="mt-1 text-xs text-[#6D3840] dark:text-[#CBB0B4]">
                        {selectedRoom === 'public'
                          ? 'Say hello or share photos, videos, or files in Public Chat!'
                          : 'Send your First Text message, photo, video, or file below.'}
                      </p>
                    </div>
                  ) : (
                    activeMessages.map((msg) => {
                      const isMine = msg.senderGuestId === guestProfile.id;
                      return (
                        <div
                          key={msg.id}
                          className={`flex items-end gap-2.5 ${isMine ? 'justify-end' : 'justify-start'}`}
                        >
                          {!isMine && (
                            <div className="relative shrink-0">
                              <PostCountAvatar
                                name="Guest"
                                avatarData={msg.senderAvatarData}
                                postCount={0}
                                size="sm"
                              />
                              <span className="absolute -right-0.5 -bottom-0.5 flex">
                                <StatusDot status={msg.senderActiveStatus} />
                              </span>
                            </div>
                          )}
                          <div
                            className={`max-w-[82%] rounded-2xl border px-3.5 py-2.5 shadow-2xs sm:max-w-[70%] ${
                              isMine
                                ? 'border-[#6B0F1A] bg-[#6B0F1A] text-white dark:border-[#9E2A3B] dark:bg-[#6B0F1A]'
                                : 'border-[#E5C28E]/55 bg-white text-[#2A080C] dark:border-[#3B1E23] dark:bg-[#1C0D11] dark:text-[#FAF2F2]'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-3 text-[10px] opacity-85">
                              <span className="flex items-center gap-1.5 font-semibold">
                                <span>{isMine ? 'You (Guest)' : 'Guest'}</span>
                                <span
                                  className={`font-normal ${
                                    isMine
                                      ? 'text-white/80'
                                      : statusTextColor(msg.senderActiveStatus)
                                  }`}
                                >
                                  · {msg.senderActiveLabel}
                                </span>
                              </span>
                              <div className="flex items-center gap-1.5">
                                <span>{formatMessageTime(msg.createdAt)}</span>
                                {msg.canDelete && (
                                  <button
                                    type="button"
                                    disabled={deletingId === msg.id}
                                    onClick={() => void handleDeleteMessage(msg.id)}
                                    title="Delete message"
                                    className="rounded p-0.5 opacity-75 hover:opacity-100"
                                  >
                                    <Trash2 className="h-3 w-3" />
                                  </button>
                                )}
                              </div>
                            </div>

                            {msg.body && (
                              <p className="mt-1 whitespace-pre-wrap text-sm leading-relaxed break-words">
                                {msg.body}
                              </p>
                            )}

                            {msg.attachments.length > 0 && (
                              <div className="mt-2 space-y-2">
                                {msg.attachments.map((att) => {
                                  if (att.mediaType === 'image') {
                                    return (
                                      <button
                                        key={att.id}
                                        type="button"
                                        onClick={() => setZoomedImageUrl(att.url)}
                                        className="block overflow-hidden rounded-xl border border-black/15"
                                      >
                                        <img
                                          src={att.url}
                                          alt={att.fileName}
                                          className="max-h-60 w-auto rounded-xl object-cover"
                                        />
                                      </button>
                                    );
                                  }
                                  if (att.mediaType === 'video') {
                                    return (
                                      <video
                                        key={att.id}
                                        src={att.url}
                                        controls
                                        playsInline
                                        preload="metadata"
                                        className="max-h-64 w-full rounded-xl bg-black"
                                      />
                                    );
                                  }
                                  return (
                                    <a
                                      key={att.id}
                                      href={att.url}
                                      download={att.fileName}
                                      className={`flex items-center justify-between gap-2.5 rounded-xl border px-3 py-2 text-xs transition-opacity hover:opacity-90 ${
                                        isMine
                                          ? 'border-white/25 bg-white/10 text-white'
                                          : 'border-[#E5C28E]/55 bg-[#FAF7F5] text-[#2A080C] dark:border-[#3B1E23] dark:bg-[#140B0D] dark:text-[#FAF2F2]'
                                      }`}
                                    >
                                      <span className="flex min-w-0 items-center gap-2">
                                        <FileText className="h-4 w-4 shrink-0" />
                                        <span className="min-w-0">
                                          <span className="block truncate font-medium">
                                            {att.fileName}
                                          </span>
                                          <span className="block text-[10px] opacity-75">
                                            {formatFileSize(att.sizeBytes)}
                                          </span>
                                        </span>
                                      </span>
                                      <Download className="h-3.5 w-3.5 shrink-0" />
                                    </a>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })
                  )}
                  <div ref={messagesEndRef} />
                </div>

                {/* Error Notice */}
                {errorMsg && (
                  <div className="border-t border-[#dc2626]/25 bg-[#fef2f2] px-4 py-2 text-xs text-[#991b1b] dark:bg-[#7f1d1d]/30 dark:text-[#fecaca]">
                    {errorMsg}
                  </div>
                )}

                {/* Pending Attachments Strip */}
                {pendingAttachments.length > 0 && (
                  <div className="flex flex-wrap gap-2 border-t border-[#E5C28E]/45 bg-[#FAF7F5] px-4 py-2.5 dark:border-[#3B1E23] dark:bg-[#160A0D]">
                    {pendingAttachments.map((att) => (
                      <span
                        key={att.id}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5C28E]/65 bg-white px-2.5 py-1 text-xs text-[#2A080C] dark:border-[#47242A] dark:bg-[#1C0D11] dark:text-[#FAF2F2]"
                      >
                        {att.mediaType === 'image' ? (
                          <ImageIcon className="h-3.5 w-3.5 text-[#6B0F1A] dark:text-[#F3B6BE]" />
                        ) : att.mediaType === 'video' ? (
                          <Film className="h-3.5 w-3.5 text-[#6B0F1A] dark:text-[#F3B6BE]" />
                        ) : (
                          <FileText className="h-3.5 w-3.5 text-[#6B0F1A] dark:text-[#F3B6BE]" />
                        )}
                        <span className="max-w-[140px] truncate">{att.fileName}</span>
                        <button
                          type="button"
                          onClick={() =>
                            setPendingAttachments((prev) =>
                              prev.filter((item) => item.id !== att.id)
                            )
                          }
                          aria-label={`Remove ${att.fileName}`}
                          className="rounded p-0.5 opacity-70 hover:opacity-100"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </span>
                    ))}
                  </div>
                )}

                {/* Composer */}
                <form
                  onSubmit={handleSendMessage}
                  className="border-t border-[#E5C28E]/45 bg-white p-3.5 dark:border-[#3B1E23] dark:bg-[#1C0D11]"
                >
                  {!directCanSend ? (
                    <div className="rounded-xl border border-[#E5C28E]/50 bg-[#FAF7F5] px-4 py-3 text-center text-xs text-[#6D3840] dark:border-[#3B1E23] dark:bg-[#140B0D] dark:text-[#CBB0B4]">
                      {directThread?.status === 'declined'
                        ? 'Messaging locked because this First Text request was declined.'
                        : 'First Text limit (3 items) reached. Messaging will unlock once this Guest clicks Accept & Trust.'}
                    </div>
                  ) : (
                    <div className="flex items-end gap-2">
                      <input
                        ref={fileInputRef}
                        type="file"
                        multiple
                        accept="image/*,video/*,.pdf,.doc,.docx,.txt,.zip,.csv,.xlsx"
                        onChange={handleSelectFiles}
                        className="hidden"
                      />
                      <button
                        type="button"
                        disabled={uploadingFiles || sending}
                        onClick={() => fileInputRef.current?.click()}
                        title="Attach photo, video, or file"
                        className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#E5C28E]/65 bg-[#FAF7F5] text-[#6B0F1A] transition-colors hover:bg-[#FCE7E5] disabled:opacity-50 dark:border-[#47242A] dark:bg-[#140B0D] dark:text-[#F3B6BE] dark:hover:bg-[#261116]"
                      >
                        <Paperclip className="h-4 w-4" />
                      </button>

                      <textarea
                        rows={1}
                        value={messageDraft}
                        onChange={(e) => setMessageDraft(e.target.value)}
                        onKeyDown={handleComposerKeyDown}
                        placeholder={
                          uploadingFiles
                            ? 'Uploading media/file...'
                            : selectedRoom === 'public'
                              ? 'Message Public Chat as Guest (Enter to send)...'
                              : directThread?.status === 'trusted'
                                ? 'Message Guest...'
                                : `Send First Text (${directThread?.remainingFirstTextItems ?? 3} items left)...`
                        }
                        className="max-h-32 min-h-[40px] flex-1 resize-y rounded-xl border border-[#E5C28E]/65 bg-[#FAF7F5] px-3.5 py-2.5 text-sm text-[#2A080C] placeholder:text-[#A97B82] focus:border-[#6B0F1A] focus:outline-none dark:border-[#47242A] dark:bg-[#140B0D] dark:text-[#FAF2F2]"
                      />

                      <button
                        type="submit"
                        disabled={
                          sending ||
                          uploadingFiles ||
                          (!messageDraft.trim() && pendingAttachments.length === 0)
                        }
                        className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-xl bg-[#6B0F1A] px-4 text-xs font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-45"
                      >
                        <Send className="h-3.5 w-3.5" />
                        <span>{sending ? 'Sending...' : 'Send'}</span>
                      </button>
                    </div>
                  )}
                </form>
              </section>
            </div>
          </div>
        )}

        <div className="mt-8">
          <PortalFooter
            venueLine={settings.footerVenueLine}
            language={language}
            onOpenLogs={onOpenLogs}
            onOpenCredits={onOpenCredits}
            onOpenTerms={onOpenTerms}
            onOpenPrivacy={onOpenPrivacy}
          />
        </div>
      </main>

      {zoomedImageUrl && (
        <div
          onClick={() => setZoomedImageUrl(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-xs"
        >
          <button
            type="button"
            onClick={() => setZoomedImageUrl(null)}
            aria-label="Close zoomed image"
            className="fixed top-4 right-4 rounded-full bg-white/15 p-2 text-white hover:bg-white/25"
          >
            <X className="h-5 w-5" />
          </button>
          <img
            src={zoomedImageUrl}
            alt="Chat attachment preview"
            onClick={(e) => e.stopPropagation()}
            className="max-h-[88dvh] max-w-full rounded-xl object-contain"
          />
        </div>
      )}
    </div>
  );
}
