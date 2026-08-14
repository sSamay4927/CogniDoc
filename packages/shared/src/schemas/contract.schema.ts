import { z } from 'zod';

export const ContractSchema = z.object({
  contractTitle: z.string().describe("Title or type of the contract"),
  parties: z.array(z.string()).describe("Names of all parties involved in the contract"),
  effectiveDate: z.string().optional().describe("Date when the contract goes into effect"),
  expirationDate: z.string().optional().describe("Date when the contract expires"),
  governingLaw: z.string().optional().describe("Jurisdiction governing the contract"),
  paymentTerms: z.string().optional().describe("Summary of payment terms if applicable"),
  keyObligations: z.array(z.string()).optional().describe("List of key obligations for the parties")
});

export type Contract = z.infer<typeof ContractSchema>;
