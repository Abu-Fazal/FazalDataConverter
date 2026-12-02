import mongoose from 'mongoose';
import { adminStore } from '../../modules/admin/adminStore.js';
import { findById } from '../../modules/auth/user.repository.js';

/**
 * Revokes access for suspended or deleted registered accounts on their next
 * request, even if an older session cookie is still presented (PRD §8.2).
 * The `users` collection is authoritative when connected; the in-memory registry
 * is only a fallback for offline dev/tests.
 */
export async function enforceAccountStatus(req, res, next) {
  if (req.userRole !== 'registered') return next();

  let status = null;
  let suspendedReason = null;

  if (mongoose.connection.readyState === 1 && mongoose.isValidObjectId(req.userId)) {
    try {
      const user = await findById(req.userId).lean();
      status = user?.status || null;
      suspendedReason = user?.suspendedReason || null;
    } catch {
      status = null;
    }
  } else {
    const account = adminStore.findByInternalId(req.userId);
    status = account?.status || null;
    suspendedReason = account?.suspendedReason || null;
  }

  if (!status || status === 'active') return next();

  req.session?.destroy(() => {});
  res.clearCookie('fdc.sid');

  return res.status(403).json({
    error: status === 'deleted' ? 'ACCOUNT_DELETED' : 'ACCOUNT_SUSPENDED',
    message:
      status === 'deleted'
        ? 'This account has been permanently removed.'
        : suspendedReason || 'This account has been suspended by the administrator.',
    accountStatus: status,
  });
}
