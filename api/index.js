// Vercel serverless entry point: the whole Express API runs as one function.
import app from '../backend/src/app.js';
import { assertBootEnvironment } from '../backend/src/core/config/backend.config.js';
import { connectDatabase } from '../backend/src/core/database/database.connection.js';

// Fail the invocation with a clear configuration error instead of serving a
// half-configured production API.
assertBootEnvironment();

// Cold starts connect once; mongoose keeps the pooled connection per instance.
await connectDatabase();

export default app;
