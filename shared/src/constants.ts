/** Working product name (decision D-16). Rename here only. */
export const APP_NAME = 'LiveBoard';

export const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

/** Socket.IO namespace for live updates (KB 07). */
export const SOCKET_NAMESPACE = '/live';

/** Max active room subscriptions per socket (KB 07, abuse guard). */
export const MAX_SUBSCRIPTIONS_PER_SOCKET = 20;
