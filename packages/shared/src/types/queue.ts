/** 
 * The unique identifier for the BullMQ Redis queue.
 * Both the Producer (API) and the Consumer (Worker) bind to this queue name 
 * to exchange messages safely across process boundaries.
 */
export const DOCUMENT_QUEUE_NAME = 'document-processing-queue';

/** 
 * The strictly-typed payload that is pushed onto the Redis queue.
 * This contains all the necessary pointers (IDs and S3 Keys) for the worker 
 * to fetch the raw file from storage and associate the extraction results 
 * with the correct database records.
 */
export interface DocumentJobPayload {
  documentId: string;
  batchId: string;
  userId: string;
  s3Key: string;
  filename: string;
  mimeType: string;
}

/** 
 * Default resilience and cleanup settings for BullMQ background jobs.
 * 
 * - attempts & backoff: Instructs the worker to retry failed jobs automatically,
 *   using an exponential curve (3s, 6s, 12s, 24s, 48s) to prevent overwhelming
 *   third-party APIs (like the Gemini LLM) during rate-limit outages.
 * 
 * - removeOnComplete: Aggressively prunes successfully finished jobs from Redis memory
 *   to prevent memory leaks, keeping a rolling window of the last 24h or 1000 jobs.
 * 
 * - removeOnFail: Set to false to ensure failed jobs persist indefinitely in Redis. 
 *   This acts as a built-in Dead Letter Queue (DLQ), allowing developers to manually 
 *   inspect, debug, and retry jobs that consistently fail.
 */
export const DEFAULT_JOB_OPTIONS = {
  attempts: 5,
  backoff: {
    type: 'exponential' as const,
    delay: 3000,
  },
  removeOnComplete: {
    age: 24 * 3600,
    count: 1000,
  },
  removeOnFail: false,
};
