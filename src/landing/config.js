// Settings of the landing page, from .env (see .env.example). They are part of the public page, so nothing secret belongs there.
export const EMAIL = (import.meta.env.VITE_EMAIL || '').trim();
export const VIDEO = (import.meta.env.VITE_VIDEO_URL || '').match(/(?:v=|\/)([\w-]{11})(?![\w-])/)?.[1] || '';
