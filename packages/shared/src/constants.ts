/** 
 * Embedding dimensions for Gemini text-embedding-004.
 * This MUST match the vector size defined in the pgvector column within the database schema.
 * 768 is the standard output dimension for Google's latest embedding models.
 */
export const EMBEDDING_DIMENSIONS = 768;

/** 
 * The token threshold determining when to switch extraction strategies.
 * If a document's token count exceeds this limit, the system falls back 
 * from the 'FULL_CONTEXT' strategy to the 'RETRIEVAL_ASSISTED' (RAG) strategy 
 * to prevent overwhelming the LLM's context window and to optimize costs.
 */
export const MAX_FULL_CONTEXT_TOKENS = 30000;

/** 
 * The target size of each text chunk during the document chunking process.
 * 500 tokens provides a good balance between retaining enough semantic context 
 * for accurate vector similarity matching while remaining granular enough to avoid 
 * pulling irrelevant data into the RAG context window.
 */
export const CHUNK_SIZE_TOKENS = 500;

/** 
 * The number of overlapping tokens between consecutive chunks.
 * Overlap prevents sentences or critical context from being cut in half, ensuring 
 * that the embedding model can understand the semantic meaning at the boundary 
 * of two chunks.
 */
export const CHUNK_OVERLAP_TOKENS = 50;

/** 
 * The maximum number of texts to send to the Gemini embedding API in a single request.
 * This is hard-coded to adhere to Google's API rate limits and batching constraints.
 */
export const EMBEDDING_BATCH_SIZE = 100;

/** 
 * The canonical list of supported document classification types.
 * These drive the extraction schemas (e.g. Zod schemas) that are dynamically loaded 
 * by the worker during the extraction phase.
 */
export const DOCUMENT_TYPES = ['INVOICE', 'CONTRACT', 'RECEIPT', 'OTHER'] as const;
export type DocumentType = typeof DOCUMENT_TYPES[number];

/** 
 * The lifecycle states of an individual document undergoing processing.
 * - QUEUED: Awaiting pickup by a worker.
 * - PROCESSING: Currently being chunked, embedded, and extracted.
 * - COMPLETED: Successfully finished the pipeline.
 * - FAILED: Hit an unrecoverable error (e.g. corrupt PDF, API failure limit).
 * - RETRYING: Encountered a transient error and is re-queued with exponential backoff.
 */
export const DOCUMENT_STATUSES = ['QUEUED', 'PROCESSING', 'COMPLETED', 'FAILED', 'RETRYING'] as const;
export type DocumentStatus = typeof DOCUMENT_STATUSES[number];

/** 
 * The aggregated lifecycle states of a batch of uploaded documents.
 * Batch status is computed dynamically based on the status of its child documents.
 * 'PARTIALLY_COMPLETED' indicates that at least one document failed while others succeeded.
 */
export const BATCH_STATUSES = ['QUEUED', 'PROCESSING', 'COMPLETED', 'PARTIALLY_COMPLETED', 'FAILED'] as const;
export type BatchStatus = typeof BATCH_STATUSES[number];

/** 
 * The strategies used to extract JSON data from the document text.
 * - FULL_CONTEXT: Passes the entire document string directly to the LLM. Best for small documents.
 * - RETRIEVAL_ASSISTED: Uses vector similarity to fetch relevant chunks for each required schema field. Best for massive documents.
 */
export const EXTRACTION_STRATEGIES = ['FULL_CONTEXT', 'RETRIEVAL_ASSISTED'] as const;
export type ExtractionStrategy = typeof EXTRACTION_STRATEGIES[number];
