const { query } = require("./db");
const bcrypt = require("bcryptjs");

const handler = async (req, res) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");

  if (req.method === "OPTIONS") {
    return res.status(200).end();
  }

  if (req.method !== "POST") {
    return res
      .status(405)
      .json({ success: false, error: "Method not allowed" });
  }

  const { email, password } = req.body || {};

  if (!email || !password) {
    return res
      .status(400)
      .json({ success: false, error: "Email and password required" });
  }

  try {
    // Get admin user
    const result = await query(
      "SELECT id, email, password_hash FROM admin_users WHERE email = $1 AND is_active = true",
      [email],
    );

    if (result.rows.length === 0) {
      return res
        .status(401)
        .json({ success: false, error: "Invalid credentials" });
    }

    const admin = result.rows[0];

    // Verify password
    const isValid = await bcrypt.compare(password, admin.password_hash);

    if (!isValid) {
      return res
        .status(401)
        .json({ success: false, error: "Invalid credentials" });
    }

    // Generate session token
    const sessionToken = require("crypto").randomBytes(32).toString("hex");
    const expiresAt = new Date();
    expiresAt.setHours(expiresAt.getHours() + 24);

    // Store session
    await query(
      `INSERT INTO admin_sessions (admin_id, session_token, expires_at, ip_address, user_agent)
             VALUES ($1, $2, $3, $4, $5)`,
      [
        admin.id,
        sessionToken,
        expiresAt,
        req.headers["x-forwarded-for"] || req.socket.remoteAddress,
        req.headers["user-agent"],
      ],
    );

    // Update last login
    await query("UPDATE admin_users SET last_login = NOW() WHERE id = $1", [
      admin.id,
    ]);

    return res.status(200).json({
      success: true,
      token: sessionToken,
      email: admin.email,
    });
  } catch (error) {
    console.error("Login error:", error);
    return res.status(500).json({ success: false, error: "Database error" });
  }
};

// module.exports = { handler };
module.exports = handler;
