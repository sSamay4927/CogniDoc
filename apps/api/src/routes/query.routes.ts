import { Router } from 'express';
import { authenticate } from '../middleware/auth.js';
import { handleQuery } from '../controllers/query.controller.js';

const router = Router();

// All query routes require authentication
router.post('/', authenticate, handleQuery);

export { router as queryRoutes };
