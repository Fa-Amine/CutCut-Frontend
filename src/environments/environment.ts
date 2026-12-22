export const environment = {
  production: true,
  apiBaseUrl: 'https://api.cutcut.online/api',
  wsUrl: 'https://api.cutcut.online/ws',

  // Fond de carte. Pour changer de fournisseur : url et attribution ici, domaine dans la CSP de vercel.json.
  mapTiles: {
    url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    maxZoom: 19,
  },
};
