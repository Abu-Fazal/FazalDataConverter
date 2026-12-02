/**
 * P1.4 live verification (non-destructive).
 * Creates one uniquely named user + conversion, then proves the admin console
 * reads them from MongoDB, survives a reconnect, and that suspend/reactivate work.
 * No records are deleted; repeat runs use fresh random identifiers.
 */
import { connectDatabase, disconnectDatabase } from '../../backend/src/core/database/database.connection.js';
import { User } from '../../backend/src/modules/auth/user.model.js';
import { ConversionJob } from '../../backend/src/modules/converter/conversion.model.js';
import { publicIdFor } from '../../backend/src/modules/admin/adminStore.js';
import {
  listUsers,
  getDashboard,
  listConversions,
  getConversionDetail,
  getFailureReport,
  getSystemStatus,
  suspendUser,
  reactivateUser,
} from '../../backend/src/modules/admin/admin.service.js';

function assert(condition, message) {
  if (!condition) throw new Error(`ASSERT FAILED: ${message}`);
}

const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
const email = `p14-verify-${suffix}@example.invalid`;
const jobId = `p14-job-${suffix}`;

async function run() {
  const connection = await connectDatabase();
  assert(connection, 'database connection');

  const user = await User.create({
    googleId: `p14-google-${suffix}`,
    email,
    name: 'P1.4 Verify User',
    provider: 'google',
    role: 'registered',
    status: 'active',
    lastLoginAt: new Date(),
  });
  const publicId = publicIdFor(String(user._id));

  await ConversionJob.create({
    jobId,
    userId: user._id,
    originalFileName: 'p14-verify.xlsx',
    sourceFormat: 'xlsx',
    targetFormat: 'json',
    direction: 'excel-json',
    conversionMode: 'normal',
    fileSizeBytes: 1234,
    status: 'completed',
    processingDurationMs: 500,
    summary: {
      outputFileName: 'p14-verify.json',
      outputSizeBytes: 600,
      integrityScore: 100,
      counts: { fatal: 0, recoverable: 0, warnings: 0 },
    },
    verificationReport: {
      verified: true,
      supportedCoveragePct: 100,
      warnings: [],
      errors: [],
    },
  });

  const users = await listUsers({ query: email });
  assert(users.length === 1, 'user directory finds the new user');
  assert(users[0].publicId === publicId, 'public id matches derived id');
  assert(users[0].conversions.total >= 1, 'conversion aggregate is counted');
  assert(users[0].conversions.completed >= 1, 'completed aggregate is counted');

  const dashboard = await getDashboard();
  assert(dashboard.metrics.totalUsers >= 1, 'dashboard user metric');
  assert(dashboard.metrics.totalConversions >= 1, 'dashboard conversion metric');
  assert(dashboard.directionSplit.length === 4, 'direction split shape');
  assert(dashboard.weekly.length === 7, 'weekly series shape');

  const conversions = await listConversions({ query: jobId });
  assert(conversions.length === 1, 'conversion feed finds the job');
  assert(conversions[0].owner.email === email, 'job owner is attributed from DB');
  assert(conversions[0].directionLabel === 'Excel → JSON', 'direction label');

  const detail = await getConversionDetail(jobId);
  assert(detail && detail.id === jobId, 'conversion detail by id');
  assert(detail.verification?.verified === true, 'verification mapped');
  assert(detail.counts.fatal === 0, 'diagnostic counts mapped');

  const failures = await getFailureReport({});
  assert(Array.isArray(failures.jobs), 'failure report shape');
  assert(failures.stats && typeof failures.stats.totalFailed === 'number', 'failure stats');

  const system = await getSystemStatus();
  assert(system.storage && typeof system.storage.usedBytes === 'number', 'system storage snapshot');

  const suspended = await suspendUser(publicId, { reason: 'P1.4 verification' });
  assert(suspended.changed === true && suspended.user.status === 'suspended', 'suspend works');
  const reactivated = await reactivateUser(publicId, {});
  assert(reactivated.changed === true && reactivated.user.status === 'active', 'reactivate works');

  // Simulate a process restart: drop the connection and reconnect, then re-read.
  await disconnectDatabase();
  const reconnect = await connectDatabase();
  assert(reconnect, 'database reconnect');

  const afterRestart = await listUsers({ query: email });
  assert(afterRestart.length === 1, 'user survives reconnect');
  assert(afterRestart[0].conversions.total >= 1, 'conversion aggregate survives reconnect');

  const detailAfterRestart = await getConversionDetail(jobId);
  assert(detailAfterRestart && detailAfterRestart.status === 'completed', 'job detail survives reconnect');

  console.log(
    JSON.stringify(
      {
        ok: true,
        user: { email, publicId, conversions: afterRestart[0].conversions },
        dashboard: {
          totalUsers: dashboard.metrics.totalUsers,
          totalConversions: dashboard.metrics.totalConversions,
        },
        job: { jobId, owner: conversions[0].owner.email, status: conversions[0].status },
        restartSafe: true,
      },
      null,
      2
    )
  );
}

run()
  .catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    await disconnectDatabase();
  });
