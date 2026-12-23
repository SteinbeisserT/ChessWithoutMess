import type { HashRoute } from '../types/chess';

export function parseHashRoute(hash: string = window.location.hash): HashRoute {
  const cleaned = hash.replace(/^#\/?/, '').trim();
  if (!cleaned) return { view: 'lobby' };

  const parts = cleaned.split('/').filter(Boolean);
  const head = parts[0]?.toLowerCase();

  if (head === 'play') {
    return { view: 'play' };
  }
  if (head === 'join' && parts[1]) {
    const code = parts[1].toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 10);
    if (code.length >= 4) {
      return { view: 'join', code };
    }
  }
  if (head === 'online' && parts[1]) {
    const gameId = parts[1].replace(/[^a-zA-Z0-9-]/g, '');
    if (gameId.length >= 8) {
      return { view: 'online', gameId };
    }
  }
  return { view: 'lobby' };
}

export function navigateHash(route: HashRoute): void {
  let target = '#/';
  switch (route.view) {
    case 'lobby':
      target = '#/';
      break;
    case 'play':
      target = '#/play';
      break;
    case 'join':
      target = `#/join/${route.code.toUpperCase()}`;
      break;
    case 'online':
      target = `#/online/${route.gameId}`;
      break;
  }
  if (window.location.hash !== target) {
    window.location.hash = target;
  }
}
