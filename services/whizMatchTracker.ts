import { io, type Socket } from 'socket.io-client';
import type {
  WhizMatchTracker,
  WhizMatchTrackerRequest
} from '../types';

const PUSH_SERVER_URL = 'https://api-gateway.whiz-wereshark.com';
const EXTERNAL_PARTNER_ID = process.env.WHIZ_EXTERNAL_PARTNER_ID || '9702787e-190c-42fa-83ba-c2ca7b278e0f';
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

interface CachedTracker {
  tracker: WhizMatchTracker;
  receivedAt: number;
}

const trackerCache = new Map<string, CachedTracker>();
const desiredMatchIds = new Set<string>();
const subscribedMatchIds = new Set<string>();
let socket: Socket | undefined;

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
    updatedAt: receivedAt
  };
};

const handleMatchInfo = (message: unknown): void => {
  const tracker = parseMatchInfo(message);
  if (!tracker || !desiredMatchIds.has(tracker.matchId)) return;
  trackerCache.set(tracker.matchId, {
    tracker,
    receivedAt: tracker.updatedAt
  });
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
  const infoClient = createSocket(PUSH_SERVER_URL, EXTERNAL_PARTNER_ID, false, Math.min(timeoutMs, 5_000));

  return new Promise((resolve, reject) => {
    let completed = false;
    const timer = setTimeout(() => finish(), timeoutMs);

    const maybeFinish = (): void => {
      if (receivedTrackers.size === requestedIds.size) finish();
    };

    const finish = (error?: Error): void => {
      if (completed) return;
      completed = true;
      clearTimeout(timer);
      infoClient.disconnect();

      if (error) {
        reject(error);
        return;
      }

      resolve({
        results: [...receivedTrackers.values()],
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

export const subscribeWhizMatchTrackers = (matches: WhizMatchTrackerRequest[]): TrackerSnapshot => {
  const now = Date.now();
  for (const [id, cached] of trackerCache) {
    if (now - cached.receivedAt > CACHE_RETENTION_MS) trackerCache.delete(id);
  }

  const matchIds = [...new Set(matches.map(match => match.id))];
  desiredMatchIds.clear();
  matchIds.forEach(id => desiredMatchIds.add(id));

  if (matchIds.length === 0) {
    const previousSocket = socket;
    socket = undefined;
    subscribedMatchIds.clear();
    previousSocket?.disconnect();
  } else {
    ensureSocket();
    if (socket?.connected && subscribedMatchIds.size + matchIds.length > MAX_TRACKED_MATCHES) {
      subscribedMatchIds.clear();
      socket.disconnect();
      socket.connect();
    } else {
      subscribeToMatches(matchIds);
    }
  }

  const results = matchIds
    .map(id => trackerCache.get(id))
    .filter((cached): cached is CachedTracker => cached !== undefined && now - cached.receivedAt <= CACHE_MAX_AGE_MS)
    .map(cached => cached.tracker);

  return { results, pending: matchIds.length - results.length };
};
