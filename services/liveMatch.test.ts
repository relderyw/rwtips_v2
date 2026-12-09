import test from 'node:test';
import assert from 'node:assert/strict';

import { parseTeamAndPlayer, extractPlayerName, normalizeHistoryData } from './analyzer';
import { parseMatchInfo } from './whizMatchTracker';

// ── Parsing de nome (time × jogador) ──

test('parseTeamAndPlayer separa time e jogador no padrão "Time (Jogador)"', () => {
    assert.deepEqual(parseTeamAndPlayer('Borussia Dortmund (kkikus)'), { team: 'Borussia Dortmund', player: 'kkikus' });
    assert.deepEqual(parseTeamAndPlayer('França (Kray)'), { team: 'França', player: 'Kray' });
});

test('parseTeamAndPlayer ignora sufixo de marcação como "(E)"', () => {
    assert.deepEqual(parseTeamAndPlayer('Arsenal (RedDevil) (E)'), { team: 'Arsenal', player: 'RedDevil' });
});

test('parseTeamAndPlayer preserva nick curto entre parênteses', () => {
    assert.deepEqual(parseTeamAndPlayer('Brasil (OG)'), { team: 'Brasil', player: 'OG' });
});

test('extractPlayerName nunca devolve o sufixo de marcação', () => {
    assert.equal(extractPlayerName('Arsenal (RedDevil) (E)'), 'RedDevil');
    assert.equal(extractPlayerName('Roma (kkikus)'), 'kkikus');
});

// ── Métricas via histórico (/api/history) ──

test('normalizeHistoryData extrai time e jogador do histórico', () => {
    const [match] = normalizeHistoryData({
        results: [{
            event_id: 'whiz-44577324',
            home_nick: 'Kray',
            home_raw: 'França (Kray)',
            away_nick: 'hotShot',
            away_raw: 'Inglaterra (hotShot)',
            home_score_ft: 2,
            away_score_ft: 2,
            home_score_ht: 1,
            away_score_ht: 0,
            league_mapped: 'BATTLE - 8 MIN',
            category_slug: 'cyberfifa',
            finished_at: '2026-12-08T19:42:19.375000-04:00'
        }]
    });

    assert.equal(match.home_player, 'Kray');
    assert.equal(match.away_player, 'hotShot');
    assert.equal(match.home_team, 'França');
    assert.equal(match.away_team, 'Inglaterra');
    assert.equal(match.score_home, 2);
    assert.equal(match.score_away, 2);
});

// ── Atualizações de placar via snapshot do socket ──

test('parseMatchInfo transforma snapshot em placar, tempo e status', () => {
    const tracker = parseMatchInfo({
        messageType: 'match-info-snapshot',
        data: {
            matchId: 44577324,
            status: '2º Tempo',
            matchTime: 480000,
            matchScore: { t1: 2, t2: 3 },
            periodsScore: [{ t1: 1, t2: 3 }, { t1: 1, t2: 0 }]
        }
    });

    assert.ok(tracker);
    assert.equal(tracker.matchId, '44577324');
    // t1 => mandante, t2 => visitante
    assert.deepEqual(tracker.total, { home: 2, away: 3 });
    assert.deepEqual(tracker.firstHalf, { home: 1, away: 3 });
    assert.deepEqual(tracker.secondHalf, { home: 1, away: 0 });
    assert.equal(tracker.period, '2º Tempo');
    // matchTime em milissegundos => 480000 ms = 8 minutos
    assert.equal(tracker.minute, 8);
});

test('parseMatchInfo descarta snapshot incompleto (sem periodsScore)', () => {
    const tracker = parseMatchInfo({
        messageType: 'match-info-snapshot',
        data: { matchId: 1, status: '1º Tempo', matchScore: { t1: 0, t2: 0 } }
    });
    assert.equal(tracker, undefined);
});

test('parseMatchInfo ignora mensagens de outros tipos', () => {
    assert.equal(parseMatchInfo({ messageType: 'match-odds-snapshot', data: { matchId: 1 } }), undefined);
    assert.equal(parseMatchInfo(null), undefined);
});
