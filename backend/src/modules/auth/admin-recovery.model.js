import mongoose from 'mongoose';

const adminRecoveryTokenSchema = new mongoose.Schema(
  {
    tokenHash: { type: String, required: true, unique: true },
    email: { type: String, required: true },
    sourceIp: { type: String, default: null },
    expiresAt: { type: Date, required: true },
    consumedAt: { type: Date, default: null },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
    collection: 'adminRecoveryTokens',
  }
);

adminRecoveryTokenSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const AdminRecoveryToken =
  mongoose.models.AdminRecoveryToken || mongoose.model('AdminRecoveryToken', adminRecoveryTokenSchema);
