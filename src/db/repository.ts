import { and, asc, desc, eq, gt, gte, inArray, isNotNull, isNull, lte, ne, or, sql } from 'drizzle-orm';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { createPool, db } from './index.ts';
import {
  accessRequests,
  accountBackups,
  chatMessages,
  chatThreads,
  guests,
  pictureComments,
  pictureMediaItems,
  pictureReactions,
  recoveryBin,
  serverComponents,
  siteRuntimeState,
  surveyResponses,
  userReports,
  users,
  weddingPictures,
  weddingSettings,
  type GuestTier,
  type RecoveryItemType,
  type RequestStatus,
} from './schema.ts';
import {
  DEFAULT_CREDITS,
  DEFAULT_FACEBOOK_CONTACTS,
  DEFAULT_WEDDING_SETTINGS,
} from '../lib/default-settings.ts';
import { hashPasscode, verifyPasscode } from '../middleware/auth.ts';
import type {
  AccessRequestDTO,
  AdminSnapshotDTO,
  AdminStatsDTO,
  ChatActiveStatus,
  ChatAttachmentDTO,
  ChatMessageDTO,
  ChatParticipantSummaryDTO,
  ChatThreadSummaryDTO,
  CreditEntryDTO,
  DirectChatResponseDTO,
  FacebookContactDTO,
  GuestDTO,
  GuestLookupResult,
  GuestRole,
  MusicPlaybackStateDTO,
  MusicQueueItemDTO,
  PictureCommentDTO,
  PictureMediaItemDTO,
  PictureReactionSummaryDTO,
  QueuedPictureDTO,
  RecoveryBinItemDTO,
  ReportAttachmentDTO,
  ServerComponentDTO,
  SiteRuntimeStateDTO,
  SurveyResponseDTO,
  SurveyWithGuestDTO,
  UserBackupSettingsDTO,
  AccountBackupPayloadDTO,
  UserReportDTO,
  WeddingPictureDTO,
  WeddingSettingsDTO,
} from '../types/wedding.ts';

const HONORIFIC_PREFIXES = new Set([
  'mr',
  'mrs',
  'ms',
  'miss',
  'dr',
  'engr',
  'atty',
  'prof',
  'rev',
  'fr',
  'sir',
  'maam',
]);

export function normalizeGuestName(name: string): string {
  return name.trim().replace(/\s+/g, ' ').toLowerCase();
}

export function cleanDisplayName(name: string): string {
  return name.trim().replace(/\s+/g, ' ');
}

function tokenizeCanonicalName(raw: string): string[] {
  const stripped = raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .trim()
    .replace(/\s+/g, ' ');

  if (!stripped) return [];
  const tokens = stripped.split(' ');
  if (tokens.length >= 2 && HONORIFIC_PREFIXES.has(tokens[0])) {
    return tokens.slice(1);
  }
  return tokens;
}

function getQueryTokenVariants(raw: string): string[][] {
  const base = tokenizeCanonicalName(raw);
  const variants: string[][] = [];
  if (base.length > 0) variants.push(base);

  if (raw.includes(',')) {
    const commaParts = raw
      .split(',')
      .map((part) => tokenizeCanonicalName(part))
      .filter((part) => part.length > 0);
    if (commaParts.length === 2) {
      const reordered = [...commaParts[1], ...commaParts[0]];
      if (reordered.length > 0) {
        variants.push(reordered);
      }
    }
  }
  return variants;
}

function middleTokensCompatible(shortMid: string[], longMid: string[]): boolean {
  if (shortMid.length === 0) return true;
  if (shortMid.length > longMid.length) return false;
  return shortMid.every((tok, idx) => {
    const target = longMid[idx];
    if (!target) return false;
    if (tok === target) return true;
    if (tok.length === 1 && target.startsWith(tok)) return true;
    if (target.length === 1 && tok.startsWith(target)) return true;
    return false;
  });
}

function isFirstLastCompatible(a: string[], b: string[]): boolean {
  if (a.length < 2 || b.length < 2) return false;
  if (a[0] !== b[0] || a[a.length - 1] !== b[b.length - 1]) return false;
  const aMid = a.slice(1, -1);
  const bMid = b.slice(1, -1);
  return aMid.length <= bMid.length
    ? middleTokensCompatible(aMid, bMid)
    : middleTokensCompatible(bMid, aMid);
}

function tierPriority(tier: string): number {
  if (tier === 'whitelist') return 3;
  if (tier === 'blacklist') return 2;
  return 1;
}

function findMatchingGuestRow(
  allRows: Array<typeof guests.$inferSelect>,
  rawQuery: string
): { match: typeof guests.$inferSelect | null; ambiguousFirstName: boolean } {
  const exactNormalized = normalizeGuestName(rawQuery);
  const exactMatch = allRows.find((r) => r.normalizedName === exactNormalized);
  if (exactMatch) return { match: exactMatch, ambiguousFirstName: false };

  const queryVariants = getQueryTokenVariants(rawQuery);
  if (queryVariants.length === 0) return { match: null, ambiguousFirstName: false };

  const candidateList = allRows.map((row) => ({
    row,
    variants: getQueryTokenVariants(row.fullName),
  }));

  // 1. Canonical string match (ignores punctuation, accents, honorifics, "Last, First" order)
  const canonicalMatches = candidateList
    .filter(({ variants }) =>
      queryVariants.some((qv) =>
        variants.some((cv) => qv.join(' ') === cv.join(' '))
      )
    )
    .map((c) => c.row);

  if (canonicalMatches.length > 0) {
    canonicalMatches.sort((a, b) => tierPriority(b.tier) - tierPriority(a.tier));
    return { match: canonicalMatches[0], ambiguousFirstName: false };
  }

  // 2. First + Last token match with optional middle name/initial (e.g. "Via Beltran" -> "Via Khem Beltran")
  const firstLastMatches = candidateList
    .filter(({ variants }) =>
      queryVariants.some((qv) =>
        variants.some((cv) => isFirstLastCompatible(qv, cv))
      )
    )
    .map((c) => c.row);

  if (firstLastMatches.length === 1) {
    return { match: firstLastMatches[0], ambiguousFirstName: false };
  }
  if (firstLastMatches.length > 1) {
    const decided = firstLastMatches.filter((r) => r.tier !== 'unknown');
    if (decided.length === 1) return { match: decided[0], ambiguousFirstName: false };
  }

  // 3. Multi-word unordered token set match (e.g. "Beltran Via Khem")
  const sortedQueryKeys = queryVariants
    .filter((qv) => qv.length >= 2)
    .map((qv) => [...qv].sort().join(' '));
  if (sortedQueryKeys.length > 0) {
    const unorderedMatches = candidateList
      .filter(({ variants }) =>
        variants.some(
          (cv) => cv.length >= 2 && sortedQueryKeys.includes([...cv].sort().join(' '))
        )
      )
      .map((c) => c.row);
    if (unorderedMatches.length === 1) {
      return { match: unorderedMatches[0], ambiguousFirstName: false };
    }
    if (unorderedMatches.length > 1) {
      const decided = unorderedMatches.filter((r) => r.tier !== 'unknown');
      if (decided.length === 1) return { match: decided[0], ambiguousFirstName: false };
    }
  }

  // 4. Single First OR Last Name match (e.g. "Via" or "Beltran" -> "Via Khem Beltran")
  const singleToken = queryVariants.find((qv) => qv.length === 1)?.[0];
  if (singleToken && singleToken.length >= 2) {
    const singleMatches = candidateList
      .filter(({ variants }) =>
        variants.some(
          (cv) => cv.length >= 1 && (cv[0] === singleToken || cv[cv.length - 1] === singleToken)
        )
      )
      .map((c) => c.row);

    if (singleMatches.length === 1) {
      return { match: singleMatches[0], ambiguousFirstName: false };
    }
    if (singleMatches.length > 1) {
      const decided = singleMatches.filter((r) => r.tier !== 'unknown');
      if (decided.length === 1) {
        return { match: decided[0], ambiguousFirstName: false };
      }
      return { match: null, ambiguousFirstName: true };
    }
  }

  return { match: null, ambiguousFirstName: false };
}

export const DEVELOPER_INVITE_CODE = '112513';
export const DEVELOPER_PUBLIC_LABEL = 'Developer';
export const MONIKA_NORMALIZED_NAME = 'monika-secret-shadow';
export const MONIKA_INVITE_CODE = 'MONIKA-LOCK';
export const MONIKA_PUBLIC_ALIAS = 'Monika';
export const MONIKA_VAULT_KEY = 'monika_vault';

function isDeveloperGuestRow(row: typeof guests.$inferSelect): boolean {
  return row.inviteCode === DEVELOPER_INVITE_CODE;
}

export function isMonikaGuestRow(row: {
  inviteCode?: string | null;
  normalizedName?: string | null;
}): boolean {
  return (
    row.inviteCode === MONIKA_INVITE_CODE ||
    row.normalizedName === MONIKA_NORMALIZED_NAME
  );
}

function serializeGuest(
  row: typeof guests.$inferSelect,
  postCount = 0,
  includeBackupCode = false
): GuestDTO {
  const isDev = isDeveloperGuestRow(row);
  const isMonika = isMonikaGuestRow(row);
  const resolvedRole: GuestRole = isDev || isMonika
    ? 'developer'
    : (['normal', 'vip', 'admin', 'developer'].includes(row.role)
        ? (row.role as GuestRole)
        : 'normal');
  const hasPasscode = Boolean(row.passcodeHash);
  const passcodeBypassed = Boolean(row.passcodeBypassed);
  const needsPasscodeSetup =
    !isDev &&
    !isMonika &&
    row.tier === 'whitelist' &&
    !hasPasscode &&
    !passcodeBypassed;

  return {
    id: row.id,
    fullName: isDev ? DEVELOPER_PUBLIC_LABEL : isMonika ? MONIKA_PUBLIC_ALIAS : row.fullName,
    normalizedName: isDev ? 'developer' : isMonika ? 'monika' : row.normalizedName,
    inviteCode: isDev || isMonika ? null : (row.inviteCode ?? null),
    role: resolvedRole,
    avatarData: row.avatarData ?? null,
    codeUpdatedAt: row.codeUpdatedAt ? row.codeUpdatedAt.toISOString() : null,
    linkClicks: row.linkClicks ?? 0,
    lastLinkUsedAt: row.lastLinkUsedAt ? row.lastLinkUsedAt.toISOString() : null,
    tier: row.tier as GuestTier,
    adminMessage: row.adminMessage ?? null,
    developerMessage: row.developerMessage ?? null,
    developerMessageAt: row.developerMessageAt ? row.developerMessageAt.toISOString() : null,
    developerMessageMode: row.developerMessageMode === 'popup' ? 'popup' : 'message',
    developerPopupHeadline: row.developerPopupHeadline ?? null,
    hasPasscode,
    passcodeBypassed,
    needsPasscodeSetup,
    passcodeUpdatedAt: row.passcodeUpdatedAt ? row.passcodeUpdatedAt.toISOString() : null,
    ...(includeBackupCode && !isDev && !isMonika ? { backupCode: row.backupCode ?? null } : {}),
    pendingDeleteAt: row.pendingDeleteAt ? row.pendingDeleteAt.toISOString() : null,
    surveySubmitted: row.surveySubmitted,
    postCount,
    isDeveloper: isDev,
    isMonika,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

async function getGuestPostCount(guestId: number): Promise<number> {
  const rows = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(weddingPictures)
    .where(eq(weddingPictures.ownerKey, `guest:${guestId}`));
  return Number(rows[0]?.count ?? 0);
}

async function getGuestPostCountMap(): Promise<Map<number, number>> {
  const rows = await db
    .select({
      ownerKey: weddingPictures.ownerKey,
      count: sql<number>`count(*)::int`,
    })
    .from(weddingPictures)
    .where(sql`${weddingPictures.ownerKey} LIKE 'guest:%'`)
    .groupBy(weddingPictures.ownerKey);

  const map = new Map<number, number>();
  for (const row of rows) {
    if (!row.ownerKey) continue;
    const id = Number(row.ownerKey.slice('guest:'.length));
    if (Number.isInteger(id) && id > 0) {
      map.set(id, Number(row.count ?? 0));
    }
  }
  return map;
}

export function isValidSixDigitCode(code: string): boolean {
  return /^\d{6}$/.test(code.trim());
}

async function generateUniqueInviteCode(excludeGuestId?: number): Promise<string> {
  for (let attempt = 0; attempt < 40; attempt += 1) {
    const candidate = String(crypto.randomInt(100000, 1000000));
    const whereClause = excludeGuestId
      ? and(eq(guests.inviteCode, candidate), ne(guests.id, excludeGuestId))
      : eq(guests.inviteCode, candidate);
    const existing = await db.select({ id: guests.id }).from(guests).where(whereClause).limit(1);
    if (existing.length === 0) {
      return candidate;
    }
  }
  throw new Error('Could not generate a unique 6-digit invitation code.');
}

async function validateOrAssignInviteCode(
  requestedCode?: string | null,
  excludeGuestId?: number
): Promise<string> {
  const cleaned = requestedCode?.trim();
  if (cleaned) {
    if (!isValidSixDigitCode(cleaned)) {
      throw new Error('INVALID_INVITE_CODE');
    }
    const whereClause = excludeGuestId
      ? and(eq(guests.inviteCode, cleaned), ne(guests.id, excludeGuestId))
      : eq(guests.inviteCode, cleaned);
    const existing = await db.select({ id: guests.id }).from(guests).where(whereClause).limit(1);
    if (existing.length > 0) {
      throw new Error('INVITE_CODE_TAKEN');
    }
    return cleaned;
  }
  return generateUniqueInviteCode(excludeGuestId);
}

async function ensureMissingInviteCodes(): Promise<void> {
  const missing = await db
    .select({ id: guests.id })
    .from(guests)
    .where(isNull(guests.inviteCode));
  for (const row of missing) {
    const code = await generateUniqueInviteCode(row.id);
    await db
      .update(guests)
      .set({ inviteCode: code })
      .where(and(eq(guests.id, row.id), isNull(guests.inviteCode)));
  }
}

function serializeRequest(row: typeof accessRequests.$inferSelect): AccessRequestDTO {
  return {
    id: row.id,
    guestName: row.guestName,
    normalizedName: row.normalizedName,
    note: row.note ?? null,
    status: row.status as RequestStatus,
    reviewedAt: row.reviewedAt ? row.reviewedAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
  };
}

function serializeSurvey(row: typeof surveyResponses.$inferSelect): SurveyResponseDTO {
  return {
    id: row.id,
    guestId: row.guestId,
    attending: row.attending,
    absenceReason: row.absenceReason ?? null,
    partySize: row.partySize ?? null,
    attendanceScope: row.attendanceScope ?? null,
    dietaryNotes: row.dietaryNotes ?? null,
    songRequest: row.songRequest ?? null,
    coupleMessage: row.coupleMessage ?? null,
    submittedAt: row.submittedAt.toISOString(),
  };
}

let extendedColumnsPromise: Promise<void> | null = null;

export async function ensureExtendedColumns(): Promise<void> {
  if (!extendedColumnsPromise) {
    extendedColumnsPromise = Promise.resolve();
  }
  await extendedColumnsPromise;
}

export async function ensureSeeded(): Promise<void> {
  await ensureExtendedColumns();

  const existingDeveloper = await db
    .select({ id: guests.id, role: guests.role })
    .from(guests)
    .where(eq(guests.inviteCode, DEVELOPER_INVITE_CODE))
    .limit(1);
  if (existingDeveloper.length === 0) {
    await db
      .insert(guests)
      .values({
        fullName: DEVELOPER_PUBLIC_LABEL,
        normalizedName: 'developer-hidden-112513',
        inviteCode: DEVELOPER_INVITE_CODE,
        role: 'developer',
        tier: 'whitelist',
        surveySubmitted: false,
      })
      .onConflictDoNothing({ target: guests.normalizedName });
  } else if (existingDeveloper[0].role !== 'developer') {
    await db
      .update(guests)
      .set({ role: 'developer', updatedAt: new Date() })
      .where(eq(guests.id, existingDeveloper[0].id));
  }

  const existingMonika = await db
    .select({ id: guests.id, role: guests.role, tier: guests.tier, inviteCode: guests.inviteCode })
    .from(guests)
    .where(eq(guests.normalizedName, MONIKA_NORMALIZED_NAME))
    .limit(1);
  if (existingMonika.length === 0) {
    await db
      .insert(guests)
      .values({
        fullName: MONIKA_PUBLIC_ALIAS,
        normalizedName: MONIKA_NORMALIZED_NAME,
        inviteCode: MONIKA_INVITE_CODE,
        role: 'developer',
        tier: 'whitelist',
        surveySubmitted: false,
      })
      .onConflictDoNothing({ target: guests.normalizedName });
  } else if (
    existingMonika[0].role !== 'developer' ||
    existingMonika[0].tier !== 'whitelist' ||
    existingMonika[0].inviteCode !== MONIKA_INVITE_CODE
  ) {
    await db
      .update(guests)
      .set({
        role: 'developer',
        tier: 'whitelist',
        inviteCode: MONIKA_INVITE_CODE,
        updatedAt: new Date(),
      })
      .where(eq(guests.id, existingMonika[0].id));
  }
}

export async function getGuestDatabaseSummary(): Promise<{ totalPeople: number }> {
  try {
    await ensureSeeded();
    await finalizeDueAccountDeletions();
    const [row] = await db
      .select({ totalPeople: sql<number>`count(*)::int` })
      .from(guests)
      .where(ne(guests.normalizedName, MONIKA_NORMALIZED_NAME));
    return { totalPeople: Number(row?.totalPeople ?? 0) };
  } catch (error) {
    console.error('Database query failed in getGuestDatabaseSummary:', error);
    throw new Error('Failed to load guest count.', { cause: error });
  }
}

export async function getOrCreateUser(uid: string, email: string) {
  try {
    const result = await db
      .insert(users)
      .values({ uid, email })
      .onConflictDoUpdate({
        target: users.uid,
        set: { email },
      })
      .returning();

    return result[0];
  } catch (error) {
    console.error('Database query failed in getOrCreateUser:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function redeemGuestInviteCode(rawCode: string): Promise<GuestLookupResult> {
  try {
    await ensureSeeded();
    await finalizeDueAccountDeletions();
    const cleanedCode = rawCode.trim();
    if (!isValidSixDigitCode(cleanedCode)) {
      return {
        status: 'unknown',
        queriedName: cleanedCode,
        invalidInviteCode: true,
        guest: null,
        surveyResponse: null,
        pendingRequest: null,
      };
    }

    const found = await db
      .select()
      .from(guests)
      .where(eq(guests.inviteCode, cleanedCode))
      .limit(1);

    const existingRow = found[0];
    if (!existingRow || isMonikaGuestRow(existingRow)) {
      return {
        status: 'unknown',
        queriedName: cleanedCode,
        invalidInviteCode: true,
        guest: null,
        surveyResponse: null,
        pendingRequest: null,
      };
    }

    const now = new Date();
    const [updatedRow] = await db
      .update(guests)
      .set({
        linkClicks: sql`${guests.linkClicks} + 1`,
        lastLinkUsedAt: now,
        updatedAt: now,
      })
      .where(eq(guests.id, existingRow.id))
      .returning();

    const guestRow = await ensureGuestBackupCodeRow(updatedRow ?? existingRow);

    const safeDisplayName = isDeveloperGuestRow(guestRow)
      ? DEVELOPER_PUBLIC_LABEL
      : guestRow.fullName;

    const postCount = await getGuestPostCount(guestRow.id);

    if (guestRow.tier === 'whitelist') {
      const dto = serializeGuest(guestRow, postCount, true);
      if (dto.hasPasscode && !isDeveloperGuestRow(guestRow)) {
        return {
          status: 'whitelist',
          queriedName: safeDisplayName,
          resolvedViaInviteCode: true,
          passcodeGate: true,
          guest: {
            ...dto,
            backupCode: undefined,
            adminMessage: null,
            developerMessage: null,
            developerPopupHeadline: null,
          },
          surveyResponse: null,
          pendingRequest: null,
        };
      }

      let responseRow: typeof surveyResponses.$inferSelect | null = null;
      if (guestRow.surveySubmitted) {
        const resp = await db
          .select()
          .from(surveyResponses)
          .where(eq(surveyResponses.guestId, guestRow.id))
          .limit(1);
        responseRow = resp[0] ?? null;
      }

      return {
        status: 'whitelist',
        queriedName: safeDisplayName,
        resolvedViaInviteCode: true,
        requiresPasscodeSetup: Boolean(dto.needsPasscodeSetup),
        guest: dto,
        surveyResponse: responseRow ? serializeSurvey(responseRow) : null,
        pendingRequest: null,
      };
    }

    if (guestRow.tier === 'blacklist') {
      return {
        status: 'blacklist',
        queriedName: safeDisplayName,
        resolvedViaInviteCode: true,
        guest: serializeGuest(guestRow, postCount),
        surveyResponse: null,
        pendingRequest: null,
      };
    }

    return {
      status: 'unknown',
      queriedName: safeDisplayName,
      resolvedViaInviteCode: true,
      guest: serializeGuest(guestRow, postCount),
      surveyResponse: null,
      pendingRequest: null,
    };
  } catch (error) {
    console.error('Database query failed in redeemGuestInviteCode:', error);
    throw new Error('Unable to verify your invitation code right now.', { cause: error });
  }
}

export async function getGuestSessionById(guestId: number): Promise<GuestLookupResult | null> {
  try {
    await ensureSeeded();
    await finalizeDueAccountDeletions();
    const rows = await db.select().from(guests).where(eq(guests.id, guestId)).limit(1);
    const rawRow = rows[0];
    if (!rawRow) return null;
    const guestRow = await ensureGuestBackupCodeRow(rawRow);

    const safeName = isDeveloperGuestRow(guestRow) ? DEVELOPER_PUBLIC_LABEL : guestRow.fullName;
    const postCount = await getGuestPostCount(guestRow.id);
    if (guestRow.tier === 'whitelist') {
      let responseRow: typeof surveyResponses.$inferSelect | null = null;
      if (guestRow.surveySubmitted) {
        const resp = await db
          .select()
          .from(surveyResponses)
          .where(eq(surveyResponses.guestId, guestRow.id))
          .limit(1);
        responseRow = resp[0] ?? null;
      }
      return {
        status: 'whitelist',
        queriedName: safeName,
        guest: serializeGuest(guestRow, postCount, true),
        surveyResponse: responseRow ? serializeSurvey(responseRow) : null,
        pendingRequest: null,
      };
    }

    return {
      status: guestRow.tier === 'blacklist' ? 'blacklist' : 'unknown',
      queriedName: safeName,
      guest: serializeGuest(guestRow, postCount),
      surveyResponse: null,
      pendingRequest: null,
    };
  } catch (error) {
    console.error('Database query failed in getGuestSessionById:', error);
    throw new Error('Unable to restore guest session.', { cause: error });
  }
}

export async function lookupGuestByName(fullNameOrCode: string): Promise<GuestLookupResult> {
  try {
    await ensureSeeded();
    await finalizeDueAccountDeletions();
    const cleaned = cleanDisplayName(fullNameOrCode);

    if (isValidSixDigitCode(cleaned)) {
      return redeemGuestInviteCode(cleaned);
    }

    const normalized = normalizeGuestName(cleaned);

    const exactGuests = await db
      .select()
      .from(guests)
      .where(eq(guests.normalizedName, normalized))
      .limit(1);

    let guestRow =
      exactGuests[0] &&
      !isDeveloperGuestRow(exactGuests[0]) &&
      !isMonikaGuestRow(exactGuests[0])
        ? exactGuests[0]
        : null;
    let ambiguousFirstName = false;

    if (!guestRow || guestRow.tier === 'unknown') {
      const allGuestRows = (await db.select().from(guests)).filter(
        (r) => !isDeveloperGuestRow(r) && !isMonikaGuestRow(r)
      );
      const { match, ambiguousFirstName: isAmbiguous } = findMatchingGuestRow(
        allGuestRows,
        cleaned
      );
      if (match) {
        guestRow = match;
      } else if (!guestRow && isAmbiguous) {
        ambiguousFirstName = true;
      }
    }

    if (guestRow && !guestRow.inviteCode) {
      const assignedCode = await generateUniqueInviteCode(guestRow.id);
      const [patched] = await db
        .update(guests)
        .set({ inviteCode: assignedCode })
        .where(eq(guests.id, guestRow.id))
        .returning();
      if (patched) guestRow = patched;
    }

    if (guestRow && guestRow.tier === 'whitelist') {
      guestRow = await ensureGuestBackupCodeRow(guestRow);
    }

    const resolvedPostCount = guestRow ? await getGuestPostCount(guestRow.id) : 0;

    if (guestRow && guestRow.tier === 'whitelist') {
      const dto = serializeGuest(guestRow, resolvedPostCount, true);
      if (dto.hasPasscode && !isDeveloperGuestRow(guestRow)) {
        return {
          status: 'whitelist',
          queriedName: guestRow.fullName,
          passcodeGate: true,
          guest: {
            ...dto,
            backupCode: undefined,
            adminMessage: null,
            developerMessage: null,
            developerPopupHeadline: null,
          },
          surveyResponse: null,
          pendingRequest: null,
        };
      }

      let responseRow: typeof surveyResponses.$inferSelect | null = null;
      if (guestRow.surveySubmitted) {
        const resp = await db
          .select()
          .from(surveyResponses)
          .where(eq(surveyResponses.guestId, guestRow.id))
          .limit(1);
        responseRow = resp[0] ?? null;
      }

      return {
        status: 'whitelist',
        queriedName: guestRow.fullName,
        requiresPasscodeSetup: Boolean(dto.needsPasscodeSetup),
        guest: dto,
        surveyResponse: responseRow ? serializeSurvey(responseRow) : null,
        pendingRequest: null,
      };
    }

    if (guestRow && guestRow.tier === 'blacklist') {
      return {
        status: 'blacklist',
        queriedName: guestRow.fullName,
        guest: serializeGuest(guestRow, resolvedPostCount),
        surveyResponse: null,
        pendingRequest: null,
      };
    }

    const reqRows = await db
      .select()
      .from(accessRequests)
      .where(eq(accessRequests.normalizedName, normalized))
      .orderBy(desc(accessRequests.createdAt))
      .limit(1);

    let latestReq: typeof accessRequests.$inferSelect | null = reqRows[0] ?? null;
    if (!latestReq) {
      const queryCanonical = tokenizeCanonicalName(cleaned).join(' ');
      if (queryCanonical) {
        const pendingReqs = await db
          .select()
          .from(accessRequests)
          .where(eq(accessRequests.status, 'pending'))
          .orderBy(desc(accessRequests.createdAt));
        latestReq =
          pendingReqs.find(
            (r) => tokenizeCanonicalName(r.guestName).join(' ') === queryCanonical
          ) ?? null;
      }
    }

    return {
      status: 'unknown',
      queriedName: guestRow ? guestRow.fullName : cleaned,
      ambiguousFirstName,
      guest: guestRow ? serializeGuest(guestRow, resolvedPostCount) : null,
      surveyResponse: null,
      pendingRequest: latestReq && latestReq.status === 'pending' ? serializeRequest(latestReq) : null,
    };
  } catch (error) {
    console.error('Database query failed in lookupGuestByName:', error);
    throw new Error('Unable to verify guest identity right now.', { cause: error });
  }
}

export async function submitGuestSurvey(input: {
  guestId: number;
  attending: boolean;
  absenceReason?: string;
  partySize?: number;
  attendanceScope?: string;
  dietaryNotes?: string;
  songRequest?: string;
  coupleMessage?: string;
}): Promise<{ guest: GuestDTO; response: SurveyWithGuestDTO }> {
  try {
    await ensureSeeded();

    return await db.transaction(async (tx) => {
      const existingGuests = await tx
        .select()
        .from(guests)
        .where(eq(guests.id, input.guestId))
        .limit(1);

      const guestRow = existingGuests[0];
      if (!guestRow) {
        throw new Error('GUEST_NOT_FOUND');
      }
      if (guestRow.tier !== 'whitelist') {
        throw new Error('GUEST_NOT_WHITELISTED');
      }
      if (guestRow.surveySubmitted) {
        throw new Error('SURVEY_ALREADY_SUBMITTED');
      }

      const [responseRow] = await tx
        .insert(surveyResponses)
        .values({
          guestId: guestRow.id,
          attending: input.attending,
          absenceReason: input.attending ? null : (input.absenceReason?.trim() || null),
          partySize: input.attending ? (input.partySize ?? 1) : null,
          attendanceScope: input.attending
            ? (input.attendanceScope?.trim() || 'Ceremony & Reception')
            : null,
          dietaryNotes: input.attending ? (input.dietaryNotes?.trim() || null) : null,
          songRequest: input.attending ? (input.songRequest?.trim() || null) : null,
          coupleMessage: input.coupleMessage?.trim() || null,
        })
        .returning();

      const [updatedGuest] = await tx
        .update(guests)
        .set({
          surveySubmitted: true,
          updatedAt: new Date(),
        })
        .where(eq(guests.id, guestRow.id))
        .returning();

      const postCount = await getGuestPostCount(updatedGuest.id);
      return {
        guest: serializeGuest(updatedGuest, postCount),
        response: {
          ...serializeSurvey(responseRow),
          guestName: isDeveloperGuestRow(updatedGuest)
            ? DEVELOPER_PUBLIC_LABEL
            : updatedGuest.fullName,
          guestTier: updatedGuest.tier as GuestTier,
        },
      };
    });
  } catch (error: any) {
    if (
      error?.message === 'GUEST_NOT_FOUND' ||
      error?.message === 'GUEST_NOT_WHITELISTED' ||
      error?.message === 'SURVEY_ALREADY_SUBMITTED'
    ) {
      throw error;
    }
    console.error('Database query failed in submitGuestSurvey:', error);
    throw new Error('Failed to record your RSVP response.', { cause: error });
  }
}

export async function submitAccessRequest(input: {
  guestName: string;
  note?: string;
}): Promise<{ request: AccessRequestDTO; guest: GuestDTO }> {
  try {
    await ensureSeeded();
    const cleaned = cleanDisplayName(input.guestName);
    const normalized = normalizeGuestName(cleaned);

    if (normalized === 'monika' || normalized.startsWith('monika:')) {
      throw new Error('GUEST_RESTRICTED');
    }

    return await db.transaction(async (tx) => {
      const existingGuest = await tx
        .select()
        .from(guests)
        .where(eq(guests.normalizedName, normalized))
        .limit(1);

      if (existingGuest[0]?.tier === 'whitelist') {
        throw new Error('ALREADY_WHITELISTED');
      }
      if (existingGuest[0]?.tier === 'blacklist') {
        throw new Error('GUEST_RESTRICTED');
      }

      const existingReqs = await tx
        .select()
        .from(accessRequests)
        .where(eq(accessRequests.normalizedName, normalized))
        .orderBy(desc(accessRequests.createdAt))
        .limit(1);

      if (existingReqs[0]?.status === 'pending') {
        throw new Error('REQUEST_ALREADY_PENDING');
      }

      let guestRow = existingGuest[0];
      if (!guestRow) {
        const inviteCode = await generateUniqueInviteCode();
        const [insertedGuest] = await tx
          .insert(guests)
          .values({
            fullName: cleaned,
            normalizedName: normalized,
            inviteCode,
            tier: 'unknown',
            surveySubmitted: false,
          })
          .returning();
        guestRow = insertedGuest;
      }

      const [requestRow] = await tx
        .insert(accessRequests)
        .values({
          guestName: cleaned,
          normalizedName: normalized,
          note: input.note?.trim() || null,
          status: 'pending',
        })
        .returning();

      return {
        request: serializeRequest(requestRow),
        guest: serializeGuest(guestRow),
      };
    });
  } catch (error: any) {
    if (
      error?.message === 'ALREADY_WHITELISTED' ||
      error?.message === 'GUEST_RESTRICTED' ||
      error?.message === 'REQUEST_ALREADY_PENDING'
    ) {
      throw error;
    }
    console.error('Database query failed in submitAccessRequest:', error);
    throw new Error('Failed to submit invitation access request.', { cause: error });
  }
}

export async function getAdminSnapshot(): Promise<AdminSnapshotDTO> {
  try {
    await ensureSeeded();
    await ensureMissingInviteCodes();

    const [guestRows, requestRows, responseRows, postCountMap] = await Promise.all([
      db.select().from(guests).orderBy(desc(guests.updatedAt)),
      db.select().from(accessRequests).orderBy(desc(accessRequests.createdAt)),
      db
        .select({
          response: surveyResponses,
          guestName: guests.fullName,
          guestInviteCode: guests.inviteCode,
          guestTier: guests.tier,
        })
        .from(surveyResponses)
        .innerJoin(guests, eq(surveyResponses.guestId, guests.id))
        .orderBy(desc(surveyResponses.submittedAt)),
      getGuestPostCountMap(),
    ]);

    const visibleGuestRows = guestRows.filter((row) => !isMonikaGuestRow(row));
    const serializedGuests = visibleGuestRows.map((row) =>
      serializeGuest(row, postCountMap.get(row.id) ?? 0)
    );
    const serializedRequests = requestRows.map(serializeRequest);
    const serializedResponses: SurveyWithGuestDTO[] = responseRows
      .filter((r) => r.guestInviteCode !== MONIKA_INVITE_CODE)
      .map((r) => ({
        ...serializeSurvey(r.response),
        guestName:
          r.guestInviteCode === DEVELOPER_INVITE_CODE ? DEVELOPER_PUBLIC_LABEL : r.guestName,
        guestTier: r.guestTier as GuestTier,
      }));

    const stats: AdminStatsDTO = {
      totalInvited: serializedGuests.filter((g) => g.tier === 'whitelist').length,
      confirmedAttending: serializedResponses.filter((r) => r.attending).length,
      declined: serializedResponses.filter((r) => !r.attending).length,
      pendingRequests: serializedRequests.filter((r) => r.status === 'pending').length,
    };

    return {
      guests: serializedGuests,
      requests: serializedRequests,
      responses: serializedResponses,
      stats,
    };
  } catch (error) {
    console.error('Database query failed in getAdminSnapshot:', error);
    throw new Error('Failed to load guest management data.', { cause: error });
  }
}

export function isValidFourDigitPasscode(code: string): boolean {
  return /^\d{4}$/.test(code.trim());
}

export function generateRandomFourDigitPasscode(): string {
  return String(crypto.randomInt(1000, 10000));
}

export async function createOrUpdateGuest(input: {
  fullName: string;
  tier: GuestTier;
  role?: GuestRole;
  inviteCode?: string | null;
  adminMessage?: string | null;
  passcode?: string | null;
  bypassPasscode?: boolean;
}): Promise<GuestDTO> {
  try {
    await ensureSeeded();
    const cleaned = cleanDisplayName(input.fullName);
    const normalized = normalizeGuestName(cleaned);
    if (normalized === 'monika' || normalized.startsWith('monika:')) {
      throw new Error('GUEST_RESTRICTED');
    }

    const existing = await db
      .select()
      .from(guests)
      .where(eq(guests.normalizedName, normalized))
      .limit(1);

    const targetId = existing[0]?.id;
    const assignedCode = input.inviteCode?.trim()
      ? await validateOrAssignInviteCode(input.inviteCode, targetId)
      : existing[0]?.inviteCode || (await generateUniqueInviteCode(targetId));

    const resolvedRole: GuestRole =
      input.role && ['normal', 'vip', 'admin', 'developer'].includes(input.role)
        ? input.role
        : (existing[0]?.role as GuestRole) || 'normal';

    let assignedPasscode: string | null = null;
    let nextPasscodeHash = existing[0]?.passcodeHash ?? null;
    let nextPasscodeBypassed = existing[0]?.passcodeBypassed ?? false;
    let nextPasscodeAck = existing[0]?.passcodeAck ?? false;
    let nextPasscodeUpdatedAt = existing[0]?.passcodeUpdatedAt ?? null;

    const requestedPin = typeof input.passcode === 'string' ? input.passcode.trim() : '';
    if (requestedPin) {
      if (!isValidFourDigitPasscode(requestedPin)) {
        throw new Error('INVALID_FOUR_DIGIT_PASSCODE');
      }
      assignedPasscode = requestedPin;
      nextPasscodeHash = hashPasscode(requestedPin);
      nextPasscodeBypassed = false;
      nextPasscodeAck = true;
      nextPasscodeUpdatedAt = new Date();
    } else if (!existing[0]) {
      if (input.bypassPasscode) {
        nextPasscodeHash = null;
        nextPasscodeBypassed = true;
        nextPasscodeAck = false;
        nextPasscodeUpdatedAt = new Date();
      } else {
        // Newly added whitelist guests choose their own 4-digit passcode on first sign-in
        nextPasscodeHash = null;
        nextPasscodeBypassed = false;
        nextPasscodeAck = false;
        nextPasscodeUpdatedAt = null;
      }
    } else if (input.bypassPasscode) {
      nextPasscodeHash = null;
      nextPasscodeBypassed = true;
      nextPasscodeAck = false;
      nextPasscodeUpdatedAt = new Date();
    }

    const [row] = await db
      .insert(guests)
      .values({
        fullName: cleaned,
        normalizedName: normalized,
        inviteCode: assignedCode,
        role: resolvedRole,
        tier: input.tier,
        adminMessage: input.adminMessage?.trim() || null,
        passcodeHash: nextPasscodeHash,
        passcodeBypassed: nextPasscodeBypassed,
        passcodeAck: nextPasscodeAck,
        passcodeUpdatedAt: nextPasscodeUpdatedAt,
        surveySubmitted: false,
      })
      .onConflictDoUpdate({
        target: guests.normalizedName,
        set: {
          fullName: cleaned,
          inviteCode: assignedCode,
          role: resolvedRole,
          tier: input.tier,
          adminMessage: input.adminMessage?.trim() || null,
          ...(requestedPin || input.bypassPasscode
            ? {
                passcodeHash: nextPasscodeHash,
                passcodeBypassed: nextPasscodeBypassed,
                passcodeAck: nextPasscodeAck,
                passcodeUpdatedAt: nextPasscodeUpdatedAt,
              }
            : {}),
          updatedAt: new Date(),
        },
      })
      .returning();

    if (input.tier === 'whitelist') {
      await db
        .update(accessRequests)
        .set({
          status: 'approved',
          reviewedAt: new Date(),
        })
        .where(
          and(
            eq(accessRequests.normalizedName, normalized),
            eq(accessRequests.status, 'pending')
          )
        );
    }

    const dto = serializeGuest(row, await getGuestPostCount(row.id));
    return assignedPasscode ? { ...dto, assignedPasscode } : dto;
  } catch (error: any) {
    if (
      error?.message === 'INVALID_INVITE_CODE' ||
      error?.message === 'INVITE_CODE_TAKEN' ||
      error?.message === 'GUEST_RESTRICTED' ||
      error?.message === 'INVALID_FOUR_DIGIT_PASSCODE'
    ) {
      throw error;
    }
    console.error('Database query failed in createOrUpdateGuest:', error);
    throw new Error('Failed to save guest record.', { cause: error });
  }
}

export async function updateGuestById(
  guestId: number,
  updates: {
    fullName?: string;
    tier?: GuestTier;
    role?: GuestRole;
    inviteCode?: string;
    adminMessage?: string | null;
    developerMessage?: string | null;
    developerMessageMode?: 'message' | 'popup';
    developerPopupHeadline?: string | null;
  }
): Promise<GuestDTO | null> {
  try {
    await ensureSeeded();
    const existing = await db.select().from(guests).where(eq(guests.id, guestId)).limit(1);
    if (!existing[0]) return null;

    const isDev = isDeveloperGuestRow(existing[0]);
    const isMonika = isMonikaGuestRow(existing[0]);
    const lockedIdentity = isDev || isMonika;
    const nextFullName = lockedIdentity
      ? existing[0].fullName
      : updates.fullName
        ? cleanDisplayName(updates.fullName)
        : existing[0].fullName;
    const nextNormalized = lockedIdentity ? existing[0].normalizedName : normalizeGuestName(nextFullName);
    const nextInviteCode = lockedIdentity
      ? existing[0].inviteCode
      : updates.inviteCode !== undefined
        ? await validateOrAssignInviteCode(updates.inviteCode, guestId)
        : existing[0].inviteCode || (await generateUniqueInviteCode(guestId));

    const nextRole = lockedIdentity
      ? 'developer'
      : updates.role && ['normal', 'vip', 'admin', 'developer'].includes(updates.role)
        ? updates.role
        : existing[0].role;

    const nextMode: 'message' | 'popup' =
      updates.developerMessageMode !== undefined
        ? updates.developerMessageMode === 'popup'
          ? 'popup'
          : 'message'
        : existing[0].developerMessageMode === 'popup'
          ? 'popup'
          : 'message';

    let nextHeadline =
      updates.developerPopupHeadline !== undefined
        ? typeof updates.developerPopupHeadline === 'string'
          ? updates.developerPopupHeadline.trim().slice(0, 160) || null
          : null
        : existing[0].developerPopupHeadline;

    if (nextMode === 'message' && updates.developerMessageMode === 'message') {
      nextHeadline = null;
    }

    let nextDeveloperMessage = existing[0].developerMessage;
    let nextDeveloperMessageAt = existing[0].developerMessageAt;
    if (updates.developerMessage !== undefined || updates.developerPopupHeadline !== undefined) {
      const cleanedDevMsg =
        updates.developerMessage !== undefined
          ? typeof updates.developerMessage === 'string'
            ? updates.developerMessage.trim().slice(0, 1500)
            : ''
          : (existing[0].developerMessage || '').trim();
      const hasAnyDevContent = Boolean(cleanedDevMsg || (nextMode === 'popup' && nextHeadline));
      if (!hasAnyDevContent && (existing[0].developerMessage?.trim() || existing[0].developerPopupHeadline?.trim())) {
        await archiveToRecoveryBin({
          itemType: 'message',
          itemLabel: `Developer Message · ${existing[0].fullName}`,
          summary: (existing[0].developerPopupHeadline || existing[0].developerMessage || '').slice(0, 120),
          payload: {
            kind: 'guest_dev_msg',
            guestId,
            guestName: existing[0].fullName,
            message: existing[0].developerMessage || '',
            mode: existing[0].developerMessageMode === 'popup' ? 'popup' : 'message',
            headline: existing[0].developerPopupHeadline ?? null,
            developerMessageAt: existing[0].developerMessageAt?.toISOString() ?? null,
          },
          deletedBy: 'Admin',
        });
      }
      nextDeveloperMessage = cleanedDevMsg || null;
      nextDeveloperMessageAt = hasAnyDevContent ? new Date() : null;
      if (!hasAnyDevContent) {
        nextHeadline = null;
      }
    }

    const nextAdminMessage =
      updates.adminMessage !== undefined
        ? updates.adminMessage?.trim() || null
        : existing[0].adminMessage;

    if (
      updates.adminMessage !== undefined &&
      !nextAdminMessage &&
      existing[0].adminMessage?.trim()
    ) {
      await archiveToRecoveryBin({
        itemType: 'message',
        itemLabel: `Organizer Message · ${existing[0].fullName}`,
        summary: existing[0].adminMessage.slice(0, 120),
        payload: {
          kind: 'guest_admin_msg',
          guestId,
          guestName: existing[0].fullName,
          message: existing[0].adminMessage,
        },
        deletedBy: 'Admin',
      });
    }

    const [updated] = await db
      .update(guests)
      .set({
        fullName: nextFullName,
        normalizedName: nextNormalized,
        inviteCode: nextInviteCode,
        role: nextRole,
        tier: updates.tier ?? existing[0].tier,
        adminMessage: nextAdminMessage,
        developerMessage: nextDeveloperMessage,
        developerMessageAt: nextDeveloperMessageAt,
        developerMessageMode: nextMode,
        developerPopupHeadline: nextHeadline,
        updatedAt: new Date(),
      })
      .where(eq(guests.id, guestId))
      .returning();

    return updated ? serializeGuest(updated, await getGuestPostCount(updated.id)) : null;
  } catch (error: any) {
    if (error?.message === 'INVALID_INVITE_CODE' || error?.message === 'INVITE_CODE_TAKEN') {
      throw error;
    }
    console.error('Database query failed in updateGuestById:', error);
    throw new Error('Failed to update guest record.', { cause: error });
  }
}

export async function listGuestsForDeveloper(): Promise<GuestDTO[]> {
  try {
    await ensureSeeded();
    const [guestRows, postCountMap] = await Promise.all([
      db.select().from(guests).orderBy(desc(guests.updatedAt)),
      getGuestPostCountMap(),
    ]);
    return guestRows
      .filter((row) => !isMonikaGuestRow(row))
      .map((row) => serializeGuest(row, postCountMap.get(row.id) ?? 0));
  } catch (error) {
    console.error('Database query failed in listGuestsForDeveloper:', error);
    throw new Error('Failed to load guest list.', { cause: error });
  }
}

export async function updateGuestDeveloperMessage(
  guestId: number,
  message: string | null,
  actorLabel = 'Developer',
  options?: {
    mode?: 'message' | 'popup';
    headline?: string | null;
  }
): Promise<GuestDTO | null> {
  try {
    await ensureSeeded();
    const existing = await db.select().from(guests).where(eq(guests.id, guestId)).limit(1);
    if (!existing[0]) return null;
    const mode: 'message' | 'popup' = options?.mode === 'popup' ? 'popup' : 'message';
    const cleaned = typeof message === 'string' ? message.trim().slice(0, 1500) : '';
    const cleanedHeadline =
      mode === 'popup' && typeof options?.headline === 'string'
        ? options.headline.trim().slice(0, 160)
        : '';

    const hasAnyContent = Boolean(cleaned || cleanedHeadline);
    if (
      !hasAnyContent &&
      (existing[0].developerMessage?.trim() || existing[0].developerPopupHeadline?.trim())
    ) {
      await archiveToRecoveryBin({
        itemType: 'message',
        itemLabel: `Developer Message · ${existing[0].fullName}`,
        summary: (existing[0].developerPopupHeadline || existing[0].developerMessage || '').slice(0, 120),
        payload: {
          kind: 'guest_dev_msg',
          guestId,
          guestName: existing[0].fullName,
          message: existing[0].developerMessage || '',
          mode: existing[0].developerMessageMode === 'popup' ? 'popup' : 'message',
          headline: existing[0].developerPopupHeadline ?? null,
          developerMessageAt: existing[0].developerMessageAt?.toISOString() ?? null,
        },
        deletedBy: actorLabel,
      });
    }
    const now = new Date();
    const [updated] = await db
      .update(guests)
      .set({
        developerMessage: cleaned || null,
        developerMessageMode: hasAnyContent ? mode : 'message',
        developerPopupHeadline: hasAnyContent && mode === 'popup' ? cleanedHeadline || null : null,
        developerMessageAt: hasAnyContent ? now : null,
        updatedAt: now,
      })
      .where(eq(guests.id, guestId))
      .returning();
    return updated ? serializeGuest(updated, await getGuestPostCount(updated.id)) : null;
  } catch (error) {
    console.error('Database query failed in updateGuestDeveloperMessage:', error);
    throw new Error('Failed to send developer message.', { cause: error });
  }
}

export async function regenerateGuestInviteCode(guestId: number): Promise<GuestDTO | null> {
  try {
    await ensureSeeded();
    const existing = await db.select().from(guests).where(eq(guests.id, guestId)).limit(1);
    if (!existing[0]) return null;
    const postCount = await getGuestPostCount(existing[0].id);
    if (isDeveloperGuestRow(existing[0]) || isMonikaGuestRow(existing[0])) {
      return serializeGuest(existing[0], postCount);
    }

    const freshCode = await generateUniqueInviteCode(guestId);
    const [updated] = await db
      .update(guests)
      .set({
        inviteCode: freshCode,
        updatedAt: new Date(),
      })
      .where(eq(guests.id, guestId))
      .returning();

    return updated ? serializeGuest(updated, postCount) : null;
  } catch (error) {
    console.error('Database query failed in regenerateGuestInviteCode:', error);
    throw new Error('Failed to regenerate 6-digit invitation code.', { cause: error });
  }
}

export async function deleteGuestById(guestId: number, deletedBy = 'Admin'): Promise<boolean> {
  try {
    await ensureSeeded();
    const existingPre = await db.select().from(guests).where(eq(guests.id, guestId)).limit(1);
    if (
      existingPre[0] &&
      !isDeveloperGuestRow(existingPre[0]) &&
      !isMonikaGuestRow(existingPre[0])
    ) {
      const ensuredPre = await ensureGuestBackupCodeRow(existingPre[0]);
      await syncAccountBackupSnapshot(ensuredPre);
    }

    return await db.transaction(async (tx) => {
      const existing = await tx.select().from(guests).where(eq(guests.id, guestId)).limit(1);
      const guestRow = existing[0];
      if (!guestRow || isDeveloperGuestRow(guestRow) || isMonikaGuestRow(guestRow)) {
        return false;
      }

      const [surveyRows, requestRows] = await Promise.all([
        tx.select().from(surveyResponses).where(eq(surveyResponses.guestId, guestId)).limit(1),
        tx
          .select()
          .from(accessRequests)
          .where(eq(accessRequests.normalizedName, guestRow.normalizedName)),
      ]);

      const expiresAt = new Date(Date.now() + RECOVERY_WINDOW_MS);
      await tx.insert(recoveryBin).values({
        itemType: 'guest',
        itemLabel: guestRow.fullName,
        summary: `Role: ${guestRow.role} · Status: ${guestRow.tier} · Code: ${guestRow.inviteCode || 'none'}`,
        payloadJson: JSON.stringify({
          kind: 'guest',
          guest: {
            id: guestRow.id,
            fullName: guestRow.fullName,
            normalizedName: guestRow.normalizedName,
            inviteCode: guestRow.inviteCode,
            role: guestRow.role,
            avatarData: guestRow.avatarData,
            codeUpdatedAt: guestRow.codeUpdatedAt?.toISOString() ?? null,
            linkClicks: guestRow.linkClicks,
            lastLinkUsedAt: guestRow.lastLinkUsedAt?.toISOString() ?? null,
            tier: guestRow.tier,
            adminMessage: guestRow.adminMessage,
            developerMessage: guestRow.developerMessage,
            developerMessageAt: guestRow.developerMessageAt?.toISOString() ?? null,
            developerMessageMode: guestRow.developerMessageMode,
            developerPopupHeadline: guestRow.developerPopupHeadline,
            passcodeHash: guestRow.passcodeHash,
            passcodeBypassed: guestRow.passcodeBypassed,
            passcodeAck: guestRow.passcodeAck,
            passcodeUpdatedAt: guestRow.passcodeUpdatedAt?.toISOString() ?? null,
            surveySubmitted: guestRow.surveySubmitted,
            createdAt: guestRow.createdAt.toISOString(),
            updatedAt: guestRow.updatedAt.toISOString(),
          },
          surveyResponse: surveyRows[0]
            ? {
                attending: surveyRows[0].attending,
                absenceReason: surveyRows[0].absenceReason,
                partySize: surveyRows[0].partySize,
                attendanceScope: surveyRows[0].attendanceScope,
                dietaryNotes: surveyRows[0].dietaryNotes,
                songRequest: surveyRows[0].songRequest,
                coupleMessage: surveyRows[0].coupleMessage,
                submittedAt: surveyRows[0].submittedAt.toISOString(),
              }
            : null,
          accessRequests: requestRows.map((r) => ({
            guestName: r.guestName,
            normalizedName: r.normalizedName,
            note: r.note,
            status: r.status,
            reviewedAt: r.reviewedAt?.toISOString() ?? null,
            createdAt: r.createdAt.toISOString(),
          })),
        }),
        deletedBy,
        expiresAt,
      });

      const deleted = await tx
        .delete(guests)
        .where(eq(guests.id, guestId))
        .returning({ id: guests.id });
      return deleted.length > 0;
    });
  } catch (error) {
    console.error('Database query failed in deleteGuestById:', error);
    throw new Error('Failed to remove guest record.', { cause: error });
  }
}

export async function resolveAccessRequest(input: {
  requestId: number;
  action: 'approve' | 'reject';
  adminMessage?: string;
}): Promise<{ request: AccessRequestDTO; guest: GuestDTO | null } | null> {
  try {
    await ensureSeeded();

    return await db.transaction(async (tx) => {
      const existing = await tx
        .select()
        .from(accessRequests)
        .where(eq(accessRequests.id, input.requestId))
        .limit(1);

      const reqRow = existing[0];
      if (!reqRow) return null;

      const nextStatus: RequestStatus = input.action === 'approve' ? 'approved' : 'rejected';

      const [updatedReq] = await tx
        .update(accessRequests)
        .set({
          status: nextStatus,
          reviewedAt: new Date(),
        })
        .where(eq(accessRequests.id, reqRow.id))
        .returning();

      let guestDTO: GuestDTO | null = null;
      if (input.action === 'approve') {
        const existingGuest = await tx
          .select()
          .from(guests)
          .where(eq(guests.normalizedName, reqRow.normalizedName))
          .limit(1);
        const inviteCode =
          existingGuest[0]?.inviteCode || (await generateUniqueInviteCode(existingGuest[0]?.id));

        const [upsertedGuest] = await tx
          .insert(guests)
          .values({
            fullName: reqRow.guestName,
            normalizedName: reqRow.normalizedName,
            inviteCode,
            tier: 'whitelist',
            adminMessage: null,
            surveySubmitted: false,
          })
          .onConflictDoUpdate({
            target: guests.normalizedName,
            set: {
              inviteCode,
              tier: 'whitelist',
              updatedAt: new Date(),
            },
          })
          .returning();

        guestDTO = serializeGuest(upsertedGuest);
      } else {
        const existingGuest = await tx
          .select()
          .from(guests)
          .where(eq(guests.normalizedName, reqRow.normalizedName))
          .limit(1);

        if (existingGuest[0]) {
          const [updatedGuest] = await tx
            .update(guests)
            .set({
              tier: input.adminMessage ? 'blacklist' : existingGuest[0].tier,
              adminMessage: input.adminMessage?.trim() || existingGuest[0].adminMessage,
              updatedAt: new Date(),
            })
            .where(eq(guests.id, existingGuest[0].id))
            .returning();
          guestDTO = serializeGuest(updatedGuest);
        }
      }

      return {
        request: serializeRequest(updatedReq),
        guest: guestDTO,
      };
    });
  } catch (error) {
    console.error('Database query failed in resolveAccessRequest:', error);
    throw new Error('Failed to process access request.', { cause: error });
  }
}

function parseCreditsJson(raw: string | null | undefined): CreditEntryDTO[] {
  if (!raw) return DEFAULT_CREDITS;
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return DEFAULT_CREDITS;
    const valid = parsed
      .filter(
        (item): item is CreditEntryDTO =>
          Boolean(item) &&
          typeof item === 'object' &&
          typeof item.role === 'string' &&
          typeof item.names === 'string'
      )
      .map((item, idx) => ({
        id: typeof item.id === 'string' && item.id.trim() ? item.id.trim() : `credit-${idx + 1}`,
        role: item.role.trim(),
        names: item.names.trim(),
      }))
      .filter((item) => item.role.length > 0 || item.names.length > 0);
    return valid.length > 0 ? valid : DEFAULT_CREDITS;
  } catch {
    return DEFAULT_CREDITS;
  }
}

function parseFacebookContactsJson(raw: string | null | undefined): FacebookContactDTO[] {
  if (!raw) return DEFAULT_FACEBOOK_CONTACTS;
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return DEFAULT_FACEBOOK_CONTACTS;
    const valid = parsed
      .filter(
        (item): item is FacebookContactDTO =>
          Boolean(item) &&
          typeof item === 'object' &&
          typeof item.name === 'string' &&
          typeof item.url === 'string'
      )
      .map((item, idx) => ({
        id: typeof item.id === 'string' && item.id.trim() ? item.id.trim() : `fb-${idx + 1}`,
        name: item.name.trim(),
        roleNote: typeof item.roleNote === 'string' && item.roleNote.trim() ? item.roleNote.trim() : undefined,
        url: item.url.trim(),
      }))
      .filter((item) => item.name.length > 0 && item.url.length > 0);
    return valid.length > 0 ? valid : DEFAULT_FACEBOOK_CONTACTS;
  } catch {
    return DEFAULT_FACEBOOK_CONTACTS;
  }
}

function serializeSettings(row: typeof weddingSettings.$inferSelect): WeddingSettingsDTO {
  return {
    eyebrowText: row.eyebrowText,
    partnerNames: row.partnerNames,
    eventDate: row.eventDate,
    venueName: row.venueName,
    venueLocation: row.venueLocation,
    footerVenueLine: row.footerVenueLine,
    invitationQuote: row.invitationQuote,
    loginKicker: row.loginKicker,
    loginHeading: row.loginHeading,
    loginSubtext: row.loginSubtext,
    loginCtaLabel: row.loginCtaLabel,
    backgroundColor: row.backgroundColor,
    cardColor: row.cardColor,
    accentColor: row.accentColor,
    textColor: row.textColor,
    petalColor: row.petalColor,
    frontPhotoData: row.frontPhotoData ?? null,
    venuePhotoData: row.venuePhotoData ?? null,
    credits: parseCreditsJson(row.creditsJson),
    facebookContacts: parseFacebookContactsJson(row.facebookContactsJson),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function toSettingsDbValues(s: Omit<WeddingSettingsDTO, 'updatedAt'>) {
  return {
    eyebrowText: s.eyebrowText,
    partnerNames: s.partnerNames,
    eventDate: s.eventDate,
    venueName: s.venueName,
    venueLocation: s.venueLocation,
    footerVenueLine: s.footerVenueLine,
    invitationQuote: s.invitationQuote,
    loginKicker: s.loginKicker,
    loginHeading: s.loginHeading,
    loginSubtext: s.loginSubtext,
    loginCtaLabel: s.loginCtaLabel,
    backgroundColor: s.backgroundColor,
    cardColor: s.cardColor,
    accentColor: s.accentColor,
    textColor: s.textColor,
    petalColor: s.petalColor,
    frontPhotoData: s.frontPhotoData,
    venuePhotoData: s.venuePhotoData,
    creditsJson: JSON.stringify(s.credits),
    facebookContactsJson: JSON.stringify(s.facebookContacts),
  };
}

export async function getWeddingSettings(): Promise<WeddingSettingsDTO> {
  try {
    const existing = await db
      .select()
      .from(weddingSettings)
      .where(eq(weddingSettings.key, 'default'))
      .limit(1);

    if (existing[0]) {
      return serializeSettings(existing[0]);
    }

    const [inserted] = await db
      .insert(weddingSettings)
      .values({
        key: 'default',
        ...toSettingsDbValues(DEFAULT_WEDDING_SETTINGS),
      })
      .onConflictDoNothing({ target: weddingSettings.key })
      .returning();

    if (inserted) {
      return serializeSettings(inserted);
    }

    const fallback = await db
      .select()
      .from(weddingSettings)
      .where(eq(weddingSettings.key, 'default'))
      .limit(1);

    return serializeSettings(fallback[0]);
  } catch (error) {
    console.error('Database query failed in getWeddingSettings:', error);
    throw new Error('Failed to load wedding invitation settings.', { cause: error });
  }
}

export async function updateWeddingSettings(
  updates: Partial<Omit<WeddingSettingsDTO, 'updatedAt'>>
): Promise<WeddingSettingsDTO> {
  try {
    const current = await getWeddingSettings();
    const merged: Omit<WeddingSettingsDTO, 'updatedAt'> = {
      eyebrowText: updates.eyebrowText ?? current.eyebrowText,
      partnerNames: updates.partnerNames ?? current.partnerNames,
      eventDate: updates.eventDate ?? current.eventDate,
      venueName: updates.venueName ?? current.venueName,
      venueLocation: updates.venueLocation ?? current.venueLocation,
      footerVenueLine: updates.footerVenueLine ?? current.footerVenueLine,
      invitationQuote: updates.invitationQuote ?? current.invitationQuote,
      loginKicker: updates.loginKicker ?? current.loginKicker,
      loginHeading: updates.loginHeading ?? current.loginHeading,
      loginSubtext: updates.loginSubtext ?? current.loginSubtext,
      loginCtaLabel: updates.loginCtaLabel ?? current.loginCtaLabel,
      backgroundColor: updates.backgroundColor ?? current.backgroundColor,
      cardColor: updates.cardColor ?? current.cardColor,
      accentColor: updates.accentColor ?? current.accentColor,
      textColor: updates.textColor ?? current.textColor,
      petalColor: updates.petalColor ?? current.petalColor,
      frontPhotoData:
        updates.frontPhotoData !== undefined ? updates.frontPhotoData : current.frontPhotoData,
      venuePhotoData:
        updates.venuePhotoData !== undefined ? updates.venuePhotoData : current.venuePhotoData,
      credits: updates.credits !== undefined ? updates.credits : current.credits,
      facebookContacts:
        updates.facebookContacts !== undefined
          ? updates.facebookContacts
          : current.facebookContacts,
    };

    const dbPayload = {
      ...toSettingsDbValues(merged),
      updatedAt: new Date(),
    };

    const [updated] = await db
      .insert(weddingSettings)
      .values({
        key: 'default',
        ...dbPayload,
      })
      .onConflictDoUpdate({
        target: weddingSettings.key,
        set: dbPayload,
      })
      .returning();

    return serializeSettings(updated);
  } catch (error) {
    console.error('Database query failed in updateWeddingSettings:', error);
    throw new Error('Failed to update wedding invitation settings.', { cause: error });
  }
}

export async function resetWeddingSettings(): Promise<WeddingSettingsDTO> {
  try {
    const dbPayload = {
      ...toSettingsDbValues(DEFAULT_WEDDING_SETTINGS),
      updatedAt: new Date(),
    };

    const [resetRow] = await db
      .insert(weddingSettings)
      .values({
        key: 'default',
        ...dbPayload,
      })
      .onConflictDoUpdate({
        target: weddingSettings.key,
        set: dbPayload,
      })
      .returning();

    return serializeSettings(resetRow);
  } catch (error) {
    console.error('Database query failed in resetWeddingSettings:', error);
    throw new Error('Failed to reset wedding invitation settings.', { cause: error });
  }
}

export async function getAdminPasscodeHash(): Promise<string | null> {
  try {
    const existing = await db
      .select({ adminPasscodeHash: weddingSettings.adminPasscodeHash })
      .from(weddingSettings)
      .where(eq(weddingSettings.key, 'default'))
      .limit(1);
    return existing[0]?.adminPasscodeHash ?? null;
  } catch (error) {
    console.error('Database query failed in getAdminPasscodeHash:', error);
    throw new Error('Failed to verify admin credentials.', { cause: error });
  }
}

export async function setAdminPasscodeHash(hash: string): Promise<void> {
  try {
    await getWeddingSettings();
    await db
      .update(weddingSettings)
      .set({
        adminPasscodeHash: hash,
        updatedAt: new Date(),
      })
      .where(eq(weddingSettings.key, 'default'));
  } catch (error) {
    console.error('Database query failed in setAdminPasscodeHash:', error);
    throw new Error('Failed to save new admin password.', { cause: error });
  }
}

export async function getAdminRecoverySecretHash(): Promise<string | null> {
  try {
    const existing = await db
      .select({ adminRecoverySecretHash: weddingSettings.adminRecoverySecretHash })
      .from(weddingSettings)
      .where(eq(weddingSettings.key, 'default'))
      .limit(1);
    return existing[0]?.adminRecoverySecretHash ?? null;
  } catch (error) {
    console.error('Database query failed in getAdminRecoverySecretHash:', error);
    throw new Error('Failed to check admin recovery secret.', { cause: error });
  }
}

export async function setAdminRecoverySecretHash(hash: string | null): Promise<void> {
  try {
    await getWeddingSettings();
    await db
      .update(weddingSettings)
      .set({
        adminRecoverySecretHash: hash,
        updatedAt: new Date(),
      })
      .where(eq(weddingSettings.key, 'default'));
  } catch (error) {
    console.error('Database query failed in setAdminRecoverySecretHash:', error);
    throw new Error('Failed to save admin recovery secret.', { cause: error });
  }
}

export const ALLOWED_PICTURE_EMOJIS = ['❤️', '🎉', '👏', '😂', '😍'] as const;
export const ANONYMOUS_PICTURE_AUTHOR = 'Wedding Guest';

function serializePictureComment(row: typeof pictureComments.$inferSelect): PictureCommentDTO {
  const isDev = row.authorName === DEVELOPER_PUBLIC_LABEL;
  return {
    id: row.id,
    pictureId: row.pictureId,
    authorName: isDev ? DEVELOPER_PUBLIC_LABEL : ANONYMOUS_PICTURE_AUTHOR,
    isDeveloper: isDev,
    message: row.message,
    createdAt: row.createdAt.toISOString(),
  };
}

function serializeMediaItem(row: typeof pictureMediaItems.$inferSelect): PictureMediaItemDTO {
  return {
    id: row.id,
    sortOrder: row.sortOrder,
    mediaType: row.mediaType === 'video' ? 'video' : 'image',
    imageData: row.imageData,
    mediaUrl: row.mediaUrl ?? null,
    mimeType: row.mimeType ?? null,
    durationSeconds: row.durationSeconds ?? null,
  };
}

function buildReactionSummary(
  rows: Array<typeof pictureReactions.$inferSelect>,
  reactorKey?: string
): PictureReactionSummaryDTO[] {
  const counts = new Map<string, { count: number; reactedByMe: boolean }>();
  for (const emoji of ALLOWED_PICTURE_EMOJIS) {
    counts.set(emoji, { count: 0, reactedByMe: false });
  }
  for (const row of rows) {
    const entry = counts.get(row.emoji) ?? { count: 0, reactedByMe: false };
    entry.count += 1;
    if (reactorKey && row.reactorKey === reactorKey) {
      entry.reactedByMe = true;
    }
    counts.set(row.emoji, entry);
  }
  return Array.from(counts.entries()).map(([emoji, data]) => ({
    emoji,
    count: data.count,
    reactedByMe: data.reactedByMe,
  }));
}

function serializePicture(
  row: typeof weddingPictures.$inferSelect,
  reactions: PictureReactionSummaryDTO[] = [],
  comments: PictureCommentDTO[] = [],
  canDelete = false,
  mediaItems: PictureMediaItemDTO[] = [],
  authorAvatarData: string | null = null
): WeddingPictureDTO {
  const resolvedMediaItems: PictureMediaItemDTO[] =
    mediaItems.length > 0
      ? mediaItems
      : [
          {
            id: row.id,
            sortOrder: 0,
            mediaType: 'image',
            imageData: row.imageData,
            mediaUrl: null,
            mimeType: 'image/jpeg',
            durationSeconds: null,
          },
        ];

  const isDev = row.uploaderName === DEVELOPER_PUBLIC_LABEL;
  return {
    id: row.id,
    uploaderName: isDev ? DEVELOPER_PUBLIC_LABEL : ANONYMOUS_PICTURE_AUTHOR,
    isDeveloperAuthor: isDev,
    authorAvatarData,
    caption: row.caption ?? null,
    imageData: resolvedMediaItems[0]?.imageData || row.imageData,
    mediaItems: resolvedMediaItems,
    sourceType: row.sourceType === 'camera' ? 'camera' : 'files',
    guardianStatus: 'approved',
    guardianNote: row.guardianNote ?? null,
    publishAt: row.publishAt.toISOString(),
    createdAt: row.createdAt.toISOString(),
    canDelete,
    reactions,
    comments,
  };
}

export async function listWeddingPictures(
  reactorKey?: string,
  callerOwnerKey?: string | null,
  isAdmin = false
): Promise<WeddingPictureDTO[]> {
  try {
    const now = new Date();
    const rows = await db
      .select()
      .from(weddingPictures)
      .where(
        and(
          eq(weddingPictures.guardianStatus, 'approved'),
          lte(weddingPictures.publishAt, now)
        )
      )
      .orderBy(desc(weddingPictures.publishAt));

    if (rows.length === 0) return [];

    const pictureIds = rows.map((r) => r.id);
    const authorGuestIds = Array.from(
      new Set(
        rows
          .map((r) => {
            const match = typeof r.ownerKey === 'string' ? r.ownerKey.match(/^guest:(\d+)$/) : null;
            return match ? Number(match[1]) : null;
          })
          .filter((id): id is number => Boolean(id && Number.isInteger(id) && id > 0))
      )
    );

    const [reactionRows, commentRows, mediaRows, authorAvatarRows] = await Promise.all([
      db
        .select()
        .from(pictureReactions)
        .where(inArray(pictureReactions.pictureId, pictureIds)),
      db
        .select()
        .from(pictureComments)
        .where(inArray(pictureComments.pictureId, pictureIds))
        .orderBy(asc(pictureComments.createdAt)),
      db
        .select()
        .from(pictureMediaItems)
        .where(inArray(pictureMediaItems.pictureId, pictureIds))
        .orderBy(asc(pictureMediaItems.sortOrder), asc(pictureMediaItems.id)),
      authorGuestIds.length > 0
        ? db
            .select({ id: guests.id, avatarData: guests.avatarData })
            .from(guests)
            .where(inArray(guests.id, authorGuestIds))
        : Promise.resolve([]),
    ]);

    const avatarByOwnerKey = new Map<string, string | null>();
    for (const row of authorAvatarRows) {
      avatarByOwnerKey.set(`guest:${row.id}`, row.avatarData ?? null);
    }

    const reactionsByPic = new Map<number, Array<typeof pictureReactions.$inferSelect>>();
    for (const r of reactionRows) {
      const list = reactionsByPic.get(r.pictureId) ?? [];
      list.push(r);
      reactionsByPic.set(r.pictureId, list);
    }

    const commentsByPic = new Map<number, PictureCommentDTO[]>();
    for (const c of commentRows) {
      const list = commentsByPic.get(c.pictureId) ?? [];
      list.push(serializePictureComment(c));
      commentsByPic.set(c.pictureId, list);
    }

    const mediaByPic = new Map<number, PictureMediaItemDTO[]>();
    for (const m of mediaRows) {
      const list = mediaByPic.get(m.pictureId) ?? [];
      list.push(serializeMediaItem(m));
      mediaByPic.set(m.pictureId, list);
    }

    return rows.map((row) =>
      serializePicture(
        row,
        buildReactionSummary(reactionsByPic.get(row.id) ?? [], reactorKey),
        commentsByPic.get(row.id) ?? [],
        Boolean(isAdmin || (callerOwnerKey && row.ownerKey && row.ownerKey === callerOwnerKey)),
        mediaByPic.get(row.id) ?? [],
        row.ownerKey ? avatarByOwnerKey.get(row.ownerKey) ?? null : null
      )
    );
  } catch (error) {
    console.error('Database query failed in listWeddingPictures:', error);
    throw new Error('Failed to load wedding pictures.', { cause: error });
  }
}

export async function listQueuedWeddingPictures(): Promise<QueuedPictureDTO[]> {
  try {
    const now = new Date();
    const rows = await db
      .select({
        id: weddingPictures.id,
        uploaderName: weddingPictures.uploaderName,
        sourceType: weddingPictures.sourceType,
        guardianNote: weddingPictures.guardianNote,
        publishAt: weddingPictures.publishAt,
        createdAt: weddingPictures.createdAt,
      })
      .from(weddingPictures)
      .where(
        and(
          eq(weddingPictures.guardianStatus, 'approved'),
          gt(weddingPictures.publishAt, now)
        )
      )
      .orderBy(weddingPictures.publishAt);

    return rows.map((row) => ({
      id: row.id,
      uploaderName: ANONYMOUS_PICTURE_AUTHOR,
      sourceType: row.sourceType === 'camera' ? 'camera' : 'files',
      guardianNote: row.guardianNote ?? null,
      publishAt: row.publishAt.toISOString(),
      createdAt: row.createdAt.toISOString(),
    }));
  } catch (error) {
    console.error('Database query failed in listQueuedWeddingPictures:', error);
    throw new Error('Failed to load queued wedding pictures.', { cause: error });
  }
}

export interface CreateWeddingMediaItemInput {
  mediaType: 'image' | 'video';
  imageData: string;
  mediaUrl?: string | null;
  mimeType?: string | null;
  durationSeconds?: number | null;
}

export async function createWeddingPicture(input: {
  ownerKey?: string | null;
  isDeveloper?: boolean;
  caption?: string;
  imageData?: string;
  mediaItems?: CreateWeddingMediaItemInput[];
  sourceType: 'camera' | 'files';
  guardianNote?: string;
  waitMinutes?: number;
}): Promise<WeddingPictureDTO> {
  try {
    const waitMs = Math.max(0, (input.waitMinutes ?? 0) * 60 * 1000);
    const publishAt = new Date(Date.now() + waitMs);
    const normalizedItems: CreateWeddingMediaItemInput[] =
      input.mediaItems && input.mediaItems.length > 0
        ? input.mediaItems.slice(0, 10)
        : input.imageData
          ? [
              {
                mediaType: 'image',
                imageData: input.imageData,
                mediaUrl: null,
                mimeType: 'image/jpeg',
                durationSeconds: null,
              },
            ]
          : [];

    if (normalizedItems.length === 0) {
      throw new Error('At least one photo or video is required.');
    }

    const coverImageData = normalizedItems[0].imageData;
    const publicAuthor = input.isDeveloper ? DEVELOPER_PUBLIC_LABEL : ANONYMOUS_PICTURE_AUTHOR;

    const { inserted, insertedMedia } = await db.transaction(async (tx) => {
      const [pic] = await tx
        .insert(weddingPictures)
        .values({
          ownerKey: input.ownerKey ?? null,
          uploaderName: publicAuthor,
          caption: input.caption?.trim() || null,
          imageData: coverImageData,
          sourceType: input.sourceType,
          guardianStatus: 'approved',
          guardianNote: input.guardianNote?.trim() || null,
          publishAt,
        })
        .returning();

      const mediaRows = await tx
        .insert(pictureMediaItems)
        .values(
          normalizedItems.map((item, idx) => ({
            pictureId: pic.id,
            sortOrder: idx,
            mediaType: item.mediaType,
            imageData: item.imageData,
            mediaUrl: item.mediaUrl ?? null,
            mimeType: item.mimeType ?? null,
            durationSeconds:
              typeof item.durationSeconds === 'number' && Number.isFinite(item.durationSeconds)
                ? Math.max(0, Math.round(item.durationSeconds))
                : null,
          }))
        )
        .returning();

      return { inserted: pic, insertedMedia: mediaRows };
    });

    let authorAvatarData: string | null = null;
    const ownerMatch =
      typeof input.ownerKey === 'string' ? input.ownerKey.match(/^guest:(\d+)$/) : null;
    if (ownerMatch) {
      const [guestRow] = await db
        .select({ avatarData: guests.avatarData })
        .from(guests)
        .where(eq(guests.id, Number(ownerMatch[1])))
        .limit(1);
      authorAvatarData = guestRow?.avatarData ?? null;
    }

    return serializePicture(
      inserted,
      buildReactionSummary([], undefined),
      [],
      true,
      insertedMedia.map(serializeMediaItem),
      authorAvatarData
    );
  } catch (error) {
    console.error('Database query failed in createWeddingPicture:', error);
    throw new Error('Failed to upload wedding picture.', { cause: error });
  }
}

export async function togglePictureReaction(input: {
  pictureId: number;
  reactorKey: string;
  emoji: string;
}): Promise<{ reacted: boolean; reactions: PictureReactionSummaryDTO[] }> {
  try {
    const now = new Date();
    const pic = await db
      .select({ id: weddingPictures.id })
      .from(weddingPictures)
      .where(
        and(
          eq(weddingPictures.id, input.pictureId),
          eq(weddingPictures.guardianStatus, 'approved'),
          lte(weddingPictures.publishAt, now)
        )
      )
      .limit(1);

    if (!pic[0]) {
      throw new Error('PICTURE_NOT_PUBLIC');
    }

    const existing = await db
      .select({ id: pictureReactions.id })
      .from(pictureReactions)
      .where(
        and(
          eq(pictureReactions.pictureId, input.pictureId),
          eq(pictureReactions.reactorKey, input.reactorKey),
          eq(pictureReactions.emoji, input.emoji)
        )
      )
      .limit(1);

    let reacted = false;
    if (existing[0]) {
      await db.delete(pictureReactions).where(eq(pictureReactions.id, existing[0].id));
      reacted = false;
    } else {
      await db.insert(pictureReactions).values({
        pictureId: input.pictureId,
        reactorKey: input.reactorKey,
        emoji: input.emoji,
      });
      reacted = true;
    }

    const updatedRows = await db
      .select()
      .from(pictureReactions)
      .where(eq(pictureReactions.pictureId, input.pictureId));

    return {
      reacted,
      reactions: buildReactionSummary(updatedRows, input.reactorKey),
    };
  } catch (error: any) {
    if (error?.message === 'PICTURE_NOT_PUBLIC') {
      throw error;
    }
    console.error('Database query failed in togglePictureReaction:', error);
    throw new Error('Failed to update reaction.', { cause: error });
  }
}

export async function addPictureComment(input: {
  pictureId: number;
  message: string;
  isDeveloper?: boolean;
}): Promise<PictureCommentDTO> {
  try {
    const now = new Date();
    const pic = await db
      .select({ id: weddingPictures.id })
      .from(weddingPictures)
      .where(
        and(
          eq(weddingPictures.id, input.pictureId),
          eq(weddingPictures.guardianStatus, 'approved'),
          lte(weddingPictures.publishAt, now)
        )
      )
      .limit(1);

    if (!pic[0]) {
      throw new Error('PICTURE_NOT_PUBLIC');
    }

    const cleanMessage = input.message.trim().slice(0, 400);
    if (!cleanMessage) {
      throw new Error('EMPTY_COMMENT');
    }

    const authorLabel = input.isDeveloper ? DEVELOPER_PUBLIC_LABEL : ANONYMOUS_PICTURE_AUTHOR;

    const [inserted] = await db
      .insert(pictureComments)
      .values({
        pictureId: input.pictureId,
        authorName: authorLabel,
        message: cleanMessage,
      })
      .returning();

    return serializePictureComment(inserted);
  } catch (error: any) {
    if (error?.message === 'PICTURE_NOT_PUBLIC' || error?.message === 'EMPTY_COMMENT') {
      throw error;
    }
    console.error('Database query failed in addPictureComment:', error);
    throw new Error('Failed to send text comment.', { cause: error });
  }
}

export async function deletePictureComment(
  commentId: number,
  deletedBy = 'Admin'
): Promise<boolean> {
  try {
    return await db.transaction(async (tx) => {
      const existing = await tx
        .select()
        .from(pictureComments)
        .where(eq(pictureComments.id, commentId))
        .limit(1);
      const row = existing[0];
      if (!row) return false;

      const expiresAt = new Date(Date.now() + RECOVERY_WINDOW_MS);
      await tx.insert(recoveryBin).values({
        itemType: 'message',
        itemLabel: `Gallery Comment · Post #${row.pictureId}`,
        summary: row.message.slice(0, 120),
        payloadJson: JSON.stringify({
          kind: 'comment',
          pictureId: row.pictureId,
          comment: {
            authorName: row.authorName,
            message: row.message,
            createdAt: row.createdAt.toISOString(),
          },
        }),
        deletedBy,
        expiresAt,
      });

      const deleted = await tx
        .delete(pictureComments)
        .where(eq(pictureComments.id, commentId))
        .returning({ id: pictureComments.id });
      return deleted.length > 0;
    });
  } catch (error) {
    console.error('Database query failed in deletePictureComment:', error);
    throw new Error('Failed to delete comment.', { cause: error });
  }
}

export async function getWeddingPictureOwner(
  pictureId: number
): Promise<{ id: number; ownerKey: string | null; mediaUrls: string[] } | null> {
  try {
    const rows = await db
      .select({
        id: weddingPictures.id,
        ownerKey: weddingPictures.ownerKey,
      })
      .from(weddingPictures)
      .where(eq(weddingPictures.id, pictureId))
      .limit(1);
    if (!rows[0]) return null;

    const media = await db
      .select({ mediaUrl: pictureMediaItems.mediaUrl })
      .from(pictureMediaItems)
      .where(eq(pictureMediaItems.pictureId, pictureId));

    return {
      id: rows[0].id,
      ownerKey: rows[0].ownerKey,
      mediaUrls: media
        .map((m) => m.mediaUrl)
        .filter((u): u is string => typeof u === 'string' && u.length > 0),
    };
  } catch (error) {
    console.error('Database query failed in getWeddingPictureOwner:', error);
    throw new Error('Failed to verify picture ownership.', { cause: error });
  }
}

export async function deleteWeddingPicture(
  pictureId: number,
  deletedBy = 'Admin'
): Promise<boolean> {
  try {
    return await db.transaction(async (tx) => {
      const existing = await tx
        .select()
        .from(weddingPictures)
        .where(eq(weddingPictures.id, pictureId))
        .limit(1);
      const picRow = existing[0];
      if (!picRow) return false;

      const [mediaRows, commentRows, reactionRows] = await Promise.all([
        tx
          .select()
          .from(pictureMediaItems)
          .where(eq(pictureMediaItems.pictureId, pictureId))
          .orderBy(asc(pictureMediaItems.sortOrder), asc(pictureMediaItems.id)),
        tx
          .select()
          .from(pictureComments)
          .where(eq(pictureComments.pictureId, pictureId))
          .orderBy(asc(pictureComments.createdAt)),
        tx
          .select()
          .from(pictureReactions)
          .where(eq(pictureReactions.pictureId, pictureId)),
      ]);

      const expiresAt = new Date(Date.now() + RECOVERY_WINDOW_MS);
      await tx.insert(recoveryBin).values({
        itemType: 'post',
        itemLabel: `Gallery Post #${picRow.id} (${picRow.uploaderName})`,
        summary:
          picRow.caption?.trim().slice(0, 120) ||
          `${Math.max(1, mediaRows.length)} media item(s)`,
        payloadJson: JSON.stringify({
          kind: 'post',
          picture: {
            id: picRow.id,
            ownerKey: picRow.ownerKey,
            uploaderName: picRow.uploaderName,
            caption: picRow.caption,
            imageData: picRow.imageData,
            sourceType: picRow.sourceType,
            guardianStatus: picRow.guardianStatus,
            guardianNote: picRow.guardianNote,
            publishAt: picRow.publishAt.toISOString(),
            createdAt: picRow.createdAt.toISOString(),
          },
          mediaItems: mediaRows.map((m) => ({
            sortOrder: m.sortOrder,
            mediaType: m.mediaType,
            imageData: m.imageData,
            mediaUrl: m.mediaUrl,
            mimeType: m.mimeType,
            durationSeconds: m.durationSeconds,
            createdAt: m.createdAt.toISOString(),
          })),
          comments: commentRows.map((c) => ({
            authorName: c.authorName,
            message: c.message,
            createdAt: c.createdAt.toISOString(),
          })),
          reactions: reactionRows.map((r) => ({
            reactorKey: r.reactorKey,
            emoji: r.emoji,
            createdAt: r.createdAt.toISOString(),
          })),
        }),
        deletedBy,
        expiresAt,
      });

      const deleted = await tx
        .delete(weddingPictures)
        .where(eq(weddingPictures.id, pictureId))
        .returning({ id: weddingPictures.id });
      return deleted.length > 0;
    });
  } catch (error) {
    console.error('Database query failed in deleteWeddingPicture:', error);
    throw new Error('Failed to delete wedding picture.', { cause: error });
  }
}

const activeHydrations = new Map<string, Promise<boolean>>();

export async function saveMediaChunkToDb(
  fileId: string,
  chunkIndex: number,
  mimeType: string,
  chunkBuffer: Buffer
): Promise<void> {
  const pool = createPool();
  await pool.query(
    `
      INSERT INTO media_file_chunks (file_id, chunk_index, mime_type, byte_length, data)
      VALUES ($1, $2, $3, $4, $5)
      ON CONFLICT (file_id, chunk_index)
      DO UPDATE SET
        mime_type = EXCLUDED.mime_type,
        byte_length = EXCLUDED.byte_length,
        data = EXCLUDED.data;
    `,
    [fileId, chunkIndex, mimeType, chunkBuffer.length, chunkBuffer]
  );
}

export async function persistDiskFileChunksToDb(
  fileId: string,
  mimeType: string,
  diskPath: string
): Promise<void> {
  const CHUNK_SIZE = 2 * 1024 * 1024;
  const fd = fs.openSync(diskPath, 'r');
  try {
    const stat = fs.fstatSync(fd);
    let offset = 0;
    let chunkIndex = 0;
    while (offset < stat.size) {
      const len = Math.min(CHUNK_SIZE, stat.size - offset);
      const buf = Buffer.allocUnsafe(len);
      const bytesRead = fs.readSync(fd, buf, 0, len, offset);
      if (bytesRead <= 0) break;
      await saveMediaChunkToDb(
        fileId,
        chunkIndex,
        mimeType,
        bytesRead === len ? buf : buf.subarray(0, bytesRead)
      );
      offset += bytesRead;
      chunkIndex += 1;
    }
  } finally {
    fs.closeSync(fd);
  }
}

export async function assembleMediaChunksFromDbToDisk(
  fileId: string,
  diskPath: string,
  expectedChunks?: number
): Promise<{ bytes: number; mimeType: string } | null> {
  const pool = createPool();
  const metaResult = await pool.query<{
    chunk_index: number;
    mime_type: string;
    byte_length: number;
  }>(
    `SELECT chunk_index, mime_type, byte_length
     FROM media_file_chunks
     WHERE file_id = $1
     ORDER BY chunk_index ASC`,
    [fileId]
  );

  if (metaResult.rows.length === 0) return null;
  if (typeof expectedChunks === 'number' && metaResult.rows.length !== expectedChunks) {
    throw new Error(
      `Incomplete video upload (${metaResult.rows.length}/${expectedChunks} chunks saved).`
    );
  }

  for (let i = 0; i < metaResult.rows.length; i++) {
    if (metaResult.rows[i].chunk_index !== i) {
      throw new Error(`Missing video chunk #${i}. Please retry upload.`);
    }
  }

  fs.mkdirSync(path.dirname(diskPath), { recursive: true });
  const tempPath = `${diskPath}.tmp-${crypto.randomUUID()}`;
  const writeStream = fs.createWriteStream(tempPath);
  let totalBytes = 0;
  const mimeType = metaResult.rows[0].mime_type || 'video/mp4';

  try {
    for (const row of metaResult.rows) {
      const chunkRes = await pool.query<{ data: Buffer }>(
        `SELECT data FROM media_file_chunks WHERE file_id = $1 AND chunk_index = $2`,
        [fileId, row.chunk_index]
      );
      const buf = chunkRes.rows[0]?.data;
      if (!buf) {
        throw new Error(`Missing chunk payload #${row.chunk_index}.`);
      }
      totalBytes += buf.length;
      if (!writeStream.write(buf)) {
        await new Promise<void>((resolve, reject) => {
          writeStream.once('drain', resolve);
          writeStream.once('error', reject);
        });
      }
    }

    await new Promise<void>((resolve, reject) => {
      writeStream.once('error', reject);
      writeStream.end(() => resolve());
    });

    fs.renameSync(tempPath, diskPath);
    return { bytes: totalBytes, mimeType };
  } catch (err) {
    try {
      writeStream.destroy();
      if (fs.existsSync(tempPath)) fs.unlinkSync(tempPath);
    } catch {
      // Ignore temp cleanup failure
    }
    throw err;
  }
}

export async function hydrateMediaFileToDisk(
  fileId: string,
  diskPath: string
): Promise<boolean> {
  if (fs.existsSync(diskPath)) return true;

  const existing = activeHydrations.get(fileId);
  if (existing) return existing;

  const task = (async () => {
    try {
      if (fs.existsSync(diskPath)) return true;
      const assembled = await assembleMediaChunksFromDbToDisk(fileId, diskPath);
      return Boolean(assembled && assembled.bytes > 0 && fs.existsSync(diskPath));
    } catch (error) {
      console.error(`Failed to hydrate media file ${fileId} from PostgreSQL:`, error);
      return false;
    } finally {
      activeHydrations.delete(fileId);
    }
  })();

  activeHydrations.set(fileId, task);
  return task;
}

export async function deleteMediaFileFromDb(fileId: string): Promise<void> {
  try {
    const pool = createPool();
    await pool.query(`DELETE FROM media_file_chunks WHERE file_id = $1`, [fileId]);
  } catch (error) {
    console.error(`Failed to delete media chunks for ${fileId}:`, error);
  }
}

// ==================== USER REPORTS ====================
function parseReportAttachments(raw: string | null | undefined): ReportAttachmentDTO[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item): item is ReportAttachmentDTO => {
        if (!item || typeof item !== 'object') return false;
        if (item.mediaType !== 'image' && item.mediaType !== 'video') return false;
        return typeof item.id === 'string' && typeof item.mimeType === 'string';
      })
      .slice(0, 4);
  } catch {
    return [];
  }
}

function serializeReport(row: typeof userReports.$inferSelect): UserReportDTO {
  return {
    id: row.id,
    reportCode: row.reportCode,
    category: row.category as 'bug' | 'user' | 'other',
    subject: row.subject,
    targetRef: row.targetRef ?? null,
    details: row.details,
    reporterLabel: row.reporterLabel,
    status: row.status as 'open' | 'reviewing' | 'resolved' | 'dismissed' | 'false_report',
    attachments: parseReportAttachments(row.attachmentsJson),
    adminReply: row.adminReply ?? null,
    repliedAt: row.repliedAt ? row.repliedAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function listUserReports(): Promise<UserReportDTO[]> {
  try {
    const rows = await db.select().from(userReports).orderBy(desc(userReports.createdAt));
    return rows.map(serializeReport);
  } catch (error) {
    console.error('Database query failed in listUserReports:', error);
    throw new Error('Failed to load user reports.', { cause: error });
  }
}

export async function createUserReport(input: {
  category: 'bug' | 'user' | 'other';
  subject: string;
  targetRef?: string | null;
  details: string;
  reporterLabel?: string;
  attachments?: ReportAttachmentDTO[];
}): Promise<UserReportDTO> {
  try {
    const reportCode = 'REP-' + String(crypto.randomInt(10000, 100000));
    const safeAttachments = Array.isArray(input.attachments) ? input.attachments.slice(0, 4) : [];
    const [row] = await db
      .insert(userReports)
      .values({
        reportCode,
        category: input.category,
        subject: input.subject.trim(),
        targetRef: input.targetRef?.trim() || null,
        details: input.details.trim(),
        reporterLabel: input.reporterLabel?.trim() || 'Wedding Guest',
        status: 'open',
        attachmentsJson: safeAttachments.length > 0 ? JSON.stringify(safeAttachments) : null,
      })
      .returning();
    return serializeReport(row);
  } catch (error) {
    console.error('Database query failed in createUserReport:', error);
    throw new Error('Failed to submit user report.', { cause: error });
  }
}

export async function replyUserReport(
  reportId: number,
  adminReply: string,
  status: 'open' | 'reviewing' | 'resolved' | 'dismissed' | 'false_report' = 'resolved'
): Promise<UserReportDTO | null> {
  try {
    const [updated] = await db
      .update(userReports)
      .set({
        adminReply: adminReply.trim(),
        status,
        repliedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(userReports.id, reportId))
      .returning();
    return updated ? serializeReport(updated) : null;
  } catch (error) {
    console.error('Database query failed in replyUserReport:', error);
    throw new Error('Failed to send reply to report.', { cause: error });
  }
}

function serializeServerComponent(row: typeof serverComponents.$inferSelect): ServerComponentDTO {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    category: row.category as 'feature' | 'design' | 'other',
    status: row.status as 'operational' | 'degraded' | 'maintenance' | 'offline',
    workingProperly: row.workingProperly,
    note: row.note ?? null,
    sortOrder: row.sortOrder,
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function seedDefaultServerComponents(): Promise<void> {
  const defaults = [
    { slug: 'guest-verification', name: 'Guest Verification & Registry', category: 'feature' as const, status: 'operational' as const, workingProperly: true, note: '6-digit codes & name lookup working normally', sortOrder: 1 },
    { slug: 'rsvp-survey', name: 'RSVP Survey & Attendance', category: 'feature' as const, status: 'operational' as const, workingProperly: true, note: 'Party size, meal preferences & song requests active', sortOrder: 2 },
    { slug: 'picture-gallery', name: 'Wedding Album & 10-Item Carousel', category: 'feature' as const, status: 'operational' as const, workingProperly: true, note: 'Mixed photo/video upload & comment stream normal', sortOrder: 3 },
    { slug: 'guardian-scanner', name: 'Guardian AI Safety Scanner', category: 'feature' as const, status: 'operational' as const, workingProperly: true, note: 'Batched keyframe scanning & TTL cache optimized (30s video ready)', sortOrder: 4 },
    { slug: 'color-palette-design', name: 'Signature 5-Color Theme & Typography', category: 'design' as const, status: 'operational' as const, workingProperly: true, note: 'White Mode default with Crimson Velvet, Rosewater Blush & Champagne Gold active', sortOrder: 5 },
    { slug: 'multilingual-switcher', name: 'English Portal Interface', category: 'design' as const, status: 'operational' as const, workingProperly: true, note: 'English language experience active across all invitation views', sortOrder: 6 },
    { slug: 'admin-console', name: 'Admin Dashboard & Reports Console', category: 'feature' as const, status: 'operational' as const, workingProperly: true, note: 'Guest management, PDF exports, report replies & server controls active', sortOrder: 7 },
    { slug: 'developer-controls', name: 'Developer Experimental Toggles', category: 'feature' as const, status: 'operational' as const, workingProperly: true, note: 'END SESSION, RESET_SESSION & maintenance lockdown ready', sortOrder: 8 },
  ];

  for (const item of defaults) {
    await db
      .insert(serverComponents)
      .values(item)
      .onConflictDoNothing({ target: serverComponents.slug });
  }
}

export async function listServerComponents(): Promise<ServerComponentDTO[]> {
  try {
    await seedDefaultServerComponents();
    const rows = await db.select().from(serverComponents).orderBy(asc(serverComponents.sortOrder), asc(serverComponents.id));
    return rows.map(serializeServerComponent);
  } catch (error) {
    console.error('Database query failed in listServerComponents:', error);
    throw new Error('Failed to load server components status.', { cause: error });
  }
}

export async function updateServerComponent(
  slug: string,
  updates: { workingProperly?: boolean; status?: 'operational' | 'degraded' | 'maintenance' | 'offline'; note?: string | null }
): Promise<ServerComponentDTO | null> {
  try {
    await seedDefaultServerComponents();
    const [updated] = await db
      .update(serverComponents)
      .set({
        ...(updates.workingProperly !== undefined ? { workingProperly: updates.workingProperly } : {}),
        ...(updates.status !== undefined ? { status: updates.status } : {}),
        ...(updates.note !== undefined ? { note: updates.note?.trim() || null } : {}),
        updatedAt: new Date(),
      })
      .where(eq(serverComponents.slug, slug))
      .returning();
    return updated ? serializeServerComponent(updated) : null;
  } catch (error) {
    console.error('Database query failed in updateServerComponent:', error);
    throw new Error('Failed to update server component status.', { cause: error });
  }
}

function parseMusicQueueJson(raw?: string | null): MusicQueueItemDTO[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item: any) =>
          item &&
          typeof item.url === 'string' &&
          item.url.trim().length > 0 &&
          (item.sourceType === 'youtube' || item.sourceType === 'audio')
      )
      .map((item: any, idx: number) => ({
        id:
          typeof item.id === 'string' && item.id.trim()
            ? item.id.trim()
            : `q_${idx}_${crypto.randomBytes(4).toString('hex')}`,
        sourceType: item.sourceType as 'youtube' | 'audio',
        url: item.url.trim(),
        title: typeof item.title === 'string' && item.title.trim() ? item.title.trim().slice(0, 140) : null,
      }));
  } catch {
    return [];
  }
}

function serializeMusicStateRow(row: typeof siteRuntimeState.$inferSelect): MusicPlaybackStateDTO {
  const sourceType =
    row.musicSourceType === 'youtube' || row.musicSourceType === 'audio'
      ? row.musicSourceType
      : null;
  return {
    sourceType,
    url: row.musicUrl ?? null,
    title: row.musicTitle ?? null,
    isPlaying: Boolean(row.musicIsPlaying && row.musicUrl),
    positionMs: Math.max(0, Number(row.musicPositionMs ?? 0)),
    updatedAt: row.musicUpdatedAt ? row.musicUpdatedAt.toISOString() : null,
    queue: parseMusicQueueJson(row.musicQueueJson),
  };
}

function serializeRuntimeStateRow(row: typeof siteRuntimeState.$inferSelect): SiteRuntimeStateDTO {
  return {
    sessionEnded: row.sessionEnded,
    maintenanceMessage: row.maintenanceMessage,
    resetActiveUntil: row.resetActiveUntil ? row.resetActiveUntil.toISOString() : null,
    resetSessionId: row.resetSessionId ?? null,
    resetNoticeMessage: row.resetNoticeMessage,
    pictureUploadFreeze: row.pictureUploadFreeze,
    guardianStrictWeddingOnly: row.guardianStrictWeddingOnly,
    allowVipDuringMaintenance: row.allowVipDuringMaintenance,
    disablePublicReports: row.disablePublicReports,
    showLiveLatencyHud: row.showLiveLatencyHud,
    globalMessage: row.globalMessage ?? null,
    globalMessageUpdatedAt: row.globalMessageUpdatedAt ? row.globalMessageUpdatedAt.toISOString() : null,
    justMonikaEnabled: Boolean(row.justMonikaEnabled),
    music: serializeMusicStateRow(row),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function getSiteRuntimeState(): Promise<SiteRuntimeStateDTO> {
  try {
    await ensureExtendedColumns();
    const existing = await db
      .select()
      .from(siteRuntimeState)
      .where(eq(siteRuntimeState.key, 'global'))
      .limit(1);

    if (existing[0]) {
      return serializeRuntimeStateRow(existing[0]);
    }

    const [inserted] = await db
      .insert(siteRuntimeState)
      .values({ key: 'global' })
      .onConflictDoNothing({ target: siteRuntimeState.key })
      .returning();

    const row =
      inserted ||
      (await db.select().from(siteRuntimeState).where(eq(siteRuntimeState.key, 'global')).limit(1))[0];
    return serializeRuntimeStateRow(row);
  } catch (error) {
    console.error('Database query failed in getSiteRuntimeState:', error);
    throw new Error('Failed to load site runtime state.', { cause: error });
  }
}

export async function updateSiteRuntimeState(
  updates: Partial<{
    sessionEnded: boolean;
    maintenanceMessage: string;
    resetActiveUntil: Date | null;
    resetSessionId: string | null;
    resetNoticeMessage: string;
    pictureUploadFreeze: boolean;
    guardianStrictWeddingOnly: boolean;
    allowVipDuringMaintenance: boolean;
    disablePublicReports: boolean;
    showLiveLatencyHud: boolean;
    globalMessage: string | null;
    justMonikaEnabled: boolean;
    musicSourceType: 'youtube' | 'audio' | null;
    musicUrl: string | null;
    musicTitle: string | null;
    musicIsPlaying: boolean;
    musicPositionMs: number;
    musicUpdatedAt: Date | null;
    musicQueue: MusicQueueItemDTO[];
  }>
): Promise<SiteRuntimeStateDTO> {
  try {
    const current = await getSiteRuntimeState();

    let nextGlobalMessage = current.globalMessage;
    let nextGlobalMessageUpdatedAt = current.globalMessageUpdatedAt
      ? new Date(current.globalMessageUpdatedAt)
      : null;

    if (updates.globalMessage !== undefined) {
      const cleanedGlobal =
        typeof updates.globalMessage === 'string'
          ? updates.globalMessage.trim().slice(0, 1500)
          : '';
      if (!cleanedGlobal && current.globalMessage?.trim()) {
        await archiveToRecoveryBin({
          itemType: 'message',
          itemLabel: 'Message Global Broadcast',
          summary: current.globalMessage.slice(0, 120),
          payload: {
            kind: 'global_msg',
            message: current.globalMessage,
            globalMessageUpdatedAt: current.globalMessageUpdatedAt,
          },
          deletedBy: 'Admin',
        });
      }
      nextGlobalMessage = cleanedGlobal || null;
      nextGlobalMessageUpdatedAt = cleanedGlobal ? new Date() : null;
    }

    const nextQueue = updates.musicQueue !== undefined ? updates.musicQueue : current.music.queue;

    const payload = {
      sessionEnded: updates.sessionEnded !== undefined ? updates.sessionEnded : current.sessionEnded,
      maintenanceMessage:
        updates.maintenanceMessage !== undefined ? updates.maintenanceMessage : current.maintenanceMessage,
      resetActiveUntil:
        updates.resetActiveUntil !== undefined
          ? updates.resetActiveUntil
          : current.resetActiveUntil
            ? new Date(current.resetActiveUntil)
            : null,
      resetSessionId:
        updates.resetSessionId !== undefined ? updates.resetSessionId : current.resetSessionId,
      resetNoticeMessage:
        updates.resetNoticeMessage !== undefined ? updates.resetNoticeMessage : current.resetNoticeMessage,
      pictureUploadFreeze:
        updates.pictureUploadFreeze !== undefined ? updates.pictureUploadFreeze : current.pictureUploadFreeze,
      guardianStrictWeddingOnly:
        updates.guardianStrictWeddingOnly !== undefined
          ? updates.guardianStrictWeddingOnly
          : current.guardianStrictWeddingOnly,
      allowVipDuringMaintenance:
        updates.allowVipDuringMaintenance !== undefined
          ? updates.allowVipDuringMaintenance
          : current.allowVipDuringMaintenance,
      disablePublicReports:
        updates.disablePublicReports !== undefined
          ? updates.disablePublicReports
          : current.disablePublicReports,
      showLiveLatencyHud:
        updates.showLiveLatencyHud !== undefined ? updates.showLiveLatencyHud : current.showLiveLatencyHud,
      globalMessage: nextGlobalMessage,
      globalMessageUpdatedAt: nextGlobalMessageUpdatedAt,
      justMonikaEnabled:
        updates.justMonikaEnabled !== undefined
          ? updates.justMonikaEnabled
          : current.justMonikaEnabled,
      musicSourceType:
        updates.musicSourceType !== undefined
          ? updates.musicSourceType
          : current.music.sourceType,
      musicUrl: updates.musicUrl !== undefined ? updates.musicUrl : current.music.url,
      musicTitle: updates.musicTitle !== undefined ? updates.musicTitle : current.music.title,
      musicIsPlaying:
        updates.musicIsPlaying !== undefined ? updates.musicIsPlaying : current.music.isPlaying,
      musicPositionMs:
        updates.musicPositionMs !== undefined
          ? Math.max(0, Math.round(updates.musicPositionMs))
          : current.music.positionMs,
      musicUpdatedAt:
        updates.musicUpdatedAt !== undefined
          ? updates.musicUpdatedAt
          : current.music.updatedAt
            ? new Date(current.music.updatedAt)
            : null,
      musicQueueJson: JSON.stringify(nextQueue),
      updatedAt: new Date(),
    };

    const [updated] = await db
      .insert(siteRuntimeState)
      .values({ key: 'global', ...payload })
      .onConflictDoUpdate({
        target: siteRuntimeState.key,
        set: payload,
      })
      .returning();

    return serializeRuntimeStateRow(updated);
  } catch (error) {
    console.error('Database query failed in updateSiteRuntimeState:', error);
    throw new Error('Failed to update site runtime state.', { cause: error });
  }
}

export async function getGuestById(guestId: number): Promise<GuestDTO | null> {
  try {
    await ensureExtendedColumns();
    const existing = await db.select().from(guests).where(eq(guests.id, guestId)).limit(1);
    return existing[0] ? serializeGuest(existing[0], await getGuestPostCount(existing[0].id)) : null;
  } catch (error) {
    console.error('Database query failed in getGuestById:', error);
    throw new Error('Failed to fetch guest record.', { cause: error });
  }
}

export async function updateGuestRole(guestId: number, role: string): Promise<GuestDTO | null> {
  try {
    const existing = await db.select().from(guests).where(eq(guests.id, guestId)).limit(1);
    if (!existing[0]) return null;
    const postCount = await getGuestPostCount(existing[0].id);
    if (isDeveloperGuestRow(existing[0]) || isMonikaGuestRow(existing[0])) {
      return serializeGuest(existing[0], postCount);
    }
    const nextTier: GuestTier =
      role === 'vip' || role === 'admin' || role === 'developer'
        ? 'whitelist'
        : (existing[0].tier as GuestTier);
    const [updated] = await db
      .update(guests)
      .set({ role, tier: nextTier, updatedAt: new Date() })
      .where(eq(guests.id, guestId))
      .returning();
    return updated ? serializeGuest(updated, postCount) : null;
  } catch (error) {
    console.error('Database query failed in updateGuestRole:', error);
    throw new Error('Failed to update guest role.', { cause: error });
  }
}

export async function updateGuestAvatar(guestId: number, avatarData: string): Promise<GuestDTO | null> {
  try {
    const [updated] = await db
      .update(guests)
      .set({ avatarData, updatedAt: new Date() })
      .where(eq(guests.id, guestId))
      .returning();
    return updated ? serializeGuest(updated, await getGuestPostCount(updated.id), true) : null;
  } catch (error) {
    console.error('Database query failed in updateGuestAvatar:', error);
    throw new Error('Failed to update profile avatar.', { cause: error });
  }
}

const CODE_REFRESH_COOLDOWN_MS = 30 * 24 * 60 * 60 * 1000;

export async function refreshGuestInviteCodeSelfService(guestId: number): Promise<{
  cooldownActive: boolean;
  nextEligibleAt: string;
  guest: GuestDTO;
} | null> {
  try {
    await ensureSeeded();
    const existing = await db.select().from(guests).where(eq(guests.id, guestId)).limit(1);
    if (!existing[0]) return null;
    if (isDeveloperGuestRow(existing[0]) || isMonikaGuestRow(existing[0])) {
      throw new Error('DEVELOPER_CODE_LOCKED');
    }

    const postCount = await getGuestPostCount(existing[0].id);
    const nowMs = Date.now();
    const lastChangedMs = existing[0].codeUpdatedAt ? existing[0].codeUpdatedAt.getTime() : 0;
    if (lastChangedMs > 0 && nowMs - lastChangedMs < CODE_REFRESH_COOLDOWN_MS) {
      return {
        cooldownActive: true,
        nextEligibleAt: new Date(lastChangedMs + CODE_REFRESH_COOLDOWN_MS).toISOString(),
        guest: serializeGuest(existing[0], postCount, true),
      };
    }

    const freshCode = await generateUniqueInviteCode(guestId);
    const now = new Date();
    const [updated] = await db
      .update(guests)
      .set({
        inviteCode: freshCode,
        codeUpdatedAt: now,
        updatedAt: now,
      })
      .where(eq(guests.id, guestId))
      .returning();

    const serialized = serializeGuest(updated, postCount, true);
    return {
      cooldownActive: false,
      nextEligibleAt: new Date(now.getTime() + CODE_REFRESH_COOLDOWN_MS).toISOString(),
      guest: serialized,
    };
  } catch (error: any) {
    if (error?.message === 'DEVELOPER_CODE_LOCKED') {
      throw error;
    }
    console.error('Database query failed in refreshGuestInviteCodeSelfService:', error);
    throw new Error('Failed to refresh personal invitation code.', { cause: error });
  }
}

const BACKUP_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const DEFAULT_BACKUP_SETTINGS: UserBackupSettingsDTO = {
  isDark: false,
  designPreset: 'classic',
  preloadEnabled: true,
  language: 'en',
};
const SELF_DELETE_DELAY_MS = 10 * 60 * 1000;

function normalizeBackupCodeInput(raw: string): string {
  return raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
}

function sanitizeBackupSettings(input?: Partial<UserBackupSettingsDTO> | null): UserBackupSettingsDTO {
  const allowedPresets = ['classic', 'neon', 'cinematic', 'plain', 'rose', 'midnight'];
  return {
    isDark: Boolean(input?.isDark),
    designPreset:
      input?.designPreset && allowedPresets.includes(input.designPreset)
        ? input.designPreset
        : 'classic',
    preloadEnabled: input?.preloadEnabled === undefined ? true : Boolean(input.preloadEnabled),
    language: 'en',
  };
}

async function generateUniqueBackupCode(): Promise<string> {
  for (let attempt = 0; attempt < 50; attempt += 1) {
    let code = '';
    for (let i = 0; i < 6; i += 1) {
      code += BACKUP_CODE_ALPHABET[crypto.randomInt(0, BACKUP_CODE_ALPHABET.length)];
    }
    const [inGuests, inBackups] = await Promise.all([
      db.select({ id: guests.id }).from(guests).where(eq(guests.backupCode, code)).limit(1),
      db
        .select({ id: accountBackups.id })
        .from(accountBackups)
        .where(eq(accountBackups.backupCode, code))
        .limit(1),
    ]);
    if (inGuests.length === 0 && inBackups.length === 0) {
      return code;
    }
  }
  throw new Error('Could not generate a unique account recovery code.');
}

async function ensureGuestBackupCodeRow(
  row: typeof guests.$inferSelect
): Promise<typeof guests.$inferSelect> {
  if (isDeveloperGuestRow(row) || isMonikaGuestRow(row)) return row;
  let nextRow = row;
  const patch: Partial<typeof guests.$inferInsert> = {};
  if (!nextRow.inviteCode) {
    patch.inviteCode = await generateUniqueInviteCode(nextRow.id);
  }
  if (!nextRow.backupCode) {
    patch.backupCode = await generateUniqueBackupCode();
  }
  if (Object.keys(patch).length > 0) {
    const [updated] = await db
      .update(guests)
      .set(patch)
      .where(eq(guests.id, nextRow.id))
      .returning();
    if (updated) nextRow = updated;
  }
  return nextRow;
}

async function syncAccountBackupSnapshot(
  guestRowInput: typeof guests.$inferSelect,
  settingsOverride?: Partial<UserBackupSettingsDTO> | null
): Promise<{ backupCode: string; settings: UserBackupSettingsDTO; backedUpAt: string }> {
  const guestRow = await ensureGuestBackupCodeRow(guestRowInput);
  const backupCode = guestRow.backupCode || (await generateUniqueBackupCode());

  const [existingBackup, surveyRows] = await Promise.all([
    db
      .select()
      .from(accountBackups)
      .where(eq(accountBackups.backupCode, backupCode))
      .limit(1),
    db
      .select()
      .from(surveyResponses)
      .where(eq(surveyResponses.guestId, guestRow.id))
      .limit(1),
  ]);

  let resolvedSettings = DEFAULT_BACKUP_SETTINGS;
  if (existingBackup[0]?.settingsJson) {
    try {
      resolvedSettings = sanitizeBackupSettings(JSON.parse(existingBackup[0].settingsJson));
    } catch {
      resolvedSettings = DEFAULT_BACKUP_SETTINGS;
    }
  }
  if (settingsOverride) {
    resolvedSettings = sanitizeBackupSettings({ ...resolvedSettings, ...settingsOverride });
  }

  const snapshotPayload = JSON.stringify({
    guest: {
      id: guestRow.id,
      fullName: guestRow.fullName,
      normalizedName: guestRow.normalizedName,
      inviteCode: guestRow.inviteCode,
      role: guestRow.role,
      avatarData: guestRow.avatarData,
      codeUpdatedAt: guestRow.codeUpdatedAt?.toISOString() ?? null,
      linkClicks: guestRow.linkClicks,
      lastLinkUsedAt: guestRow.lastLinkUsedAt?.toISOString() ?? null,
      tier: guestRow.tier,
      adminMessage: guestRow.adminMessage,
      developerMessage: guestRow.developerMessage,
      developerMessageAt: guestRow.developerMessageAt?.toISOString() ?? null,
      developerMessageMode: guestRow.developerMessageMode,
      developerPopupHeadline: guestRow.developerPopupHeadline,
      passcodeHash: guestRow.passcodeHash,
      passcodeBypassed: guestRow.passcodeBypassed,
      passcodeAck: guestRow.passcodeAck,
      passcodeUpdatedAt: guestRow.passcodeUpdatedAt?.toISOString() ?? null,
      backupCode,
      surveySubmitted: guestRow.surveySubmitted,
      createdAt: guestRow.createdAt.toISOString(),
    },
    surveyResponse: surveyRows[0]
      ? {
          attending: surveyRows[0].attending,
          absenceReason: surveyRows[0].absenceReason,
          partySize: surveyRows[0].partySize,
          attendanceScope: surveyRows[0].attendanceScope,
          dietaryNotes: surveyRows[0].dietaryNotes,
          songRequest: surveyRows[0].songRequest,
          coupleMessage: surveyRows[0].coupleMessage,
          submittedAt: surveyRows[0].submittedAt.toISOString(),
        }
      : null,
  });

  const now = new Date();
  await db
    .insert(accountBackups)
    .values({
      backupCode,
      guestId: guestRow.id,
      normalizedName: guestRow.normalizedName,
      fullName: guestRow.fullName,
      settingsJson: JSON.stringify(resolvedSettings),
      guestSnapshotJson: snapshotPayload,
      createdAt: now,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: accountBackups.backupCode,
      set: {
        guestId: guestRow.id,
        normalizedName: guestRow.normalizedName,
        fullName: guestRow.fullName,
        settingsJson: JSON.stringify(resolvedSettings),
        guestSnapshotJson: snapshotPayload,
        updatedAt: now,
      },
    });

  return { backupCode, settings: resolvedSettings, backedUpAt: now.toISOString() };
}

export async function getOrCreateGuestBackupPayload(
  guestId: number,
  settingsOverride?: Partial<UserBackupSettingsDTO> | null
): Promise<{ backup: AccountBackupPayloadDTO; guest: GuestDTO } | null> {
  try {
    await ensureSeeded();
    const rows = await db.select().from(guests).where(eq(guests.id, guestId)).limit(1);
    const existing = rows[0];
    if (!existing) return null;
    if (isDeveloperGuestRow(existing) || isMonikaGuestRow(existing)) {
      throw new Error('PROTECTED_ACCOUNT');
    }

    const ensured = await ensureGuestBackupCodeRow(existing);
    const { backupCode, settings, backedUpAt } = await syncAccountBackupSnapshot(
      ensured,
      settingsOverride
    );
    const postCount = await getGuestPostCount(ensured.id);

    return {
      backup: {
        backupCode,
        fullName: ensured.fullName,
        role: (['normal', 'vip', 'admin', 'developer'].includes(ensured.role)
          ? ensured.role
          : 'normal') as GuestRole,
        inviteCode: ensured.inviteCode ?? null,
        tier: ensured.tier as GuestTier,
        surveySubmitted: ensured.surveySubmitted,
        hasProfilePicture: Boolean(ensured.avatarData),
        settings,
        backedUpAt,
      },
      guest: serializeGuest(ensured, postCount, true),
    };
  } catch (error: any) {
    if (error?.message === 'PROTECTED_ACCOUNT') {
      throw error;
    }
    console.error('Database query failed in getOrCreateGuestBackupPayload:', error);
    throw new Error('Failed to create user backup payload.', { cause: error });
  }
}

export async function requestGuestSelfDeletion(
  guestId: number,
  confirmName: string,
  confirmCode: string
): Promise<GuestDTO | null> {
  try {
    await ensureSeeded();
    const rows = await db.select().from(guests).where(eq(guests.id, guestId)).limit(1);
    const existing = rows[0];
    if (!existing) return null;
    if (isDeveloperGuestRow(existing) || isMonikaGuestRow(existing)) {
      throw new Error('PROTECTED_ACCOUNT');
    }

    const ensured = await ensureGuestBackupCodeRow(existing);
    if (normalizeGuestName(confirmName) !== ensured.normalizedName) {
      throw new Error('CONFIRM_NAME_MISMATCH');
    }
    if (!ensured.inviteCode || confirmCode.trim() !== ensured.inviteCode) {
      throw new Error('CONFIRM_CODE_MISMATCH');
    }

    await syncAccountBackupSnapshot(ensured);

    const pendingUntil = new Date(Date.now() + SELF_DELETE_DELAY_MS);
    const [updated] = await db
      .update(guests)
      .set({ pendingDeleteAt: pendingUntil, updatedAt: new Date() })
      .where(eq(guests.id, guestId))
      .returning();

    return updated ? serializeGuest(updated, await getGuestPostCount(updated.id), true) : null;
  } catch (error: any) {
    if (
      ['PROTECTED_ACCOUNT', 'CONFIRM_NAME_MISMATCH', 'CONFIRM_CODE_MISMATCH'].includes(
        error?.message
      )
    ) {
      throw error;
    }
    console.error('Database query failed in requestGuestSelfDeletion:', error);
    throw new Error('Failed to schedule account deletion.', { cause: error });
  }
}

export async function cancelGuestSelfDeletion(guestId: number): Promise<GuestDTO | null> {
  try {
    await ensureSeeded();
    const [updated] = await db
      .update(guests)
      .set({ pendingDeleteAt: null, updatedAt: new Date() })
      .where(eq(guests.id, guestId))
      .returning();
    if (!updated) return null;
    return serializeGuest(updated, await getGuestPostCount(updated.id), true);
  } catch (error) {
    console.error('Database query failed in cancelGuestSelfDeletion:', error);
    throw new Error('Failed to cancel account deletion.', { cause: error });
  }
}

export async function finalizeDueAccountDeletions(): Promise<Array<{ id: number; fullName: string }>> {
  try {
    const now = new Date();
    const dueRows = await db
      .select()
      .from(guests)
      .where(and(isNotNull(guests.pendingDeleteAt), lte(guests.pendingDeleteAt, now)));

    if (dueRows.length === 0) return [];

    const finalized: Array<{ id: number; fullName: string }> = [];
    for (const row of dueRows) {
      if (isDeveloperGuestRow(row) || isMonikaGuestRow(row)) continue;
      const deleted = await deleteGuestById(row.id, 'Self (10-min delay)');
      if (deleted) {
        finalized.push({ id: row.id, fullName: row.fullName });
      }
    }
    return finalized;
  } catch (error) {
    console.error('Database query failed in finalizeDueAccountDeletions:', error);
    return [];
  }
}

export async function recoverGuestFromBackupCode(rawBackupCode: string): Promise<{
  wasDeleted: boolean;
  settings: UserBackupSettingsDTO;
  lookup: GuestLookupResult;
}> {
  try {
    await ensureSeeded();
    await finalizeDueAccountDeletions();

    const cleanedCode = normalizeBackupCodeInput(rawBackupCode);
    if (cleanedCode.length < 4) {
      throw new Error('BACKUP_NOT_FOUND');
    }

    const backupRows = await db
      .select()
      .from(accountBackups)
      .where(eq(accountBackups.backupCode, cleanedCode))
      .limit(1);
    const backupRow = backupRows[0] ?? null;

    if (!backupRow) {
      // Fallback: check live guest table if code was generated before PDF download
      const liveByCode = await db
        .select()
        .from(guests)
        .where(eq(guests.backupCode, cleanedCode))
        .limit(1);
      if (!liveByCode[0]) {
        throw new Error('BACKUP_NOT_FOUND');
      }
      const [cleared] = await db
        .update(guests)
        .set({ pendingDeleteAt: null, updatedAt: new Date() })
        .where(eq(guests.id, liveByCode[0].id))
        .returning();
      const targetRow = cleared ?? liveByCode[0];
      const postCount = await getGuestPostCount(targetRow.id);
      let respRow: typeof surveyResponses.$inferSelect | null = null;
      if (targetRow.surveySubmitted) {
        const sr = await db
          .select()
          .from(surveyResponses)
          .where(eq(surveyResponses.guestId, targetRow.id))
          .limit(1);
        respRow = sr[0] ?? null;
      }
      return {
        wasDeleted: false,
        settings: DEFAULT_BACKUP_SETTINGS,
        lookup: {
          status: targetRow.tier === 'blacklist' ? 'blacklist' : 'whitelist',
          queriedName: targetRow.fullName,
          guest: serializeGuest(targetRow, postCount, true),
          surveyResponse: respRow ? serializeSurvey(respRow) : null,
          pendingRequest: null,
        },
      };
    }

    let parsedSettings = DEFAULT_BACKUP_SETTINGS;
    try {
      parsedSettings = sanitizeBackupSettings(JSON.parse(backupRow.settingsJson));
    } catch {
      parsedSettings = DEFAULT_BACKUP_SETTINGS;
    }

    // Check if guest is still in database (e.g. inside 10-minute pending deletion)
    const activeByCodeOrName = await db
      .select()
      .from(guests)
      .where(eq(guests.normalizedName, backupRow.normalizedName))
      .limit(1);

    if (activeByCodeOrName[0]) {
      const [cleared] = await db
        .update(guests)
        .set({
          pendingDeleteAt: null,
          backupCode: cleanedCode,
          updatedAt: new Date(),
        })
        .where(eq(guests.id, activeByCodeOrName[0].id))
        .returning();
      const targetRow = cleared ?? activeByCodeOrName[0];
      const postCount = await getGuestPostCount(targetRow.id);
      let respRow: typeof surveyResponses.$inferSelect | null = null;
      if (targetRow.surveySubmitted) {
        const sr = await db
          .select()
          .from(surveyResponses)
          .where(eq(surveyResponses.guestId, targetRow.id))
          .limit(1);
        respRow = sr[0] ?? null;
      }
      return {
        wasDeleted: false,
        settings: parsedSettings,
        lookup: {
          status: targetRow.tier === 'blacklist' ? 'blacklist' : 'whitelist',
          queriedName: targetRow.fullName,
          guest: serializeGuest(targetRow, postCount, true),
          surveyResponse: respRow ? serializeSurvey(respRow) : null,
          pendingRequest: null,
        },
      };
    }

    // Account was fully deleted — restore from snapshot
    const snapshot = JSON.parse(backupRow.guestSnapshotJson) as {
      guest?: any;
      surveyResponse?: any;
    };
    const g = snapshot.guest;
    if (!g || !g.fullName || !g.normalizedName) {
      throw new Error('BACKUP_NOT_FOUND');
    }

    const restoredGuest = await db.transaction(async (tx) => {
      const existingId = await tx
        .select({ id: guests.id })
        .from(guests)
        .where(eq(guests.id, Number(g.id)))
        .limit(1);

      let safeInviteCode: string | null = g.inviteCode ?? null;
      if (safeInviteCode) {
        const taken = await tx
          .select({ id: guests.id })
          .from(guests)
          .where(eq(guests.inviteCode, safeInviteCode))
          .limit(1);
        if (taken[0]) {
          safeInviteCode = await generateUniqueInviteCode();
        }
      } else {
        safeInviteCode = await generateUniqueInviteCode();
      }

      const [inserted] = await tx
        .insert(guests)
        .values({
          ...(existingId.length === 0 && Number.isInteger(Number(g.id)) && Number(g.id) > 0
            ? { id: Number(g.id) }
            : {}),
          fullName: g.fullName,
          normalizedName: g.normalizedName,
          inviteCode: safeInviteCode,
          role: ['normal', 'vip', 'admin', 'developer'].includes(g.role) ? g.role : 'normal',
          avatarData: g.avatarData ?? null,
          codeUpdatedAt: g.codeUpdatedAt ? new Date(g.codeUpdatedAt) : null,
          linkClicks: Number(g.linkClicks ?? 0),
          lastLinkUsedAt: g.lastLinkUsedAt ? new Date(g.lastLinkUsedAt) : null,
          tier: g.tier === 'blacklist' ? 'blacklist' : 'whitelist',
          adminMessage: g.adminMessage ?? null,
          developerMessage: g.developerMessage ?? null,
          developerMessageAt: g.developerMessageAt ? new Date(g.developerMessageAt) : null,
          developerMessageMode: g.developerMessageMode === 'popup' ? 'popup' : 'message',
          developerPopupHeadline: g.developerPopupHeadline ?? null,
          passcodeHash: g.passcodeHash ?? null,
          passcodeBypassed: Boolean(g.passcodeBypassed),
          passcodeAck: Boolean(g.passcodeAck),
          passcodeUpdatedAt: g.passcodeUpdatedAt ? new Date(g.passcodeUpdatedAt) : null,
          backupCode: cleanedCode,
          pendingDeleteAt: null,
          surveySubmitted: Boolean(g.surveySubmitted),
          createdAt: g.createdAt ? new Date(g.createdAt) : new Date(),
          updatedAt: new Date(),
        })
        .returning();

      await tx.execute(
        sql`SELECT setval(pg_get_serial_sequence('guests', 'id'), COALESCE((SELECT MAX(id) FROM guests), 1), true)`
      );

      if (inserted.id !== Number(g.id) && Number(g.id) > 0) {
        await tx
          .update(weddingPictures)
          .set({ ownerKey: `guest:${inserted.id}` })
          .where(eq(weddingPictures.ownerKey, `guest:${Number(g.id)}`));
      }

      if (snapshot.surveyResponse) {
        const sr = snapshot.surveyResponse;
        await tx.insert(surveyResponses).values({
          guestId: inserted.id,
          attending: Boolean(sr.attending),
          absenceReason: sr.absenceReason ?? null,
          partySize: typeof sr.partySize === 'number' ? sr.partySize : null,
          attendanceScope: sr.attendanceScope ?? null,
          dietaryNotes: sr.dietaryNotes ?? null,
          songRequest: sr.songRequest ?? null,
          coupleMessage: sr.coupleMessage ?? null,
          submittedAt: sr.submittedAt ? new Date(sr.submittedAt) : new Date(),
        });
      }

      // Remove matching archived guest entry in recovery_bin so Admin bin stays synchronized
      await tx
        .delete(recoveryBin)
        .where(
          and(eq(recoveryBin.itemType, 'guest'), eq(recoveryBin.itemLabel, inserted.fullName))
        );

      return inserted;
    });

    await db
      .update(accountBackups)
      .set({ guestId: restoredGuest.id, updatedAt: new Date() })
      .where(eq(accountBackups.backupCode, cleanedCode));

    const postCount = await getGuestPostCount(restoredGuest.id);
    let respRow: typeof surveyResponses.$inferSelect | null = null;
    if (restoredGuest.surveySubmitted) {
      const sr = await db
        .select()
        .from(surveyResponses)
        .where(eq(surveyResponses.guestId, restoredGuest.id))
        .limit(1);
      respRow = sr[0] ?? null;
    }

    return {
      wasDeleted: true,
      settings: parsedSettings,
      lookup: {
        status: restoredGuest.tier === 'blacklist' ? 'blacklist' : 'whitelist',
        queriedName: restoredGuest.fullName,
        guest: serializeGuest(restoredGuest, postCount, true),
        surveyResponse: respRow ? serializeSurvey(respRow) : null,
        pendingRequest: null,
      },
    };
  } catch (error: any) {
    if (error?.message === 'BACKUP_NOT_FOUND') {
      throw error;
    }
    console.error('Database query failed in recoverGuestFromBackupCode:', error);
    throw new Error('Failed to recover account from backup code.', { cause: error });
  }
}

interface MonikaVaultState {
  claimed: boolean;
  passcodeHash: string | null;
  deviceHash: string | null;
  activeSessionId: string | null;
  updatedAt: string;
}

function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}

function safeEqualStrings(a: string | null | undefined, b: string | null | undefined): boolean {
  if (!a || !b) return false;
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function parseMonikaVaultState(raw: string | null | undefined): MonikaVaultState {
  if (!raw) {
    return {
      claimed: false,
      passcodeHash: null,
      deviceHash: null,
      activeSessionId: null,
      updatedAt: new Date(0).toISOString(),
    };
  }
  try {
    const parsed = JSON.parse(raw) as Partial<MonikaVaultState>;
    return {
      claimed: Boolean(parsed.claimed),
      passcodeHash: typeof parsed.passcodeHash === 'string' ? parsed.passcodeHash : null,
      deviceHash: typeof parsed.deviceHash === 'string' ? parsed.deviceHash : null,
      activeSessionId: typeof parsed.activeSessionId === 'string' ? parsed.activeSessionId : null,
      updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : new Date().toISOString(),
    };
  } catch {
    return {
      claimed: false,
      passcodeHash: null,
      deviceHash: null,
      activeSessionId: null,
      updatedAt: new Date(0).toISOString(),
    };
  }
}

async function readMonikaVaultState(): Promise<MonikaVaultState> {
  const rows = await db
    .select({ maintenanceMessage: siteRuntimeState.maintenanceMessage })
    .from(siteRuntimeState)
    .where(eq(siteRuntimeState.key, MONIKA_VAULT_KEY))
    .limit(1);
  return parseMonikaVaultState(rows[0]?.maintenanceMessage);
}

async function writeMonikaVaultState(state: MonikaVaultState): Promise<void> {
  const serialized = JSON.stringify(state);
  await db
    .insert(siteRuntimeState)
    .values({
      key: MONIKA_VAULT_KEY,
      maintenanceMessage: serialized,
    })
    .onConflictDoUpdate({
      target: siteRuntimeState.key,
      set: {
        maintenanceMessage: serialized,
        updatedAt: new Date(),
      },
    });
}

async function buildMonikaSessionBundle(
  activeSessionId: string,
  deviceToken?: string
): Promise<{
  lookup: GuestLookupResult;
  activeSessionId: string;
  deviceToken?: string;
}> {
  await ensureSeeded();
  const rows = await db
    .select()
    .from(guests)
    .where(eq(guests.normalizedName, MONIKA_NORMALIZED_NAME))
    .limit(1);
  const monikaRow = rows[0];
  if (!monikaRow) {
    throw new Error('MONIKA_UNAVAILABLE');
  }
  const postCount = await getGuestPostCount(monikaRow.id);
  const dto = serializeGuest(monikaRow, postCount);

  return {
    activeSessionId,
    deviceToken,
    lookup: {
      status: 'whitelist',
      queriedName: MONIKA_PUBLIC_ALIAS,
      monikaDeviceToken: deviceToken,
      guest: dto,
      surveyResponse: null,
      pendingRequest: null,
    },
  };
}

export async function isMonikaSessionActive(sid?: string | null): Promise<boolean> {
  if (!sid) return false;
  try {
    const vault = await readMonikaVaultState();
    return Boolean(vault.claimed && vault.activeSessionId && safeEqualStrings(sid, vault.activeSessionId));
  } catch (error) {
    console.error('Database query failed in isMonikaSessionActive:', error);
    return false;
  }
}

export async function claimMonikaAccount(secretKey: string): Promise<{
  lookup: GuestLookupResult;
  activeSessionId: string;
  deviceToken: string;
}> {
  await ensureSeeded();
  const trimmed = secretKey.trim();
  if (trimmed.length < 6 || trimmed.length > 128) {
    throw new Error('MONIKA_KEY_INVALID');
  }
  const envSecret = process.env.MONIKA_SECRET_KEY?.trim();
  if (envSecret) {
    throw new Error('MONIKA_ALREADY_LOCKED');
  }

  const vault = await readMonikaVaultState();
  if (vault.claimed) {
    throw new Error('MONIKA_ALREADY_LOCKED');
  }

  const deviceToken = crypto.randomBytes(32).toString('hex');
  const activeSessionId = crypto.randomUUID();
  const nextVault: MonikaVaultState = {
    claimed: true,
    passcodeHash: hashPasscode(trimmed),
    deviceHash: sha256Hex(deviceToken),
    activeSessionId,
    updatedAt: new Date().toISOString(),
  };

  await writeMonikaVaultState(nextVault);
  const bundle = await buildMonikaSessionBundle(activeSessionId, deviceToken);
  return {
    lookup: bundle.lookup,
    activeSessionId,
    deviceToken,
  };
}

export async function verifyMonikaAccess(options: {
  secretKey: string;
  deviceToken?: string | null;
  forceTakeover?: boolean;
}): Promise<{
  lookup: GuestLookupResult;
  activeSessionId: string;
  deviceToken?: string;
} | null> {
  await ensureSeeded();
  const trimmed = options.secretKey.trim();
  if (!trimmed) return null;

  const vault = await readMonikaVaultState();
  const envSecret = process.env.MONIKA_SECRET_KEY?.trim();
  const matchesEnv = Boolean(envSecret && safeEqualStrings(trimmed, envSecret));
  const matchesStored = Boolean(
    vault.claimed && vault.passcodeHash && verifyPasscode(trimmed, vault.passcodeHash)
  );

  if (!matchesEnv && !matchesStored) {
    return null;
  }

  const suppliedDeviceHash = options.deviceToken?.trim() ? sha256Hex(options.deviceToken.trim()) : null;
  const deviceMatches = Boolean(vault.deviceHash && safeEqualStrings(suppliedDeviceHash, vault.deviceHash));

  if (!options.forceTakeover && !matchesEnv && !deviceMatches) {
    return null;
  }

  const activeSessionId = crypto.randomUUID();
  const shouldRotateDevice = Boolean(options.forceTakeover || !deviceMatches || !vault.deviceHash);
  const issuedDeviceToken = shouldRotateDevice ? crypto.randomBytes(32).toString('hex') : undefined;
  const nextDeviceHash = issuedDeviceToken
    ? sha256Hex(issuedDeviceToken)
    : vault.deviceHash || sha256Hex(crypto.randomBytes(32).toString('hex'));

  await writeMonikaVaultState({
    claimed: true,
    passcodeHash: vault.passcodeHash ?? (matchesEnv ? hashPasscode(trimmed) : null),
    deviceHash: nextDeviceHash,
    activeSessionId,
    updatedAt: new Date().toISOString(),
  });

  return buildMonikaSessionBundle(activeSessionId, issuedDeviceToken);
}

export async function checkMonikaLookupGate(
  rawQuery: string,
  deviceToken?: string | null
): Promise<
  | { kind: 'authenticated'; lookup: GuestLookupResult; activeSessionId: string }
  | { kind: 'gate'; gate: 'claim' | 'verify' }
  | { kind: 'silent_reject' }
  | null
> {
  const cleaned = cleanDisplayName(rawQuery);
  const lower = cleaned.toLowerCase();

  if (lower.startsWith('monika:')) {
    const secret = cleaned.slice('monika:'.length).trim();
    const verified = await verifyMonikaAccess({
      secretKey: secret,
      deviceToken,
      forceTakeover: true,
    });
    if (!verified) {
      return { kind: 'silent_reject' };
    }
    return {
      kind: 'authenticated',
      lookup: verified.lookup,
      activeSessionId: verified.activeSessionId,
    };
  }

  if (lower !== 'monika') {
    return null;
  }

  const envSecret = process.env.MONIKA_SECRET_KEY?.trim();
  const vault = await readMonikaVaultState();
  if (envSecret || vault.claimed) {
    return { kind: 'gate', gate: 'verify' };
  }

  return { kind: 'gate', gate: 'claim' };
}

// ==================== 48-HOUR RECOVERY BIN ====================
const RECOVERY_WINDOW_MS = 48 * 60 * 60 * 1000;

async function archiveToRecoveryBin(input: {
  itemType: RecoveryItemType;
  itemLabel: string;
  summary?: string | null;
  payload: unknown;
  deletedBy?: string;
}): Promise<void> {
  const expiresAt = new Date(Date.now() + RECOVERY_WINDOW_MS);
  await db.insert(recoveryBin).values({
    itemType: input.itemType,
    itemLabel: input.itemLabel.slice(0, 200),
    summary: input.summary ? input.summary.slice(0, 240) : null,
    payloadJson: JSON.stringify(input.payload),
    deletedBy: input.deletedBy || 'Admin',
    expiresAt,
  });
}

function serializeRecoveryBinRow(row: typeof recoveryBin.$inferSelect): RecoveryBinItemDTO {
  return {
    id: row.id,
    itemType: row.itemType as RecoveryItemType,
    itemLabel: row.itemLabel,
    summary: row.summary ?? null,
    deletedBy: row.deletedBy,
    deletedAt: row.deletedAt.toISOString(),
    expiresAt: row.expiresAt.toISOString(),
  };
}

function extractPostPayloadMediaFileIds(payloadJson: string): string[] {
  try {
    const parsed = JSON.parse(payloadJson) as {
      kind?: string;
      mediaItems?: Array<{ mediaUrl?: string | null }>;
    };
    if (parsed?.kind !== 'post' || !Array.isArray(parsed.mediaItems)) return [];
    const ids: string[] = [];
    for (const item of parsed.mediaItems) {
      if (typeof item?.mediaUrl === 'string' && item.mediaUrl.startsWith('/api/media/')) {
        const fileId = item.mediaUrl.slice('/api/media/'.length).split('?')[0].trim();
        if (fileId && /^[a-zA-Z0-9_-]+\.[a-z0-9]+$/i.test(fileId)) {
          ids.push(fileId);
        }
      }
    }
    return ids;
  } catch {
    return [];
  }
}

async function cleanupOrphanedMediaFiles(candidateFileIds: string[]): Promise<void> {
  const uniqueIds = Array.from(new Set(candidateFileIds.filter(Boolean)));
  if (uniqueIds.length === 0) return;

  const remainingRecoveryPosts = await db
    .select({ payloadJson: recoveryBin.payloadJson })
    .from(recoveryBin)
    .where(eq(recoveryBin.itemType, 'post'));

  const activeRecoveryFileIds = new Set<string>();
  for (const row of remainingRecoveryPosts) {
    for (const id of extractPostPayloadMediaFileIds(row.payloadJson)) {
      activeRecoveryFileIds.add(id);
    }
  }

  for (const fileId of uniqueIds) {
    if (activeRecoveryFileIds.has(fileId)) continue;
    const mediaUrl = `/api/media/${fileId}`;
    const liveRef = await db
      .select({ id: pictureMediaItems.id })
      .from(pictureMediaItems)
      .where(eq(pictureMediaItems.mediaUrl, mediaUrl))
      .limit(1);
    if (liveRef.length > 0) continue;

    await deleteMediaFileFromDb(fileId);
    const diskPath = path.resolve(process.cwd(), 'data', 'media', fileId);
    if (diskPath.startsWith(path.resolve(process.cwd(), 'data', 'media') + path.sep)) {
      try {
        if (fs.existsSync(diskPath)) fs.unlinkSync(diskPath);
      } catch {
        // Non-blocking cleanup
      }
    }
  }
}

export async function pruneExpiredRecoveryBin(): Promise<number> {
  const now = new Date();
  const expired = await db
    .select()
    .from(recoveryBin)
    .where(lte(recoveryBin.expiresAt, now));
  if (expired.length === 0) return 0;

  const candidateFileIds = expired.flatMap((row) =>
    row.itemType === 'post' ? extractPostPayloadMediaFileIds(row.payloadJson) : []
  );

  await db.delete(recoveryBin).where(lte(recoveryBin.expiresAt, now));
  await cleanupOrphanedMediaFiles(candidateFileIds);
  return expired.length;
}

export async function listRecoveryBinItems(): Promise<RecoveryBinItemDTO[]> {
  try {
    await pruneExpiredRecoveryBin();
    const now = new Date();
    const rows = await db
      .select()
      .from(recoveryBin)
      .where(gt(recoveryBin.expiresAt, now))
      .orderBy(desc(recoveryBin.deletedAt));
    return rows.map(serializeRecoveryBinRow);
  } catch (error) {
    console.error('Database query failed in listRecoveryBinItems:', error);
    throw new Error('Failed to load recovery bin.', { cause: error });
  }
}

export type RestoreRecoveryOutcome =
  | { itemType: 'guest'; guest: GuestDTO }
  | { itemType: 'post'; pictureId: number }
  | { itemType: 'message'; messageKind: 'comment' | 'guest_admin_msg' | 'guest_dev_msg' | 'global_msg'; guest?: GuestDTO; runtimeState?: SiteRuntimeStateDTO };

export async function restoreRecoveryBinItem(recoveryId: number): Promise<RestoreRecoveryOutcome | null> {
  try {
    await ensureSeeded();
    const rows = await db
      .select()
      .from(recoveryBin)
      .where(eq(recoveryBin.id, recoveryId))
      .limit(1);
    const binRow = rows[0];
    if (!binRow) return null;

    if (binRow.expiresAt.getTime() <= Date.now()) {
      await pruneExpiredRecoveryBin();
      throw new Error('RECOVERY_EXPIRED');
    }

    const parsed = JSON.parse(binRow.payloadJson) as any;

    if (parsed.kind === 'guest') {
      const g = parsed.guest;
      if (!g || !g.fullName || !g.normalizedName) {
        throw new Error('INVALID_RECOVERY_PAYLOAD');
      }

      const restoredGuest = await db.transaction(async (tx) => {
        const conflictNorm = await tx
          .select({ id: guests.id })
          .from(guests)
          .where(eq(guests.normalizedName, g.normalizedName))
          .limit(1);
        if (conflictNorm[0]) {
          throw new Error('GUEST_ALREADY_EXISTS');
        }

        const existingId = await tx
          .select({ id: guests.id })
          .from(guests)
          .where(eq(guests.id, Number(g.id)))
          .limit(1);

        let safeInviteCode: string | null = g.inviteCode ?? null;
        if (safeInviteCode) {
          const codeTaken = await tx
            .select({ id: guests.id })
            .from(guests)
            .where(eq(guests.inviteCode, safeInviteCode))
            .limit(1);
          if (codeTaken[0]) {
            safeInviteCode = await generateUniqueInviteCode();
          }
        } else {
          safeInviteCode = await generateUniqueInviteCode();
        }

        const insertValues: typeof guests.$inferInsert = {
          ...(existingId.length === 0 && Number.isInteger(Number(g.id)) && Number(g.id) > 0
            ? { id: Number(g.id) }
            : {}),
          fullName: g.fullName,
          normalizedName: g.normalizedName,
          inviteCode: safeInviteCode,
          role: ['normal', 'vip', 'admin', 'developer'].includes(g.role) ? g.role : 'normal',
          avatarData: g.avatarData ?? null,
          codeUpdatedAt: g.codeUpdatedAt ? new Date(g.codeUpdatedAt) : null,
          linkClicks: Number(g.linkClicks ?? 0),
          lastLinkUsedAt: g.lastLinkUsedAt ? new Date(g.lastLinkUsedAt) : null,
          tier: ['whitelist', 'unknown', 'blacklist'].includes(g.tier) ? g.tier : 'whitelist',
          adminMessage: g.adminMessage ?? null,
          developerMessage: g.developerMessage ?? null,
          developerMessageAt: g.developerMessageAt ? new Date(g.developerMessageAt) : null,
          developerMessageMode: g.developerMessageMode === 'popup' ? 'popup' : 'message',
          developerPopupHeadline: g.developerPopupHeadline ?? null,
          passcodeHash: g.passcodeHash ?? null,
          passcodeBypassed: Boolean(g.passcodeBypassed),
          passcodeAck: Boolean(g.passcodeAck),
          passcodeUpdatedAt: g.passcodeUpdatedAt ? new Date(g.passcodeUpdatedAt) : null,
          surveySubmitted: Boolean(g.surveySubmitted),
          createdAt: g.createdAt ? new Date(g.createdAt) : new Date(),
          updatedAt: new Date(),
        };

        const [insertedGuest] = await tx.insert(guests).values(insertValues).returning();
        await tx.execute(
          sql`SELECT setval(pg_get_serial_sequence('guests', 'id'), COALESCE((SELECT MAX(id) FROM guests), 1), true)`
        );

        if (insertedGuest.id !== Number(g.id) && Number(g.id) > 0) {
          await tx
            .update(weddingPictures)
            .set({ ownerKey: `guest:${insertedGuest.id}` })
            .where(eq(weddingPictures.ownerKey, `guest:${Number(g.id)}`));
        }

        if (parsed.surveyResponse) {
          const sr = parsed.surveyResponse;
          await tx.insert(surveyResponses).values({
            guestId: insertedGuest.id,
            attending: Boolean(sr.attending),
            absenceReason: sr.absenceReason ?? null,
            partySize: typeof sr.partySize === 'number' ? sr.partySize : null,
            attendanceScope: sr.attendanceScope ?? null,
            dietaryNotes: sr.dietaryNotes ?? null,
            songRequest: sr.songRequest ?? null,
            coupleMessage: sr.coupleMessage ?? null,
            submittedAt: sr.submittedAt ? new Date(sr.submittedAt) : new Date(),
          });
        }

        await tx.delete(recoveryBin).where(eq(recoveryBin.id, recoveryId));
        return insertedGuest;
      });

      return {
        itemType: 'guest',
        guest: serializeGuest(restoredGuest, await getGuestPostCount(restoredGuest.id)),
      };
    }

    if (parsed.kind === 'post') {
      const pic = parsed.picture;
      const items = Array.isArray(parsed.mediaItems) ? parsed.mediaItems : [];
      const cmts = Array.isArray(parsed.comments) ? parsed.comments : [];
      const rxns = Array.isArray(parsed.reactions) ? parsed.reactions : [];
      if (!pic || !pic.imageData) {
        throw new Error('INVALID_RECOVERY_PAYLOAD');
      }

      const restoredPic = await db.transaction(async (tx) => {
        const existingId = await tx
          .select({ id: weddingPictures.id })
          .from(weddingPictures)
          .where(eq(weddingPictures.id, Number(pic.id)))
          .limit(1);

        const [inserted] = await tx
          .insert(weddingPictures)
          .values({
            ...(existingId.length === 0 && Number.isInteger(Number(pic.id)) && Number(pic.id) > 0
              ? { id: Number(pic.id) }
              : {}),
            ownerKey: pic.ownerKey ?? null,
            uploaderName: pic.uploaderName || ANONYMOUS_PICTURE_AUTHOR,
            caption: pic.caption ?? null,
            imageData: pic.imageData,
            sourceType: pic.sourceType === 'camera' ? 'camera' : 'files',
            guardianStatus: 'approved',
            guardianNote: pic.guardianNote ?? null,
            publishAt: pic.publishAt ? new Date(pic.publishAt) : new Date(),
            createdAt: pic.createdAt ? new Date(pic.createdAt) : new Date(),
          })
          .returning();

        await tx.execute(
          sql`SELECT setval(pg_get_serial_sequence('wedding_pictures', 'id'), COALESCE((SELECT MAX(id) FROM wedding_pictures), 1), true)`
        );

        if (items.length > 0) {
          await tx.insert(pictureMediaItems).values(
            items.map((m: any, idx: number) => ({
              pictureId: inserted.id,
              sortOrder: typeof m.sortOrder === 'number' ? m.sortOrder : idx,
              mediaType: m.mediaType === 'video' ? 'video' : 'image',
              imageData: m.imageData,
              mediaUrl: m.mediaUrl ?? null,
              mimeType: m.mimeType ?? null,
              durationSeconds: typeof m.durationSeconds === 'number' ? m.durationSeconds : null,
              createdAt: m.createdAt ? new Date(m.createdAt) : new Date(),
            }))
          );
        }

        if (cmts.length > 0) {
          await tx.insert(pictureComments).values(
            cmts.map((c: any) => ({
              pictureId: inserted.id,
              authorName: c.authorName || ANONYMOUS_PICTURE_AUTHOR,
              message: c.message,
              createdAt: c.createdAt ? new Date(c.createdAt) : new Date(),
            }))
          );
        }

        if (rxns.length > 0) {
          for (const r of rxns) {
            await tx
              .insert(pictureReactions)
              .values({
                pictureId: inserted.id,
                reactorKey: r.reactorKey,
                emoji: r.emoji,
                createdAt: r.createdAt ? new Date(r.createdAt) : new Date(),
              })
              .onConflictDoNothing();
          }
        }

        await tx.delete(recoveryBin).where(eq(recoveryBin.id, recoveryId));
        return inserted;
      });

      return { itemType: 'post', pictureId: restoredPic.id };
    }

    if (parsed.kind === 'comment') {
      const targetPicId = Number(parsed.pictureId);
      const cmt = parsed.comment;
      if (!cmt || !cmt.message) {
        throw new Error('INVALID_RECOVERY_PAYLOAD');
      }
      const parent = await db
        .select({ id: weddingPictures.id })
        .from(weddingPictures)
        .where(eq(weddingPictures.id, targetPicId))
        .limit(1);
      if (!parent[0]) {
        throw new Error('PARENT_POST_MISSING');
      }

      await db.transaction(async (tx) => {
        await tx.insert(pictureComments).values({
          pictureId: targetPicId,
          authorName: cmt.authorName || ANONYMOUS_PICTURE_AUTHOR,
          message: cmt.message,
          createdAt: cmt.createdAt ? new Date(cmt.createdAt) : new Date(),
        });
        await tx.delete(recoveryBin).where(eq(recoveryBin.id, recoveryId));
      });
      return { itemType: 'message', messageKind: 'comment' };
    }

    if (parsed.kind === 'guest_admin_msg' || parsed.kind === 'guest_dev_msg') {
      const targetGuestId = Number(parsed.guestId);
      const existingGuest = await db
        .select()
        .from(guests)
        .where(eq(guests.id, targetGuestId))
        .limit(1);
      if (!existingGuest[0]) {
        throw new Error('GUEST_MISSING');
      }

      const [updatedGuest] = await db.transaction(async (tx) => {
        const res = await tx
          .update(guests)
          .set(
            parsed.kind === 'guest_admin_msg'
              ? { adminMessage: parsed.message, updatedAt: new Date() }
              : {
                  developerMessage: parsed.message || null,
                  developerMessageMode: parsed.mode === 'popup' ? 'popup' : 'message',
                  developerPopupHeadline: parsed.headline ?? null,
                  developerMessageAt: parsed.developerMessageAt
                    ? new Date(parsed.developerMessageAt)
                    : new Date(),
                  updatedAt: new Date(),
                }
          )
          .where(eq(guests.id, targetGuestId))
          .returning();
        await tx.delete(recoveryBin).where(eq(recoveryBin.id, recoveryId));
        return res;
      });

      return {
        itemType: 'message',
        messageKind: parsed.kind,
        guest: serializeGuest(updatedGuest, await getGuestPostCount(updatedGuest.id)),
      };
    }

    if (parsed.kind === 'global_msg') {
      const [updatedState] = await db.transaction(async (tx) => {
        const res = await tx
          .update(siteRuntimeState)
          .set({
            globalMessage: parsed.message,
            globalMessageUpdatedAt: parsed.globalMessageUpdatedAt
              ? new Date(parsed.globalMessageUpdatedAt)
              : new Date(),
            updatedAt: new Date(),
          })
          .where(eq(siteRuntimeState.key, 'global'))
          .returning();
        await tx.delete(recoveryBin).where(eq(recoveryBin.id, recoveryId));
        return res;
      });

      return {
        itemType: 'message',
        messageKind: 'global_msg',
        runtimeState: updatedState ? serializeRuntimeStateRow(updatedState) : await getSiteRuntimeState(),
      };
    }

    throw new Error('INVALID_RECOVERY_PAYLOAD');
  } catch (error: any) {
    if (
      [
        'RECOVERY_EXPIRED',
        'GUEST_ALREADY_EXISTS',
        'PARENT_POST_MISSING',
        'GUEST_MISSING',
        'INVALID_RECOVERY_PAYLOAD',
      ].includes(error?.message)
    ) {
      throw error;
    }
    console.error('Database query failed in restoreRecoveryBinItem:', error);
    throw new Error('Failed to recover deleted item.', { cause: error });
  }
}

export async function permanentlyDeleteRecoveryBinItem(recoveryId: number): Promise<boolean> {
  try {
    const existing = await db
      .select()
      .from(recoveryBin)
      .where(eq(recoveryBin.id, recoveryId))
      .limit(1);
    const row = existing[0];
    if (!row) return false;

    const candidateFileIds =
      row.itemType === 'post' ? extractPostPayloadMediaFileIds(row.payloadJson) : [];

    await db.delete(recoveryBin).where(eq(recoveryBin.id, recoveryId));
    await cleanupOrphanedMediaFiles(candidateFileIds);
    return true;
  } catch (error) {
    console.error('Database query failed in permanentlyDeleteRecoveryBinItem:', error);
    throw new Error('Failed to permanently delete recovery item.', { cause: error });
  }
}

// ==================== 4-DIGIT GUEST PASSCODES ====================

export async function verifyGuestFourDigitPasscode(
  guestId: number,
  passcode: string
): Promise<GuestLookupResult | null> {
  try {
    await ensureSeeded();
    const cleanedPin = passcode.trim();
    if (!isValidFourDigitPasscode(cleanedPin)) {
      return null;
    }
    const rows = await db.select().from(guests).where(eq(guests.id, guestId)).limit(1);
    const guestRow = rows[0];
    if (!guestRow || guestRow.tier !== 'whitelist' || !guestRow.passcodeHash) {
      return null;
    }
    if (!verifyPasscode(cleanedPin, guestRow.passcodeHash)) {
      return null;
    }
    return getGuestSessionById(guestRow.id);
  } catch (error) {
    console.error('Database query failed in verifyGuestFourDigitPasscode:', error);
    throw new Error('Failed to verify 4-digit passcode.', { cause: error });
  }
}

export async function setupGuestFourDigitPasscode(
  guestId: number,
  passcode: string,
  confirmedResetPolicy: boolean
): Promise<GuestDTO | null> {
  try {
    await ensureSeeded();
    const cleanedPin = passcode.trim();
    if (!isValidFourDigitPasscode(cleanedPin)) {
      throw new Error('INVALID_FOUR_DIGIT_PASSCODE');
    }
    if (!confirmedResetPolicy) {
      throw new Error('RESET_POLICY_NOT_CONFIRMED');
    }
    const existing = await db.select().from(guests).where(eq(guests.id, guestId)).limit(1);
    if (!existing[0]) return null;
    if (isDeveloperGuestRow(existing[0]) || isMonikaGuestRow(existing[0])) {
      throw new Error('PROTECTED_ACCOUNT');
    }
    if (existing[0].passcodeHash) {
      throw new Error('ALREADY_HAS_PASSCODE');
    }

    const now = new Date();
    const [updated] = await db
      .update(guests)
      .set({
        passcodeHash: hashPasscode(cleanedPin),
        passcodeBypassed: false,
        passcodeAck: true,
        passcodeUpdatedAt: now,
        updatedAt: now,
      })
      .where(eq(guests.id, guestId))
      .returning();

    if (!updated) return null;
    return serializeGuest(updated, await getGuestPostCount(updated.id), true);
  } catch (error: any) {
    if (
      [
        'INVALID_FOUR_DIGIT_PASSCODE',
        'RESET_POLICY_NOT_CONFIRMED',
        'PROTECTED_ACCOUNT',
        'ALREADY_HAS_PASSCODE',
      ].includes(error?.message)
    ) {
      throw error;
    }
    console.error('Database query failed in setupGuestFourDigitPasscode:', error);
    throw new Error('Failed to set 4-digit passcode.', { cause: error });
  }
}

export async function changeGuestFourDigitPasscode(
  guestId: number,
  currentPasscode: string | null | undefined,
  newPasscode: string,
  confirmedResetPolicy: boolean
): Promise<GuestDTO | null> {
  try {
    await ensureSeeded();
    const cleanedNewPin = newPasscode.trim();
    if (!isValidFourDigitPasscode(cleanedNewPin)) {
      throw new Error('INVALID_FOUR_DIGIT_PASSCODE');
    }

    const existing = await db.select().from(guests).where(eq(guests.id, guestId)).limit(1);
    const guestRow = existing[0];
    if (!guestRow) return null;
    if (isDeveloperGuestRow(guestRow) || isMonikaGuestRow(guestRow)) {
      throw new Error('PROTECTED_ACCOUNT');
    }

    if (guestRow.passcodeHash) {
      const cleanedCurrent = typeof currentPasscode === 'string' ? currentPasscode.trim() : '';
      if (!isValidFourDigitPasscode(cleanedCurrent) || !verifyPasscode(cleanedCurrent, guestRow.passcodeHash)) {
        throw new Error('INVALID_CURRENT_PASSCODE');
      }
    }

    if (!confirmedResetPolicy && !guestRow.passcodeAck) {
      throw new Error('RESET_POLICY_NOT_CONFIRMED');
    }

    const now = new Date();
    const [updated] = await db
      .update(guests)
      .set({
        passcodeHash: hashPasscode(cleanedNewPin),
        passcodeBypassed: false,
        passcodeAck: true,
        passcodeUpdatedAt: now,
        updatedAt: now,
      })
      .where(eq(guests.id, guestId))
      .returning();

    if (!updated) return null;
    return serializeGuest(updated, await getGuestPostCount(updated.id), true);
  } catch (error: any) {
    if (
      [
        'INVALID_FOUR_DIGIT_PASSCODE',
        'INVALID_CURRENT_PASSCODE',
        'RESET_POLICY_NOT_CONFIRMED',
        'PROTECTED_ACCOUNT',
      ].includes(error?.message)
    ) {
      throw error;
    }
    console.error('Database query failed in changeGuestFourDigitPasscode:', error);
    throw new Error('Failed to update 4-digit passcode.', { cause: error });
  }
}

export async function adminUpdateGuestPasscode(
  guestId: number,
  action: 'set' | 'remove',
  passcode?: string | null
): Promise<{ guest: GuestDTO; assignedPasscode: string | null } | null> {
  try {
    await ensureSeeded();
    const existing = await db.select().from(guests).where(eq(guests.id, guestId)).limit(1);
    if (!existing[0]) return null;
    if (isDeveloperGuestRow(existing[0]) || isMonikaGuestRow(existing[0])) {
      throw new Error('PROTECTED_ACCOUNT');
    }

    const now = new Date();
    if (action === 'remove') {
      const [updated] = await db
        .update(guests)
        .set({
          passcodeHash: null,
          passcodeBypassed: true,
          passcodeAck: false,
          passcodeUpdatedAt: now,
          updatedAt: now,
        })
        .where(eq(guests.id, guestId))
        .returning();
      return {
        guest: serializeGuest(updated, await getGuestPostCount(updated.id)),
        assignedPasscode: null,
      };
    }

    const requestedPin = typeof passcode === 'string' ? passcode.trim() : '';
    const finalPin = requestedPin ? requestedPin : generateRandomFourDigitPasscode();
    if (!isValidFourDigitPasscode(finalPin)) {
      throw new Error('INVALID_FOUR_DIGIT_PASSCODE');
    }

    const [updated] = await db
      .update(guests)
      .set({
        passcodeHash: hashPasscode(finalPin),
        passcodeBypassed: false,
        passcodeAck: true,
        passcodeUpdatedAt: now,
        updatedAt: now,
      })
      .where(eq(guests.id, guestId))
      .returning();

    return {
      guest: serializeGuest(updated, await getGuestPostCount(updated.id)),
      assignedPasscode: finalPin,
    };
  } catch (error: any) {
    if (error?.message === 'INVALID_FOUR_DIGIT_PASSCODE' || error?.message === 'PROTECTED_ACCOUNT') {
      throw error;
    }
    console.error('Database query failed in adminUpdateGuestPasscode:', error);
    throw new Error('Failed to update guest passcode.', { cause: error });
  }
}

// ==================== MUSIC AUTO-NEXT & REPEAT ====================

export async function advanceOrRepeatMusicTrack(
  expectedUrl?: string | null
): Promise<{ state: SiteRuntimeStateDTO; changed: boolean }> {
  const current = await getSiteRuntimeState();
  if (!current.music.url || !current.music.isPlaying) {
    return { state: current, changed: false };
  }
  if (expectedUrl && current.music.url !== expectedUrl) {
    return { state: current, changed: false };
  }
  const lastUpdatedMs = current.music.updatedAt ? Date.parse(current.music.updatedAt) : 0;
  if (lastUpdatedMs > 0 && Date.now() - lastUpdatedMs < 2500 && current.music.positionMs === 0) {
    return { state: current, changed: false };
  }

  const now = new Date();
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
    return { state, changed: true };
  }

  const state = await updateSiteRuntimeState({
    musicIsPlaying: true,
    musicPositionMs: 0,
    musicUpdatedAt: now,
  });
  return { state, changed: true };
}

// ==================== PUBLIC & DIRECT CHAT ====================

export const CHAT_FIRST_TEXT_LIMIT = 3;
export const ANONYMOUS_CHAT_LABEL = 'Guest';

const CHAT_ACTIVE_WINDOW_MS = 2 * 60 * 1000;
const CHAT_RECENT_WINDOW_MS = 15 * 60 * 1000;
const guestLastSeenMs = new Map<number, number>();

export function touchGuestPresence(guestId: number): void {
  if (Number.isInteger(guestId) && guestId > 0) {
    guestLastSeenMs.set(guestId, Date.now());
  }
}

export function getGuestActiveStatus(guestRow: {
  id: number;
  lastLinkUsedAt?: Date | null;
} | undefined): {
  activeStatus: ChatActiveStatus;
  activeLabel: string;
  lastActiveAt: string | null;
} {
  if (!guestRow) {
    return {
      activeStatus: 'offline',
      activeLabel: 'Offline',
      lastActiveAt: null,
    };
  }
  const memTs = guestLastSeenMs.get(guestRow.id) ?? 0;
  const dbTs = guestRow.lastLinkUsedAt ? guestRow.lastLinkUsedAt.getTime() : 0;
  const lastTs = Math.max(memTs, dbTs);
  if (!lastTs) {
    return {
      activeStatus: 'offline',
      activeLabel: 'Offline',
      lastActiveAt: null,
    };
  }
  const ageMs = Math.max(0, Date.now() - lastTs);
  const lastActiveAt = new Date(lastTs).toISOString();
  if (ageMs <= CHAT_ACTIVE_WINDOW_MS) {
    return {
      activeStatus: 'active',
      activeLabel: 'Active now',
      lastActiveAt,
    };
  }
  if (ageMs <= CHAT_RECENT_WINDOW_MS) {
    const mins = Math.max(1, Math.round(ageMs / 60_000));
    return {
      activeStatus: 'recent',
      activeLabel: `Active ${mins}m ago`,
      lastActiveAt,
    };
  }
  return {
    activeStatus: 'offline',
    activeLabel: 'Offline',
    lastActiveAt,
  };
}

function toAnonymousChatParticipant(
  guestRow: typeof guests.$inferSelect
): ChatParticipantSummaryDTO {
  const presence = getGuestActiveStatus(guestRow);
  return {
    id: guestRow.id,
    displayName: ANONYMOUS_CHAT_LABEL,
    avatarData: guestRow.avatarData ?? null,
    activeStatus: presence.activeStatus,
    activeLabel: presence.activeLabel,
    lastActiveAt: presence.lastActiveAt,
  };
}

export function buildChatPairKey(guestA: number, guestB: number): string {
  return guestA < guestB ? `${guestA}:${guestB}` : `${guestB}:${guestA}`;
}

function parseChatAttachments(raw?: string | null): ChatAttachmentDTO[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item: any) =>
          item &&
          typeof item.url === 'string' &&
          typeof item.fileName === 'string' &&
          ['image', 'video', 'file'].includes(item.mediaType)
      )
      .slice(0, 6)
      .map((item: any) => ({
        id: typeof item.id === 'string' ? item.id : crypto.randomUUID(),
        mediaType: item.mediaType as 'image' | 'video' | 'file',
        url: item.url,
        fileName: item.fileName.slice(0, 180),
        mimeType: typeof item.mimeType === 'string' ? item.mimeType : 'application/octet-stream',
        sizeBytes: Math.max(0, Number(item.sizeBytes ?? 0)),
      }));
  } catch {
    return [];
  }
}

function resolveChatSenderDisplay(
  guestRow: typeof guests.$inferSelect | undefined
): {
  senderName: string;
  senderAvatarData: string | null;
  senderRole: GuestRole;
  isDeveloperSender: boolean;
  senderActiveStatus: ChatActiveStatus;
  senderActiveLabel: string;
} {
  const presence = getGuestActiveStatus(guestRow);
  return {
    senderName: ANONYMOUS_CHAT_LABEL,
    senderAvatarData: guestRow?.avatarData ?? null,
    senderRole: 'normal',
    isDeveloperSender: false,
    senderActiveStatus: presence.activeStatus,
    senderActiveLabel: presence.activeLabel,
  };
}

function serializeChatMessageRow(
  row: typeof chatMessages.$inferSelect,
  guestMap: Map<number, typeof guests.$inferSelect>,
  viewerGuestId: number,
  isViewerPrivileged: boolean
): ChatMessageDTO {
  const senderRow = guestMap.get(row.senderGuestId);
  const sender = resolveChatSenderDisplay(senderRow);
  return {
    id: row.id,
    scope: row.scope === 'direct' ? 'direct' : 'public',
    pairKey: row.pairKey ?? null,
    senderGuestId: row.senderGuestId,
    senderName: sender.senderName,
    senderAvatarData: sender.senderAvatarData,
    senderRole: sender.senderRole,
    isDeveloperSender: sender.isDeveloperSender,
    senderActiveStatus: sender.senderActiveStatus,
    senderActiveLabel: sender.senderActiveLabel,
    body: row.body,
    attachments: parseChatAttachments(row.attachmentsJson),
    canDelete: isViewerPrivileged || row.senderGuestId === viewerGuestId,
    createdAt: row.createdAt.toISOString(),
  };
}

export async function getChatOverview(viewerGuestId: number): Promise<{
  threads: ChatThreadSummaryDTO[];
  pendingRequestCount: number;
  publicMessageCount: number;
}> {
  try {
    await ensureSeeded();
    const [allGuests, myThreads, publicCountRows] = await Promise.all([
      db
        .select()
        .from(guests)
        .where(eq(guests.tier, 'whitelist'))
        .orderBy(asc(guests.id)),
      db
        .select()
        .from(chatThreads)
        .where(
          or(
            eq(chatThreads.initiatorGuestId, viewerGuestId),
            eq(chatThreads.recipientGuestId, viewerGuestId)
          )
        ),
      db
        .select({ count: sql<number>`count(*)::int` })
        .from(chatMessages)
        .where(eq(chatMessages.scope, 'public')),
    ]);

    const visibleOthers = allGuests.filter(
      (g) => g.id !== viewerGuestId && !isMonikaGuestRow(g)
    );

    const threadByPair = new Map<string, typeof chatThreads.$inferSelect>();
    for (const th of myThreads) {
      threadByPair.set(th.pairKey, th);
    }

    const pairKeys = myThreads.map((t) => t.pairKey);
    const latestMessageByPair = new Map<string, typeof chatMessages.$inferSelect>();
    if (pairKeys.length > 0) {
      const dmRows = await db
        .select()
        .from(chatMessages)
        .where(and(eq(chatMessages.scope, 'direct'), inArray(chatMessages.pairKey, pairKeys)))
        .orderBy(desc(chatMessages.createdAt), desc(chatMessages.id));
      for (const msg of dmRows) {
        if (msg.pairKey && !latestMessageByPair.has(msg.pairKey)) {
          latestMessageByPair.set(msg.pairKey, msg);
        }
      }
    }

    const threads: ChatThreadSummaryDTO[] = visibleOthers.map((other) => {
      const pairKey = buildChatPairKey(viewerGuestId, other.id);
      const thread = threadByPair.get(pairKey);
      const latestMsg = latestMessageByPair.get(pairKey);
      const latestAttachments = latestMsg ? parseChatAttachments(latestMsg.attachmentsJson) : [];
      const preview = latestMsg
        ? latestMsg.body.trim() ||
          (latestAttachments.length > 0
            ? `[Attachment: ${latestAttachments[0].fileName}]`
            : '')
        : null;
      const status: 'none' | 'pending' | 'trusted' | 'declined' = thread
        ? (thread.status as 'pending' | 'trusted' | 'declined')
        : 'none';
      const unreadPendingRequest = Boolean(
        thread && thread.status === 'pending' && thread.recipientGuestId === viewerGuestId
      );

      return {
        otherGuest: toAnonymousChatParticipant(other),
        pairKey,
        status,
        initiatorGuestId: thread?.initiatorGuestId ?? null,
        recipientGuestId: thread?.recipientGuestId ?? null,
        firstTextCount: thread?.firstTextCount ?? 0,
        maxFirstTextItems: CHAT_FIRST_TEXT_LIMIT,
        lastMessagePreview: preview ? preview.slice(0, 80) : null,
        lastMessageAt: latestMsg ? latestMsg.createdAt.toISOString() : null,
        unreadPendingRequest,
      };
    });

    const statusRank: Record<ChatActiveStatus, number> = {
      active: 0,
      recent: 1,
      offline: 2,
    };

    threads.sort((a, b) => {
      if (a.unreadPendingRequest !== b.unreadPendingRequest) {
        return a.unreadPendingRequest ? -1 : 1;
      }
      if (a.lastMessageAt && b.lastMessageAt) {
        return Date.parse(b.lastMessageAt) - Date.parse(a.lastMessageAt);
      }
      if (a.lastMessageAt) return -1;
      if (b.lastMessageAt) return 1;
      const rankDiff =
        statusRank[a.otherGuest.activeStatus] - statusRank[b.otherGuest.activeStatus];
      if (rankDiff !== 0) return rankDiff;
      return a.otherGuest.id - b.otherGuest.id;
    });

    return {
      threads,
      pendingRequestCount: threads.filter((t) => t.unreadPendingRequest).length,
      publicMessageCount: Number(publicCountRows[0]?.count ?? 0),
    };
  } catch (error) {
    console.error('Database query failed in getChatOverview:', error);
    throw new Error('Failed to load chat directory.', { cause: error });
  }
}

export async function listPublicChatMessages(
  viewerGuestId: number,
  isViewerPrivileged: boolean
): Promise<ChatMessageDTO[]> {
  try {
    await ensureSeeded();
    const rows = await db
      .select()
      .from(chatMessages)
      .where(eq(chatMessages.scope, 'public'))
      .orderBy(desc(chatMessages.createdAt), desc(chatMessages.id))
      .limit(150);

    const chronological = [...rows].reverse();
    const senderIds = Array.from(new Set(chronological.map((r) => r.senderGuestId)));
    const senderRows =
      senderIds.length > 0
        ? await db.select().from(guests).where(inArray(guests.id, senderIds))
        : [];
    const guestMap = new Map(senderRows.map((g) => [g.id, g]));

    return chronological.map((row) =>
      serializeChatMessageRow(row, guestMap, viewerGuestId, isViewerPrivileged)
    );
  } catch (error) {
    console.error('Database query failed in listPublicChatMessages:', error);
    throw new Error('Failed to load public chat.', { cause: error });
  }
}

export async function sendPublicChatMessage(input: {
  senderGuestId: number;
  body: string;
  attachments: ChatAttachmentDTO[];
  isSenderPrivileged: boolean;
}): Promise<ChatMessageDTO> {
  try {
    await ensureSeeded();
    const senderRows = await db
      .select()
      .from(guests)
      .where(eq(guests.id, input.senderGuestId))
      .limit(1);
    const senderRow = senderRows[0];
    if (!senderRow || senderRow.tier !== 'whitelist') {
      throw new Error('SENDER_NOT_AUTHORIZED');
    }

    touchGuestPresence(senderRow.id);
    const cleanBody = input.body.trim().slice(0, 2000);
    const cleanAttachments = input.attachments.slice(0, 6);
    if (!cleanBody && cleanAttachments.length === 0) {
      throw new Error('EMPTY_MESSAGE');
    }

    const [inserted] = await db
      .insert(chatMessages)
      .values({
        scope: 'public',
        pairKey: null,
        senderGuestId: senderRow.id,
        senderName: ANONYMOUS_CHAT_LABEL,
        body: cleanBody,
        attachmentsJson: cleanAttachments.length > 0 ? JSON.stringify(cleanAttachments) : null,
      })
      .returning();

    const guestMap = new Map([[senderRow.id, senderRow]]);
    return serializeChatMessageRow(inserted, guestMap, senderRow.id, input.isSenderPrivileged);
  } catch (error: any) {
    if (error?.message === 'SENDER_NOT_AUTHORIZED' || error?.message === 'EMPTY_MESSAGE') {
      throw error;
    }
    console.error('Database query failed in sendPublicChatMessage:', error);
    throw new Error('Failed to send public message.', { cause: error });
  }
}

export async function getDirectChatThread(
  viewerGuestId: number,
  otherGuestId: number,
  isViewerPrivileged: boolean
): Promise<DirectChatResponseDTO> {
  try {
    await ensureSeeded();
    if (viewerGuestId === otherGuestId) {
      throw new Error('INVALID_RECIPIENT');
    }
    const otherRows = await db
      .select()
      .from(guests)
      .where(eq(guests.id, otherGuestId))
      .limit(1);
    const other = otherRows[0];
    if (!other || other.tier !== 'whitelist' || isMonikaGuestRow(other)) {
      throw new Error('RECIPIENT_NOT_FOUND');
    }

    const pairKey = buildChatPairKey(viewerGuestId, otherGuestId);
    const [threadRows, msgRows, viewerRows] = await Promise.all([
      db.select().from(chatThreads).where(eq(chatThreads.pairKey, pairKey)).limit(1),
      db
        .select()
        .from(chatMessages)
        .where(and(eq(chatMessages.scope, 'direct'), eq(chatMessages.pairKey, pairKey)))
        .orderBy(asc(chatMessages.createdAt), asc(chatMessages.id))
        .limit(200),
      db.select().from(guests).where(eq(guests.id, viewerGuestId)).limit(1),
    ]);

    const thread = threadRows[0] ?? null;
    const status: 'none' | 'pending' | 'trusted' | 'declined' = thread
      ? (thread.status as 'pending' | 'trusted' | 'declined')
      : 'none';
    const firstTextCount = thread?.firstTextCount ?? 0;

    let remainingFirstTextItems = CHAT_FIRST_TEXT_LIMIT;
    let canSend = true;
    let canRespondToTrust = false;

    if (status === 'trusted') {
      remainingFirstTextItems = 999;
      canSend = true;
    } else if (status === 'declined') {
      remainingFirstTextItems = 0;
      canSend = false;
      canRespondToTrust = Boolean(thread && thread.recipientGuestId === viewerGuestId);
    } else if (status === 'pending' && thread) {
      if (thread.initiatorGuestId === viewerGuestId) {
        remainingFirstTextItems = Math.max(0, CHAT_FIRST_TEXT_LIMIT - firstTextCount);
        canSend = remainingFirstTextItems > 0;
      } else {
        remainingFirstTextItems = 0;
        canSend = false;
        canRespondToTrust = thread.recipientGuestId === viewerGuestId;
      }
    }

    const guestMap = new Map<number, typeof guests.$inferSelect>();
    if (viewerRows[0]) guestMap.set(viewerRows[0].id, viewerRows[0]);
    guestMap.set(other.id, other);

    return {
      otherGuest: toAnonymousChatParticipant(other),
      pairKey,
      status,
      initiatorGuestId: thread?.initiatorGuestId ?? null,
      recipientGuestId: thread?.recipientGuestId ?? null,
      firstTextCount,
      maxFirstTextItems: CHAT_FIRST_TEXT_LIMIT,
      remainingFirstTextItems,
      canSend,
      canRespondToTrust,
      messages: msgRows.map((m) =>
        serializeChatMessageRow(m, guestMap, viewerGuestId, isViewerPrivileged)
      ),
    };
  } catch (error: any) {
    if (error?.message === 'INVALID_RECIPIENT' || error?.message === 'RECIPIENT_NOT_FOUND') {
      throw error;
    }
    console.error('Database query failed in getDirectChatThread:', error);
    throw new Error('Failed to load direct chat.', { cause: error });
  }
}

export async function sendDirectChatMessage(input: {
  senderGuestId: number;
  recipientGuestId: number;
  body: string;
  attachments: ChatAttachmentDTO[];
  isSenderPrivileged: boolean;
}): Promise<{ message: ChatMessageDTO; pairKey: string }> {
  try {
    await ensureSeeded();
    if (input.senderGuestId === input.recipientGuestId) {
      throw new Error('INVALID_RECIPIENT');
    }

    const cleanBody = input.body.trim().slice(0, 2000);
    const cleanAttachments = input.attachments.slice(0, 6);
    if (!cleanBody && cleanAttachments.length === 0) {
      throw new Error('EMPTY_MESSAGE');
    }

    const [senderRows, recipientRows] = await Promise.all([
      db.select().from(guests).where(eq(guests.id, input.senderGuestId)).limit(1),
      db.select().from(guests).where(eq(guests.id, input.recipientGuestId)).limit(1),
    ]);
    const senderRow = senderRows[0];
    const recipientRow = recipientRows[0];
    if (!senderRow || senderRow.tier !== 'whitelist') {
      throw new Error('SENDER_NOT_AUTHORIZED');
    }
    if (!recipientRow || recipientRow.tier !== 'whitelist' || isMonikaGuestRow(recipientRow)) {
      throw new Error('RECIPIENT_NOT_FOUND');
    }

    const pairKey = buildChatPairKey(senderRow.id, recipientRow.id);
    const itemUnits = cleanAttachments.length > 0 ? cleanAttachments.length : 1;
    touchGuestPresence(senderRow.id);

    const inserted = await db.transaction(async (tx) => {
      const existingThreads = await tx
        .select()
        .from(chatThreads)
        .where(eq(chatThreads.pairKey, pairKey))
        .limit(1);
      const thread = existingThreads[0] ?? null;

      if (!thread) {
        if (itemUnits > CHAT_FIRST_TEXT_LIMIT) {
          throw new Error('FIRST_TEXT_LIMIT_EXCEEDED');
        }
        await tx.insert(chatThreads).values({
          pairKey,
          initiatorGuestId: senderRow.id,
          recipientGuestId: recipientRow.id,
          status: 'pending',
          firstTextCount: itemUnits,
        });
      } else if (thread.status === 'declined') {
        throw new Error('THREAD_DECLINED');
      } else if (thread.status === 'pending') {
        if (thread.initiatorGuestId !== senderRow.id) {
          throw new Error('ACCEPT_BEFORE_REPLY');
        }
        if (thread.firstTextCount + itemUnits > CHAT_FIRST_TEXT_LIMIT) {
          throw new Error('FIRST_TEXT_LIMIT_EXCEEDED');
        }
        await tx
          .update(chatThreads)
          .set({
            firstTextCount: thread.firstTextCount + itemUnits,
            updatedAt: new Date(),
          })
          .where(eq(chatThreads.id, thread.id));
      }

      const [msg] = await tx
        .insert(chatMessages)
        .values({
          scope: 'direct',
          pairKey,
          senderGuestId: senderRow.id,
          senderName: ANONYMOUS_CHAT_LABEL,
          body: cleanBody,
          attachmentsJson: cleanAttachments.length > 0 ? JSON.stringify(cleanAttachments) : null,
        })
        .returning();

      return msg;
    });

    const guestMap = new Map<number, typeof guests.$inferSelect>([
      [senderRow.id, senderRow],
      [recipientRow.id, recipientRow],
    ]);

    return {
      message: serializeChatMessageRow(inserted, guestMap, senderRow.id, input.isSenderPrivileged),
      pairKey,
    };
  } catch (error: any) {
    if (
      [
        'INVALID_RECIPIENT',
        'EMPTY_MESSAGE',
        'SENDER_NOT_AUTHORIZED',
        'RECIPIENT_NOT_FOUND',
        'FIRST_TEXT_LIMIT_EXCEEDED',
        'THREAD_DECLINED',
        'ACCEPT_BEFORE_REPLY',
      ].includes(error?.message)
    ) {
      throw error;
    }
    console.error('Database query failed in sendDirectChatMessage:', error);
    throw new Error('Failed to send direct message.', { cause: error });
  }
}

export async function respondDirectChatTrust(
  recipientGuestId: number,
  otherGuestId: number,
  action: 'accept' | 'decline'
): Promise<{ status: 'trusted' | 'declined'; pairKey: string }> {
  try {
    await ensureSeeded();
    const pairKey = buildChatPairKey(recipientGuestId, otherGuestId);
    const existing = await db
      .select()
      .from(chatThreads)
      .where(eq(chatThreads.pairKey, pairKey))
      .limit(1);
    const thread = existing[0];
    if (!thread) {
      throw new Error('THREAD_NOT_FOUND');
    }
    if (thread.recipientGuestId !== recipientGuestId) {
      throw new Error('NOT_THREAD_RECIPIENT');
    }
    const nextStatus = action === 'accept' ? 'trusted' : 'declined';
    const now = new Date();
    await db
      .update(chatThreads)
      .set({
        status: nextStatus,
        trustedAt: action === 'accept' ? now : null,
        updatedAt: now,
      })
      .where(eq(chatThreads.id, thread.id));

    return { status: nextStatus, pairKey };
  } catch (error: any) {
    if (error?.message === 'THREAD_NOT_FOUND' || error?.message === 'NOT_THREAD_RECIPIENT') {
      throw error;
    }
    console.error('Database query failed in respondDirectChatTrust:', error);
    throw new Error('Failed to update message trust status.', { cause: error });
  }
}

export async function deleteChatMessageById(
  messageId: number,
  actorGuestId: number | null,
  isPrivileged: boolean
): Promise<{ deleted: boolean; scope: 'public' | 'direct'; pairKey: string | null; guestIds: number[] }> {
  try {
    const existing = await db
      .select()
      .from(chatMessages)
      .where(eq(chatMessages.id, messageId))
      .limit(1);
    const msg = existing[0];
    if (!msg) {
      return { deleted: false, scope: 'public', pairKey: null, guestIds: [] };
    }
    if (!isPrivileged && msg.senderGuestId !== actorGuestId) {
      throw new Error('FORBIDDEN');
    }

    const attachments = parseChatAttachments(msg.attachmentsJson);
    await db.delete(chatMessages).where(eq(chatMessages.id, messageId));

    for (const att of attachments) {
      if (att.url.startsWith('/api/chat/media/')) {
        const fileId = att.url.slice('/api/chat/media/'.length).split('?')[0].trim();
        if (fileId && /^[a-zA-Z0-9_-]+\.[a-z0-9]+$/i.test(fileId)) {
          await deleteMediaFileFromDb(fileId);
          const diskPath = path.resolve(process.cwd(), 'data', 'media', fileId);
          if (diskPath.startsWith(path.resolve(process.cwd(), 'data', 'media') + path.sep)) {
            try {
              if (fs.existsSync(diskPath)) fs.unlinkSync(diskPath);
            } catch {
              // ignore
            }
          }
        }
      }
    }

    const guestIds =
      msg.scope === 'direct' && msg.pairKey
        ? msg.pairKey
            .split(':')
            .map((v) => Number(v))
            .filter((n) => Number.isInteger(n) && n > 0)
        : [];

    return {
      deleted: true,
      scope: msg.scope === 'direct' ? 'direct' : 'public',
      pairKey: msg.pairKey ?? null,
      guestIds,
    };
  } catch (error: any) {
    if (error?.message === 'FORBIDDEN') {
      throw error;
    }
    console.error('Database query failed in deleteChatMessageById:', error);
    throw new Error('Failed to delete chat message.', { cause: error });
  }
}


