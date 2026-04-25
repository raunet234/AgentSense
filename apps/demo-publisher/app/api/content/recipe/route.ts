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
    title: "Classic Cacio e Pepe — The 3-Ingredient Pasta That Chefs Swear By",
    body: `Ingredients (serves 2):\n- 200g spaghetti or tonnarelli\n- 60g Pecorino Romano, finely grated\n- 30g Parmesan, finely grated\n- 2 tsp coarsely ground black pepper\n\nMethod:\n1. Cook pasta until 2 minutes before al dente. Reserve 1 cup pasta water.\n2. Toast pepper in a dry pan 1 minute.\n3. Add ½ cup pasta water and reduce slightly.\n4. Add drained pasta and toss off heat.\n5. Add cheese gradually with pasta water to form creamy sauce.\n6. Serve immediately with extra Pecorino.`,
    author: "TechBlog Demo",
    publishedAt: "2025-02-20",
  })
);

export const GET = gate;
