import express from 'express';
import path from 'path';
import { z } from 'zod';
import { requireAuth } from '../../core/middleware/authorization.middleware.js';
import { denyAdminFileContent } from '../../core/middleware/authentication.middleware.js';
import { fileVault } from './storage.service.js';
import { sendStoredObject } from './download.service.js';

const router = express.Router();

/**
 * GET /api/files/download/:filename
 * Serves a stored object only when the signed-in owner has a vault record for
 * it. Guests, other users and administrators never receive file contents; the
 * response is a plain 404 so file existence is not disclosed (P6.1).
 */
router.get(
  '/download/:filename',
  requireAuth,
  denyAdminFileContent,
  async (req, res) => {
    const params = z.object({ filename: z.string().trim().min(1).max(255) }).safeParse(req.params);
    if (!params.success) {
      return res.status(404).json({
        error: 'FILE_NOT_FOUND',
        message: 'The requested file could not be found.',
      });
    }

    const safeFilename = path.basename(params.data.filename);

    const owned = fileVault
      .listForOwner(req.userId)
      .find((record) => path.basename(record.path) === safeFilename);

    if (!owned) {
      return res.status(404).json({
        error: 'FILE_NOT_FOUND',
        message: 'The requested file could not be found.',
      });
    }

    return sendStoredObject(res, owned.path, owned.fileName || safeFilename);
  },
);

export default router;
