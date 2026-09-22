import { createChunks } from './chunking.service.js';
import { generateEmbeddings } from './embedding.service.js';
import { documentChunks, documentFullText } from '@docintel/database';
import { eq } from 'drizzle-orm';
import type { ParsedDocument } from './pdf.service.js';

/**
 * The core indexing pipeline for document ingestion.
 * 
 * This function handles the transition of a document from raw parsed text into 
 * a searchable, chunked, and vectorized format inside PostgreSQL.
 * 
 * CRITICAL IDEMPOTENCY:
 * This function is designed to be completely idempotent. If a worker crashes 
 * midway through indexing a document, or if a user triggers a manual re-index, 
 * calling this function again is perfectly safe. It will automatically clean up 
 * old records before inserting new ones.
 * 
 * @param documentId - UUID of the target document
 * @param parsed - The parsed text and page data extracted from the PDF
 * @param db - The Drizzle ORM instance
 * @returns Metadata about the resulting index (e.g., chunk count)
 */
export async function chunkAndEmbed(
  documentId: string,
  parsed: ParsedDocument,
  db: any
): Promise<{ chunkCount: number }> {
  
  // 1. Full-Text Storage
  // We store the raw string of the document separately from the documents table 
  // to avoid ballooning the main table's size. We use a manual upsert pattern here
  // because Drizzle's `onConflictDoUpdate` has varying support across drivers.
  const existingFullText = await db.select()
    .from(documentFullText)
    .where(eq(documentFullText.documentId, documentId))
    .limit(1);

  if (existingFullText.length > 0) {
    await db.update(documentFullText)
      .set({ fullText: parsed.text })
      .where(eq(documentFullText.documentId, documentId));
  } else {
    await db.insert(documentFullText).values({
      documentId,
      fullText: parsed.text,
    });
  }

  // 2. Semantic Chunking
  // Break the monolithic string into semantically meaningful blocks of ~500 tokens
  // with a 10% overlap to prevent losing context across chunk boundaries.
  const chunks = createChunks(parsed.pages, {
    chunkSize: 500,
    overlap: 50,
  });

  if (chunks.length === 0) {
    console.log(`[Indexing] No chunks created for document ${documentId}`);
    return { chunkCount: 0 };
  }

  // 3. Vectorization (Embeddings)
  // Call the LLM to generate 768-dimensional mathematical representations of each chunk.
  const texts = chunks.map(c => c.text);
  console.log(`[Indexing] Generating embeddings for ${texts.length} chunks...`);
  const embeddings = await generateEmbeddings(texts);

  // 4. Idempotency Cleanup
  // Purge any existing chunks for this document. If this is a retry of a failed job,
  // this prevents duplicate chunks from polluting the vector index.
  await db.delete(documentChunks)
    .where(eq(documentChunks.documentId, documentId));

  // 5. Database Insertion
  // Merge the text chunks with their newly generated embeddings and insert them into 
  // the database. We batch the inserts (50 at a time) to prevent exceeding PostgreSQL's
  // maximum parameter limit (typically 65535 placeholders) for huge documents.
  const chunkRecords = chunks.map((chunk, i) => ({
    documentId,
    pageNumber: chunk.pageNumber || null,
    chunkIndex: chunk.chunkIndex,
    content: chunk.text,
    embedding: embeddings[i],
  }));

  const INSERT_BATCH = 50;
  for (let i = 0; i < chunkRecords.length; i += INSERT_BATCH) {
    const batch = chunkRecords.slice(i, i + INSERT_BATCH);
    await db.insert(documentChunks).values(batch);
  }

  console.log(`[Indexing] Stored ${chunkRecords.length} chunks with embeddings for document ${documentId}`);
  return { chunkCount: chunkRecords.length };
}
