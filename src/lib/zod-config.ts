import { z } from 'zod';

if (typeof window !== 'undefined') {
  // Disable Zod JIT probe in browsers so strict CSP (no unsafe-eval) never logs a violation.
  z.config({ jitless: true });
}
