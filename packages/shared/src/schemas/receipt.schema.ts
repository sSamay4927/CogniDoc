import { z } from 'zod';

export const ReceiptSchema = z.object({
  merchantName: z.string().describe("Name of the merchant or store"),
  date: z.string().optional().describe("Date of the receipt"),
  totalAmount: z.number().describe("Total amount paid"),
  paymentMethod: z.string().optional().describe("Method of payment (e.g. Visa, Cash)"),
  items: z.array(z.string()).optional().describe("Brief list of items purchased")
});

export type Receipt = z.infer<typeof ReceiptSchema>;
