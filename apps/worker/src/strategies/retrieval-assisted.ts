import { generateObject } from 'ai';
import { createGoogleGenerativeAI } from '@ai-sdk/google';
import { env } from '../env.js';
import { z } from 'zod';
import type { Chunk } from '../services/chunking.service.js';
import type { ParsedPage } from '../services/pdf.service.js';
import { createChunks } from '../services/chunking.service.js';
import { generateEmbedding, generateEmbeddings } from '../services/embedding.service.js';
import { getSchemaForType, getPromptForType, type ExtractionResult } from './full-context.js';

const google = createGoogleGenerativeAI({
  apiKey: env.GOOGLE_GENERATIVE_AI_API_KEY,
});

const model = google('models/gemini-1.5-flash');

/**
 * Calculates the Cosine Similarity between two N-dimensional float arrays.
 * 
 * Math: (A · B) / (||A|| * ||B||)
 * A value of 1.0 means the vectors are identical in direction (highly similar semantics).
 * A value of 0.0 means they are orthogonal (unrelated).
 * 
 * We compute this in-memory in Node.js rather than PostgreSQL because during the 
 * extraction phase, the document chunks haven't actually been committed to the 
 * database yet (that happens in Step 8 of the processor).
 */
function cosineSimilarity(a: number[], b: number[]): number {
  let dotProduct = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    dotProduct += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  return dotProduct / (Math.sqrt(normA) * Math.sqrt(normB));
}

/**
 * Scans an array of chunk embeddings and returns the indices of the `k` most 
 * semantically similar chunks compared to a target query embedding.
 */
function findTopK(
  chunkEmbeddings: number[][],
  queryEmbedding: number[],
  k: number
): number[] {
  const similarities = chunkEmbeddings.map((emb, idx) => ({
    idx,
    similarity: cosineSimilarity(emb, queryEmbedding),
  }));

  return similarities
    .sort((a, b) => b.similarity - a.similarity)
    .slice(0, k)
    .map(s => s.idx);
}

/**
 * Introspects a Zod schema at runtime to extract the human-readable `.describe()` 
 * properties of its fields. 
 * 
 * We use these descriptions as "Questions" to vectorize and query against the document.
 * E.g., if a Zod field is `z.string().describe("The total amount due")`, we generate
 * an embedding for the phrase "The total amount due" to find the relevant chunks.
 */
function extractFieldDescriptions(schema: z.ZodType<any>): string[] {
  const descriptions: string[] = [];

  if (schema instanceof z.ZodObject) {
    const shape = schema.shape;
    for (const [key, value] of Object.entries(shape)) {
      const zodValue = value as z.ZodTypeAny;
      // Fallback to the raw JSON key if no description was provided
      const desc = zodValue.description || key;
      descriptions.push(desc);
    }
  }

  // Fallback heuristic if the schema is primitive or malformed
  if (descriptions.length === 0) {
    descriptions.push(
      'document title and header information',
      'parties or people involved',
      'dates and time periods',
      'amounts, prices, and financial data',
      'terms, conditions, and obligations'
    );
  }

  return descriptions;
}

/**
 * Executes the "Retrieval-Assisted" (RAG) extraction strategy.
 * 
 * This strategy is triggered when a PDF is massive (e.g., a 500-page prospectus).
 * Feeding 500 pages directly into the LLM would blow up the token limit, cause extreme 
 * latency, and drastically increase API costs.
 * 
 * Workflow:
 * 1. Chunk the document in-memory.
 * 2. Vectorize every chunk.
 * 3. Look at the requested JSON schema (e.g., Invoice).
 * 4. For every field in the Invoice schema, find the top 3 chunks that mention it.
 * 5. Deduplicate and stitch those chunks together into a condensed "Mini-Document".
 * 6. Send ONLY the condensed mini-document to the LLM for extraction.
 * 
 * @param pages - The page-level text arrays parsed from the PDF
 * @param docType - Optional classification override
 * @returns The structured JSON payload matching the Zod schema, plus billing metrics
 */
export const executeRetrievalAssistedExtraction = async (
  pages: ParsedPage[],
  docType?: string
): Promise<ExtractionResult> => {
  const detectedType = docType || 'CONTRACT'; // Assume long documents are contracts by default
  const targetSchema = getSchemaForType(detectedType);
  const systemPrompt = getPromptForType(detectedType);

  // 1. In-Memory Chunking
  const chunks = createChunks(pages, { chunkSize: 500, overlap: 50 });

  if (chunks.length === 0) {
    throw new Error('No text chunks could be created from the document');
  }

  console.log(`[Retrieval] Created ${chunks.length} chunks, generating embeddings...`);

  // 2. In-Memory Vectorization
  const chunkTexts = chunks.map(c => c.text);
  const chunkEmbeddings = await generateEmbeddings(chunkTexts);

  // 3. Schema-Driven Retrieval
  const fieldDescriptions = extractFieldDescriptions(targetSchema);
  const allRelevantIndices = new Set<number>();

  for (const fieldDesc of fieldDescriptions) {
    // Convert the schema field description into a search vector
    const queryEmbedding = await generateEmbedding(fieldDesc);
    // Find the 3 chunks most likely to contain the answer to this field
    const topK = findTopK(chunkEmbeddings, queryEmbedding, 3);
    topK.forEach(idx => allRelevantIndices.add(idx));
  }

  // 4. Context Assembly
  // Sort the indices to maintain the original chronological reading order of the document.
  // This prevents the LLM from getting confused by out-of-order text.
  const sortedIndices = [...allRelevantIndices].sort((a, b) => a - b);
  const context = sortedIndices
    .map(idx => chunks[idx].text)
    .join('\n\n---\n\n');

  console.log(`[Retrieval] Using ${sortedIndices.length} relevant chunks out of ${chunks.length} total`);

  // 5. Final LLM Extraction
  // We pass the condensed `context` instead of the full document string.
  const { object, usage } = await generateObject({
    model,
    schema: targetSchema,
    system: systemPrompt,
    prompt: `Extract structured data from this ${detectedType} document.\n\nRelevant sections:\n\n${context}`
  });

  return {
    type: detectedType,
    data: object,
    usage: {
      inputTokens: usage?.promptTokens || 0,
      outputTokens: usage?.completionTokens || 0,
    },
  };
};
