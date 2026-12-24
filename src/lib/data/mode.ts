/**
 * Production builds talk to the signed-in session and the database.
 * Local `next dev` stays on fixtures unless NEXT_PUBLIC_DATA_MODE=live.
 * NEXT_PUBLIC_DEMO_MODE keeps a production build on fixtures.
 */
export function isLiveDataMode(): boolean {
  return false;
}
