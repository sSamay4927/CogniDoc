import { sql } from 'drizzle-orm';
import { documentChunks, documents } from '../schema.js';

/**
 * Executes a raw vector similarity search using PostgreSQL `pgvector`.
 * 
 * This relies on the `<=>` operator which computes the Cosine Distance between
 * two vectors. Cosine Similarity is derived by subtracting the distance from 1 
 * (Similarity = 1 - Distance).
 * 
 * @param db - The Drizzle ORM instance
 * @param queryEmbedding - The 768-dimensional float array from the embedding model
 * @param userId - Security parameter: STRICTLY isolates the search to the user's own documents
 * @param options - Configuration for recall size and precision filtering
 * @returns An array of chunks sorted by semantic similarity
 */
export async function searchSimilarChunks(
  db: any,
  queryEmbedding: number[],
  userId: string,
  options: { limit?: number; minSimilarity?: number } = {}
) {
  // Defaults balance high recall with latency. 
  const { limit = 10, minSimilarity = 0.3 } = options;
  
  // Format the array into pgvector's required string syntax: '[v1, v2, ...]'
  const embeddingStr = `[${queryEmbedding.join(",")}]`;

  const results = await db
    .select({
      chunkId: documentChunks.id,
      documentId: documentChunks.documentId,
      pageNumber: documentChunks.pageNumber,
      chunkIndex: documentChunks.chunkIndex,
      content: documentChunks.content,
      heading: documentChunks.heading,
      fileName: documents.filename,
      // Calculate Cosine Similarity: 1 - Cosine Distance
      similarity: sql<number>`1 - (${documentChunks.embedding} <=> ${embeddingStr}::vector)`,
    })
    .from(documentChunks)
    // CRITICAL: Inner join to the documents table to enforce tenant/user isolation.
    // Without this, users could search across all documents in the system.
    .innerJoin(documents, sql`${documentChunks.documentId} = ${documents.id}`)
    .where(sql`
      ${documents.userId} = ${userId}
      AND ${documentChunks.embedding} IS NOT NULL
      AND (1 - (${documentChunks.embedding} <=> ${embeddingStr}::vector)) >= ${minSimilarity}
    `)
    // Order by Cosine Distance ascending (smallest distance = highest similarity)
    .orderBy(sql`${documentChunks.embedding} <=> ${embeddingStr}::vector`)
    .limit(limit);

  return results;
}
