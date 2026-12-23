import { FileCheck2, Lock, Moon, Scale, ShieldCheck, Sun } from 'lucide-react';
import type { AppLanguage } from '../lib/i18n';
import type { WeddingSettingsDTO } from '../types/wedding';
import { HamburgerMenu } from './HamburgerMenu';
import { PortalFooter } from './PortalFooter';

interface LegalPageProps {
  mode: 'terms' | 'privacy';
  settings: WeddingSettingsDTO;
  isDark: boolean;
  language: AppLanguage;
  onToggleTheme: () => void;
  onOpenHome: () => void;
  onOpenLogs: () => void;
  onOpenCredits: () => void;
  onOpenAdmin: () => void;
  onOpenTerms: () => void;
  onOpenPrivacy: () => void;
}

export function LegalPage({
  mode,
  settings,
  isDark,
  language,
  onToggleTheme,
  onOpenHome,
  onOpenLogs,
  onOpenCredits,
  onOpenAdmin,
  onOpenTerms,
  onOpenPrivacy,
}: LegalPageProps) {
  const isTerms = mode === 'terms';

  return (
    <div className="relative z-10 flex min-h-screen flex-col transition-colors duration-300">
      <header className="sticky top-0 z-30 border-b border-[#E5C28E]/50 bg-[#FFFFFF]/95 backdrop-blur-md dark:border-[#3B1E23] dark:bg-[#160A0D]/95">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-4 px-4 py-3.5 sm:px-8">
          <div className="flex min-w-0 flex-1 items-center gap-3">
            <HamburgerMenu
              language={language}
              partnerNames={settings.partnerNames}
              onOpenHome={onOpenHome}
              onOpenLogs={onOpenLogs}
              onOpenCredits={onOpenCredits}
              onOpenAdmin={onOpenAdmin}
            />
            <div className="min-w-0">
              <p className="text-[10px] font-semibold tracking-[0.18em] uppercase text-[#6B0F1A] dark:text-[#C49243]">
                Portal Policies · December 2026
              </p>
              <h1 className="truncate font-serif text-lg font-medium text-[#2A080C] sm:text-xl dark:text-[#FAF2F2]">
                {isTerms ? 'Terms of Service' : 'Privacy Policy'}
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

      <main className="mx-auto w-full max-w-4xl flex-1 space-y-6 px-4 py-8 sm:px-8">
        <div className="inline-flex rounded-xl border border-[#E5C28E]/60 bg-white p-1 dark:border-[#3B1E23] dark:bg-[#1C0D11]">
          <button
            type="button"
            onClick={onOpenTerms}
            className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold transition-colors ${
              isTerms
                ? 'bg-[#6B0F1A] text-white'
                : 'text-[#6D3840] hover:text-[#2A080C] dark:text-[#CBB0B4]'
            }`}
          >
            <Scale className="h-3.5 w-3.5" />
            <span>Terms of Service</span>
          </button>
          <button
            type="button"
            onClick={onOpenPrivacy}
            className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold transition-colors ${
              !isTerms
                ? 'bg-[#6B0F1A] text-white'
                : 'text-[#6D3840] hover:text-[#2A080C] dark:text-[#CBB0B4]'
            }`}
          >
            <ShieldCheck className="h-3.5 w-3.5" />
            <span>Privacy Policy</span>
          </button>
        </div>

        {isTerms ? (
          <article className="space-y-6 rounded-2xl border border-[#E5C28E]/60 bg-white p-6 shadow-xs sm:p-9 dark:border-[#3B1E23] dark:bg-[#1C0D11]">
            <div className="border-b border-[#E5C28E]/45 pb-4 dark:border-[#3B1E23]">
              <p className="text-xs font-semibold tracking-[0.18em] uppercase text-[#6B0F1A] dark:text-[#F3B6BE]">
                Effective December 2026
              </p>
              <h2 className="mt-1.5 font-serif text-3xl font-medium text-[#2A080C] dark:text-[#FAF2F2]">
                Terms of Service — {settings.partnerNames}
              </h2>
              <p className="mt-2 text-sm text-[#6D3840] dark:text-[#CBB0B4]">
                By accessing the Guest Portal (/idontwanttobehere), Posts &amp; Images (/iloveyou), Chat (/dontplaywithmyheart), or Admin Console (/iacceptyourconfession), you agree to these terms.
              </p>
            </div>

            <section className="space-y-2 text-sm leading-relaxed text-[#3E1C21] dark:text-[#E5D5D7]">
              <h3 className="flex items-center gap-2 font-serif text-xl font-medium text-[#2A080C] dark:text-[#FAF2F2]">
                <Lock className="h-4 w-4 text-[#6B0F1A] dark:text-[#F3B6BE]" />
                <span>1. Invitation Access &amp; 4-Digit Passcodes</span>
              </h3>
              <p>
                Access is limited to invited guests, family, and organizers listed in the registry. Every account uses a 4-digit personal passcode (unless explicitly bypassed by an Admin). Existing accounts created prior to the passcode update must configure a 4-digit passcode and acknowledge that passcode resets require contacting an Admin or Developer directly.
              </p>
            </section>

            <section className="space-y-2 text-sm leading-relaxed text-[#3E1C21] dark:text-[#E5D5D7]">
              <h3 className="font-serif text-xl font-medium text-[#2A080C] dark:text-[#FAF2F2]">
                2. Public Chat &amp; Direct Chat (&quot;First Text&quot; Rule)
              </h3>
              <p>
                Public Chat allows respectful communication and sharing of photos, videos, and files among signed-in guests. For Direct Chat, when a user initiates a First Text conversation, they may send at most three (3) items (combined text messages, files, photos, or videos) until the recipient explicitly clicks &quot;Accept &amp; Trust&quot;. Spam, harassment, or unsolicited uploads are strictly prohibited and may result in restriction or account suspension.
              </p>
            </section>

            <section className="space-y-2 text-sm leading-relaxed text-[#3E1C21] dark:text-[#E5D5D7]">
              <h3 className="font-serif text-xl font-medium text-[#2A080C] dark:text-[#FAF2F2]">
                3. Posts &amp; Images, Guardian Screening &amp; Music Sync
              </h3>
              <p>
                Photos, videos, and collages posted to /iloveyou are stored permanently and screened by Guardian automated moderation to block unsafe or inappropriate content. Background music playback and track queues are managed centrally by Admins; guests are provided a Mute/Unmute control only.
              </p>
            </section>

            <section className="space-y-2 text-sm leading-relaxed text-[#3E1C21] dark:text-[#E5D5D7]">
              <h3 className="font-serif text-xl font-medium text-[#2A080C] dark:text-[#FAF2F2]">
                4. Reports, Recovery Bin &amp; Account Deletion
              </h3>
              <p>
                Abuse or bug reports may be marked Open, Reviewing, Resolved, Dismissed, or False Report by staff. Deleted accounts, posts, and messages enter a 48-hour Admin Recovery Bin before permanent removal. Guests requesting self-deletion confirm their Name and 6-digit Unique ID and receive a 10-minute cancellation delay, plus a downloadable Backup PDF Recovery Code in Account Settings.
              </p>
            </section>
          </article>
        ) : (
          <article className="space-y-6 rounded-2xl border border-[#E5C28E]/60 bg-white p-6 shadow-xs sm:p-9 dark:border-[#3B1E23] dark:bg-[#1C0D11]">
            <div className="border-b border-[#E5C28E]/45 pb-4 dark:border-[#3B1E23]">
              <p className="text-xs font-semibold tracking-[0.18em] uppercase text-[#6B0F1A] dark:text-[#F3B6BE]">
                Effective December 2026
              </p>
              <h2 className="mt-1.5 font-serif text-3xl font-medium text-[#2A080C] dark:text-[#FAF2F2]">
                Privacy Policy — {settings.partnerNames}
              </h2>
              <p className="mt-2 text-sm text-[#6D3840] dark:text-[#CBB0B4]">
                We respect guest privacy across sign-in, RSVP responses, gallery posts, and direct messaging.
              </p>
            </div>

            <section className="space-y-2 text-sm leading-relaxed text-[#3E1C21] dark:text-[#E5D5D7]">
              <h3 className="flex items-center gap-2 font-serif text-xl font-medium text-[#2A080C] dark:text-[#FAF2F2]">
                <FileCheck2 className="h-4 w-4 text-[#6B0F1A] dark:text-[#F3B6BE]" />
                <span>1. What Data We Collect</span>
              </h3>
              <p>
                We store your invited guest name, 6-digit invitation ID, salted cryptographic hashes of your 4-digit passcode, RSVP choices, circular profile picture, gallery media, chat messages/attachments, and Backup PDF settings preferences. Passcodes are never stored in plain text for end-user login verification.
              </p>
            </section>

            <section className="space-y-2 text-sm leading-relaxed text-[#3E1C21] dark:text-[#E5D5D7]">
              <h3 className="font-serif text-xl font-medium text-[#2A080C] dark:text-[#FAF2F2]">
                2. Public Display vs. Private Identity
              </h3>
              <p>
                On the Guest Portal login gate and inside the database headcount, only the total count of database members is shown without publishing guest names. Inside Posts &amp; Images (/iloveyou), posts show circular profile pictures alongside anonymous labels while keeping login names hidden. Inside Direct &amp; Public Chat (/dontplaywithmyheart), whitelisted participants see display names and uploaded attachments solely for conversation delivery.
              </p>
            </section>

            <section className="space-y-2 text-sm leading-relaxed text-[#3E1C21] dark:text-[#E5D5D7]">
              <h3 className="font-serif text-xl font-medium text-[#2A080C] dark:text-[#FAF2F2]">
                3. Retention, Recovery &amp; Erasure
              </h3>
              <p>
                When you schedule account deletion, your profile remains pending for 10 minutes so you can cancel if accidental. After deletion completes, deleted items may remain recoverable by Admins for up to 48 hours or restored via your personal Backup PDF Recovery Code. Chat files and gallery uploads are served exclusively to authenticated sessions.
              </p>
            </section>

            <section className="space-y-2 text-sm leading-relaxed text-[#3E1C21] dark:text-[#E5D5D7]">
              <h3 className="font-serif text-xl font-medium text-[#2A080C] dark:text-[#FAF2F2]">
                4. Contacting Organizers &amp; Developers
              </h3>
              <p>
                If you forget your 4-digit passcode or wish to request manual erasure of stored records, please contact an event Admin or Developer via the Credits page or Report form.
              </p>
            </section>
          </article>
        )}

        <PortalFooter
          venueLine={settings.footerVenueLine}
          language={language}
          onOpenLogs={onOpenLogs}
          onOpenCredits={onOpenCredits}
          onOpenTerms={onOpenTerms}
          onOpenPrivacy={onOpenPrivacy}
        />
      </main>
    </div>
  );
}
