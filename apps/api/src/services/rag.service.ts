import { generateText } from 'ai';
import { createGoogleGenerativeAI } from '@ai-sdk/google';
import { generateEmbedding } from './embedding.service.js';
import { hybridSearch } from '@docintel/database/queries/hybridSearch.js';
import { env } from '../env.js';

const google = createGoogleGenerativeAI({
  apiKey: env.GOOGLE_GENERATIVE_AI_API_KEY,
});

export interface RagSource {
  fileName: string;
  pageNumber: number | null;
  excerpt: string;
}

export interface RagResult {
  answer: string;
  sources: RagSource[];
}

/**
 * Retrieval-Augmented Generation (RAG) Engine.
 * 
 * When the Query Router decides a question is "SEMANTIC" (e.g., "What is the penalty 
 * for late termination in the Acme contract?"), this service takes over.
 * 
 * It converts the user's question into a vector, finds the most relevant paragraphs 
 * from their uploaded documents using Hybrid Search (Vector + FTS), and feeds those 
 * paragraphs to the LLM to generate a plain-English answer with citations.
 * 
 * @param question - The user's natural language input
 * @param userId - Security boundary to ensure they only query their own files
 * @param db - Drizzle ORM instance
 * @returns An object containing the generated markdown answer and a list of sources
 */
export async function generateRagAnswer(
  question: string,
  userId: string,
  db: any
): Promise<RagResult> {
  // 1. Query Vectorization
  // We must convert the natural language question into the exact same 768-dimensional
  // mathematical space that the document chunks were embedded into during Step 8 of processing.
  const queryEmbedding = await generateEmbedding(question);

  // 2. Database Retrieval
  // We use `hybridSearch` (Cosine Distance + PostgreSQL tsvector) to find the most relevant
  // chunks. We cap this at 8 chunks (~4000 tokens) to ensure the LLM focuses only on the 
  // highest-signal text and doesn't get confused by massive walls of irrelevant data.
  const relevantChunks = await hybridSearch(db, queryEmbedding, question, userId, 8);

  if (!relevantChunks || relevantChunks.length === 0) {
    return {
      answer: "I couldn't find any relevant information in your documents to answer this question.",
      sources: [],
    };
  }

  // 3. Prompt Assembly (Context Injection)
  // We stitch the retrieved chunks into a single string. Crucially, we prefix each chunk 
  // with a [Source N] identifier. This allows the LLM to explicitly cite where it found 
  // the information, reducing hallucinations.
  const context = relevantChunks
    .map((chunk: any, i: number) =>
      `[Source ${i + 1}: ${chunk.fileName || 'Unknown File'}, Page ${chunk.pageNumber || 'Unknown'}]\n${chunk.content}`
    )
    .join('\n\n---\n\n');

  // 4. Answer Generation
  // We use a strict System Prompt telling the model to act as a grounded Q&A bot.
  // It is explicitly told to fail gracefully rather than guess if the answer isn't 
  // in the provided excerpts.
  const { text } = await generateText({
    model: google('models/gemini-1.5-flash'),
    system: `You are a document Q&A assistant. Answer the user's question based
ONLY on the provided document excerpts. If the answer cannot be found in the
excerpts, say so clearly. Always cite your sources using [Source N] notation in your response.`,
    prompt: `Question: ${question}\n\nDocument excerpts:\n\n${context}`,
  });

  // 5. Source Truncation & Return
  // We return a truncated preview of the chunks (200 chars) so the Frontend UI
  // can display clickable citation cards alongside the markdown answer.
  return {
    answer: text.trim(),
    sources: relevantChunks.map((chunk: any) => ({
      fileName: chunk.fileName || 'Unknown',
      pageNumber: chunk.pageNumber || null,
      excerpt: (chunk.content || '').substring(0, 200) + '...',
    })),
  };
}
