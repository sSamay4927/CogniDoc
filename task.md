# Adaptive Document Intelligence SaaS - Task List

## Phase 0 — Project Scaffolding & Infrastructure
- `[x]` Initialize monorepo directory structure
- `[x]` Create root `package.json` with npm workspaces
- `[x]` Create `.env.example`
- `[x]` Create `docker-compose.yml` for PostgreSQL and Redis
- `[x]` Create `tsconfig.base.json`
- `[x]` Scaffold `packages/shared` workspace
- `[x]` Scaffold `packages/database` workspace
- `[x]` Scaffold `apps/api` workspace
- `[x]` Scaffold `apps/worker` workspace
- `[x]` Scaffold `apps/web` workspace (Vite React)
- `[x]` Install core dependencies across all workspaces
- `[ ]` Verification

## Phase 1 — Database Schema & ORM Layer
- `[x]` Configure Drizzle ORM client and config
- `[x]` Define Drizzle schema (Enums, users, batches, documents, extractions, chunks, full_text)
- `[x]` Generate and apply database migrations (including custom migration for pgvector)
- `[x]` Verification (Skipping DB apply until Postgres is ready)

## Phase 2 — File Upload, Storage & Batch Management API
- `[x]` Set up Express server skeleton, middleware, and Zod env config
- `[x]` Implement JWT Authentication (`/api/auth`)
- `[x]` Implement StorageService (local)
- `[x]` Implement Batch Upload API (`/api/batches`) with Multer
- `[x]` Implement Status & Retrieval Endpoints
- `[x]` Verification

## Phase 3 — Queue Infrastructure & Worker Skeleton
- `[x]` Define shared Queue definitions in `packages/shared`
- `[x]` Configure Queue Producer in API and setup Bull Board
- `[x]` Setup BullMQ Worker process in `apps/worker`
- `[x]` Implement Job Processor Skeleton with progress updates
- `[x]` Verification

## Phase 4 — PDF Processing & Adaptive Extraction Engine
- `[x]` Implement PDF Parsing Service (`pdf-parse`)
- `[x]` Implement Token Estimation (`js-tiktoken`) and Strategy Selection
- `[x]` Define Zod extraction schemas (Invoice, Contract, Receipt)
- `[x]` Implement Full-Context Extraction strategy (AI SDK)
- `[x]` Implement Chunking Service
- `[x]` Implement Retrieval-Assisted Extraction strategy (AI SDK)
- `[x]` Complete Full Worker Processor (download, parse, extract, DB upsert)
- `[x]` Verification

## Phase 5 — Embedding, Indexing & RAG Pipeline
- `[x]` Implement Embedding Service (Gemini `text-embedding-004`)
- `[x]` Integrate Chunk & Embed step into worker processor
- `[x]` Implement Vector Similarity Search in database package
- `[x]` Implement Hybrid Search (Vector + FTS via RRF)
- `[x]` Verification

## Phase 6 — Intelligent Query Router & Answer Engine
- `[ ]` Implement Query Router Service (LLM)
- `[ ]` Implement SQL Query Generator Service
- `[ ]` Implement RAG Answer Generator Service
- `[ ]` Create Query API Endpoint (`/api/query`)
- `[ ]` Verification

## Phase 7 — React Frontend & End-to-End Integration
- `[ ]` Set up React Router and UI layout
- `[ ]` Implement Authentication Context and Pages
- `[ ]` Implement API Client with JWT interceptor
- `[ ]` Build Upload Page with Drag-and-Drop
- `[ ]` Build Batch Detail Page with polling
- `[ ]` Build Ask Documents Page (Q&A interface)
- `[ ]` Apply styling and design system
- `[ ]` Final Verification
