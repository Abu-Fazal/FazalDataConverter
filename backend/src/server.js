import app from './app.js';
import { config } from './core/config/backend.config.js';
import { logger } from './core/logger/logger.service.js';

const server = app.listen(config.port, () => {
  logger.info(`FazalDataConverter Server running on port ${config.port} in ${config.env} mode`);
});

// Graceful shutdown handling
process.on('SIGTERM', () => {
  logger.info('SIGTERM received. Shutting down gracefully...');
  server.close(() => {
    logger.info('Process terminated.');
  });
});

export default server;
