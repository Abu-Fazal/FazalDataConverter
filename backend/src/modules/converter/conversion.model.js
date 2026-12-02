import mongoose from 'mongoose';

const conversionJobSchema = new mongoose.Schema(
  {
    jobId: {
      type: String,
      unique: true,
      sparse: true,
      index: true,
      trim: true,
    },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      index: true,
      default: null, // null for guest jobs
    },
    originalFileName: {
      type: String,
      required: true,
      trim: true,
    },
    sourceFormat: {
      type: String,
      enum: ['xlsx', 'xls', 'xlsm', 'json', 'js', 'bson'],
      required: true,
    },
    targetFormat: {
      type: String,
      enum: ['json', 'xlsx', 'bson'],
      required: true,
    },
    direction: {
      type: String,
      enum: ['excel-json', 'json-excel', 'excel-bson', 'js-extract'],
      default: null,
      index: true,
    },
    conversionMode: {
      type: String,
      enum: ['normal', 'workbook'],
      default: 'normal',
    },
    fileSizeBytes: {
      type: Number,
      required: true,
      max: 52428800, // Strictly 50 MB
    },
    status: {
      type: String,
      enum: ['pending', 'processing', 'completed', 'failed', 'cancelled'],
      default: 'pending',
      index: true,
    },
    r2OriginalKey: {
      type: String,
      default: null,
    },
    r2ConvertedKey: {
      type: String,
      default: null,
    },
    processingDurationMs: {
      type: Number,
      default: 0,
    },
    verificationReport: {
      verified: { type: Boolean, default: false },
      supportedCoveragePct: { type: Number, default: 0 },
      warnings: [{ type: String }],
      errors: [{ type: String }],
    },
    // Result metadata kept denormalised so history survives a process restart
    // without replaying the in-memory job manager.
    summary: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },
    errorMessage: {
      type: String,
      default: null,
    },
    retryOf: {
      type: String,
      default: null,
    },
    originalDeletedAt: {
      type: Date,
      default: null,
    },
    outputDeletedAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
    collection: 'conversions',
  }
);

conversionJobSchema.index({ userId: 1, createdAt: -1 });
conversionJobSchema.index({ userId: 1, status: 1, createdAt: -1 });
conversionJobSchema.index({ createdAt: -1 });

export const ConversionJob =
  mongoose.models.ConversionJob || mongoose.model('ConversionJob', conversionJobSchema);
