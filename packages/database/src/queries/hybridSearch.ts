import { sql } from 'drizzle-orm';
import { searchSimilarChunks } from './vectorSearch.js';

/**
 * Executes a Hybrid Search by combining dense vector similarity with sparse keyword matching.
 * 
 * This function solves the fundamental problem of standard vector searches: while vector math
 * is great at understanding semantic meaning (e.g., matching "money" to "currency"), it is 
 * notoriously bad at exact-keyword matching (e.g., finding a specific serial number or name).
 * 
 * The algorithm uses Reciprocal Rank Fusion (RRF) to merge the results of:
 * 1. An HNSW-indexed pgvector cosine distance search.
 * 2. A PostgreSQL Full Text Search (FTS) using `tsvector` and `tsquery`.
 * 
 * @param db - The Drizzle ORM instance
 * @param queryEmbedding - The Gemini generated embedding array for the user's natural language query
 * @param queryText - The raw text of the user's query
 * @param userId - Security boundary to ensure users only query their own documents
 * @param limit - Maximum number of fused chunks to return to the RAG context
 * @returns An array of document chunks sorted by their fused RRF score
 */
export async function hybridSearch(
  db: any,
  queryEmbedding: number[],
  queryText: string,
  userId: string,
  limit: number = 10
) {
  // 1. Semantic Vector Search
  // We pull a slightly larger candidate pool (top 20) with a low similarity threshold
  // to ensure maximum recall. The HNSW index makes this extremely fast.
  const vectorResults = await searchSimilarChunks(db, queryEmbedding, userId, {
    limit: 20,
    minSimilarity: 0.2, 
  });

  // 2. Lexical Keyword Search
  // PostgreSQL FTS converts the text into lexemes (`to_tsvector`) and matches it against
  // the parsed query (`plainto_tsquery`). `ts_rank` calculates how relevant the chunk is.
  const keywordResults = await db.execute(sql`
    SELECT
      dc.id as chunk_id,
      dc.document_id,
      dc.page_number,
      dc.chunk_index,
      dc.content,
      dc.heading,
      d.file_name,
      ts_rank(to_tsvector('english', dc.content),
              plainto_tsquery('english', ${queryText})) as keyword_score
    FROM document_chunks dc
    JOIN documents d ON dc.document_id = d.id
    WHERE d.user_id = ${userId}
      AND to_tsvector('english', dc.content) @@ plainto_tsquery('english', ${queryText})
    ORDER BY keyword_score DESC
    LIMIT 20
  `);

  // 3. Reciprocal Rank Fusion (RRF)
  // RRF is a state-of-the-art technique for merging ranked lists without needing to
  // normalize the underlying raw scores (which are mathematically incompatible between 
  // cosine distance and tf-idf/BM25).
  // 
  // Formula: RRF_Score = 1 / (k + rank)
  // `k` is a smoothing constant, typically 60, which prevents heavily penalizing 
  // items that appear in only one of the two lists.
  const k = 60;
  const scoreMap = new Map<string, { score: number; data: any }>();

  // Process Vector Rankings
  vectorResults.forEach((r: any, rank: number) => {
    const id = r.chunkId;
    const existing = scoreMap.get(id) || { score: 0, data: r };
    existing.score += 1 / (k + rank + 1); // +1 because ranks are 0-indexed
    scoreMap.set(id, existing);
  });

  // Process Keyword Rankings
  const kwRows = keywordResults.rows || keywordResults;
  if (Array.isArray(kwRows)) {
    kwRows.forEach((r: any, rank: number) => {
      const id = r.chunk_id;
      const existing = scoreMap.get(id) || {
        score: 0,
        data: {
          chunkId: r.chunk_id,
          documentId: r.document_id,
          pageNumber: r.page_number,
          chunkIndex: r.chunk_index,
          content: r.content,
          heading: r.heading,
          fileName: r.file_name,
        },
      };
      existing.score += 1 / (k + rank + 1);
      scoreMap.set(id, existing);
    });
  }

  // 4. Final Aggregation
  // Convert the RRF map back to an array, sort by the fused score descending,
  // and truncate to the requested limit.
  return [...scoreMap.entries()]
    .sort((a, b) => b[1].score - a[1].score)
    .slice(0, limit)
    .map(([_id, { data, score }]) => ({ ...data, rrfScore: score }));
}
