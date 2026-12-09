
import React, { useState, useMemo, useEffect, useRef } from 'react';
import { LiveEvent, HistoryMatch } from '../types';
import {
  calculatePlayerStats, getLeagueInfo, calculateMetricProbability,
  normalize, calculateMatchDecisionScore, MatchDecisionScore
} from '../services/analyzer';

const createSlug = (text: string) =>
  text.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9\s-]/g, "").trim().replace(/\s+/g, "-");

// ── Logo do time com fallback visual (ausente ou URL inválida) ──
const TeamLogo = ({ src, name, className }: { src?: string; name?: string; className?: string }) => {
  const [failed, setFailed] = useState(false);
  const label = (name || '').trim();
  const initials = label
    ? label.split(/\s+/).slice(0, 2).map(word => word[0]).join('').toUpperCase()
    : '?';
  const showImage = Boolean(src) && !failed;

  return (
    <div className={`relative flex items-center justify-center ${className || ''}`}>
      {showImage ? (
        <img src={src} alt={label || 'Time'} className="w-full h-full object-contain"
          onError={() => setFailed(true)} />
      ) : (
        <div className="w-full h-full rounded-full flex items-center justify-center"
          style={{ background: '#18181B', border: '1px solid #27272A' }}>
          <span className="text-[10px] font-bold" style={{ color: '#71717A' }}>{initials}</span>
        </div>
      )}
    </div>
  );
};

interface LiveMatchCardProps {
  match: LiveEvent;
  potential: string;
  confidence?: number;
  reasons?: string[];
  historicalGames: HistoryMatch[];
  onDetailClick: (match: LiveEvent) => void;
  isPinned?: boolean;
  onTogglePin?: () => void;
  mds?: MatchDecisionScore;
}

// ── Design Tokens por label ──
const LABEL_STYLE = {
  elite: {
    label: 'ELITE', icon: '⚡',
    accent: '#34D399',       // emerald
    accentDim: 'rgba(52,211,153,0.12)',
    accentBorder: 'rgba(52,211,153,0.22)',
    text: '#34D399',
    badge: 'rgba(52,211,153,0.15)',
    cardBorder: 'rgba(52,211,153,0.25)',
    cardLeft: '#34D399',
  },
  enter: {
    label: 'ENTRAR', icon: '✓',
    accent: '#4ADE80',
    accentDim: 'rgba(74,222,128,0.08)',
    accentBorder: 'rgba(74,222,128,0.18)',
    text: '#4ADE80',
    badge: 'rgba(74,222,128,0.12)',
    cardBorder: 'rgba(74,222,128,0.18)',
    cardLeft: '#4ADE80',
  },
  watch: {
    label: 'OBSERVAR', icon: '◎',
    accent: '#F59E0B',
    accentDim: 'rgba(245,158,11,0.07)',
    accentBorder: 'rgba(245,158,11,0.16)',
    text: '#F59E0B',
    badge: 'rgba(245,158,11,0.10)',
    cardBorder: 'rgba(245,158,11,0.16)',
    cardLeft: '#F59E0B',
  },
  avoid: {
    label: 'EVITAR', icon: '✕',
    accent: '#F87171',
    accentDim: 'rgba(248,113,113,0.06)',
    accentBorder: 'rgba(248,113,113,0.14)',
    text: '#F87171',
    badge: 'rgba(248,113,113,0.08)',
    cardBorder: 'rgba(248,113,113,0.14)',
    cardLeft: '#F87171',
  },
};

// ── Score Ring SVG ──
const ScoreRing = ({ score, color }: { score: number; color: string }) => {
  const r = 30; const circ = 2 * Math.PI * r;
  return (
    <svg width="76" height="76" viewBox="0 0 76 76" className="absolute inset-0">
      <circle cx="38" cy="38" r={r} fill="none" stroke="#1A1A22" strokeWidth="5" />
      <circle cx="38" cy="38" r={r} fill="none" stroke={color} strokeWidth="5"
        strokeLinecap="round"
        strokeDasharray={`${(score / 100) * circ} ${circ}`}
        strokeDashoffset={circ / 4}
        style={{ transition: 'stroke-dasharray 1.2s cubic-bezier(0.34,1.56,0.64,1)', filter: `drop-shadow(0 0 5px ${color}80)` }}
      />
    </svg>
  );
};

// ── Form Dots ──
const FormDots = ({ results, stats }: { results: string[]; stats: any }) => (
  <div className="flex gap-1.5 justify-center mt-1">
    {results.slice(0, 5).map((r, i) => {
      const game = stats.lastMatches?.[i];
      if (!game) return null;
      const isW = r === 'W', isD = r === 'D';
      const col = isW ? '#34D399' : isD ? '#F59E0B' : '#F87171';
      const label = isW ? 'V' : isD ? 'E' : 'D';
      const date = new Date(game.data_realizacao).toLocaleDateString('pt-BR');
      return (
        <div key={i} className="group/dot relative">
          <div className="w-2 h-2 rounded-full cursor-help hover:scale-125 transition-transform"
            style={{ backgroundColor: col }} />
          <div className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 opacity-0 group-hover/dot:opacity-100 pointer-events-none transition-all duration-150 z-[9999]">
            <div className="rounded-lg px-3 py-2 text-center min-w-[130px]"
              style={{ background: '#0A0A10', border: '1px solid #252530', boxShadow: '0 16px 40px rgba(0,0,0,0.95)' }}>
              <div className="text-[7px] font-bold uppercase tracking-widest mb-1" style={{ color: col }}>{label === 'V' ? 'VITÓRIA' : label === 'E' ? 'EMPATE' : 'DERROTA'}</div>
              <div className="text-[9px] font-semibold text-white/80 mb-1 truncate">{game.home_player} × {game.away_player}</div>
              <div className="text-[11px] font-bold tabular-nums" style={{ color: col }}>{game.score_home}–{game.score_away}</div>
              <div className="text-[7px] mt-1" style={{ color: '#44445A' }}>HT {game.halftime_score_home}–{game.halftime_score_away} · {date}</div>
            </div>
            <div className="w-0 h-0 border-l-[6px] border-r-[6px] border-t-[6px] border-l-transparent border-r-transparent mx-auto"
              style={{ borderTopColor: '#252530' }} />
          </div>
        </div>
      );
    })}
  </div>
);

// ── Metric bar colors ──
const barColor = (v: number) => v >= 70 ? '#34D399' : v >= 50 ? '#F59E0B' : '#F87171';
const textColor = (v: number) => v >= 70 ? '#34D399' : v >= 50 ? '#F59E0B' : '#F87171';

// ── Single bar row (confronto) ──
const MetricBar = ({ label, value }: { label: string; value: number }) => (
  <div className="flex items-center gap-2 py-[2.5px]">
    <span className="w-[48px] text-[9px] font-medium shrink-0" style={{ color: '#71717A' }}>{label}</span>
    <div className="flex-1 h-[3px] rounded-full overflow-hidden" style={{ background: '#27272A' }}>
      <div className="h-full rounded-full transition-all duration-700"
        style={{ width: `${Math.max(0, Math.min(100, value))}%`, background: barColor(value) }} />
    </div>
    <span className="w-[30px] text-right text-[10px] font-bold tabular-nums shrink-0" style={{ color: textColor(value) }}>
      {value.toFixed(0)}%
    </span>
  </div>
);

// ── Dual bar row (individual) ──
const DualBar = ({ label, h, a }: { label: string; h: number; a: number }) => (
  <div className="flex items-center gap-1.5 py-[2.5px]">
    <span className="w-[24px] text-right text-[10px] font-bold tabular-nums shrink-0" style={{ color: textColor(h) }}>{h.toFixed(0)}%</span>
    <div className="flex-1 h-[3px] rounded-full overflow-hidden flex justify-end" style={{ background: '#27272A' }}>
      <div className="h-full rounded-full" style={{ width: `${Math.max(0, Math.min(100, h))}%`, background: barColor(h) }} />
    </div>
    <span className="w-[42px] text-center text-[8.5px] font-medium shrink-0" style={{ color: '#71717A' }}>{label}</span>
    <div className="flex-1 h-[3px] rounded-full overflow-hidden" style={{ background: '#27272A' }}>
      <div className="h-full rounded-full" style={{ width: `${Math.max(0, Math.min(100, a))}%`, background: barColor(a) }} />
    </div>
    <span className="w-[24px] text-[10px] font-bold tabular-nums shrink-0" style={{ color: textColor(a) }}>{a.toFixed(0)}%</span>
  </div>
);

// ══════════════════════════════════════════════
export const LiveMatchCard: React.FC<LiveMatchCardProps> = ({
  match, potential, confidence, reasons, historicalGames, onDetailClick,
  isPinned, onTogglePin, mds: mdsFromProps
}) => {
  const [activeTab, setActiveTab] = useState<'HT' | 'FT'>('FT');
  const leagueInfo = getLeagueInfo(match.leagueName);

  const syncLimit = useMemo(() => {
    const n1 = normalize(match.homePlayer), n2 = normalize(match.awayPlayer);
    const c1 = historicalGames.filter(g => normalize(g.home_player) === n1 || normalize(g.away_player) === n1).length;
    const c2 = historicalGames.filter(g => normalize(g.home_player) === n2 || normalize(g.away_player) === n2).length;
    return Math.max(1, Math.min(c1, c2, 5));
  }, [match.homePlayer, match.awayPlayer, historicalGames]);

  const p1 = useMemo(() => calculatePlayerStats(match.homePlayer, historicalGames, syncLimit), [match.homePlayer, historicalGames, syncLimit]);
  const p2 = useMemo(() => calculatePlayerStats(match.awayPlayer, historicalGames, syncLimit), [match.awayPlayer, historicalGames, syncLimit]);

  const mds = useMemo(() => mdsFromProps ?? calculateMatchDecisionScore(match.homePlayer, match.awayPlayer, historicalGames, match.leagueName),
    [mdsFromProps, match.homePlayer, match.awayPlayer, historicalGames, match.leagueName]);

  const S = LABEL_STYLE[mds.label];
  const isElite = mds.label === 'elite';

  const [scoreAnim, setScoreAnim] = useState(false);
  const prevScore = useRef(match.score);
  useEffect(() => {
    if (prevScore.current.home !== match.score.home || prevScore.current.away !== match.score.away) {
      setScoreAnim(true);
      const t = setTimeout(() => setScoreAnim(false), 600);
      prevScore.current = match.score;
      return () => clearTimeout(t);
    }
  }, [match.score.home, match.score.away]);

  const isHT = activeTab === 'HT';

  const hm = useMemo(() => ({
    m05: calculateMetricProbability(match.homePlayer, historicalGames, 'target0.5', isHT, syncLimit),
    m15: calculateMetricProbability(match.homePlayer, historicalGames, 'target1.5', isHT, syncLimit),
    m25: calculateMetricProbability(match.homePlayer, historicalGames, 'target2.5', isHT, syncLimit),
  }), [match.homePlayer, historicalGames, isHT, syncLimit]);

  const am = useMemo(() => ({
    m05: calculateMetricProbability(match.awayPlayer, historicalGames, 'target0.5', isHT, syncLimit),
    m15: calculateMetricProbability(match.awayPlayer, historicalGames, 'target1.5', isHT, syncLimit),
    m25: calculateMetricProbability(match.awayPlayer, historicalGames, 'target2.5', isHT, syncLimit),
  }), [match.awayPlayer, historicalGames, isHT, syncLimit]);

  // Bookmaker
  const bkUrl = `https://1wmvjy.life/pt/betting/match/sport/${createSlug(match.homeTeamName || match.homePlayer)}-vs-${createSlug(match.awayTeamName || match.awayPlayer)}-${match.id.replace(/\D/g, '') || 'v2'}`;

  return (
    <div className="relative flex flex-col h-full rounded-xl overflow-visible transition-all duration-300"
      style={{
        background: '#000000',
        border: `1px solid ${isElite ? S.cardBorder : '#27272A'}`,
        borderLeft: `2px solid ${S.cardLeft}`,
        boxShadow: isElite ? `0 0 0 1px ${S.accentBorder}, 0 8px 32px rgba(0,0,0,0.6)` : '0 4px 20px rgba(0,0,0,0.5)',
      }}>

      {/* ── MDS PANEL ── */}
      <div className="mx-3 mt-3 order-3 rounded-xl p-3" style={{ background: '#09090B', border: `1px solid ${S.accentBorder}` }}>

        {/* Top row: label */}
        <div className="flex items-center justify-between mb-2.5">
          <div className="flex items-center gap-2">
            <span className="text-sm" style={{ color: S.accent }}>{S.icon}</span>
            <span className="text-[11px] font-bold uppercase tracking-widest" style={{ color: S.text }}>{S.label}</span>
            {isElite && (
              <span className="text-[7px] font-bold uppercase tracking-widest px-1.5 py-0.5 rounded"
                style={{ background: `${S.accent}20`, color: S.accent, border: `1px solid ${S.accent}30` }}>
                TOP
              </span>
            )}
          </div>
        </div>

        {/* Score ring + info */}
        <div className="flex items-center gap-3">
          {/* Ring */}
          <div className="relative w-[76px] h-[76px] shrink-0 flex items-center justify-center">
            <ScoreRing score={mds.score} color={S.accent} />
            <div className="absolute flex flex-col items-center leading-none">
              <span className="text-[21px] font-bold tabular-nums" style={{ color: S.accent }}>{mds.score}</span>
              <span className="text-[6.5px] font-bold uppercase tracking-widest mt-0.5" style={{ color: `${S.accent}70` }}>MDS</span>
            </div>
          </div>

          {/* Right side */}
          <div className="flex flex-col gap-2 flex-1 min-w-0">
            {/* Market */}
            <div className="flex items-center gap-1.5">
              <i className="fa-solid fa-crosshairs text-[10px]" style={{ color: '#71717A' }} />
              <span className="text-[12px] font-semibold" style={{ color: '#FFFFFF' }}>{mds.bestMarket}</span>
            </div>

            {/* Momentum row */}
            <div className="flex items-center gap-1.5 flex-wrap">
              {/* Liga */}
              <div className="flex items-center gap-1 px-2 py-1 rounded-lg" style={{ background: '#000000', border: '1px solid #27272A' }}>
                <div className="w-1.5 h-1.5 rounded-full" style={{ background: leagueInfo.color }} />
                {mds.leagueOverRate > 0 && (
                  <span className="text-[8.5px] font-semibold tabular-nums" style={{ color: '#E4E4E7' }}>
                    {mds.leagueOverRate.toFixed(0)}%
                  </span>
                )}
              </div>
            </div>

            {/* Convergence + Reasoning */}
            <div className="flex flex-col gap-1">
              {mds.convergenceBonus && (
                <div className="flex items-center gap-1 px-2 py-0.5 rounded-lg self-start"
                  style={{ background: 'rgba(52,211,153,0.1)', border: '1px solid rgba(52,211,153,0.3)' }}>
                  <i className="fa-solid fa-bolt text-[7.5px]" style={{ color: '#34D399' }} />
                  <span className="text-[8.5px] font-semibold uppercase tracking-wider" style={{ color: '#34D399' }}>Sinais Convergindo</span>
                </div>
              )}
              {mds.reasoning[0] && (
                <p className="text-[9px] leading-snug truncate" style={{ color: '#A1A1AA' }}>{mds.reasoning[0]}</p>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* ── Card Header ── */}
      <div className="order-1 px-3.5 pt-2.5 pb-2 flex items-center justify-between" style={{ borderBottom: '1px solid #18181B' }}>
        <div className="flex items-center gap-2 min-w-0 flex-1">
          <div className="w-7 h-7 rounded-lg flex items-center justify-center shrink-0 p-1.5" style={{ background: '#09090B', border: '1px solid #27272A' }}>
            <img src={leagueInfo.image} className="w-full h-full object-contain" alt="" />
          </div>
          <div className="min-w-0">
            <h4 className="text-[12px] font-semibold truncate leading-tight" style={{ color: '#FFFFFF' }}>
              {match.homePlayer} <span className="font-normal" style={{ color: '#71717A' }}>vs</span> {match.awayPlayer}
            </h4>
            <div className="flex items-center gap-1.5">
              <div className="w-1.5 h-1.5 rounded-full" style={{ background: leagueInfo.color }} />
              <span className="text-[9px] font-medium truncate" style={{ color: '#A1A1AA' }}>
                {match.countryName ? `${match.countryName} · ` : ''}{match.tournamentName || leagueInfo.name}
              </span>
            </div>
          </div>
        </div>
        <div className="flex items-center gap-2 ml-2 shrink-0">
          {onTogglePin && (
            <button onClick={e => { e.stopPropagation(); onTogglePin(); }}
              className="w-7 h-7 rounded-lg flex items-center justify-center transition-colors"
              style={{ background: '#09090B', border: '1px solid #27272A' }}>
              <i className={`fa-solid fa-star text-[9px] ${isPinned ? '' : 'opacity-20 hover:opacity-50'}`}
                style={{ color: isPinned ? '#F59E0B' : '#E4E4E7' }} />
            </button>
          )}
          <div className="px-2.5 py-1.5 rounded-lg text-center" style={{ background: `${S.accent}10`, border: `1px solid ${S.accent}20` }}>
            {match.tracker && (
              <span className="flex items-center justify-center gap-1 text-[7px] font-bold uppercase tracking-wider mb-0.5" style={{ color: '#FB7185' }}>
                <span className="w-1.5 h-1.5 rounded-full animate-pulse" style={{ background: '#FB7185' }} />
                Ao vivo
              </span>
            )}
            <span className="text-[10px] font-mono font-bold" style={{ color: S.accent }}>
              {match.tracker?.timeText || match.timer.formatted}
            </span>
          </div>
        </div>
      </div>

      {/* ── Live scoreboard ── */}
      <div className="mx-3 mt-3 order-2 rounded-xl p-3" style={{ background: '#09090B', border: `1px solid ${match.tracker ? `${S.accent}40` : '#27272A'}` }}>
        <div className="flex items-center justify-between mb-2">
          <span className="text-[8px] font-bold uppercase tracking-widest" style={{ color: '#71717A' }}>Placar ao vivo</span>
          {match.tracker && (
            <span className="text-[8px] font-semibold tabular-nums" style={{ color: '#A1A1AA' }}>
              {match.tracker.period}
            </span>
          )}
        </div>
        <div className="flex items-center justify-between gap-2">
          {/* Home */}
          <div className="text-center flex-1 min-w-0">
            <TeamLogo src={match.homeTeamLogo} name={match.homeTeamName} className="w-9 h-9 mx-auto mb-1" />
            <p className="text-[8.5px] font-medium uppercase truncate mb-0.5" style={{ color: '#71717A' }}>{match.homeTeamName || '–'}</p>
            <h3 className="text-[13px] font-bold truncate mb-1" style={{ color: '#FFFFFF' }}>{match.homePlayer}</h3>
            {p1.lastMatches?.length >= 3 ? <FormDots results={p1.last5} stats={p1} /> : (
              <div className="mt-1 inline-block px-2 py-0.5 rounded-md" style={{ background: '#000000', border: '1px solid #27272A' }}>
                <span className="text-[8.5px]" style={{ color: '#A1A1AA' }}>Poucos dados</span>
              </div>
            )}
          </div>

          {/* Live Score */}
          <div className="flex flex-col items-center mx-2 shrink-0">
            <div className={`px-3 py-2 rounded-xl text-center min-w-[104px] transition-all duration-300 ${scoreAnim ? 'scale-105' : ''}`}
              style={{
                background: '#000000',
                border: `1px solid ${scoreAnim ? `${S.accent}60` : '#27272A'}`,
                boxShadow: scoreAnim ? `0 0 16px ${S.accent}30` : 'none'
              }}>
              <div className="flex items-center justify-center gap-2 text-4xl font-bold tabular-nums leading-none" style={{ color: '#FFFFFF' }}>
                {match.id.startsWith('whiz-') && !match.tracker ? (
                  <span className="text-2xl tracking-widest" style={{ color: '#A1A1AA' }}>–</span>
                ) : (
                  <>
                    <span>{match.score.home}</span>
                    <span style={{ color: '#3F3F46' }}>–</span>
                    <span>{match.score.away}</span>
                  </>
                )}
              </div>
              {match.tracker ? (
                <div className="mt-2 flex justify-center gap-2 text-[8px] font-medium tabular-nums whitespace-nowrap" style={{ color: '#A1A1AA' }}>
                  <span>1T {match.tracker.firstHalf.home}–{match.tracker.firstHalf.away}</span>
                  <span>2T {match.tracker.secondHalf.home}–{match.tracker.secondHalf.away}</span>
                </div>
              ) : (
                <div className="text-[7.5px] font-medium uppercase tracking-widest mt-1" style={{ color: '#71717A' }}>
                  {match.id.startsWith('whiz-') ? 'Buscando' : 'Ao vivo'}
                </div>
              )}
            </div>
          </div>

          {/* Away */}
          <div className="text-center flex-1 min-w-0">
            <TeamLogo src={match.awayTeamLogo} name={match.awayTeamName} className="w-9 h-9 mx-auto mb-1" />
            <p className="text-[8.5px] font-medium uppercase truncate mb-0.5" style={{ color: '#71717A' }}>{match.awayTeamName || '–'}</p>
            <h3 className="text-[13px] font-bold truncate mb-1" style={{ color: '#FFFFFF' }}>{match.awayPlayer}</h3>
            {p2.lastMatches?.length >= 3 ? <FormDots results={p2.last5} stats={p2} /> : (
              <div className="mt-1 inline-block px-2 py-0.5 rounded-md" style={{ background: '#000000', border: '1px solid #27272A' }}>
                <span className="text-[8.5px]" style={{ color: '#A1A1AA' }}>Poucos dados</span>
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="p-3 order-4 flex flex-col gap-2.5 flex-1">
        {/* ── Metrics section ── */}
        <div className="rounded-xl p-2.5" style={{ background: '#09090B', border: '1px solid #27272A' }}>
          {/* Header */}
          <div className="flex items-center justify-between mb-2">
            <span className="text-[9px] font-semibold uppercase tracking-wider" style={{ color: '#A1A1AA' }}>
              Confronto <span style={{ color: syncLimit < 5 ? '#4ADE80' : '#A1A1AA' }}>({syncLimit}J)</span>
            </span>
            <div className="flex p-0.5 rounded-lg" style={{ background: '#000000', border: '1px solid #27272A' }}>
              {(['HT', 'FT'] as const).map(tab => (
                <button key={tab} onClick={() => setActiveTab(tab)}
                  className="px-2.5 py-0.5 rounded-md text-[9px] font-semibold transition-all"
                  style={activeTab === tab ? { background: '#27272A', color: '#FFFFFF' } : { color: '#71717A' }}>
                  {tab}
                </button>
              ))}
            </div>
          </div>

          {/* Bars — Confronto */}
          {isHT ? (
            <>
              <MetricBar label="0.5 HT" value={(p1.htOver05Rate + p2.htOver05Rate) / 2} />
              <MetricBar label="1.5 HT" value={(p1.htOver15Rate + p2.htOver15Rate) / 2} />
              <MetricBar label="2.5 HT" value={(p1.htOver25Rate + p2.htOver25Rate) / 2} />
              <MetricBar label="BTTS HT" value={(p1.htBttsRate + p2.htBttsRate) / 2} />
            </>
          ) : (
            <>
              <MetricBar label="1.5 FT" value={(p1.ft15Rate + p2.ft15Rate) / 2} />
              <MetricBar label="2.5 FT" value={(p1.ftOver25Rate + p2.ftOver25Rate) / 2} />
              <MetricBar label="3.5 FT" value={(p1.ft35Rate + p2.ft35Rate) / 2} />
              <MetricBar label="BTTS FT" value={(p1.ftBttsRate + p2.ftBttsRate) / 2} />
            </>
          )}

          {/* Divider */}
          <div className="my-2" style={{ borderTop: '1px solid #27272A' }} />

          {/* Individual header + goals */}
          <div className="flex items-center justify-between px-0.5 mb-1.5 mt-1">
            <span className="text-[10px] font-semibold truncate max-w-[70px]" style={{ color: '#34D399' }}>{match.homePlayer}</span>
            <span className="text-[9px] font-medium" style={{ color: '#71717A' }}>Individual</span>
            <span className="text-[10px] font-semibold truncate max-w-[70px] text-right" style={{ color: '#60A5FA' }}>{match.awayPlayer}</span>
          </div>

          {/* Goals avg */}
          <div className="flex items-center justify-between px-1.5 py-1.5 mb-1 rounded-lg" style={{ background: '#000000' }}>
            <span className="text-[14px] font-bold tabular-nums" style={{ color: '#34D399' }}>{p1.avgGoalsScoredFT.toFixed(1)}</span>
            <span className="text-[8.5px] uppercase font-medium" style={{ color: '#71717A' }}>média FT</span>
            <span className="text-[14px] font-bold tabular-nums" style={{ color: '#60A5FA' }}>{p2.avgGoalsScoredFT.toFixed(1)}</span>
          </div>

          {/* Dual bars */}
          {isHT ? (
            <>
              <DualBar label="0.5 HT" h={hm.m05} a={am.m05} />
              <DualBar label="1.5 HT" h={hm.m15} a={am.m15} />
              <DualBar label="2.5 HT" h={hm.m25} a={am.m25} />
            </>
          ) : (
            <>
              <DualBar label="1.5 FT" h={hm.m05} a={am.m05} />
              <DualBar label="2.5 FT" h={hm.m15} a={am.m15} />
              <DualBar label="3.5 FT" h={hm.m25} a={am.m25} />
            </>
          )}
        </div>

        {/* ── Actions ── */}
        <div className="flex gap-2 mt-auto">
          <button onClick={() => onDetailClick(match)}
            className="flex-[0.85] py-2.5 rounded-xl text-[10px] font-semibold uppercase tracking-widest transition-all active:scale-95 flex items-center justify-center gap-2"
            style={{ background: '#09090B', border: '1px solid #27272A', color: '#E4E4E7' }}
            onMouseEnter={e => { (e.currentTarget as HTMLElement).style.borderColor = `${S.accent}30`; (e.currentTarget as HTMLElement).style.color = S.accent; }}
            onMouseLeave={e => { (e.currentTarget as HTMLElement).style.borderColor = '#27272A'; (e.currentTarget as HTMLElement).style.color = '#E4E4E7'; }}>
            Análise <i className="fa-solid fa-microchip text-[10px]" />
          </button>
          <a href={bkUrl} target="_blank" rel="noopener noreferrer"
            className="flex-1 py-2.5 rounded-xl flex items-center justify-center gap-1.5 transition-all active:scale-95"
            style={{ background: '#09090B', border: '1px solid #27272A', color: '#E4E4E7' }}
            onMouseEnter={e => { (e.currentTarget as HTMLElement).style.borderColor = '#52525B'; (e.currentTarget as HTMLElement).style.color = '#FFFFFF'; }}
            onMouseLeave={e => { (e.currentTarget as HTMLElement).style.borderColor = '#27272A'; (e.currentTarget as HTMLElement).style.color = '#E4E4E7'; }}>
            <span className="text-[10px] font-semibold uppercase tracking-widest">PARTIDA</span>
          </a>
        </div>
      </div>
    </div>
  );
};
