import mongoose from 'mongoose';

export const SECURITY_LOG_RETENTION_SECONDS = 365 * 24 * 60 * 60;

const lockoutWindowSchema = new mongoose.Schema(
  {
    start: { type: Date, default: null },
    end: { type: Date, default: null },
  },
  { _id: false }
);

const securityLogSchema = new mongoose.Schema(
  {
    eventType: {
      type: String,
      required: true,
      index: true,
    },
    actor: {
      type: String,
      default: 'system',
    },
    actorEmail: {
      type: String,
      default: null,
      index: true,
    },
    sourceIp: {
      type: String,
      default: 'unknown',
    },
    failedCount: {
      type: Number,
      default: null,
    },
    lockoutWindow: {
      type: lockoutWindowSchema,
      default: null,
    },
    outcome: {
      type: String,
      default: null,
    },
    metadata: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },
    timestamp: {
      type: Date,
      default: Date.now,
    },
  },
  {
    timestamps: false,
    collection: 'securityLogs',
  }
);

// One-year retention (TRD §9.3.6). The TTL index also serves timestamp queries.
securityLogSchema.index({ timestamp: 1 }, { expireAfterSeconds: SECURITY_LOG_RETENTION_SECONDS });
securityLogSchema.index({ eventType: 1, timestamp: -1 });

export const SecurityLog =
  mongoose.models.SecurityLog || mongoose.model('SecurityLog', securityLogSchema);
