import { agentGate } from "@agentsense/middleware";

const gate = agentGate(
  {
    wallet: process.env.PUBLISHER_WALLET!,
    publisherId: process.env.PUBLISHER_ID ?? "publisher_demo_1",
    pricePerQuery: 0.01,
    platformUrl: process.env.NEXT_PUBLIC_PLATFORM_URL ?? "http://localhost:3001",
    facilitatorUrl: process.env.FACILITATOR_URL ?? "http://localhost:4000",
  },
  async () => ({
    title: "10 JavaScript Tips Every Developer Should Know in 2025",
    body: `JavaScript continues to evolve rapidly. Here are 10 essential tips:\n\n1. Use optional chaining (?.) to safely access nested properties.\n2. Leverage nullish coalescing (??) instead of || for default values.\n3. Array destructuring with default values keeps code clean.\n4. Use Promise.allSettled() when you need all results regardless of failures.\n5. WeakMap and WeakSet enable memory-friendly caching patterns.\n6. Template literals with tagged templates allow DSL construction.\n7. Proxy objects enable reactive data patterns without frameworks.\n8. Use structuredClone() for deep object cloning.\n9. AbortController lets you cancel fetch requests cleanly.\n10. Web Workers move CPU-intensive tasks off the main thread.`,
    author: "TechBlog Demo",
    publishedAt: "2025-01-15",
  })
);

export const GET = gate;
