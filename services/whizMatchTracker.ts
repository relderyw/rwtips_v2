import { io, type Socket } from 'socket.io-client';
import type {
  WhizMatchTracker,
  WhizMatchTrackerRequest,
  WhizOddsMarketGroup,
  WhizOddsSelection,
  WhizOddsStatus
} from '../types';

const PUSH_SERVER_URL = 'https://api-gateway.whiz-wereshark.com';
const EXTERNAL_PARTNER_ID = process.env.WHIZ_EXTERNAL_PARTNER_ID || '9702787e-190c-42fa-83ba-c2ca7b278e0f';
const ODDS_PUSH_SERVER_URL = 'https://api-gateway.top-parser.com';
const ODDS_EXTERNAL_PARTNER_ID = process.env.TOP_PARSER_EXTERNAL_PARTNER_ID?.trim();
const CACHE_MAX_AGE_MS = 60_000;
const CACHE_RETENTION_MS = 5 * 60_000;
const MAX_TRACKED_MATCHES = 300;
const SUBSCRIBE_BATCH_SIZE = 100;

interface TrackerSnapshot {
  results: WhizMatchTracker[];
  pending: number;
}

interface MatchInfoData {
  matchId?: unknown;
  status?: unknown;
  matchTime?: unknown;
  matchScore?: unknown;
  periodsScore?: unknown;
}

interface MatchInfoMessage {
  messageType?: string;
  data?: unknown;
}

interface MatchOddsData {
  matchId?: unknown;
  oddsGroups?: unknown;
}

interface MatchOddsMessage {
  messageType?: string;
  data?: unknown;
}

interface CachedTracker {
  tracker: WhizMatchTracker;
  receivedAt: number;
}

interface CachedOdds {
  groups: WhizOddsMarketGroup[];
  receivedAt: number;
  status: WhizOddsStatus;
}

const trackerCache = new Map<string, CachedTracker>();
const oddsCache = new Map<string, CachedOdds>();
const desiredMatchIds = new Set<string>();
const subscribedMatchIds = new Set<string>();
const subscribedOddsMatchIds = new Set<string>();
let socket: Socket | undefined;
let oddsSocket: Socket | undefined;
let missingOddsConfigWarned = false;

const parseScoreValue = (value: unknown): number | undefined => {
  if (typeof value !== 'number' && typeof value !== 'string') return undefined;
  if (typeof value === 'string' && value.trim() === '') return undefined;
  const score = Number(value);
  return Number.isInteger(score) && score >= 0 ? score : undefined;
};

const parseScore = (value: unknown): { home: number; away: number } | undefined => {
  if (!value || typeof value !== 'object') return undefined;
  const score = value as Record<string, unknown>;
  const home = parseScoreValue(score.t1);
  const away = parseScoreValue(score.t2);
  return home === undefined || away === undefined ? undefined : { home, away };
};

const subscribeToMatches = (matchIds: Iterable<string>): void => {
  if (!socket?.connected) return;

  const newIds = [...new Set(matchIds)].filter(id => !subscribedMatchIds.has(id));
  for (let offset = 0; offset < newIds.length; offset += SUBSCRIBE_BATCH_SIZE) {
    const batch = newIds.slice(offset, offset + SUBSCRIBE_BATCH_SIZE);
    socket.emit('subscribe', {
      messageType: 'subscribe-match-info',
      data: { matchIds: batch.map(Number) }
    });
    batch.forEach(id => subscribedMatchIds.add(id));
  }
};

const subscribeToOdds = (matchIds: Iterable<string>): void => {
  if (!oddsSocket?.connected) return;

  const newIds = [...new Set(matchIds)].filter(id => !subscribedOddsMatchIds.has(id));
  for (let offset = 0; offset < newIds.length; offset += SUBSCRIBE_BATCH_SIZE) {
    const batch = newIds.slice(offset, offset + SUBSCRIBE_BATCH_SIZE);
    oddsSocket.emit('subscribe', {
      messageType: 'subscribe-match-odds',
      data: { matchIds: batch.map(Number), isBaseOddsGroups: false }
    });
    batch.forEach(id => subscribedOddsMatchIds.add(id));
  }
};

const parseOddsNumber = (value: unknown): number | undefined => {
  if (typeof value !== 'number' && typeof value !== 'string') return undefined;
  if (typeof value === 'string' && value.trim() === '') return undefined;
  const odds = Number(value);
  return Number.isFinite(odds) && odds > 0 ? odds : undefined;
};

const parseOddsSelection = (value: unknown): WhizOddsSelection | undefined => {
  if (!value || typeof value !== 'object') return undefined;
  const selection = value as Record<string, unknown>;
  const odds = parseOddsNumber(selection.cf);
  if (odds === undefined) return undefined;

  const statusValue = selection.status;
  const status = typeof statusValue === 'number'
    ? statusValue
    : typeof statusValue === 'string' && statusValue.trim() !== ''
      ? Number(statusValue)
      : undefined;
  if (status !== undefined && status !== 1) return undefined;

  const outcome = typeof selection.outcome === 'string' ? selection.outcome : undefined;
  const name = typeof selection.name === 'string' && selection.name.trim()
    ? selection.name.trim()
    : outcome;
  if (!name) return undefined;

  return {
    id: typeof selection.id === 'string' || typeof selection.id === 'number' ? String(selection.id) : undefined,
    name,
    outcome,
    odds,
    status
  };
};

const parseMatchOdds = (message: unknown): { matchId: string; snapshot: CachedOdds } | undefined => {
  if (!message || typeof message !== 'object') return;
  const envelope = message as MatchOddsMessage;
  if (envelope.messageType !== 'match-odds-snapshot' || !envelope.data || typeof envelope.data !== 'object') return;

  const data = envelope.data as MatchOddsData;
  if ((typeof data.matchId !== 'string' && typeof data.matchId !== 'number') || String(data.matchId).trim() === '') return;
  const matchId = String(data.matchId);
  const groups = Array.isArray(data.oddsGroups)
    ? data.oddsGroups.flatMap((value): WhizOddsMarketGroup[] => {
        if (!value || typeof value !== 'object') return [];
        const group = value as Record<string, unknown>;
        if (typeof group.name !== 'string' || !group.name.trim()) return [];

        const selections = Array.isArray(group.oddsList)
          ? group.oddsList.flatMap((selection): WhizOddsSelection[] => {
              const parsed = parseOddsSelection(selection);
              return parsed ? [parsed] : [];
            })
          : [];
        return [{
          id: typeof group.id === 'string' || typeof group.id === 'number' ? String(group.id) : group.name,
          name: group.name.trim(),
          selections
        }];
      })
    : [];
  const receivedAt = Date.now();

  return {
    matchId,
    snapshot: {
      groups,
      receivedAt,
      status: groups.some(group => group.selections.length > 0) ? 'available' : 'suspended'
    }
  };
};

const withOdds = (tracker: WhizMatchTracker, odds?: CachedOdds): WhizMatchTracker => ({
  ...tracker,
  oddsGroups: odds?.groups || [],
  oddsUpdatedAt: odds?.receivedAt,
  oddsStatus: odds?.status || (ODDS_EXTERNAL_PARTNER_ID ? 'pending' : 'unconfigured')
});

export const parseMatchInfo = (message: unknown): WhizMatchTracker | undefined => {
  if (!message || typeof message !== 'object') return;
  const envelope = message as MatchInfoMessage;
  if (envelope.messageType !== 'match-info-snapshot' || !envelope.data || typeof envelope.data !== 'object') return;

  const data = envelope.data as MatchInfoData;
  if ((typeof data.matchId !== 'string' && typeof data.matchId !== 'number') || String(data.matchId).trim() === '') return;
  const matchId = String(data.matchId);

  const total = parseScore(data.matchScore);
  if (!total || !Array.isArray(data.periodsScore)) {
    console.warn(`[Whiz tracker] Ignoring incomplete match snapshot for ${matchId}.`);
    return undefined;
  }

  const firstHalf = data.periodsScore.length > 0 ? parseScore(data.periodsScore[0]) : { home: 0, away: 0 };
  const secondHalf = data.periodsScore.length > 1 ? parseScore(data.periodsScore[1]) : { home: 0, away: 0 };
  if (!firstHalf || !secondHalf) {
    console.warn(`[Whiz tracker] Ignoring invalid period scores for ${matchId}.`);
    return undefined;
  }

  const period = typeof data.status === 'string' && data.status.trim() ? data.status.trim() : 'Ao Vivo';
  const elapsedMs = parseScoreValue(data.matchTime);
  const minute = elapsedMs === undefined ? 0 : Math.floor(elapsedMs / 60_000);
  const timeText = elapsedMs === undefined ? period : `${period} ${minute}'`;
  const receivedAt = Date.now();

  return {
    matchId,
    period,
    minute,
    timeText,
    firstHalf,
    secondHalf,
    total,
    updatedAt: receivedAt,
    oddsGroups: [],
    oddsStatus: ODDS_EXTERNAL_PARTNER_ID ? 'pending' : 'unconfigured'
  };
};

const handleMatchInfo = (message: unknown): void => {
  const tracker = parseMatchInfo(message);
  if (!tracker || !desiredMatchIds.has(tracker.matchId)) return;
  trackerCache.set(tracker.matchId, {
    tracker: withOdds(tracker, oddsCache.get(tracker.matchId)),
    receivedAt: tracker.updatedAt
  });
};

const handleMatchOdds = (message: unknown): void => {
  const parsed = parseMatchOdds(message);
  if (!parsed || !desiredMatchIds.has(parsed.matchId)) return;
  oddsCache.set(parsed.matchId, parsed.snapshot);

  const cached = trackerCache.get(parsed.matchId);
  if (cached) {
    trackerCache.set(parsed.matchId, {
      tracker: withOdds(cached.tracker, parsed.snapshot),
      receivedAt: cached.receivedAt
    });
  }
};

const createSocket = (
  url: string,
  externalPartnerId: string,
  reconnection: boolean,
  timeout: number
): Socket => io(url, {
  path: '/push-server-v2/',
  transports: ['websocket'],
  query: {
    Language: 'pt-BR',
    externalPartnerId
  },
  reconnection,
  reconnectionDelay: 1_000,
  reconnectionDelayMax: 5_000,
  timeout
});

export const fetchWhizMatchTrackersOnce = (
  matches: WhizMatchTrackerRequest[],
  timeoutMs = 6_000
): Promise<TrackerSnapshot> => {
  const matchIds = [...new Set(matches.map(match => match.id))];
  if (matchIds.length === 0) return Promise.resolve({ results: [], pending: 0 });

  const requestedIds = new Set(matchIds);
  const receivedTrackers = new Map<string, WhizMatchTracker>();
  const receivedOdds = new Map<string, CachedOdds>();
  const infoClient = createSocket(PUSH_SERVER_URL, EXTERNAL_PARTNER_ID, false, Math.min(timeoutMs, 5_000));
  const oddsClient = ODDS_EXTERNAL_PARTNER_ID
    ? createSocket(ODDS_PUSH_SERVER_URL, ODDS_EXTERNAL_PARTNER_ID, false, Math.min(timeoutMs, 5_000))
    : undefined;

  return new Promise((resolve, reject) => {
    let completed = false;
    let oddsUnavailable = !oddsClient;
    const timer = setTimeout(() => {
      if (oddsClient && receivedOdds.size < requestedIds.size) oddsUnavailable = true;
      finish();
    }, timeoutMs);

    const maybeFinish = (): void => {
      const receivedAllTrackers = receivedTrackers.size === requestedIds.size;
      const receivedAllOdds = !oddsClient || oddsUnavailable || receivedOdds.size === requestedIds.size;
      if (receivedAllTrackers && receivedAllOdds) finish();
    };

    const finish = (error?: Error): void => {
      if (completed) return;
      completed = true;
      clearTimeout(timer);
      infoClient.disconnect();
      oddsClient?.disconnect();

      if (error) {
        reject(error);
        return;
      }

      resolve({
        results: [...receivedTrackers.entries()].map(([matchId, tracker]) => {
          const odds = receivedOdds.get(matchId);
          return odds
            ? withOdds(tracker, odds)
            : {
                ...tracker,
                oddsGroups: [],
                oddsStatus: !ODDS_EXTERNAL_PARTNER_ID
                  ? 'unconfigured'
                  : oddsUnavailable
                    ? 'unavailable'
                    : 'pending'
              };
        }),
        pending: matchIds.length - receivedTrackers.size
      });
    };

    infoClient.on('connect', () => {
      for (let offset = 0; offset < matchIds.length; offset += SUBSCRIBE_BATCH_SIZE) {
        const batch = matchIds.slice(offset, offset + SUBSCRIBE_BATCH_SIZE);
        infoClient.emit('subscribe', {
          messageType: 'subscribe-match-info',
          data: { matchIds: batch.map(Number) }
        });
      }
    });
    infoClient.on('u', (message: unknown) => {
      const tracker = parseMatchInfo(message);
      if (!tracker || !requestedIds.has(tracker.matchId)) return;
      receivedTrackers.set(tracker.matchId, tracker);
      maybeFinish();
    });
    infoClient.on('connect_error', error => {
      finish(new Error(`Whiz WebSocket connection failed: ${error.message}`));
    });

    oddsClient?.on('connect', () => {
      for (let offset = 0; offset < matchIds.length; offset += SUBSCRIBE_BATCH_SIZE) {
        const batch = matchIds.slice(offset, offset + SUBSCRIBE_BATCH_SIZE);
        oddsClient.emit('subscribe', {
          messageType: 'subscribe-match-odds',
          data: { matchIds: batch.map(Number), isBaseOddsGroups: false }
        });
      }
    });
    oddsClient?.on('u', (message: unknown) => {
      const parsed = parseMatchOdds(message);
      if (!parsed || !requestedIds.has(parsed.matchId)) return;
      receivedOdds.set(parsed.matchId, parsed.snapshot);
      maybeFinish();
    });
    oddsClient?.on('connect_error', error => {
      oddsUnavailable = true;
      console.error('[Odds tracker] Top Parser WebSocket connection failed:', error.message);
      maybeFinish();
    });
  });
};

const ensureSocket = (): void => {
  if (socket) return;

  const client = createSocket(PUSH_SERVER_URL, EXTERNAL_PARTNER_ID, true, 10_000);
  socket = client;

  client.on('connect', () => {
    if (socket !== client) return;
    subscribedMatchIds.clear();
    subscribeToMatches(desiredMatchIds);
  });
  client.on('u', (message: unknown) => handleMatchInfo(message));
  client.on('disconnect', reason => {
    subscribedMatchIds.clear();
    if (socket === client && desiredMatchIds.size > 0) {
      console.warn(`[Whiz tracker] WebSocket disconnected: ${reason}`);
    }
  });
  client.on('connect_error', error => {
    if (socket === client) console.error('[Whiz tracker] WebSocket connection failed:', error.message);
  });
};

const ensureOddsSocket = (): void => {
  if (!ODDS_EXTERNAL_PARTNER_ID) {
    if (!missingOddsConfigWarned) {
      console.warn('[Odds tracker] TOP_PARSER_EXTERNAL_PARTNER_ID is not configured; odds subscriptions are disabled.');
      missingOddsConfigWarned = true;
    }
    return;
  }
  if (oddsSocket) return;

  const client = createSocket(ODDS_PUSH_SERVER_URL, ODDS_EXTERNAL_PARTNER_ID, true, 10_000);
  oddsSocket = client;

  client.on('connect', () => {
    if (oddsSocket !== client) return;
    subscribedOddsMatchIds.clear();
    subscribeToOdds(desiredMatchIds);
  });
  client.on('u', (message: unknown) => handleMatchOdds(message));
  client.on('disconnect', reason => {
    subscribedOddsMatchIds.clear();
    if (oddsSocket === client && desiredMatchIds.size > 0) {
      console.warn(`[Odds tracker] WebSocket disconnected: ${reason}`);
    }
  });
  client.on('connect_error', error => {
    if (oddsSocket !== client) return;
    console.error('[Odds tracker] Top Parser WebSocket connection failed:', error.message);
    for (const id of desiredMatchIds) {
      const cached = trackerCache.get(id);
      if (!cached || cached.tracker.oddsStatus !== 'pending') continue;
      trackerCache.set(id, {
        tracker: { ...cached.tracker, oddsStatus: 'unavailable' },
        receivedAt: cached.receivedAt
      });
    }
  });
};

export const subscribeWhizMatchTrackers = (matches: WhizMatchTrackerRequest[]): TrackerSnapshot => {
  const now = Date.now();
  for (const [id, cached] of trackerCache) {
    if (now - cached.receivedAt > CACHE_RETENTION_MS) trackerCache.delete(id);
  }
  for (const [id, cached] of oddsCache) {
    if (now - cached.receivedAt > CACHE_RETENTION_MS) oddsCache.delete(id);
  }

  const matchIds = [...new Set(matches.map(match => match.id))];
  desiredMatchIds.clear();
  matchIds.forEach(id => desiredMatchIds.add(id));

  if (matchIds.length === 0) {
    const previousSocket = socket;
    const previousOddsSocket = oddsSocket;
    socket = undefined;
    oddsSocket = undefined;
    subscribedMatchIds.clear();
    subscribedOddsMatchIds.clear();
    previousSocket?.disconnect();
    previousOddsSocket?.disconnect();
  } else {
    ensureSocket();
    ensureOddsSocket();
    if (socket?.connected && subscribedMatchIds.size + matchIds.length > MAX_TRACKED_MATCHES) {
      subscribedMatchIds.clear();
      socket.disconnect();
      socket.connect();
    } else {
      subscribeToMatches(matchIds);
    }
    if (oddsSocket?.connected && subscribedOddsMatchIds.size + matchIds.length > MAX_TRACKED_MATCHES) {
      subscribedOddsMatchIds.clear();
      oddsSocket.disconnect();
      oddsSocket.connect();
    } else {
      subscribeToOdds(matchIds);
    }
  }

  const results = matchIds
    .map(id => trackerCache.get(id))
    .filter((cached): cached is CachedTracker => cached !== undefined && now - cached.receivedAt <= CACHE_MAX_AGE_MS)
    .map(cached => cached.tracker);

  return { results, pending: matchIds.length - results.length };
};
