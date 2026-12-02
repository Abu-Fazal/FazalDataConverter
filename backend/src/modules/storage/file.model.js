import mongoose from 'mongoose';

const fileSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      index: true,
      default: null, // null for guest temporary files
    },
    conversionId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'ConversionJob',
      index: true,
      default: null,
    },
    role: {
      type: String,
      enum: ['original', 'output'],
      required: true,
    },
    r2Key: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    sizeBytes: {
      type: Number,
      required: true,
      min: 0,
    },
    mimeType: {
      type: String,
      default: 'application/octet-stream',
    },
    checksumSha256: {
      type: String,
      default: null,
    },
    status: {
      type: String,
      enum: ['pending', 'stored', 'delete_pending', 'deleted', 'failed'],
      default: 'pending',
      index: true,
    },
    deleteAttempts: {
      type: Number,
      default: 0,
      min: 0,
    },
    lastDeleteError: {
      type: String,
      default: null,
    },
    nextDeleteRetryAt: {
      type: Date,
      default: null,
    },
    deletedAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
    collection: 'files',
  }
);

fileSchema.index({ userId: 1, createdAt: -1 });
fileSchema.index({ createdAt: -1 });
fileSchema.index({ status: 1, nextDeleteRetryAt: 1 });

export const FileRecord = mongoose.models.FileRecord || mongoose.model('FileRecord', fileSchema);
