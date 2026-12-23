export type UpdateCategory = 'Feature' | 'Design' | 'Fix';

export interface BugReportEntry {
  issue: string;
  problem: string;
  fix: string;
}

export interface MajorHighlightItem {
  area: string;
  detail: string;
}

export interface UpdateLogEntry {
  id: string;
  version: string;
  editionLabel?: string;
  promptNumber: string;
  title: string;
  category: UpdateCategory;
  isMajor?: boolean;
  summary: string;
  highlights?: MajorHighlightItem[];
  changes: string[];
  bugReports?: BugReportEntry[];
}

export const CURRENT_APP_VERSION = '3.8.0';
export const CURRENT_EDITION_LABEL = 'Version 3.8.0';

export const UPDATE_LOGS: UpdateLogEntry[] = [
  {
    id: 'v3.8.0',
    version: '3.8.0',
    editionLabel: 'Version 3.8.0',
    promptNumber: 'Release · Version 3.8.0',
    title: 'Music Auto-Next & Repeat, 4-Digit Passcodes, Developer Pop Up, Public/Direct Chat & Renamed Routes',
    category: 'Feature',
    isMajor: true,
    summary:
      'Version 3.8.0 introduces automatic next-song and repeat playback in the synced Music Player, a 4-digit guest passcode system with mandatory reset acknowledgment for existing accounts, named Developer messaging with Pop Up Headline & Description support, Public & Direct Chat with a 3-item First Text trust gate, renamed portal routes (/iloveyou, /iacceptyourconfession, /dontplaywithmyheart, /idontwanttobehere), and updated Terms of Service and Privacy Policy.',
    highlights: [
      {
        area: '01. Music Queue Auto-Next & Repeat',
        detail:
          'Admins can queue multiple tracks; when the current track ends, the next queued song starts immediately, or the current song repeats from 0:00 if no next song is queued.',
      },
      {
        area: '02. 4-Digit Passcode System',
        detail:
          'New guests receive a 4-digit passcode, existing guests set a 4-digit passcode and confirm contacting an Admin or Developer for resets, and Admins can change or remove passcodes anytime.',
      },
      {
        area: '03. Public & Direct Chat (/dontplaywithmyheart) + First Text Gate',
        detail:
          'Guests can share messages, files, photos, and videos in Public Chat, while Direct Chat First Texts are limited to 3 items until accepted and trusted by the recipient.',
      },
      {
        area: '04. Developer Pop Up Mode & Renamed Routes',
        detail:
          'Developer guest messaging now displays real guest names alongside Message and Pop Up modes, core routes moved to /iloveyou, /iacceptyourconfession, /dontplaywithmyheart, and /idontwanttobehere, and /terms + /privacy were updated.',
      },
    ],
    changes: [
      'Added Admin Music Queue with automatic advance to next track on end, or repeat from 0:00 when queue is empty.',
      'Added 4-digit guest passcodes on creation, mandatory setup + reset-policy confirmation for existing users, and Admin Change/Remove PIN controls.',
      'Updated Developer guest message selector to display actual guest names and added Message vs. Pop Up delivery (with required Headline and Description).',
      'Built Public & Direct Chat at /dontplaywithmyheart supporting text, files, photos, and videos with a 3-item First Text limit until recipient clicks Accept & Trust.',
      'Renamed routes: Pictures -> /iloveyou, Admin -> /iacceptyourconfession, Chat -> /dontplaywithmyheart, Guest Portal -> /idontwanttobehere.',
      'Restored and updated Terms of Service (/terms) and Privacy Policy (/privacy).',
    ],
  },
  {
    id: 'v3.7.0',
    version: '3.7.0',
    editionLabel: 'Version 3.7.0',
    promptNumber: 'Release · Version 3.7.0',
    title: 'Account Backup PDF & Recovery Code, Delayed Delete Account & Optional YT ID Playback',
    category: 'Feature',
    isMajor: true,
    summary:
      'Version 3.7.0 adds a downloadable Backup PDF in Account Settings containing user settings and a simple personal recovery code for restoring accidentally deleted accounts, introduces self-service Delete Account with name and shown 6-digit code confirmation plus a 10-minute cancellation window, adds optional 11-character YouTube ID support while recommending full YouTube links, and cleans up Just.Monika labels.',
    highlights: [
      {
        area: '01. Downloadable Account Backup PDF & Simple Recovery Code',
        detail:
          'Download a formatted PDF from Account Settings saving your theme, design preset, preload toggle, profile details, and a simple recovery code to restore an accidentally deleted account directly from the login screen.',
      },
      {
        area: '02. Delete Account with Name + 6-Digit Code & 10-Minute Delay',
        detail:
          'Guests can schedule account deletion after confirming their exact full name and shown 6-digit code, with a live 10-minute grace period and Cancel button before full deletion completes.',
      },
      {
        area: '03. Optional YouTube ID Support & Clean Just.Monika Label',
        detail:
          'Admin Music Player now accepts optional 11-character YouTube IDs in addition to recommended full YouTube links, and cleans up the Just.Monika label.',
      },
    ],
    changes: [
      'Added persistent user recovery codes and a Download Backup (.pdf) card in Account Settings saving user preferences and account identity.',
      'Added a Recover Deleted Account flow on the login screen using the simple Backup PDF recovery code.',
      'Added Delete Account in Account Settings requiring confirmation of both Full Name and the shown 6-digit Unique ID, with a 10-minute delay countdown and Cancel Deletion option.',
      'Updated Admin Music Player and YouTube parser to accept bare 11-character YouTube video IDs (optional) alongside recommended full YouTube links.',
      'Removed the extra prefix from Just.Monika across the corner trigger, black page, and runtime toggles.',
    ],
  },
  {
    id: 'v3.6.0',
    version: '3.6.0',
    editionLabel: 'Version 3.6.0',
    promptNumber: 'Release · Version 3.6.0',
    title: 'Permanent Posts & Images, False Report + 48h Recovery, Admin Music Sync & Just.Monika',
    category: 'Feature',
    isMajor: true,
    summary:
      'Version 3.6.0 makes Posts & Images permanent for all signed-in guests, fixes Monika account search across login, account switching, and maintenance unlock, adds False Report status with a 48-hour Admin recovery bin for deleted accounts, posts, and messages, introduces an Admin-controlled YouTube & audio music player with live timestamp seek sync and a guest-only Mute button, removes the Donate page, and adds the toggleable upper-left Just.Monika corner and page.',
    highlights: [
      {
        area: '01. Permanent Posts & Images + Monika Search Fix',
        detail:
          'Removed the 7-day testing lock so Posts & Images stays open permanently for Normal and VIP guests, and fixed Monika account lookup to prompt cleanly for her single-user secret key.',
      },
      {
        area: '02. False Report & 48-Hour Recovery Bin',
        detail:
          'Added False Report as an official report status and introduced a 48-hour Admin recovery bin to restore deleted accounts, gallery posts, or messages before permanent removal.',
      },
      {
        area: '03. Admin Music Sync & Guest Mute-Only Control',
        detail:
          'Added YouTube link and audio file playback inside the Admin Dashboard with live timestamp synchronization (jumping to 2:25 syncs listeners immediately) while showing guests only a Mute/Unmute button.',
      },
      {
        area: '04. Just.Monika Toggle',
        detail:
          'Added an off-by-default runtime toggle for the upper-left black eaten-corner trigger leading to the plain black glowing spinning red diamond page.',
      },
    ],
    changes: [
      'Fixed searching for Monika so login, Switch Account, and maintenance unlock always prompt for her private secret key while keeping her hidden from guest counts.',
      'Removed the 7-day testing window and March 09, 2027 lock on Posts & Images, making gallery access permanent for all signed-in accounts.',
      'Added the False Report status option in reports and Q&A alongside a 48-hour Admin Recovery Bin for deleted accounts, posts, and messages.',
      'Removed the Donate page and links across navigation drawers and portal sections.',
      'Added an off-by-default "Just.Monika" runtime toggle revealing an upper-left eaten black corner and a plain black page with a glowing spinning red diamond.',
      'Added an Admin-only YouTube & audio music player with live timestamp seek sync while displaying only a floating Mute/Unmute control for guests.',
    ],
  },
  {
    id: 'v3.5.0',
    version: '3.5.0',
    editionLabel: 'Version 3.5.0',
    promptNumber: 'Release · Version 3.5.0',
    title: 'Profile Pictures on Gallery Photos, Long-Lasting Storage & 7-Day Testing Window',
    category: 'Feature',
    isMajor: true,
    summary:
      'Version 3.5.0 adds guests’ Profile Pictures directly onto every uploaded photo post and lightbox inside Posts & Images (/picture) while preserving full PFP support across Guest Portal, Account Settings, Hamburger Menu, and Admin Registry, keeps photos and profile portraits stored permanently, extends guest session persistence, and enforces a 7-day testing window (Dec 13–20, 2026) before locking Posts & Images for Normal and VIP guests until the wedding release.',
    highlights: [
      {
        area: '01. Profile Pictures Displayed on Photos',
        detail:
          'Every post card and lightbox inside Posts & Images now displays the poster’s circular Profile Picture as their avatar while keeping real login names private.',
      },
      {
        area: '02. Long-Lasting Photos & Portraits',
        detail:
          'Removed the 7-day post expiry filter so uploaded gallery photos, videos, and profile pictures remain saved permanently with immutable caching and 1-year guest session tokens.',
      },
      {
        area: '03. 7-Day Test Window Before Normal & VIP Lock',
        detail:
          'Posts & Images stays open for 7 days of testing (Dec 13–20, 2026) before automatically locking for Normal and VIP guests until March 09, 2027, while Admin and Developer access remains open.',
      },
    ],
    changes: [
      'Attached each poster’s circular Profile Picture onto photo cards and the lightbox inside Posts & Images (/picture) while keeping real login names private.',
      'Kept Profile Picture management and avatar circles active across Guest Portal, Account Settings, Hamburger Menu, Admin Registry, and the Posts & Images header.',
      'Removed the 7-day cutoff filter from the wedding pictures repository and extended guest session tokens to 365 days with immutable media cache headers.',
      'Enforced the 7-day testing window (Dec 13–20, 2026) on gallery, media stream, and avatar routes before locking Normal and VIP guests until March 09, 2027.',
    ],
  },
  {
    id: 'v3.4.0',
    version: '3.4.0',
    editionLabel: 'Version 3.4.0',
    promptNumber: 'Release · Version 3.4.0',
    title: 'Icon-Only Ambient Effects, Redesigned Loader Gates, Guest Count Privacy & Hamburger-Only Routing',
    category: 'Design',
    isMajor: true,
    summary:
      'Version 3.4.0 replaces falling flowers with pure icon-based ambient light & drifting emblem effects, introduces redesigned ceremonial opening and closing animations, displays the total number of people in the database without exposing names, enforces Hamburger Menu-only route switching, and removes the old sample account completely.',
    highlights: [
      {
        area: '01. Icon-Only Ambient Effects (No Names)',
        detail:
          'Replaced falling flowers with multi-layered floating and ascending icon motifs crafted purely from geometric wedding icons.',
      },
      {
        area: '02. Redesigned Loading & Closing Animations',
        detail:
          'Upgraded the splash and transition loader with an orbital diamond emblem and architectural twin-gate reveal.',
      },
      {
        area: '03. Privacy-First Database Headcount',
        detail:
          'The guest login and logged-in screens now display only the total count of people in the database without listing any names.',
      },
      {
        area: '04. Hamburger-Only Route Switching',
        detail:
          'Consolidated all page and route navigation strictly into the Hamburger Menu while removing standalone test account data.',
      },
    ],
    changes: [
      'Replaced falling floral SVGs with rising champagne embers and diagonal floating Lucide icons containing zero text or names.',
      'Redesigned loading and closing transitions with a concentric orbital icon emblem and smooth twin-shutter gate reveal.',
      'Added a live database headcount display on the Guest Login and Logged-In Portal showing total people in the database without exposing names.',
      'Restricted all page and route switching exclusively to the upper-left Hamburger Menu across portal views.',
      'Removed the old sample test guest record completely from the database, seed script, and interface copy.',
    ],
  },
  {
    id: 'v3.3.0',
    version: '3.3.0',
    editionLabel: 'Version 3.3.0',
    promptNumber: 'Release · Version 3.3.0',
    title: 'Developer & Global Messaging, PDF RSVP Export, English-Only UI, 7-Day Posts & Images & Update Pop-Ups',
    category: 'Feature',
    isMajor: true,
    summary:
      'Version 3.3.0 adds anonymous "Message from Developer" direct guest notifications, public "Message from Global" announcements across both logged-in and non-logged-in views, pure PDF RSVP exports, a streamlined English-only interface, restored 7-day rolling Posts & Images, and automatic What\'s New pop-ups on every release.',
    highlights: [
      {
        area: '01. Message from Developer (No Name) & Message Global',
        detail:
          'Developers and Admins can now send direct guest notices displayed strictly as "Message from Developer" with no personal name shown, alongside a "Message from Global" broadcast visible to both logged-in and non-logged-in visitors.',
      },
      {
        area: '02. PDF Export Replaces CSV',
        detail:
          'The Admin RSVP dashboard now generates a formatted multi-page PDF summary and guest response ledger instead of CSV.',
      },
      {
        area: '03. English-Only Streamlined Experience',
        detail:
          'Removed JPR and BSYA translations and switchers across all screens, keeping clean, consistent English copy everywhere.',
      },
      {
        area: '04. Restored 7-Day Posts & Images + Update Pop-Up',
        detail:
          'Reopened /picture to display posts and images published strictly within the 7 days prior, and added an automatic Release Pop-Up whenever the app updates.',
      },
    ],
    changes: [
      'Added direct "Message from Developer" notes (with zero personal name displayed) delivered to logged-in guest accounts.',
      'Added "Message from Global" announcements managed by Admins/Developers and shown on both the non-logged-in login screen and logged-in portal.',
      'Replaced Admin RSVP CSV downloads with formatted multi-page PDF reports (Export PDF).',
      'Removed JPR and BSYA localizations and language switchers, keeping English only across the application.',
      'Restored /picture & /pictures showing only Posts & Images from the last 7 days prior.',
      'Added an automatic What\'s New Pop-Up shown once per version update.',
    ],
  },
  {
    id: 'v3.2.0',
    version: '3.2.0',
    promptNumber: 'Major Release · Version 3.2.0',
    title: 'Guest Identity System, /account Settings, Split-Curtain Crest, & Role Controls',
    category: 'Feature',
    isMajor: true,
    summary:
      'Version 3.2.0 delivers the complete guest identity layer, self-service /account hub, /server status transparency, passcode-protected Admin controls, and critical session & Q&A privacy fixes.',
    highlights: [
      {
        area: '01. Floral Monogram Crest & 1-Second Split-Curtain Close',
        detail:
          'Redesigned the global loader around an animated botanical crest and the wedding color palette, concluding every boot and navigation transition with a smooth 1,000ms split-curtain opening.',
      },
      {
        area: '02. Menu Circular Profile Picture (*PFP CIRCLE* + Name)',
        detail:
          'Displays the guest’s circular avatar alongside their name inside the Menu header; tapping either opens the interactive circular photo cropper with pan-drag, zoom slider, and 300x300 profile upload.',
      },
      {
        area: '03. Self-Service /account Page & 30-Day Invite Code Refresh',
        detail:
          'Added /account for profile photo editing, personal 6-digit invite code regeneration with a server-enforced 30-day cooldown, language/theme toggles, and a clean "Please Log In First" gate when signed out.',
      },
      {
        area: '04. Japanese Romaji (JPR) & EN | JPR | BSYA Switcher',
        detail:
          'Added full Japanese Romaji localization alongside English and Bisaya using the unified "EN | JPR | BSYA" switcher with persistent user preference.',
      },
      {
        area: '05. Private /report Submission & Admin/Developer-Only Q&A',
        detail:
          'Removed public Recent Reports from /report so submissions stay private to organizers, and restricted report viewing and official Q&A responses exclusively to verified Admins and Developers (plus /admin User Report tab).',
      },
      {
        area: '06. Operational /server Health Monitor & Admin Hamburger Drawer',
        detail:
          'Launched /server showing real-time status across features, design modules, and backend systems manageable via /admin, alongside a dedicated Admin Hamburger Menu drawer.',
      },
      {
        area: '07. Unified Status/Role Selector & Developer Session Controls',
        detail:
          'Merged Invited, Pending, Restricted, VIP, Admin, and Developer into a single Guest Registry selector in /admin while keeping /admin passcode-locked, plus in-portal Developer END SESSION (/livesessionpage) and 10-second RESET_SESSION notices.',
      },
      {
        area: '08. Video Speedup & ...More Caption Truncation',
        detail:
          'Accelerated 30-second video processing with parallel chunk uploads and batched Guardian keyframe scanning, and added expandable "...More" / "Show less" caption controls on gallery posts.',
      },
    ],
    bugReports: [
      {
        issue: '1. Switch Name Auto-Relogin Loop',
        problem:
          'Tapping "Switch Name" opened the login gate briefly before in-flight session hydration and reactive route restoration effects automatically signed the previous account back in.',
        fix:
          'Introduced monotonic authentication epoch guards across GuestPortal and App.tsx, cleared active input/storage synchronously in resetToLogin, and prevented post-logout async lookups from restoring cleared sessions.',
      },
      {
        issue: '2. Public Exposure of Submitted Reports',
        problem:
          'The /report page previously displayed a Recent Reports feed visible to normal visitors instead of restricting report review and Q&A replies to staff.',
        fix:
          'Removed the public Recent Reports list from /report and enforced server-side Admin and Developer role verification on GET /api/reports and POST /api/reports/:id/reply Q&A responses.',
      },
      {
        issue: '3. Circular Avatar Crop Offset & 30-Second Video Guardian Latency',
        problem:
          'Saved profile exports could shift slightly off-center from the circular crop frame, and sequential 30-second video chunks slowed Guardian checks.',
        fix:
          'Aligned cover-scale math for exact 1:1 circular crop output, parallelized video chunk uploads, and added batched keyframe scanning with TTL caching.',
      },
      {
        issue: '4. Long Gallery Captions & Feature Visibility Across Views',
        problem:
          'Lengthy post captions crowded gallery cards and standalone pages needed unified top-level routing and session state.',
        fix:
          'Added interactive "...More" / "Show less" caption expansion across Spotlight, Masonry, and Carousel views, and connected GuestSessionContext across every page and menu drawer.',
      },
    ],
    changes: [
      'Rebuilt the loading transition as the Floral Monogram Crest with a 1-second (1000ms) split-curtain reveal on boot and route navigation.',
      'Displayed circular profile avatars beside guest names in the navigation Menu (*PFP CIRCLE* + Name) with tap-to-crop circular photo editing.',
      'Added /account for circular profile updates, 30-day invite code rotation, preferences, and a "Please Log In First" sign-in gate.',
      'Added Japanese Romaji (JPR) language support with the persistent "EN | JPR | BSYA" switcher across portal views and drawers.',
      'Updated /report to remove public Recent Reports and restrict interactive Q&A replies strictly to authenticated Admins and Developers.',
      'Added /server status tracking managed from /admin alongside a dedicated Admin Hamburger Menu drawer.',
      'Unified Guest Status & Role management (Invited, Pending, Restricted, VIP, Admin, Developer) into a single /admin selector while keeping the Admin Console passcode-locked.',
      'Added Developer runtime controls inside the portal including END SESSION (/livesessionpage maintenance mode) and 10-second RESET_SESSION notices.',
      'Fixed the Switch Name auto-relogin bug, accelerated 30-second video Guardian screening, added "...More" caption toggles, and redesigned /update for Legacy Version 3.2.0 in golden typography.',
    ],
  },
  {
    id: 'v2.0.1',
    version: '2.0.1',
    promptNumber: 'Bug Fix Release · Prompt 20–23',
    title: 'Bug Fix Report: Mobile /picture Layout, Menu Drawer Portal & Video Streaming Recovery',
    category: 'Fix',
    summary:
      'Resolved four reported bugs affecting /picture on mobile and inside the full-screen 10-item media carousel: menu drawer header clipping, mobile horizontal overflow gutter, video loading failures across restarts/proxies, and carousel arrow overlap on error screens.',
    bugReports: [
      {
        issue: '1. Hamburger Menu Clipped Behind /picture Header',
        problem:
          'Opening the menu drawer on /picture rendered the overlay inside the sticky top navigation bar stacking context, causing drawer links to overlap and clip behind the header while the gallery stayed scrollable behind it.',
        fix:
          'Portaled the menu drawer overlay directly to the top-level document body above sticky headers, locked background page scroll while open, and added Escape key dismissal.',
      },
      {
        issue: '2. Mobile /picture Horizontal Overflow & Right Gutter',
        problem:
          'Header buttons (Menu, Back to Guest Portal, Language Switcher, and Theme Toggle) were forced onto a single non-wrapping row wider than narrow mobile screens, pushing the viewport past the gallery cards and leaving a blank right-side gutter.',
        fix:
          'Added overflow-x-clip across the page wrapper without breaking sticky headers, compacted mobile header controls (shortened Back label, hid the globe icon below sm, icon-only theme button on small screens), stacked upload studio buttons vertically on mobile, and tightened card padding and text wrapping.',
      },
      {
        issue: '3. Video Loading Failures (MEDIA_ERR_SRC_NOT_SUPPORTED) & Ephemeral Storage',
        problem:
          'Videos could become unplayable after server restarts due to ephemeral disk storage or invalid guest session tokens, mobile proxies occasionally stalled on 206 byte-range requests, and all playback failures showed the same generic format-unsupported error.',
        fix:
          'Implemented chunked video uploads persisted to PostgreSQL with automatic disk re-hydration on HEAD and GET stream requests, stabilized guest token verification across restarts, added HEAD stream diagnostics to distinguish expired sessions (401), locked albums (403), and missing legacy files (404), and added an automatic Blob playback fallback (up to 45 MB) with Retry and Download options.',
      },
      {
        issue: '4. Carousel Arrows Overlapping Error Dialog & Broken Thumbnails',
        problem:
          'Inside the full-screen carousel, floating < and > arrows overlapped the centered video error dialog text on mobile widths, and failed or missing preview thumbnails rendered broken image icons.',
        fix:
          'Added horizontal stage padding on multi-item carousels so arrows stay clear of the centered error card, wired stale-session clearing on 401 gallery responses, and added fallback media placeholders across collage cards, Upload Studio drafts, and carousel filmstrip thumbnails.',
      },
    ],
    changes: [
      'Portaled the Hamburger Menu drawer to document.body with body scroll lock and Escape key support.',
      'Fixed mobile /picture horizontal overflow by compacting header actions, adding overflow-x-clip, and tightening responsive card/button spacing.',
      'Persisted chunked video uploads to PostgreSQL with automatic disk re-hydration and stabilized guest session tokens.',
      'Added HTTP HEAD video stream diagnostics (401/403/404), automatic Blob fallback for proxy range issues, and non-overlapping carousel arrow spacing.',
      'Added broken-thumbnail fallback placeholders across Masonry collages, Upload Studio staged drafts, and carousel filmstrips.',
    ],
  },
  {
    id: 'v2.0.0',
    version: '2.0.0',
    promptNumber: 'Big Update · Prompt 18 & 19',
    title: 'Major /picture Redesign: Mixed Photo & Video Collages, Account Gate, Search & Anonymous Privacy',
    category: 'Feature',
    isMajor: true,
    summary:
      'Massive update introducing a Bold Editorial Spotlight & Masonry Collage Grid redesign for /picture, mixed 10-item photo and video collages (any video length), instant post search & filters, strict account-only access, complete anonymous "Wedding Guest" identity protection, and batched Guardian speed optimization.',
    changes: [
      'Redesigned /picture into a Bold Editorial Spotlight & Masonry Collage Grid featuring a top Featured Spotlight showcase, uncropped single-item framing, 2-up / 3-up / 4-up (+N) collage cards, and a full 10-item Lightbox Carousel.',
      'Added support for uploading and mixing up to 10 photos and videos per post — including videos of any length via direct binary streaming upload and byte-range playback.',
      'Enforced strict guest identity privacy across /picture: scrubbed existing stored uploader/reply names while preserving posts, removed personal name inputs, and labeled every post and text reply as "Wedding Guest".',
      'Locked /picture and /pictures behind active account sign-in so visitors without an account cannot enter, view posts, react, or send text messages.',
      'Opened /picture for a 7-day public testing window from Nov 21 to Nov 28, 2026 alongside the post-March 08, 2027 permanent celebration release.',
      'Added instant keyword search (matching descriptions, text replies, and media types) and quick filter tabs (All Posts, Collages, Photos Only, Videos, My Posts) so guests never have to scroll endlessly.',
      'Optimized Guardian safety scanning to review all selected photos and extracted video keyframes together in one fast batched safety check before showing Ready to Post.',
    ],
  },
  {
    id: 'v1.6.8',
    version: '1.6.8',
    promptNumber: 'Prompt 17',
    title: 'Redesigned /picture Studio, Fast Guardian Ready-to-Post, Uncropped Masonry & Remove Post',
    category: 'Design',
    summary:
      'Redesigned /picture with an editorial two-column upload studio and uncropped masonry gallery, accelerated Guardian scanning, added Ready to Post status, Image Description support, and owner Remove Post controls.',
    changes: [
      'Redesigned /picture around a two-column upload studio and an uncropped media-first masonry gallery so images display in full without upper or bottom cuts.',
      'Accelerated Guardian safety scanning by sending a lightweight compressed scan preview to Gemini Flash Lite, cutting scan wait times down to a quick pre-check.',
      'Added a clear "Ready to Post" status when Guardian approves an image as safe and appropriate before clicking Post Picture.',
      'Added a dedicated Image Description field in the upload studio and displayed image descriptions clearly on gallery cards and inside the Lightbox.',
      'Added "Remove Post" controls with inline confirmation so uploaders can remove their own posts from the gallery.',
    ],
  },
  {
    id: 'v1.6.7',
    version: '1.6.7',
    promptNumber: 'Prompt 16',
    title: 'Instant Public Picture Posting (20-Minute Delay Removed)',
    category: 'Feature',
    summary:
      'Removed the 20-minute posting delay and review holding queue so safe uploads appear immediately in Public Images once Guardian finishes scanning.',
    changes: [
      'Removed the 20-minute holding queue and countdown timer from /picture and /pictures.',
      'Configured uploads that pass Guardian inappropriate-content screening to publish immediately to Public Images.',
      'Updated Privacy Policy, Terms of Service, and gallery notices in English and Bisaya to reflect instant public posting after safety scanning.',
    ],
  },
  {
    id: 'v1.6.6',
    version: '1.6.6',
    promptNumber: 'Prompt 15',
    title: 'Safety-Only Guardian & Public Image Reactions and Text Replies',
    category: 'Feature',
    summary:
      'Paused the strict wedding-only Guardian filter while keeping inappropriate content scanning active, and added live emoji reactions and text replies across Public Images.',
    changes: [
      'Switched Guardian to Safety-Only mode while the wedding-only filter is turned off, allowing any safe photo or snapshot to be uploaded while still blocking inappropriate, explicit, violent, or offensive content.',
      'Enabled everyone viewing /picture and /pictures to react with emojis (❤️, 🎉, 👏, 😂, 😍) on any public image.',
      'Added public text messaging on every shared photo so visitors and guests can write and read text notes directly on gallery cards and inside the expanded photo viewer.',
    ],
  },
  {
    id: 'v1.6.5',
    version: '1.6.5',
    promptNumber: 'Prompt 14',
    title: 'Color Slider Page Loader, 20-Minute Picture Queue & Hamburger Menu',
    category: 'Design',
    summary:
      'Turned the signature 5-color slider into a smooth "Page Loading..." animation, updated picture review wait times to 20 minutes, required guest login to post on /pictures, and added an upper-left animated Hamburger Menu.',
    changes: [
      'Converted the 5-color Dress Code slider into an animated "Page Loading..." indicator across initial boot, route changes, and session verification.',
      'Shortened the Guardian automatic scanning and review waiting period from 1 hour to 20 minutes before approved photos go public.',
      'Allowed anyone to browse public wedding pictures on /picture and /pictures while prohibiting photo posting unless logged in with an invited account.',
      'Added a clear 2-day Guardian testing notice letting guests know that posts uploaded during the 2-day test window will be deleted before permanent release.',
      'Added an upper-left Hamburger Menu drawer with animated icons for quick navigation across Guest Portal, Pictures, Update Logs, Donate?, Credits, Privacy Policy, Terms of Service, and Admin.',
    ],
  },
  {
    id: 'v1.6.4',
    version: '1.6.4',
    promptNumber: 'Prompt 13',
    title: '1-Hour Picture Review Wait, Privacy Policy & Terms of Service',
    category: 'Feature',
    summary:
      'Added a 1-hour scanning and review holding queue before uploaded wedding photos go public, along with dedicated Privacy and Terms pages.',
    changes: [
      'Added a 1-hour public posting delay (covering Guardian scanning and review) after a wedding photo is approved before it appears globally.',
      'Added a live countdown review queue showing pending uploads and their scheduled public release time.',
      'Added dedicated Privacy Policy (/privacy) and Terms of Service (/terms) pages linked from the footer as Privacy • Terms.',
    ],
  },
  {
    id: 'v1.6.3',
    version: '1.6.3',
    promptNumber: 'Prompt 12',
    title: 'Guardian Photo Protection, 2-Day /picture Access & Footer Navigation',
    category: 'Feature',
    summary:
      'Introduced automatic Guardian image screening on /picture, opened /picture for a 2-day preview window, and unified the bottom navigation bar.',
    changes: [
      'Added automatic Guardian review on every /picture upload to block inappropriate, off-topic, or non-wedding images before global posting.',
      'Opened /picture and /pictures for a 2-day public preview window (Nov 19 – Nov 21, 2026) alongside the scheduled post-March 08, 2027 release.',
      'Updated the bottom footer navigation across pages to Picture • Logs • Donate • Credits • Privacy • Terms.',
    ],
  },
  {
    id: 'v1.6.2',
    version: '1.6.2',
    promptNumber: 'Prompt 11',
    title: 'Standalone Update Logs Pathway (/update)',
    category: 'Feature',
    summary:
      'Added a dedicated /update changelog route documenting each prompt-by-prompt release in an independent technical layout.',
    changes: [
      'Introduced the /update pathway with its own crisp slate interface, visually separated from all other application pathways.',
      'Documented every release chronologically from initial launch (1.0.0) through the latest release.',
      'Added a sticky version index, category filters (All, Feature, Design, Fix), and instant keyword search across release notes.',
    ],
  },
  {
    id: 'v1.6.1',
    version: '1.6.1',
    promptNumber: 'Prompt 10',
    title: 'Single Name Example, Unique ID & Smooth Animations',
    category: 'Design',
    summary:
      'Added a single test example with its 6-digit Unique ID, animated language transitions, and smooth opening and closing survey motion.',
    changes: [
      'Added a clear single-name and 6-digit Unique ID login example on the sign-in screen.',
      'Added smooth cross-fade and glide text animations whenever switching between English and Bisaya.',
      'Added slow, smooth opening animations before entering the RSVP survey and closing confirmation transitions after submission.',
      'Resolved HTML element nesting warnings inside animated text blocks across pages.',
    ],
  },
  {
    id: 'v1.6.0',
    version: '1.6.0',
    promptNumber: 'Prompt 09',
    title: 'Viewport-Locked Log In & Streamlined Guest UI',
    category: 'Design',
    summary:
      'Removed soft glow effects and chatbot overlays, locked the first-time Log In screen from scrolling, and refined the post-login Guest UI.',
    changes: [
      'Removed all soft glow overlays, ambient light blobs, and cursor glow effects for crisp surface legibility.',
      'Removed the chatbot panel and simplified /pictures to display its scheduled development notice directly.',
      'Locked the first-time Log In screen to a single non-scrollable viewport frame before revealing the full Guest UI upon sign-in.',
    ],
  },
  {
    id: 'v1.5.2',
    version: '1.5.2',
    promptNumber: 'Prompt 08',
    title: 'Lowered Edge Ambient Light Intensity',
    category: 'Fix',
    summary:
      'Dialed back edge illumination opacity across Light and Dark modes to keep text and cards comfortable to read.',
    changes: [
      'Reduced ambient edge glow intensity and radial contrast across background layers.',
      'Balanced surface legibility on smaller screens and high-brightness displays.',
    ],
  },
  {
    id: 'v1.5.1',
    version: '1.5.1',
    promptNumber: 'Prompt 07',
    title: '6-Digit Invitation Codes & Direct /Startsurvey Links',
    category: 'Feature',
    summary:
      'Enabled 6-digit invitation codes and direct /Startsurvey links so invited guests can open their personal survey right away.',
    changes: [
      'Added direct 6-digit link routing (such as /123456) that pre-fills the guest name and jumps straight to /Startsurvey.',
      'Updated login guidance to display "Use the Code On The Invitation" alongside First or Last Name entry.',
      'Added support for verifying either a 6-digit invitation code or a First / Last Name in the sign-in field.',
    ],
  },
  {
    id: 'v1.5.0',
    version: '1.5.0',
    promptNumber: 'Prompt 05 & 06',
    title: 'Guest UI Redesign, Color Palette & /pictures Route',
    category: 'Design',
    summary:
      'Redesigned the portal around a First/Full Name login, a unified Guest UI, Dress Code colors, and the /pictures album route.',
    changes: [
      'Replaced the open front page with a greeting Log In supporting First Name or Full Name without requiring a middle name.',
      'Unified Where to Meet, Dress Code swatches, RSVP, Donate?, and Credits into one cohesive Guest UI.',
      'Added the /pictures route for camera/Picture App and file uploads, scheduled to open publicly after March 08, 2027.',
    ],
  },
  {
    id: 'v1.4.0',
    version: '1.4.0',
    promptNumber: 'Prompt 04',
    title: 'Foreground Falling Florals & Bisaya Translation',
    category: 'Feature',
    summary:
      'Brought animated falling petals and flowers to the foreground layer and added a top Cebuano / Bisaya translation switcher.',
    changes: [
      'Moved falling floral animations above content layers with non-blocking pointer events and reduced-motion support.',
      'Added soft ambient edge lighting around the viewport.',
      'Added an English and Cebuano / Bisaya translation switcher at the top of pages.',
    ],
  },
  {
    id: 'v1.3.0',
    version: '1.3.0',
    promptNumber: 'Prompt 03',
    title: 'Multi-Device Guest Registry Synchronization',
    category: 'Fix',
    summary:
      'Synchronized guest entries across devices so added or updated guests are recognized immediately everywhere.',
    changes: [
      'Connected guest lookups to shared live server persistence instead of isolated per-device state.',
      'Added background revalidation and live sync signals so newly listed names work immediately on secondary devices.',
    ],
  },
  {
    id: 'v1.2.0',
    version: '1.2.0',
    promptNumber: 'Prompt 02',
    title: 'Expanded RSVP Survey Questions',
    category: 'Feature',
    summary:
      'Added follow-up survey questions to capture attendance scope, party seats, dietary notes, and song requests.',
    changes: [
      'Added Ceremony & Reception attendance scope choices.',
      'Added party size seat counter, dietary restriction presets, reception song request input, and couple message box.',
    ],
  },
  {
    id: 'v1.1.0',
    version: '1.1.0',
    promptNumber: 'Prompt 01',
    title: 'Donate? Page & E-Wallet Channels',
    category: 'Feature',
    summary:
      'Added a dedicated Donate? page listing GCash and Maya details for the Bride and Developer with quick copy controls.',
    changes: [
      'Added Bride account details: GCash - 09973204580 - Rovelyn Subrastas.',
      'Added Coder account details: Maya - 09568735549 - Paul Subrastas (Developer).',
      'Added one-click Copy Number buttons with confirmation feedback.',
    ],
  },
  {
    id: 'v1.0.0',
    version: '1.0.0',
    promptNumber: 'Initial Release',
    title: 'Guest Verification, Countdown & Credits Foundation',
    category: 'Feature',
    summary:
      'Launched the core invitation portal with guest name lookup, access request submission, live countdown, and Credits.',
    changes: [
      'Built guest name verification with status handling for invited guests, unrecognized visitors, and restricted entries.',
      'Added an access request form so unrecognized visitors can request an invitation review.',
      'Added the wedding day countdown timer, Credits directory, and Light / Dark appearance toggle.',
    ],
  },
];
