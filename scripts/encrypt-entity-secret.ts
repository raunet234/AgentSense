import * as fs from "fs";
import * as path from "path";
import * as crypto from "crypto";
import * as https from "https";

// Load root .env manually (no dotenv dep needed)
function loadEnv(envPath: string): Record<string, string> {
  const env: Record<string, string> = {};
  if (!fs.existsSync(envPath)) return env;
  const lines = fs.readFileSync(envPath, "utf-8").split("\n");
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    const value = trimmed.slice(eq + 1).trim().replace(/^["']|["']$/g, "");
    if (key) env[key] = value;
  }
  return env;
}

const rootEnv = loadEnv(path.join(process.cwd(), ".env"));

const CIRCLE_API_KEY = process.env.CIRCLE_API_KEY ?? rootEnv["CIRCLE_API_KEY"];
const CIRCLE_ENTITY_SECRET = process.env.CIRCLE_ENTITY_SECRET ?? rootEnv["CIRCLE_ENTITY_SECRET"];

if (!CIRCLE_API_KEY) {
  console.error("Error: CIRCLE_API_KEY not found in environment or root .env");
  process.exit(1);
}
if (!CIRCLE_ENTITY_SECRET) {
  console.error("Error: CIRCLE_ENTITY_SECRET not found in root .env");
  process.exit(1);
}

function httpsGet(url: string, authHeader: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const req = https.get(
      url,
      { headers: { Authorization: `Bearer ${authHeader}` } },
      (res) => {
        let body = "";
        res.on("data", (chunk: Buffer) => (body += chunk.toString()));
        res.on("end", () => resolve(body));
      }
    );
    req.on("error", reject);
  });
}

async function main() {
  console.log("Fetching Circle entity public key...");

  const raw = await httpsGet(
    "https://api.circle.com/v1/w3s/config/entity/publicKey",
    CIRCLE_API_KEY!
  );

  const parsed = JSON.parse(raw) as { data?: { publicKey?: string }; message?: string };

  if (!parsed.data?.publicKey) {
    console.error("Failed to fetch public key:", raw);
    process.exit(1);
  }

  const publicKeyPem = parsed.data.publicKey;
  console.log("Public key received.");

  // Encrypt CIRCLE_ENTITY_SECRET with RSA-OAEP SHA-256
  // Circle requires the entity secret as a hex string (with or without 0x prefix)
  const entitySecretHex = CIRCLE_ENTITY_SECRET!.replace(/^0x/, "");
  const entitySecretBuffer = Buffer.from(entitySecretHex, "hex");

  if (entitySecretBuffer.length !== 32) {
    console.error(`Error: CIRCLE_ENTITY_SECRET must be 32 bytes (64 hex chars). Got ${entitySecretBuffer.length} bytes.`);
    process.exit(1);
  }

  const encrypted = crypto.publicEncrypt(
    {
      key: publicKeyPem,
      padding: crypto.constants.RSA_PKCS1_OAEP_PADDING,
      oaepHash: "sha256",
    },
    entitySecretBuffer
  );

  const ciphertext = encrypted.toString("base64");

  console.log("\n=== Encrypted Entity Secret (base64) ===");
  console.log(ciphertext);
  console.log("========================================\n");
  console.log("Copy this value and paste it into:");
  console.log("  console.circle.com → Developer-Controlled Wallets → Entity Secret Registration");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
