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
    title: "React Best Practices for 2025: What the Top Teams Are Doing",
    body: `1. Embrace Server Components by default — move state down to the leaves.\n2. Use 'use client' surgically; most UI can be server-rendered.\n3. Colocate data fetching with the component that needs it.\n4. Replace useEffect data fetching with React Query or SWR.\n5. Prefer composition over prop drilling.\n6. Use Suspense boundaries for loading states.\n7. Avoid useEffect for derived state — compute during render.\n8. TypeScript strict mode catches 80% of runtime bugs at compile time.\n9. React.memo() only after profiling proves it helps.\n10. Test user behavior, not implementation details.`,
    author: "TechBlog Demo",
    publishedAt: "2025-03-01",
  })
);

export const GET = gate;
