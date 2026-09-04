import { Request, Response } from 'express';
import { db, batches, documents, documentExtractions } from '@docintel/database';
import { storage } from '../services/storage.service.js';
import { documentQueue } from '../services/queue.service.js';
import { AuthRequest } from '../middleware/auth.js';
import { eq, and } from 'drizzle-orm';

export const createBatch = async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.user!.userId;
    const files = req.files as Express.Multer.File[];

    if (!files || files.length === 0) {
      return res.status(400).json({ success: false, error: 'No files uploaded' });
    }

    const batchName = req.body.name || `Batch ${new Date().toISOString()}`;
    const documentType = req.body.documentType || 'OTHER';

    // 1. Create batch with document count
    const [batch] = await db.insert(batches).values({
      userId,
      name: batchName,
      totalDocuments: files.length,
      status: 'QUEUED',
    }).returning({ id: batches.id });

    const createdDocs = [];

    // 2. Process each file
    for (const file of files) {
      // Save file
      const s3Key = await storage.saveFile(file.buffer, file.originalname);

      // Create document record
      const [doc] = await db.insert(documents).values({
        batchId: batch.id,
        userId,
        filename: file.originalname,
        s3Key,
        mimeType: file.mimetype,
        sizeBytes: file.size,
        documentType: documentType,
        status: 'QUEUED'
      }).returning();

      createdDocs.push(doc);

      // Enqueue job to BullMQ using documentId as the jobId for idempotency
      await documentQueue.add('process-document', {
        documentId: doc.id,
        batchId: batch.id,
        userId: userId,
        s3Key,
        filename: doc.filename,
        mimeType: doc.mimeType || 'application/pdf'
      }, { jobId: doc.id });
    }

    res.status(202).json({
      success: true,
      batchId: batch.id,
      status: 'QUEUED',
      totalDocuments: files.length,
      documents: createdDocs
    });
  } catch (err) {
    console.error('Upload Error:', err);
    res.status(500).json({ success: false, error: 'Failed to process batch upload' });
  }
};

export const getBatchStatus = async (req: AuthRequest, res: Response) => {
  try {
    const batchId = req.params.id;
    const userId = req.user!.userId;

    const [batch] = await db.select().from(batches).where(
      and(eq(batches.id, batchId), eq(batches.userId, userId))
    ).limit(1);

    if (!batch) {
      return res.status(404).json({ success: false, error: 'Batch not found' });
    }

    const docs = await db.select().from(documents).where(eq(documents.batchId, batchId));

    // Compute live counts from documents
    const statusCounts = {
      queued: docs.filter(d => d.status === 'QUEUED').length,
      processing: docs.filter(d => d.status === 'PROCESSING' || d.status === 'RETRYING').length,
      completed: docs.filter(d => d.status === 'COMPLETED').length,
      failed: docs.filter(d => d.status === 'FAILED').length,
    };

    res.json({
      success: true,
      batch: {
        ...batch,
        ...statusCounts,
      },
      documents: docs
    });
  } catch (err) {
    res.status(500).json({ success: false, error: 'Internal server error' });
  }
};

export const getDocumentExtraction = async (req: AuthRequest, res: Response) => {
  try {
    const documentId = req.params.id;
    const userId = req.user!.userId;

    // Verify ownership
    const [doc] = await db.select().from(documents).where(
      and(eq(documents.id, documentId), eq(documents.userId, userId))
    ).limit(1);

    if (!doc) {
      return res.status(404).json({ success: false, error: 'Document not found' });
    }

    const [extraction] = await db.select().from(documentExtractions).where(eq(documentExtractions.documentId, documentId)).limit(1);

    res.json({
      success: true,
      document: doc,
      extraction: extraction ? {
        data: extraction.structuredData,
        modelName: extraction.modelName,
        inputTokens: extraction.inputTokens,
        outputTokens: extraction.outputTokens,
        processingTimeMs: extraction.processingTimeMs,
        schemaVersion: extraction.schemaVersion,
      } : null
    });
  } catch (err) {
    res.status(500).json({ success: false, error: 'Internal server error' });
  }
};
