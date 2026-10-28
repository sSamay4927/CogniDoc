# DocIntel — Project Understanding

## What We're Building

**Adaptive Document Intelligence SaaS** — a platform where users upload PDF documents (invoices, contracts, receipts), and the system:

1. **Extracts** structured data using Google Gemini AI (adaptively choosing full-context vs. retrieval-assisted based on document size)
2. **Indexes** documents with vector embeddings for semantic search
3. **Answers questions** via an intelligent query router that decides between SQL (for structured queries) and RAG (for semantic/contextual questions)

## Architecture

```mermaid
flowchart LR
    subgraph Frontend
        Web["React + Vite<br/>Port 5173"]
    end
    subgraph Backend
        API["Express API<br/>Port 3001"]
        Worker["BullMQ Worker"]
    end
    subgraph Infrastructure
        PG["PostgreSQL + pgvector"]
        Redis["Redis"]
        Gemini["Google Gemini AI"]
    end
    Web --> API
    API --> PG
    API --> Redis
    Redis --> Worker
    Worker --> PG
    Worker --> Gemini
```

## 7-Phase Development Plan

| Phase | Description | Status |
|-------|-------------|--------|
| **Phase 0** | Project Scaffolding & Infrastructure | ✅ Complete |
| **Phase 1** | Database Schema & ORM Layer (Drizzle) | ✅ Complete |
| **Phase 2** | File Upload, Storage & Batch Management API | ✅ Complete |
| **Phase 3** | Queue Infrastructure & Worker Skeleton (BullMQ) | ✅ Complete |
| **Phase 4** | PDF Processing & Adaptive Extraction Engine | ✅ Complete |
| **Phase 5** | Embedding, Indexing & RAG Pipeline | ❌ **Next up** |
| **Phase 6** | Intelligent Query Router & Answer Engine | ❌ Not started |
| **Phase 7** | React Frontend & End-to-End Integration | ❌ Not started |

---

## What's Built (Phases 0–4)

### API (`apps/api`)
- JWT auth (register/login) with bcrypt password hashing
- File upload via multer (multipart, up to 50 files per batch)
- Local file storage service (S3 abstraction ready)
- Batch creation + status/retrieval endpoints
- BullMQ queue producer with exponential backoff retries
- Bull Board admin UI at `/admin/queues`

### Worker (`apps/worker`)
- BullMQ consumer with configurable concurrency
- PDF parsing via `pdf-parse`
- Token estimation via `js-tiktoken` (cl100k_base)
- **Adaptive strategy selection**: tokens ≤ 30K → full context, > 30K → retrieval-assisted
- Full-context extraction: classifies doc type → extracts with Gemini + Zod schema
- Retrieval-assisted extraction: chunks text → uses first 3 chunks (stub — real embedding retrieval is Phase 5)
- Saves full text, extraction results to PostgreSQL

### Database (`packages/database`)
- 6 tables: `users`, `batches`, `documents`, `document_full_text`, `document_chunks`, `document_extractions`
- pgvector extension with 768-dim embeddings + HNSW index
- Drizzle ORM with migrations

### Shared (`packages/shared`)
- Zod schemas: `InvoiceSchema`, `ContractSchema`, `ReceiptSchema`
- Queue types: `DocumentJobPayload`, `DOCUMENT_QUEUE_NAME`

### Web (`apps/web`)
- ⚠️ Still the **default Vite React template** — no app UI built yet

---

## What's NOT Built Yet (Phases 5–7)

### Phase 5 — Embedding & RAG Pipeline
- [ ] Embedding service using `gemini-embedding-001` (768-dim)
- [ ] `embedMany` for batch embedding of chunks
- [ ] Integrate chunk & embed step into worker processor
- [ ] Vector similarity search (`<=>` cosine distance on pgvector)
- [ ] Hybrid search (Vector + PostgreSQL full-text search via Reciprocal Rank Fusion)
- [ ] GIN index for full-text search on chunk content

### Phase 6 — Query Router & Answer Engine
- [ ] Query Router LLM — classifies questions as STRUCTURED, SEMANTIC, or HYBRID
- [ ] SQL Query Generator — LLM generates read-only SQL on extraction JSONB
- [ ] RAG Answer Generator — embeds question → hybrid search → LLM answer with citations
- [ ] `/api/query` endpoint combining all routes
- [ ] Safety: read-only SQL validation, user scoping

### Phase 7 — React Frontend
- [ ] React Router with protected routes
- [ ] Auth pages (login/register) + AuthContext
- [ ] Dashboard with batch list
- [ ] Upload page with drag-and-drop
- [ ] Batch detail page with polling progress
- [ ] Document detail page with extraction viewer
- [ ] Ask Documents page (Q&A chat interface)
- [ ] Dark-first design system with glassmorphism

---

## Key Gaps Between Plan and Current Code

| Area | Plan Says | Current Code |
|------|-----------|--------------|
| **DB Schema** | Has `batchStatusEnum`, `documentTypeEnum`, `name` on users, `fileSizeBytes` as bigint | Simpler schema — missing batch status enum, document type enum, user name field |
| **Retrieval Strategy** | Uses per-field embedding retrieval with `findTopK` | Stub — just takes first 3 chunks, no embeddings |
| **Storage** | Interface-based with S3 support planned | Concrete `StorageService` class, local only |
| **Error handling** | `UnrecoverableError` for permanent failures, `RETRYING` status | Basic try/catch, only `FAILED` status |
| **Batch counters** | `totalDocuments`, `completedDocuments`, `failedDocuments` fields | No counter fields on batches table |
| **Drizzle config** | Uses `dialect: "postgresql"`, `url` | Uses older `driver: "pg"`, `connectionString` |
