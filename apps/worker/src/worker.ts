import { Worker } from 'bullmq';
import { DOCUMENT_QUEUE_NAME } from '@docintel/shared';
import { env } from './env.js';
import { processDocumentJob } from './processors/document.processor.js';

export const connection = {
  host: env.REDIS_HOST,
  port: parseInt(env.REDIS_PORT, 10),
};

export const startWorker = () => {
  const worker = new Worker(DOCUMENT_QUEUE_NAME, processDocumentJob, {
    connection,
    concurrency: parseInt(env.WORKER_CONCURRENCY, 10),
  });

  worker.on('completed', (job) => {
    console.log(`Job ${job.id} completed successfully`);
  });

  worker.on('failed', (job, err) => {
    console.log(`Job ${job?.id} failed with error:`, err);
  });

  return worker;
};
