import {
  pgTable, text, timestamp, uuid, jsonb, integer, bigint,
  index, varchar, pgEnum, real
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";

/**
 * Custom Drizzle ORM Type for PostgreSQL `pgvector`.
 * 
 * Drizzle does not natively support pgvector in all its drivers yet. This custom type 
 * bridge tells Drizzle how to serialize number arrays from JavaScript into the 
 * exact string format required by pgvector (`[1.2, 0.5, ...]`), and how to parse 
 * them back when reading from the database.
 */
import { customType } from "drizzle-orm/pg-core";

export const vector = customType<{ data: number[]; driverData: string; config: { dimensions: number } }>({
  dataType(config) {
    // Defines the actual PostgreSQL column type (e.g., vector(768))
    return `vector(${config?.dimensions || 768})`;
  },
  toDriver(value: number[]): string {
    return `[${value.join(",")}]`;
  },
  fromDriver(value: string): number[] {
    if (typeof value === "string") {
      return JSON.parse(value.replace("(", "[").replace(")", "]"));
    }
    return value as unknown as number[];
  },
});

// ──────────────────────────── Enums ────────────────────────────

/**
 * Tracks the progression of a single document through the pipeline.
 */
export const documentStatusEnum = pgEnum('document_status', [
  'QUEUED',
  'PROCESSING',
  'COMPLETED',
  'FAILED',
  'RETRYING',
]);

export const batchStatusEnum = pgEnum('batch_status', [
  'QUEUED',
  'PROCESSING',
  'COMPLETED',
  'PARTIALLY_COMPLETED',
  'FAILED',
]);

export const extractionStrategyEnum = pgEnum('extraction_strategy', [
  'FULL_CONTEXT',
  'RETRIEVAL_ASSISTED'
]);

export const documentTypeEnum = pgEnum('document_type', [
  'INVOICE',
  'CONTRACT',
  'RECEIPT',
  'OTHER',
]);

// ──────────────────────────── Tables ────────────────────────────

/**
 * The core `users` table handling authentication.
 */
export const users = pgTable('users', {
  id: uuid('id').primaryKey().defaultRandom(),
  name: varchar('name', { length: 255 }),
  email: varchar('email', { length: 255 }).notNull().unique(),
  passwordHash: text('password_hash').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

/**
 * Represents a logical group of uploaded documents. 
 * Allows users to track the overall progress of multiple files uploaded simultaneously.
 */
export const batches = pgTable('batches', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id').references(() => users.id).notNull(),
  name: text('name'),
  totalDocuments: integer('total_documents').default(0).notNull(),
  completedDocuments: integer('completed_documents').default(0).notNull(),
  failedDocuments: integer('failed_documents').default(0).notNull(),
  status: batchStatusEnum('status').default('QUEUED').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  completedAt: timestamp('completed_at'),
});

/**
 * The central entity representing a single uploaded file.
 * Tracks metadata, token counts, processing strategies, and status.
 */
export const documents = pgTable('documents', {
  id: uuid('id').primaryKey().defaultRandom(),
  batchId: uuid('batch_id').references(() => batches.id).notNull(),
  userId: uuid('user_id').references(() => users.id).notNull(),
  filename: varchar('file_name', { length: 512 }).notNull(),
  s3Key: varchar('storage_key', { length: 1024 }).notNull(),
  status: documentStatusEnum('status').default('QUEUED').notNull(),
  mimeType: varchar('mime_type', { length: 128 }),
  sizeBytes: bigint('file_size_bytes', { mode: 'number' }),
  pageCount: integer('page_count'),
  estimatedTokens: integer('token_count'),
  documentType: documentTypeEnum('document_type').default('OTHER'),
  extractionStrategy: extractionStrategyEnum('extraction_strategy'),
  errorMessage: text('error_message'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  completedAt: timestamp('completed_at'),
});

/**
 * Stores the final structured JSON output extracted by the LLM.
 * This table is queried heavily by the frontend for the document view.
 */
export const documentExtractions = pgTable('document_extractions', {
  id: uuid('id').primaryKey().defaultRandom(),
  documentId: uuid('document_id').references(() => documents.id).notNull().unique(),
  schemaVersion: varchar('schema_version', { length: 32 }).default('1.0').notNull(),
  structuredData: jsonb('data_json').notNull(),
  modelName: varchar('model_name', { length: 128 }),
  inputTokens: integer('input_tokens'),
  outputTokens: integer('output_tokens'),
  processingTimeMs: integer('processing_time_ms'),
  extractedAt: timestamp('created_at').defaultNow().notNull(),
});

/**
 * Stores the raw parsed text from the document (e.g., extracted via pdf-parse).
 * Kept separate from the `documents` table to prevent massive payloads 
 * during standard metadata queries.
 */
export const documentFullText = pgTable('document_full_text', {
  id: uuid('id').primaryKey().defaultRandom(),
  documentId: uuid('document_id').references(() => documents.id).notNull().unique(),
  fullText: text('full_text').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

/**
 * Stores the semantic vector chunks used for RAG (Retrieval-Augmented Generation).
 * An HNSW (Hierarchical Navigable Small World) index is applied to the embedding
 * column to enable ultra-fast cosine similarity searches.
 */
export const documentChunks = pgTable('document_chunks', {
  id: uuid('id').primaryKey().defaultRandom(),
  documentId: uuid('document_id').references(() => documents.id).notNull(),
  pageNumber: integer('page_number'),
  chunkIndex: integer('chunk_index').notNull(),
  content: text('content').notNull(),
  heading: varchar('heading', { length: 512 }),
  embedding: vector('embedding', { dimensions: 768 }),
  createdAt: timestamp('created_at').defaultNow().notNull(),
}, (table) => {
  return {
    embeddingIdx: index('chunk_embedding_idx')
      .using('hnsw', sql`${table.embedding} vector_cosine_ops`),
    documentIdx: index('chunk_document_idx').on(table.documentId),
  };
});
