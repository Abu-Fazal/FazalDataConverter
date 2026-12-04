// Vercel serverless entry point: the whole Express API runs as one function.
import app from '../backend/src/app.js';
import { assertBootEnvironment } from '../backend/src/core/config/backend.config.js';
import { connectDatabase } from '../backend/src/core/database/database.connection.js';
import { recoverTempStorage } from '../backend/src/modules/storage/temp-cleanup.service.js';
import { reconcileStaleJobs } from '../backend/src/modules/history/job-recovery.service.js';

// Fail the invocation with a clear configuration error instead of serving a
// half-configured production API.
assertBootEnvironment();

// Cold starts connect once; mongoose keeps the pooled connection per instance.
await connectDatabase();

// Reconcile jobs orphaned by a previous instance before serving new traffic.
await reconcileStaleJobs();

// /tmp is per-instance; sweep leftovers from earlier warm invocations once per cold start.
await recoverTempStorage();

export default app;
