
export interface HistoryMatch {
  home_player: string;
  away_player: string;
  league_name: string;
  score_home: number;
  score_away: number;
  halftime_score_home: number;
  halftime_score_away: number;
  data_realizacao: string;
  home_team?: string;
  away_team?: string;
  home_team_logo?: string;
  away_team_logo?: string;
}

export interface FinishedGame {
  id: number;
  player_home_name: string;
  player_away_name: string;
  player_home_team_name: string;
  player_away_team_name: string;
  total_goals_home: number;
  total_goals_away: number;
  ht_goals_home: number;
  ht_goals_away: number;
  total_goals: number;
  time: string;
  league_name: string;
  player_id_win: number | null;
  scored_order: string;
}

export interface LiveEvent {
  id: string;
  leagueName: string;
  eventName: string;
  stage: string;
  timer: {
    minute: number;
    second: number;
    formatted: string;
  };
  score: {
    home: number;
    away: number;
  };
  homePlayer: string;
  awayPlayer: string;
  homeTeamName: string;
  awayTeamName: string;
  homeTeamLogo?: string;
  awayTeamLogo?: string;
  countryName?: string;
  tournamentName?: string;
  matchStartAt?: number;
  isLive: boolean;
  bet365EventId?: string;
  tracker?: WhizMatchTracker;
}

export interface WhizScore {
  home: number;
  away: number;
}

export interface WhizOddsSelection {
  id?: string;
  name: string;
  outcome?: string;
  odds: number;
  status?: number;
}

export interface WhizOddsMarketGroup {
  id: string;
  name: string;
  selections: WhizOddsSelection[];
}

export type WhizOddsStatus = 'available' | 'suspended' | 'pending' | 'unconfigured' | 'unavailable';

export interface WhizMatchTracker {
  matchId: string;
  period: string;
  minute: number;
  timeText: string;
  firstHalf: WhizScore;
  secondHalf: WhizScore;
  total: WhizScore;
  updatedAt: number;
  oddsGroups: WhizOddsMarketGroup[];
  oddsUpdatedAt?: number;
  oddsStatus: WhizOddsStatus;
}

export interface WhizMatchTrackerRequest {
  id: string;
}

export interface UpcomingMatch {
  id: string;
  eventId: number;
  homePlayer: string;
  awayPlayer: string;
  homeTeamName: string;
  awayTeamName: string;
  leagueName: string;
  matchDate: string;
  odds: {
    home: number;
    draw: number;
    away: number;
  };
}

// === Altenar API Types ===
export interface AltenarCompetitor {
    id: number;
    name: string;
}

export interface AltenarChampionship {
    id: number;
    name: string;
    hasLiveEvents: boolean;
}

export interface AltenarEvent {
    id: number;
    name: string;
    liveTime: string;
    score: number[]; // [home, away]
    competitorIds: number[]; // [homeId, awayId]
    champId: number;
    startDate: string;
    status: number;
    ls: string; // "1ª parte" etc
    lst: string; // timestamp
    sportId: number;
}

export interface AltenarResponse {
    headers: any[];
    pageCount: number;
    page: number;
    markets: any[];
    odds: any[];
    events: AltenarEvent[];
    sports: any[];
    categories: any[];
    champs: AltenarChampionship[];
    competitors: AltenarCompetitor[];
}

export interface PlayerStats {
  name: string;
  matchesPlayed: number;
  wins: number;
  draws: number;
  losses: number;
  avgGoalsScoredHT: number;
  avgGoalsScoredFT: number;
  avgGoalsConceded: number;
  winRate: number;
  drawRate: number;
  last5: string[];
  htOver05Rate: number;
  ftOver25Rate: number;
  htOver15Rate: number;
  htOver25Rate: number;
  htBttsRate: number;
  ft15Rate: number;
  ft35Rate: number;
  ftBttsRate: number;
  ht0x0Rate: number;
  ft0x0Rate: number;
}

export interface LeagueStats {
  leagueName: string;
  last5Games: HistoryMatch[];
  sampleGames: HistoryMatch[]; // Adicionado para visualização dinâmica
  metrics: {
    ht05: number;
    ht15: number;
    ht25: number;
    htBtts: number;
    ht0x0: number;
    ft15: number;
    ft25: number;
    ft35: number;
    ftBtts: number;
    ft0x0: number;
  };
  temperature: 'hot' | 'ht_pro' | 'ft_pro' | 'normal' | 'warm' | 'cold';
}

export interface Prediction {
  homeWinProb: number;
  drawProb: number;
  awayWinProb: number;
  suggestedBet: string;
  reasoning: string;
}

