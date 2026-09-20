import { embed, embedMany } from 'ai';
import { createGoogleGenerativeAI } from '@ai-sdk/google';
import { env } from '../env.js';
import { EMBEDDING_BATCH_SIZE } from '@docintel/shared';

/**
 * Initialize the Google Generative AI provider using the Vercel AI SDK.
 * This abstracts away the raw REST API calls to the Gemini endpoints.
 */
const google = createGoogleGenerativeAI({
  apiKey: env.GOOGLE_GENERATIVE_AI_API_KEY,
});

/**
 * Configure the exact model used for vector generation.
 * `text-embedding-004` is heavily optimized for RAG and semantic retrieval.
 */
const EMBEDDING_MODEL = google.textEmbeddingModel('text-embedding-004');

/**
 * Generates a semantic vector (embedding) for a single piece of text.
 * 
 * This is typically used by the `queryRouter` when a user asks a question, 
 * to convert their natural language string into a vector that can be compared 
 * against the database chunks.
 * 
 * @param text - The raw string to embed
 * @returns A 768-dimensional float array
 */
export async function generateEmbedding(text: string): Promise<number[]> {
  const { embedding } = await embed({
    model: EMBEDDING_MODEL,
    value: text,
  });
  return embedding;
}

/**
 * Efficiently generates embeddings for an array of texts in bulk.
 * 
 * This is used heavily by the Worker during document ingestion. 
 * Since large PDFs can generate thousands of chunks, sending them all in one 
 * massive request will trigger 429 Too Many Requests or payload size errors from Google.
 * 
 * To prevent this, the function automatically chunks the input array into subsets 
 * of `EMBEDDING_BATCH_SIZE` (e.g., 100), awaits each batch sequentially, and 
 * flattens the result back into a single array matching the original order.
 * 
 * @param texts - An array of document chunk strings
 * @returns An array of 768-dimensional float arrays corresponding 1:1 with the input texts
 */
export async function generateEmbeddings(texts: string[]): Promise<number[][]> {
  const allEmbeddings: number[][] = [];

  // Iterate over the array in jumps of EMBEDDING_BATCH_SIZE
  for (let i = 0; i < texts.length; i += EMBEDDING_BATCH_SIZE) {
    const batch = texts.slice(i, i + EMBEDDING_BATCH_SIZE);
    
    // Call the Vercel AI SDK bulk embedder
    const { embeddings } = await embedMany({
      model: EMBEDDING_MODEL,
      values: batch,
    });
    
    allEmbeddings.push(...embeddings);
  }

  return allEmbeddings;
}
