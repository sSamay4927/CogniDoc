import { z } from 'zod';

export const InvoiceSchema = z.object({
  invoiceNumber: z.string().optional().describe("The unique invoice number"),
  vendorName: z.string().describe("Name of the vendor or company issuing the invoice"),
  date: z.string().optional().describe("Date of the invoice in ISO format if possible"),
  subtotal: z.number().optional().describe("Total amount before taxes"),
  taxAmount: z.number().optional().describe("Total tax amount"),
  totalAmount: z.number().describe("Final total amount including taxes"),
  lineItems: z.array(z.object({
    description: z.string(),
    quantity: z.number().optional(),
    unitPrice: z.number().optional(),
    total: z.number().optional()
  })).optional().describe("List of items purchased")
});

export type Invoice = z.infer<typeof InvoiceSchema>;
