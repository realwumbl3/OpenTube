/**
 * Shared `node` argv for the Express API.
 * `serverWatchArgv` — dev: restarts when files under the watched tree change (Node >= 18.11).
 * `serverExecArgv` — production / one-shot, no reload.
 */
export const serverWatchArgv = ['--watch', 'server/index.js'];
export const serverExecArgv = ['server/index.js'];
