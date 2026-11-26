export { APP_NAME } from '@chess/shared';

/** Empty in dev (Vite proxy, same origin); absolute URL in production if API is elsewhere. */
export const API_URL: string = import.meta.env.VITE_API_URL ?? '';
