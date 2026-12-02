import app from './app.js';
import { assertBootEnvironment, config } from './core/config/backend.config.js';
import { connectDatabase, disconnectDatabase, getDatabaseReadyState } from './core/database/database.connection.js';
import {
  startDeletionRetryWorker,
  stopDeletionRetryWorker,
} from './modules/storage/deletion.service.js';
import { logger } from './core/logger/logger.service.js';

assertBootEnvironment();
if (!config.isProduction) {
  for (const issue of config.issues) {
    logger.warn(`Environment configuration: ${issue.key}: ${issue.message}`);
  }
}

await connectDatabase();
logger.info('Database ready state', { readyState: getDatabaseReadyState() });
startDeletionRetryWorker();

const server = app.listen(config.port, () => {
  logger.info(`FazalDataConverter Server running on port ${config.port} in ${config.env} mode`);
});

// Graceful shutdown handling
process.on('SIGTERM', () => {
  logger.info('SIGTERM received. Shutting down gracefully...');
  stopDeletionRetryWorker();
  server.close(async () => {
    await disconnectDatabase();
    logger.info('Process terminated.');
  });
});

export default server;
