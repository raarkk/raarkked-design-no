import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  AccessRequestDTO,
  AdminRealtimeEvent,
  AdminSnapshotDTO,
  AdminStatsDTO,
  GuestDTO,
  SurveyWithGuestDTO,
  WeddingSettingsDTO,
} from '../types/wedding';

export type ConnectionState = 'connecting' | 'live' | 'reconnecting' | 'offline';

export interface LiveNotice {
  id: number;
  message: string;
  timestamp: string;
}

const EMPTY_SNAPSHOT: AdminSnapshotDTO = {
  guests: [],
  requests: [],
  responses: [],
  stats: {
    totalInvited: 0,
    confirmedAttending: 0,
    declined: 0,
    pendingRequests: 0,
  },
};

function computeStats(
  guests: GuestDTO[],
  requests: AccessRequestDTO[],
  responses: SurveyWithGuestDTO[]
): AdminStatsDTO {
  return {
    totalInvited: guests.filter((g) => g.tier === 'whitelist').length,
    confirmedAttending: responses.filter((r) => r.attending).length,
    declined: responses.filter((r) => !r.attending).length,
    pendingRequests: requests.filter((r) => r.status === 'pending').length,
  };
}

function upsertById<T extends { id: number }>(list: T[], item: T, prepend = true): T[] {
  const index = list.findIndex((existing) => existing.id === item.id);
  if (index >= 0) {
    const next = [...list];
    next[index] = item;
    return next;
  }
  return prepend ? [item, ...list] : [...list, item];
}

export function useAdminRealtime(
  token: string | null,
  onSettingsUpdated?: (settings: WeddingSettingsDTO) => void
) {
  const [snapshot, setSnapshot] = useState<AdminSnapshotDTO>(EMPTY_SNAPSHOT);
  const [connectionState, setConnectionState] = useState<ConnectionState>('connecting');
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [liveNotice, setLiveNotice] = useState<LiveNotice | null>(null);
  const [highlightedGuestIds, setHighlightedGuestIds] = useState<Set<number>>(new Set());
  const [highlightedRequestIds, setHighlightedRequestIds] = useState<Set<number>>(new Set());

  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimerRef = useRef<number | null>(null);
  const noticeTimerRef = useRef<number | null>(null);
  const reconnectAttemptRef = useRef<number>(0);

  const triggerHighlightGuest = useCallback((guestId: number) => {
    setHighlightedGuestIds((prev) => new Set(prev).add(guestId));
    window.setTimeout(() => {
      setHighlightedGuestIds((prev) => {
        const next = new Set(prev);
        next.delete(guestId);
        return next;
      });
    }, 2400);
  }, []);

  const triggerHighlightRequest = useCallback((requestId: number) => {
    setHighlightedRequestIds((prev) => new Set(prev).add(requestId));
    window.setTimeout(() => {
      setHighlightedRequestIds((prev) => {
        const next = new Set(prev);
        next.delete(requestId);
        return next;
      });
    }, 2400);
  }, []);

  const pushNotice = useCallback((message: string) => {
    if (noticeTimerRef.current) {
      window.clearTimeout(noticeTimerRef.current);
    }
    setLiveNotice({
      id: Date.now(),
      message,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    });
    noticeTimerRef.current = window.setTimeout(() => {
      setLiveNotice(null);
    }, 5000);
  }, []);

  const fetchSnapshot = useCallback(async () => {
    if (!token) return;
    try {
      const response = await fetch('/api/admin/snapshot', {
        cache: 'no-store',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!response.ok) {
        throw new Error('Unable to load guest management data.');
      }
      const data = (await response.json()) as AdminSnapshotDTO;
      setSnapshot(data);
      setError(null);
    } catch (err: any) {
      setError(err?.message || 'Unable to load guest management data.');
    } finally {
      setLoading(false);
    }
  }, [token]);

  const applyRealtimeEvent = useCallback(
    (event: AdminRealtimeEvent) => {
      if (event.type === 'init') {
        setSnapshot(event.payload);
        setLoading(false);
        setError(null);
        return;
      }

      if (event.type === 'guest:upserted') {
        const { guest } = event.payload;
        let statusChangedNotice: string | null = null;
        setSnapshot((prev) => {
          const existing = prev.guests.find((g) => g.id === guest.id);
          if (!existing) {
            statusChangedNotice = `${guest.fullName} added (${guest.tier === 'whitelist' ? 'Invited' : guest.tier === 'unknown' ? 'Pending' : 'Restricted'})`;
          } else if (existing.tier !== guest.tier) {
            const label =
              guest.tier === 'whitelist'
                ? 'Invited'
                : guest.tier === 'unknown'
                  ? 'Pending'
                  : 'Restricted';
            statusChangedNotice = `${guest.fullName} status changed to ${label}`;
          }
          const nextGuests = upsertById(prev.guests, guest);
          return {
            ...prev,
            guests: nextGuests,
            stats: computeStats(nextGuests, prev.requests, prev.responses),
          };
        });
        triggerHighlightGuest(guest.id);
        if (statusChangedNotice) pushNotice(statusChangedNotice);
        return;
      }

      if (event.type === 'invite:used') {
        const { guest } = event.payload;
        setSnapshot((prev) => {
          const nextGuests = upsertById(prev.guests, guest);
          return {
            ...prev,
            guests: nextGuests,
            stats: computeStats(nextGuests, prev.requests, prev.responses),
          };
        });
        triggerHighlightGuest(guest.id);
        pushNotice(
          `${guest.fullName} used invitation link${guest.inviteCode ? ` (/${guest.inviteCode})` : ''} · ${guest.linkClicks} total ${guest.linkClicks === 1 ? 'use' : 'uses'}`
        );
        return;
      }

      if (event.type === 'guest:deleted') {
        const { guestId } = event.payload;
        setSnapshot((prev) => {
          const nextGuests = prev.guests.filter((g) => g.id !== guestId);
          const nextResponses = prev.responses.filter((r) => r.guestId !== guestId);
          return {
            ...prev,
            guests: nextGuests,
            responses: nextResponses,
            stats: computeStats(nextGuests, prev.requests, nextResponses),
          };
        });
        return;
      }

      if (event.type === 'request:created') {
        const { request, guest } = event.payload;
        setSnapshot((prev) => {
          const nextRequests = upsertById(prev.requests, request);
          const nextGuests = guest ? upsertById(prev.guests, guest) : prev.guests;
          return {
            guests: nextGuests,
            requests: nextRequests,
            responses: prev.responses,
            stats: computeStats(nextGuests, nextRequests, prev.responses),
          };
        });
        triggerHighlightRequest(request.id);
        if (guest) triggerHighlightGuest(guest.id);
        pushNotice(`New pending access request from ${request.guestName}`);
        return;
      }

      if (event.type === 'request:resolved') {
        const { request, guest } = event.payload;
        setSnapshot((prev) => {
          const nextRequests = upsertById(prev.requests, request);
          const nextGuests = guest ? upsertById(prev.guests, guest) : prev.guests;
          return {
            guests: nextGuests,
            requests: nextRequests,
            responses: prev.responses,
            stats: computeStats(nextGuests, nextRequests, prev.responses),
          };
        });
        triggerHighlightRequest(request.id);
        if (guest) triggerHighlightGuest(guest.id);
        pushNotice(
          `${request.guestName} request ${request.status === 'approved' ? 'approved (Invited)' : 'declined'}`
        );
        return;
      }

      if (event.type === 'survey:submitted') {
        const { guest, response } = event.payload;
        setSnapshot((prev) => {
          const nextGuests = upsertById(prev.guests, guest);
          const nextResponses = upsertById(prev.responses, response);
          return {
            guests: nextGuests,
            requests: prev.requests,
            responses: nextResponses,
            stats: computeStats(nextGuests, prev.requests, nextResponses),
          };
        });
        triggerHighlightGuest(guest.id);
        pushNotice(
          `${guest.fullName} updated RSVP status to ${response.attending ? 'Attending' : 'Declined'}`
        );
        return;
      }

      if (event.type === 'settings:updated') {
        onSettingsUpdated?.(event.payload.settings);
      }
    },
    [onSettingsUpdated, pushNotice, triggerHighlightGuest, triggerHighlightRequest]
  );

  useEffect(() => {
    if (!token) {
      setConnectionState('offline');
      setLoading(false);
      return;
    }

    let isUnmounted = false;
    setLoading(true);
    fetchSnapshot();

    const connect = () => {
      if (isUnmounted) return;
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const wsUrl = `${protocol}//${window.location.host}/ws/admin?token=${encodeURIComponent(token)}`;

      setConnectionState(reconnectAttemptRef.current > 0 ? 'reconnecting' : 'connecting');

      const socket = new WebSocket(wsUrl);
      wsRef.current = socket;

      socket.onopen = () => {
        if (isUnmounted) {
          socket.close();
          return;
        }
        reconnectAttemptRef.current = 0;
        setConnectionState('live');
        setError(null);
      };

      socket.onmessage = (messageEvent) => {
        try {
          const parsed = JSON.parse(messageEvent.data) as AdminRealtimeEvent;
          applyRealtimeEvent(parsed);
        } catch (err) {
          console.error('Invalid WebSocket payload:', err);
        }
      };

      socket.onclose = () => {
        if (isUnmounted) return;
        setConnectionState('reconnecting');
        const attempt = reconnectAttemptRef.current;
        reconnectAttemptRef.current += 1;
        const delayMs = Math.min(15000, 1000 * Math.pow(2, attempt));
        reconnectTimerRef.current = window.setTimeout(connect, delayMs);
      };

      socket.onerror = () => {
        socket.close();
      };
    };

    connect();

    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === 'visible') {
        fetchSnapshot();
      }
    };
    window.addEventListener('focus', handleVisibilityOrFocus);
    document.addEventListener('visibilitychange', handleVisibilityOrFocus);

    return () => {
      isUnmounted = true;
      window.removeEventListener('focus', handleVisibilityOrFocus);
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
      if (reconnectTimerRef.current) {
        window.clearTimeout(reconnectTimerRef.current);
      }
      if (noticeTimerRef.current) {
        window.clearTimeout(noticeTimerRef.current);
      }
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
    };
  }, [token, applyRealtimeEvent, fetchSnapshot]);

  return {
    snapshot,
    connectionState,
    loading,
    error,
    liveNotice,
    dismissNotice: () => setLiveNotice(null),
    highlightedGuestIds,
    highlightedRequestIds,
    manualRefresh: fetchSnapshot,
  };
}
