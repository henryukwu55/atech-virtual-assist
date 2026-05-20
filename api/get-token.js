const { query } = require("./db");
const crypto = require("crypto");

const PERSONA_CONFIG = {
  name: "Cara",
  avatarId: "30fa96d0-26c4-4e55-94a0-517025942e18",
  voiceId: "6bfbe25a-979d-40f3-a92b-5394170af54b",
  llmId: "a7cf662c-2ace-4de1-a21e-ef0fbf144bb7",
  systemPrompt:
    "You are Cara, a helpful and friendly AI assistant. Keep your responses conversational and concise.",
  voiceDetectionOptions: {
    endOfSpeechSensitivity: 0.5,
    silenceBeforeSkipTurnSeconds: 8,
    silenceBeforeSessionEndSeconds: 60,
    silenceBeforeAutoEndTurnSeconds: 2,
    speechEnhancementLevel: 0.9,
  },
};

const handler = async (req, res) => {
  // Set CORS headers
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");

  // Handle preflight requests
  if (req.method === "OPTIONS") {
    return res.status(200).end();
  }

  // Only allow POST requests
  if (req.method !== "POST") {
    return res
      .status(405)
      .json({ success: false, error: "Method not allowed" });
  }

  const { code } = req.body || {};

  console.log("📝 [get-token] Received code:", code);

  // Validate code presence
  if (!code) {
    return res.status(400).json({ success: false, error: "No code provided" });
  }

  try {
    // Clean the code - remove spaces and convert to uppercase
    const cleanCode = code.trim().toUpperCase();
    console.log("🔍 [get-token] Looking for code:", cleanCode);

    // Query the database for the code
    const result = await query(
      `SELECT id, code, duration_seconds, expires_at, is_used 
       FROM access_codes 
       WHERE code = $1`,
      [cleanCode],
    );

    console.log(
      "📊 [get-token] Query result:",
      result.rows.length > 0 ? "Code found" : "Code not found",
    );

    // Check if code exists
    if (result.rows.length === 0) {
      return res.status(401).json({ success: false, error: "Invalid code" });
    }

    const codeData = result.rows[0];

    // Check if code has already been used
    if (codeData.is_used) {
      console.log("❌ [get-token] Code already used:", cleanCode);
      return res
        .status(401)
        .json({ success: false, error: "Code has already been used" });
    }

    // Check if code has expired
    const now = new Date();
    const expiresAt = new Date(codeData.expires_at);

    if (now > expiresAt) {
      console.log("❌ [get-token] Code expired:", cleanCode);
      return res
        .status(401)
        .json({ success: false, error: "Code has expired" });
    }

    console.log("✅ [get-token] Code is valid:", cleanCode);
    console.log(
      "⏱️ [get-token] Duration:",
      codeData.duration_seconds,
      "seconds",
    );

    // Get Anam API key
    const ANAM_API_KEY = process.env.ANAM_API_KEY;

    if (!ANAM_API_KEY) {
      console.error("❌ [get-token] ANAM_API_KEY not set in environment");
      return res.status(500).json({
        success: false,
        error: "Server configuration error: API key missing",
      });
    }

    try {
      // Get session token from Anam API
      console.log("🔄 [get-token] Requesting session token from Anam API...");

      const response = await fetch(
        "https://api.anam.ai/v1/auth/session-token",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${ANAM_API_KEY}`,
          },
          body: JSON.stringify({ personaConfig: PERSONA_CONFIG }),
        },
      );

      if (!response.ok) {
        const errorText = await response.text();
        console.error(
          "❌ [get-token] Anam API error:",
          response.status,
          errorText,
        );
        throw new Error(`Anam API returned ${response.status}: ${errorText}`);
      }

      const anamData = await response.json();
      const sessionToken = anamData.sessionToken;

      console.log("✅ [get-token] Received session token from Anam");

      // Mark code as used in database
      await query(
        `UPDATE access_codes 
         SET is_used = true, used_at = NOW(), used_by_ip = $1 
         WHERE id = $2`,
        [
          req.headers["x-forwarded-for"] || req.socket.remoteAddress,
          codeData.id,
        ],
      );

      // Create user session record
      const sessionResult = await query(
        `INSERT INTO user_sessions (access_code_id, session_token, ip_address, user_agent)
         VALUES ($1, $2, $3, $4)
         RETURNING id`,
        [
          codeData.id,
          sessionToken,
          req.headers["x-forwarded-for"] || req.socket.remoteAddress,
          req.headers["user-agent"],
        ],
      );

      // Track analytics event
      await query(
        `INSERT INTO analytics_events (event_type, access_code_id, user_session_id, duration_value, ip_address)
         VALUES ($1, $2, $3, $4, $5)`,
        [
          "session_start",
          codeData.id,
          sessionResult.rows[0].id,
          codeData.duration_seconds,
          req.headers["x-forwarded-for"] || req.socket.remoteAddress,
        ],
      );

      console.log(
        "✅ [get-token] Session started successfully for code:",
        cleanCode,
      );

      // Return success response
      return res.status(200).json({
        success: true,
        sessionToken: sessionToken,
        duration: codeData.duration_seconds,
        sessionId: sessionResult.rows[0].id,
      });
    } catch (anamError) {
      console.error("❌ [get-token] Anam API error:", anamError.message);
      return res.status(500).json({
        success: false,
        error: "Failed to initialize assistant. Please try again.",
      });
    }
  } catch (error) {
    console.error("❌ [get-token] Database error:", error);
    return res.status(500).json({
      success: false,
      error: "Server error. Please try again later.",
    });
  }
};

module.exports = { handler };
