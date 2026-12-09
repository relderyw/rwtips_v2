// vite.config.ts

import path from 'path';
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig(({ mode }) => {
    const env = loadEnv(mode, '.', '');
    return {
      build: {
        minify: 'terser',
        terserOptions: {
          compress: {
            drop_console: true,
            drop_debugger: true,
          },
        },
        rollupOptions: {
          output: {
            manualChunks: {
              vendor: ['react', 'react-dom', 'firebase/app', 'firebase/firestore'],
            },
          },
        },
      },
      server: {
        port: 3000,
        host: '0.0.0.0',
        proxy: {
            '/api/whiz-match-tracker': {
                target: 'http://127.0.0.1:8080',
                changeOrigin: true,
                secure: false
            },
            '/api/whiz-matches': {
                target: 'https://api-gateway.whiz-wereshark.com',
                changeOrigin: true,
                rewrite: (path) => path.replace(/^\/api\/whiz-matches/, '/matches/get-many'),
                secure: true,
                configure: (proxy, _options) => {
                    proxy.on('proxyReq', (proxyReq, _req, _res) => {
                        proxyReq.setHeader('Accept', 'application/json');
                        proxyReq.setHeader('Content-Type', 'application/json');
                        proxyReq.setHeader('x-external-partner-id', '9702787e-190c-42fa-83ba-c2ca7b278e0f');
                        proxyReq.setHeader('x-lang', 'pt-BR');
                    });
                }
            },
            '/api/superbet-live': {
                target: 'https://production-superbet-offer-br.freetls.fastly.net',
                changeOrigin: true,
                rewrite: (path) => path.replace(/^\/api\/superbet-live/, '/v2/pt-BR/events/by-date'),
                secure: false,
                configure: (proxy, _options) => {
                    proxy.on('proxyReq', (proxyReq, _req, _res) => {
                        proxyReq.setHeader('Accept', 'application/json, text/plain, */*');
                        proxyReq.setHeader('Origin', 'https://superbet.bet.br');
                        proxyReq.setHeader('Referer', 'https://superbet.bet.br/');
                        proxyReq.setHeader('User-Agent', 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36 OPR/127.0.0.0');
                        proxyReq.setHeader('sec-ch-ua', '"Opera Air";v="127", "Chromium";v="143", "Not A(Brand";v="24"');
                        proxyReq.setHeader('sec-ch-ua-mobile', '?0');
                        proxyReq.setHeader('sec-ch-ua-platform', '"Windows"');
                        proxyReq.setHeader('sec-fetch-dest', 'empty');
                        proxyReq.setHeader('sec-fetch-mode', 'cors');
                        proxyReq.setHeader('sec-fetch-site', 'cross-site');
                    });
                }
            },
            '/api/superbet-struct': {
                target: 'https://production-superbet-offer-br.freetls.fastly.net',
                changeOrigin: true,
                rewrite: (path) => path.replace(/^\/api\/superbet-struct/, '/v2/pt-BR/struct'),
                secure: false,
                configure: (proxy, _options) => {
                    proxy.on('proxyReq', (proxyReq, _req, _res) => {
                        proxyReq.setHeader('Accept', 'application/json, text/plain, */*');
                        proxyReq.setHeader('Origin', 'https://superbet.bet.br');
                        proxyReq.setHeader('Referer', 'https://superbet.bet.br/');
                        proxyReq.setHeader('User-Agent', 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36 OPR/127.0.0.0');
                        proxyReq.setHeader('sec-ch-ua', '"Opera Air";v="127", "Chromium";v="143", "Not A(Brand";v="24"');
                        proxyReq.setHeader('sec-ch-ua-mobile', '?0');
                        proxyReq.setHeader('sec-ch-ua-platform', '"Windows"');
                        proxyReq.setHeader('sec-fetch-dest', 'empty');
                        proxyReq.setHeader('sec-fetch-mode', 'cors');
                        proxyReq.setHeader('sec-fetch-site', 'cross-site');
                    });
                }
            },
            '/api/superbet-tournaments': {
                target: 'https://production-superbet-offer-br.freetls.fastly.net',
                changeOrigin: true,
                rewrite: (path) => path.replace(/^\/api\/superbet-tournaments/, '/v2/pt-BR/sport/75/tournaments'),
                secure: false,
                configure: (proxy, _options) => {
                    proxy.on('proxyReq', (proxyReq, _req, _res) => {
                        proxyReq.setHeader('Accept', 'application/json, text/plain, */*');
                        proxyReq.setHeader('Origin', 'https://superbet.bet.br');
                        proxyReq.setHeader('Referer', 'https://superbet.bet.br/');
                        proxyReq.setHeader('User-Agent', 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)');
                    });
                }
            },
            '/api/drafted-proxy': {
                target: 'https://drafted.gg',
                changeOrigin: true,
                rewrite: (path) => path.replace(/^\/api\/drafted-proxy/, ''),
                secure: false
            },
            '/api/statshub': {
                target: 'https://www.statshub.com',
                changeOrigin: true,
                rewrite: (path) => path.replace(/^\/api\/statshub/, '/api'),
                secure: false,
                configure: (proxy, _options) => {
                    proxy.on('proxyReq', (proxyReq, _req, _res) => {
                        proxyReq.setHeader('Accept', 'application/json, text/plain, */*');
                        proxyReq.setHeader('Content-Type', 'application/json');
                        proxyReq.setHeader('Origin', 'https://www.statshub.com');
                        proxyReq.setHeader('Referer', 'https://www.statshub.com/');
                        proxyReq.setHeader('User-Agent', 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36');
                    });
                }
            },
            '/api/history': {
                target: 'https://rwtips-k8j2.onrender.com',
                changeOrigin: true,
                secure: false,
                configure: (proxy, _options) => {
                    proxy.on('proxyReq', (proxyReq, _req, _res) => {
                        proxyReq.setHeader('Accept', 'application/json');
                    });
                }
            },
            '/api/players': {
                target: 'https://rwtips-k8j2.onrender.com',
                changeOrigin: true,
                secure: false,
                configure: (proxy, _options) => {
                    proxy.on('proxyReq', (proxyReq, _req, _res) => {
                        proxyReq.setHeader('Accept', 'application/json');
                    });
                }
            },
            '/api/send-screenshot': {
                target: 'http://127.0.0.1:8080',
                changeOrigin: true,
                secure: false
            },
            '/api/estrelabet': {
                target: 'https://assets.estrelabet.bet.br',
                changeOrigin: true,
                rewrite: (path) => path.replace(/^\/api\/estrelabet/, ''),
                secure: false,
                configure: (proxy, _options) => {
                    proxy.on('proxyReq', (proxyReq, _req, _res) => {
                        proxyReq.setHeader('Accept', '*/*');
                        proxyReq.setHeader('Origin', 'https://www.estrelabet.bet.br');
                        proxyReq.setHeader('Referer', 'https://www.estrelabet.bet.br/');
                        proxyReq.setHeader('User-Agent', 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/149.0.0.0 Safari/537.36');
                    });
                }
            },
            '/api/estrela-state': {
                target: 'https://assets.estrelabet.bet.br',
                changeOrigin: true,
                rewrite: (path) => path.replace(/^\/api\/estrela-state/, '/dynamic-lobby/current-state.json'),
                secure: false,
                configure: (proxy, _options) => {
                    proxy.on('proxyReq', (proxyReq, _req, _res) => {
                        proxyReq.setHeader('Accept', 'application/json, text/plain, */*');
                        proxyReq.setHeader('Origin', 'https://www.estrelabet.bet.br');
                        proxyReq.setHeader('Referer', 'https://www.estrelabet.bet.br/');
                        proxyReq.setHeader('User-Agent', 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36');
                    });
                }
            }
        }
      },
      plugins: [react()],
      define: {
        'process.env.API_KEY': JSON.stringify(env.GEMINI_API_KEY),
        'process.env.GEMINI_API_KEY': JSON.stringify(env.GEMINI_API_KEY)
      },
      resolve: {
        alias: {
          '@': path.resolve(__dirname, '.'),
        }
      }
    };
});
