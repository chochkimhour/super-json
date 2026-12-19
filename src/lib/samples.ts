// Example data so the app opens in a working state. All names and values are made up.

const store = {
  store: { name: 'Riverside Market', currency: 'USD', openedAt: '2021-04-12', online: true },
  customers: [
    { id: 101, name: 'Dara Chan', email: 'dara@example.com', tier: 'gold', address: { city: 'Phnom Penh', zip: '12000' }, tags: ['vip', 'newsletter'] },
    { id: 102, name: 'Sok Lim', email: 'sok@example.com', tier: 'silver', address: { city: 'Siem Reap', zip: '17000' }, tags: [] },
    { id: 103, name: 'Maya Ortiz', tier: 'bronze', address: { city: 'Lisbon' }, tags: ['returning'] },
    { id: 104, name: 'Kenji Mori', email: 'kenji@example.com', tier: 'gold', address: { city: 'Osaka', zip: '530-0001' }, tags: ['vip'] },
    { id: 105, name: 'Amara Okafor', email: null, tier: 'silver', address: { city: 'Lagos', zip: '100001' }, tags: ['newsletter'] },
  ],
  products: [
    { sku: 'TEA-001', title: 'Jasmine green tea', price: 8.5, stock: 120, categories: ['tea', 'organic'] },
    { sku: 'COF-014', title: 'Single-origin coffee beans', price: 16, stock: 0, categories: ['coffee'] },
    { sku: 'MUG-203', title: 'Stoneware mug', price: 12.75, stock: 45, categories: ['kitchen'], discontinued: true },
  ],
  orders: [
    { id: 'A-9001', customerId: 101, status: 'paid', total: 41.75, items: [{ sku: 'TEA-001', qty: 2 }, { sku: 'MUG-203', qty: 2 }], shipping: { method: 'express', cost: 7.5 } },
    { id: 'A-9002', customerId: 103, status: 'pending', total: 16, items: [{ sku: 'COF-014', qty: 1 }] },
    { id: 'A-9003', customerId: 104, status: 'refunded', total: 125.5, items: [{ sku: 'COF-014', qty: 5 }, { sku: 'TEA-001', qty: 5 }], shipping: { method: 'standard', cost: 0 }, note: 'Damaged on arrival' },
    { id: 'A-9004', customerId: 102, status: 'paid', total: 8.5, items: [{ sku: 'TEA-001', qty: 1 }], shipping: { method: 'pickup', cost: 0 } },
  ],
  settings: { theme: 'light', taxRate: 0.1, features: { giftCards: true, reviews: false } },
};

const api = {
  status: 200,
  requestId: 'req_7f3a92c1',
  data: {
    page: 1,
    perPage: 3,
    totalPages: 4,
    results: [
      { id: 'evt_01', type: 'deploy', repo: 'web-app', success: true, durationMs: 84213, author: { login: 'lena', role: 'maintainer' }, labels: ['prod'] },
      { id: 'evt_02', type: 'test', repo: 'api', success: false, durationMs: 120334, author: { login: 'omar', role: 'contributor' }, error: { code: 'E_TIMEOUT', message: 'Test suite exceeded 120s' } },
      { id: 'evt_03', type: 'deploy', repo: 'api', success: true, durationMs: 65002, author: { login: 'lena', role: 'maintainer' }, labels: ['staging', 'canary'] },
    ],
  },
  links: { self: '/events?page=1', next: '/events?page=2', prev: null },
};

const config = {
  name: 'ingest-service',
  version: '2.4.0',
  server: { host: '0.0.0.0', port: 8080, tls: { enabled: true, certFile: '/etc/certs/server.pem' } },
  database: { url: 'postgres://db.internal:5432/ingest', pool: { min: 2, max: 20, idleTimeoutSec: 30 } },
  queues: [
    { name: 'events', concurrency: 8, retry: { attempts: 5, backoff: 'exponential' } },
    { name: 'emails', concurrency: 2, retry: { attempts: 3, backoff: 'fixed' }, deadLetter: 'emails-dlq' },
  ],
  logging: { level: 'info', json: true, redact: ['password', 'token'] },
  featureFlags: { newParser: true, betaExport: false },
};

export const SAMPLES: { id: string; label: string; text: string }[] = [
  { id: 'store', label: 'Online store', text: JSON.stringify(store, null, 2) },
  { id: 'api', label: 'API response', text: JSON.stringify(api, null, 2) },
  { id: 'config', label: 'Service config', text: JSON.stringify(config, null, 2) },
];
