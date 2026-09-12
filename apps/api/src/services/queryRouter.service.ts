import { generateObject } from 'ai';
import { createGoogleGenerativeAI } from '@ai-sdk/google';
import { z } from 'zod';
import { env } from '../env.js';

const google = createGoogleGenerativeAI({
  apiKey: env.GOOGLE_GENERATIVE_AI_API_KEY,
});

/**
 * Defines the strict output structure we expect from the LLM Router.
 * 
 * - `route`: The execution path to take (SQL, Vector, or Both).
 * - `reasoning`: Chain-of-thought prompt engineering. Forcing the LLM to explain 
 *   *why* it chose a route dramatically improves the accuracy of the `route` choice itself.
 * - `sqlHint`: If it chose SQL, it passes down context (like "filter by vendor_name = 'Stripe'")
 *   so the downstream Text-to-SQL engine has an easier time writing the actual query.
 */
export const RouteDecisionSchema = z.object({
  route: z.enum(['STRUCTURED', 'SEMANTIC', 'HYBRID']),
  reasoning: z.string().describe('Brief explanation of routing decision'),
  sqlHint: z.string().optional().describe('If STRUCTURED or HYBRID, a hint of what SQL to query'),
});

export type RouteDecision = z.infer<typeof RouteDecisionSchema>;

/**
 * Intelligent Query Router (Zero-Shot Classifier).
 * 
 * When a user types a natural language question (e.g., "How much did we spend on AWS last month?"
 * vs "What is the liability clause in the Acme contract?"), this function acts as the brain 
 * that figures out how to actually answer it.
 * 
 * It dynamically injects the `availableSchemas` (e.g., INVOICE, CONTRACT) into the system prompt,
 * allowing the LLM to know what structured data is actually available in the PostgreSQL database.
 * 
 * @param question - The raw natural language input from the user.
 * @param availableSchemas - An array of document types the user currently has access to.
 * @returns A structured routing decision dictating the next step in the pipeline.
 */
export async function routeQuery(
  question: string,
  availableSchemas: string[]
): Promise<RouteDecision> {
  const { object } = await generateObject({
    model: google('models/gemini-1.5-flash'), // Flash is perfect for fast routing decisions
    schema: RouteDecisionSchema,
    system: `You are a query router for a document intelligence system.

Given a user question, decide the best retrieval strategy:
- STRUCTURED: The question can be answered using structured extracted data 
  (amounts, dates, vendor names, counts, aggregations).
  Available schemas/types: ${availableSchemas.join(', ')}.
- SEMANTIC: The question requires understanding document content, clauses, 
  reasons, or contextual information not captured in structured fields.
- HYBRID: The question needs both structured data AND document content.

Provide reasoning and a sqlHint if STRUCTURED or HYBRID. The sqlHint should be a brief instruction on what to filter or aggregate.`,
    prompt: question,
  });

  return object;
}
