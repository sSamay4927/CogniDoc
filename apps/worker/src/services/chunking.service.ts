import { estimateTokens } from './token.service.js';
import { CHUNK_SIZE_TOKENS, CHUNK_OVERLAP_TOKENS } from '@docintel/shared';
import type { ParsedPage } from './pdf.service.js';

export interface Chunk {
  text: string;
  pageNumber?: number;
  chunkIndex: number;
}

export interface ChunkOptions {
  chunkSize: number;   // Target size in tokens
  overlap: number;     // Overlap in tokens
}

/**
 * Splits parsed PDF pages into overlapping, semantic chunks.
 * 
 * Unlike naive string slicing which might cut a word or sentence in half (destroying
 * semantic meaning for the embedding model), this function uses "Sentence-Aware Chunking".
 * It splits the text by punctuation, estimates the token count of each sentence, 
 * and tightly packs them into chunks up to the `chunkSize` limit.
 * 
 * It also maintains page-level provenance, ensuring that when the RAG engine retrieves 
 * a chunk, it can accurately cite the source page number.
 * 
 * @param pages - Array of parsed pages from pdf-parse
 * @param options - Configuration for chunk size and overlap
 * @returns Array of metadata-rich Chunk objects
 */
export function createChunks(
  pages: ParsedPage[],
  options: ChunkOptions = { chunkSize: CHUNK_SIZE_TOKENS, overlap: CHUNK_OVERLAP_TOKENS }
): Chunk[] {
  const chunks: Chunk[] = [];
  let chunkIndex = 0;

  for (const page of pages) {
    if (!page.text || page.text.trim().length === 0) continue;

    // Split text into semantic boundary blocks (sentences)
    const sentences = splitIntoSentences(page.text);
    let currentChunk = '';
    let currentTokens = 0;

    for (const sentence of sentences) {
      const sentenceTokens = estimateTokens(sentence);

      // If adding this sentence exceeds the chunk limit, finalize the current chunk
      if (currentTokens + sentenceTokens > options.chunkSize && currentChunk.trim()) {
        chunks.push({
          text: currentChunk.trim(),
          pageNumber: page.pageNumber,
          chunkIndex: chunkIndex++,
        });

        // Initialize the next chunk with an overlap from the tail of the previous chunk.
        // This prevents context loss at the boundaries between chunks.
        const overlapText = getLastNTokens(currentChunk, options.overlap);
        currentChunk = overlapText + ' ' + sentence;
        currentTokens = estimateTokens(currentChunk);
      } else {
        currentChunk += ' ' + sentence;
        currentTokens += sentenceTokens;
      }
    }

    // Flush any remaining text at the end of the page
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

/**
 * Legacy utility wrapper for processing raw strings instead of parsed pages.
 * Maps the raw string into a mock page 1 before passing to `createChunks`.
 */
export const chunkText = (text: string, maxTokensPerChunk: number = CHUNK_SIZE_TOKENS, overlapTokens: number = CHUNK_OVERLAP_TOKENS): Chunk[] => {
  const pages: ParsedPage[] = [{ pageNumber: 1, text }];
  return createChunks(pages, { chunkSize: maxTokensPerChunk, overlap: overlapTokens });
};

/**
 * Helper to split text by common sentence-ending punctuation (`.`, `!`, `?`).
 * Retains the punctuation attached to the sentence using Regex matching.
 */
function splitIntoSentences(text: string): string[] {
  const sentences = text.match(/[^.!?]+[.!?]+/g);
  if (!sentences) return [text];
  return sentences.filter(s => s.trim().length > 0);
}

/**
 * Helper to extract the last N approximate tokens from a string.
 * Uses a rough heuristic (1 word ≈ 1.3 tokens) to avoid running the expensive
 * tiktoken encoder on every boundary slice.
 */
function getLastNTokens(text: string, n: number): string {
  const words = text.split(/\s+/);
  const wordCount = Math.ceil(n / 1.3);
  return words.slice(-wordCount).join(' ');
}
