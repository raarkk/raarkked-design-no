import { relations } from 'drizzle-orm';
import {
  boolean,
  customType,
  integer,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

const bytea = customType<{ data: Buffer; driverData: Buffer }>({
  dataType() {
    return 'bytea';
  },
});

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const guests = pgTable('guests', {
  id: serial('id').primaryKey(),
  fullName: text('full_name').notNull(),
  normalizedName: text('normalized_name').notNull().unique(),
  inviteCode: text('invite_code'),
  role: text('role').notNull().default('normal'), // 'normal' | 'admin' | 'vip' | 'developer'
  avatarData: text('avatar_data'),
  codeUpdatedAt: timestamp('code_updated_at'),
  linkClicks: integer('link_clicks').notNull().default(0),
  lastLinkUsedAt: timestamp('last_link_used_at'),
  tier: text('tier').notNull().default('whitelist'), // 'whitelist' | 'unknown' | 'blacklist'
  adminMessage: text('admin_message'),
  developerMessage: text('developer_message'),
  developerMessageAt: timestamp('developer_message_at'),
  developerMessageMode: text('developer_message_mode').notNull().default('message'),
  developerPopupHeadline: text('developer_popup_headline'),
  passcodeHash: text('passcode_hash'),
  passcodeBypassed: boolean('passcode_bypassed').notNull().default(false),
  passcodeAck: boolean('passcode_ack').notNull().default(false),
  passcodeUpdatedAt: timestamp('passcode_updated_at'),
  backupCode: text('backup_code'),
  pendingDeleteAt: timestamp('pending_delete_at'),
  surveySubmitted: boolean('survey_submitted').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const userReports = pgTable('user_reports', {
  id: serial('id').primaryKey(),
  reportCode: text('report_code').notNull().unique(),
  category: text('category').notNull().default('bug'), // 'bug' | 'user' | 'other'
  subject: text('subject').notNull(),
  targetRef: text('target_ref'),
  details: text('details').notNull(),
  reporterLabel: text('reporter_label').notNull().default('Wedding Guest'),
  status: text('status').notNull().default('open'), // 'open' | 'reviewing' | 'resolved' | 'dismissed' | 'false_report'
  attachmentsJson: text('attachments_json'),
  adminReply: text('admin_reply'),
  repliedAt: timestamp('replied_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const serverComponents = pgTable('server_components', {
  id: serial('id').primaryKey(),
  slug: text('slug').notNull().unique(),
  name: text('name').notNull(),
  category: text('category').notNull().default('feature'), // 'feature' | 'design' | 'other'
  status: text('status').notNull().default('operational'), // 'operational' | 'degraded' | 'maintenance' | 'offline'
  workingProperly: boolean('working_properly').notNull().default(true),
  note: text('note'),
  sortOrder: integer('sort_order').notNull().default(0),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const siteRuntimeState = pgTable('site_runtime_state', {
  id: serial('id').primaryKey(),
  key: text('key').notNull().unique().default('global'),
  sessionEnded: boolean('session_ended').notNull().default(false),
  maintenanceMessage: text('maintenance_message').notNull().default('Website is under Maintenance...'),
  resetActiveUntil: timestamp('reset_active_until'),
  resetSessionId: text('reset_session_id'),
  resetNoticeMessage: text('reset_notice_message').notNull().default('Developer has reset the session. Returning to normal...'),
  pictureUploadFreeze: boolean('picture_upload_freeze').notNull().default(false),
  guardianStrictWeddingOnly: boolean('guardian_strict_wedding_only').notNull().default(false),
  allowVipDuringMaintenance: boolean('allow_vip_during_maintenance').notNull().default(false),
  disablePublicReports: boolean('disable_public_reports').notNull().default(false),
  showLiveLatencyHud: boolean('show_live_latency_hud').notNull().default(false),
  globalMessage: text('global_message'),
  globalMessageUpdatedAt: timestamp('global_message_updated_at'),
  justMonikaEnabled: boolean('just_monika_enabled').notNull().default(false),
  musicSourceType: text('music_source_type'), // 'youtube' | 'audio' | null
  musicUrl: text('music_url'),
  musicTitle: text('music_title'),
  musicIsPlaying: boolean('music_is_playing').notNull().default(false),
  musicPositionMs: integer('music_position_ms').notNull().default(0),
  musicUpdatedAt: timestamp('music_updated_at'),
  musicQueueJson: text('music_queue_json'),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const accessRequests = pgTable('access_requests', {
  id: serial('id').primaryKey(),
  guestName: text('guest_name').notNull(),
  normalizedName: text('normalized_name').notNull(),
  note: text('note'),
  status: text('status').notNull().default('pending'), // 'pending' | 'approved' | 'rejected'
  reviewedAt: timestamp('reviewed_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const surveyResponses = pgTable('survey_responses', {
  id: serial('id').primaryKey(),
  guestId: integer('guest_id')
    .references(() => guests.id, { onDelete: 'cascade' })
    .notNull()
    .unique(),
  attending: boolean('attending').notNull(),
  absenceReason: text('absence_reason'),
  partySize: integer('party_size'),
  attendanceScope: text('attendance_scope'),
  dietaryNotes: text('dietary_notes'),
  songRequest: text('song_request'),
  coupleMessage: text('couple_message'),
  submittedAt: timestamp('submitted_at').defaultNow().notNull(),
});

export const guestsRelations = relations(guests, ({ one }) => ({
  surveyResponse: one(surveyResponses, {
    fields: [guests.id],
    references: [surveyResponses.guestId],
  }),
}));

export const surveyResponsesRelations = relations(surveyResponses, ({ one }) => ({
  guest: one(guests, {
    fields: [surveyResponses.guestId],
    references: [guests.id],
  }),
}));

export const weddingSettings = pgTable('wedding_settings', {
  id: serial('id').primaryKey(),
  key: text('key').notNull().unique(),
  eyebrowText: text('eyebrow_text').notNull(),
  partnerNames: text('partner_names').notNull(),
  eventDate: text('event_date').notNull(),
  venueName: text('venue_name').notNull(),
  venueLocation: text('venue_location').notNull(),
  footerVenueLine: text('footer_venue_line').notNull(),
  invitationQuote: text('invitation_quote').notNull(),
  loginKicker: text('login_kicker').notNull(),
  loginHeading: text('login_heading').notNull(),
  loginSubtext: text('login_subtext').notNull(),
  loginCtaLabel: text('login_cta_label').notNull(),
  backgroundColor: text('background_color').notNull(),
  cardColor: text('card_color').notNull(),
  accentColor: text('accent_color').notNull(),
  textColor: text('text_color').notNull(),
  petalColor: text('petal_color').notNull(),
  frontPhotoData: text('front_photo_data'),
  venuePhotoData: text('venue_photo_data'),
  creditsJson: text('credits_json'),
  facebookContactsJson: text('facebook_contacts_json'),
  adminPasscodeHash: text('admin_passcode_hash'),
  adminRecoverySecretHash: text('admin_recovery_secret_hash'),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const weddingPictures = pgTable('wedding_pictures', {
  id: serial('id').primaryKey(),
  ownerKey: text('owner_key'),
  uploaderName: text('uploader_name').notNull(),
  caption: text('caption'),
  imageData: text('image_data').notNull(),
  sourceType: text('source_type').notNull().default('files'), // 'camera' | 'files'
  guardianStatus: text('guardian_status').notNull().default('approved'),
  guardianNote: text('guardian_note'),
  publishAt: timestamp('publish_at').defaultNow().notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const pictureMediaItems = pgTable('picture_media_items', {
  id: serial('id').primaryKey(),
  pictureId: integer('picture_id')
    .references(() => weddingPictures.id, { onDelete: 'cascade' })
    .notNull(),
  sortOrder: integer('sort_order').notNull().default(0),
  mediaType: text('media_type').notNull().default('image'), // 'image' | 'video'
  imageData: text('image_data').notNull(), // photo data URL OR poster thumbnail for video
  mediaUrl: text('media_url'), // /api/media/<fileId> for uploaded videos
  mimeType: text('mime_type'),
  durationSeconds: integer('duration_seconds'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const pictureReactions = pgTable(
  'picture_reactions',
  {
    id: serial('id').primaryKey(),
    pictureId: integer('picture_id')
      .references(() => weddingPictures.id, { onDelete: 'cascade' })
      .notNull(),
    reactorKey: text('reactor_key').notNull(),
    emoji: text('emoji').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('picture_reactions_unique_idx').on(
      table.pictureId,
      table.reactorKey,
      table.emoji
    ),
  ]
);

export const pictureComments = pgTable('picture_comments', {
  id: serial('id').primaryKey(),
  pictureId: integer('picture_id')
    .references(() => weddingPictures.id, { onDelete: 'cascade' })
    .notNull(),
  authorName: text('author_name').notNull(),
  message: text('message').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const mediaFileChunks = pgTable(
  'media_file_chunks',
  {
    id: serial('id').primaryKey(),
    fileId: text('file_id').notNull(),
    chunkIndex: integer('chunk_index').notNull(),
    mimeType: text('mime_type').notNull(),
    byteLength: integer('byte_length').notNull(),
    data: bytea('data').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('media_file_chunks_file_chunk_idx').on(table.fileId, table.chunkIndex),
  ]
);

export const recoveryBin = pgTable('recovery_bin', {
  id: serial('id').primaryKey(),
  itemType: text('item_type').notNull(), // 'guest' | 'post' | 'message'
  itemLabel: text('item_label').notNull(),
  summary: text('summary'),
  payloadJson: text('payload_json').notNull(),
  deletedBy: text('deleted_by').notNull().default('Admin'),
  deletedAt: timestamp('deleted_at').defaultNow().notNull(),
  expiresAt: timestamp('expires_at').notNull(),
});

export const accountBackups = pgTable('account_backups', {
  id: serial('id').primaryKey(),
  backupCode: text('backup_code').notNull().unique(),
  guestId: integer('guest_id'),
  normalizedName: text('normalized_name').notNull(),
  fullName: text('full_name').notNull(),
  settingsJson: text('settings_json').notNull(),
  guestSnapshotJson: text('guest_snapshot_json').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const chatThreads = pgTable('chat_threads', {
  id: serial('id').primaryKey(),
  pairKey: text('pair_key').notNull().unique(),
  initiatorGuestId: integer('initiator_guest_id')
    .references(() => guests.id, { onDelete: 'cascade' })
    .notNull(),
  recipientGuestId: integer('recipient_guest_id')
    .references(() => guests.id, { onDelete: 'cascade' })
    .notNull(),
  status: text('status').notNull().default('pending'), // 'pending' | 'trusted' | 'declined'
  firstTextCount: integer('first_text_count').notNull().default(0),
  trustedAt: timestamp('trusted_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const chatMessages = pgTable('chat_messages', {
  id: serial('id').primaryKey(),
  scope: text('scope').notNull().default('public'), // 'public' | 'direct'
  pairKey: text('pair_key'),
  senderGuestId: integer('sender_guest_id')
    .references(() => guests.id, { onDelete: 'cascade' })
    .notNull(),
  senderName: text('sender_name').notNull(),
  body: text('body').notNull().default(''),
  attachmentsJson: text('attachments_json'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export type GuestTier = 'whitelist' | 'unknown' | 'blacklist';
export type RequestStatus = 'pending' | 'approved' | 'rejected';
export type RecoveryItemType = 'guest' | 'post' | 'message';
