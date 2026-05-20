const { Pool } = require("pg");

let pool = null;
let retryCount = 0;
const MAX_RETRIES = 3;

function getPool() {
  if (!pool) {
    let config;

    if (process.env.DATABASE_URL) {
      config = {
        connectionString: process.env.DATABASE_URL,
        ssl: { rejectUnauthorized: false },
        max: 10, // Reduce max connections
        idleTimeoutMillis: 30000,
        connectionTimeoutMillis: 10000, // 10 second timeout
        keepAlive: true,
        keepAliveInitialDelayMillis: 0,
      };
      console.log("📊 Using DATABASE_URL connection");
    } else {
      config = {
        host: process.env.DB_HOST || "localhost",
        port: parseInt(process.env.DB_PORT) || 5432,
        database: process.env.DB_NAME || "atech_va",
        user: process.env.DB_USER || "postgres",
        password: process.env.DB_PASSWORD,
        ssl: false,
        max: 10,
        idleTimeoutMillis: 30000,
        connectionTimeoutMillis: 10000,
        keepAlive: true,
        keepAliveInitialDelayMillis: 0,
      };
      console.log("📊 Using individual connection parameters");
    }

    pool = new Pool(config);

    // Handle pool errors
    pool.on("error", (err) => {
      console.error("❌ Unexpected pool error:", err.message);
    });

    pool.on("connect", () => {
      console.log("✅ Database connected successfully");
      retryCount = 0; // Reset retry count on successful connection
    });

    // Test connection on creation
    pool.connect((err, client, release) => {
      if (err) {
        console.error("❌ Initial database connection failed:", err.message);
        console.log("🔄 Will retry on next query...");
      } else {
        console.log("✅ Database pool ready");
        release();
      }
    });
  }
  return pool;
}

async function query(text, params, retry = true) {
  const client = getPool();
  if (!client) {
    throw new Error("Database not configured");
  }

  const start = Date.now();
  try {
    const res = await client.query(text, params);
    const duration = Date.now() - start;
    if (duration > 1000) {
      console.warn("⚠️ Slow query:", {
        text: text.substring(0, 100),
        duration,
      });
    }
    return res;
  } catch (error) {
    console.error("❌ Query error:", error.message);

    // Retry logic for connection errors
    if (
      retry &&
      (error.message.includes("timeout") ||
        error.message.includes("terminated"))
    ) {
      if (retryCount < MAX_RETRIES) {
        retryCount++;
        console.log(`🔄 Retrying query (${retryCount}/${MAX_RETRIES})...`);
        // Wait 1 second before retry
        await new Promise((resolve) => setTimeout(resolve, 1000));
        return query(text, params, false); // Retry once
      }
    }

    throw error;
  }
}

async function getClient() {
  const client = await getPool().connect();
  return client;
}

// Function to testa connection
async function testConnection() {
  try {
    const result = await query("SELECT NOW() as time", [], false);
    console.log("✅ Database test successful:", result.rows[0].time);
    return true;
  } catch (error) {
    console.error("❌ Database test failed:", error.message);
    return false;
  }
}

module.exports = { query, getClient, getPool, testConnection };
