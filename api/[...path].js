// Plain Vercel projects do not treat bracket rest-segments as catch-alls; the
// "/api/:path*" -> "/api" rewrite in vercel.json is what routes nested paths.
import app from '../backend/src/app.js';

export default app;