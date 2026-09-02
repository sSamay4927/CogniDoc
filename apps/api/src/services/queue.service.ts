import { Queue } from 'bullmq';
import { DOCUMENT_QUEUE_NAME, DocumentJobPayload, DEFAULT_JOB_OPTIONS } from '@docintel/shared';
import { env } from '../env.js';

export const connection = {
  host: env.REDIS_HOST,
  port: parseInt(env.REDIS_PORT, 10),
};

export const documentQueue = new Queue<DocumentJobPayload>(DOCUMENT_QUEUE_NAME, {
  connection,
  defaultJobOptions: DEFAULT_JOB_OPTIONS,
});
