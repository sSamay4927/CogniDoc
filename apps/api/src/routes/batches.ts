import { Router } from 'express';
import multer from 'multer';
import { authenticate } from '../middleware/auth.js';
import { createBatch, getBatchStatus, getDocumentExtraction } from '../controllers/batches.controller.js';

const upload = multer({ storage: multer.memoryStorage() }); // Read into buffer
const router = Router();

// Protect all batch routes
router.use(authenticate);

router.post('/', upload.array('files', 50), createBatch);
router.get('/:id', getBatchStatus);
router.get('/documents/:id', getDocumentExtraction);

export default router;
