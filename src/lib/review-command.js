import { z } from "zod";
const version = { appealId: z.string().min(1).max(128), version: z.string().min(1).max(128) };
export const reviewCommand = z.discriminatedUnion("command", [
  z.object({ ...version, command: z.literal("approve"), text: z.string().trim().min(1).max(20000) }).strict(),
  z.object({ ...version, command: z.literal("reject") }).strict(),
  z.object({ ...version, command: z.literal("reopen") }).strict(),
  z.object({ ...version, command: z.literal("simulate") }).strict(),
  z
    .object({
      ...version,
      command: z.literal("resolve"),
      outcome: z.enum(["overturned", "upheld"]),
      recovered: z.number().finite().nonnegative().multipleOf(0.01),
    })
    .strict(),
]);
