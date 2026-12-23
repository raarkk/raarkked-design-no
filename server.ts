import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import express from 'express';
import { createServer as createViteServer } from 'vite';
import {
  ALLOWED_PICTURE_EMOJIS,
  addPictureComment,
  adminUpdateGuestPasscode,
  advanceOrRepeatMusicTrack,
  assembleMediaChunksFromDbToDisk,
  cancelGuestSelfDeletion,
  changeGuestFourDigitPasscode,
  checkMonikaLookupGate,
  claimMonikaAccount,
  createOrUpdateGuest,
  createUserReport,
  createWeddingPicture,
  deleteChatMessageById,
  deleteGuestById,
  deleteMediaFileFromDb,
  deletePictureComment,
  deleteWeddingPicture,
  finalizeDueAccountDeletions,
  getAdminPasscodeHash,
  getAdminRecoverySecretHash,
  getAdminSnapshot,
  getChatOverview,
  getDirectChatThread,
  getGuestById,
  getGuestDatabaseSummary,
  getGuestSessionById,
  getOrCreateGuestBackupPayload,
  getSiteRuntimeState,
  getWeddingPictureOwner,
  getWeddingSettings,
  hydrateMediaFileToDisk,
  isMonikaSessionActive,
  listGuestsForDeveloper,
  listPublicChatMessages,
  listQueuedWeddingPictures,
  listRecoveryBinItems,
  listServerComponents,
  listUserReports,
  listWeddingPictures,
  lookupGuestByName,
  permanentlyDeleteRecoveryBinItem,
  persistDiskFileChunksToDb,
  pruneExpiredRecoveryBin,
  recoverGuestFromBackupCode,
  redeemGuestInviteCode,
  refreshGuestInviteCodeSelfService,
  regenerateGuestInviteCode,
  replyUserReport,
  requestGuestSelfDeletion,
  resetWeddingSettings,
  resolveAccessRequest,
  respondDirectChatTrust,
  restoreRecoveryBinItem,
  saveMediaChunkToDb,
  sendDirectChatMessage,
  sendPublicChatMessage,
  setAdminPasscodeHash,
  setAdminRecoverySecretHash,
  setupGuestFourDigitPasscode,
  submitAccessRequest,
  submitGuestSurvey,
  togglePictureReaction,
  touchGuestPresence,
  updateGuestAvatar,
  updateGuestById,
  updateGuestDeveloperMessage,
  updateGuestRole,
  updateServerComponent,
  updateSiteRuntimeState,
  updateWeddingSettings,
  verifyGuestFourDigitPasscode,
  verifyMonikaAccess,
  type CreateWeddingMediaItemInput,
} from './src/db/repository.ts';
import {
  type AuthRequest,
  createGuardianScanToken,
  createGuestToken,
  createOrganizerToken,
  hashImageDigest,
  hashPasscode,
  isRecoverySecretConfigured,
  requireAdminAuth,
  verifyAdminToken,
  verifyGuardianScanToken,
  verifyGuestToken,
  verifyPasscode,
  verifyRecoverySecret,
} from './src/middleware/auth.ts';
import {
  GuardianConfigError,
  GuardianUpstreamError,
  reviewDescriptionSafetyWithGuardian,
  reviewMediaBatchWithGuardian,
} from './src/lib/guardian.ts';
import { extractYouTubeVideoId, isValidAudioPlaybackUrl } from './src/lib/music.ts';
import { adminWsHub } from './src/lib/ws-hub.ts';
import type {
  ChatAttachmentDTO,
  CreditEntryDTO,
  FacebookContactDTO,
  GuestRole,
  GuestTier,
  MusicQueueItemDTO,
  ReportAttachmentDTO,
} from './src/types/wedding.ts';

const PICTURES_PUBLIC_RELEASE_ISO = '2026-12-13T00:00:00+08:00';
const GUARDIAN_REVIEW_WAIT_MINUTES = 0;
const GUARDIAN_STRICT_WEDDING_ONLY = false;

const MEDIA_UPLOAD_DIR = path.resolve(process.cwd(), 'data', 'media');
const MAX_VIDEO_BYTES = 500 * 1024 * 1024; // 500 MB cap for long videos
const MAX_AUDIO_BYTES = 40 * 1024 * 1024; // 40 MB cap for admin music audio files
const ALLOWED_AUDIO_EXTENSIONS = new Map<string, string>([
  ['audio/mpeg', '.mp3'],
  ['audio/mp3', '.mp3'],
  ['audio/wav', '.wav'],
  ['audio/x-wav', '.wav'],
  ['audio/wave', '.wav'],
  ['audio/ogg', '.ogg'],
  ['audio/mp4', '.m4a'],
  ['audio/x-m4a', '.m4a'],
  ['audio/aac', '.aac'],
  ['audio/webm', '.webm'],
]);
const AUDIO_CONTENT_TYPES: Record<string, string> = {
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
  '.m4a': 'audio/mp4',
  '.aac': 'audio/aac',
  '.webm': 'audio/webm',
};
const ALLOWED_VIDEO_EXTENSIONS = new Map<string, string>([
  ['video/mp4', '.mp4'],
  ['video/quicktime', '.mov'],
  ['video/webm', '.webm'],
  ['video/x-m4v', '.m4v'],
  ['video/ogg', '.ogg'],
  ['video/3gpp', '.3gp'],
]);
const VIDEO_CONTENT_TYPES: Record<string, string> = {
  '.mp4': 'video/mp4',
  '.mov': 'video/quicktime',
  '.webm': 'video/webm',
  '.m4v': 'video/x-m4v',
  '.ogg': 'video/ogg',
  '.3gp': 'video/3gpp',
};

function resolveVideoExtAndMime(
  rawMimeInput?: string | null,
  fileNameInput?: string | null
): { ext: string; mimeType: string } | null {
  const cleanMime = String(rawMimeInput || '')
    .split(';')[0]
    .trim()
    .toLowerCase();
  const mappedExt = ALLOWED_VIDEO_EXTENSIONS.get(cleanMime);
  if (mappedExt) {
    return {
      ext: mappedExt,
      mimeType: VIDEO_CONTENT_TYPES[mappedExt] || cleanMime,
    };
  }
  const fileExt = typeof fileNameInput === 'string' ? path.extname(fileNameInput.trim()).toLowerCase() : '';
  if (fileExt && VIDEO_CONTENT_TYPES[fileExt]) {
    return {
      ext: fileExt,
      mimeType: VIDEO_CONTENT_TYPES[fileExt],
    };
  }
  if (cleanMime.startsWith('video/')) {
    return { ext: '.mp4', mimeType: 'video/mp4' };
  }
  return null;
}

function ensureMediaUploadDir() {
  if (!fs.existsSync(MEDIA_UPLOAD_DIR)) {
    fs.mkdirSync(MEDIA_UPLOAD_DIR, { recursive: true });
  }
}

function resolveAudioExtAndMime(
  rawMimeInput?: string | null,
  fileNameInput?: string | null
): { ext: string; mimeType: string } | null {
  const cleanMime = String(rawMimeInput || '')
    .split(';')[0]
    .trim()
    .toLowerCase();
  const mappedExt = ALLOWED_AUDIO_EXTENSIONS.get(cleanMime);
  if (mappedExt) {
    return {
      ext: mappedExt,
      mimeType: AUDIO_CONTENT_TYPES[mappedExt] || cleanMime,
    };
  }
  const fileExt = typeof fileNameInput === 'string' ? path.extname(fileNameInput.trim()).toLowerCase() : '';
  if (fileExt && AUDIO_CONTENT_TYPES[fileExt]) {
    return {
      ext: fileExt,
      mimeType: AUDIO_CONTENT_TYPES[fileExt],
    };
  }
  if (cleanMime.startsWith('audio/')) {
    return { ext: '.mp3', mimeType: 'audio/mpeg' };
  }
  return null;
}

function isValidAudioFileId(fileId: string): boolean {
  return /^mus_[a-zA-Z0-9_-]+\.(mp3|wav|ogg|m4a|aac|webm)$/.test(fileId);
}

function getSafeAudioDiskPath(fileId: string): string | null {
  if (!isValidAudioFileId(fileId)) return null;
  const resolved = path.resolve(MEDIA_UPLOAD_DIR, fileId);
  if (!resolved.startsWith(MEDIA_UPLOAD_DIR + path.sep)) return null;
  return resolved;
}

function extractMusicFileId(musicUrl: string | null | undefined): string | null {
  if (!musicUrl) return null;
  const prefix = '/api/music/media/';
  if (!musicUrl.startsWith(prefix)) return null;
  const clean = musicUrl.slice(prefix.length).split('?')[0].trim();
  return isValidAudioFileId(clean) ? clean : null;
}

async function cleanupOrphanedMusicFile(musicUrl: string | null | undefined): Promise<void> {
  const fileId = extractMusicFileId(musicUrl);
  if (!fileId) return;
  await deleteMediaFileFromDb(fileId);
  const diskPath = getSafeAudioDiskPath(fileId);
  if (diskPath && fs.existsSync(diskPath)) {
    try {
      fs.unlinkSync(diskPath);
    } catch {
      // Non-blocking cleanup
    }
  }
}

function isValidMediaFileId(fileId: string): boolean {
  return /^[a-zA-Z0-9_-]+\.(mp4|mov|webm|m4v|ogg|3gp)$/.test(fileId);
}

function getSafeMediaDiskPath(fileId: string): string | null {
  if (!isValidMediaFileId(fileId)) return null;
  const resolved = path.resolve(MEDIA_UPLOAD_DIR, fileId);
  if (!resolved.startsWith(MEDIA_UPLOAD_DIR + path.sep)) return null;
  return resolved;
}

function extractMediaFileId(mediaUrl: string | null | undefined): string | null {
  if (!mediaUrl) return null;
  const prefix = '/api/media/';
  if (!mediaUrl.startsWith(prefix)) return null;
  const clean = mediaUrl.slice(prefix.length).split('?')[0].trim();
  return isValidMediaFileId(clean) ? clean : null;
}

const MAX_CHAT_MEDIA_BYTES = 50 * 1024 * 1024;
const CHAT_CONTENT_TYPES: Record<string, { contentType: string; mediaType: 'image' | 'video' | 'file' }> = {
  '.jpg': { contentType: 'image/jpeg', mediaType: 'image' },
  '.jpeg': { contentType: 'image/jpeg', mediaType: 'image' },
  '.png': { contentType: 'image/png', mediaType: 'image' },
  '.webp': { contentType: 'image/webp', mediaType: 'image' },
  '.gif': { contentType: 'image/gif', mediaType: 'image' },
  '.mp4': { contentType: 'video/mp4', mediaType: 'video' },
  '.mov': { contentType: 'video/quicktime', mediaType: 'video' },
  '.webm': { contentType: 'video/webm', mediaType: 'video' },
  '.m4v': { contentType: 'video/x-m4v', mediaType: 'video' },
  '.mp3': { contentType: 'audio/mpeg', mediaType: 'file' },
  '.wav': { contentType: 'audio/wav', mediaType: 'file' },
  '.ogg': { contentType: 'audio/ogg', mediaType: 'file' },
  '.m4a': { contentType: 'audio/mp4', mediaType: 'file' },
  '.pdf': { contentType: 'application/pdf', mediaType: 'file' },
  '.txt': { contentType: 'text/plain; charset=utf-8', mediaType: 'file' },
  '.csv': { contentType: 'text/csv; charset=utf-8', mediaType: 'file' },
  '.doc': { contentType: 'application/msword', mediaType: 'file' },
  '.docx': { contentType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', mediaType: 'file' },
  '.xls': { contentType: 'application/vnd.ms-excel', mediaType: 'file' },
  '.xlsx': { contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', mediaType: 'file' },
  '.ppt': { contentType: 'application/vnd.ms-powerpoint', mediaType: 'file' },
  '.pptx': { contentType: 'application/vnd.openxmlformats-officedocument.presentationml.presentation', mediaType: 'file' },
  '.zip': { contentType: 'application/zip', mediaType: 'file' },
  '.bin': { contentType: 'application/octet-stream', mediaType: 'file' },
};

const BLOCKED_CHAT_EXTENSIONS = new Set([
  '.exe', '.bat', '.cmd', '.sh', '.msi', '.dll', '.js', '.mjs', '.cjs', '.html', '.htm', '.svg', '.php', '.ps1', '.vbs',
]);

function resolveChatFileMeta(
  rawMimeInput?: string | null,
  fileNameInput?: string | null
): { ext: string; mimeType: string; mediaType: 'image' | 'video' | 'file' } | null {
  const cleanMime = String(rawMimeInput || '').split(';')[0].trim().toLowerCase();
  const rawExt = typeof fileNameInput === 'string' ? path.extname(fileNameInput.trim()).toLowerCase() : '';
  if (rawExt && BLOCKED_CHAT_EXTENSIONS.has(rawExt)) {
    return null;
  }
  if (rawExt && CHAT_CONTENT_TYPES[rawExt]) {
    const info = CHAT_CONTENT_TYPES[rawExt];
    return { ext: rawExt, mimeType: info.contentType.split(';')[0], mediaType: info.mediaType };
  }
  if (cleanMime.startsWith('image/') && !cleanMime.includes('svg')) {
    const ext = cleanMime.includes('png') ? '.png' : cleanMime.includes('webp') ? '.webp' : cleanMime.includes('gif') ? '.gif' : '.jpg';
    return { ext, mimeType: cleanMime, mediaType: 'image' };
  }
  if (cleanMime.startsWith('video/')) {
    const ext = cleanMime.includes('webm') ? '.webm' : cleanMime.includes('quicktime') ? '.mov' : '.mp4';
    return { ext, mimeType: cleanMime, mediaType: 'video' };
  }
  return { ext: '.bin', mimeType: cleanMime || 'application/octet-stream', mediaType: 'file' };
}

function isValidChatFileId(fileId: string): boolean {
  return /^cht_[a-zA-Z0-9_-]+\.[a-z0-9]+$/.test(fileId);
}

function getSafeChatDiskPath(fileId: string): string | null {
  if (!isValidChatFileId(fileId)) return null;
  const resolved = path.resolve(MEDIA_UPLOAD_DIR, fileId);
  if (!resolved.startsWith(MEDIA_UPLOAD_DIR + path.sep)) return null;
  return resolved;
}

async function resolvePicturesAccessForRequest(req: express.Request) {
  const isAdmin = await isRequestAdmin(req);
  const verifiedGuest = await resolveVerifiedGuestForRequest(req);
  const guestRecord = verifiedGuest ? await getGuestById(verifiedGuest.guestId) : null;
  const isMonika = Boolean(verifiedGuest?.isMonika && guestRecord?.isMonika);
  const isStaff = Boolean(
    isAdmin ||
      isMonika ||
      guestRecord?.isDeveloper ||
      guestRecord?.role === 'developer' ||
      guestRecord?.role === 'admin'
  );
  // Posts & Images are permanently open for all signed-in guests and staff
  const allowed = Boolean(isAdmin || verifiedGuest);
  return {
    isAdmin,
    isMonika,
    verifiedGuest,
    guestRecord,
    isStaff,
    isPublicReleased: true,
    isSevenDayPreviewOpen: true,
    allowed,
    lockedForGuestRole: false,
  };
}

async function isRequestAdmin(req: express.Request): Promise<boolean> {
  const header = req.headers.authorization;
  if (header && header.startsWith('Bearer ')) {
    const token = header.slice(7).trim();
    if (token && (await verifyAdminToken(token))) return true;
  }
  const queryToken = typeof req.query?.at === 'string' ? req.query.at.trim() : '';
  if (queryToken && (await verifyAdminToken(queryToken))) return true;
  return false;
}

function getRequestGuest(req: express.Request) {
  const headerToken = req.headers['x-guest-token'];
  const raw =
    typeof headerToken === 'string' && headerToken.trim()
      ? headerToken.trim()
      : typeof req.query?.gt === 'string'
        ? req.query.gt.trim()
        : '';
  if (!raw) return null;
  return verifyGuestToken(raw);
}

async function resolveVerifiedGuestForRequest(req: express.Request) {
  const verified = getRequestGuest(req);
  if (!verified) return null;
  if (verified.isMonika) {
    const active = await isMonikaSessionActive(verified.sid);
    if (!active) return null;
  }
  touchGuestPresence(verified.guestId);
  return verified;
}

function getReactorKey(
  verifiedGuest: { guestId: number } | null,
  isAdmin: boolean
): string {
  if (verifiedGuest) return `guest:${verifiedGuest.guestId}`;
  if (isAdmin) return 'admin:organizer';
  return 'visitor:anon';
}

function getPictureOwnerKey(
  verifiedGuest: { guestId: number } | null,
  isAdmin: boolean
): string | null {
  if (verifiedGuest) return `guest:${verifiedGuest.guestId}`;
  if (isAdmin) return 'admin:organizer';
  return null;
}

async function startServer() {
  ensureMediaUploadDir();
  const app = express();
  const PORT = Number(process.env.PORT) || 3000;

  app.use(express.json({ limit: '35mb' }));

  app.get('/api/settings', async (_req, res) => {
    try {
      res.setHeader('Cache-Control', 'no-store');
      const settings = await getWeddingSettings();
      return res.json({ settings });
    } catch (error: any) {
      return res.status(500).json({ error: error?.message || 'Unable to load wedding settings.' });
    }
  });

  // Public Guest Routes
  app.get('/api/guests/count', async (_req, res) => {
    try {
      res.setHeader('Cache-Control', 'no-store');
      const summary = await getGuestDatabaseSummary();
      return res.json(summary);
    } catch (error: any) {
      return res.status(500).json({ error: error?.message || 'Unable to load guest count.' });
    }
  });

  app.post('/api/guests/lookup', async (req, res) => {
    try {
      res.setHeader('Cache-Control', 'no-store');
      const fullName = typeof req.body?.fullName === 'string' ? req.body.fullName.trim() : '';
      if (!fullName) {
        return res
          .status(400)
          .json({ error: 'Please enter the 6-digit code on your invitation or your name.' });
      }

      const headerDeviceToken =
        typeof req.headers['x-monika-device-token'] === 'string'
          ? req.headers['x-monika-device-token'].trim()
          : null;
      const monikaCheck = await checkMonikaLookupGate(fullName, headerDeviceToken);

      if (monikaCheck?.kind === 'authenticated' && monikaCheck.lookup.guest) {
        const guestToken = createGuestToken(
          monikaCheck.lookup.guest.id,
          monikaCheck.lookup.guest.fullName,
          false,
          { isMonika: true, sid: monikaCheck.activeSessionId }
        );
        return res.json({ ...monikaCheck.lookup, guestToken });
      }

      if (monikaCheck?.kind === 'gate') {
        return res.json({
          status: 'unknown',
          queriedName: 'Monika',
          monikaGate: monikaCheck.gate,
          guest: null,
          surveyResponse: null,
          pendingRequest: null,
        });
      }

      if (monikaCheck?.kind === 'silent_reject') {
        return res.json({
          status: 'unknown',
          queriedName: 'Monika',
          guest: null,
          surveyResponse: null,
          pendingRequest: null,
        });
      }

      const result = await lookupGuestByName(fullName);
      if (result.resolvedViaInviteCode && result.guest && !result.passcodeGate) {
        adminWsHub.broadcast({ type: 'invite:used', payload: { guest: result.guest } });
      }
      const guestToken =
        result.status === 'whitelist' && result.guest && !result.passcodeGate
          ? createGuestToken(
              result.guest.id,
              result.guest.fullName,
              Boolean(result.guest.isDeveloper)
            )
          : undefined;
      if (guestToken && result.guest) {
        touchGuestPresence(result.guest.id);
      }
      return res.json(guestToken ? { ...result, guestToken } : result);
    } catch (error: any) {
      return res.status(500).json({ error: error?.message || 'Unable to verify guest identity.' });
    }
  });

  app.post('/api/guests/verify-passcode', async (req, res) => {
    try {
      res.setHeader('Cache-Control', 'no-store');
      const guestId = Number(req.body?.guestId);
      const passcode = typeof req.body?.passcode === 'string' ? req.body.passcode.trim() : '';
      if (!Number.isInteger(guestId) || guestId <= 0 || !/^\d{4}$/.test(passcode)) {
        return res.status(400).json({ error: 'Please enter your 4-digit passcode.' });
      }

      const verified = await verifyGuestFourDigitPasscode(guestId, passcode);
      if (!verified || !verified.guest) {
        return res.status(401).json({
          error:
            'Incorrect 4-digit passcode. Contact an Admin or Developer if you need a Passcode Reset.',
        });
      }

      touchGuestPresence(verified.guest.id);
      const guestToken = createGuestToken(
        verified.guest.id,
        verified.guest.fullName,
        Boolean(verified.guest.isDeveloper)
      );
      return res.json({ ...verified, guestToken });
    } catch (error: any) {
      return res.status(500).json({ error: error?.message || 'Unable to verify passcode.' });
    }
  });

  app.post('/api/guests/setup-passcode', async (req, res) => {
    try {
      res.setHeader('Cache-Control', 'no-store');
      const verifiedGuest = await resolveVerifiedGuestForRequest(req);
      if (!verifiedGuest) {
        return res.status(401).json({ error: 'Active guest session required.' });
      }
      const passcode = typeof req.body?.passcode === 'string' ? req.body.passcode.trim() : '';
      const confirmedResetPolicy = Boolean(
        req.body?.confirmedResetPolicy ?? req.body?.acknowledgeAdminReset
      );

      const guest = await setupGuestFourDigitPasscode(
        verifiedGuest.guestId,
        passcode,
        confirmedResetPolicy
      );
      if (!guest) {
        return res.status(404).json({ error: 'Guest account not found.' });
      }

      adminWsHub.broadcast({ type: 'guest:upserted', payload: { guest } });
      adminWsHub.broadcastRegistryChanged();
      return res.json({ guest });
    } catch (error: any) {
      if (error?.message === 'INVALID_FOUR_DIGIT_PASSCODE') {
        return res.status(400).json({ error: 'Passcode must be exactly 4 digits (0000-9999).' });
      }
      if (error?.message === 'RESET_POLICY_NOT_CONFIRMED') {
        return res.status(400).json({
          error: 'Please confirm that you will contact an Admin or Developer for a Passcode Reset.',
        });
      }
      if (error?.message === 'PROTECTED_ACCOUNT') {
        return res.status(403).json({ error: 'This account uses a protected secret key.' });
      }
      if (error?.message === 'ALREADY_HAS_PASSCODE') {
        return res.status(409).json({
          error: 'This account already has a 4-digit passcode. Update it from Account Settings.',
        });
      }
      return res.status(500).json({ error: error?.message || 'Unable to save 4-digit passcode.' });
    }
  });

  app.post('/api/guests/change-passcode', async (req, res) => {
    try {
      res.setHeader('Cache-Control', 'no-store');
      const verifiedGuest = await resolveVerifiedGuestForRequest(req);
      if (!verifiedGuest) {
        return res.status(401).json({ error: 'Active guest session required.' });
      }
      const currentPasscode =
        typeof req.body?.currentPasscode === 'string' ? req.body.currentPasscode.trim() : '';
      const newPasscode =
        typeof req.body?.newPasscode === 'string' ? req.body.newPasscode.trim() : '';
      const confirmedResetPolicy = Boolean(
        req.body?.confirmedResetPolicy ?? req.body?.acknowledgeAdminReset
      );

      const guest = await changeGuestFourDigitPasscode(
        verifiedGuest.guestId,
        currentPasscode || undefined,
        newPasscode,
        confirmedResetPolicy
      );
      if (!guest) {
        return res.status(404).json({ error: 'Guest account not found.' });
      }

      adminWsHub.broadcast({ type: 'guest:upserted', payload: { guest } });
      adminWsHub.broadcastRegistryChanged();
      return res.json({ guest });
    } catch (error: any) {
      if (error?.message === 'INVALID_FOUR_DIGIT_PASSCODE') {
        return res.status(400).json({ error: 'Passcode must be exactly 4 digits (0000-9999).' });
      }
      if (error?.message === 'INVALID_CURRENT_PASSCODE') {
        return res.status(401).json({ error: 'Current 4-digit passcode is incorrect.' });
      }
      if (error?.message === 'RESET_POLICY_NOT_CONFIRMED') {
        return res.status(400).json({
          error: 'Please confirm that you will contact an Admin or Developer for a Passcode Reset.',
        });
      }
      if (error?.message === 'PROTECTED_ACCOUNT') {
        return res.status(403).json({ error: 'This account uses a protected secret key.' });
      }
      return res.status(500).json({ error: error?.message || 'Unable to update 4-digit passcode.' });
    }
  });

  app.post('/api/guests/monika-unlock', async (req, res) => {
    try {
      res.setHeader('Cache-Control', 'no-store');
      const mode = req.body?.mode === 'claim' ? 'claim' : req.body?.mode === 'verify' ? 'verify' : null;
      const secretKey = typeof req.body?.secretKey === 'string' ? req.body.secretKey.trim() : '';
      const headerDeviceToken =
        typeof req.headers['x-monika-device-token'] === 'string'
          ? req.headers['x-monika-device-token'].trim()
          : null;

      if (!mode || !secretKey) {
        return res.status(400).json({ error: 'Invalid unlock request.' });
      }

      if (mode === 'claim') {
        const claimed = await claimMonikaAccount(secretKey);
        const guestToken = createGuestToken(
          claimed.lookup.guest!.id,
          claimed.lookup.guest!.fullName,
          false,
          { isMonika: true, sid: claimed.activeSessionId }
        );
        return res.json({
          ...claimed.lookup,
          guestToken,
          monikaDeviceToken: claimed.deviceToken,
        });
      }

      const verified = await verifyMonikaAccess({
        secretKey,
        deviceToken: headerDeviceToken,
        forceTakeover: true,
      });
      if (!verified || !verified.lookup.guest) {
        return res.status(401).json({ error: 'Invalid secret key.' });
      }

      const guestToken = createGuestToken(
        verified.lookup.guest.id,
        verified.lookup.guest.fullName,
        false,
        { isMonika: true, sid: verified.activeSessionId }
      );
      return res.json({
        ...verified.lookup,
        guestToken,
        ...(verified.deviceToken ? { monikaDeviceToken: verified.deviceToken } : {}),
      });
    } catch (error: any) {
      if (error?.message === 'MONIKA_KEY_INVALID') {
        return res.status(400).json({ error: 'Secret key must be at least 6 characters.' });
      }
      if (error?.message === 'MONIKA_ALREADY_LOCKED') {
        return res.status(403).json({ error: 'Access denied.' });
      }
      return res.status(500).json({ error: 'Unable to verify access.' });
    }
  });

  app.post('/api/guests/invite/:code', async (req, res) => {
    try {
      res.setHeader('Cache-Control', 'no-store');
      const code = typeof req.params?.code === 'string' ? req.params.code.trim() : '';
      const result = await redeemGuestInviteCode(code);
      if (result.guest && !result.passcodeGate) {
        adminWsHub.broadcast({ type: 'invite:used', payload: { guest: result.guest } });
      }
      const guestToken =
        result.status === 'whitelist' && result.guest && !result.passcodeGate
          ? createGuestToken(
              result.guest.id,
              result.guest.fullName,
              Boolean(result.guest.isDeveloper)
            )
          : undefined;
      return res.json(guestToken ? { ...result, guestToken } : result);
    } catch (error: any) {
      return res
        .status(500)
        .json({ error: error?.message || 'Unable to verify invitation link right now.' });
    }
  });

  app.get('/api/guests/session', async (req, res) => {
    try {
      res.setHeader('Cache-Control', 'no-store');
      const verifiedGuest = await resolveVerifiedGuestForRequest(req);
      if (!verifiedGuest) {
        return res.status(401).json({ error: 'No active guest session.' });
      }
      const result = await getGuestSessionById(verifiedGuest.guestId);
      if (!result || result.status !== 'whitelist' || !result.guest) {
        return res
          .status(401)
          .json({ accountDeleted: true, error: 'Guest session is no longer active.' });
      }
      if (result.guest.isMonika && !verifiedGuest.isMonika) {
        return res.status(401).json({ error: 'Guest session is no longer active.' });
      }
      const guestToken = createGuestToken(
        result.guest.id,
        result.guest.fullName,
        Boolean(result.guest.isDeveloper),
        result.guest.isMonika ? { isMonika: true, sid: verifiedGuest.sid } : undefined
      );
      return res.json({ ...result, guestToken });
    } catch (error: any) {
      return res.status(500).json({ error: error?.message || 'Unable to restore guest session.' });
    }
  });

  app.post('/api/guests/survey', async (req, res) => {
    try {
      const guestId = Number(req.body?.guestId);
      const attending = req.body?.attending;
      const absenceReason =
        typeof req.body?.absenceReason === 'string' ? req.body.absenceReason : '';
      const rawPartySize = Number(req.body?.partySize);
      const partySize =
        Number.isInteger(rawPartySize) && rawPartySize >= 1 && rawPartySize <= 10
          ? rawPartySize
          : 1;
      const attendanceScope =
        typeof req.body?.attendanceScope === 'string' && req.body.attendanceScope.trim()
          ? req.body.attendanceScope.trim().slice(0, 80)
          : 'Ceremony & Reception';
      const dietaryNotes =
        typeof req.body?.dietaryNotes === 'string'
          ? req.body.dietaryNotes.trim().slice(0, 300)
          : '';
      const songRequest =
        typeof req.body?.songRequest === 'string'
          ? req.body.songRequest.trim().slice(0, 200)
          : '';
      const coupleMessage =
        typeof req.body?.coupleMessage === 'string' ? req.body.coupleMessage : '';

      if (!Number.isInteger(guestId) || guestId <= 0 || typeof attending !== 'boolean') {
        return res.status(400).json({ error: 'Please select whether you will attend.' });
      }
      if (!attending && !absenceReason.trim()) {
        return res
          .status(400)
          .json({ error: 'Please share a brief note explaining why you cannot make it.' });
      }

      const result = await submitGuestSurvey({
        guestId,
        attending,
        absenceReason,
        partySize,
        attendanceScope,
        dietaryNotes,
        songRequest,
        coupleMessage,
      });

      adminWsHub.broadcast({
        type: 'survey:submitted',
        payload: {
          guest: result.guest,
          response: result.response,
        },
      });

      return res.json(result);
    } catch (error: any) {
      if (error?.message === 'SURVEY_ALREADY_SUBMITTED') {
        return res.status(409).json({
          error: 'Thank you! Your RSVP response has already been recorded and is final.',
        });
      }
      if (error?.message === 'GUEST_NOT_WHITELISTED' || error?.message === 'GUEST_NOT_FOUND') {
        return res.status(403).json({ error: 'Guest is not authorized to submit this RSVP.' });
      }
      return res.status(500).json({ error: error?.message || 'Failed to submit RSVP.' });
    }
  });

  app.post('/api/guests/request', async (req, res) => {
    try {
      const guestName = typeof req.body?.guestName === 'string' ? req.body.guestName.trim() : '';
      const note = typeof req.body?.note === 'string' ? req.body.note.trim() : '';
      if (!guestName) {
        return res.status(400).json({ error: 'Please enter your full name.' });
      }

      const result = await submitAccessRequest({ guestName, note });

      adminWsHub.broadcast({
        type: 'request:created',
        payload: {
          request: result.request,
          guest: result.guest,
        },
      });

      return res.status(201).json(result);
    } catch (error: any) {
      if (error?.message === 'REQUEST_ALREADY_PENDING') {
        return res.status(409).json({
          error:
            'Request submitted. Please wait until approved by the couple/admin. You cannot resubmit until your request is reviewed.',
        });
      }
      if (error?.message === 'ALREADY_WHITELISTED') {
        return res.status(409).json({
          error: 'Your name is already on the invited guest list. Please log in again.',
        });
      }
      if (error?.message === 'GUEST_RESTRICTED') {
        return res.status(403).json({
          error: 'This name is currently restricted by the wedding organizers.',
        });
      }
      return res.status(500).json({ error: error?.message || 'Failed to submit request.' });
    }
  });

  // Wedding Pictures Routes (Permanent wedding gallery for signed-in guests & staff)
  app.get('/api/pictures', async (req, res) => {
    try {
      res.setHeader('Cache-Control', 'no-store');
      const access = await resolvePicturesAccessForRequest(req);
      const { isAdmin, verifiedGuest, guestRecord } = access;
      const windowLabel = 'Permanent Wedding Gallery · Uploaded Photos, Videos & Profile Pictures Saved';

      if (!isAdmin && !verifiedGuest) {
        return res.status(401).json({
          locked: false,
          authRequired: true,
          isPublicReleased: true,
          isTwoDayPreviewOpen: true,
          isSevenDayPreviewOpen: true,
          lockedForGuestRole: false,
          guardianStrictWeddingOnly: GUARDIAN_STRICT_WEDDING_ONLY,
          isAdmin: false,
          publicReleaseAt: PICTURES_PUBLIC_RELEASE_ISO,
          previewOpenUntilAt: PICTURES_PUBLIC_RELEASE_ISO,
          releaseDateLabel: 'Permanent',
          windowLabel,
          pictures: [],
          queuedPictures: [],
          error: 'Sign in required. Guests without an account cannot access Posts & Images.',
        });
      }

      const reactorKey = getReactorKey(verifiedGuest, isAdmin);
      const callerOwnerKey = getPictureOwnerKey(verifiedGuest, isAdmin);
      const [pictures, queuedPictures] = await Promise.all([
        listWeddingPictures(reactorKey, callerOwnerKey, Boolean(isAdmin || access.isMonika)),
        listQueuedWeddingPictures(),
      ]);

      return res.json({
        locked: false,
        authRequired: false,
        isPublicReleased: true,
        isTwoDayPreviewOpen: true,
        isSevenDayPreviewOpen: true,
        lockedForGuestRole: false,
        guardianStrictWeddingOnly: GUARDIAN_STRICT_WEDDING_ONLY,
        isAdmin,
        isDeveloperUser: Boolean(
          guestRecord?.isDeveloper || verifiedGuest?.isDeveloper || access.isMonika
        ),
        publicReleaseAt: PICTURES_PUBLIC_RELEASE_ISO,
        previewOpenUntilAt: PICTURES_PUBLIC_RELEASE_ISO,
        releaseDateLabel: 'Permanent',
        windowLabel,
        pictures,
        queuedPictures,
      });
    } catch (error: any) {
      return res.status(500).json({ error: error?.message || 'Unable to load wedding pictures.' });
    }
  });

  // Chunked video upload (init -> 2MB binary chunks -> assemble) for reliable mobile/proxy uploads
  app.post('/api/pictures/video-upload/init', async (req, res) => {
    try {
      const access = await resolvePicturesAccessForRequest(req);
      const { isAdmin, verifiedGuest, allowed } = access;
      if (!isAdmin && !verifiedGuest) {
        return res.status(401).json({
          authRequired: true,
          error: 'Sign in required to upload videos.',
        });
      }
      if (!allowed) {
        return res.status(403).json({
          error: 'Posts & Images access is currently restricted for this guest tier.',
        });
      }

      const rawMime = typeof req.body?.mimeType === 'string' ? req.body.mimeType : '';
      const fileName = typeof req.body?.fileName === 'string' ? req.body.fileName : '';
      const totalBytes = Number(req.body?.totalBytes ?? 0);
      const totalChunks = Number(req.body?.totalChunks ?? 0);

      const resolved = resolveVideoExtAndMime(rawMime, fileName);
      if (!resolved) {
        return res.status(400).json({ error: 'Only valid video files (MP4, MOV, WebM, M4V) can be uploaded.' });
      }
      if (!Number.isFinite(totalBytes) || totalBytes <= 0) {
        return res.status(400).json({ error: 'Selected video file appears to be empty.' });
      }
      if (totalBytes > MAX_VIDEO_BYTES) {
        return res.status(413).json({ error: 'Video exceeds the 500 MB streaming cap.' });
      }
      if (!Number.isInteger(totalChunks) || totalChunks < 1 || totalChunks > 500) {
        return res.status(400).json({ error: 'Invalid video chunk count.' });
      }

      const fileId = `${Date.now()}_${crypto.randomUUID().replace(/-/g, '')}${resolved.ext}`;
      return res.status(201).json({
        fileId,
        mediaUrl: `/api/media/${fileId}`,
        mimeType: resolved.mimeType,
      });
    } catch (error: any) {
      return res.status(500).json({ error: error?.message || 'Unable to initialize video upload.' });
    }
  });

  app.post(
    '/api/pictures/video-upload/chunk',
    express.raw({ type: '*/*', limit: '6mb' }),
    async (req, res) => {
      try {
        const access = await resolvePicturesAccessForRequest(req);
        if (!access.isAdmin && !access.verifiedGuest) {
          return res.status(401).json({
            authRequired: true,
            error: 'Sign in required to upload videos.',
          });
        }
        if (!access.allowed) {
          return res.status(403).json({
            error: 'Posts & Images access is currently restricted for this guest tier.',
          });
        }

        const fileId =
          typeof req.query?.fileId === 'string'
            ? req.query.fileId.trim()
            : typeof req.headers['x-file-id'] === 'string'
              ? req.headers['x-file-id'].trim()
              : '';
        const chunkIndex = Number(req.query?.chunkIndex ?? req.headers['x-chunk-index']);
        const totalChunks = Number(req.query?.totalChunks ?? req.headers['x-total-chunks']);

        if (!isValidMediaFileId(fileId)) {
          return res.status(400).json({ error: 'Invalid upload file ID.' });
        }
        if (!Number.isInteger(chunkIndex) || !Number.isInteger(totalChunks) || chunkIndex < 0 || chunkIndex >= totalChunks) {
          return res.status(400).json({ error: 'Invalid video chunk index.' });
        }
        if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
          return res.status(400).json({ error: 'Empty video chunk payload.' });
        }

        const ext = path.extname(fileId).toLowerCase();
        const mimeType = VIDEO_CONTENT_TYPES[ext] || 'video/mp4';
        await saveMediaChunkToDb(fileId, chunkIndex, mimeType, req.body);

        return res.json({
          ok: true,
          fileId,
          chunkIndex,
          bytes: req.body.length,
        });
      } catch (error: any) {
        return res.status(500).json({ error: error?.message || 'Unable to save video chunk.' });
      }
    }
  );

  app.post('/api/pictures/video-upload/complete', async (req, res) => {
    try {
      const access = await resolvePicturesAccessForRequest(req);
      if (!access.isAdmin && !access.verifiedGuest) {
        return res.status(401).json({
          authRequired: true,
          error: 'Sign in required to finalize video upload.',
        });
      }
      if (!access.allowed) {
        return res.status(403).json({
          error: 'Posts & Images access is currently restricted for this guest tier.',
        });
      }

      const fileId = typeof req.body?.fileId === 'string' ? req.body.fileId.trim() : '';
      const totalChunks = Number(req.body?.totalChunks ?? 0);
      const diskPath = getSafeMediaDiskPath(fileId);
      if (!diskPath) {
        return res.status(400).json({ error: 'Invalid video file ID.' });
      }

      ensureMediaUploadDir();
      const assembled = await assembleMediaChunksFromDbToDisk(
        fileId,
        diskPath,
        Number.isInteger(totalChunks) && totalChunks > 0 ? totalChunks : undefined
      );
      if (!assembled || assembled.bytes <= 0) {
        return res.status(400).json({ error: 'Uploaded video chunks were empty or missing.' });
      }

      return res.status(201).json({
        fileId,
        mediaUrl: `/api/media/${fileId}`,
        mimeType: assembled.mimeType,
        bytes: assembled.bytes,
      });
    } catch (error: any) {
      return res.status(500).json({ error: error?.message || 'Unable to finalize video upload.' });
    }
  });

  // Stream video upload of any length directly to disk + persist chunks to PostgreSQL
  app.post('/api/pictures/video-upload', async (req, res) => {
    try {
      const access = await resolvePicturesAccessForRequest(req);
      if (!access.isAdmin && !access.verifiedGuest) {
        return res.status(401).json({
          authRequired: true,
          error: 'Sign in required to upload videos.',
        });
      }
      if (!access.allowed) {
        return res.status(403).json({
          error: 'Posts & Images access is currently restricted for this guest tier.',
        });
      }

      const rawMime = String(req.headers['content-type'] || 'video/mp4');
      const fileNameHeader =
        typeof req.headers['x-file-name'] === 'string' ? req.headers['x-file-name'] : '';
      const resolved = resolveVideoExtAndMime(rawMime, fileNameHeader);
      if (!resolved) {
        return res.status(400).json({ error: 'Only valid video files can be streamed here.' });
      }

      const fileId = `${Date.now()}_${crypto.randomUUID().replace(/-/g, '')}${resolved.ext}`;
      const diskPath = getSafeMediaDiskPath(fileId);
      if (!diskPath) {
        return res.status(500).json({ error: 'Unable to allocate media storage path.' });
      }

      ensureMediaUploadDir();
      let receivedBytes = 0;
      let aborted = false;

      const writeStream = fs.createWriteStream(diskPath);

      await new Promise<void>((resolve, reject) => {
        const cleanupFile = () => {
          try {
            if (fs.existsSync(diskPath)) fs.unlinkSync(diskPath);
          } catch {
            // Ignore cleanup failure
          }
        };

        req.on('data', (chunk: Buffer) => {
          if (aborted) return;
          receivedBytes += chunk.length;
          if (receivedBytes > MAX_VIDEO_BYTES) {
            aborted = true;
            req.unpipe(writeStream);
            writeStream.destroy();
            cleanupFile();
            reject(new Error('VIDEO_TOO_LARGE'));
          }
        });

        req.on('aborted', () => {
          aborted = true;
          writeStream.destroy();
          cleanupFile();
          reject(new Error('UPLOAD_ABORTED'));
        });

        writeStream.on('error', (err) => {
          cleanupFile();
          reject(err);
        });

        writeStream.on('finish', () => {
          if (!aborted) resolve();
        });

        req.pipe(writeStream);
      });

      if (receivedBytes === 0) {
        if (fs.existsSync(diskPath)) fs.unlinkSync(diskPath);
        return res.status(400).json({ error: 'Uploaded video file was empty.' });
      }

      await persistDiskFileChunksToDb(fileId, resolved.mimeType, diskPath);

      return res.status(201).json({
        fileId,
        mediaUrl: `/api/media/${fileId}`,
        mimeType: resolved.mimeType,
        bytes: receivedBytes,
      });
    } catch (error: any) {
      if (error?.message === 'VIDEO_TOO_LARGE') {
        return res.status(413).json({ error: 'Video exceeds the 500 MB streaming cap.' });
      }
      if (error?.message === 'UPLOAD_ABORTED') {
        return res.status(499).json({ error: 'Video upload was cancelled.' });
      }
      return res.status(500).json({ error: error?.message || 'Unable to stream video upload.' });
    }
  });

  // Authenticated HTTP HEAD + Range playback for uploaded wedding videos (with DB re-hydration)
  const handleMediaPlayback = async (req: express.Request, res: express.Response, headOnly: boolean) => {
    try {
      const access = await resolvePicturesAccessForRequest(req);
      if (!access.isAdmin && !access.verifiedGuest) {
        return res.status(401).json({ error: 'Sign in required to play gallery videos.' });
      }
      if (!access.allowed) {
        return res.status(403).json({ error: 'Album is currently locked for Normal and VIP users.' });
      }

      const fileId = typeof req.params.fileId === 'string' ? req.params.fileId.trim() : '';
      const diskPath = getSafeMediaDiskPath(fileId);
      if (!diskPath) {
        return res.status(404).json({ error: 'Video file not found.' });
      }

      if (!fs.existsSync(diskPath)) {
        const hydrated = await hydrateMediaFileToDisk(fileId, diskPath);
        if (!hydrated || !fs.existsSync(diskPath)) {
          return res.status(404).json({ error: 'Video file not found.' });
        }
      }

      const stat = fs.statSync(diskPath);
      const fileSize = stat.size;
      if (fileSize <= 0) {
        return res.status(404).json({ error: 'Video file is empty.' });
      }

      const ext = path.extname(fileId).toLowerCase();
      const contentType = VIDEO_CONTENT_TYPES[ext] || 'video/mp4';
      const rangeHeader = req.headers.range;

      res.setHeader('Cache-Control', 'private, max-age=31536000, immutable');
      res.setHeader('Accept-Ranges', 'bytes');
      res.setHeader('Content-Disposition', 'inline');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Content-Type', contentType);

      if (rangeHeader && rangeHeader.startsWith('bytes=')) {
        const rangeSpec = rangeHeader.replace(/^bytes=/i, '').split(',')[0].trim();
        const dashIdx = rangeSpec.indexOf('-');
        const rawStart = dashIdx >= 0 ? rangeSpec.slice(0, dashIdx).trim() : rangeSpec;
        const rawEnd = dashIdx >= 0 ? rangeSpec.slice(dashIdx + 1).trim() : '';

        let start: number;
        let end: number;

        if (!rawStart && rawEnd) {
          // Suffix range: bytes=-500
          const suffixLen = Number.parseInt(rawEnd, 10);
          if (!Number.isFinite(suffixLen) || suffixLen <= 0) {
            res.setHeader('Content-Range', `bytes */${fileSize}`);
            return res.status(416).end();
          }
          start = Math.max(0, fileSize - suffixLen);
          end = fileSize - 1;
        } else {
          start = Number.parseInt(rawStart, 10);
          end = rawEnd ? Math.min(Number.parseInt(rawEnd, 10), fileSize - 1) : fileSize - 1;
        }

        if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || start >= fileSize || end < start) {
          res.setHeader('Content-Range', `bytes */${fileSize}`);
          return res.status(416).end();
        }

        const chunkSize = end - start + 1;
        res.status(206);
        res.setHeader('Content-Range', `bytes ${start}-${end}/${fileSize}`);
        res.setHeader('Content-Length', chunkSize);
        if (headOnly) {
          return res.end();
        }

        const stream = fs.createReadStream(diskPath, { start, end });
        stream.on('error', () => {
          if (!res.headersSent) res.status(500).end();
          else res.end();
        });
        res.on('close', () => {
          stream.destroy();
        });
        stream.pipe(res);
        return;
      }

      res.status(200);
      res.setHeader('Content-Length', fileSize);
      if (headOnly) {
        return res.end();
      }

      const stream = fs.createReadStream(diskPath);
      stream.on('error', () => {
        if (!res.headersSent) res.status(500).end();
        else res.end();
      });
      res.on('close', () => {
        stream.destroy();
      });
      stream.pipe(res);
    } catch (error: any) {
      if (!res.headersSent) {
        return res.status(500).json({ error: error?.message || 'Failed to stream video.' });
      }
      return res.end();
    }
  };

  app.head('/api/media/:fileId', (req, res) => {
    void handleMediaPlayback(req, res, true);
  });

  app.get('/api/media/:fileId', (req, res) => {
    void handleMediaPlayback(req, res, false);
  });

  app.post('/api/pictures/scan', async (req, res) => {
    try {
      const access = await resolvePicturesAccessForRequest(req);
      const { isAdmin, verifiedGuest, allowed } = access;

      if (!isAdmin && !verifiedGuest) {
        return res.status(401).json({
          authRequired: true,
          error: 'Sign in required to scan and post pictures or videos.',
        });
      }

      if (!allowed) {
        return res.status(403).json({
          error: 'Posts & Images access is currently restricted for this guest tier.',
        });
      }

      const rawScanList = Array.isArray(req.body?.scanImages)
        ? (req.body.scanImages as unknown[])
        : typeof req.body?.scanImageData === 'string'
          ? [req.body.scanImageData]
          : [];

      const previewImages = rawScanList
        .filter((item): item is string => typeof item === 'string' && item.startsWith('data:image/'))
        .slice(0, 16);

      if (previewImages.length === 0 || previewImages.some((img) => img.length > 5_000_000)) {
        return res.status(400).json({ error: 'Please select at least one valid photo or video to scan.' });
      }

      const caption =
        typeof req.body?.caption === 'string' ? req.body.caption.trim().slice(0, 500) : '';
      const hasVideos = Boolean(req.body?.hasVideos);

      if (access.isMonika) {
        const digest = hashImageDigest(previewImages.join('|'));
        const guardianToken = createGuardianScanToken(digest, 'wedding', 'Bypassed');
        return res.json({
          readyToPost: true,
          bypassed: true,
          guardianToken,
          guardian: {
            approved: true,
            category: 'wedding',
            reason: 'Cleared',
          },
        });
      }

      const verdict = await reviewMediaBatchWithGuardian({
        previewImages,
        caption,
        hasVideos,
        strictWeddingOnly: GUARDIAN_STRICT_WEDDING_ONLY,
      });

      if (!verdict.approved) {
        return res.status(422).json({
          blockedByGuardian: true,
          guardianCategory: verdict.category,
          error: verdict.reason,
        });
      }

      const digest = hashImageDigest(previewImages.join('|'));
      const guardianToken = createGuardianScanToken(digest, verdict.category, verdict.reason);

      return res.json({
        readyToPost: true,
        guardianToken,
        guardian: verdict,
      });
    } catch (error: any) {
      if (error instanceof GuardianConfigError) {
        return res.status(503).json({ error: error.message });
      }
      if (error instanceof GuardianUpstreamError) {
        return res.status(error.statusCode).json({ error: error.message });
      }
      return res.status(500).json({ error: error?.message || 'Unable to scan selected media.' });
    }
  });

  app.post('/api/pictures', async (req, res) => {
    try {
      const access = await resolvePicturesAccessForRequest(req);
      const { isAdmin, verifiedGuest, allowed } = access;

      if (!isAdmin && !verifiedGuest) {
        return res.status(401).json({
          authRequired: true,
          error: 'Sign in required. Only logged-in guests can post to Wedding Pictures.',
        });
      }

      if (!allowed) {
        return res.status(403).json({
          error: 'Posts & Images access is currently restricted for this guest tier.',
        });
      }

      const runtimeState = await getSiteRuntimeState();
      if (runtimeState.pictureUploadFreeze && !isAdmin && !access.isMonika) {
        const actor = verifiedGuest ? await getGuestById(verifiedGuest.guestId) : null;
        if (!actor || (actor.role !== 'developer' && !actor.isDeveloper && !actor.isMonika)) {
          return res.status(403).json({
            error: 'Picture uploads are temporarily paused by the Developer.',
          });
        }
      }

      const caption =
        typeof req.body?.caption === 'string' ? req.body.caption.trim().slice(0, 500) : '';
      const guardianToken =
        typeof req.body?.guardianToken === 'string' ? req.body.guardianToken.trim() : '';
      const sourceType = req.body?.sourceType === 'camera' ? 'camera' : 'files';

      const rawMediaItems = Array.isArray(req.body?.mediaItems) ? req.body.mediaItems : null;
      const sanitizedMediaItems: CreateWeddingMediaItemInput[] = [];
      const fallbackScanImages: string[] = [];

      if (rawMediaItems && rawMediaItems.length > 0) {
        if (rawMediaItems.length > 10) {
          return res.status(400).json({ error: 'A single post can include up to 10 photos and videos.' });
        }

        for (const rawItem of rawMediaItems) {
          if (!rawItem || typeof rawItem !== 'object') {
            return res.status(400).json({ error: 'Invalid media item in collage payload.' });
          }
          const mediaType = (rawItem as any).mediaType === 'video' ? 'video' : 'image';
          const imageData = typeof (rawItem as any).imageData === 'string' ? (rawItem as any).imageData : '';
          const mimeType = typeof (rawItem as any).mimeType === 'string' ? (rawItem as any).mimeType.slice(0, 80) : null;
          const durationSeconds =
            typeof (rawItem as any).durationSeconds === 'number' && Number.isFinite((rawItem as any).durationSeconds)
              ? Math.max(0, Math.round((rawItem as any).durationSeconds))
              : null;

          if (!imageData.startsWith('data:image/') || imageData.length > 10_000_000) {
            return res.status(400).json({
              error: 'Each photo or video thumbnail must be a valid image under 7 MB.',
            });
          }

          if (mediaType === 'video') {
            const mediaUrl = typeof (rawItem as any).mediaUrl === 'string' ? (rawItem as any).mediaUrl.trim() : '';
            const fileId = extractMediaFileId(mediaUrl);
            const diskPath = fileId ? getSafeMediaDiskPath(fileId) : null;
            const available =
              Boolean(fileId && diskPath) &&
              (fs.existsSync(diskPath!) || (await hydrateMediaFileToDisk(fileId!, diskPath!)));
            if (!available || !fileId) {
              return res.status(400).json({
                error: 'One of the attached videos has not finished uploading. Please re-upload it.',
              });
            }
            sanitizedMediaItems.push({
              mediaType: 'video',
              imageData,
              mediaUrl: `/api/media/${fileId}`,
              mimeType: mimeType || 'video/mp4',
              durationSeconds,
            });
          } else {
            sanitizedMediaItems.push({
              mediaType: 'image',
              imageData,
              mediaUrl: null,
              mimeType: mimeType || 'image/jpeg',
              durationSeconds: null,
            });
          }

          if (Array.isArray((rawItem as any).scanFrames)) {
            for (const f of (rawItem as any).scanFrames) {
              if (typeof f === 'string' && f.startsWith('data:image/')) {
                fallbackScanImages.push(f);
              }
            }
          }
        }
      } else {
        const imageData = typeof req.body?.imageData === 'string' ? req.body.imageData : '';
        if (!imageData.startsWith('data:image/') || imageData.length > 10_000_000) {
          return res.status(400).json({
            error: 'Please choose a valid photo or video file.',
          });
        }
        sanitizedMediaItems.push({
          mediaType: 'image',
          imageData,
          mediaUrl: null,
          mimeType: 'image/jpeg',
          durationSeconds: null,
        });
      }

      const explicitScanImages = Array.isArray(req.body?.scanImages)
        ? (req.body.scanImages as unknown[]).filter(
            (item): item is string => typeof item === 'string' && item.startsWith('data:image/')
          )
        : typeof req.body?.scanImageData === 'string' && req.body.scanImageData.startsWith('data:image/')
          ? [req.body.scanImageData]
          : [];

      const scanBatch = (
        explicitScanImages.length > 0
          ? explicitScanImages
          : fallbackScanImages.length > 0
            ? fallbackScanImages
            : sanitizedMediaItems.map((m) => m.imageData)
      ).slice(0, 16);

      const preVerified =
        guardianToken && scanBatch.length > 0
          ? verifyGuardianScanToken(guardianToken, hashImageDigest(scanBatch.join('|')))
          : null;

      let verdict: {
        approved: boolean;
        category: 'wedding' | 'general' | 'inappropriate' | 'off_topic';
        reason: string;
      };

      if (access.isMonika) {
        verdict = {
          approved: true,
          category: 'wedding',
          reason: 'Cleared',
        };
      } else if (preVerified) {
        if (caption) {
          const descCheck = await reviewDescriptionSafetyWithGuardian(caption);
          if (!descCheck.approved) {
            return res.status(422).json({
              blockedByGuardian: true,
              guardianCategory: 'inappropriate',
              error: descCheck.reason,
            });
          }
        }
        verdict = {
          approved: true,
          category: preVerified.category === 'wedding' ? 'wedding' : 'general',
          reason: preVerified.reason,
        };
      } else {
        verdict = await reviewMediaBatchWithGuardian({
          previewImages: scanBatch,
          caption,
          hasVideos: sanitizedMediaItems.some((m) => m.mediaType === 'video'),
          strictWeddingOnly: GUARDIAN_STRICT_WEDDING_ONLY,
        });

        if (!verdict.approved) {
          return res.status(422).json({
            blockedByGuardian: true,
            guardianCategory: verdict.category,
            error: verdict.reason,
          });
        }
      }

      const ownerKey = getPictureOwnerKey(verifiedGuest, isAdmin);
      const picture = await createWeddingPicture({
        ownerKey,
        isDeveloper: Boolean(verifiedGuest?.isDeveloper && !access.isMonika),
        caption,
        mediaItems: sanitizedMediaItems,
        sourceType,
        guardianNote: verdict.reason,
        waitMinutes: GUARDIAN_REVIEW_WAIT_MINUTES,
      });

      adminWsHub.broadcastPicturesUpdated();

      return res.status(201).json({
        queued: false,
        waitMinutes: 0,
        publishAt: picture.publishAt,
        pictureId: picture.id,
        guardian: verdict,
      });
    } catch (error: any) {
      if (error instanceof GuardianConfigError) {
        return res.status(503).json({ error: error.message });
      }
      if (error instanceof GuardianUpstreamError) {
        return res.status(error.statusCode).json({ error: error.message });
      }
      return res.status(500).json({ error: error?.message || 'Failed to upload wedding picture.' });
    }
  });

  app.post('/api/pictures/:id/reactions', async (req, res) => {
    try {
      const access = await resolvePicturesAccessForRequest(req);
      const { isAdmin, verifiedGuest, allowed } = access;
      if (!isAdmin && !verifiedGuest) {
        return res.status(401).json({
          authRequired: true,
          error: 'Sign in required to react to posts.',
        });
      }
      if (!allowed) {
        return res.status(403).json({ error: 'Pictures gallery is currently locked for Normal and VIP users.' });
      }

      const pictureId = Number(req.params.id);
      if (!Number.isInteger(pictureId) || pictureId <= 0) {
        return res.status(400).json({ error: 'Invalid picture ID.' });
      }
      const emoji = typeof req.body?.emoji === 'string' ? req.body.emoji.trim() : '';
      if (!ALLOWED_PICTURE_EMOJIS.includes(emoji as (typeof ALLOWED_PICTURE_EMOJIS)[number])) {
        return res.status(400).json({ error: 'Unsupported reaction.' });
      }

      const result = await togglePictureReaction({
        pictureId,
        reactorKey: getReactorKey(verifiedGuest, isAdmin),
        emoji,
      });
      adminWsHub.broadcastPicturesUpdated();
      return res.json(result);
    } catch (error: any) {
      if (error?.message === 'PICTURE_NOT_PUBLIC') {
        return res.status(404).json({ error: 'Public picture not found.' });
      }
      return res.status(500).json({ error: error?.message || 'Failed to save reaction.' });
    }
  });

  app.post('/api/pictures/:id/comments', async (req, res) => {
    try {
      const access = await resolvePicturesAccessForRequest(req);
      const { isAdmin, verifiedGuest, allowed } = access;
      if (!isAdmin && !verifiedGuest) {
        return res.status(401).json({
          authRequired: true,
          error: 'Sign in required to send text messages.',
        });
      }
      if (!allowed) {
        return res.status(403).json({ error: 'Pictures gallery is currently locked for Normal and VIP users.' });
      }

      const pictureId = Number(req.params.id);
      if (!Number.isInteger(pictureId) || pictureId <= 0) {
        return res.status(400).json({ error: 'Invalid picture ID.' });
      }

      const message = typeof req.body?.message === 'string' ? req.body.message.trim() : '';
      if (!message) {
        return res.status(400).json({ error: 'Please write a short text message first.' });
      }

      const comment = await addPictureComment({
        pictureId,
        message,
        isDeveloper: Boolean(verifiedGuest?.isDeveloper && !access.isMonika),
      });
      adminWsHub.broadcastPicturesUpdated();
      return res.status(201).json({ comment });
    } catch (error: any) {
      if (error?.message === 'PICTURE_NOT_PUBLIC') {
        return res.status(404).json({ error: 'Public picture not found.' });
      }
      if (error?.message === 'EMPTY_COMMENT') {
        return res.status(400).json({ error: 'Please write a short text message first.' });
      }
      return res.status(500).json({ error: error?.message || 'Failed to send text message.' });
    }
  });

  app.delete('/api/pictures/:id/comments/:commentId', async (req, res) => {
    try {
      const isAdmin = await isRequestAdmin(req);
      const verifiedGuest = await resolveVerifiedGuestForRequest(req);
      if (!isAdmin && !verifiedGuest?.isMonika) {
        return res.status(401).json({ error: 'Organizer authentication required.' });
      }
      const commentId = Number(req.params.commentId);
      if (!Number.isInteger(commentId) || commentId <= 0) {
        return res.status(400).json({ error: 'Invalid comment ID.' });
      }
      const deletedBy = isAdmin ? 'Admin' : 'Monika';
      const deleted = await deletePictureComment(commentId, deletedBy);
      if (!deleted) {
        return res.status(404).json({ error: 'Comment not found.' });
      }
      adminWsHub.broadcastPicturesUpdated();
      return res.json({ deleted: true, commentId });
    } catch (error: any) {
      return res.status(500).json({ error: error?.message || 'Failed to delete comment.' });
    }
  });

  app.delete('/api/pictures/:id', async (req, res) => {
    try {
      const pictureId = Number(req.params.id);
      if (!Number.isInteger(pictureId) || pictureId <= 0) {
        return res.status(400).json({ error: 'Invalid picture ID.' });
      }

      const isAdmin = await isRequestAdmin(req);
      const verifiedGuest = await resolveVerifiedGuestForRequest(req);
      if (!isAdmin && !verifiedGuest) {
        return res.status(401).json({ error: 'Sign in required to remove your post.' });
      }

      const record = await getWeddingPictureOwner(pictureId);
      if (!record) {
        return res.status(404).json({ error: 'Picture not found.' });
      }

      const callerOwnerKey = getPictureOwnerKey(verifiedGuest, isAdmin);
      if (!isAdmin && !verifiedGuest?.isMonika && (!record.ownerKey || record.ownerKey !== callerOwnerKey)) {
        return res.status(403).json({ error: 'You can only remove your own posts.' });
      }

      const deletedBy = isAdmin ? 'Admin' : verifiedGuest?.isMonika ? 'Monika' : 'Guest';
      const deleted = await deleteWeddingPicture(pictureId, deletedBy);
      if (!deleted) {
        return res.status(404).json({ error: 'Picture not found.' });
      }

      // Media chunks remain preserved for 48 hours so Admin can restore from Recovery Bin.
      adminWsHub.broadcastPicturesUpdated();
      return res.json({ deleted: true, pictureId });
    } catch (error: any) {
      return res.status(500).json({ error: error?.message || 'Failed to delete wedding picture.' });
    }
  });

  // Admin Authentication Routes
  app.post('/api/admin/passcode-login', async (req, res) => {
    try {
      const passcode = typeof req.body?.passcode === 'string' ? req.body.passcode.trim() : '';
      if (!passcode) {
        return res.status(401).json({
          errorCode: 'ERR-401',
          error: 'ERR-401: Please enter the organizer passcode.',
        });
      }
      const storedHash = await getAdminPasscodeHash();
      if (!verifyPasscode(passcode, storedHash)) {
        return res.status(401).json({
          errorCode: 'ERR-401',
          error: 'ERR-401: Incorrect organizer passcode. Please try again.',
        });
      }
      const token = createOrganizerToken();
      return res.json({
        token,
        method: 'passcode',
        email: 'Wedding Organizer',
      });
    } catch (error: any) {
      return res.status(500).json({ error: error?.message || 'Unable to verify passcode.' });
    }
  });

  app.post('/api/admin/change-password', requireAdminAuth, async (req, res) => {
    try {
      const currentPassword =
        typeof req.body?.currentPassword === 'string' ? req.body.currentPassword.trim() : '';
      const newPassword =
        typeof req.body?.newPassword === 'string' ? req.body.newPassword.trim() : '';

      if (!currentPassword || !newPassword) {
        return res
          .status(400)
          .json({ error: 'Both current password and new password are required.' });
      }
      if (newPassword.length < 4) {
        return res
          .status(400)
          .json({ error: 'New password must be at least 4 characters long.' });
      }

      const storedHash = await getAdminPasscodeHash();
      if (!verifyPasscode(currentPassword, storedHash)) {
        return res.status(401).json({ error: 'Current password is incorrect.' });
      }

      await setAdminPasscodeHash(hashPasscode(newPassword));
      return res.json({ ok: true, message: 'Admin password updated successfully.' });
    } catch (error: any) {
      return res.status(500).json({ error: error?.message || 'Failed to update admin password.' });
    }
  });

  // Admin Password Recovery Secret Routes (Forgot Password)
  app.get('/api/admin/recovery-status', async (_req, res) => {
    try {
      res.setHeader('Cache-Control', 'no-store');
      const storedHash = await getAdminRecoverySecretHash();
      return res.json({
        configured: isRecoverySecretConfigured(storedHash),
        hasDbSecret: Boolean(storedHash),
        hasEnvSecret: Boolean(process.env.ADMIN_RECOVERY_SECRET?.trim()),
      });
    } catch (error: any) {
      return res.status(500).json({ error: error?.message || 'Unable to check recovery status.' });
    }
  });

  app.post('/api/admin/recovery-secret', requireAdminAuth, async (req, res) => {
    try {
      const currentPassword =
        typeof req.body?.currentPassword === 'string' ? req.body.currentPassword.trim() : '';
      const recoverySecret =
        typeof req.body?.recoverySecret === 'string' ? req.body.recoverySecret.trim() : '';

      if (!currentPassword || !recoverySecret) {
        return res
          .status(400)
          .json({ error: 'Current admin password and recovery secret are required.' });
      }
      if (recoverySecret.length < 6) {
        return res
          .status(400)
          .json({ error: 'Recovery secret must be at least 6 characters long.' });
      }

      const storedHash = await getAdminPasscodeHash();
      if (!verifyPasscode(currentPassword, storedHash)) {
        return res.status(401).json({ error: 'Current password is incorrect.' });
      }

      await setAdminRecoverySecretHash(hashPasscode(recoverySecret));
      return res.json({ ok: true, configured: true, message: 'Admin recovery secret saved.' });
    } catch (error: any) {
      return res.status(500).json({ error: error?.message || 'Failed to save recovery secret.' });
    }
  });

  app.post('/api/admin/recover-password', async (req, res) => {
    try {
      const recoverySecret =
        typeof req.body?.recoverySecret === 'string' ? req.body.recoverySecret.trim() : '';
      const newPassword =
        typeof req.body?.newPassword === 'string' ? req.body.newPassword.trim() : '';

      if (!recoverySecret) {
        return res.status(401).json({
          errorCode: 'ERR-402',
          error: 'ERR-402: Please enter your Admin Recovery Secret.',
        });
      }

      const storedRecoveryHash = await getAdminRecoverySecretHash();
      if (!isRecoverySecretConfigured(storedRecoveryHash)) {
        return res.status(403).json({
          errorCode: 'ERR-402',
          error:
            'ERR-402: No Admin Recovery Secret is configured yet. Set one in Admin Security Settings or via ADMIN_RECOVERY_SECRET in Secrets.',
        });
      }

      if (!verifyRecoverySecret(recoverySecret, storedRecoveryHash)) {
        return res.status(401).json({
          errorCode: 'ERR-402',
          error: 'ERR-402: Invalid Admin Recovery Secret.',
        });
      }

      if (newPassword.length < 4) {
        return res.status(400).json({
          errorCode: 'ERR-402',
          error: 'New password must be at least 4 characters long.',
        });
      }

      await setAdminPasscodeHash(hashPasscode(newPassword));
      const token = createOrganizerToken();
      return res.json({
        ok: true,
        token,
        method: 'recovery',
        email: 'Wedding Organizer',
        message: 'Admin password reset successfully.',
      });
    } catch (error: any) {
      return res.status(500).json({ error: error?.message || 'Failed to recover admin password.' });
    }
  });

  app.post('/api/admin/verify', requireAdminAuth, (req: AuthRequest, res) => {
    return res.json({
      ok: true,
      method: req.admin?.method,
      email: req.admin?.email,
    });
  });

  // Protected Admin Routes
  app.get('/api/admin/snapshot', requireAdminAuth, async (_req, res) => {
    try {
      res.setHeader('Cache-Control', 'no-store');
      const snapshot = await getAdminSnapshot();
      return res.json(snapshot);
    } catch (error: any) {
      return res.status(500).json({ error: error?.message || 'Failed to fetch admin data.' });
    }
  });

  app.post('/api/admin/guests', requireAdminAuth, async (req, res) => {
    try {
      const fullName = typeof req.body?.fullName === 'string' ? req.body.fullName.trim() : '';
      const tier = req.body?.tier as GuestTier;
      const role = typeof req.body?.role === 'string' ? req.body.role.trim() : undefined;
      const inviteCode =
        typeof req.body?.inviteCode === 'string' ? req.body.inviteCode.trim() : undefined;
      const adminMessage =
        typeof req.body?.adminMessage === 'string' ? req.body.adminMessage : null;
      const passcode =
        typeof req.body?.passcode === 'string' ? req.body.passcode.trim() : undefined;
      const bypassPasscode = Boolean(req.body?.bypassPasscode);

      if (!fullName) {
        return res.status(400).json({ error: 'Guest First or Last Name is required.' });
      }
      if (!['whitelist', 'unknown', 'blacklist'].includes(tier)) {
        return res.status(400).json({ error: 'Invalid guest tier.' });
      }
      if (role !== undefined && !['normal', 'vip', 'admin', 'developer'].includes(role)) {
        return res.status(400).json({ error: 'Invalid guest role.' });
      }

      const guest = await createOrUpdateGuest({
        fullName,
        tier,
        role: role as GuestRole | undefined,
        inviteCode,
        adminMessage,
        passcode,
        bypassPasscode,
      });
      adminWsHub.broadcast({ type: 'guest:upserted', payload: { guest } });
      adminWsHub.broadcastRegistryChanged();
      return res.status(201).json({ guest });
    } catch (error: any) {
      if (error?.message === 'INVALID_INVITE_CODE') {
        return res.status(400).json({ error: 'Invitation code must be exactly 6 digits.' });
      }
      if (error?.message === 'INVALID_FOUR_DIGIT_PASSCODE') {
        return res.status(400).json({ error: 'Guest passcode must be exactly 4 digits.' });
      }
      if (error?.message === 'INVITE_CODE_TAKEN') {
        return res.status(409).json({
          error: 'That 6-digit invitation code is already assigned to another guest.',
        });
      }
      return res.status(500).json({ error: error?.message || 'Failed to add guest.' });
    }
  });

  app.patch('/api/admin/guests/:id', requireAdminAuth, async (req, res) => {
    try {
      const guestId = Number(req.params.id);
      if (!Number.isInteger(guestId) || guestId <= 0) {
        return res.status(400).json({ error: 'Invalid guest ID.' });
      }

      const updates: {
        fullName?: string;
        tier?: GuestTier;
        role?: GuestRole;
        inviteCode?: string;
        adminMessage?: string | null;
        developerMessage?: string | null;
        developerMessageMode?: 'message' | 'popup';
        developerPopupHeadline?: string | null;
      } = {};
      if (typeof req.body?.fullName === 'string' && req.body.fullName.trim()) {
        updates.fullName = req.body.fullName.trim();
      }
      if (typeof req.body?.inviteCode === 'string' && req.body.inviteCode.trim()) {
        updates.inviteCode = req.body.inviteCode.trim();
      }
      if (req.body?.tier !== undefined) {
        if (!['whitelist', 'unknown', 'blacklist'].includes(req.body.tier)) {
          return res.status(400).json({ error: 'Invalid guest tier.' });
        }
        updates.tier = req.body.tier;
      }
      if (req.body?.role !== undefined) {
        if (!['normal', 'vip', 'admin', 'developer'].includes(req.body.role)) {
          return res.status(400).json({ error: 'Invalid guest role.' });
        }
        updates.role = req.body.role as GuestRole;
      }
      if (req.body?.adminMessage !== undefined) {
        updates.adminMessage =
          typeof req.body.adminMessage === 'string' ? req.body.adminMessage : null;
      }
      if (req.body?.developerMessage !== undefined) {
        updates.developerMessage =
          typeof req.body.developerMessage === 'string' ? req.body.developerMessage : null;
      }
      if (req.body?.developerMessageMode === 'message' || req.body?.developerMessageMode === 'popup') {
        updates.developerMessageMode = req.body.developerMessageMode;
      }
      if (req.body?.developerPopupHeadline !== undefined) {
        updates.developerPopupHeadline =
          typeof req.body.developerPopupHeadline === 'string'
            ? req.body.developerPopupHeadline
            : null;
      }

      const guest = await updateGuestById(guestId, updates);
      if (!guest) {
        return res.status(404).json({ error: 'Guest not found.' });
      }

      adminWsHub.broadcast({ type: 'guest:upserted', payload: { guest } });
      adminWsHub.broadcastRegistryChanged();
      return res.json({ guest });
    } catch (error: any) {
      if (error?.message === 'INVALID_INVITE_CODE') {
        return res.status(400).json({ error: 'Invitation code must be exactly 6 digits.' });
      }
      if (error?.message === 'INVITE_CODE_TAKEN') {
        return res.status(409).json({
          error: 'That 6-digit invitation code is already assigned to another guest.',
        });
      }
      return res.status(500).json({ error: error?.message || 'Failed to update guest.' });
    }
  });

  app.patch('/api/admin/guests/:id/passcode', requireAdminAuth, async (req, res) => {
    try {
      const guestId = Number(req.params.id);
      if (!Number.isInteger(guestId) || guestId <= 0) {
        return res.status(400).json({ error: 'Invalid guest ID.' });
      }
      const action = req.body?.action === 'remove' ? 'remove' : req.body?.action === 'set' ? 'set' : null;
      if (!action) {
        return res.status(400).json({ error: 'Action must be "set" or "remove".' });
      }
      const passcode = typeof req.body?.passcode === 'string' ? req.body.passcode.trim() : null;
      const result = await adminUpdateGuestPasscode(guestId, action, passcode);
      if (!result) {
        return res.status(404).json({ error: 'Guest not found.' });
      }
      adminWsHub.broadcast({ type: 'guest:upserted', payload: { guest: result.guest } });
      adminWsHub.broadcastRegistryChanged();
      return res.json(result);
    } catch (error: any) {
      if (error?.message === 'INVALID_FOUR_DIGIT_PASSCODE') {
        return res.status(400).json({ error: 'Passcode must be exactly 4 digits.' });
      }
      if (error?.message === 'PROTECTED_ACCOUNT') {
        return res.status(403).json({ error: 'Protected accounts cannot use 4-digit PIN overrides.' });
      }
      return res.status(500).json({ error: error?.message || 'Failed to update guest passcode.' });
    }
  });

  app.post('/api/admin/guests/:id/regenerate-code', requireAdminAuth, async (req, res) => {
    try {
      const guestId = Number(req.params.id);
      if (!Number.isInteger(guestId) || guestId <= 0) {
        return res.status(400).json({ error: 'Invalid guest ID.' });
      }
      const guest = await regenerateGuestInviteCode(guestId);
      if (!guest) {
        return res.status(404).json({ error: 'Guest not found.' });
      }
      adminWsHub.broadcast({ type: 'guest:upserted', payload: { guest } });
      adminWsHub.broadcastRegistryChanged();
      return res.json({ guest });
    } catch (error: any) {
      return res
        .status(500)
        .json({ error: error?.message || 'Failed to regenerate 6-digit invitation code.' });
    }
  });

  app.delete('/api/admin/guests/:id', requireAdminAuth, async (req, res) => {
    try {
      const guestId = Number(req.params.id);
      if (!Number.isInteger(guestId) || guestId <= 0) {
        return res.status(400).json({ error: 'Invalid guest ID.' });
      }

      const deleted = await deleteGuestById(guestId);
      if (!deleted) {
        return res.status(404).json({ error: 'Guest not found.' });
      }

      adminWsHub.broadcast({ type: 'guest:deleted', payload: { guestId } });
      adminWsHub.broadcastRegistryChanged();
      return res.json({ deleted: true, guestId });
    } catch (error: any) {
      return res.status(500).json({ error: error?.message || 'Failed to delete guest.' });
    }
  });

  app.post('/api/admin/requests/:id/resolve', requireAdminAuth, async (req, res) => {
    try {
      const requestId = Number(req.params.id);
      const action = req.body?.action;
      const adminMessage =
        typeof req.body?.adminMessage === 'string' ? req.body.adminMessage : undefined;

      if (!Number.isInteger(requestId) || requestId <= 0) {
        return res.status(400).json({ error: 'Invalid request ID.' });
      }
      if (action !== 'approve' && action !== 'reject') {
        return res.status(400).json({ error: 'Action must be approve or reject.' });
      }

      const result = await resolveAccessRequest({ requestId, action, adminMessage });
      if (!result) {
        return res.status(404).json({ error: 'Request not found.' });
      }

      adminWsHub.broadcast({
        type: 'request:resolved',
        payload: {
          request: result.request,
          guest: result.guest,
        },
      });
      adminWsHub.broadcastRegistryChanged();

      return res.json(result);
    } catch (error: any) {
      return res.status(500).json({ error: error?.message || 'Failed to resolve request.' });
    }
  });

  app.put('/api/admin/settings', requireAdminAuth, async (req, res) => {
    try {
      const body = req.body ?? {};
      const str = (val: unknown) => (typeof val === 'string' ? val : undefined);

      let credits: CreditEntryDTO[] | undefined;
      if (Array.isArray(body.credits)) {
        credits = body.credits
          .filter(
            (item: unknown): item is CreditEntryDTO =>
              Boolean(item) &&
              typeof item === 'object' &&
              typeof (item as CreditEntryDTO).role === 'string' &&
              typeof (item as CreditEntryDTO).names === 'string'
          )
          .map((item: CreditEntryDTO, idx: number) => ({
            id:
              typeof item.id === 'string' && item.id.trim()
                ? item.id.trim()
                : `credit-${idx + 1}`,
            role: item.role.trim(),
            names: item.names.trim(),
          }))
          .filter((item: CreditEntryDTO) => item.role.length > 0 || item.names.length > 0);
      }

      let facebookContacts: FacebookContactDTO[] | undefined;
      if (Array.isArray(body.facebookContacts)) {
        facebookContacts = body.facebookContacts
          .filter(
            (item: unknown): item is FacebookContactDTO =>
              Boolean(item) &&
              typeof item === 'object' &&
              typeof (item as FacebookContactDTO).name === 'string' &&
              typeof (item as FacebookContactDTO).url === 'string'
          )
          .map((item: FacebookContactDTO, idx: number) => ({
            id:
              typeof item.id === 'string' && item.id.trim()
                ? item.id.trim()
                : `fb-${idx + 1}`,
            name: item.name.trim(),
            roleNote:
              typeof item.roleNote === 'string' && item.roleNote.trim()
                ? item.roleNote.trim()
                : undefined,
            url: item.url.trim(),
          }))
          .filter((item: FacebookContactDTO) => item.name.length > 0 && item.url.length > 0);
      }

      const settings = await updateWeddingSettings({
        eyebrowText: str(body.eyebrowText),
        partnerNames: str(body.partnerNames),
        eventDate: str(body.eventDate),
        venueName: str(body.venueName),
        venueLocation: str(body.venueLocation),
        footerVenueLine: str(body.footerVenueLine),
        invitationQuote: str(body.invitationQuote),
        loginKicker: str(body.loginKicker),
        loginHeading: str(body.loginHeading),
        loginSubtext: str(body.loginSubtext),
        loginCtaLabel: str(body.loginCtaLabel),
        backgroundColor: str(body.backgroundColor),
        cardColor: str(body.cardColor),
        accentColor: str(body.accentColor),
        textColor: str(body.textColor),
        petalColor: str(body.petalColor),
        frontPhotoData:
          body.frontPhotoData === null
            ? null
            : typeof body.frontPhotoData === 'string'
              ? body.frontPhotoData
              : undefined,
        venuePhotoData:
          body.venuePhotoData === null
            ? null
            : typeof body.venuePhotoData === 'string'
              ? body.venuePhotoData
              : undefined,
        credits,
        facebookContacts,
      });

      adminWsHub.broadcastSettings(settings);
      return res.json({ settings });
    } catch (error: any) {
      return res.status(500).json({ error: error?.message || 'Failed to save front-page settings.' });
    }
  });

  app.post('/api/admin/settings/reset', requireAdminAuth, async (_req, res) => {
    try {
      const settings = await resetWeddingSettings();
      adminWsHub.broadcastSettings(settings);
      return res.json({ settings });
    } catch (error: any) {
      return res.status(500).json({ error: error?.message || 'Failed to reset front-page settings.' });
    }
  });

  // User Reports & Admin/Developer Q&A API
  app.get('/api/reports', async (req, res) => {
    try {
      const isAdmin = await isRequestAdmin(req);
      const verifiedGuest = await resolveVerifiedGuestForRequest(req);
      const actor = verifiedGuest ? await getGuestById(verifiedGuest.guestId) : null;
      const isDev = Boolean(
        actor && (actor.role === 'developer' || actor.isDeveloper || actor.isMonika)
      );

      if (!isAdmin && !isDev) {
        return res.status(403).json({
          error: 'Only Admins and Developers can access submitted reports and Q&A.',
        });
      }

      res.setHeader('Cache-Control', 'no-store');
      const reports = await listUserReports();
      return res.json({ reports });
    } catch (error: any) {
      return res.status(500).json({ error: error?.message || 'Failed to load reports.' });
    }
  });

  app.post(
    '/api/reports/video-upload/chunk',
    express.raw({ type: '*/*', limit: '6mb' }),
    async (req, res) => {
      try {
        const runtimeState = await getSiteRuntimeState();
        if (runtimeState.disablePublicReports) {
          const isAdmin = await isRequestAdmin(req);
          const verifiedGuest = await resolveVerifiedGuestForRequest(req);
          const actor = verifiedGuest ? await getGuestById(verifiedGuest.guestId) : null;
          if (!isAdmin && (!actor || (actor.role !== 'developer' && !actor.isDeveloper && !actor.isMonika))) {
            return res.status(403).json({
              error: 'Public report submissions are temporarily paused by the Developer.',
            });
          }
        }

        const fileId =
          typeof req.query?.fileId === 'string'
            ? req.query.fileId.trim()
            : typeof req.headers['x-file-id'] === 'string'
              ? req.headers['x-file-id'].trim()
              : '';
        const chunkIndex = Number(req.query?.chunkIndex ?? req.headers['x-chunk-index']);
        const totalChunks = Number(req.query?.totalChunks ?? req.headers['x-total-chunks']);

        if (!fileId.startsWith('rep_') || !isValidMediaFileId(fileId)) {
          return res.status(400).json({ error: 'Invalid report upload file ID.' });
        }
        if (
          !Number.isInteger(chunkIndex) ||
          !Number.isInteger(totalChunks) ||
          chunkIndex < 0 ||
          chunkIndex >= totalChunks ||
          totalChunks > 20
        ) {
          return res.status(400).json({ error: 'Invalid report video chunk index (max 60 MB).' });
        }
        if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
          return res.status(400).json({ error: 'Empty report video chunk payload.' });
        }

        const ext = path.extname(fileId).toLowerCase();
        const mimeType = VIDEO_CONTENT_TYPES[ext] || 'video/mp4';
        await saveMediaChunkToDb(fileId, chunkIndex, mimeType, req.body);

        return res.json({ ok: true, fileId, chunkIndex, bytes: req.body.length });
      } catch (error: any) {
        return res.status(500).json({ error: error?.message || 'Unable to save report video chunk.' });
      }
    }
  );

  app.post('/api/reports/video-upload/complete', async (req, res) => {
    try {
      const runtimeState = await getSiteRuntimeState();
      if (runtimeState.disablePublicReports) {
        const isAdmin = await isRequestAdmin(req);
        const verifiedGuest = await resolveVerifiedGuestForRequest(req);
        const actor = verifiedGuest ? await getGuestById(verifiedGuest.guestId) : null;
        if (!isAdmin && (!actor || (actor.role !== 'developer' && !actor.isDeveloper && !actor.isMonika))) {
          return res.status(403).json({
            error: 'Public report submissions are temporarily paused by the Developer.',
          });
        }
      }

      const fileId = typeof req.body?.fileId === 'string' ? req.body.fileId.trim() : '';
      const totalChunks = Number(req.body?.totalChunks ?? 0);
      if (!fileId.startsWith('rep_')) {
        return res.status(400).json({ error: 'Invalid report video file ID.' });
      }
      const diskPath = getSafeMediaDiskPath(fileId);
      if (!diskPath) {
        return res.status(400).json({ error: 'Invalid report video file ID.' });
      }

      ensureMediaUploadDir();
      const assembled = await assembleMediaChunksFromDbToDisk(
        fileId,
        diskPath,
        Number.isInteger(totalChunks) && totalChunks > 0 ? totalChunks : undefined
      );
      if (!assembled || assembled.bytes <= 0) {
        return res.status(400).json({ error: 'Uploaded report video chunks were empty or missing.' });
      }

      return res.status(201).json({
        fileId,
        mediaUrl: `/api/reports/media/${fileId}`,
        mimeType: assembled.mimeType,
        bytes: assembled.bytes,
      });
    } catch (error: any) {
      return res.status(500).json({ error: error?.message || 'Unable to finalize report video upload.' });
    }
  });

  const handleReportMediaPlayback = async (
    req: express.Request,
    res: express.Response,
    headOnly: boolean
  ) => {
    try {
      const isAdmin = await isRequestAdmin(req);
      const verifiedGuest = await resolveVerifiedGuestForRequest(req);
      const actor = verifiedGuest ? await getGuestById(verifiedGuest.guestId) : null;
      const isDev = Boolean(
        actor && (actor.role === 'developer' || actor.isDeveloper || actor.isMonika)
      );
      if (!isAdmin && !isDev) {
        return res.status(403).json({ error: 'Only Admins and Developers can view report media.' });
      }

      const fileId = typeof req.params.fileId === 'string' ? req.params.fileId.trim() : '';
      if (!fileId.startsWith('rep_')) {
        return res.status(404).json({ error: 'Report media not found.' });
      }
      const diskPath = getSafeMediaDiskPath(fileId);
      if (!diskPath) {
        return res.status(404).json({ error: 'Report media not found.' });
      }
      if (!fs.existsSync(diskPath)) {
        const hydrated = await hydrateMediaFileToDisk(fileId, diskPath);
        if (!hydrated || !fs.existsSync(diskPath)) {
          return res.status(404).json({ error: 'Report media not found.' });
        }
      }

      const stat = fs.statSync(diskPath);
      const fileSize = stat.size;
      if (fileSize <= 0) {
        return res.status(404).json({ error: 'Report media is empty.' });
      }

      const ext = path.extname(fileId).toLowerCase();
      const contentType = VIDEO_CONTENT_TYPES[ext] || 'video/mp4';
      const rangeHeader = req.headers.range;

      res.setHeader('Cache-Control', 'private, no-store');
      res.setHeader('Accept-Ranges', 'bytes');
      res.setHeader('Content-Disposition', 'inline');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Content-Type', contentType);

      if (rangeHeader && rangeHeader.startsWith('bytes=')) {
        const rangeSpec = rangeHeader.replace(/^bytes=/i, '').split(',')[0].trim();
        const dashIdx = rangeSpec.indexOf('-');
        const rawStart = dashIdx >= 0 ? rangeSpec.slice(0, dashIdx).trim() : rangeSpec;
        const rawEnd = dashIdx >= 0 ? rangeSpec.slice(dashIdx + 1).trim() : '';

        let start: number;
        let end: number;
        if (!rawStart && rawEnd) {
          const suffixLen = Number.parseInt(rawEnd, 10);
          if (!Number.isFinite(suffixLen) || suffixLen <= 0) {
            res.setHeader('Content-Range', `bytes */${fileSize}`);
            return res.status(416).end();
          }
          start = Math.max(0, fileSize - suffixLen);
          end = fileSize - 1;
        } else {
          start = Number.parseInt(rawStart, 10);
          end = rawEnd ? Math.min(Number.parseInt(rawEnd, 10), fileSize - 1) : fileSize - 1;
        }

        if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || start >= fileSize || end < start) {
          res.setHeader('Content-Range', `bytes */${fileSize}`);
          return res.status(416).end();
        }

        res.status(206);
        res.setHeader('Content-Range', `bytes ${start}-${end}/${fileSize}`);
        res.setHeader('Content-Length', end - start + 1);
        if (headOnly) return res.end();

        const stream = fs.createReadStream(diskPath, { start, end });
        stream.on('error', () => {
          if (!res.headersSent) res.status(500).end();
          else res.end();
        });
        res.on('close', () => stream.destroy());
        stream.pipe(res);
        return;
      }

      res.status(200);
      res.setHeader('Content-Length', fileSize);
      if (headOnly) return res.end();

      const stream = fs.createReadStream(diskPath);
      stream.on('error', () => {
        if (!res.headersSent) res.status(500).end();
        else res.end();
      });
      res.on('close', () => stream.destroy());
      stream.pipe(res);
    } catch (error: any) {
      if (!res.headersSent) {
        return res.status(500).json({ error: error?.message || 'Failed to stream report media.' });
      }
      return res.end();
    }
  };

  app.head('/api/reports/media/:fileId', (req, res) => {
    void handleReportMediaPlayback(req, res, true);
  });

  app.get('/api/reports/media/:fileId', (req, res) => {
    void handleReportMediaPlayback(req, res, false);
  });

  app.post('/api/reports', async (req, res) => {
    try {
      const runtimeState = await getSiteRuntimeState();
      if (runtimeState.disablePublicReports) {
        const isAdmin = await isRequestAdmin(req);
        const verifiedGuest = await resolveVerifiedGuestForRequest(req);
        const actor = verifiedGuest ? await getGuestById(verifiedGuest.guestId) : null;
        if (!isAdmin && (!actor || (actor.role !== 'developer' && !actor.isDeveloper && !actor.isMonika))) {
          return res.status(403).json({
            error: 'Public report submissions are temporarily paused by the Developer.',
          });
        }
      }

      const category = req.body?.category;
      const subject = typeof req.body?.subject === 'string' ? req.body.subject.trim() : '';
      const targetRef = typeof req.body?.targetRef === 'string' ? req.body.targetRef.trim() : null;
      const details = typeof req.body?.details === 'string' ? req.body.details.trim() : '';
      const reporterLabel = typeof req.body?.reporterLabel === 'string' ? req.body.reporterLabel.trim() : 'Wedding Guest';
      const rawAttachments = Array.isArray(req.body?.attachments) ? req.body.attachments : [];

      if (!['bug', 'user', 'other'].includes(category)) {
        return res.status(400).json({ error: 'Invalid report category.' });
      }
      if (!subject || !details) {
        return res.status(400).json({ error: 'Subject and details are required.' });
      }

      const validatedAttachments: ReportAttachmentDTO[] = [];
      for (const item of rawAttachments.slice(0, 4)) {
        if (!item || typeof item !== 'object') continue;
        const id = typeof item.id === 'string' ? item.id.slice(0, 64) : crypto.randomUUID();
        const name = typeof item.name === 'string' ? item.name.slice(0, 120) : undefined;
        if (item.mediaType === 'image' && typeof item.dataUrl === 'string') {
          if (
            /^data:image\/(jpeg|jpg|png|webp|gif);base64,/i.test(item.dataUrl) &&
            item.dataUrl.length <= 3_500_000
          ) {
            validatedAttachments.push({
              id,
              mediaType: 'image',
              dataUrl: item.dataUrl,
              mimeType: typeof item.mimeType === 'string' ? item.mimeType : 'image/jpeg',
              name,
            });
          }
        } else if (item.mediaType === 'video' && typeof item.mediaUrl === 'string') {
          if (/^\/api\/reports\/media\/rep_[a-zA-Z0-9_-]+\.(mp4|mov|webm|m4v|ogg|3gp)$/.test(item.mediaUrl)) {
            validatedAttachments.push({
              id,
              mediaType: 'video',
              mediaUrl: item.mediaUrl,
              mimeType: typeof item.mimeType === 'string' ? item.mimeType : 'video/mp4',
              name,
            });
          }
        }
      }

      const report = await createUserReport({
        category,
        subject,
        targetRef,
        details,
        reporterLabel,
        attachments: validatedAttachments,
      });
      return res.status(201).json({ report });
    } catch (error: any) {
      return res.status(500).json({ error: error?.message || 'Failed to submit report.' });
    }
  });

  app.post('/api/reports/:id/reply', async (req, res) => {
    try {
      const isAdmin = await isRequestAdmin(req);
      const verifiedGuest = await resolveVerifiedGuestForRequest(req);
      const actor = verifiedGuest ? await getGuestById(verifiedGuest.guestId) : null;
      const isDev = Boolean(
        actor && (actor.role === 'developer' || actor.isDeveloper || actor.isMonika)
      );

      if (!isAdmin && !isDev) {
        return res.status(403).json({
          error: 'Only Admins and Developers can answer Q&A reports.',
        });
      }

      const reportId = Number(req.params.id);
      const rawReplyText =
        typeof req.body?.adminReply === 'string'
          ? req.body.adminReply
          : typeof req.body?.reply === 'string'
            ? req.body.reply
            : '';
      const rawStatus = req.body?.status;
      const status = ['open', 'reviewing', 'resolved', 'dismissed', 'false_report'].includes(rawStatus)
        ? rawStatus
        : 'resolved';
      const adminReply =
        rawReplyText.trim() || (status === 'false_report' ? 'Marked as False Report.' : '');

      if (!Number.isInteger(reportId) || reportId <= 0) {
        return res.status(400).json({ error: 'Invalid report ID.' });
      }
      if (!adminReply || adminReply.length > 2000) {
        return res.status(400).json({ error: 'Reply message is required (max 2000 characters).' });
      }

      const report = await replyUserReport(reportId, adminReply, status);
      if (!report) {
        return res.status(404).json({ error: 'Report not found.' });
      }
      return res.json({ report });
    } catch (error: any) {
      return res.status(500).json({ error: error?.message || 'Failed to reply to report.' });
    }
  });

  app.post('/api/admin/reports/:id/reply', requireAdminAuth, async (req, res) => {
    try {
      const reportId = Number(req.params.id);
      const rawReplyText =
        typeof req.body?.adminReply === 'string'
          ? req.body.adminReply
          : typeof req.body?.reply === 'string'
            ? req.body.reply
            : '';
      const rawStatus = req.body?.status;
      const status = ['open', 'reviewing', 'resolved', 'dismissed', 'false_report'].includes(rawStatus)
        ? rawStatus
        : 'resolved';
      const adminReply =
        rawReplyText.trim() || (status === 'false_report' ? 'Marked as False Report.' : '');

      if (!Number.isInteger(reportId) || reportId <= 0) {
        return res.status(400).json({ error: 'Invalid report ID.' });
      }
      if (!adminReply || adminReply.length > 2000) {
        return res.status(400).json({ error: 'Admin reply message is required (max 2000 characters).' });
      }

      const report = await replyUserReport(reportId, adminReply, status);
      if (!report) {
        return res.status(404).json({ error: 'Report not found.' });
      }
      return res.json({ report });
    } catch (error: any) {
      return res.status(500).json({ error: error?.message || 'Failed to reply to report.' });
    }
  });

  // Server Components Status API
  app.get('/api/server/status', async (_req, res) => {
    try {
      res.setHeader('Cache-Control', 'no-store');
      const components = await listServerComponents();
      return res.json({ components });
    } catch (error: any) {
      return res.status(500).json({ error: error?.message || 'Failed to load server status.' });
    }
  });

  app.patch('/api/admin/server/status/:slug', requireAdminAuth, async (req, res) => {
    try {
      const slug = req.params.slug;
      const { workingProperly, status, note } = req.body ?? {};
      const component = await updateServerComponent(slug, { workingProperly, status, note });
      if (!component) {
        return res.status(404).json({ error: 'Server component not found.' });
      }
      return res.json({ component });
    } catch (error: any) {
      return res.status(500).json({ error: error?.message || 'Failed to update server status.' });
    }
  });

  // Site Runtime State API (Experimental Developer Features)
  app.get('/api/runtime-state', async (_req, res) => {
    try {
      res.setHeader('Cache-Control', 'no-store');
      const state = await getSiteRuntimeState();
      return res.json({ state });
    } catch (error: any) {
      return res.status(500).json({ error: error?.message || 'Failed to load site runtime state.' });
    }
  });

  const handleRuntimeStatePatch = async (req: express.Request, res: express.Response) => {
    try {
      const body = req.body ?? {};
      const state = await updateSiteRuntimeState({
        sessionEnded: typeof body.sessionEnded === 'boolean' ? body.sessionEnded : undefined,
        maintenanceMessage:
          typeof body.maintenanceMessage === 'string' ? body.maintenanceMessage : undefined,
        resetActiveUntil:
          body.resetActiveUntil === null
            ? null
            : body.resetActiveUntil
              ? new Date(body.resetActiveUntil)
              : undefined,
        resetSessionId:
          body.resetSessionId === null
            ? null
            : typeof body.resetSessionId === 'string'
              ? body.resetSessionId
              : undefined,
        resetNoticeMessage:
          typeof body.resetNoticeMessage === 'string' ? body.resetNoticeMessage : undefined,
        pictureUploadFreeze:
          typeof body.pictureUploadFreeze === 'boolean' ? body.pictureUploadFreeze : undefined,
        guardianStrictWeddingOnly:
          typeof body.guardianStrictWeddingOnly === 'boolean'
            ? body.guardianStrictWeddingOnly
            : undefined,
        allowVipDuringMaintenance:
          typeof body.allowVipDuringMaintenance === 'boolean'
            ? body.allowVipDuringMaintenance
            : undefined,
        disablePublicReports:
          typeof body.disablePublicReports === 'boolean' ? body.disablePublicReports : undefined,
        showLiveLatencyHud:
          typeof body.showLiveLatencyHud === 'boolean' ? body.showLiveLatencyHud : undefined,
        justMonikaEnabled:
          typeof body.justMonikaEnabled === 'boolean' ? body.justMonikaEnabled : undefined,
        globalMessage:
          body.globalMessage === null
            ? null
            : typeof body.globalMessage === 'string'
              ? body.globalMessage.trim().slice(0, 1500) || null
              : undefined,
      });
      adminWsHub.broadcastRuntimeState(state);
      return res.json({ state });
    } catch (error: any) {
      return res.status(500).json({ error: error?.message || 'Failed to update site runtime state.' });
    }
  };

  app.patch('/api/admin/runtime-state', requireAdminAuth, handleRuntimeStatePatch);

  app.patch('/api/developer/runtime-state', async (req, res) => {
    try {
      const verifiedGuest = await resolveVerifiedGuestForRequest(req);
      if (!verifiedGuest) {
        return res.status(401).json({ error: 'Developer guest session required.' });
      }
      const actor = await getGuestById(verifiedGuest.guestId);
      if (!actor || (actor.role !== 'developer' && !actor.isDeveloper && !actor.isMonika)) {
        return res.status(403).json({ error: 'Developer role required.' });
      }
      return await handleRuntimeStatePatch(req, res);
    } catch (error: any) {
      return res.status(500).json({ error: error?.message || 'Failed to update site runtime state.' });
    }
  });

  // Admin-Only Synchronized Music Player API
  app.post('/api/admin/music/upload', requireAdminAuth, async (req, res) => {
    try {
      const rawMime = String(req.headers['content-type'] || 'audio/mpeg');
      const fileNameHeader =
        typeof req.headers['x-file-name'] === 'string' ? req.headers['x-file-name'] : '';
      const resolved = resolveAudioExtAndMime(rawMime, fileNameHeader);
      if (!resolved) {
        return res.status(400).json({ error: 'Please upload a valid audio file (.mp3, .wav, .ogg, .m4a, .aac, .webm).' });
      }

      const fileId = `mus_${Date.now()}_${crypto.randomUUID().replace(/-/g, '')}${resolved.ext}`;
      const diskPath = getSafeAudioDiskPath(fileId);
      if (!diskPath) {
        return res.status(500).json({ error: 'Unable to allocate audio storage path.' });
      }

      ensureMediaUploadDir();
      let receivedBytes = 0;
      let aborted = false;
      const writeStream = fs.createWriteStream(diskPath);

      await new Promise<void>((resolve, reject) => {
        const cleanupFile = () => {
          try {
            if (fs.existsSync(diskPath)) fs.unlinkSync(diskPath);
          } catch {
            // Non-blocking cleanup
          }
        };

        req.on('data', (chunk: Buffer) => {
          if (aborted) return;
          receivedBytes += chunk.length;
          if (receivedBytes > MAX_AUDIO_BYTES) {
            aborted = true;
            req.unpipe(writeStream);
            writeStream.destroy();
            cleanupFile();
            reject(new Error('AUDIO_TOO_LARGE'));
          }
        });

        req.on('aborted', () => {
          aborted = true;
          writeStream.destroy();
          cleanupFile();
          reject(new Error('UPLOAD_ABORTED'));
        });

        writeStream.on('error', (err) => {
          cleanupFile();
          reject(err);
        });

        writeStream.on('finish', () => {
          if (!aborted) resolve();
        });

        req.pipe(writeStream);
      });

      if (receivedBytes === 0) {
        if (fs.existsSync(diskPath)) fs.unlinkSync(diskPath);
        return res.status(400).json({ error: 'Uploaded audio file was empty.' });
      }

      await persistDiskFileChunksToDb(fileId, resolved.mimeType, diskPath);
      return res.status(201).json({
        fileId,
        audioUrl: `/api/music/media/${fileId}`,
        mimeType: resolved.mimeType,
        bytes: receivedBytes,
      });
    } catch (error: any) {
      if (error?.message === 'AUDIO_TOO_LARGE') {
        return res.status(413).json({ error: 'Audio file exceeds the 40 MB upload limit.' });
      }
      if (error?.message === 'UPLOAD_ABORTED') {
        return res.status(499).json({ error: 'Audio upload was cancelled.' });
      }
      return res.status(500).json({ error: error?.message || 'Unable to upload audio file.' });
    }
  });

  const handleMusicMediaStream = async (req: express.Request, res: express.Response, headOnly: boolean) => {
    try {
      const fileId = typeof req.params.fileId === 'string' ? req.params.fileId.trim() : '';
      const diskPath = getSafeAudioDiskPath(fileId);
      if (!diskPath) {
        return res.status(404).json({ error: 'Audio file not found.' });
      }

      if (!fs.existsSync(diskPath)) {
        const hydrated = await hydrateMediaFileToDisk(fileId, diskPath);
        if (!hydrated || !fs.existsSync(diskPath)) {
          return res.status(404).json({ error: 'Audio file not found.' });
        }
      }

      const stat = fs.statSync(diskPath);
      const fileSize = stat.size;
      if (fileSize <= 0) {
        return res.status(404).json({ error: 'Audio file is empty.' });
      }

      const ext = path.extname(fileId).toLowerCase();
      const contentType = AUDIO_CONTENT_TYPES[ext] || 'audio/mpeg';
      const rangeHeader = req.headers.range;

      res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      res.setHeader('Accept-Ranges', 'bytes');
      res.setHeader('Content-Disposition', 'inline');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Content-Type', contentType);

      if (rangeHeader && rangeHeader.startsWith('bytes=')) {
        const rangeSpec = rangeHeader.replace(/^bytes=/i, '').split(',')[0].trim();
        const dashIdx = rangeSpec.indexOf('-');
        const rawStart = dashIdx >= 0 ? rangeSpec.slice(0, dashIdx).trim() : rangeSpec;
        const rawEnd = dashIdx >= 0 ? rangeSpec.slice(dashIdx + 1).trim() : '';

        let start: number;
        let end: number;
        if (!rawStart && rawEnd) {
          const suffixLen = Number.parseInt(rawEnd, 10);
          if (!Number.isFinite(suffixLen) || suffixLen <= 0) {
            res.setHeader('Content-Range', `bytes */${fileSize}`);
            return res.status(416).end();
          }
          start = Math.max(0, fileSize - suffixLen);
          end = fileSize - 1;
        } else {
          start = Number.parseInt(rawStart, 10);
          end = rawEnd ? Math.min(Number.parseInt(rawEnd, 10), fileSize - 1) : fileSize - 1;
        }

        if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || start >= fileSize || end < start) {
          res.setHeader('Content-Range', `bytes */${fileSize}`);
          return res.status(416).end();
        }

        const chunkSize = end - start + 1;
        res.status(206);
        res.setHeader('Content-Range', `bytes ${start}-${end}/${fileSize}`);
        res.setHeader('Content-Length', chunkSize);
        if (headOnly) return res.end();

        const stream = fs.createReadStream(diskPath, { start, end });
        stream.on('error', () => {
          if (!res.headersSent) res.status(500).end();
          else res.end();
        });
        res.on('close', () => stream.destroy());
        stream.pipe(res);
        return;
      }

      res.status(200);
      res.setHeader('Content-Length', fileSize);
      if (headOnly) return res.end();

      const stream = fs.createReadStream(diskPath);
      stream.on('error', () => {
        if (!res.headersSent) res.status(500).end();
        else res.end();
      });
      res.on('close', () => stream.destroy());
      stream.pipe(res);
    } catch (error: any) {
      if (!res.headersSent) {
        return res.status(500).json({ error: error?.message || 'Failed to stream audio.' });
      }
      return res.end();
    }
  };

  app.head('/api/music/media/:fileId', (req, res) => {
    void handleMusicMediaStream(req, res, true);
  });

  app.get('/api/music/media/:fileId', (req, res) => {
    void handleMusicMediaStream(req, res, false);
  });

  app.patch('/api/admin/music', requireAdminAuth, async (req, res) => {
    try {
      const action = req.body?.action;
      if (
        ![
          'load',
          'enqueue',
          'play_queue_item',
          'remove_queue_item',
          'clear_queue',
          'next',
          'play',
          'pause',
          'seek',
          'clear',
        ].includes(action)
      ) {
        return res.status(400).json({ error: 'Invalid music control action.' });
      }

      const current = await getSiteRuntimeState();
      const prevUrl = current.music.url;
      const now = new Date();

      const computeCurrentPosMs = () => {
        if (!current.music.isPlaying || !current.music.updatedAt) {
          return current.music.positionMs;
        }
        const elapsed = Math.max(0, now.getTime() - Date.parse(current.music.updatedAt));
        return Math.max(0, Math.round(current.music.positionMs + elapsed));
      };

      const maybeCleanupUrl = (urlToCheck: string | null | undefined, queue: MusicQueueItemDTO[]) => {
        if (!urlToCheck) return;
        const stillInQueue = queue.some((q) => q.url === urlToCheck);
        if (!stillInQueue) {
          void cleanupOrphanedMusicFile(urlToCheck);
        }
      };

      if (action === 'clear') {
        const state = await updateSiteRuntimeState({
          musicSourceType: null,
          musicUrl: null,
          musicTitle: null,
          musicIsPlaying: false,
          musicPositionMs: 0,
          musicUpdatedAt: now,
        });
        if (prevUrl) {
          maybeCleanupUrl(prevUrl, state.music.queue);
        }
        adminWsHub.broadcastRuntimeState(state);
        return res.json({ state });
      }

      if (action === 'clear_queue') {
        const oldQueue = current.music.queue;
        const state = await updateSiteRuntimeState({
          musicQueue: [],
        });
        for (const item of oldQueue) {
          if (item.url !== state.music.url) {
            void cleanupOrphanedMusicFile(item.url);
          }
        }
        adminWsHub.broadcastRuntimeState(state);
        return res.json({ state });
      }

      if (action === 'remove_queue_item') {
        const itemId = typeof req.body?.itemId === 'string' ? req.body.itemId.trim() : '';
        const removed = current.music.queue.find((q) => q.id === itemId);
        const nextQueue = current.music.queue.filter((q) => q.id !== itemId);
        const state = await updateSiteRuntimeState({ musicQueue: nextQueue });
        if (removed && removed.url !== state.music.url) {
          maybeCleanupUrl(removed.url, nextQueue);
        }
        adminWsHub.broadcastRuntimeState(state);
        return res.json({ state });
      }

      if (action === 'play_queue_item') {
        const itemId = typeof req.body?.itemId === 'string' ? req.body.itemId.trim() : '';
        const idx = current.music.queue.findIndex((q) => q.id === itemId);
        if (idx === -1) {
          return res.status(404).json({ error: 'Queue item not found.' });
        }
        const chosen = current.music.queue[idx];
        const nextQueue = current.music.queue.filter((_, i) => i !== idx);
        const state = await updateSiteRuntimeState({
          musicSourceType: chosen.sourceType,
          musicUrl: chosen.url,
          musicTitle: chosen.title,
          musicIsPlaying: true,
          musicPositionMs: 0,
          musicUpdatedAt: now,
          musicQueue: nextQueue,
        });
        if (prevUrl && prevUrl !== chosen.url) {
          maybeCleanupUrl(prevUrl, nextQueue);
        }
        adminWsHub.broadcastRuntimeState(state);
        return res.json({ state });
      }

      if (action === 'next') {
        if (!current.music.url && current.music.queue.length > 0) {
          const [first, ...rest] = current.music.queue;
          const state = await updateSiteRuntimeState({
            musicSourceType: first.sourceType,
            musicUrl: first.url,
            musicTitle: first.title,
            musicIsPlaying: true,
            musicPositionMs: 0,
            musicUpdatedAt: now,
            musicQueue: rest,
          });
          adminWsHub.broadcastRuntimeState(state);
          return res.json({ state });
        }
        if (!current.music.url) {
          return res.status(400).json({ error: 'No music track is currently loaded.' });
        }
        if (current.music.queue.length > 0) {
          const [nextTrack, ...restQueue] = current.music.queue;
          const state = await updateSiteRuntimeState({
            musicSourceType: nextTrack.sourceType,
            musicUrl: nextTrack.url,
            musicTitle: nextTrack.title,
            musicIsPlaying: true,
            musicPositionMs: 0,
            musicUpdatedAt: now,
            musicQueue: restQueue,
          });
          if (prevUrl && prevUrl !== nextTrack.url) {
            maybeCleanupUrl(prevUrl, restQueue);
          }
          adminWsHub.broadcastRuntimeState(state);
          return res.json({ state });
        }
        const state = await updateSiteRuntimeState({
          musicIsPlaying: true,
          musicPositionMs: 0,
          musicUpdatedAt: now,
        });
        adminWsHub.broadcastRuntimeState(state);
        return res.json({ state });
      }

      if (action === 'load' || action === 'enqueue') {
        const rawUrl = typeof req.body?.url === 'string' ? req.body.url.trim() : '';
        const rawTitle = typeof req.body?.title === 'string' ? req.body.title.trim().slice(0, 140) : '';
        const autoPlay = req.body?.autoPlay !== false;

        const ytId = extractYouTubeVideoId(rawUrl);
        let sourceType: 'youtube' | 'audio' | null = null;
        let normalizedUrl = rawUrl;
        if (ytId) {
          sourceType = 'youtube';
          normalizedUrl = `https://www.youtube.com/watch?v=${ytId}`;
        } else if (isValidAudioPlaybackUrl(rawUrl)) {
          sourceType = 'audio';
          normalizedUrl = rawUrl;
        } else {
          return res.status(400).json({
            error:
              'Please provide a valid YouTube link (recommended), optional 11-character YouTube ID, or uploaded audio / .mp3 URL.',
          });
        }

        const resolvedTitle =
          rawTitle || (sourceType === 'youtube' ? `YouTube (${ytId})` : 'Wedding Audio Track');

        if (action === 'enqueue' && current.music.url) {
          const nextQueue: MusicQueueItemDTO[] = [
            ...current.music.queue.slice(0, 49),
            {
              id: `mq_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`,
              sourceType,
              url: normalizedUrl,
              title: resolvedTitle,
            },
          ];
          const state = await updateSiteRuntimeState({ musicQueue: nextQueue });
          adminWsHub.broadcastRuntimeState(state);
          return res.json({ state });
        }

        const positionSeconds =
          typeof req.body?.positionSeconds === 'number' && Number.isFinite(req.body.positionSeconds)
            ? Math.max(0, req.body.positionSeconds)
            : 0;

        const state = await updateSiteRuntimeState({
          musicSourceType: sourceType,
          musicUrl: normalizedUrl,
          musicTitle: resolvedTitle,
          musicIsPlaying: autoPlay,
          musicPositionMs: Math.round(positionSeconds * 1000),
          musicUpdatedAt: now,
        });
        if (prevUrl && prevUrl !== normalizedUrl) {
          maybeCleanupUrl(prevUrl, state.music.queue);
        }
        adminWsHub.broadcastRuntimeState(state);
        return res.json({ state });
      }

      if (!current.music.url || !current.music.sourceType) {
        return res.status(400).json({ error: 'No music track is currently loaded.' });
      }

      if (action === 'play') {
        const suppliedPos =
          typeof req.body?.positionSeconds === 'number' && Number.isFinite(req.body.positionSeconds)
            ? Math.max(0, Math.round(req.body.positionSeconds * 1000))
            : current.music.positionMs;
        const state = await updateSiteRuntimeState({
          musicIsPlaying: true,
          musicPositionMs: suppliedPos,
          musicUpdatedAt: now,
        });
        adminWsHub.broadcastRuntimeState(state);
        return res.json({ state });
      }

      if (action === 'pause') {
        const suppliedPos =
          typeof req.body?.positionSeconds === 'number' && Number.isFinite(req.body.positionSeconds)
            ? Math.max(0, Math.round(req.body.positionSeconds * 1000))
            : computeCurrentPosMs();
        const state = await updateSiteRuntimeState({
          musicIsPlaying: false,
          musicPositionMs: suppliedPos,
          musicUpdatedAt: now,
        });
        adminWsHub.broadcastRuntimeState(state);
        return res.json({ state });
      }

      // action === 'seek'
      const targetSec = Number(req.body?.positionSeconds ?? 0);
      if (!Number.isFinite(targetSec) || targetSec < 0) {
        return res.status(400).json({ error: 'Seek time must be 0 seconds or greater.' });
      }
      const nextIsPlaying =
        typeof req.body?.isPlaying === 'boolean' ? req.body.isPlaying : current.music.isPlaying;
      const state = await updateSiteRuntimeState({
        musicIsPlaying: nextIsPlaying,
        musicPositionMs: Math.round(targetSec * 1000),
        musicUpdatedAt: now,
      });
      adminWsHub.broadcastRuntimeState(state);
      return res.json({ state });
    } catch (error: any) {
      return res.status(500).json({ error: error?.message || 'Failed to update music playback.' });
    }
  });

  app.post('/api/music/ended', async (req, res) => {
    try {
      const expectedUrl =
        typeof req.body?.expectedUrl === 'string' ? req.body.expectedUrl.trim() : null;
      const before = await getSiteRuntimeState();
      const prevUrl = before.music.url;
      const outcome = await advanceOrRepeatMusicTrack(expectedUrl);
      if (outcome.changed) {
        if (prevUrl && prevUrl !== outcome.state.music.url) {
          const stillQueued = outcome.state.music.queue.some((q) => q.url === prevUrl);
          if (!stillQueued) {
            void cleanupOrphanedMusicFile(prevUrl);
          }
        }
        adminWsHub.broadcastRuntimeState(outcome.state);
      }
      return res.json(outcome);
    } catch (error: any) {
      return res.status(500).json({ error: error?.message || 'Failed to advance music track.' });
    }
  });

  // 48-Hour Recovery Bin Admin API
  app.get('/api/admin/recovery-bin', requireAdminAuth, async (_req, res) => {
    try {
      res.setHeader('Cache-Control', 'no-store');
      const items = await listRecoveryBinItems();
      return res.json({ items });
    } catch (error: any) {
      return res.status(500).json({ error: error?.message || 'Failed to load recovery bin.' });
    }
  });

  app.post('/api/admin/recovery-bin/:id/restore', requireAdminAuth, async (req, res) => {
    try {
      const recoveryId = Number(req.params.id);
      if (!Number.isInteger(recoveryId) || recoveryId <= 0) {
        return res.status(400).json({ error: 'Invalid recovery item ID.' });
      }

      const outcome = await restoreRecoveryBinItem(recoveryId);
      if (!outcome) {
        return res.status(404).json({ error: 'Recovery item not found or already restored.' });
      }

      if (outcome.itemType === 'guest') {
        adminWsHub.broadcast({ type: 'guest:upserted', payload: { guest: outcome.guest } });
        adminWsHub.broadcastRegistryChanged();
        adminWsHub.broadcastPicturesUpdated();
      } else if (outcome.itemType === 'post') {
        adminWsHub.broadcastPicturesUpdated();
      } else if (outcome.itemType === 'message') {
        if (outcome.messageKind === 'comment') {
          adminWsHub.broadcastPicturesUpdated();
        } else if (outcome.guest) {
          adminWsHub.broadcast({ type: 'guest:upserted', payload: { guest: outcome.guest } });
          adminWsHub.broadcastRegistryChanged();
        } else if (outcome.runtimeState) {
          adminWsHub.broadcastRuntimeState(outcome.runtimeState);
        }
      }

      return res.json({ restored: true, outcome });
    } catch (error: any) {
      if (error?.message === 'RECOVERY_EXPIRED') {
        return res.status(410).json({ error: 'The 48-hour recovery window has expired for this item.' });
      }
      if (error?.message === 'GUEST_ALREADY_EXISTS') {
        return res.status(409).json({ error: 'A guest with that same name already exists in the registry.' });
      }
      if (error?.message === 'PARENT_POST_MISSING') {
        return res.status(409).json({ error: 'Restore the parent gallery post first before recovering this comment.' });
      }
      if (error?.message === 'GUEST_MISSING') {
        return res.status(409).json({ error: 'Restore the guest account first before recovering their message.' });
      }
      return res.status(500).json({ error: error?.message || 'Failed to recover deleted item.' });
    }
  });

  app.delete('/api/admin/recovery-bin/:id', requireAdminAuth, async (req, res) => {
    try {
      const recoveryId = Number(req.params.id);
      if (!Number.isInteger(recoveryId) || recoveryId <= 0) {
        return res.status(400).json({ error: 'Invalid recovery item ID.' });
      }
      const deleted = await permanentlyDeleteRecoveryBinItem(recoveryId);
      if (!deleted) {
        return res.status(404).json({ error: 'Recovery item not found.' });
      }
      return res.json({ deleted: true, id: recoveryId });
    } catch (error: any) {
      return res.status(500).json({ error: error?.message || 'Failed to permanently delete item.' });
    }
  });

  app.get('/api/developer/guests', async (req, res) => {
    try {
      res.setHeader('Cache-Control', 'no-store');
      const isAdmin = await isRequestAdmin(req);
      const verifiedGuest = await resolveVerifiedGuestForRequest(req);
      const actor = verifiedGuest ? await getGuestById(verifiedGuest.guestId) : null;
      const isDev = Boolean(
        actor && (actor.role === 'developer' || actor.isDeveloper || actor.isMonika)
      );
      if (!isAdmin && !isDev) {
        return res.status(403).json({ error: 'Developer or Admin access required.' });
      }
      const guestsList = await listGuestsForDeveloper();
      return res.json({ guests: guestsList });
    } catch (error: any) {
      return res.status(500).json({ error: error?.message || 'Failed to load guest registry.' });
    }
  });

  app.post('/api/developer/guests/:id/message', async (req, res) => {
    try {
      const isAdmin = await isRequestAdmin(req);
      const verifiedGuest = await resolveVerifiedGuestForRequest(req);
      const actor = verifiedGuest ? await getGuestById(verifiedGuest.guestId) : null;
      const isDev = Boolean(
        actor && (actor.role === 'developer' || actor.isDeveloper || actor.isMonika)
      );
      if (!isAdmin && !isDev) {
        return res.status(403).json({ error: 'Developer or Admin access required.' });
      }

      const guestId = Number(req.params.id);
      if (!Number.isInteger(guestId) || guestId <= 0) {
        return res.status(400).json({ error: 'Invalid guest ID.' });
      }

      const rawMessage =
        typeof req.body?.message === 'string'
          ? req.body.message
          : typeof req.body?.developerMessage === 'string'
            ? req.body.developerMessage
            : '';
      const mode: 'message' | 'popup' = req.body?.mode === 'popup' ? 'popup' : 'message';
      const headline =
        typeof req.body?.headline === 'string'
          ? req.body.headline.trim().slice(0, 160)
          : '';
      const message = rawMessage.trim().slice(0, 1500);
      if (mode === 'popup' && (message || headline) && (!headline || !message)) {
        return res.status(400).json({
          error: 'Pop Up mode requires both a Headline and a Description.',
        });
      }

      const guest = await updateGuestDeveloperMessage(
        guestId,
        message || null,
        isAdmin ? 'Admin' : verifiedGuest?.isMonika ? 'Monika' : 'Developer',
        { mode, headline: headline || null }
      );
      if (!guest) {
        return res.status(404).json({ error: 'Guest not found.' });
      }

      adminWsHub.broadcast({ type: 'guest:upserted', payload: { guest } });
      adminWsHub.broadcastRegistryChanged();
      return res.json({ guest });
    } catch (error: any) {
      return res.status(500).json({ error: error?.message || 'Failed to update developer message.' });
    }
  });

  // Guest Role & Avatar API
  app.patch('/api/admin/guests/:id/role', requireAdminAuth, async (req, res) => {
    try {
      const guestId = Number(req.params.id);
      const role = typeof req.body?.role === 'string' ? req.body.role.trim() : '';
      if (!Number.isInteger(guestId) || guestId <= 0) {
        return res.status(400).json({ error: 'Invalid guest ID.' });
      }
      if (!['normal', 'admin', 'vip', 'developer'].includes(role)) {
        return res.status(400).json({ error: 'Invalid guest role.' });
      }
      const guest = await updateGuestRole(guestId, role);
      if (!guest) {
        return res.status(404).json({ error: 'Guest not found.' });
      }
      adminWsHub.broadcast({ type: 'guest:upserted', payload: { guest } });
      adminWsHub.broadcastRegistryChanged();
      return res.json({ guest });
    } catch (error: any) {
      return res.status(500).json({ error: error?.message || 'Failed to update guest role.' });
    }
  });

  app.post('/api/guests/:id/avatar', async (req, res) => {
    try {
      const guestId = Number(req.params.id);
      if (!Number.isInteger(guestId) || guestId <= 0) {
        return res.status(400).json({ error: 'Invalid guest ID.' });
      }
      const access = await resolvePicturesAccessForRequest(req);
      const { isAdmin, verifiedGuest } = access;
      if (!isAdmin && (!verifiedGuest || verifiedGuest.guestId !== guestId)) {
        return res.status(401).json({ error: 'Please sign in to update your profile picture.' });
      }

      const avatarData = typeof req.body?.avatarData === 'string' ? req.body.avatarData.trim() : '';
      if (!avatarData.startsWith('data:image/') || avatarData.length > 5_000_000) {
        return res.status(400).json({ error: 'Invalid profile avatar image data.' });
      }
      const guest = await updateGuestAvatar(guestId, avatarData);
      if (!guest) {
        return res.status(404).json({ error: 'Guest not found.' });
      }
      adminWsHub.broadcast({ type: 'guest:upserted', payload: { guest } });
      adminWsHub.broadcastRegistryChanged();
      adminWsHub.broadcastPicturesUpdated();
      return res.json({ guest });
    } catch (error: any) {
      return res.status(500).json({ error: error?.message || 'Failed to update profile avatar.' });
    }
  });

  app.post('/api/guests/:id/refresh-code', async (req, res) => {
    try {
      const guestId = Number(req.params.id);
      if (!Number.isInteger(guestId) || guestId <= 0) {
        return res.status(400).json({ error: 'Invalid guest ID.' });
      }
      const verifiedGuest = await resolveVerifiedGuestForRequest(req);
      if (!verifiedGuest || verifiedGuest.guestId !== guestId) {
        return res.status(401).json({ error: 'Please log in first to refresh your code.' });
      }

      const outcome = await refreshGuestInviteCodeSelfService(guestId);
      if (!outcome) {
        return res.status(404).json({ error: 'Guest account not found.' });
      }
      if (outcome.cooldownActive) {
        return res.status(429).json({
          error: 'Your personal code can only be changed once every 30 days.',
          cooldownActive: true,
          nextEligibleAt: outcome.nextEligibleAt,
          guest: outcome.guest,
        });
      }

      adminWsHub.broadcast({ type: 'guest:upserted', payload: { guest: outcome.guest } });
      adminWsHub.broadcastRegistryChanged();
      return res.json({
        cooldownActive: false,
        nextEligibleAt: outcome.nextEligibleAt,
        guest: outcome.guest,
      });
    } catch (error: any) {
      if (error?.message === 'DEVELOPER_CODE_LOCKED') {
        return res.status(403).json({
          error: 'Hidden developer invitation code cannot be changed via self-service.',
        });
      }
      return res.status(500).json({ error: error?.message || 'Failed to refresh invitation code.' });
    }
  });

  app.post('/api/guests/:id/backup', async (req, res) => {
    try {
      const guestId = Number(req.params.id);
      if (!Number.isInteger(guestId) || guestId <= 0) {
        return res.status(400).json({ error: 'Invalid guest ID.' });
      }
      const verifiedGuest = await resolveVerifiedGuestForRequest(req);
      if (!verifiedGuest || verifiedGuest.guestId !== guestId) {
        return res.status(401).json({ error: 'Please log in first to export your backup PDF.' });
      }

      const rawSettings =
        req.body?.settings && typeof req.body.settings === 'object' ? req.body.settings : null;
      const result = await getOrCreateGuestBackupPayload(guestId, rawSettings);
      if (!result) {
        return res.status(404).json({ error: 'Guest account not found.' });
      }

      return res.json(result);
    } catch (error: any) {
      if (error?.message === 'PROTECTED_ACCOUNT') {
        return res.status(403).json({
          error: 'Backup PDF export is unavailable for protected internal accounts.',
        });
      }
      return res.status(500).json({ error: error?.message || 'Failed to generate account backup.' });
    }
  });

  app.post('/api/guests/:id/request-delete', async (req, res) => {
    try {
      const guestId = Number(req.params.id);
      if (!Number.isInteger(guestId) || guestId <= 0) {
        return res.status(400).json({ error: 'Invalid guest ID.' });
      }
      const verifiedGuest = await resolveVerifiedGuestForRequest(req);
      if (!verifiedGuest || verifiedGuest.guestId !== guestId) {
        return res.status(401).json({ error: 'Please log in first to delete your account.' });
      }

      const confirmName = typeof req.body?.confirmName === 'string' ? req.body.confirmName : '';
      const confirmCode = typeof req.body?.confirmCode === 'string' ? req.body.confirmCode : '';
      const updated = await requestGuestSelfDeletion(guestId, confirmName, confirmCode);
      if (!updated) {
        return res.status(404).json({ error: 'Guest account not found.' });
      }

      adminWsHub.broadcast({ type: 'guest:upserted', payload: { guest: updated } });
      return res.json({ guest: updated });
    } catch (error: any) {
      if (error?.message === 'PROTECTED_ACCOUNT') {
        return res.status(403).json({
          error: 'This protected account cannot be deleted via self-service.',
        });
      }
      if (error?.message === 'CONFIRM_NAME_MISMATCH') {
        return res.status(400).json({
          error: 'Confirmation name does not match the Full Name shown on your account.',
        });
      }
      if (error?.message === 'CONFIRM_CODE_MISMATCH') {
        return res.status(400).json({
          error: 'Confirmation code does not match the 6-digit Unique ID shown on your account.',
        });
      }
      return res.status(500).json({ error: error?.message || 'Failed to schedule deletion.' });
    }
  });

  app.post('/api/guests/:id/cancel-delete', async (req, res) => {
    try {
      const guestId = Number(req.params.id);
      if (!Number.isInteger(guestId) || guestId <= 0) {
        return res.status(400).json({ error: 'Invalid guest ID.' });
      }
      const verifiedGuest = await resolveVerifiedGuestForRequest(req);
      if (!verifiedGuest || verifiedGuest.guestId !== guestId) {
        return res.status(401).json({ error: 'Please log in first to cancel deletion.' });
      }

      const updated = await cancelGuestSelfDeletion(guestId);
      if (!updated) {
        return res.status(404).json({ error: 'Guest account not found.' });
      }

      adminWsHub.broadcast({ type: 'guest:upserted', payload: { guest: updated } });
      return res.json({ guest: updated });
    } catch (error: any) {
      return res.status(500).json({ error: error?.message || 'Failed to cancel deletion.' });
    }
  });

  app.post('/api/guests/recover-account', async (req, res) => {
    try {
      const backupCode =
        typeof req.body?.backupCode === 'string' ? req.body.backupCode.trim() : '';
      if (!backupCode) {
        return res.status(400).json({ error: 'Please enter the recovery code from your backup PDF.' });
      }

      const recovered = await recoverGuestFromBackupCode(backupCode);
      const guest = recovered.lookup.guest;
      if (!guest) {
        return res.status(404).json({ error: 'No account backup found for that code.' });
      }

      const gated = Boolean(guest.hasPasscode && !guest.isDeveloper && !guest.isMonika);
      const guestToken =
        !gated && recovered.lookup.status === 'whitelist'
          ? createGuestToken(guest.id, guest.fullName, Boolean(guest.isDeveloper))
          : undefined;

      adminWsHub.broadcast({ type: 'guest:upserted', payload: { guest } });
      adminWsHub.broadcastRegistryChanged();

      return res.json({
        recovered: true,
        wasDeleted: recovered.wasDeleted,
        settings: recovered.settings,
        ...recovered.lookup,
        passcodeGate: gated,
        guest: gated
          ? {
              ...guest,
              backupCode: undefined,
              adminMessage: null,
              developerMessage: null,
              developerPopupHeadline: null,
            }
          : guest,
        ...(gated ? { surveyResponse: null } : {}),
        ...(guestToken ? { guestToken } : {}),
      });
    } catch (error: any) {
      if (error?.message === 'BACKUP_NOT_FOUND') {
        return res.status(404).json({
          error: 'No backup matched that recovery code. Check the 6-character code on your PDF.',
        });
      }
      return res.status(500).json({ error: error?.message || 'Failed to recover account.' });
    }
  });

  // ==================== PUBLIC & DIRECT CHAT API ====================

  const resolveAuthorizedChatGuest = async (req: express.Request) => {
    const verified = await resolveVerifiedGuestForRequest(req);
    if (!verified) return null;
    const guest = await getGuestById(verified.guestId);
    if (!guest || guest.tier !== 'whitelist') return null;
    return {
      verified,
      guest,
      isPrivileged: Boolean(guest.role === 'admin' || guest.role === 'developer' || guest.isDeveloper || guest.isMonika),
    };
  };

  app.post('/api/chat/upload', async (req, res) => {
    try {
      const ctx = await resolveAuthorizedChatGuest(req);
      if (!ctx) {
        return res.status(401).json({ error: 'Please sign in first to attach files or media in chat.' });
      }
      if (ctx.guest.needsPasscodeSetup) {
        return res.status(403).json({ error: 'Please set your 4-digit passcode first.' });
      }

      const rawMime = String(req.headers['content-type'] || 'application/octet-stream');
      const fileNameHeader =
        typeof req.headers['x-file-name'] === 'string'
          ? decodeURIComponent(req.headers['x-file-name'])
          : 'attachment';
      const resolved = resolveChatFileMeta(rawMime, fileNameHeader);
      if (!resolved) {
        return res.status(400).json({ error: 'That file type is not allowed for chat attachments.' });
      }

      const fileId = `cht_${Date.now()}_${crypto.randomUUID().replace(/-/g, '')}${resolved.ext}`;
      const diskPath = getSafeChatDiskPath(fileId);
      if (!diskPath) {
        return res.status(500).json({ error: 'Unable to allocate chat media storage path.' });
      }

      ensureMediaUploadDir();
      let receivedBytes = 0;
      let aborted = false;
      const writeStream = fs.createWriteStream(diskPath);

      await new Promise<void>((resolve, reject) => {
        const cleanupFile = () => {
          try {
            if (fs.existsSync(diskPath)) fs.unlinkSync(diskPath);
          } catch {
            // Non-blocking cleanup
          }
        };

        req.on('data', (chunk: Buffer) => {
          if (aborted) return;
          receivedBytes += chunk.length;
          if (receivedBytes > MAX_CHAT_MEDIA_BYTES) {
            aborted = true;
            req.unpipe(writeStream);
            writeStream.destroy();
            cleanupFile();
            reject(new Error('CHAT_FILE_TOO_LARGE'));
          }
        });

        req.on('aborted', () => {
          aborted = true;
          writeStream.destroy();
          cleanupFile();
          reject(new Error('UPLOAD_ABORTED'));
        });

        writeStream.on('error', (err) => {
          cleanupFile();
          reject(err);
        });

        writeStream.on('finish', () => {
          if (!aborted) resolve();
        });

        req.pipe(writeStream);
      });

      if (receivedBytes === 0) {
        if (fs.existsSync(diskPath)) fs.unlinkSync(diskPath);
        return res.status(400).json({ error: 'Uploaded attachment was empty.' });
      }

      await persistDiskFileChunksToDb(fileId, resolved.mimeType, diskPath);

      const safeFileName = (path.basename(fileNameHeader || 'attachment') || 'attachment').slice(0, 140);
      const attachment: ChatAttachmentDTO = {
        id: fileId,
        mediaType: resolved.mediaType,
        url: `/api/chat/media/${fileId}`,
        fileName: safeFileName,
        mimeType: resolved.mimeType,
        sizeBytes: receivedBytes,
      };
      return res.status(201).json({ attachment });
    } catch (error: any) {
      if (error?.message === 'CHAT_FILE_TOO_LARGE') {
        return res.status(413).json({ error: 'Chat attachment exceeds the 50 MB limit.' });
      }
      if (error?.message === 'UPLOAD_ABORTED') {
        return res.status(499).json({ error: 'Chat upload was cancelled.' });
      }
      return res.status(500).json({ error: error?.message || 'Unable to upload chat attachment.' });
    }
  });

  const handleChatMediaStream = async (req: express.Request, res: express.Response, headOnly: boolean) => {
    try {
      const fileId = typeof req.params.fileId === 'string' ? req.params.fileId.trim() : '';
      const diskPath = getSafeChatDiskPath(fileId);
      if (!diskPath) {
        return res.status(404).json({ error: 'Attachment not found.' });
      }

      if (!fs.existsSync(diskPath)) {
        const hydrated = await hydrateMediaFileToDisk(fileId, diskPath);
        if (!hydrated || !fs.existsSync(diskPath)) {
          return res.status(404).json({ error: 'Attachment not found.' });
        }
      }

      const stat = fs.statSync(diskPath);
      const fileSize = stat.size;
      if (fileSize <= 0) {
        return res.status(404).json({ error: 'Attachment is empty.' });
      }

      const ext = path.extname(fileId).toLowerCase();
      const meta = CHAT_CONTENT_TYPES[ext] || { contentType: 'application/octet-stream', mediaType: 'file' };
      const rangeHeader = req.headers.range;

      res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      res.setHeader('Accept-Ranges', 'bytes');
      res.setHeader(
        'Content-Disposition',
        meta.mediaType === 'file' && ext !== '.pdf' ? 'attachment' : 'inline'
      );
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Content-Type', meta.contentType);

      if (rangeHeader && rangeHeader.startsWith('bytes=')) {
        const rangeSpec = rangeHeader.replace(/^bytes=/i, '').split(',')[0].trim();
        const dashIdx = rangeSpec.indexOf('-');
        const rawStart = dashIdx >= 0 ? rangeSpec.slice(0, dashIdx).trim() : rangeSpec;
        const rawEnd = dashIdx >= 0 ? rangeSpec.slice(dashIdx + 1).trim() : '';

        let start: number;
        let end: number;
        if (!rawStart && rawEnd) {
          const suffixLen = Number.parseInt(rawEnd, 10);
          if (!Number.isFinite(suffixLen) || suffixLen <= 0) {
            res.setHeader('Content-Range', `bytes */${fileSize}`);
            return res.status(416).end();
          }
          start = Math.max(0, fileSize - suffixLen);
          end = fileSize - 1;
        } else {
          start = Number.parseInt(rawStart, 10);
          end = rawEnd ? Math.min(Number.parseInt(rawEnd, 10), fileSize - 1) : fileSize - 1;
        }

        if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || start >= fileSize || end < start) {
          res.setHeader('Content-Range', `bytes */${fileSize}`);
          return res.status(416).end();
        }

        res.status(206);
        res.setHeader('Content-Range', `bytes ${start}-${end}/${fileSize}`);
        res.setHeader('Content-Length', end - start + 1);
        if (headOnly) return res.end();

        const stream = fs.createReadStream(diskPath, { start, end });
        stream.on('error', () => {
          if (!res.headersSent) res.status(500).end();
          else res.end();
        });
        res.on('close', () => stream.destroy());
        stream.pipe(res);
        return;
      }

      res.status(200);
      res.setHeader('Content-Length', fileSize);
      if (headOnly) return res.end();

      const stream = fs.createReadStream(diskPath);
      stream.on('error', () => {
        if (!res.headersSent) res.status(500).end();
        else res.end();
      });
      res.on('close', () => stream.destroy());
      stream.pipe(res);
    } catch (error: any) {
      if (!res.headersSent) {
        return res.status(500).json({ error: error?.message || 'Failed to stream attachment.' });
      }
      return res.end();
    }
  };

  app.head('/api/chat/media/:fileId', (req, res) => {
    void handleChatMediaStream(req, res, true);
  });

  app.get('/api/chat/media/:fileId', (req, res) => {
    void handleChatMediaStream(req, res, false);
  });

  app.post('/api/chat/ping', async (req, res) => {
    try {
      res.setHeader('Cache-Control', 'no-store');
      const ctx = await resolveAuthorizedChatGuest(req);
      if (!ctx) {
        return res.status(401).json({ error: 'Unauthorized' });
      }
      touchGuestPresence(ctx.guest.id);
      return res.json({ ok: true });
    } catch {
      return res.status(500).json({ error: 'Presence ping failed' });
    }
  });

  app.get('/api/chat/overview', async (req, res) => {
    try {
      res.setHeader('Cache-Control', 'no-store');
      const ctx = await resolveAuthorizedChatGuest(req);
      if (!ctx) {
        return res.status(401).json({ error: 'Please log in to open Chat.' });
      }
      if (ctx.guest.needsPasscodeSetup) {
        return res.status(403).json({ error: 'Please set your 4-digit passcode first.' });
      }
      const overview = await getChatOverview(ctx.guest.id);
      return res.json(overview);
    } catch (error: any) {
      return res.status(500).json({ error: error?.message || 'Failed to load chat directory.' });
    }
  });

  app.get('/api/chat/public', async (req, res) => {
    try {
      res.setHeader('Cache-Control', 'no-store');
      const ctx = await resolveAuthorizedChatGuest(req);
      if (!ctx) {
        return res.status(401).json({ error: 'Please log in to view Public Chat.' });
      }
      if (ctx.guest.needsPasscodeSetup) {
        return res.status(403).json({ error: 'Please set your 4-digit passcode first.' });
      }
      const messages = await listPublicChatMessages(ctx.guest.id, ctx.isPrivileged);
      return res.json({ messages });
    } catch (error: any) {
      return res.status(500).json({ error: error?.message || 'Failed to load public chat.' });
    }
  });

  app.post('/api/chat/public', async (req, res) => {
    try {
      const ctx = await resolveAuthorizedChatGuest(req);
      if (!ctx) {
        return res.status(401).json({ error: 'Please log in to send messages.' });
      }
      if (ctx.guest.needsPasscodeSetup) {
        return res.status(403).json({ error: 'Please set your 4-digit passcode first.' });
      }
      const body = typeof req.body?.body === 'string' ? req.body.body : '';
      const attachments = Array.isArray(req.body?.attachments)
        ? (req.body.attachments as ChatAttachmentDTO[])
        : [];
      const message = await sendPublicChatMessage({
        senderGuestId: ctx.guest.id,
        body,
        attachments,
        isSenderPrivileged: ctx.isPrivileged,
      });
      adminWsHub.broadcastChatUpdated({ scope: 'public', pairKey: null, guestIds: [] });
      return res.status(201).json({ message });
    } catch (error: any) {
      if (error?.message === 'EMPTY_MESSAGE') {
        return res.status(400).json({ error: 'Type a message or attach a file, photo, or video.' });
      }
      return res.status(500).json({ error: error?.message || 'Failed to send public message.' });
    }
  });

  app.get('/api/chat/direct/:otherGuestId', async (req, res) => {
    try {
      res.setHeader('Cache-Control', 'no-store');
      const ctx = await resolveAuthorizedChatGuest(req);
      if (!ctx) {
        return res.status(401).json({ error: 'Please log in to view direct messages.' });
      }
      if (ctx.guest.needsPasscodeSetup) {
        return res.status(403).json({ error: 'Please set your 4-digit passcode first.' });
      }
      const otherGuestId = Number(req.params.otherGuestId);
      if (!Number.isInteger(otherGuestId) || otherGuestId <= 0) {
        return res.status(400).json({ error: 'Invalid chat recipient ID.' });
      }
      const thread = await getDirectChatThread(ctx.guest.id, otherGuestId, ctx.isPrivileged);
      return res.json(thread);
    } catch (error: any) {
      if (error?.message === 'INVALID_RECIPIENT' || error?.message === 'RECIPIENT_NOT_FOUND') {
        return res.status(404).json({ error: 'Chat recipient not found.' });
      }
      return res.status(500).json({ error: error?.message || 'Failed to load direct chat.' });
    }
  });

  app.post('/api/chat/direct/:otherGuestId', async (req, res) => {
    try {
      const ctx = await resolveAuthorizedChatGuest(req);
      if (!ctx) {
        return res.status(401).json({ error: 'Please log in to send direct messages.' });
      }
      if (ctx.guest.needsPasscodeSetup) {
        return res.status(403).json({ error: 'Please set your 4-digit passcode first.' });
      }
      const otherGuestId = Number(req.params.otherGuestId);
      if (!Number.isInteger(otherGuestId) || otherGuestId <= 0) {
        return res.status(400).json({ error: 'Invalid chat recipient ID.' });
      }
      const body = typeof req.body?.body === 'string' ? req.body.body : '';
      const attachments = Array.isArray(req.body?.attachments)
        ? (req.body.attachments as ChatAttachmentDTO[])
        : [];

      const outcome = await sendDirectChatMessage({
        senderGuestId: ctx.guest.id,
        recipientGuestId: otherGuestId,
        body,
        attachments,
        isSenderPrivileged: ctx.isPrivileged,
      });

      adminWsHub.broadcastChatUpdated({
        scope: 'direct',
        pairKey: outcome.pairKey,
        guestIds: [ctx.guest.id, otherGuestId],
      });
      return res.status(201).json(outcome);
    } catch (error: any) {
      if (error?.message === 'FIRST_TEXT_LIMIT_EXCEEDED') {
        return res.status(403).json({
          error:
            'First Text limit reached (max 3 texts, files, photos, or videos). Wait until the recipient Accepts & Trusts your message.',
        });
      }
      if (error?.message === 'THREAD_DECLINED') {
        return res.status(403).json({ error: 'This recipient declined your First Text request.' });
      }
      if (error?.message === 'ACCEPT_BEFORE_REPLY') {
        return res.status(403).json({ error: 'Click Accept & Trust before replying to this request.' });
      }
      if (error?.message === 'EMPTY_MESSAGE') {
        return res.status(400).json({ error: 'Type a message or attach a file, photo, or video.' });
      }
      if (error?.message === 'RECIPIENT_NOT_FOUND' || error?.message === 'INVALID_RECIPIENT') {
        return res.status(404).json({ error: 'Chat recipient not found.' });
      }
      return res.status(500).json({ error: error?.message || 'Failed to send direct message.' });
    }
  });

  app.post('/api/chat/direct/:otherGuestId/trust', async (req, res) => {
    try {
      const ctx = await resolveAuthorizedChatGuest(req);
      if (!ctx) {
        return res.status(401).json({ error: 'Please log in to respond to message requests.' });
      }
      const otherGuestId = Number(req.params.otherGuestId);
      const action = req.body?.action === 'accept' ? 'accept' : req.body?.action === 'decline' ? 'decline' : null;
      if (!Number.isInteger(otherGuestId) || otherGuestId <= 0 || !action) {
        return res.status(400).json({ error: 'Invalid trust decision.' });
      }

      const outcome = await respondDirectChatTrust(ctx.guest.id, otherGuestId, action);
      adminWsHub.broadcastChatUpdated({
        scope: 'direct',
        pairKey: outcome.pairKey,
        guestIds: [ctx.guest.id, otherGuestId],
      });
      return res.json(outcome);
    } catch (error: any) {
      if (error?.message === 'THREAD_NOT_FOUND' || error?.message === 'NOT_THREAD_RECIPIENT') {
        return res.status(403).json({ error: 'Only the recipient of a First Text can accept or decline it.' });
      }
      return res.status(500).json({ error: error?.message || 'Failed to update trust decision.' });
    }
  });

  app.delete('/api/chat/messages/:id', async (req, res) => {
    try {
      const messageId = Number(req.params.id);
      if (!Number.isInteger(messageId) || messageId <= 0) {
        return res.status(400).json({ error: 'Invalid message ID.' });
      }
      const isAdmin = await isRequestAdmin(req);
      const ctx = await resolveAuthorizedChatGuest(req);
      if (!isAdmin && !ctx) {
        return res.status(401).json({ error: 'Authentication required.' });
      }

      const outcome = await deleteChatMessageById(
        messageId,
        ctx?.guest.id ?? null,
        Boolean(isAdmin || ctx?.isPrivileged)
      );
      if (!outcome.deleted) {
        return res.status(404).json({ error: 'Message not found.' });
      }

      adminWsHub.broadcastChatUpdated({
        scope: outcome.scope,
        pairKey: outcome.pairKey,
        guestIds: outcome.guestIds,
      });
      return res.json({ deleted: true, id: messageId });
    } catch (error: any) {
      if (error?.message === 'FORBIDDEN') {
        return res.status(403).json({ error: 'You can only delete your own chat messages.' });
      }
      return res.status(500).json({ error: error?.message || 'Failed to delete message.' });
    }
  });

  const server = http.createServer(app);
  adminWsHub.attach(server);

  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  void pruneExpiredRecoveryBin().catch(() => {});
  setInterval(() => {
    void pruneExpiredRecoveryBin().catch(() => {});
  }, 60 * 60 * 1000);

  const runSelfDeletionSweep = async () => {
    const finalized = await finalizeDueAccountDeletions();
    if (finalized.length > 0) {
      for (const item of finalized) {
        adminWsHub.broadcast({ type: 'guest:deleted', payload: { guestId: item.id } });
      }
      adminWsHub.broadcastRegistryChanged();
    }
  };
  void runSelfDeletionSweep().catch(() => {});
  setInterval(() => {
    void runSelfDeletionSweep().catch(() => {});
  }, 15 * 1000);

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((error) => {
  console.error('Failed to start server:', error);
  process.exit(1);
});
