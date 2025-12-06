import fs from 'node:fs';
import { BookingHour, Clipp } from '@/database/models/index.js';
import { NotFoundError } from '@/utils/base.error.js';

const MINIMUM_FILE_SIZE = 5 * 1024 * 1024; // 5 MB in bytes

class ClippService {
  async uploadClippFile(
    bookingHourId: number,
    file: Express.Multer.File,
  ): Promise<Clipp> {
    const bookingHour = await BookingHour.findByPk(bookingHourId);
    if (!bookingHour) {
      throw new NotFoundError('Booking hour not found');
    }

    // Check file size
    if (file.size < MINIMUM_FILE_SIZE) {
      // Delete the uploaded file if it's too small
      if (fs.existsSync(file.path)) {
        fs.unlinkSync(file.path);
      }
      throw new Error(
        `File size must be at least ${MINIMUM_FILE_SIZE / 1024 / 1024} MB. Current size: ${(file.size / 1024 / 1024).toFixed(2)} MB`,
      );
    }

    const filePath = file.path;
    const clipp = await Clipp.create({
      bookingHourId,
      name: file.originalname,
      filePath,
      fileSize: file.size,
    });

    return clipp;
  }

  async getClippsByBookingHour(bookingHourId: number): Promise<Clipp[]> {
    const clips = await Clipp.findAll({
      where: { bookingHourId },
      order: [['createdAt', 'DESC']],
    });
    return clips;
  }

  async getClippById(id: number): Promise<Clipp> {
    const clipp = await Clipp.findByPk(id);
    if (!clipp) {
      throw new NotFoundError('Clipp not found');
    }
    return clipp;
  }

  async getClippByCourtAndId(courtId: number, id: number): Promise<Clipp> {
    const clipp = await Clipp.findOne({
      where: {
        id,
        '$bookingHour.courtId$': courtId,
      },
      include: [
        {
          model: BookingHour,
          as: 'bookingHour',
          required: true,
        },
      ],
    });
    if (!clipp) {
      throw new NotFoundError(
        'Clipp not found for the specified Court ID and Clipp ID',
      );
    }
    return clipp;
  }

  /**
   * Delete clips older than specified days
   * @param daysToKeep Number of days to keep clips (default: 3)
   * @returns Number of clips deleted
   */
  async deleteOldClips(daysToKeep: number = 3): Promise<number> {
    const cutoffDate = new Date();
    cutoffDate.setDate(cutoffDate.getDate() - daysToKeep);

    // Find old clips
    const oldClips = await Clipp.findAll({
      include: [
        {
          model: BookingHour,
          as: 'bookingHour',
          required: true,
          where: {
            dateEnd: {
              [require('sequelize').Op.lt]: cutoffDate,
            },
          },
        },
      ],
    });

    let deletedCount = 0;

    // Delete physical files and database records
    for (const clip of oldClips) {
      try {
        // Delete physical file
        if (fs.existsSync(clip.filePath)) {
          fs.unlinkSync(clip.filePath);
        }

        // Delete database record
        await clip.destroy();
        deletedCount++;
      } catch (error) {
        throw new Error(
          `Failed to delete clip ID ${clip.id}: ${(error as Error).message}`,
        );
      }
    }

    return deletedCount;
  }

  /**
   * Get storage statistics
   */
  async getStorageStats(): Promise<{
    totalClips: number;
    totalSize: number;
    totalSizeMB: number;
    averageSize: number;
    averageSizeMB: number;
  }> {
    const clips = await Clipp.findAll();

    const totalSize = clips.reduce((sum, clip) => sum + clip.fileSize, 0);
    const totalClips = clips.length;
    const averageSize = totalClips > 0 ? totalSize / totalClips : 0;

    return {
      totalClips,
      totalSize,
      totalSizeMB: totalSize / 1024 / 1024,
      averageSize,
      averageSizeMB: averageSize / 1024 / 1024,
    };
  }
}

export default ClippService;
