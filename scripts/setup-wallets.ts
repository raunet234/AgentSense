import {
  initiateDeveloperControlledWalletsClient,
} from "@circle-fin/developer-controlled-wallets";
import * as fs from "fs";
import * as path from "path";
import * as crypto from "crypto";

// Load root .env (tsx doesn't auto-load .env files)
function loadEnv(envPath: string) {
  if (!fs.existsSync(envPath)) return;
  for (const line of fs.readFileSync(envPath, "utf-8").split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    const value = trimmed.slice(eq + 1).trim().replace(/^["']|["']$/g, "");
    if (key && !process.env[key]) process.env[key] = value;
  }
}
loadEnv(path.join(process.cwd(), ".env"));

const CIRCLE_API_KEY = process.env.CIRCLE_API_KEY!;
const CIRCLE_ENTITY_SECRET = process.env.CIRCLE_ENTITY_SECRET!;

if (!CIRCLE_API_KEY || !CIRCLE_ENTITY_SECRET) {
  console.error("Set CIRCLE_API_KEY and CIRCLE_ENTITY_SECRET in root .env first");
  process.exit(1);
}

async function main() {
  const client = initiateDeveloperControlledWalletsClient({
    apiKey: CIRCLE_API_KEY,
    entitySecret: CIRCLE_ENTITY_SECRET,
  });

  console.log("Creating AgentSense wallet set on Arc Testnet...");

  // Create a wallet set for all AgentSense wallets
  const walletSetRes = await client.createWalletSet({ name: "AgentSense Demo" });
  const walletSetId = walletSetRes.data!.walletSet!.id!;
  console.log(`Wallet set created: ${walletSetId}`);

  // Create three wallets: agent, publisher, facilitator
  const walletsRes = await client.createWallets({
    walletSetId,
    blockchains: ["ARC-TESTNET"],
    count: 3,
    accountType: "EOA",
  });

  const wallets = walletsRes.data!.wallets!;
  const [agentWallet, publisherWallet, facilitatorWallet] = wallets;

  console.log(`\nWallets created:`);
  console.log(`  Agent:       ${agentWallet.address}`);
  console.log(`  Publisher:   ${publisherWallet.address}`);
  console.log(`  Facilitator: ${facilitatorWallet.address}`);

  // Save wallet info for reference (no secrets)
  const walletInfo = {
    walletSetId,
    agent: { id: agentWallet.id, address: agentWallet.address },
    publisher: { id: publisherWallet.id, address: publisherWallet.address },
    facilitator: { id: facilitatorWallet.id, address: facilitatorWallet.address },
  };

  fs.mkdirSync("output", { recursive: true });
  fs.writeFileSync("output/wallet-info.json", JSON.stringify(walletInfo, null, 2));
  console.log("\nWallet info saved to output/wallet-info.json");

  // Generate a signing key for the GatewayClient (EIP-3009 offchain authorization signing)
  // Distinct from the Circle-managed wallet key — used only for Circle Nanopayments signing
  const agentPaymentKey = "0x" + crypto.randomBytes(32).toString("hex");
  console.log(`\nAgent payment signing key generated (store securely)`);

  // Write env files for each app
  const facilitatorEnv = `FACILITATOR_PRIVATE_KEY=${agentPaymentKey}\nPORT=3000\n`;
  fs.writeFileSync(
    path.join("..", "arc-testnet-x402-facilitator", ".env"),
    facilitatorEnv
  );
  console.log("Written: ../arc-testnet-x402-facilitator/.env");

  const platformEnv = `PORT=3001\nFACILITATOR_URL=http://localhost:3000\n`;
  fs.mkdirSync("apps/platform", { recursive: true });
  fs.writeFileSync("apps/platform/.env.local", platformEnv);
  console.log("Written: apps/platform/.env.local");

  const publisherEnv = [
    `NEXT_PUBLIC_PLATFORM_URL=http://localhost:3001`,
    `FACILITATOR_URL=http://localhost:3000`,
    `PUBLISHER_WALLET=${publisherWallet.address}`,
    `PUBLISHER_CIRCLE_WALLET_ID=${publisherWallet.id}`,
    `PUBLISHER_ID=publisher_demo_1`,
  ].join("\n") + "\n";
  fs.mkdirSync("apps/demo-publisher", { recursive: true });
  fs.writeFileSync("apps/demo-publisher/.env.local", publisherEnv);
  console.log("Written: apps/demo-publisher/.env.local");

  const agentEnv = [
    `NEXT_PUBLIC_PLATFORM_URL=http://localhost:3001`,
    `AGENT_PAYMENT_KEY=${agentPaymentKey}`,
    `AGENT_CIRCLE_WALLET_ID=${agentWallet.id}`,
    `DEMO_PUBLISHER_URL=http://localhost:3002`,
  ].join("\n") + "\n";
  fs.mkdirSync("apps/demo-agent", { recursive: true });
  fs.writeFileSync("apps/demo-agent/.env.local", agentEnv);
  console.log("Written: apps/demo-agent/.env.local");

  console.log(`
╔══════════════════════════════════════════════════════╗
║  NEXT STEPS                                          ║
║  1. Fund all three wallets from faucet.circle.com    ║
║     (20 USDC per address, Arc Testnet)               ║
║  2. Deposit agent wallet into Gateway:               ║
║     Run demo-agent after funding                     ║
╚══════════════════════════════════════════════════════╝
  `);
}

main().catch(console.error);
