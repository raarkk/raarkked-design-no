export type ErrorCategory =
  | 'Auth'
  | 'Guest & Account'
  | 'Survey & RSVP'
  | 'Admin Console'
  | 'Server & Network';

export interface SystemErrorEntry {
  code: string;
  category: ErrorCategory;
  title: string;
  whereItShows: string;
  cause: string;
  howToFix: string;
}

export const SYSTEM_ERROR_CATALOG: SystemErrorEntry[] = [
  {
    code: 'ERR-101',
    category: 'Auth',
    title: 'Missing Guest Login Input',
    whereItShows: 'Portal login form (/ or /Startsurvey) & Account Switcher (/account)',
    cause: 'Submitted the guest lookup form with an empty 6-digit invite code or guest name field.',
    howToFix: 'Enter either your 6-digit invitation code or your invited first/full name and submit again.',
  },
  {
    code: 'ERR-102',
    category: 'Auth',
    title: 'Invalid 6-Digit Invitation Link',
    whereItShows: 'Direct 6-digit invitation URL (/<6-digit-code>)',
    cause: 'The 6-digit code in the URL does not match any active guest invite in the registry.',
    howToFix: 'Verify the 6 digits printed on your invitation card or ask an Admin to regenerate your link.',
  },
  {
    code: 'ERR-103',
    category: 'Auth',
    title: 'Guest Session Expired or Missing',
    whereItShows: 'Account Settings (/account), Self-Service Refresh, or Avatar Upload',
    cause: 'Opened a guest-protected page without signing in or after a server/token reset.',
    howToFix: 'Return to the invitation login gate, sign in with your code or name, and reopen Account.',
  },
  {
    code: 'ERR-104',
    category: 'Auth',
    title: 'Ambiguous First Name Match',
    whereItShows: 'Guest login gate (/ or /account Switch Account)',
    cause: 'Multiple guests share the same first name, so a single first-name token cannot uniquely identify you.',
    howToFix: 'Enter your full name (first and last) or your unique 6-digit invitation code.',
  },
  {
    code: 'ERR-105',
    category: 'Auth',
    title: 'Developer Maintenance Gate Rejected',
    whereItShows: 'Maintenance lockdown screen & /livesessionpage unlock prompt',
    cause: 'Entered a non-developer invite code while Maintenance Lockdown is enabled.',
    howToFix: 'Sign in with a Developer-role invite code or wait for maintenance to conclude.',
  },
  {
    code: 'ERR-201',
    category: 'Guest & Account',
    title: 'Restricted Guest Access (Blacklist)',
    whereItShows: 'Guest login lookup & Access Request gate',
    cause: 'The requested guest record has been marked as restricted by the wedding organizers.',
    howToFix: 'Reach out directly to the couple or organizers if you believe this status is an error.',
  },
  {
    code: 'ERR-202',
    category: 'Guest & Account',
    title: 'Duplicate Pending Access Request',
    whereItShows: 'Unlisted guest access request form',
    cause: 'A pending request already exists for this guest name awaiting Admin review.',
    howToFix: 'Wait for an Admin to approve your existing request before trying to submit again.',
  },
  {
    code: 'ERR-203',
    category: 'Guest & Account',
    title: '30-Day Invite Code Refresh Cooldown',
    whereItShows: 'Account Settings -> Invitation Code Refresh (/account)',
    cause: 'Your personal 6-digit invitation code was already rotated within the last 30 days.',
    howToFix: 'Wait until the displayed unlock date passes, or ask an Admin to regenerate your code.',
  },
  {
    code: 'ERR-204',
    category: 'Guest & Account',
    title: 'Invalid Profile Avatar Payload',
    whereItShows: 'Profile Picture Crop Modal (/account & portal card)',
    cause: 'Uploaded image exceeded the size limit or could not be encoded as a valid image data URL.',
    howToFix: 'Select a standard JPG, PNG, or WebP photo under 5 MB and try cropping again.',
  },
  {
    code: 'ERR-301',
    category: 'Survey & RSVP',
    title: 'Attendance Selection Required',
    whereItShows: 'RSVP Survey Form (/Startsurvey)',
    cause: 'Submitted the survey without selecting Yes or No for attendance.',
    howToFix: 'Choose either "Yes, I will attend" or "No, I cannot attend" before submitting.',
  },
  {
    code: 'ERR-302',
    category: 'Survey & RSVP',
    title: 'Decline Reason Required',
    whereItShows: 'RSVP Survey Form (/Startsurvey) when No is selected',
    cause: 'Submitted a decline without providing a brief note explaining why you cannot attend.',
    howToFix: 'Add a short note in the absence reason field and submit again.',
  },
  {
    code: 'ERR-303',
    category: 'Survey & RSVP',
    title: 'Duplicate Final RSVP Submission',
    whereItShows: 'RSVP Survey Form (/Startsurvey)',
    cause: 'An RSVP has already been recorded for your guest account; survey answers are final.',
    howToFix: 'Contact an organizer if your attendance plans changed after submission.',
  },
  {
    code: 'ERR-401',
    category: 'Admin Console',
    title: 'Incorrect Organizer Passcode',
    whereItShows: 'Admin Login Modal (/admin?=Process -> /admin?=Error)',
    cause: 'The submitted passcode did not match the stored organizer passcode hash.',
    howToFix: 'Re-enter the organizer passcode carefully or use "Forgot Password? Use Recovery Secret".',
  },
  {
    code: 'ERR-402',
    category: 'Admin Console',
    title: 'Invalid or Unconfigured Recovery Secret',
    whereItShows: 'Admin Login Modal -> Password Recovery (/admin?=Process)',
    cause: 'The submitted Admin Recovery Secret did not match or no recovery secret has been configured yet.',
    howToFix: 'Enter the configured Admin Recovery Secret or set ADMIN_RECOVERY_SECRET in the environment Secrets.',
  },
  {
    code: 'ERR-403',
    category: 'Admin Console',
    title: 'Admin or Developer Authorization Required',
    whereItShows: 'Admin Dashboard APIs, Report Q&A Inbox (/report), & Server Toggles (/server)',
    cause: 'Called a privileged action without a valid Admin Bearer token or Developer guest token.',
    howToFix: 'Sign in through the Admin Login Modal (/admin?=Process) or Developer guest session.',
  },
  {
    code: 'ERR-408',
    category: 'Admin Console',
    title: 'Admin Verification Session Timed Out',
    whereItShows: 'Admin Login Modal (/admin?=Process -> /admin?=Error)',
    cause: 'The Admin passcode verification window remained idle past the 120-second security limit.',
    howToFix: 'Click "Retry Passcode" to reopen /admin?=Process and complete authentication promptly.',
  },
  {
    code: 'ERR-501',
    category: 'Server & Network',
    title: 'Public Reports Temporarily Paused',
    whereItShows: 'Report Submission Form (/report)',
    cause: 'Developer runtime toggle disablePublicReports is currently enabled.',
    howToFix: 'Wait for the Developer to re-enable public reports or contact the couple directly.',
  },
  {
    code: 'ERR-502',
    category: 'Server & Network',
    title: 'Report Media Upload Failed',
    whereItShows: 'Report Video/Image Attachment Picker (/report)',
    cause: 'Selected video exceeded 60 MB / 20 chunks or failed chunk assembly on the server.',
    howToFix: 'Compress or trim the video clip below 60 MB and upload again.',
  },
  {
    code: 'ERR-503',
    category: 'Server & Network',
    title: 'Live Sync Connection Interrupted',
    whereItShows: 'Admin Dashboard Live Sync & Portal WebSocket Listeners',
    cause: 'Temporary network drop or server restart disconnected /ws/public or /ws/admin.',
    howToFix: 'The client retries automatically; refresh the page if sync status stays Reconnecting.',
  },
];
