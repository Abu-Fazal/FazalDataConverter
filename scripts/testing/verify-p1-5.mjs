/**
 * P1.5 live verification (non-destructive).
 * Proves the 10-record cap and 1 GB quota gate against real MongoDB, with the
 * 11th save refused and a clear message. Every run uses fresh random keepsakes;
 * nothing is ever deleted.
 */
import { connectDatabase, disconnectDatabase } from '../../backend/src/core/database/database.connection.js';
import { User } from '../../backend/src/modules/auth/user.model.js';
import { ConversionJob } from '../../backend/src/modules/converter/conversion.model.js';
import { saveConversion, countRecorded } from '../../backend/src/modules/history/conversion.repository.js';
import { saveFileRecord } from '../../backend/src/modules/storage/file.repository.js';
import { DEFAULT_QUOTA_BYTES } from '../../backend/src/modules/storage/storage.service.js';
import {
  evaluateSaveCapacity,
  userUsage,
  CAPACITY_REASONS,
} from '../../backend/src/modules/history/capacity.service.js';
import { MAX_SAVED_RECORDS } from '../../backend/src/modules/history/history.constants.js';

function assert(condition, message) {
  if (!condition) throw new Error(`ASSERT FAILED: ${message}`);
}

const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
const recordEmail = `p15-record-${suffix}@example.invalid`;
const quotaEmail = `p15-quota-${suffix}@example.invalid`;

function jobFor(userId, index) {
  return {
    id: `p15-job-${suffix}-${index}`,
    userId: String(userId),
    originalFileName: `p15-${index}.xlsx`,
    sourceFormat: 'xlsx',
    targetFormat: 'json',
    fileSizeBytes: 1024,
    status: 'completed',
    request: { direction: 'excel-json', mode: 'normal' },
    result: {
      durationMs: 10,
      filename: `p15-${index}.json`,
      sizeBytes: 512,
      outputPath: `memory:p15-${suffix}-${index}`,
      verification: { verified: true, coveragePct: 100 },
      counts: { fatal: 0, recoverable: 0, warnings: 0 },
    },
  };
}

async function createUser(email, name) {
  return User.create({
    googleId: `p15-google-${email}`,
    email,
    name,
    provider: 'google',
    role: 'registered',
    status: 'active',
    lastLoginAt: new Date(),
  });
}

async function run() {
  const connection = await connectDatabase();
  assert(connection, 'database connection');

  const user = await createUser(recordEmail, 'P1.5 Record User');

  for (let index = 0; index < MAX_SAVED_RECORDS - 1; index += 1) {
    const saved = await saveConversion(jobFor(user._id, index));
    assert(saved, `record ${index + 1} saves below the cap`);
  }
  assert((await countRecorded(user._id)) === MAX_SAVED_RECORDS - 1, 'count tracks saved records');

  const tenth = await saveConversion(jobFor(user._id, MAX_SAVED_RECORDS - 1));
  assert(tenth, 'the 10th record still saves');
  const eleventh = await saveConversion(jobFor(user._id, MAX_SAVED_RECORDS));
  assert(eleventh === null, 'the 11th record is refused');

  const blocked = await evaluateSaveCapacity(user._id, 1024);
  assert(blocked.saved === false, 'capacity gate blocks at the cap');
  assert(blocked.reason === CAPACITY_REASONS.HISTORY_LIMIT, 'reason is HISTORY_LIMIT');
  assert(/delete an older history record/i.test(blocked.message), 'message tells the user to free a record');
  assert(blocked.usage.historyFull === true, 'usage reports the full history');

  const savedRows = await ConversionJob.countDocuments({ userId: user._id });
  assert(savedRows === MAX_SAVED_RECORDS, 'database holds exactly 10 records, nothing auto-deleted');

  const quotaUser = await createUser(quotaEmail, 'P1.5 Quota User');
  await saveFileRecord({
    userId: quotaUser._id,
    role: 'original',
    r2Key: `memory:p15-quota-${suffix}`,
    sizeBytes: DEFAULT_QUOTA_BYTES,
  });
  const storageBlocked = await evaluateSaveCapacity(quotaUser._id, 1);
  assert(storageBlocked.saved === false, 'quota gate blocks when storage is full');
  assert(storageBlocked.reason === CAPACITY_REASONS.STORAGE_QUOTA, 'reason is STORAGE_QUOTA');
  assert(/1 GB/.test(storageBlocked.message), 'message mentions the 1 GB quota');

  const usage = await userUsage(user._id);
  console.log(
    JSON.stringify(
      {
        ok: true,
        recordCap: {
          email: recordEmail,
          count: usage.historyCount,
          limit: usage.historyLimit,
          eleventhSave: 'refused',
          message: blocked.message,
        },
        storageQuota: {
          email: quotaEmail,
          reason: storageBlocked.reason,
          usedBytes: storageBlocked.usage.usedBytes,
          quotaBytes: storageBlocked.usage.quotaBytes,
        },
        autoDeleted: false,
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
