import { startWorker } from './worker.js';

console.log('👷 Starting BullMQ Worker...');
const worker = startWorker();

process.on('SIGTERM', async () => {
  console.log('Shutting down worker gracefully...');
  await worker.close();
  process.exit(0);
});
