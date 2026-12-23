import { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import {
  Activity,
  Award,
  ClipboardList,
  Cpu,
  FileText,
  Home,
  Image as ImageIcon,
  LogOut,
  Menu,
  MessageCircle,
  Music2,
  Palette,
  RotateCcw,
  Scale,
  ShieldAlert,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import type { AppLanguage } from '../lib/i18n';
import { acquireScrollLock, releaseScrollLock } from '../lib/scroll-lock';

export type AdminDrawerTab =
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

interface AdminHamburgerMenuProps {
  language: AppLanguage;
  activeTab: AdminDrawerTab;
  onSelectTab: (tab: AdminDrawerTab) => void;
  onNavigate: (path: string) => void;
  onSignOut: () => void;
}

export function AdminHamburgerMenu({
  language: _language,
  activeTab,
  onSelectTab,
  onNavigate,
  onSignOut,
}: AdminHamburgerMenuProps) {
  const [isOpen, setIsOpen] = useState(false);

  useEffect(() => {
    if (!isOpen || typeof document === 'undefined') return;
    acquireScrollLock('admin-menu');
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsOpen(false);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      releaseScrollLock('admin-menu');
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  const tabItems: Array<{ id: AdminDrawerTab; label: string; icon: typeof Users }> = [
    { id: 'guests', label: 'Guest List & Roles', icon: Users },
    { id: 'requests', label: 'Pending Requests', icon: UserPlus },
    { id: 'responses', label: 'RSVP Responses', icon: ClipboardList },
    { id: 'reports', label: 'User Report', icon: ShieldAlert },
    { id: 'recovery', label: 'Recovery (48h)', icon: RotateCcw },
    { id: 'music', label: 'Music Player', icon: Music2 },
    { id: 'server', label: 'Server & Components', icon: Activity },
    { id: 'runtime', label: 'Developer Runtime', icon: Cpu },
    { id: 'frontpage', label: 'Front Page Studio', icon: Palette },
    { id: 'credits', label: 'Credits & Links', icon: Award },
  ];

  const pageLinks: Array<{ path: string; label: string; icon: typeof Home }> = [
    { path: '/iloveyou', label: 'Posts & Images', icon: ImageIcon },
    { path: '/dontplaywithmyheart', label: 'Public & Direct Chat', icon: MessageCircle },
    { path: '/server', label: 'Server Status', icon: Activity },
    { path: '/report', label: 'Report Form', icon: ShieldAlert },
    { path: '/update', label: 'Update Logs', icon: FileText },
    { path: '/terms', label: 'Terms of Service', icon: Scale },
    { path: '/privacy', label: 'Privacy Policy', icon: ShieldAlert },
    { path: '/idontwanttobehere', label: 'Back to Guest Portal', icon: Home },
  ];

  const drawerOverlay = (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.22 }}
          onClick={() => setIsOpen(false)}
          className="fixed inset-0 z-50 flex h-[100dvh] w-screen bg-black/50 backdrop-blur-[2px]"
        >
          <motion.aside
            initial={{ x: '-100%' }}
            animate={{ x: 0 }}
            exit={{ x: '-100%' }}
            transition={{ type: 'spring', stiffness: 320, damping: 32 }}
            onClick={(e) => e.stopPropagation()}
            className="flex h-full w-full max-w-xs flex-col border-r border-[#E5C28E] bg-[#FFFFFF] shadow-2xl dark:border-[#3D1D22] dark:bg-[#160A0D]"
          >
            <div className="flex items-center justify-between border-b border-[#E9C9C6] px-5 py-4 dark:border-[#3D1D22]">
              <div className="flex items-center gap-2.5">
                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#6B0F1A] text-xs font-bold text-white dark:bg-[#D47A84] dark:text-[#110709]">
                  A
                </div>
                <div>
                  <h2 className="text-sm font-bold text-[#2A080C] dark:text-[#FAF2F2]">
                    Admin Console
                  </h2>
                  <p className="text-[11px] text-[#6D3840] dark:text-[#D6B8BC]">
                    Management Drawer
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                aria-label="Close Menu"
                className="rounded-lg p-1.5 text-[#6D3840] hover:bg-[#FCE7E5] dark:text-[#D6B8BC] dark:hover:bg-[#261116]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 space-y-5 overflow-y-auto px-4 py-4">
              <div className="space-y-1">
                <div className="px-3 pb-1 text-[10px] font-bold tracking-wider uppercase text-[#6D3840] dark:text-[#C49243]">
                  Console Sections
                </div>
                {tabItems.map((item) => {
                  const Icon = item.icon;
                  const isActive = activeTab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setIsOpen(false);
                        onSelectTab(item.id);
                      }}
                      className={`flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-left text-xs font-semibold transition-colors ${
                        isActive
                          ? 'bg-[#6B0F1A] text-white shadow-xs dark:bg-[#D47A84] dark:text-[#110709]'
                          : 'text-[#4B1A21] hover:bg-[#FCE7E5] dark:text-[#E5C9CD] dark:hover:bg-[#261116]'
                      }`}
                    >
                      <Icon className="h-4 w-4 shrink-0" />
                      <span className="truncate">{item.label}</span>
                    </button>
                  );
                })}
              </div>

              <div className="space-y-1 border-t border-[#E9C9C6] pt-4 dark:border-[#3D1D22]">
                <div className="px-3 pb-1 text-[10px] font-bold tracking-wider uppercase text-[#6D3840] dark:text-[#C49243]">
                  Website Pages
                </div>
                {pageLinks.map((item) => {
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.path}
                      type="button"
                      onClick={() => {
                        setIsOpen(false);
                        onNavigate(item.path);
                      }}
                      className="flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-left text-xs font-semibold text-[#4B1A21] transition-colors hover:bg-[#FCE7E5] dark:text-[#E5C9CD] dark:hover:bg-[#261116]"
                    >
                      <Icon className="h-4 w-4 shrink-0" />
                      <span className="truncate">{item.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="border-t border-[#E9C9C6] p-4 dark:border-[#3D1D22]">
              <button
                type="button"
                onClick={() => {
                  setIsOpen(false);
                  onSignOut();
                }}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-red-500/10 px-4 py-2.5 text-xs font-bold text-red-700 transition-colors hover:bg-red-500/20 dark:bg-red-950/30 dark:text-red-300 dark:hover:bg-red-950/50"
              >
                <LogOut className="h-4 w-4" />
                <span>Sign Out Admin</span>
              </button>
            </div>
          </motion.aside>
        </motion.div>
      )}
    </AnimatePresence>
  );

  return (
    <>
      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        aria-label={isOpen ? 'Close Admin Menu' : 'Open Admin Menu'}
        aria-expanded={isOpen}
        className="inline-flex h-9 items-center gap-2 rounded-lg border border-[#E5C28E] bg-white px-3 text-xs font-semibold text-[#2A080C] shadow-xs transition-colors hover:bg-[#FCE7E5] dark:border-[#47242A] dark:bg-[#1C0D11] dark:text-[#FAF2F2] dark:hover:bg-[#261116] whitespace-nowrap shrink-0"
      >
        <Menu className="h-4 w-4 text-[#6B0F1A] dark:text-[#F3B6BE]" />
        <span className="hidden sm:inline">Admin Menu</span>
      </button>

      {typeof document !== 'undefined' ? createPortal(drawerOverlay, document.body) : drawerOverlay}
    </>
  );
}
