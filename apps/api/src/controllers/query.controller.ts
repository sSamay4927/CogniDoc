import { Response } from 'express';
import { AuthRequest } from '../middleware/auth.js';
import { db } from '@docintel/database';
import { routeQuery } from '../services/queryRouter.service.js';
import { generateSqlQuery, validateSqlQuery } from '../services/sqlQuery.service.js';
import { generateRagAnswer } from '../services/rag.service.js';
import { sql } from 'drizzle-orm';
import { DOCUMENT_TYPES } from '@docintel/shared';

/**
 * The primary Natural Language Query (NLQ) endpoint for the application.
 * 
 * This controller orchestrates the 'Agentic' portion of the pipeline. Instead of 
 * blindly throwing every question at a Vector Database, it uses a multi-agent approach:
 * 1. Router Agent evaluates intent.
 * 2. It branches to either a Text-to-SQL Agent (for structured queries) or a RAG Agent
 *    (for semantic queries), or both.
 * 3. It aggregates the results and returns a unified response to the frontend.
 * 
 * @route POST /api/queries
 */
export const handleQuery = async (req: AuthRequest, res: Response) => {
  try {
    const { question } = req.body;
    // Security: Extract UserID from the verified JWT. 
    // This is passed down to EVERY database/vector query to enforce tenant isolation.
    const userId = req.user!.userId;

    if (!question || typeof question !== 'string') {
      return res.status(400).json({ success: false, error: 'Question is required' });
    }

    // ── Phase 1: Intent Routing ──
    // Ask the fast LLM (Gemini Flash) to classify the user's intent based on the 
    // available structured schemas we possess.
    const routeDecision = await routeQuery(question, [...DOCUMENT_TYPES]);
    const { route, reasoning, sqlHint } = routeDecision;

    let answer = '';
    let sources: any[] = [];
    let sqlQueryGenerated = null;
    let sqlResultData = null;

    // ── Phase 2: Execution ──
    switch (route) {
      case 'STRUCTURED': {
        // The user asked a deterministic question (e.g. "Total tax in 2023").
        // Generate a raw SQL string to query the `document_extractions` table.
        const sqlQuery = await generateSqlQuery(question, sqlHint, userId);
        sqlQueryGenerated = sqlQuery;

        // Security check: Block any destructive queries
        if (!validateSqlQuery(sqlQuery)) {
          return res.status(400).json({ 
            success: false, 
            error: 'Generated SQL query was invalid or contained forbidden operations.',
            route,
            reasoning
          });
        }

        try {
          // Execute the raw SQL using Drizzle's escape hatch
          const result = await db.execute(sql.raw(sqlQuery));
          sqlResultData = result.rows || result;
          
          if (!sqlResultData || (Array.isArray(sqlResultData) && sqlResultData.length === 0)) {
             answer = 'No matching data found in your documents.';
          } else {
             // For structured data, we just stringify the JSON payload.
             // In a more advanced implementation, we would pass this JSON *back* to 
             // the LLM and ask it to format a nice prose summary.
             answer = JSON.stringify(sqlResultData, null, 2);
          }
        } catch (e: any) {
          console.error('SQL Execution error:', e);
          answer = `Failed to execute structured query: ${e.message}`;
        }
        break;
      }

      case 'SEMANTIC': {
        // The user asked a conceptual/fuzzy question (e.g. "What happens if I terminate early?").
        // Fall back to standard RAG against the pgvector chunks.
        const ragResult = await generateRagAnswer(question, userId, db);
        answer = ragResult.answer;
        sources = ragResult.sources;
        break;
      }

      case 'HYBRID': {
        // The user asked a complex question requiring both structured data AND semantic context.
        // We execute both agents in parallel to save time.
        const [sqlQuery, ragResult] = await Promise.all([
          generateSqlQuery(question, sqlHint, userId),
          generateRagAnswer(question, userId, db),
        ]);
        
        sqlQueryGenerated = sqlQuery;
        
        if (validateSqlQuery(sqlQuery)) {
           try {
             const result = await db.execute(sql.raw(sqlQuery));
             sqlResultData = result.rows || result;
           } catch (e: any) {
             console.error('Hybrid SQL Execution error:', e);
           }
        }

        // We treat the natural language RAG output as the primary conversational answer,
        // and append the raw structured JSON blocks to the end as supplementary data.
        answer = ragResult.answer;
        if (sqlResultData && Array.isArray(sqlResultData) && sqlResultData.length > 0) {
           answer += '\n\n**Structured Data Found:**\n```json\n' + JSON.stringify(sqlResultData, null, 2) + '\n```';
        }
        sources = ragResult.sources;
        break;
      }
    }

    // ── Phase 3: Response Assembly ──
    res.json({
      success: true,
      question,
      route,
      routeReasoning: reasoning, // Helps the user understand *why* the AI answered the way it did
      answer,
      sources,
      _debug: {
        sqlQuery: sqlQueryGenerated,
      }
    });

  } catch (err: any) {
    console.error('[Query Controller] Error:', err);
    res.status(500).json({ success: false, error: 'Failed to process query' });
  }
};
