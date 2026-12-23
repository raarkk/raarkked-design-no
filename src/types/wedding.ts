export type GuestTier = 'whitelist' | 'unknown' | 'blacklist';
export type GuestRole = 'normal' | 'vip' | 'admin' | 'developer';
export type RequestStatus = 'pending' | 'approved' | 'rejected';

export interface GuestDTO {
  id: number;
  fullName: string;
  normalizedName: string;
  inviteCode: string | null;
  role: GuestRole;
  avatarData: string | null;
  codeUpdatedAt: string | null;
  linkClicks: number;
  lastLinkUsedAt: string | null;
  tier: GuestTier;
  adminMessage: string | null;
  developerMessage: string | null;
  developerMessageAt: string | null;
  developerMessageMode?: 'message' | 'popup';
  developerPopupHeadline?: string | null;
  hasPasscode?: boolean;
  passcodeBypassed?: boolean;
  needsPasscodeSetup?: boolean;
  passcodeUpdatedAt?: string | null;
  assignedPasscode?: string | null;
  backupCode?: string | null;
  pendingDeleteAt?: string | null;
  surveySubmitted: boolean;
  postCount?: number;
  isDeveloper?: boolean;
  isMonika?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface UserBackupSettingsDTO {
  isDark: boolean;
  designPreset: DesignPreset;
  preloadEnabled: boolean;
  language: 'en';
}

export interface AccountBackupPayloadDTO {
  backupCode: string;
  fullName: string;
  role: GuestRole;
  inviteCode: string | null;
  tier: GuestTier;
  surveySubmitted: boolean;
  hasProfilePicture: boolean;
  settings: UserBackupSettingsDTO;
  backedUpAt: string;
}

export interface AccessRequestDTO {
  id: number;
  guestName: string;
  normalizedName: string;
  note: string | null;
  status: RequestStatus;
  reviewedAt: string | null;
  createdAt: string;
}

export interface SurveyResponseDTO {
  id: number;
  guestId: number;
  attending: boolean;
  absenceReason: string | null;
  partySize: number | null;
  attendanceScope: string | null;
  dietaryNotes: string | null;
  songRequest: string | null;
  coupleMessage: string | null;
  submittedAt: string;
}

export interface SurveyWithGuestDTO extends SurveyResponseDTO {
  guestName: string;
  guestTier: GuestTier;
}

export interface AdminStatsDTO {
  totalInvited: number;
  confirmedAttending: number;
  declined: number;
  pendingRequests: number;
}

export interface AdminSnapshotDTO {
  guests: GuestDTO[];
  requests: AccessRequestDTO[];
  responses: SurveyWithGuestDTO[];
  stats: AdminStatsDTO;
}

export interface GuestLookupResult {
  status: GuestTier;
  queriedName: string;
  ambiguousFirstName?: boolean;
  resolvedViaInviteCode?: boolean;
  invalidInviteCode?: boolean;
  passcodeGate?: boolean;
  requiresPasscodeSetup?: boolean;
  monikaGate?: 'claim' | 'verify';
  monikaDeviceToken?: string;
  guestToken?: string;
  guest: GuestDTO | null;
  surveyResponse: SurveyResponseDTO | null;
  pendingRequest: AccessRequestDTO | null;
}

export interface PictureReactionSummaryDTO {
  emoji: string;
  count: number;
  reactedByMe: boolean;
}

export interface PictureCommentDTO {
  id: number;
  pictureId: number;
  authorName: string;
  isDeveloper?: boolean;
  message: string;
  createdAt: string;
}

export interface PictureMediaItemDTO {
  id: number;
  sortOrder: number;
  mediaType: 'image' | 'video';
  imageData: string;
  mediaUrl: string | null;
  mimeType: string | null;
  durationSeconds: number | null;
}

export interface WeddingPictureDTO {
  id: number;
  uploaderName: string;
  isDeveloperAuthor?: boolean;
  authorAvatarData?: string | null;
  caption: string | null;
  imageData: string;
  mediaItems: PictureMediaItemDTO[];
  sourceType: 'camera' | 'files';
  guardianStatus: 'approved';
  guardianNote: string | null;
  publishAt: string;
  createdAt: string;
  canDelete: boolean;
  reactions: PictureReactionSummaryDTO[];
  comments: PictureCommentDTO[];
}

export interface QueuedPictureDTO {
  id: number;
  uploaderName: string;
  sourceType: 'camera' | 'files';
  guardianNote: string | null;
  publishAt: string;
  createdAt: string;
}

export interface PicturesFeedResponse {
  locked: boolean;
  authRequired?: boolean;
  isPublicReleased: boolean;
  isTwoDayPreviewOpen: boolean;
  isSevenDayPreviewOpen?: boolean;
  testingWindowStartAt?: string;
  testingWindowEndAt?: string;
  lockedForGuestRole?: boolean;
  guardianStrictWeddingOnly: boolean;
  isAdmin: boolean;
  isDeveloperUser?: boolean;
  publicReleaseAt: string;
  previewOpenUntilAt: string;
  releaseDateLabel: string;
  windowLabel: string;
  pictures: WeddingPictureDTO[];
  queuedPictures: QueuedPictureDTO[];
}

export interface PictureScanResponse {
  readyToPost: boolean;
  guardianToken: string;
  guardian: {
    approved: boolean;
    category: 'wedding' | 'general' | 'inappropriate' | 'off_topic';
    reason: string;
  };
}

export interface PictureUploadResponse {
  queued: boolean;
  waitMinutes: number;
  publishAt: string;
  pictureId: number;
  guardian: {
    approved: boolean;
    category: 'wedding' | 'general' | 'inappropriate' | 'off_topic';
    reason: string;
  };
}

export interface CreditEntryDTO {
  id: string;
  role: string;
  names: string;
}

export interface FacebookContactDTO {
  id: string;
  name: string;
  roleNote?: string;
  url: string;
}

export interface WeddingSettingsDTO {
  eyebrowText: string;
  partnerNames: string;
  eventDate: string;
  venueName: string;
  venueLocation: string;
  footerVenueLine: string;
  invitationQuote: string;
  loginKicker: string;
  loginHeading: string;
  loginSubtext: string;
  loginCtaLabel: string;
  backgroundColor: string;
  cardColor: string;
  accentColor: string;
  textColor: string;
  petalColor: string;
  frontPhotoData: string | null;
  venuePhotoData: string | null;
  credits: CreditEntryDTO[];
  facebookContacts: FacebookContactDTO[];
  updatedAt: string;
}

export type DesignPreset =
  | 'classic'
  | 'neon'
  | 'cinematic'
  | 'plain'
  | 'rose'
  | 'midnight';

export interface ReportAttachmentDTO {
  id: string;
  mediaType: 'image' | 'video';
  dataUrl?: string;
  mediaUrl?: string;
  mimeType: string;
  name?: string;
}

export interface UserReportDTO {
  id: number;
  reportCode: string;
  category: 'bug' | 'user' | 'other';
  subject: string;
  targetRef: string | null;
  details: string;
  reporterLabel: string;
  status: 'open' | 'reviewing' | 'resolved' | 'dismissed' | 'false_report';
  attachments: ReportAttachmentDTO[];
  adminReply: string | null;
  repliedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ServerComponentDTO {
  id: number;
  slug: string;
  name: string;
  category: 'feature' | 'design' | 'other';
  status: 'operational' | 'degraded' | 'maintenance' | 'offline';
  workingProperly: boolean;
  note: string | null;
  sortOrder: number;
  updatedAt: string;
}

export interface MusicQueueItemDTO {
  id: string;
  sourceType: 'youtube' | 'audio';
  url: string;
  title: string | null;
}

export interface MusicPlaybackStateDTO {
  sourceType: 'youtube' | 'audio' | null;
  url: string | null;
  title: string | null;
  isPlaying: boolean;
  positionMs: number;
  updatedAt: string | null;
  queue: MusicQueueItemDTO[];
}

export interface ChatAttachmentDTO {
  id: string;
  mediaType: 'image' | 'video' | 'file';
  url: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
}

export type ChatActiveStatus = 'active' | 'recent' | 'offline';

export interface ChatParticipantSummaryDTO {
  id: number;
  displayName: string;
  avatarData: string | null;
  activeStatus: ChatActiveStatus;
  activeLabel: string;
  lastActiveAt: string | null;
}

export interface ChatMessageDTO {
  id: number;
  scope: 'public' | 'direct';
  pairKey: string | null;
  senderGuestId: number;
  senderName: string;
  senderAvatarData: string | null;
  senderRole: GuestRole;
  isDeveloperSender?: boolean;
  senderActiveStatus: ChatActiveStatus;
  senderActiveLabel: string;
  body: string;
  attachments: ChatAttachmentDTO[];
  canDelete: boolean;
  createdAt: string;
}

export interface ChatThreadSummaryDTO {
  otherGuest: ChatParticipantSummaryDTO;
  pairKey: string;
  status: 'none' | 'pending' | 'trusted' | 'declined';
  initiatorGuestId: number | null;
  recipientGuestId: number | null;
  firstTextCount: number;
  maxFirstTextItems: number;
  lastMessagePreview: string | null;
  lastMessageAt: string | null;
  unreadPendingRequest: boolean;
}

export interface ChatOverviewResponseDTO {
  threads: ChatThreadSummaryDTO[];
  pendingRequestCount: number;
  publicMessageCount: number;
}

export interface DirectChatResponseDTO {
  otherGuest: ChatParticipantSummaryDTO;
  pairKey: string;
  status: 'none' | 'pending' | 'trusted' | 'declined';
  initiatorGuestId: number | null;
  recipientGuestId: number | null;
  firstTextCount: number;
  maxFirstTextItems: number;
  remainingFirstTextItems: number;
  canSend: boolean;
  canRespondToTrust: boolean;
  messages: ChatMessageDTO[];
}

export interface RecoveryBinItemDTO {
  id: number;
  itemType: 'guest' | 'post' | 'message';
  itemLabel: string;
  summary: string | null;
  deletedBy: string;
  deletedAt: string;
  expiresAt: string;
}

export interface SiteRuntimeStateDTO {
  sessionEnded: boolean;
  maintenanceMessage: string;
  resetActiveUntil: string | null;
  resetSessionId: string | null;
  resetNoticeMessage: string;
  pictureUploadFreeze: boolean;
  guardianStrictWeddingOnly: boolean;
  allowVipDuringMaintenance: boolean;
  disablePublicReports: boolean;
  showLiveLatencyHud: boolean;
  globalMessage: string | null;
  globalMessageUpdatedAt: string | null;
  justMonikaEnabled: boolean;
  music: MusicPlaybackStateDTO;
  updatedAt: string;
}

export type AdminRealtimeEvent =
  | { type: 'init'; payload: AdminSnapshotDTO }
  | { type: 'guest:upserted'; payload: { guest: GuestDTO } }
  | { type: 'guest:deleted'; payload: { guestId: number } }
  | { type: 'invite:used'; payload: { guest: GuestDTO } }
  | { type: 'request:created'; payload: { request: AccessRequestDTO; guest: GuestDTO | null } }
  | { type: 'request:resolved'; payload: { request: AccessRequestDTO; guest: GuestDTO | null } }
  | { type: 'survey:submitted'; payload: { guest: GuestDTO; response: SurveyWithGuestDTO } }
  | { type: 'settings:updated'; payload: { settings: WeddingSettingsDTO } }
  | { type: 'registry:changed'; payload: { updatedAt: string } }
  | { type: 'pictures:updated'; payload: { updatedAt: string } }
  | { type: 'runtime:updated'; payload: { state: SiteRuntimeStateDTO } }
  | {
      type: 'chat:updated';
      payload: {
        scope: 'public' | 'direct';
        pairKey: string | null;
        guestIds: number[];
        updatedAt: string;
      };
    };
