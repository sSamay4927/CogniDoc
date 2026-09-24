import { generateObject } from 'ai';
import { createGoogleGenerativeAI } from '@ai-sdk/google';
import { InvoiceSchema, ContractSchema, ReceiptSchema } from '@docintel/shared';
import { env } from '../env.js';
import { z } from 'zod';

const google = createGoogleGenerativeAI({
  apiKey: env.GOOGLE_GENERATIVE_AI_API_KEY,
});

// We use Gemini 1.5 Flash for high-speed, cost-effective structured data extraction.
// Its 1M+ token context window is what makes the FULL_CONTEXT strategy possible.
const model = google('models/gemini-1.5-flash');

export interface ExtractionResult {
  type: string;
  data: any;
  usage: {
    inputTokens: number;
    outputTokens: number;
  };
}

/**
 * Heuristic Document Classifier.
 * 
 * Before we can extract structured data, we need to know what schema to ask for.
 * Instead of embedding the entire document just to classify it, we take the first
 * 2000 characters (which almost always contains the header, title, or letterhead)
 * and ask Gemini to route it to a known document type.
 * 
 * @param text - The raw text of the document
 * @returns 'INVOICE', 'CONTRACT', or 'RECEIPT'
 */
const classifyDocument = async (text: string): Promise<'INVOICE' | 'CONTRACT' | 'RECEIPT'> => {
  const preview = text.substring(0, 2000);

  const { object } = await generateObject({
    model,
    schema: z.object({ type: z.enum(['INVOICE', 'CONTRACT', 'RECEIPT']) }),
    prompt: `Classify the following document text into one of INVOICE, CONTRACT, or RECEIPT. Text:\n\n${preview}`
  });

  return object.type;
};

/**
 * Maps the classified document string to its corresponding Zod Schema.
 * These schemas are shared with the Frontend, ensuring end-to-end type safety.
 */
export function getSchemaForType(docType: string): z.ZodType<any, any, any> {
  switch (docType) {
    case 'INVOICE': return InvoiceSchema;
    case 'CONTRACT': return ContractSchema;
    case 'RECEIPT': return ReceiptSchema;
    default: return InvoiceSchema; // Fallback
  }
}

/**
 * Generates the specific System Prompt tailored to the document type.
 * This primes the LLM to look for specific patterns (e.g., Line Items vs Liability Clauses).
 */
export function getPromptForType(docType: string): string {
  switch (docType) {
    case 'INVOICE':
      return 'You are an expert at extracting structured data from invoices. Extract all relevant fields accurately.';
    case 'CONTRACT':
      return 'You are an expert at extracting structured data from contracts and legal agreements. Extract all relevant fields accurately.';
    case 'RECEIPT':
      return 'You are an expert at extracting structured data from receipts and purchase records. Extract all relevant fields accurately.';
    default:
      return 'You are an expert at extracting structured data from documents. Extract all relevant fields accurately.';
  }
}

/**
 * Executes the "Full-Context" extraction strategy.
 * 
 * This strategy is triggered when the estimated token count of a document is LESS THAN
 * the `MAX_FULL_CONTEXT_TOKENS` limit (e.g., 30,000 tokens). 
 * 
 * Mechanism:
 * It dumps the ENTIRE document text into the prompt at once. This is the most accurate 
 * method for extraction because the LLM sees the entire global context and can resolve 
 * cross-page references (e.g., an invoice total on page 3 referencing line items on page 1).
 * 
 * @param text - The complete monolithic string of the parsed PDF
 * @param providedDocType - Optional override if the document type is already known
 * @returns The structured JSON payload matching the Zod schema, plus billing metrics
 */
export const executeFullContextExtraction = async (
  text: string,
  providedDocType?: string
): Promise<ExtractionResult> => {
  
  // Step 1: Figure out what kind of document this is
  const docType = providedDocType || await classifyDocument(text);

  // Step 2: Grab the schema and prime the prompt
  const targetSchema = getSchemaForType(docType);
  const systemPrompt = getPromptForType(docType);

  // Step 3: Trigger Vercel AI SDK's generateObject
  // This automatically forces the Gemini API into "JSON Mode" and ensures
  // the output strictly adheres to the requested Zod schema.
  const { object, usage } = await generateObject({
    model,
    schema: targetSchema,
    system: systemPrompt,
    prompt: `Extract structured data from the following ${docType} document.\n\nDOCUMENT TEXT:\n${text}`
  });

  return {
    type: docType,
    data: object,
    usage: {
      inputTokens: usage?.promptTokens || 0,
      outputTokens: usage?.completionTokens || 0,
    },
  };
};
