import mongoose from 'mongoose';

const adminLogSchema = new mongoose.Schema(
  {
    adminId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Admin',
      index: true,
      default: null, // null for system-initiated actions
    },
    adminEmail: {
      type: String,
      default: null,
    },
    actionType: {
      type: String,
      required: true,
      index: true,
    },
    resourceType: {
      type: String,
      default: null,
    },
    resourceId: {
      type: String,
      default: null,
    },
    sourceIp: {
      type: String,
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
    collection: 'adminLogs',
  }
);

adminLogSchema.index({ timestamp: -1 });
adminLogSchema.index({ actionType: 1, timestamp: -1 });

export const AdminLog = mongoose.models.AdminLog || mongoose.model('AdminLog', adminLogSchema);
