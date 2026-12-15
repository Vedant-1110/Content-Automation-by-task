import { PrismaClient } from '@prisma/client';

export const prisma = new PrismaClient();

// Ensure BigInt values serialize cleanly to JSON strings/numbers
(BigInt.prototype as unknown as { toJSON: () => string }).toJSON = function () {
  return this.toString();
};
