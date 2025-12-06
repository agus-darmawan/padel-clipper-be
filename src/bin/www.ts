import { syncDatabase } from '@config/database.js';
import { env } from '@config/env.js';
import logger from '@config/logger.js';
import { findAvailablePort } from '@utils/port.js';
import createApp from '@/app.js';
import CleanupScheduler from '@/utils/cleanup.scheduler.js';

const startServer = async (): Promise<void> => {
  try {
    logger.info('🔄 Initializing database...');
    await syncDatabase();
    logger.info('✅ Database connected successfully');

    const app = createApp();

    const availablePort = await findAvailablePort(env.app.port);
    if (availablePort !== env.app.port) {
      logger.warn(`Port ${env.app.port} busy, using port ${availablePort}`);
    }

    const server = app.listen(availablePort, '0.0.0.0', () => {
      logger.info(`🚀 Server running on port ${availablePort}`);
      logger.info(`📊 Health: http://localhost:${availablePort}/api/v1/health`);
      logger.info(`🌍 Environment: ${env.app.env}`);
    });

    // Start cleanup scheduler
    // Run every 24 hours, keep clips from last 3 days
    const cleanupScheduler = new CleanupScheduler(24, 3);
    cleanupScheduler.start();

    const gracefulShutdown = (signal: string) => {
      logger.info(`Received ${signal}, shutting down...`);

      // Stop cleanup scheduler
      cleanupScheduler.stop();

      server.close(() => {
        logger.info('Server closed');
        process.exit(0);
      });

      // Force exit after 10 seconds
      setTimeout(() => {
        logger.error('Forced shutdown after timeout');
        process.exit(1);
      }, 10000);
    };

    process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
    process.on('SIGINT', () => gracefulShutdown('SIGINT'));
  } catch (error) {
    logger.error('Failed to start server:', error as Error);
    process.exit(1);
  }
};

startServer();
