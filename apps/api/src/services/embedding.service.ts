import { embed } from 'ai';
import { createGoogleGenerativeAI } from '@ai-sdk/google';
import { env } from '../env.js';

const google = createGoogleGenerativeAI({
  apiKey: env.GOOGLE_GENERATIVE_AI_API_KEY,
});

const EMBEDDING_MODEL = google.textEmbeddingModel('text-embedding-004');

/**
 * Generate a single embedding vector for a text string.
 */
export async function generateEmbedding(text: string): Promise<number[]> {
  const { embedding } = await embed({
    model: EMBEDDING_MODEL,
    value: text,
  });
  return embedding;
}
