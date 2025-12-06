import logger from '@config/logger.js';
import ClippService from '@/services/clipp.service.js';

class CleanupScheduler {
  private intervalId: NodeJS.Timeout | null = null;
  private readonly service: ClippService;
  private readonly intervalHours: number;
  private readonly daysToKeep: number;

  constructor(intervalHours: number = 24, daysToKeep: number = 3) {
    this.service = new ClippService();
    this.intervalHours = intervalHours;
    this.daysToKeep = daysToKeep;
  }

  /**
   * Start the cleanup scheduler
   */
  start(): void {
    if (this.intervalId) {
      logger.warn('Cleanup scheduler is already running');
      return;
    }

    logger.info(
      `🗑️  Starting cleanup scheduler: will run every ${this.intervalHours} hours, keeping clips from last ${this.daysToKeep} days`,
    );

    // Run immediately on start
    this.runCleanup();

    // Schedule periodic cleanup
    const intervalMs = this.intervalHours * 60 * 60 * 1000;
    this.intervalId = setInterval(() => {
      this.runCleanup();
    }, intervalMs);
  }

  /**
   * Stop the cleanup scheduler
   */
  stop(): void {
    if (this.intervalId) {
      clearInterval(this.intervalId);
      this.intervalId = null;
      logger.info('Cleanup scheduler stopped');
    }
  }

  /**
   * Run cleanup manually
   */
  private async runCleanup(): Promise<void> {
    try {
      logger.info('🧹 Running scheduled cleanup...');

      const deletedCount = await this.service.deleteOldClips(this.daysToKeep);

      if (deletedCount > 0) {
        logger.info(`✅ Cleanup completed: ${deletedCount} clips deleted`);

        // Log storage stats after cleanup
        const stats = await this.service.getStorageStats();
        logger.info(
          `📊 Storage stats: ${stats.totalClips} clips, ${stats.totalSizeMB.toFixed(2)} MB total`,
        );
      } else {
        logger.info('✅ Cleanup completed: no old clips to delete');
      }
    } catch (error) {
      logger.error('❌ Cleanup failed:', error as Error);
    }
  }

  /**
   * Manually trigger cleanup (useful for testing or manual cleanup)
   */
  async triggerManualCleanup(): Promise<number> {
    logger.info('🧹 Manual cleanup triggered...');
    const deletedCount = await this.service.deleteOldClips(this.daysToKeep);
    logger.info(`✅ Manual cleanup completed: ${deletedCount} clips deleted`);
    return deletedCount;
  }
}

export default CleanupScheduler;
