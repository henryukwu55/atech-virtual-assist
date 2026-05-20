const { query } = require("./db");

const handler = async (req, res) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");

  if (req.method === "OPTIONS") {
    return res.status(200).end();
  }

  const authHeader = req.headers.authorization;
  const sessionToken = authHeader ? authHeader.replace("Bearer ", "") : null;
  const { duration_seconds } = req.body || {};

  if (!sessionToken) {
    return res.status(401).json({ success: false, error: "No session token" });
  }

  if (!duration_seconds || duration_seconds < 10 || duration_seconds > 86400) {
    return res
      .status(400)
      .json({ success: false, error: "Invalid duration (10-86400 seconds)" });
  }

  try {
    // Verify admin session
    const adminCheck = await query(
      `SELECT admin_id FROM admin_sessions 
             WHERE session_token = $1 AND is_valid = true AND expires_at > NOW()`,
      [sessionToken],
    );

    if (adminCheck.rows.length === 0) {
      return res
        .status(401)
        .json({ success: false, error: "Invalid or expired session" });
    }

    const adminId = adminCheck.rows[0].admin_id;

    // Generate unique code
    let code;
    let isUnique = false;
    let attempts = 0;

    while (!isUnique && attempts < 10) {
      code = "AT-" + Math.random().toString(36).substring(2, 7).toUpperCase();
      const existing = await query(
        "SELECT id FROM access_codes WHERE code = $1",
        [code],
      );
      if (existing.rows.length === 0) isUnique = true;
      attempts++;
    }

    if (!isUnique) {
      return res
        .status(500)
        .json({ success: false, error: "Failed to generate unique code" });
    }

    // Calculate expiry (24 hours from now)
    const expiresAt = new Date();
    expiresAt.setHours(expiresAt.getHours() + 24);

    // Insert code
    const result = await query(
      `INSERT INTO access_codes (code, duration_seconds, created_by, expires_at)
             VALUES ($1, $2, $3, $4)
             RETURNING code, duration_seconds, created_at, expires_at`,
      [code, duration_seconds, adminId, expiresAt],
    );

    // Track analytics event
    await query(
      `INSERT INTO analytics_events (event_type, access_code_id, duration_value, ip_address)
             VALUES ($1, $2, $3, $4)`,
      [
        "code_generated",
        result.rows[0].id,
        duration_seconds,
        req.headers["x-forwarded-for"] || req.socket.remoteAddress,
      ],
    );

    return res.status(200).json({
      success: true,
      code: result.rows[0].code,
      duration_seconds: result.rows[0].duration_seconds,
    });
  } catch (error) {
    console.error("Generate code error:", error);
    return res.status(500).json({ success: false, error: "Database error" });
  }
};

// module.exports = { handler };
module.exports = handler;
