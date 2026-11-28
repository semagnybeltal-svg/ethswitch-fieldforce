/**
 * DEFERRED INTEGRATION: Zoom Video Meetings
 * Intentionally unimplemented in v1.
 * Add ZOOM_ACCOUNT_ID, ZOOM_CLIENT_ID, ZOOM_CLIENT_SECRET in Vercel later
 * and implement server-side meeting creation behind /api/integrations/zoom.
 */
export const zoomIntegration = {
  isEnabled: false,
  async createMeeting() {
    throw new Error('Zoom integration is deferred for a future release.');
  },
};
