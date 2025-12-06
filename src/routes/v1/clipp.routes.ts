import express, { type Router } from 'express';
import {
  getClippByCourtAndIdController,
  getClippByIdController,
  getClippsByBookingHourController,
  getStorageStatsController,
  manualCleanupController,
  uploadClippController,
} from '@/controllers/clipp.controller.js';

const router: Router = express.Router();

// Upload video
router.post('/upload', uploadClippController);

// Get clips by booking hour
router.get('/bookingHour/:bookingHourId', getClippsByBookingHourController);

// Get clip by court and id
router.get('/court/:courtId/clipp/:id', getClippByCourtAndIdController);

// Get clip by id
router.get('/clipp/:id', getClippByIdController);

// Get storage statistics
router.get('/stats/storage', getStorageStatsController);

// Manual cleanup trigger (useful for admin)
router.post('/cleanup', manualCleanupController);

export default router;
