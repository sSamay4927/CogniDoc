import { Router } from 'express';
import authRoutes from './auth.js';
import batchesRoutes from './batches.js';
import { queryRoutes } from './query.routes.js';

const router = Router();

router.use('/auth', authRoutes);
router.use('/batches', batchesRoutes);
router.use('/query', queryRoutes);

export default router;
