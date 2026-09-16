import pdfParse from 'pdf-parse';
import fs from 'fs/promises';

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

/**
 * Parses a physical PDF file from the local disk into plain text and page chunks.
 * 
 * This service executes a "Dual-Pass" parsing strategy to extract the highest fidelity
 * data possible. Standard `pdf-parse` only returns a single massive string, which destroys
 * page-level provenance (we wouldn't know what page a chunk came from). 
 * 
 * To fix this, we run `pdfParse` twice:
 * 1st Pass: Extracts the global metadata (author, title, total pages) and the full monolithic string.
 * 2nd Pass: Overrides the internal `pagerender` function to intercept the text buffer page-by-page,
 *           allowing us to map precise page numbers to text chunks.
 * 
 * @param filePath - The absolute path to the PDF on disk (usually inside the `uploads/` dir)
 * @returns A structured `ParsedDocument` containing both global text and page-level arrays.
 */
export const parsePdf = async (filePath: string): Promise<ParsedDocument> => {
  const dataBuffer = await fs.readFile(filePath);

  try {
    // 1st Pass: Get global document context and metadata.
    // This provides the fallback monolithic string used for full-context extraction.
    const data = await pdfParse(dataBuffer);

    // 2nd Pass: Page-level extraction
    const pages: ParsedPage[] = [];
    let currentPage = 0;

    await pdfParse(dataBuffer, {
      pagerender: async (pageData: any) => {
        currentPage++;
        try {
          const textContent = await pageData.getTextContent();
          
          // Concatenate all text items on the page into a single string.
          // Note: This naive join may lose some spatial formatting (like multi-column layouts),
          // but is sufficient for semantic chunking.
          const pageText = textContent.items
            .map((item: any) => item.str)
            .join(' ');

          pages.push({
            pageNumber: currentPage,
            text: pageText,
          });
        } catch {
          // Fault tolerance: If a specific page is corrupt (e.g., malformed font rendering),
          // we push an empty string to keep the page indices correctly aligned.
          pages.push({
            pageNumber: currentPage,
            text: '',
          });
        }
      },
    });

    // Fallback safeguard: If the pagerender hook failed entirely (e.g., due to a
    // weird PDF generator), we wrap the monolithic string from Pass 1 into a mock "Page 1".
    if (pages.length === 0) {
      pages.push({
        pageNumber: 1,
        text: data.text,
      });
    }

    return {
      text: data.text,
      pages,
      pageCount: data.numpages,
      metadata: data.info || {},
    };
  } catch (error) {
    console.error(`[PDF Service] Failed to parse PDF ${filePath}:`, error);
    throw new Error('PDF parsing failed. The file may be corrupt, password-protected, or not a valid PDF.');
  }
};
