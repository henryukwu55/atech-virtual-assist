const express = require("express");
const crypto = require("crypto");
const { query } = require("../api/db");

const router = express.Router();

// VALIDATE CODE ENDPOINT (for user entry)
router.post("/validate", async (req, res) => {
  const { code } = req.body;
  console.log("📝 POST /api/codes/validate - Code:", code);

  if (!code) {
    return res.status(400).json({ error: "No code provided" });
  }

  try {
    const cleanCode = code.trim().toUpperCase();
    console.log("🔍 Validating code:", cleanCode);

    // Add timeout to the query
    const result = await Promise.race([
      query(
        `SELECT id, code, duration_seconds, expires_at, is_used 
         FROM access_codes 
         WHERE code = $1`,
        [cleanCode],
      ),
      new Promise((_, reject) =>
        setTimeout(() => reject(new Error("Database query timeout")), 15000),
      ),
    ]);

    if (result.rows.length === 0) {
      return res.status(401).json({ error: "Invalid code" });
    }

    const codeData = result.rows[0];
    console.log("📊 Code data:", {
      id: codeData.id,
      duration: codeData.duration_seconds,
      is_used: codeData.is_used,
    });

    if (codeData.is_used) {
      return res.status(401).json({ error: "Code already used" });
    }

    if (new Date() > new Date(codeData.expires_at)) {
      return res.status(401).json({ error: "Code expired" });
    }

    // Generate session token
    const sessionToken = crypto.randomBytes(32).toString("hex");

    // Mark code as used
    await query(
      `UPDATE access_codes 
       SET is_used = true, used_at = NOW(), used_by_ip = $1 
       WHERE id = $2`,
      [req.ip, codeData.id],
    );

    // Create user session
    const sessionResult = await query(
      `INSERT INTO user_sessions (access_code_id, session_token, ip_address, user_agent)
       VALUES ($1, $2, $3, $4)
       RETURNING id`,
      [codeData.id, sessionToken, req.ip, req.headers["user-agent"]],
    );

    // Track analytics (non-blocking, don't wait for result)
    query(
      `INSERT INTO analytics_events (event_type, access_code_id, user_session_id, duration_value, ip_address)
       VALUES ($1, $2, $3, $4, $5)`,
      [
        "session_start",
        codeData.id,
        sessionResult.rows[0].id,
        codeData.duration_seconds,
        req.ip,
      ],
    ).catch((err) => console.error("Analytics error:", err.message));

    console.log("✅ Session validated for code:", cleanCode);

    res.json({
      session_token: sessionToken,
      duration_seconds: codeData.duration_seconds,
    });
  } catch (error) {
    console.error("Validation error:", error);

    // Send appropriate error message
    if (error.message.includes("timeout")) {
      res
        .status(503)
        .json({ error: "Database connection timeout. Please try again." });
    } else {
      res.status(500).json({ error: "Server error. Please try again." });
    }
  }
});

// END SESSION ENDPOINT
router.post("/end-session", async (req, res) => {
  const { session_token, duration_used, ended_reason } = req.body;
  console.log("📝 POST /api/codes/end-session");

  if (!session_token) {
    return res.status(400).json({ error: "No session token" });
  }

  try {
    const result = await query(
      `UPDATE user_sessions 
       SET ended_at = NOW(), duration_used = $1, ended_reason = $2
       WHERE session_token = $3
       RETURNING access_code_id`,
      [duration_used, ended_reason, session_token],
    );

    if (result.rows.length > 0) {
      // Non-blocking analytics
      query(
        `INSERT INTO analytics_events (event_type, access_code_id, duration_value, ip_address, metadata)
         VALUES ($1, $2, $3, $4, $5)`,
        [
          "session_end",
          result.rows[0].access_code_id,
          duration_used,
          req.ip,
          JSON.stringify({ reason: ended_reason }),
        ],
      ).catch((err) => console.error("Analytics error:", err.message));
    }

    res.json({ success: true });
  } catch (error) {
    console.error("End session error:", error);
    res.status(500).json({ error: "Server error" });
  }
});

// GENERATE new access code
router.post("/generate", async (req, res) => {
  const { duration_seconds } = req.body;
  console.log("📝 POST /api/codes/generate - Duration:", duration_seconds);

  if (!duration_seconds || duration_seconds < 10 || duration_seconds > 86400) {
    return res
      .status(400)
      .json({ error: "Invalid duration (10-86400 seconds)" });
  }

  try {
    // Generate unique code
    let code;
    let isUnique = false;
    let attempts = 0;

    while (!isUnique && attempts < 10) {
      const random = Math.random().toString(36).substring(2, 7).toUpperCase();
      code = `AT-${random}`;
      const existing = await query(
        "SELECT id FROM access_codes WHERE code = $1",
        [code],
      );
      if (existing.rows.length === 0) isUnique = true;
      attempts++;
    }

    if (!isUnique) {
      return res.status(500).json({ error: "Failed to generate unique code" });
    }

    const expiresAt = new Date();
    expiresAt.setHours(expiresAt.getHours() + 24);

    const result = await query(
      `INSERT INTO access_codes (code, duration_seconds, created_by, expires_at)
       VALUES ($1, $2, $3, $4)
       RETURNING id, code, duration_seconds`,
      [code, duration_seconds, 1, expiresAt],
    );

    // Non-blocking analytics
    query(
      `INSERT INTO analytics_events (event_type, access_code_id, duration_value, ip_address)
       VALUES ($1, $2, $3, $4)`,
      ["code_generated", result.rows[0].id, duration_seconds, req.ip],
    ).catch((err) => console.error("Analytics error:", err.message));

    console.log("✅ Code generated:", code);
    res.json({
      code: result.rows[0].code,
      duration_seconds: result.rows[0].duration_seconds,
    });
  } catch (error) {
    console.error("Generate code error:", error);
    res.status(500).json({ error: "Database error: " + error.message });
  }
});

// GET all access codes
router.get("/", async (req, res) => {
  console.log("📝 GET /api/codes");
  try {
    const result = await query(`
      SELECT 
        c.*,
        COUNT(us.id) as session_count
      FROM access_codes c
      LEFT JOIN user_sessions us ON c.id = us.access_code_id
      GROUP BY c.id
      ORDER BY c.created_at DESC
      LIMIT 100
    `);
    res.json(result.rows);
  } catch (error) {
    console.error("Get codes error:", error);
    res.status(500).json({ error: "Database error" });
  }
});

module.exports = router;
