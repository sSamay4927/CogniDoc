# Adaptive Document Intelligence SaaS — Development Plan

> **Document Ingestion → Structured Extraction → Database + Semantic Index → SQL/RAG Intelligent Querying**

This plan breaks the full platform into **7 sequential phases**, each producing a working, testable increment. Every phase lists its exact deliverables, file-by-file implementation details, specific commands, configuration, schemas, and verification criteria.

---

## Table of Contents

- [Phase 0 — Project Scaffolding & Infrastructure](#phase-0--project-scaffolding--infrastructure)
- [Phase 1 — Database Schema & ORM Layer](#phase-1--database-schema--orm-layer)
- [Phase 2 — File Upload, Storage & Batch Management API](#phase-2--file-upload-storage--batch-management-api)
- [Phase 3 — Queue Infrastructure & Worker Skeleton](#phase-3--queue-infrastructure--worker-skeleton)
- [Phase 4 — PDF Processing & Adaptive Extraction Engine](#phase-4--pdf-processing--adaptive-extraction-engine)
- [Phase 5 — Embedding, Indexing & RAG Pipeline](#phase-5--embedding-indexing--rag-pipeline)
- [Phase 6 — Intelligent Query Router & Answer Engine](#phase-6--intelligent-query-router--answer-engine)
- [Phase 7 — React Frontend & End-to-End Integration](#phase-7--react-frontend--end-to-end-integration)
- [Post-Launch — Hardening & Production Readiness](#post-launch--hardening--production-readiness)

---

## Phase 0 — Project Scaffolding & Infrastructure

**Goal:** Establish the monorepo structure, install all dependencies, configure infrastructure services (PostgreSQL + pgvector, Redis), and set up shared configuration so every subsequent phase builds on a stable foundation.

### 0.1 — Monorepo Structure

Use **npm workspaces** (or pnpm workspaces) to share code between the API, worker, and frontend without duplicating schemas or types.

```text
PROJECT-5/
├── package.json                 # Root workspace config
├── tsconfig.base.json           # Shared TypeScript config
├── .env.example                 # Environment variable template
├── .gitignore
│
├── packages/
│   ├── shared/                  # Shared types, constants, Zod schemas
│   │   ├── package.json
│   │   ├── tsconfig.json
│   │   └── src/
│   │       ├── schemas/         # Zod extraction schemas (Invoice, Contract, Receipt)
│   │       ├── types/           # Shared TypeScript interfaces
│   │       └── constants.ts     # Shared constants (statuses, strategies, thresholds)
│   │
│   └── database/                # Drizzle ORM schema + migrations
│       ├── package.json
│       ├── tsconfig.json
│       ├── drizzle.config.ts
│       ├── drizzle/             # Generated migration SQL files
│       └── src/
│           ├── schema.ts        # All Drizzle table definitions
│           ├── client.ts        # Database connection factory
│           └── index.ts         # Barrel export
│
├── apps/
│   ├── api/                     # Express.js API server
│   │   ├── package.json
│   │   ├── tsconfig.json
│   │   └── src/
│   │       ├── index.ts         # Entry point
│   │       ├── config.ts        # Env validation with Zod
│   │       ├── middleware/       # Auth, error handling, rate limiting
│   │       ├── routes/          # Route definitions
│   │       ├── controllers/     # Request handlers
│   │       └── services/        # Business logic
│   │
│   ├── worker/                  # BullMQ worker processes
│   │   ├── package.json
│   │   ├── tsconfig.json
│   │   └── src/
│   │       ├── index.ts         # Worker entry point
│   │       ├── processors/      # Job processors
│   │       ├── strategies/      # Extraction strategies
│   │       └── services/        # PDF parsing, LLM, embedding services
│   │
│   └── web/                     # React frontend (Vite)
│       ├── package.json
│       ├── vite.config.ts
│       └── src/
│           ├── main.tsx
│           ├── App.tsx
│           ├── pages/
│           ├── components/
│           ├── hooks/
│           ├── services/        # API client
│           └── styles/
│
└── uploads/                     # Local file storage (dev only)
```

### 0.2 — Root `package.json`

```json
{
  "name": "document-intelligence-saas",
  "private": true,
  "workspaces": [
    "packages/*",
    "apps/*"
  ],
  "scripts": {
    "dev:api": "npm run dev --workspace=apps/api",
    "dev:worker": "npm run dev --workspace=apps/worker",
    "dev:web": "npm run dev --workspace=apps/web",
    "db:generate": "npm run generate --workspace=packages/database",
    "db:migrate": "npm run migrate --workspace=packages/database",
    "db:studio": "npm run studio --workspace=packages/database"
  }
}
```

### 0.3 — Environment Variables (`.env.example`)

```env
# Database
DATABASE_URL=postgresql://postgres:postgres@localhost:5432/docintel

# Redis
REDIS_HOST=localhost
REDIS_PORT=6379

# AI
GOOGLE_GENERATIVE_AI_API_KEY=your-gemini-api-key

# JWT
JWT_SECRET=your-jwt-secret
JWT_EXPIRES_IN=15m
JWT_REFRESH_EXPIRES_IN=7d

# Storage
STORAGE_TYPE=local                     # local | s3
LOCAL_UPLOAD_DIR=./uploads
S3_ENDPOINT=http://localhost:9000
S3_BUCKET=documents
S3_ACCESS_KEY=minioadmin
S3_SECRET_KEY=minioadmin

# Worker
WORKER_CONCURRENCY=5
MAX_FULL_CONTEXT_TOKENS=30000         # Adaptive extraction threshold

# Server
PORT=3001
FRONTEND_URL=http://localhost:5173
```

### 0.4 — Infrastructure Setup

#### PostgreSQL with pgvector

```bash
# Option A: Docker
docker run -d \
  --name docintel-postgres \
  -e POSTGRES_DB=docintel \
  -e POSTGRES_USER=postgres \
  -e POSTGRES_PASSWORD=postgres \
  -p 5432:5432 \
  pgvector/pgvector:pg16

# Option B: Existing PostgreSQL — enable extension manually
psql -U postgres -d docintel -c "CREATE EXTENSION IF NOT EXISTS vector;"
```

#### Redis

```bash
# Docker
docker run -d \
  --name docintel-redis \
  -p 6379:6379 \
  redis:7-alpine
```

> [!TIP]
> A `docker-compose.yml` combining PostgreSQL (pgvector) and Redis is strongly recommended for one-command local setup.

#### Docker Compose (recommended)

```yaml
# docker-compose.yml
version: "3.9"
services:
  postgres:
    image: pgvector/pgvector:pg16
    environment:
      POSTGRES_DB: docintel
      POSTGRES_USER: postgres
      POSTGRES_PASSWORD: postgres
    ports:
      - "5432:5432"
    volumes:
      - pgdata:/var/lib/postgresql/data

  redis:
    image: redis:7-alpine
    ports:
      - "6379:6379"

volumes:
  pgdata:
```

### 0.5 — Shared TypeScript Config (`tsconfig.base.json`)

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "NodeNext",
    "moduleResolution": "NodeNext",
    "strict": true,
    "esModuleInterop": true,
    "skipLibCheck": true,
    "forceConsistentCasingInFileNames": true,
    "resolveJsonModule": true,
    "declaration": true,
    "declarationMap": true,
    "sourceMap": true,
    "outDir": "./dist",
    "rootDir": "./src"
  }
}
```

### 0.6 — Core Dependencies by Workspace

| Workspace | Key Dependencies |
|:---|:---|
| `packages/database` | `drizzle-orm`, `postgres`, `drizzle-kit` |
| `packages/shared` | `zod` |
| `apps/api` | `express`, `cors`, `helmet`, `multer`, `bullmq`, `ioredis`, `jsonwebtoken`, `bcrypt`, `@bull-board/api`, `@bull-board/express`, `zod` |
| `apps/worker` | `bullmq`, `ioredis`, `pdf-parse`, `ai`, `@ai-sdk/google`, `zod`, `js-tiktoken` |
| `apps/web` | `react`, `react-dom`, `react-router-dom`, `axios` (or `ky`) |

### 0.7 — Verification Criteria

- [ ] `npm install` from root succeeds with no errors
- [ ] `docker-compose up -d` starts PostgreSQL and Redis
- [ ] Can connect to PostgreSQL via `psql` and run `SELECT 1`
- [ ] Can connect to Redis via `redis-cli ping` → `PONG`
- [ ] TypeScript compilation passes across all workspaces

---

## Phase 1 — Database Schema & ORM Layer

**Goal:** Define every table the system needs in Drizzle ORM, generate migrations, run them against PostgreSQL, and verify the schema is correct. This phase produces zero application logic — only the data model.

### 1.1 — Enable pgvector Extension

Create a custom migration:

```bash
cd packages/database
npx drizzle-kit generate --custom
```

In the generated SQL file:

```sql
CREATE EXTENSION IF NOT EXISTS vector;
```

Then run:

```bash
npx drizzle-kit migrate
```

### 1.2 — Drizzle Schema (`packages/database/src/schema.ts`)

```typescript
import {
  pgTable, uuid, text, varchar, integer, bigint,
  timestamp, jsonb, pgEnum, serial, real, index
} from "drizzle-orm/pg-core";
import { vector } from "drizzle-orm/pg-core";

// ──────────────────────────── Enums ────────────────────────────

export const documentStatusEnum = pgEnum("document_status", [
  "QUEUED",
  "PROCESSING",
  "COMPLETED",
  "FAILED",
  "RETRYING",
]);

export const batchStatusEnum = pgEnum("batch_status", [
  "QUEUED",
  "PROCESSING",
  "COMPLETED",
  "PARTIALLY_COMPLETED",
  "FAILED",
]);

export const extractionStrategyEnum = pgEnum("extraction_strategy", [
  "FULL_CONTEXT",
  "RETRIEVAL_ASSISTED",
]);

export const documentTypeEnum = pgEnum("document_type", [
  "INVOICE",
  "CONTRACT",
  "RECEIPT",
  "OTHER",
]);

// ──────────────────────────── Tables ────────────────────────────

export const users = pgTable("users", {
  id: uuid("id").defaultRandom().primaryKey(),
  name: varchar("name", { length: 255 }).notNull(),
  email: varchar("email", { length: 255 }).notNull().unique(),
  passwordHash: text("password_hash").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const batches = pgTable("batches", {
  id: uuid("id").defaultRandom().primaryKey(),
  userId: uuid("user_id").references(() => users.id).notNull(),
  totalDocuments: integer("total_documents").default(0).notNull(),
  completedDocuments: integer("completed_documents").default(0).notNull(),
  failedDocuments: integer("failed_documents").default(0).notNull(),
  status: batchStatusEnum("status").default("QUEUED").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  completedAt: timestamp("completed_at"),
});

export const documents = pgTable("documents", {
  id: uuid("id").defaultRandom().primaryKey(),
  batchId: uuid("batch_id").references(() => batches.id).notNull(),
  userId: uuid("user_id").references(() => users.id).notNull(),
  fileName: varchar("file_name", { length: 512 }).notNull(),
  storageKey: varchar("storage_key", { length: 1024 }).notNull(),
  mimeType: varchar("mime_type", { length: 128 }),
  fileSizeBytes: bigint("file_size_bytes", { mode: "number" }),
  pageCount: integer("page_count"),
  tokenCount: integer("token_count"),
  documentType: documentTypeEnum("document_type").default("OTHER"),
  extractionStrategy: extractionStrategyEnum("extraction_strategy"),
  status: documentStatusEnum("status").default("QUEUED").notNull(),
  errorMessage: text("error_message"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  completedAt: timestamp("completed_at"),
});

export const documentExtractions = pgTable("document_extractions", {
  id: uuid("id").defaultRandom().primaryKey(),
  documentId: uuid("document_id").references(() => documents.id).notNull().unique(),
  schemaVersion: varchar("schema_version", { length: 32 }).default("1.0").notNull(),
  dataJson: jsonb("data_json").notNull(),
  modelName: varchar("model_name", { length: 128 }),
  inputTokens: integer("input_tokens"),
  outputTokens: integer("output_tokens"),
  processingTimeMs: integer("processing_time_ms"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const documentChunks = pgTable("document_chunks", {
  id: uuid("id").defaultRandom().primaryKey(),
  documentId: uuid("document_id").references(() => documents.id).notNull(),
  pageNumber: integer("page_number"),
  chunkIndex: integer("chunk_index").notNull(),
  content: text("content").notNull(),
  heading: varchar("heading", { length: 512 }),
  embedding: vector("embedding", { dimensions: 768 }),
  createdAt: timestamp("created_at").defaultNow().notNull(),
}, (table) => [
  index("chunk_embedding_idx")
    .using("hnsw", table.embedding.op("vector_cosine_ops")),
  index("chunk_document_idx").on(table.documentId),
]);

export const documentFullText = pgTable("document_full_text", {
  id: uuid("id").defaultRandom().primaryKey(),
  documentId: uuid("document_id").references(() => documents.id).notNull().unique(),
  fullText: text("full_text").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});
```

### 1.3 — Database Client (`packages/database/src/client.ts`)

```typescript
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema.js";

export function createDb(connectionString: string) {
  const client = postgres(connectionString);
  return drizzle(client, { schema });
}

export type Database = ReturnType<typeof createDb>;
```

### 1.4 — Drizzle Config (`packages/database/drizzle.config.ts`)

```typescript
import { defineConfig } from "drizzle-kit";

export default defineConfig({
  schema: "./src/schema.ts",
  out: "./drizzle",
  dialect: "postgresql",
  dbCredentials: {
    url: process.env.DATABASE_URL!,
  },
});
```

### 1.5 — Generate & Run Migrations

```bash
cd packages/database
npx drizzle-kit generate    # Creates SQL migration files
npx drizzle-kit migrate     # Applies to PostgreSQL
npx drizzle-kit studio      # Opens visual database browser (optional)
```

### 1.6 — Entity Relationship Diagram

```mermaid
erDiagram
    users ||--o{ batches : "creates"
    users ||--o{ documents : "owns"
    batches ||--o{ documents : "contains"
    documents ||--o| documentExtractions : "has extraction"
    documents ||--o{ documentChunks : "has chunks"
    documents ||--o| documentFullText : "has full text"

    users {
        uuid id PK
        varchar name
        varchar email UK
        text password_hash
        timestamp created_at
    }

    batches {
        uuid id PK
        uuid user_id FK
        int total_documents
        int completed_documents
        int failed_documents
        enum status
        timestamp created_at
        timestamp completed_at
    }

    documents {
        uuid id PK
        uuid batch_id FK
        uuid user_id FK
        varchar file_name
        varchar storage_key
        int page_count
        int token_count
        enum document_type
        enum extraction_strategy
        enum status
        text error_message
        timestamp created_at
        timestamp completed_at
    }

    documentExtractions {
        uuid id PK
        uuid document_id FK_UK
        varchar schema_version
        jsonb data_json
        varchar model_name
        int input_tokens
        int output_tokens
        int processing_time_ms
    }

    documentChunks {
        uuid id PK
        uuid document_id FK
        int page_number
        int chunk_index
        text content
        varchar heading
        vector embedding
    }

    documentFullText {
        uuid id PK
        uuid document_id FK_UK
        text full_text
    }
```

### 1.7 — Verification Criteria

- [ ] All tables created in PostgreSQL (verify with `\dt` in psql)
- [ ] pgvector extension enabled (`SELECT * FROM pg_extension WHERE extname = 'vector'`)
- [ ] HNSW index created on `document_chunks.embedding`
- [ ] Drizzle Studio shows correct schema visually
- [ ] `unique` constraint on `document_extractions.document_id` enforces idempotency

---

## Phase 2 — File Upload, Storage & Batch Management API

**Goal:** Build the Express.js API server that handles user authentication, file uploads, batch creation, and status endpoints. This phase gets files stored and metadata recorded — but does **not** process any documents.

### 2.1 — Express Server Entry Point (`apps/api/src/index.ts`)

```typescript
import express from "express";
import cors from "cors";
import helmet from "helmet";
import { config } from "./config.js";
import { errorHandler } from "./middleware/errorHandler.js";
import { authRoutes } from "./routes/auth.routes.js";
import { batchRoutes } from "./routes/batch.routes.js";
import { documentRoutes } from "./routes/document.routes.js";
import { queryRoutes } from "./routes/query.routes.js";
import { setupBullBoard } from "./bullboard.js";

const app = express();

// ── Middleware ──
app.use(helmet());
app.use(cors({ origin: config.FRONTEND_URL, credentials: true }));
app.use(express.json({ limit: "1mb" }));

// ── Routes ──
app.use("/api/auth", authRoutes);
app.use("/api/batches", batchRoutes);
app.use("/api/documents", documentRoutes);
app.use("/api/query", queryRoutes);

// ── Bull Board (admin queue monitoring) ──
setupBullBoard(app);

// ── Error Handler ──
app.use(errorHandler);

app.listen(config.PORT, () => {
  console.log(`API server running on port ${config.PORT}`);
  console.log(`Bull Board: http://localhost:${config.PORT}/admin/queues`);
});
```

### 2.2 — Environment Validation (`apps/api/src/config.ts`)

Use Zod to validate all environment variables at startup, so the server **fails fast** if configuration is missing:

```typescript
import { z } from "zod";
import "dotenv/config";

const envSchema = z.object({
  DATABASE_URL: z.string().url(),
  REDIS_HOST: z.string().default("localhost"),
  REDIS_PORT: z.coerce.number().default(6379),
  JWT_SECRET: z.string().min(32),
  JWT_EXPIRES_IN: z.string().default("15m"),
  STORAGE_TYPE: z.enum(["local", "s3"]).default("local"),
  LOCAL_UPLOAD_DIR: z.string().default("./uploads"),
  PORT: z.coerce.number().default(3001),
  FRONTEND_URL: z.string().default("http://localhost:5173"),
  GOOGLE_GENERATIVE_AI_API_KEY: z.string(),
});

export const config = envSchema.parse(process.env);
```

### 2.3 — Authentication

#### Registration & Login Flow

```text
POST /api/auth/register
  Body: { name, email, password }
  → Hash password with bcrypt (12 rounds)
  → Insert user into PostgreSQL
  → Return JWT access token + set refresh token in HttpOnly cookie

POST /api/auth/login
  Body: { email, password }
  → Look up user by email
  → Compare bcrypt hash
  → Return JWT access token + set refresh token in HttpOnly cookie

POST /api/auth/refresh
  → Read refresh token from HttpOnly cookie
  → Verify & rotate
  → Return new access token
```

#### Auth Middleware

```typescript
// apps/api/src/middleware/auth.ts
import jwt from "jsonwebtoken";
import { config } from "../config.js";

export function authenticate(req, res, next) {
  const token = req.headers.authorization?.split(" ")[1];
  if (!token) return res.status(401).json({ error: "No token provided" });

  try {
    const payload = jwt.verify(token, config.JWT_SECRET);
    req.user = payload;               // { userId, email }
    next();
  } catch {
    return res.status(401).json({ error: "Invalid token" });
  }
}
```

### 2.4 — File Storage Service

Build an abstraction that supports **local disk** now and **S3** later:

```typescript
// apps/api/src/services/storage.service.ts
export interface StorageService {
  save(file: Express.Multer.File, key: string): Promise<string>;
  getStream(key: string): Promise<NodeJS.ReadableStream>;
  delete(key: string): Promise<void>;
}
```

**Local implementation** stores files under `./uploads/{userId}/{batchId}/{filename}`.

**S3 implementation** uses `@aws-sdk/client-s3` with a configurable endpoint (for MinIO/S2/Garage in dev, real S3 in production).

### 2.5 — Batch Upload Endpoint

This is the critical endpoint where the user uploads N PDF files and gets back a batch ID immediately.

```text
POST /api/batches
  Headers: Authorization: Bearer <token>
  Body: multipart/form-data
    files[]: PDF files (1-100)
    documentType: "INVOICE" | "CONTRACT" | "RECEIPT" | "OTHER"

Response: 202 Accepted
{
  "batchId": "batch_abc123",
  "status": "QUEUED",
  "totalDocuments": 50
}
```

**What the endpoint does internally:**

```text
1. Authenticate user (JWT middleware)
2. Validate files (must be PDF, max size, max count)
3. Create batch record in PostgreSQL (status = QUEUED)
4. For each file:
   a. Store PDF via StorageService → get storageKey
   b. Create document record in PostgreSQL (status = QUEUED)
   c. Enqueue BullMQ job { documentId, batchId }
5. Return 202 with batchId
```

> [!IMPORTANT]
> The API does **NOT** process documents. It stores files and creates queue jobs. This is the fundamental architectural boundary.

### 2.6 — Status & Retrieval Endpoints

```text
GET  /api/batches                    # List user's batches
GET  /api/batches/:id                # Batch detail + document summary counts
GET  /api/batches/:id/documents      # Paginated document list within batch
GET  /api/documents/:id              # Single document detail
GET  /api/documents/:id/extraction   # Structured extraction result (JSON)
GET  /api/documents/:id/download     # Download original PDF
```

#### Batch Status Response

```json
{
  "id": "batch_abc123",
  "status": "PROCESSING",
  "totalDocuments": 50,
  "completedDocuments": 42,
  "failedDocuments": 3,
  "processingDocuments": 5,
  "queuedDocuments": 0,
  "createdAt": "2026-08-15T10:30:00Z",
  "completedAt": null
}
```

### 2.7 — Multer Configuration

```typescript
import multer from "multer";
import path from "path";

export const uploadMiddleware = multer({
  storage: multer.memoryStorage(),       // Temporarily hold in memory
  limits: {
    fileSize: 50 * 1024 * 1024,          // 50MB per file
    files: 100,                          // Max 100 files per batch
  },
  fileFilter: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (ext !== ".pdf") {
      return cb(new Error("Only PDF files are accepted"));
    }
    cb(null, true);
  },
});
```

### 2.8 — Verification Criteria

- [ ] `POST /api/auth/register` creates user with hashed password
- [ ] `POST /api/auth/login` returns valid JWT
- [ ] `POST /api/batches` with PDF files returns `202` and stores files
- [ ] Documents appear in database with `QUEUED` status
- [ ] `GET /api/batches/:id` returns correct counts
- [ ] BullMQ jobs are visible in Redis (or Bull Board)
- [ ] Non-PDF uploads are rejected with clear error messages
- [ ] Requests without valid JWT return `401`

---

## Phase 3 — Queue Infrastructure & Worker Skeleton

**Goal:** Set up BullMQ queues with proper retry/backoff configuration, create the worker process that consumes jobs, integrate Bull Board for monitoring, and establish the DLQ pattern. At the end of this phase, workers pick up jobs and log them — but don't yet process PDFs.

### 3.1 — Queue Definition (shared between API and Worker)

```typescript
// packages/shared/src/queue.ts
export const QUEUE_NAMES = {
  DOCUMENT_PROCESSING: "document-processing",
} as const;

export interface DocumentJobData {
  documentId: string;
  batchId: string;
  userId: string;
}

export const DEFAULT_JOB_OPTIONS = {
  attempts: 5,
  backoff: {
    type: "exponential" as const,
    delay: 3000,  // 3s → 6s → 12s → 24s → 48s
  },
  removeOnComplete: {
    age: 24 * 3600,    // Keep completed jobs for 24 hours
    count: 1000,        // Keep max 1000 completed jobs
  },
  removeOnFail: false,  // NEVER auto-remove failed jobs → acts as DLQ
};
```

### 3.2 — Queue Producer (API side)

```typescript
// apps/api/src/services/queue.service.ts
import { Queue } from "bullmq";
import IORedis from "ioredis";
import { QUEUE_NAMES, DEFAULT_JOB_OPTIONS } from "@docintel/shared";
import { config } from "../config.js";

const connection = new IORedis({
  host: config.REDIS_HOST,
  port: config.REDIS_PORT,
  maxRetriesPerRequest: null,  // CRITICAL for BullMQ
});

export const documentQueue = new Queue(QUEUE_NAMES.DOCUMENT_PROCESSING, {
  connection,
  defaultJobOptions: DEFAULT_JOB_OPTIONS,
});

export async function enqueueDocument(data: DocumentJobData) {
  return documentQueue.add("process-document", data, {
    jobId: `doc-${data.documentId}`,  // Idempotency key
  });
}
```

### 3.3 — Bull Board Setup (API side)

```typescript
// apps/api/src/bullboard.ts
import { createBullBoard } from "@bull-board/api";
import { BullMQAdapter } from "@bull-board/api/bullMQAdapter";
import { ExpressAdapter } from "@bull-board/express";
import { documentQueue } from "./services/queue.service.js";

export function setupBullBoard(app) {
  const serverAdapter = new ExpressAdapter();
  serverAdapter.setBasePath("/admin/queues");

  createBullBoard({
    queues: [new BullMQAdapter(documentQueue)],
    serverAdapter,
  });

  // TODO: Add authentication middleware for production
  app.use("/admin/queues", serverAdapter.getRouter());
}
```

### 3.4 — Worker Process (`apps/worker/src/index.ts`)

```typescript
import { Worker } from "bullmq";
import IORedis from "ioredis";
import { QUEUE_NAMES } from "@docintel/shared";
import { processDocument } from "./processors/documentProcessor.js";
import { config } from "./config.js";

const connection = new IORedis({
  host: config.REDIS_HOST,
  port: config.REDIS_PORT,
  maxRetriesPerRequest: null,
});

const worker = new Worker(
  QUEUE_NAMES.DOCUMENT_PROCESSING,
  processDocument,
  {
    connection,
    concurrency: config.WORKER_CONCURRENCY,  // e.g., 5
    limiter: {
      max: 10,
      duration: 60_000,  // Max 10 jobs per minute (LLM rate-limit safety)
    },
  }
);

worker.on("completed", (job) => {
  console.log(`Job ${job.id} completed for document ${job.data.documentId}`);
});

worker.on("failed", (job, err) => {
  console.error(`Job ${job?.id} failed: ${err.message}`);
});

worker.on("error", (err) => {
  console.error("Worker error:", err);
});

console.log(`Worker started with concurrency ${config.WORKER_CONCURRENCY}`);
```

### 3.5 — Job Processor Skeleton

```typescript
// apps/worker/src/processors/documentProcessor.ts
import { Job } from "bullmq";
import { DocumentJobData } from "@docintel/shared";

export async function processDocument(job: Job<DocumentJobData>) {
  const { documentId, batchId } = job.data;

  // Phase 3: Just log and verify the pipeline works
  console.log(`Processing document ${documentId} from batch ${batchId}`);

  // Update progress
  await job.updateProgress(10);

  // TODO: Phase 4 — Actual PDF processing goes here

  await job.updateProgress(100);
  return { documentId, status: "COMPLETED" };
}
```

### 3.6 — Retry & Failure Architecture

```text
Job fails (e.g., 429 Rate Limited)
        │
        ▼
  Attempt 1 → 3s delay
  Attempt 2 → 6s delay
  Attempt 3 → 12s delay
  Attempt 4 → 24s delay
  Attempt 5 → 48s delay
        │
        ▼
  All attempts exhausted
        │
        ▼
  Job remains in "failed" set ← THIS IS YOUR DLQ
        │
        ▼
  Visible in Bull Board
        │
        ▼
  Admin can inspect error → retry manually
```

> [!IMPORTANT]
> **Idempotency** is enforced by using `document_id` as the BullMQ `jobId`. If a job is retried, the same document record is upserted (not duplicated) in PostgreSQL.

### 3.7 — Differentiating Transient vs. Permanent Errors

```typescript
// apps/worker/src/errors.ts
export class PermanentError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PermanentError";
  }
}

// In the processor, use BullMQ's UnrecoverableError to skip retries:
// import { UnrecoverableError } from "bullmq";
// throw new UnrecoverableError("Corrupt PDF: no text extractable");
```

### 3.8 — Verification Criteria

- [ ] Upload PDFs via API → jobs appear in Bull Board
- [ ] Worker picks up jobs and logs document IDs
- [ ] Bull Board shows jobs moving through `waiting → active → completed`
- [ ] Simulated failures trigger exponential backoff retries
- [ ] After 5 failures, job lands in the "failed" set (DLQ)
- [ ] Failed jobs are inspectable and manually retryable from Bull Board
- [ ] Multiple worker instances can consume from the same queue

---

## Phase 4 — PDF Processing & Adaptive Extraction Engine

**Goal:** This is the core intelligence of the system. Build the PDF parser, token estimator, adaptive strategy selector, full-context extractor, retrieval-assisted extractor, and Zod schema validation. At the end, a processed PDF produces structured JSON stored in PostgreSQL.

### 4.1 — PDF Parsing Service

```typescript
// apps/worker/src/services/pdfParser.ts
import pdf from "pdf-parse";

export interface ParsedPage {
  pageNumber: number;
  text: string;
}

export interface ParsedDocument {
  text: string;
  pages: ParsedPage[];
  pageCount: number;
  metadata: Record<string, any>;
}

export async function parsePdf(buffer: Buffer): Promise<ParsedDocument> {
  const data = await pdf(buffer);

  // pdf-parse provides full text and page count
  // For page-level text, use the render callback
  const pages: ParsedPage[] = [];
  let currentPage = 0;

  await pdf(buffer, {
    pagerender: async (pageData) => {
      currentPage++;
      const textContent = await pageData.getTextContent();
      const pageText = textContent.items
        .map((item: any) => item.str)
        .join(" ");

      pages.push({
        pageNumber: currentPage,
        text: pageText,
      });
    },
  });

  return {
    text: data.text,
    pages,
    pageCount: data.numpages,
    metadata: data.info || {},
  };
}
```

### 4.2 — Token Estimation

```typescript
// apps/worker/src/services/tokenEstimator.ts
import { get_encoding } from "js-tiktoken";

const encoder = get_encoding("cl100k_base");

export function estimateTokens(text: string): number {
  return encoder.encode(text).length;
}

export function selectStrategy(
  tokenCount: number,
  threshold: number
): "FULL_CONTEXT" | "RETRIEVAL_ASSISTED" {
  return tokenCount <= threshold ? "FULL_CONTEXT" : "RETRIEVAL_ASSISTED";
}
```

### 4.3 — Zod Extraction Schemas

#### Invoice Schema (`packages/shared/src/schemas/invoice.schema.ts`)

```typescript
import { z } from "zod";

export const InvoiceSchema = z.object({
  invoiceNumber: z.string().describe("The invoice number or ID"),
  vendor: z.string().describe("The vendor or supplier name"),
  vendorAddress: z.string().optional().describe("Vendor's address"),
  customerName: z.string().optional().describe("Customer or buyer name"),
  invoiceDate: z.string().describe("Invoice date in YYYY-MM-DD format"),
  dueDate: z.string().optional().describe("Payment due date in YYYY-MM-DD"),
  lineItems: z.array(z.object({
    description: z.string(),
    quantity: z.number().optional(),
    unitPrice: z.number().optional(),
    amount: z.number(),
  })).optional().describe("Individual line items on the invoice"),
  subtotal: z.number().describe("Subtotal before tax"),
  taxAmount: z.number().optional().describe("Total tax amount"),
  taxRate: z.string().optional().describe("Tax rate percentage"),
  total: z.number().describe("Grand total amount"),
  currency: z.string().optional().describe("Currency code e.g., INR, USD"),
  paymentTerms: z.string().optional().describe("Payment terms"),
  notes: z.string().optional().describe("Any additional notes"),
});

export type Invoice = z.infer<typeof InvoiceSchema>;
```

#### Contract Schema (`packages/shared/src/schemas/contract.schema.ts`)

```typescript
import { z } from "zod";

export const ContractSchema = z.object({
  title: z.string().describe("Contract title"),
  parties: z.array(z.string()).describe("Names of all contracting parties"),
  contractDate: z.string().describe("Contract effective date (YYYY-MM-DD)"),
  expiryDate: z.string().optional().describe("Contract expiry date"),
  contractValue: z.number().optional().describe("Total contract value"),
  currency: z.string().optional().describe("Currency code"),
  terminationClause: z.string().optional().describe("Termination terms"),
  terminationNoticeDays: z.number().optional().describe("Days notice for termination"),
  paymentTerms: z.string().optional().describe("Payment schedule and terms"),
  governingLaw: z.string().optional().describe("Governing law / jurisdiction"),
  keyObligations: z.array(z.string()).optional().describe("Key obligations"),
  confidentialityClause: z.string().optional().describe("Confidentiality terms"),
});

export type Contract = z.infer<typeof ContractSchema>;
```

#### Receipt Schema (`packages/shared/src/schemas/receipt.schema.ts`)

```typescript
import { z } from "zod";

export const ReceiptSchema = z.object({
  merchantName: z.string().describe("Store or merchant name"),
  merchantAddress: z.string().optional().describe("Merchant address"),
  receiptDate: z.string().describe("Transaction date (YYYY-MM-DD)"),
  receiptNumber: z.string().optional().describe("Receipt or transaction number"),
  items: z.array(z.object({
    name: z.string(),
    quantity: z.number().optional(),
    price: z.number(),
  })).optional().describe("Purchased items"),
  subtotal: z.number().optional().describe("Subtotal before tax"),
  tax: z.number().optional().describe("Tax amount"),
  total: z.number().describe("Total amount paid"),
  paymentMethod: z.string().optional().describe("Cash, card, UPI, etc."),
  currency: z.string().optional().describe("Currency code"),
});

export type Receipt = z.infer<typeof ReceiptSchema>;
```

### 4.4 — Full-Context Extraction (Small/Medium Documents)

```typescript
// apps/worker/src/strategies/fullContextExtraction.ts
import { generateObject } from "ai";
import { google } from "@ai-sdk/google";
import { z } from "zod";

export async function fullContextExtract<T extends z.ZodType>(
  documentText: string,
  schema: T,
  documentType: string,
  systemPrompt: string
): Promise<{
  data: z.infer<T>;
  usage: { inputTokens: number; outputTokens: number };
}> {
  const { object, usage } = await generateObject({
    model: google("gemini-2.5-flash"),
    schema,
    system: systemPrompt,
    prompt: `Extract structured data from this ${documentType}:\n\n${documentText}`,
  });

  return {
    data: object,
    usage: {
      inputTokens: usage.promptTokens,
      outputTokens: usage.completionTokens,
    },
  };
}
```

### 4.5 — Retrieval-Assisted Extraction (Large Documents)

For large documents, chunk first, then retrieve relevant sections per field group before extracting:

```typescript
// apps/worker/src/strategies/retrievalExtraction.ts
import { generateObject, embed } from "ai";
import { google } from "@ai-sdk/google";
import { z } from "zod";
import { ParsedPage } from "../services/pdfParser.js";
import { createChunks } from "../services/chunker.js";

export async function retrievalAssistedExtract<T extends z.ZodType>(
  pages: ParsedPage[],
  schema: T,
  documentType: string,
  systemPrompt: string
): Promise<{
  data: z.infer<T>;
  usage: { inputTokens: number; outputTokens: number };
}> {
  // 1. Create temporary in-memory chunks from pages
  const chunks = createChunks(pages, { chunkSize: 500, overlap: 50 });

  // 2. Generate embeddings for all chunks
  const chunkEmbeddings = await embedChunks(chunks);

  // 3. Identify key fields from the schema to guide retrieval
  const fieldDescriptions = extractFieldDescriptions(schema);

  // 4. For each field group, retrieve top-K relevant chunks
  let allRelevantChunks = new Set<number>();
  for (const fieldDesc of fieldDescriptions) {
    const queryEmbedding = await embed({
      model: google.textEmbeddingModel("gemini-embedding-001"),
      value: fieldDesc,
    });

    const topK = findTopK(chunkEmbeddings, queryEmbedding.embedding, 5);
    topK.forEach(idx => allRelevantChunks.add(idx));
  }

  // 5. Combine unique relevant chunks into context (sorted by position)
  const context = [...allRelevantChunks]
    .sort((a, b) => a - b)
    .map(idx => chunks[idx].text)
    .join("\n\n---\n\n");

  // 6. Extract using focused context
  const { object, usage } = await generateObject({
    model: google("gemini-2.5-flash"),
    schema,
    system: systemPrompt,
    prompt: `Extract structured data from this ${documentType}.\n\nRelevant sections:\n\n${context}`,
  });

  return {
    data: object,
    usage: {
      inputTokens: usage.promptTokens,
      outputTokens: usage.completionTokens,
    },
  };
}
```

### 4.6 — Chunking Service

```typescript
// apps/worker/src/services/chunker.ts
import { estimateTokens } from "./tokenEstimator.js";
import { ParsedPage } from "./pdfParser.js";

export interface Chunk {
  text: string;
  pageNumber?: number;
  chunkIndex: number;
}

export interface ChunkOptions {
  chunkSize: number;     // Target size in tokens
  overlap: number;       // Overlap in tokens
}

export function createChunks(
  pages: ParsedPage[],
  options: ChunkOptions = { chunkSize: 500, overlap: 50 }
): Chunk[] {
  const chunks: Chunk[] = [];
  let chunkIndex = 0;

  for (const page of pages) {
    const sentences = splitIntoSentences(page.text);
    let currentChunk = "";
    let currentTokens = 0;

    for (const sentence of sentences) {
      const sentenceTokens = estimateTokens(sentence);

      if (currentTokens + sentenceTokens > options.chunkSize && currentChunk) {
        chunks.push({
          text: currentChunk.trim(),
          pageNumber: page.pageNumber,
          chunkIndex: chunkIndex++,
        });

        // Keep overlap from the tail of the current chunk
        const overlapText = getLastNTokens(currentChunk, options.overlap);
        currentChunk = overlapText + " " + sentence;
        currentTokens = estimateTokens(currentChunk);
      } else {
        currentChunk += " " + sentence;
        currentTokens += sentenceTokens;
      }
    }

    // Push remaining text from this page
    if (currentChunk.trim()) {
      chunks.push({
        text: currentChunk.trim(),
        pageNumber: page.pageNumber,
        chunkIndex: chunkIndex++,
      });
    }
  }

  return chunks;
}

function splitIntoSentences(text: string): string[] {
  return text.match(/[^.!?]+[.!?]+/g) || [text];
}

function getLastNTokens(text: string, n: number): string {
  const words = text.split(/\s+/);
  // Approximate: ~1.3 tokens per word
  const wordCount = Math.ceil(n / 1.3);
  return words.slice(-wordCount).join(" ");
}
```

### 4.7 — Full Worker Processor (Complete)

```typescript
// apps/worker/src/processors/documentProcessor.ts
import { Job, UnrecoverableError } from "bullmq";
import { DocumentJobData } from "@docintel/shared";
import { createDb } from "@docintel/database";
import { documents, documentExtractions, batches } from "@docintel/database/schema";
import { eq, sql } from "drizzle-orm";
import { parsePdf } from "../services/pdfParser.js";
import { estimateTokens, selectStrategy } from "../services/tokenEstimator.js";
import { fullContextExtract } from "../strategies/fullContextExtraction.js";
import { retrievalAssistedExtract } from "../strategies/retrievalExtraction.js";
import { chunkAndEmbed } from "../services/indexing.service.js";
import { getSchemaForType, getPromptForType } from "../services/schemaRegistry.js";

export async function processDocument(job: Job<DocumentJobData>) {
  const { documentId, batchId } = job.data;
  const db = createDb(process.env.DATABASE_URL!);
  const startTime = Date.now();

  try {
    // ── Step 1: Mark as PROCESSING ──
    await db.update(documents)
      .set({ status: "PROCESSING" })
      .where(eq(documents.id, documentId));
    await job.updateProgress(5);

    // ── Step 2: Download PDF ──
    const doc = await db.query.documents.findFirst({
      where: eq(documents.id, documentId),
    });
    if (!doc) throw new UnrecoverableError("Document not found");

    const pdfBuffer = await storageService.download(doc.storageKey);
    await job.updateProgress(10);

    // ── Step 3: Parse PDF ──
    const parsed = await parsePdf(pdfBuffer);
    if (!parsed.text.trim()) {
      throw new UnrecoverableError("PDF contains no extractable text");
    }
    await job.updateProgress(20);

    // ── Step 4: Token estimation & strategy selection ──
    const tokenCount = estimateTokens(parsed.text);
    const threshold = parseInt(process.env.MAX_FULL_CONTEXT_TOKENS || "30000");
    const strategy = selectStrategy(tokenCount, threshold);

    await db.update(documents)
      .set({ pageCount: parsed.pageCount, tokenCount, extractionStrategy: strategy })
      .where(eq(documents.id, documentId));
    await job.updateProgress(30);

    // ── Step 5: Select schema based on document type ──
    const schema = getSchemaForType(doc.documentType);
    const systemPrompt = getPromptForType(doc.documentType);

    // ── Step 6: Extract structured data (ADAPTIVE) ──
    let result;
    if (strategy === "FULL_CONTEXT") {
      result = await fullContextExtract(
        parsed.text, schema, doc.documentType, systemPrompt
      );
    } else {
      result = await retrievalAssistedExtract(
        parsed.pages, schema, doc.documentType, systemPrompt
      );
    }
    await job.updateProgress(60);

    // ── Step 7: Store extraction (UPSERT for idempotency) ──
    await db.insert(documentExtractions)
      .values({
        documentId,
        dataJson: result.data,
        modelName: "gemini-2.5-flash",
        inputTokens: result.usage.inputTokens,
        outputTokens: result.usage.outputTokens,
        processingTimeMs: Date.now() - startTime,
      })
      .onConflictDoUpdate({
        target: documentExtractions.documentId,
        set: {
          dataJson: result.data,
          modelName: "gemini-2.5-flash",
          inputTokens: result.usage.inputTokens,
          outputTokens: result.usage.outputTokens,
          processingTimeMs: Date.now() - startTime,
        },
      });
    await job.updateProgress(70);

    // ── Step 8: Chunk & embed for RAG index ──
    await chunkAndEmbed(documentId, parsed, db);
    await job.updateProgress(95);

    // ── Step 9: Mark COMPLETED & update batch counters ──
    await db.update(documents)
      .set({ status: "COMPLETED", completedAt: new Date() })
      .where(eq(documents.id, documentId));

    await db.update(batches)
      .set({ completedDocuments: sql`${batches.completedDocuments} + 1` })
      .where(eq(batches.id, batchId));

    await updateBatchStatus(db, batchId);
    await job.updateProgress(100);

    return { documentId, strategy, tokenCount };

  } catch (error: any) {
    // ── Record error on document ──
    await db.update(documents)
      .set({
        status: error instanceof UnrecoverableError ? "FAILED" : "RETRYING",
        errorMessage: error.message,
      })
      .where(eq(documents.id, documentId));

    if (error instanceof UnrecoverableError) {
      await db.update(batches)
        .set({ failedDocuments: sql`${batches.failedDocuments} + 1` })
        .where(eq(batches.id, batchId));
    }

    throw error;  // Let BullMQ handle retry or DLQ
  }
}

async function updateBatchStatus(db: any, batchId: string) {
  const batch = await db.query.batches.findFirst({
    where: eq(batches.id, batchId),
  });
  if (!batch) return;

  const total = batch.totalDocuments;
  const done = batch.completedDocuments + batch.failedDocuments;

  if (done >= total) {
    const status = batch.failedDocuments > 0 ? "PARTIALLY_COMPLETED" : "COMPLETED";
    await db.update(batches)
      .set({ status, completedAt: new Date() })
      .where(eq(batches.id, batchId));
  } else {
    await db.update(batches)
      .set({ status: "PROCESSING" })
      .where(eq(batches.id, batchId));
  }
}
```

### 4.8 — Adaptive Strategy Decision Flow

```mermaid
flowchart TD
    A["PDF Buffer"] --> B["Parse PDF"]
    B --> C["Extract Text + Pages"]
    C --> D["Estimate Token Count"]
    D --> E{"tokens <= MAX_FULL_CONTEXT_TOKENS?"}
    E -->|Yes| F["Full-Context LLM Extraction"]
    E -->|No| G["Chunk Document"]
    G --> H["Embed Chunks"]
    H --> I["Per-Field Retrieval"]
    I --> J["Assemble Relevant Context"]
    J --> K["LLM Extraction on Focused Context"]
    F --> L["Zod Validation"]
    K --> L
    L -->|Valid| M["Store in PostgreSQL"]
    L -->|Invalid| N["Retry / Fail"]
    M --> O["Mark COMPLETED"]
```

### 4.9 — Verification Criteria

- [ ] Upload a 2-page invoice → `FULL_CONTEXT` strategy selected → structured JSON stored
- [ ] Upload a 50+ page contract → `RETRIEVAL_ASSISTED` strategy selected → structured JSON stored
- [ ] Extraction results match the Zod schema exactly
- [ ] `document_extractions.data_json` is queryable in PostgreSQL
- [ ] Token count and processing time are recorded for analytics
- [ ] Corrupt PDFs fail with `UnrecoverableError` (no retries wasted)
- [ ] Repeated processing of the same document upserts (doesn't duplicate)

---

## Phase 5 — Embedding, Indexing & RAG Pipeline

**Goal:** After every document is processed (regardless of extraction strategy), chunk it, generate embeddings, and store them in pgvector. This enables the RAG search capability for Phase 6.

### 5.1 — Embedding Service

```typescript
// apps/worker/src/services/embedding.service.ts
import { embed, embedMany } from "ai";
import { google } from "@ai-sdk/google";

const EMBEDDING_MODEL = google.textEmbeddingModel("gemini-embedding-001");

export async function generateEmbedding(text: string): Promise<number[]> {
  const { embedding } = await embed({
    model: EMBEDDING_MODEL,
    value: text,
  });
  return embedding;
}

export async function generateEmbeddings(texts: string[]): Promise<number[][]> {
  // Process in batches of 100 (API limits)
  const BATCH_SIZE = 100;
  const allEmbeddings: number[][] = [];

  for (let i = 0; i < texts.length; i += BATCH_SIZE) {
    const batch = texts.slice(i, i + BATCH_SIZE);
    const { embeddings } = await embedMany({
      model: EMBEDDING_MODEL,
      values: batch,
    });
    allEmbeddings.push(...embeddings);
  }

  return allEmbeddings;
}
```

### 5.2 — Chunk & Embed Pipeline

This runs as part of the document processor (Step 8 in Phase 4):

```typescript
// apps/worker/src/services/indexing.service.ts
import { createChunks } from "./chunker.js";
import { generateEmbeddings } from "./embedding.service.js";
import { documentChunks, documentFullText } from "@docintel/database/schema";
import { eq } from "drizzle-orm";
import { ParsedDocument } from "./pdfParser.js";
import { Database } from "@docintel/database";

export async function chunkAndEmbed(
  documentId: string,
  parsed: ParsedDocument,
  db: Database
) {
  // 1. Store full text for keyword search
  await db.insert(documentFullText)
    .values({ documentId, fullText: parsed.text })
    .onConflictDoUpdate({
      target: documentFullText.documentId,
      set: { fullText: parsed.text },
    });

  // 2. Create chunks
  const chunks = createChunks(parsed.pages, {
    chunkSize: 500,   // ~500 tokens per chunk
    overlap: 50,      // ~10% overlap
  });

  // 3. Generate embeddings for all chunks
  const texts = chunks.map(c => c.text);
  const embeddings = await generateEmbeddings(texts);

  // 4. Delete existing chunks (idempotent re-processing)
  await db.delete(documentChunks)
    .where(eq(documentChunks.documentId, documentId));

  // 5. Insert chunks with embeddings in batches
  const chunkRecords = chunks.map((chunk, i) => ({
    documentId,
    pageNumber: chunk.pageNumber,
    chunkIndex: chunk.chunkIndex,
    content: chunk.text,
    embedding: embeddings[i],
  }));

  const INSERT_BATCH = 50;
  for (let i = 0; i < chunkRecords.length; i += INSERT_BATCH) {
    await db.insert(documentChunks)
      .values(chunkRecords.slice(i, i + INSERT_BATCH));
  }
}
```

### 5.3 — Vector Similarity Search Function

```typescript
// packages/database/src/queries/vectorSearch.ts
import { sql } from "drizzle-orm";
import { documentChunks, documents } from "../schema.js";

export async function searchSimilarChunks(
  db: any,
  queryEmbedding: number[],
  userId: string,
  options: { limit?: number; minSimilarity?: number } = {}
) {
  const { limit = 10, minSimilarity = 0.3 } = options;
  const embeddingStr = `[${queryEmbedding.join(",")}]`;

  const results = await db
    .select({
      chunkId: documentChunks.id,
      documentId: documentChunks.documentId,
      pageNumber: documentChunks.pageNumber,
      content: documentChunks.content,
      fileName: documents.fileName,
      similarity: sql<number>`1 - (${documentChunks.embedding} <=> ${embeddingStr}::vector)`,
    })
    .from(documentChunks)
    .innerJoin(documents, sql`${documentChunks.documentId} = ${documents.id}`)
    .where(sql`
      ${documents.userId} = ${userId}
      AND (1 - (${documentChunks.embedding} <=> ${embeddingStr}::vector)) >= ${minSimilarity}
    `)
    .orderBy(sql`${documentChunks.embedding} <=> ${embeddingStr}::vector`)
    .limit(limit);

  return results;
}
```

### 5.4 — Hybrid Search (Vector + Keyword via Reciprocal Rank Fusion)

For high-recall retrieval, combine vector similarity with PostgreSQL full-text search:

```typescript
// packages/database/src/queries/hybridSearch.ts
import { sql } from "drizzle-orm";

export async function hybridSearch(
  db: any,
  queryEmbedding: number[],
  queryText: string,
  userId: string,
  limit: number = 10
) {
  const embeddingStr = `[${queryEmbedding.join(",")}]`;

  // 1. Vector search — top 20 candidates
  const vectorResults = await searchSimilarChunks(db, queryEmbedding, userId, {
    limit: 20,
  });

  // 2. Keyword search — top 20 candidates
  const keywordResults = await db.execute(sql`
    SELECT
      dc.id as chunk_id,
      dc.document_id,
      dc.page_number,
      dc.content,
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
  const k = 60; // Standard RRF constant
  const scoreMap = new Map<string, { score: number; data: any }>();

  vectorResults.forEach((r: any, rank: number) => {
    const existing = scoreMap.get(r.chunkId) || { score: 0, data: r };
    existing.score += 1 / (k + rank + 1);
    scoreMap.set(r.chunkId, existing);
  });

  keywordResults.rows?.forEach((r: any, rank: number) => {
    const existing = scoreMap.get(r.chunk_id) || { score: 0, data: r };
    existing.score += 1 / (k + rank + 1);
    scoreMap.set(r.chunk_id, existing);
  });

  // 4. Sort by fused score and return top N
  return [...scoreMap.entries()]
    .sort((a, b) => b[1].score - a[1].score)
    .slice(0, limit)
    .map(([id, { data }]) => data);
}
```

### 5.5 — Database Indexes for Search Performance

```sql
-- HNSW index for vector similarity (already in Drizzle schema)
CREATE INDEX chunk_embedding_idx
  ON document_chunks
  USING hnsw (embedding vector_cosine_ops);

-- GIN index for full-text search
CREATE INDEX chunk_content_fts_idx
  ON document_chunks
  USING gin (to_tsvector('english', content));

-- B-tree index for filtering by document
CREATE INDEX chunk_document_idx
  ON document_chunks (document_id);
```

> [!NOTE]
> The HNSW and B-tree indexes are defined in the Drizzle schema (Phase 1). The GIN full-text index should be added as a custom migration since Drizzle doesn't natively support GIN on expressions.

### 5.6 — Verification Criteria

- [ ] Every completed document has chunks stored in `document_chunks`
- [ ] Embeddings are 768-dimensional vectors (verify with `SELECT array_length(embedding, 1)`)
- [ ] Vector search returns semantically relevant chunks for test queries
- [ ] Keyword search works via `to_tsvector` / `plainto_tsquery`
- [ ] Hybrid search (RRF) produces better results than either alone
- [ ] Re-processing a document replaces old chunks cleanly (idempotent)
- [ ] HNSW index is active (verify with `\di` in psql)

---

## Phase 6 — Intelligent Query Router & Answer Engine

**Goal:** Build the query system that accepts natural language questions and intelligently routes them to either SQL (for structured data queries) or RAG (for document content queries), then generates answers with source citations.

### 6.1 — Query Router Architecture

```mermaid
flowchart TD
    Q["User Question"] --> R["Query Router LLM"]
    R --> D{"Route Decision"}
    D -->|STRUCTURED| S["SQL Generation"]
    D -->|SEMANTIC| V["RAG Pipeline"]
    D -->|HYBRID| B["SQL + RAG Combined"]
    S --> SQ["Execute SQL on PostgreSQL"]
    V --> E["Embed Question"]
    E --> HS["Hybrid Search: pgvector + FTS"]
    HS --> CTX["Assemble Context"]
    B --> SQ
    B --> CTX
    SQ --> A["Answer Generation LLM"]
    CTX --> A
    A --> ANS["Answer + Sources"]
```

### 6.2 — Query Router Implementation

```typescript
// apps/api/src/services/queryRouter.ts
import { generateObject } from "ai";
import { google } from "@ai-sdk/google";
import { z } from "zod";

const RouteDecisionSchema = z.object({
  route: z.enum(["STRUCTURED", "SEMANTIC", "HYBRID"]),
  reasoning: z.string().describe("Brief explanation of routing decision"),
  sqlHint: z.string().optional().describe("If STRUCTURED, a hint of what SQL to query"),
});

export async function routeQuery(
  question: string,
  availableSchemas: string[]
): Promise<z.infer<typeof RouteDecisionSchema>> {
  const { object } = await generateObject({
    model: google("gemini-2.5-flash"),
    schema: RouteDecisionSchema,
    system: `You are a query router for a document intelligence system.

Given a user question, decide the best retrieval strategy:
- STRUCTURED: The question can be answered using structured extracted data
  (amounts, dates, vendor names, counts, aggregations).
  Available fields: invoiceNumber, vendor, invoiceDate, subtotal, tax, total,
  parties, contractDate, terminationNoticeDays, merchantName, receiptDate, etc.
- SEMANTIC: The question requires understanding document content, clauses,
  reasons, or contextual information not captured in structured fields.
- HYBRID: The question needs both structured data AND document content.`,
    prompt: question,
  });

  return object;
}
```

### 6.3 — SQL Query Generator (for STRUCTURED route)

```typescript
// apps/api/src/services/sqlQueryService.ts
import { generateText } from "ai";
import { google } from "@ai-sdk/google";

export async function generateSqlQuery(
  question: string,
  sqlHint: string,
  userId: string
): Promise<string> {
  const { text } = await generateText({
    model: google("gemini-2.5-flash"),
    system: `You are a SQL query generator for a document extraction database.

Tables:
- documents (id, file_name, document_type, status, user_id, created_at)
- document_extractions (id, document_id, data_json JSONB)

The data_json column contains extracted fields as JSON.
For invoices: invoiceNumber, vendor, invoiceDate, subtotal, tax, total
For contracts: title, parties, contractDate, terminationNoticeDays
For receipts: merchantName, receiptDate, total, paymentMethod

CRITICAL RULES:
1. Always filter by user_id = '${userId}' for security
2. Use PostgreSQL JSONB operators: data_json->>'fieldName' for text,
   (data_json->>'fieldName')::numeric for numbers
3. Return ONLY the SQL query, no explanation
4. Never use DELETE, UPDATE, DROP, or ALTER
5. Always JOIN documents with document_extractions`,
    prompt: `Question: ${question}\nHint: ${sqlHint}`,
  });

  return text.trim();
}
```

> [!CAUTION]
> **SQL injection prevention:** The generated SQL must be validated before execution. Always run generated SQL through a sanitizer that rejects DDL/DML statements. Consider running with a **read-only database role**.

### 6.4 — RAG Answer Generator (for SEMANTIC route)

```typescript
// apps/api/src/services/ragService.ts
import { generateText } from "ai";
import { google } from "@ai-sdk/google";
import { generateEmbedding } from "./embedding.service.js";
import { hybridSearch } from "@docintel/database/queries/hybridSearch";

export async function ragAnswer(
  question: string,
  userId: string,
  db: any
): Promise<{
  answer: string;
  sources: { fileName: string; pageNumber: number; excerpt: string }[];
}> {
  // 1. Embed the question
  const queryEmbedding = await generateEmbedding(question);

  // 2. Hybrid search for relevant chunks
  const relevantChunks = await hybridSearch(
    db, queryEmbedding, question, userId, 8
  );

  // 3. Assemble context with source tracking
  const context = relevantChunks
    .map((chunk: any, i: number) =>
      `[Source ${i + 1}: ${chunk.file_name || chunk.fileName}, Page ${chunk.page_number || chunk.pageNumber}]\n${chunk.content}`
    )
    .join("\n\n---\n\n");

  // 4. Generate answer with citations
  const { text } = await generateText({
    model: google("gemini-2.5-flash"),
    system: `You are a document Q&A assistant. Answer the user's question based
ONLY on the provided document excerpts. If the answer cannot be found in the
excerpts, say so clearly. Always cite your sources using [Source N] notation.`,
    prompt: `Question: ${question}\n\nDocument excerpts:\n\n${context}`,
  });

  // 5. Return answer with structured sources
  return {
    answer: text,
    sources: relevantChunks.map((chunk: any) => ({
      fileName: chunk.file_name || chunk.fileName,
      pageNumber: chunk.page_number || chunk.pageNumber,
      excerpt: (chunk.content || "").substring(0, 200) + "...",
    })),
  };
}
```

### 6.5 — Query API Endpoint

```typescript
// apps/api/src/routes/query.routes.ts
import { Router } from "express";
import { authenticate } from "../middleware/auth.js";
import { routeQuery } from "../services/queryRouter.js";
import { ragAnswer } from "../services/ragService.js";

const router = Router();

router.post("/", authenticate, async (req, res) => {
  const { question } = req.body;
  const userId = req.user.userId;

  // 1. Route the query
  const route = await routeQuery(question, ["invoice", "contract", "receipt"]);

  let answer;

  switch (route.route) {
    case "STRUCTURED":
      const sqlQuery = await generateSqlQuery(question, route.sqlHint, userId);
      const sqlResult = await db.execute(sqlQuery);
      answer = await formatStructuredAnswer(question, sqlResult);
      break;

    case "SEMANTIC":
      answer = await ragAnswer(question, userId, db);
      break;

    case "HYBRID":
      const [sqlData, ragData] = await Promise.all([
        generateAndExecuteSql(question, route.sqlHint, userId),
        ragAnswer(question, userId, db),
      ]);
      answer = await combineAnswers(question, sqlData, ragData);
      break;
  }

  res.json({
    question,
    route: route.route,
    routeReasoning: route.reasoning,
    answer: answer.answer || answer.text,
    sources: answer.sources || [],
  });
});

export { router as queryRoutes };
```

### 6.6 — Example Query Routing

| User Question | Route | Why |
|:---|:---|:---|
| "How many invoices from ABC exceeded ₹50,000?" | `STRUCTURED` | Needs vendor + amount filtering → SQL |
| "Which contracts mention a 60-day termination period?" | `SEMANTIC` | Requires searching clause language → RAG |
| "Why was invoice INV-392 rejected?" | `SEMANTIC` | Needs contextual document reasoning → RAG |
| "What is the average invoice total from XYZ Ltd?" | `STRUCTURED` | Aggregation on extracted field → SQL |
| "List vendors with late payments and explain why" | `HYBRID` | SQL for vendor list + RAG for reasons |

### 6.7 — Verification Criteria

- [ ] Structured queries generate valid SQL and return correct results
- [ ] RAG queries return relevant answers with source citations
- [ ] Query router correctly classifies at least 80% of test questions
- [ ] Hybrid queries combine both data sources effectively
- [ ] Generated SQL is always read-only (no mutations)
- [ ] Sources include file name and page number
- [ ] Response time is under 10 seconds for typical queries

---

## Phase 7 — React Frontend & End-to-End Integration

**Goal:** Build the React frontend with Vite that provides the complete user experience: authentication, file upload, batch monitoring, extraction results, and document Q&A. Wire everything together end-to-end.

### 7.1 — Frontend Architecture

```text
apps/web/src/
├── main.tsx                     # Entry point
├── App.tsx                      # Root component with routing
├── styles/
│   └── index.css                # Global styles & design tokens
├── pages/
│   ├── LoginPage.tsx            # Authentication
│   ├── RegisterPage.tsx
│   ├── DashboardPage.tsx        # Overview with batch list
│   ├── UploadPage.tsx           # Drag-and-drop upload
│   ├── BatchDetailPage.tsx      # Batch progress + document list
│   ├── DocumentDetailPage.tsx   # Single doc: extraction + PDF viewer
│   └── AskPage.tsx              # Document Q&A interface
├── components/
│   ├── layout/
│   │   ├── Sidebar.tsx
│   │   ├── Header.tsx
│   │   └── AppLayout.tsx
│   ├── upload/
│   │   ├── DropZone.tsx         # Drag-and-drop area
│   │   ├── FileList.tsx         # Selected files preview
│   │   └── UploadProgress.tsx   # Per-file progress bars
│   ├── batches/
│   │   ├── BatchCard.tsx        # Summary card for each batch
│   │   ├── BatchProgress.tsx    # Visual progress bar
│   │   └── BatchStatusBadge.tsx
│   ├── documents/
│   │   ├── DocumentTable.tsx    # Tabular document list
│   │   ├── ExtractionView.tsx   # Structured data display
│   │   └── StatusBadge.tsx
│   └── ask/
│       ├── ChatInterface.tsx    # Q&A conversation
│       ├── SourceCard.tsx       # Citation display
│       └── RouteIndicator.tsx   # Shows SQL vs RAG route
├── hooks/
│   ├── useAuth.ts               # Auth state management
│   ├── useBatches.ts            # Batch data fetching
│   └── useQuery.ts              # Document Q&A
├── services/
│   └── api.ts                   # Axios client with JWT interceptors
└── context/
    └── AuthContext.tsx           # Authentication context provider
```

### 7.2 — Key UI Wireframes

#### Upload Page

```text
┌──────────────────────────────────────────────────────────────┐
│                        Upload Documents                       │
│                                                               │
│  ┌─────────────────────────────────────────────────────────┐ │
│  │                                                         │ │
│  │    Drag & drop PDF files here or click to browse        │ │
│  │                                                         │ │
│  └─────────────────────────────────────────────────────────┘ │
│                                                               │
│  Document Type: [ Invoice ▼ ]                                 │
│                                                               │
│  Selected Files (3):                                          │
│  ┌──────────────────────────────────────────────────────────┐│
│  │ ✓ invoice_001.pdf         2.3 MB                        ││
│  │ ✓ invoice_002.pdf         1.1 MB                        ││
│  │ ✓ invoice_003.pdf         4.7 MB                        ││
│  └──────────────────────────────────────────────────────────┘│
│                                                               │
│  [ Upload & Process ]                                         │
└──────────────────────────────────────────────────────────────┘
```

#### Batch Detail Page

```text
┌──────────────────────────────────────────────────────────────┐
│  Batch: batch_abc123            Created: Aug 15, 2026         │
│                                                               │
│  ████████████████████████░░░░░  84% Complete                  │
│                                                               │
│  ✅ Completed: 42   ⏳ Processing: 5   ❌ Failed: 3           │
│                                                               │
│  ┌────────────────────────────────────────────────────────┐  │
│  │ File Name            │ Status     │ Strategy    │ Time │  │
│  ├──────────────────────┼────────────┼─────────────┼──────┤  │
│  │ invoice_001.pdf      │ ✅ Done    │ FULL_CTX    │ 2.3s │  │
│  │ invoice_002.pdf      │ ✅ Done    │ FULL_CTX    │ 1.8s │  │
│  │ contract_long.pdf    │ ✅ Done    │ RETRIEVAL   │ 8.1s │  │
│  │ invoice_003.pdf      │ ⏳ Active  │ —           │ —    │  │
│  │ corrupted.pdf        │ ❌ Failed  │ —           │ —    │  │
│  └────────────────────────────────────────────────────────┘  │
└──────────────────────────────────────────────────────────────┘
```

#### Ask Documents Page

```text
┌──────────────────────────────────────────────────────────────┐
│  Ask Your Documents                                           │
│                                                               │
│  User: How many invoices from ABC exceeded ₹50,000?           │
│                                                               │
│  🤖 Based on your extracted data, there are 7 invoices        │
│     from ABC Pvt Ltd with totals exceeding ₹50,000.           │
│     Route: STRUCTURED (SQL)                                   │
│                                                               │
│  ──────────────────────────────────────────────────────────── │
│                                                               │
│  User: Which contracts mention a 60-day termination?          │
│                                                               │
│  🤖 Two contracts mention a 60-day termination period:        │
│     1. Contract_12.pdf (Page 14)                              │
│     2. Contract_35.pdf (Page 8)                               │
│     Route: SEMANTIC (RAG)                                     │
│     📎 Sources: Contract_12.pdf p14, Contract_35.pdf p8       │
│                                                               │
│  ┌────────────────────────────────────────────────────────┐  │
│  │ Ask a question about your documents...          [Send] │  │
│  └────────────────────────────────────────────────────────┘  │
└──────────────────────────────────────────────────────────────┘
```

### 7.3 — API Client with JWT Interceptor

```typescript
// apps/web/src/services/api.ts
import axios from "axios";

const api = axios.create({
  baseURL: "/api",
  withCredentials: true,
});

// Attach access token to every request
api.interceptors.request.use((config) => {
  const token = localStorage.getItem("accessToken");
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

// Auto-refresh on 401
api.interceptors.response.use(
  (response) => response,
  async (error) => {
    if (error.response?.status === 401) {
      try {
        const { data } = await axios.post("/api/auth/refresh", {}, {
          withCredentials: true,
        });
        localStorage.setItem("accessToken", data.accessToken);
        error.config.headers.Authorization = `Bearer ${data.accessToken}`;
        return api(error.config);
      } catch {
        window.location.href = "/login";
      }
    }
    return Promise.reject(error);
  }
);

export default api;
```

### 7.4 — Polling for Batch Status (v1)

For version 1, use simple polling. WebSocket/SSE can be added later:

```typescript
// apps/web/src/hooks/useBatchStatus.ts
import { useState, useEffect, useRef } from "react";
import api from "../services/api";

export function useBatchStatus(batchId: string) {
  const [batch, setBatch] = useState(null);
  const intervalRef = useRef<number>();

  useEffect(() => {
    const fetchStatus = async () => {
      const { data } = await api.get(`/batches/${batchId}`);
      setBatch(data);

      // Stop polling when complete
      if (data.status === "COMPLETED" || data.status === "FAILED"
          || data.status === "PARTIALLY_COMPLETED") {
        clearInterval(intervalRef.current);
      }
    };

    fetchStatus();
    intervalRef.current = window.setInterval(fetchStatus, 3000);

    return () => clearInterval(intervalRef.current);
  }, [batchId]);

  return batch;
}
```

### 7.5 — Design System (CSS Custom Properties)

Use a dark-first, modern design:

```css
/* apps/web/src/styles/index.css */
@import url('https://fonts.googleapis.com/css2?family=Inter:wght@300;400;500;600;700&family=JetBrains+Mono:wght@400;500&display=swap');

:root {
  /* Colors — Dark theme */
  --bg-primary: #0a0a0f;
  --bg-secondary: #12121a;
  --bg-card: #1a1a2e;
  --bg-elevated: #222240;

  --text-primary: #e4e4ef;
  --text-secondary: #9494a8;
  --text-muted: #5a5a70;

  --accent-primary: #6c63ff;
  --accent-hover: #7b73ff;
  --accent-glow: rgba(108, 99, 255, 0.15);

  --success: #34d399;
  --warning: #fbbf24;
  --error: #f87171;
  --info: #60a5fa;

  /* Typography */
  --font-sans: 'Inter', -apple-system, BlinkMacSystemFont, sans-serif;
  --font-mono: 'JetBrains Mono', 'Fira Code', monospace;

  /* Spacing & Radius */
  --radius-sm: 6px;
  --radius-md: 10px;
  --radius-lg: 16px;

  /* Effects */
  --glass-bg: rgba(26, 26, 46, 0.7);
  --glass-border: rgba(255, 255, 255, 0.06);
  --glass-blur: blur(20px);
  --shadow-card: 0 4px 24px rgba(0, 0, 0, 0.3);
  --transition-fast: 150ms ease;
  --transition-normal: 250ms ease;
}

* {
  margin: 0;
  padding: 0;
  box-sizing: border-box;
}

body {
  font-family: var(--font-sans);
  background-color: var(--bg-primary);
  color: var(--text-primary);
  line-height: 1.6;
  -webkit-font-smoothing: antialiased;
}
```

### 7.6 — Vite Configuration

```typescript
// apps/web/vite.config.ts
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      "/api": {
        target: "http://localhost:3001",
        changeOrigin: true,
      },
    },
  },
});
```

### 7.7 — Verification Criteria

- [ ] User can register, login, and see their dashboard
- [ ] Upload page accepts multiple PDFs with drag-and-drop
- [ ] Upload creates batch and shows progress bar
- [ ] Batch detail page shows real-time status updates via polling
- [ ] Completed documents show extraction JSON in a readable format
- [ ] Ask page sends questions and displays answers with sources
- [ ] Route indicator shows whether SQL or RAG was used
- [ ] UI is responsive and visually polished (dark theme, glassmorphism cards)
- [ ] JWT refresh works transparently on token expiry

---

## Post-Launch — Hardening & Production Readiness

These items are **not** required for the initial working product but should be addressed before production deployment.

### Security Hardening

| Item | Implementation |
|:---|:---|
| Rate limiting | `express-rate-limit` on auth + query endpoints |
| Input sanitization | Validate all inputs with Zod before processing |
| SQL injection guard | Read-only DB role for generated SQL queries |
| CORS policy | Restrict to known frontend origins |
| Helmet headers | CSP, HSTS, X-Frame-Options |
| File validation | Verify PDF magic bytes, not just extension |
| Bull Board auth | Basic auth or session-gated access |

### Performance Optimization

| Item | Implementation |
|:---|:---|
| Connection pooling | Use `pg` pool or `postgres` driver connection pool |
| Redis memory | Tune `removeOnComplete` TTLs carefully |
| Embedding cache | Cache frequently-queried question embeddings |
| Response caching | Cache query results for identical questions |
| Batch inserts | Bulk insert for chunks (already implemented) |
| HNSW tuning | Tune `ef_construction` and `m` for index quality vs. build time |

### Observability

| Item | Implementation |
|:---|:---|
| Structured logging | `pino` or `winston` with JSON output |
| Request tracing | Correlation IDs across API → Queue → Worker |
| Metrics | Prometheus endpoint: queue depth, processing time, error rates |
| Alerting | Alert on DLQ size > threshold |
| Health checks | `/health` endpoint checking DB + Redis connectivity |

### Scaling Path

```text
Current (Development):
  1 API process + 1 Worker process + local storage

Phase 1 (Small Production):
  1 API (PM2 cluster) + 2-3 Workers + S3 + Managed PostgreSQL + Managed Redis

Phase 2 (Growth):
  API behind load balancer + 5-10 Workers + Read replicas
  + Separate embedding worker pool

Phase 3 (Scale):
  Kubernetes + auto-scaling worker pods
  + Dedicated vector search (if pgvector becomes bottleneck)
  + CDN for PDF serving
```

### Future Features Roadmap

| Priority | Feature | Description |
|:---|:---|:---|
| High | WebSocket/SSE | Real-time batch progress (replace polling) |
| High | OCR integration | Scanned PDF support via Tesseract.js or Google Document AI |
| Medium | Custom schemas | Let users define extraction schemas via UI |
| Medium | Multi-model | Switch between Gemini, OpenAI, Anthropic per extraction |
| Medium | Export | CSV, Excel, JSON export of extraction results |
| Low | Audit log | Track who queried what and when |
| Low | Teams | Multi-tenant with role-based access |
| Low | Webhooks | Notify external systems on batch completion |
| Low | Document comparison | Highlight differences between similar documents |
| Low | Confidence scores | Show extraction confidence per field |

---

## Development Timeline Estimate

| Phase | Duration | Cumulative |
|:---|:---|:---|
| Phase 0 — Scaffolding & Infrastructure | 1–2 days | 1–2 days |
| Phase 1 — Database Schema & ORM | 1 day | 2–3 days |
| Phase 2 — Upload & Batch API | 2–3 days | 4–6 days |
| Phase 3 — Queue & Worker Skeleton | 1–2 days | 5–8 days |
| Phase 4 — PDF Processing & Extraction | 3–5 days | 8–13 days |
| Phase 5 — Embedding & RAG Pipeline | 2–3 days | 10–16 days |
| Phase 6 — Query Router & Answers | 2–3 days | 12–19 days |
| Phase 7 — React Frontend | 4–6 days | 16–25 days |
| Post-Launch Hardening | Ongoing | — |

> [!NOTE]
> These are estimates for a single developer working full-time. Phases 4 and 7 are the most complex and will take the longest.

---

## Summary: What Makes This Architecture Strong

| Principle | Implementation |
|:---|:---|
| **Adaptive Extraction** | Small docs → full context (max accuracy). Large docs → retrieval-assisted (cost-efficient). |
| **Dual Representation** | Structured JSON → SQL queries, analytics. Semantic index → RAG search, Q&A. |
| **Intelligent Routing** | "How many?" → SQL (fast, exact). "Which mention?" → RAG (semantic). "Why?" → RAG + evidence. |
| **Distributed Reliability** | BullMQ → async, retryable, scalable. DLQ → failures never vanish. Idempotency → safe re-processing. |
| **Unified Stack** | PostgreSQL handles both relational AND vector data. No separate vector DB needed. |
| **Horizontal Scalability** | More documents → more workers → same architecture. Queue buffers workload from capacity. |
