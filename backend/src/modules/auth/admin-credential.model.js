import mongoose from 'mongoose';

/**
 * Runtime admin credential override (PRD §3.5 recovery). When absent the
 * deployment env `ADMIN_PASSWORD_HASH` remains the credential; a completed
 * recovery stores a bcrypt hash here so the new password survives restarts
 * without redeploying.
 */
const adminCredentialSchema = new mongoose.Schema(
  {
    key: { type: String, required: true, unique: true, default: 'sole-admin' },
    passwordHash: { type: String, required: true },
    updatedAt: { type: Date, default: Date.now },
  },
  {
    timestamps: false,
    collection: 'adminCredentials',
  }
);

export const AdminCredential =
  mongoose.models.AdminCredential || mongoose.model('AdminCredential', adminCredentialSchema);
