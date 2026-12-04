import mongoose from 'mongoose';

const consentSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      index: true,
      default: null, // null for guest consent events
    },
    sessionId: {
      type: String,
      index: true,
      default: null, // temporary session reference for guests
    },
    consentVersion: {
      type: String,
      required: true,
      index: true,
    },
    acceptedAt: {
      type: Date,
      required: true,
      default: Date.now,
      index: true,
    },
    ipAddress: {
      type: String,
      default: null,
    },
    userAgent: {
      type: String,
      default: null,
    },
  },
  {
    timestamps: true,
    collection: 'consents',
  }
);

export const Consent = mongoose.models.Consent || mongoose.model('Consent', consentSchema);
