import { Handler, HandlerEvent } from '@netlify/functions';
import axios from 'axios';
import { fetchWhizMatchTrackersOnce } from '../../services/whizMatchTracker';
import type { WhizMatchTrackerRequest } from '../../types';

const api = axios.create({
  baseURL: 'https://m2.sokkerpro.com',
  headers: {
    'Accept': 'application/json, text/plain, */*',
    'Accept-Language': 'pt-BR,pt;q=0.9,en-US;q=0.8,en;q=0.7',
    'Referer': 'https://sokkerpro.com/',
    'Origin': 'https://sokkerpro.com',
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36 OPR/125.0.0.0',
    'sec-ch-ua': '"Opera Air";v="125", "Not?A_Brand";v="8", "Chromium";v="141"',
    'sec-ch-ua-mobile': '?0',
    'sec-ch-ua-platform': '"Windows"',
    'sec-fetch-dest': 'empty',
    'sec-fetch-mode': 'cors',
    'sec-fetch-site': 'same-site'
  },
});

const FRONTEND_ORIGIN = process.env.FRONTEND_URL || '*';
const PUBLIC_APP_KEY = process.env.PUBLIC_APP_KEY;

export const handler: Handler = async (event: HandlerEvent) => {
  if (PUBLIC_APP_KEY) {
    const headerKey = event.headers['x-app-key'] || event.headers['X-App-Key'];
    if (!headerKey || headerKey !== PUBLIC_APP_KEY) {
      return {
        statusCode: 401,
        headers: {
          'Content-Type': 'application/json',
          'Access-Control-Allow-Origin': FRONTEND_ORIGIN,
        },
        body: JSON.stringify({ error: 'Unauthorized' }),
      };
    }
  }
  if (event.httpMethod === 'OPTIONS') {
    return {
      statusCode: 200,
      headers: {
        'Access-Control-Allow-Origin': FRONTEND_ORIGIN,
        'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-App-Key',
      },
      body: '',
    };
  }

  if (event.path.includes('whiz-match-tracker')) {
      if (event.httpMethod !== 'POST') {
          return {
              statusCode: 405,
              headers: {
                  'Content-Type': 'application/json',
                  'Allow': 'POST, OPTIONS',
                  'Access-Control-Allow-Origin': FRONTEND_ORIGIN,
              },
              body: JSON.stringify({ error: 'Method not allowed' }),
          };
      }

      let payload: unknown;
      try {
          payload = event.body ? JSON.parse(event.body) : null;
      } catch {
          return {
              statusCode: 400,
              headers: {
                  'Content-Type': 'application/json',
                  'Access-Control-Allow-Origin': FRONTEND_ORIGIN,
              },
              body: JSON.stringify({ error: 'Invalid JSON body' }),
          };
      }

      try {
          if (!payload || typeof payload !== 'object' || !Array.isArray((payload as { matches?: unknown }).matches)) {
              return {
                  statusCode: 400,
                  headers: {
                      'Content-Type': 'application/json',
                      'Access-Control-Allow-Origin': FRONTEND_ORIGIN,
                  },
                  body: JSON.stringify({ error: 'Expected a matches array.' }),
              };
          }

          const matches = (payload as { matches: unknown[] }).matches;
          const isTrackerRequest = (match: unknown): match is WhizMatchTrackerRequest => {
              if (!match || typeof match !== 'object') return false;
              const id = (match as { id?: unknown }).id;
              const numericId = typeof id === 'string' ? Number(id) : Number.NaN;
              return typeof id === 'string'
                  && /^\d{1,15}$/.test(id)
                  && Number.isSafeInteger(numericId)
                  && numericId > 0;
          };
          const validMatches = matches.filter(isTrackerRequest);
          if (matches.length > 100 || validMatches.length !== matches.length) {
              return {
                  statusCode: 400,
                  headers: {
                      'Content-Type': 'application/json',
                      'Access-Control-Allow-Origin': FRONTEND_ORIGIN,
                  },
                  body: JSON.stringify({ error: 'Expected at most 100 matches with safe numeric ids.' }),
              };
          }

          const snapshot = await fetchWhizMatchTrackersOnce(validMatches);
          return {
              statusCode: 200,
              headers: {
                  'Content-Type': 'application/json',
                  'Access-Control-Allow-Origin': FRONTEND_ORIGIN,
                  'Cache-Control': 'no-store'
              },
              body: JSON.stringify(snapshot),
          };
      } catch (error: unknown) {
          const details = error instanceof Error ? error.message : 'Unknown tracker error';
          console.error('[Whiz tracker] Failed to read match snapshots:', details);
          return {
              statusCode: 502,
              headers: {
                  'Content-Type': 'application/json',
                  'Access-Control-Allow-Origin': FRONTEND_ORIGIN,
              },
              body: JSON.stringify({ error: 'Failed to fetch Whiz match trackers', details }),
          };
      }
  } else if (event.path.includes('whiz-matches')) {
      if (event.httpMethod !== 'POST') {
          return {
              statusCode: 405,
              headers: {
                  'Content-Type': 'application/json',
                  'Allow': 'POST, OPTIONS',
                  'Access-Control-Allow-Origin': FRONTEND_ORIGIN,
              },
              body: JSON.stringify({ error: 'Method not allowed' }),
          };
      }

      let payload: any = { limit: 1000 };
      if (event.body) {
          try {
              payload = JSON.parse(event.body);
          } catch {
              return {
                  statusCode: 400,
                  headers: {
                      'Content-Type': 'application/json',
                      'Access-Control-Allow-Origin': FRONTEND_ORIGIN,
                  },
                  body: JSON.stringify({ error: 'Invalid JSON body' }),
              };
          }
      }

      if (typeof payload.limit !== 'number') payload.limit = 1000;
      payload.limit = Math.min(Math.max(payload.limit, 1), 1000);

      try {
          const response = await axios.post(
              'https://api-gateway.whiz-wereshark.com/matches/get-many',
              payload,
              {
                  headers: {
                      'Accept': 'application/json',
                      'Content-Type': 'application/json',
                      'x-external-partner-id': process.env.WHIZ_EXTERNAL_PARTNER_ID || '9702787e-190c-42fa-83ba-c2ca7b278e0f',
                      'x-lang': 'pt-BR',
                      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
                  },
                  timeout: 10000
              }
          );

          return {
              statusCode: 200,
              headers: {
                  'Content-Type': 'application/json',
                  'Access-Control-Allow-Origin': FRONTEND_ORIGIN,
                  'Cache-Control': 'no-store'
              },
              body: JSON.stringify(response.data),
          };
      } catch (error: any) {
          console.error('[Proxy Error] Whiz matches:', error.message);
          return {
              statusCode: error.response?.status || 502,
              headers: {
                  'Content-Type': 'application/json',
                  'Access-Control-Allow-Origin': FRONTEND_ORIGIN,
              },
              body: JSON.stringify({
                  error: 'Failed to fetch Whiz live matches',
                  details: error.message
              }),
          };
      }
  } else if (event.path.includes('sensor-matches')) {
      // Direct call to SensorFIFA API from Netlify Function
      const limit = event.queryStringParameters?.limit || '200';
      const offset = event.queryStringParameters?.offset || '0';
      console.log(`[Proxy] Fetching from SensorFIFA: limit=${limit}, offset=${offset}`);
      
      try {
          const response = await axios.get('https://sensorfifa.com.br/api/matches/', {
              params: { limit, offset },
              headers: {
                  'Accept': 'application/json',
                  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
              },
              timeout: 8000 // Tight timeout to avoid Netlify 10s limit
          });
          
          console.log(`[Proxy] SensorFIFA success: ${response.data?.partidas?.length || 0} matches`);
          return {
              statusCode: 200,
              headers: {
                  'Content-Type': 'application/json',
                  'Access-Control-Allow-Origin': '*',
              },
              body: JSON.stringify(response.data),
          };
      } catch (error: any) {
          console.error('[Proxy Error] SensorFIFA:', error.message);
          return {
              statusCode: error.response?.status || 500,
              body: JSON.stringify({ 
                  error: 'Failed to fetch SensorFIFA data', 
                  details: error.message,
                  source: 'Netlify Function'
              }),
          };
      }
  } else if (event.path.includes('superbet-live') || event.path.includes('superbet-struct')) {
      // Proxy to Superbet API
      console.log(`[Proxy] Forwarding to Superbet: ${event.path}`);
      const baseUrl = "https://production-superbet-offer-br.freetls.fastly.net";
      
      let superbetPath = '';
      if (event.path.includes('superbet-live')) {
          // Remove compression flag as it causes decoding issues on the backend, might be safer here too
          superbetPath = '/v2/pt-BR/events/by-date';
      } else {
          superbetPath = '/v2/pt-BR/struct';
      }
      
      try {
          const config: any = {
              method: event.httpMethod,
              url: `${baseUrl}${superbetPath}`,
              params: event.queryStringParameters,
              headers: {
                  'Accept': 'application/json, text/plain, */*',
                  'Origin': 'https://superbet.bet.br',
                  'Referer': 'https://superbet.bet.br/',
                  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36 OPR/127.0.0.0'
              }
          };

          const response = await axios(config);
          return {
              statusCode: 200,
              headers: {
                  'Content-Type': 'application/json',
                  'Access-Control-Allow-Origin': '*',
              },
              body: JSON.stringify(response.data),
          };
      } catch (error: any) {
          console.error('[Proxy Error] Superbet:', error.message);
          return {
              statusCode: error.response?.status || 500,
              body: JSON.stringify({ error: 'Failed to fetch Superbet data', details: error.message }),
          };
      }
  } else if (event.path.includes('statshub')) {
      // Proxy to StatsHub API
      console.log(`[Proxy] Forwarding to StatsHub: ${event.path}`);
      const baseUrl = "https://www.statshub.com";
      
      // Clean up path: remove /api/statshub prefixes to get the target path
      let statshubPath = event.path.replace(/^\/api\/statshub/, '/api').replace(/^\/\.netlify\/functions\/api\/statshub/, '/api');
      
      try {
          const config: any = {
              method: event.httpMethod,
              url: `${baseUrl}${statshubPath}`,
              params: event.queryStringParameters,
              headers: {
                  'Accept': 'application/json, text/plain, */*',
                  'Content-Type': 'application/json',
                  'Origin': 'https://www.statshub.com',
                  'Referer': 'https://www.statshub.com/',
                  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36'
              }
          };

          if (event.body) {
              try {
                  config.data = JSON.parse(event.body);
              } catch (e) {
                  config.data = event.body;
              }
          }

          const response = await axios(config);
          return {
              statusCode: 200,
              headers: {
                  'Content-Type': 'application/json',
                  'Access-Control-Allow-Origin': '*',
              },
              body: JSON.stringify(response.data),
          };
      } catch (error: any) {
          console.error('[Proxy Error] StatsHub:', error.message);
          return {
              statusCode: error.response?.status || 500,
              body: JSON.stringify({ error: 'Failed to fetch StatsHub data', details: error.message }),
          };
      }
  } else if (event.path.includes('drafted-proxy')) {
      // Proxy to Drafted.gg
      console.log(`[Proxy] Forwarding to Drafted.gg: ${event.path}`);
      const baseUrl = "https://drafted.gg";
      
      let draftedPath = event.path.replace(/^\/api\/drafted-proxy/, '').replace(/^\/\.netlify\/functions\/api\/drafted-proxy/, '');
      if (!draftedPath.startsWith('/')) {
          draftedPath = '/' + draftedPath;
      }
      
      try {
          const config: any = {
              method: event.httpMethod,
              url: `${baseUrl}${draftedPath}`,
              headers: {
                  'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8',
                  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36'
              }
          };

          const response = await axios(config);
          return {
              statusCode: 200,
              headers: {
                  'Content-Type': 'text/html',
                  'Access-Control-Allow-Origin': '*',
              },
              body: response.data,
          };
      } catch (error: any) {
          console.error('[Proxy Error] Drafted:', error.message);
          return {
              statusCode: error.response?.status || 500,
              body: JSON.stringify({ error: 'Failed to fetch Drafted data', details: error.message }),
          };
      }
  } else if (event.path.includes('history') || event.path.includes('players')) {
      // Proxy to History / Players API
      console.log(`[Proxy] Forwarding to New API: ${event.path}`);
      const baseUrl = "https://rwtips-k8j2.onrender.com";
      
      // Ensure target path is /api/history/...
      let historyPath = event.path.replace(/^\/\.netlify\/functions\/api/, '/api');
      if (!historyPath.startsWith('/api')) {
          historyPath = '/api' + (historyPath.startsWith('/') ? historyPath : '/' + historyPath);
      }
      
      try {
          const config: any = {
              method: event.httpMethod,
              url: `${baseUrl}${historyPath}`,
              params: event.queryStringParameters,
              headers: {
                  'Accept': 'application/json',
                  'Content-Type': 'application/json'
              }
          };

          // Forward headers if present
          if (event.headers['x-api-key']) config.headers['X-API-Key'] = event.headers['x-api-key'];
          if (event.headers['authorization']) config.headers['Authorization'] = event.headers['authorization'];

          if (event.body) {
              try {
                  config.data = JSON.parse(event.body);
              } catch (e) {
                  config.data = event.body;
              }
          }

          const response = await axios(config);
          return {
              statusCode: 200,
              headers: {
                  'Content-Type': 'application/json',
                  'Access-Control-Allow-Origin': '*',
              },
              body: JSON.stringify(response.data),
          };
      } catch (error: any) {
          console.error('[Proxy Error] History API:', error.message);
          return {
              statusCode: error.response?.status || 500,
              body: JSON.stringify({ error: 'Failed to fetch History API data', details: error.message }),
          };
      }
  } else if (event.path.includes('send-screenshot')) {
      // Proxy to Bot / Screenshot API
      console.log(`[Proxy] Forwarding to Bot API: ${event.path}`);
      const baseUrl = "https://rwtips-r943.onrender.com";
      
      try {
          const config: any = {
              method: 'POST',
              url: `${baseUrl}/api/send-screenshot`,
              data: event.body ? (typeof event.body === 'string' ? JSON.parse(event.body) : event.body) : {},
              headers: {
                  'Accept': 'application/json',
                  'Content-Type': 'application/json'
              }
          };

          // Forward headers if present
          if (event.headers['x-api-key']) config.headers['X-API-Key'] = event.headers['x-api-key'];
          if (event.headers['authorization']) config.headers['Authorization'] = event.headers['authorization'];

          const response = await axios(config);
          return {
              statusCode: 200,
              headers: {
                  'Content-Type': 'application/json',
                  'Access-Control-Allow-Origin': '*',
              },
              body: JSON.stringify(response.data),
          };
      } catch (error: any) {
          console.error('[Proxy Error] Bot API:', error.message);
          return {
              statusCode: error.response?.status || 500,
              body: JSON.stringify({ error: 'Failed to send screenshot via Bot', details: error.message }),
          };
      }
  }

  if (!targetPath) {
    return {
      statusCode: 400,
      headers: {
        'Content-Type': 'application/json',
        'Access-Control-Allow-Origin': FRONTEND_ORIGIN,
      },
      body: JSON.stringify({ error: 'Could not determine target endpoint', path: event.path }),
    };
  }

  console.log(`[Proxy] Forwarding to: ${targetPath}`);

  try {
    const response = await api.get(targetPath);
    return {
      statusCode: 200,
      headers: {
        'Content-Type': 'application/json',
        'Access-Control-Allow-Origin': FRONTEND_ORIGIN,
      },
      body: JSON.stringify(response.data),
    };
  } catch (error: any) {
    console.error(`[Proxy Error] ${targetPath}:`, error.message);
    return {
      statusCode: error.response?.status || 500,
      headers: {
        'Content-Type': 'application/json',
        'Access-Control-Allow-Origin': FRONTEND_ORIGIN,
      },
      body: JSON.stringify({ error: 'Failed to fetch data', details: error.message }),
    };
  }
};
