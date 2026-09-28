import { Job, UnrecoverableError } from 'bullmq';
import { DocumentJobPayload } from '@docintel/shared';
import { db, documents, documentExtractions, batches } from '@docintel/database';
import { eq, sql } from 'drizzle-orm';
import { parsePdf } from '../services/pdf.service.js';
import { estimateTokens } from '../services/token.service.js';
import { executeFullContextExtraction } from '../strategies/full-context.js';
import { executeRetrievalAssistedExtraction } from '../strategies/retrieval-assisted.js';
import { chunkAndEmbed } from '../services/indexing.service.js';
import path from 'path';
import { env } from '../env.js';

/**
 * The master orchestration function for the BullMQ Worker.
 * 
 * This function defines the lifecycle of a document once it is picked up from the Redis queue.
 * It is structured as a 9-step pipeline with explicit BullMQ progress updates, ensuring the 
 * frontend can display a smooth, real-time loading bar to the user via polling.
 * 
 * @param job - The BullMQ job object containing the Redis payload and metadata
 * @returns An object containing processing statistics (strategy used, tokens, etc)
 */
export const processDocumentJob = async (job: Job<DocumentJobPayload>) => {
  const { documentId, batchId, userId, s3Key, filename, mimeType } = job.data;
  const startTime = Date.now();

  await job.updateProgress(5);

  try {
    // ── Step 1: State Initialization ──
    // Transition the document from QUEUED to PROCESSING in Postgres so the UI 
    // knows the worker has officially acquired the lock on this file.
    await db.update(documents)
      .set({ status: 'PROCESSING' })
      .where(eq(documents.id, documentId));

    console.log(`[Worker] Started processing document ${filename} (${documentId})`);

    // ── Step 2: Storage Resolution ──
    // Map the S3 object key to the local filesystem path. (In a production environment
    // using AWS S3, this would involve a stream download rather than a local resolve).
    const filePath = path.resolve(process.cwd(), '../../uploads', s3Key);
    await job.updateProgress(10);

    // ── Step 3: Dual-Pass Parsing ──
    // Extract the raw text and page-level chunks. If the PDF is completely blank
    // or consists solely of un-OCRed images, throw an UnrecoverableError so BullMQ 
    // doesn't waste resources retrying it indefinitely.
    const parsed = await parsePdf(filePath);
    if (!parsed.text.trim()) {
      throw new UnrecoverableError('PDF contains no extractable text');
    }
    await job.updateProgress(20);

    // ── Step 4: Intelligent Strategy Routing ──
    // We estimate the token count of the document. If it fits within the configured
    // MAX_FULL_CONTEXT_TOKENS (e.g. 30k), we use 'FULL_CONTEXT' routing to send the 
    // whole string to the LLM. If it's a massive document (e.g. 500 pages), we route
    // to 'RETRIEVAL_ASSISTED' which uses vector similarity to extract data piecemeal.
    const tokenCount = estimateTokens(parsed.text);
    const maxTokens = parseInt(env.MAX_FULL_CONTEXT_TOKENS, 10);
    const strategy: 'FULL_CONTEXT' | 'RETRIEVAL_ASSISTED' =
      tokenCount <= maxTokens ? 'FULL_CONTEXT' : 'RETRIEVAL_ASSISTED';

    await db.update(documents)
      .set({
        pageCount: parsed.pageCount,
        estimatedTokens: tokenCount,
        extractionStrategy: strategy,
      })
      .where(eq(documents.id, documentId));
    await job.updateProgress(30);

    console.log(`[Worker] Document ${filename}: ${tokenCount} tokens, strategy: ${strategy}`);

    // ── Step 5: AI Extraction Execution ──
    // Hand off to the specific extraction module based on the selected routing strategy.
    let extractionResult;

    if (strategy === 'FULL_CONTEXT') {
      extractionResult = await executeFullContextExtraction(parsed.text);
    } else {
      extractionResult = await executeRetrievalAssistedExtraction(parsed.pages);
    }
    await job.updateProgress(60);

    // ── Step 6: Classification Update ──
    // The LLM determined what kind of document this is (e.g. INVOICE). We update
    // the document record so the frontend UI can display the correct badge.
    const detectedType = extractionResult.type as 'INVOICE' | 'CONTRACT' | 'RECEIPT' | 'OTHER';
    await db.update(documents)
      .set({ documentType: detectedType })
      .where(eq(documents.id, documentId));

    // ── Step 7: Idempotent Storage of LLM Output ──
    // We use a select/update/insert pattern to ensure that if a job is retried, 
    // we don't accidentally insert duplicate extraction records into the database.
    const processingTimeMs = Date.now() - startTime;
    const existingExtraction = await db.select()
      .from(documentExtractions)
      .where(eq(documentExtractions.documentId, documentId))
      .limit(1);

    if (existingExtraction.length > 0) {
      await db.update(documentExtractions)
        .set({
          structuredData: extractionResult.data,
          modelName: 'gemini-1.5-flash',
          inputTokens: extractionResult.usage.inputTokens,
          outputTokens: extractionResult.usage.outputTokens,
          processingTimeMs,
        })
        .where(eq(documentExtractions.documentId, documentId));
    } else {
      await db.insert(documentExtractions).values({
        documentId,
        structuredData: extractionResult.data,
        modelName: 'gemini-1.5-flash',
        inputTokens: extractionResult.usage.inputTokens,
        outputTokens: extractionResult.usage.outputTokens,
        processingTimeMs,
      });
    }
    await job.updateProgress(70);

    // ── Step 8: RAG Vectorization Pipeline ──
    // Delegate chunking, embedding generation, and pgvector storage to the indexing service.
    const { chunkCount } = await chunkAndEmbed(documentId, parsed, db);
    await job.updateProgress(95);

    console.log(`[Worker] Indexed ${chunkCount} chunks with embeddings for ${filename}`);

    // ── Step 9: Finalization & Aggregation ──
    // Mark the document as completed, increment the success counter on the parent Batch, 
    // and recalculate the Batch's overall progress status.
    await db.update(documents)
      .set({ status: 'COMPLETED', completedAt: new Date() })
      .where(eq(documents.id, documentId));

    await db.update(batches)
      .set({
        completedDocuments: sql`${batches.completedDocuments} + 1`,
      })
      .where(eq(batches.id, batchId));

    await updateBatchStatus(batchId);

    await job.updateProgress(100);
    console.log(`[Worker] Successfully processed document ${filename} using ${strategy} strategy (${processingTimeMs}ms)`);

    return { documentId, strategy, tokenCount, chunkCount };

  } catch (error: any) {
    console.error(`[Worker] Failed processing document ${filename}:`, error);

    // Distinguish between permanent failures (like bad PDFs) and transient ones (API timeouts)
    const isPermanent = error instanceof UnrecoverableError;

    await db.update(documents)
      .set({
        status: isPermanent ? 'FAILED' : 'RETRYING',
        errorMessage: error.message || 'Unknown error',
      })
      .where(eq(documents.id, documentId));

    // If permanent, immediately fail the document at the batch level.
    // If transient, the document remains "RETRYING" and doesn't increment the failure counter yet.
    if (isPermanent) {
      await db.update(batches)
        .set({
          failedDocuments: sql`${batches.failedDocuments} + 1`,
        })
        .where(eq(batches.id, batchId));

      await updateBatchStatus(batchId);
    }

    // Re-throw so BullMQ can catch it, apply exponential backoff, or move it to the DLQ.
    throw error; 
  }
};

/**
 * Recalculates and updates the state of a Batch based on its child documents.
 * 
 * The worker calls this after every document success/failure to update the parent
 * `batches` table, allowing the UI to show accurate progress bars without needing
 * to do expensive COUNT(*) queries across the entire documents table.
 */
async function updateBatchStatus(batchId: string) {
  const [batch] = await db.select().from(batches).where(eq(batches.id, batchId)).limit(1);
  if (!batch) return;

  const total = batch.totalDocuments;
  const done = batch.completedDocuments + batch.failedDocuments;

  if (total > 0 && done >= total) {
    const status = batch.failedDocuments > 0 ? 'PARTIALLY_COMPLETED' : 'COMPLETED';
    await db.update(batches)
      .set({ status, completedAt: new Date() })
      .where(eq(batches.id, batchId));
  } else if (done > 0) {
    await db.update(batches)
      .set({ status: 'PROCESSING' })
      .where(eq(batches.id, batchId));
  }
}
