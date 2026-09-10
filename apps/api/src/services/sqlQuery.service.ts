import { generateText } from 'ai';
import { createGoogleGenerativeAI } from '@ai-sdk/google';
import { env } from '../env.js';

const google = createGoogleGenerativeAI({
  apiKey: env.GOOGLE_GENERATIVE_AI_API_KEY,
});

/**
 * Text-to-SQL Engine.
 * 
 * When the query router decides a user's question can be answered deterministically 
 * using extracted structured data (e.g., "What was our total tax paid in Q1?"), this 
 * service translates the natural language question into a PostgreSQL query.
 * 
 * We use `generateText` (instead of `generateObject`) because we are generating 
 * raw executable code, not a JSON payload.
 * 
 * @param question - The user's natural language input
 * @param sqlHint - A hint from the Query Router on what to target (e.g., "Sum total")
 * @param userId - Security boundary to ensure Row-Level-like isolation
 * @returns A raw SQL string
 */
export async function generateSqlQuery(
  question: string,
  sqlHint: string | undefined,
  userId: string
): Promise<string> {
  // We feed the LLM a highly constrained System Prompt. It includes the exact 
  // schema of the tables it is allowed to touch, and explicit instructions on 
  // how to query the dynamic `data_json` JSONB column.
  const { text } = await generateText({
    model: google('models/gemini-1.5-flash'),
    system: `You are a SQL query generator for a document extraction database.

Tables:
- documents (id, file_name, document_type, status, user_id, created_at)
- document_extractions (id, document_id, data_json JSONB)

The data_json column contains extracted fields as JSON. 
For invoices: invoiceNumber, vendor, invoiceDate, subtotal, tax, total
For contracts: title, parties, contractDate, terminationNoticeDays
For receipts: merchantName, receiptDate, total, paymentMethod

CRITICAL RULES:
1. Always filter by user_id = '${userId}' for security.
2. Use PostgreSQL JSONB operators: data_json->>'fieldName' for text,
   (data_json->>'fieldName')::numeric for numbers.
3. Return ONLY the SQL query, no explanation. Do not wrap in markdown \`\`\`sql blocks, just raw SQL.
4. Never use DELETE, UPDATE, DROP, ALTER, INSERT, or any mutation.
5. Always JOIN documents with document_extractions.
6. Only return a single SELECT query.`,
    prompt: `Question: ${question}\nHint: ${sqlHint || 'None'}`,
  });

  // LLMs have a tendency to wrap code outputs in Markdown backticks even when
  // explicitly told not to. This is a heuristic strip to ensure the SQL string 
  // can be passed directly to Drizzle's raw `sql` execution wrapper.
  let sql = text.trim();
  if (sql.startsWith('```sql')) sql = sql.substring(6);
  if (sql.startsWith('```')) sql = sql.substring(3);
  if (sql.endsWith('```')) sql = sql.substring(0, sql.length - 3);

  return sql.trim();
}

/**
 * Basic SQL Security Validator.
 * 
 * While the System Prompt instructs the LLM not to generate destructive queries, 
 * Prompt Injection is a real threat. A malicious user could ask:
 * "Drop the documents table".
 * 
 * If the LLM complies, this regex-based blocklist intercepts the query before 
 * it ever reaches the database driver. It ensures the query is strictly a `SELECT`.
 * 
 * Note: In a true production environment with zero-trust, this would be backed by 
 * a read-only PostgreSQL role at the database connection level.
 */
export function validateSqlQuery(sql: string): boolean {
  const upperSql = sql.toUpperCase();
  
  if (!upperSql.startsWith('SELECT')) return false;
  
  const forbiddenKeywords = ['UPDATE', 'DELETE', 'INSERT', 'DROP', 'ALTER', 'TRUNCATE', 'GRANT', 'REVOKE', 'EXEC'];
  for (const keyword of forbiddenKeywords) {
    // Check if the keyword exists as a whole word to avoid matching substrings
    const regex = new RegExp(`\\b${keyword}\\b`);
    if (regex.test(upperSql)) return false;
  }
  
  return true;
}
