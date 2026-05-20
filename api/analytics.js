const { query } = require("./db");

const handler = async (req, res) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "POST, GET, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");

  if (req.method === "OPTIONS") {
    return res.status(200).end();
  }

  // GET - Fetch analytics data
  if (req.method === "GET") {
    const authHeader = req.headers.authorization;
    const sessionToken = authHeader ? authHeader.replace("Bearer ", "") : null;

    if (!sessionToken) {
      return res.status(401).json({ error: "No session token" });
    }

    try {
      // Verify admin
      const adminCheck = await query(
        `SELECT admin_id FROM admin_sessions 
         WHERE session_token = $1 AND is_valid = true AND expires_at > NOW()`,
        [sessionToken],
      );

      if (adminCheck.rows.length === 0) {
        return res.status(401).json({ error: "Unauthorized" });
      }

      // Get summary data
      const totals = await query(`
        SELECT 
          COUNT(DISTINCT CASE WHEN event_type = 'code_generated' THEN access_code_id END) as codes_generated,
          COUNT(DISTINCT CASE WHEN event_type = 'session_start' THEN user_session_id END) as sessions_total,
          COUNT(CASE WHEN event_type = 'session_expired' THEN 1 END) as sessions_expired
        FROM analytics_events
      `);

      const daily = await query(`
        SELECT 
          DATE(created_at) as date,
          COUNT(CASE WHEN event_type = 'session_start' THEN 1 END) as sessions_started,
          COUNT(DISTINCT access_code_id) as unique_codes_used,
          COUNT(CASE WHEN event_type = 'session_expired' THEN 1 END) as sessions_expired
        FROM analytics_events
        WHERE created_at > NOW() - INTERVAL '7 days'
        GROUP BY DATE(created_at)
        ORDER BY date DESC
      `);

      const codePerformance = await query(`
        SELECT 
          c.code,
          c.duration_seconds,
          COUNT(DISTINCT us.id) as times_used,
          AVG(us.duration_used) as avg_duration_used,
          COUNT(CASE WHEN us.ended_reason = 'completed' THEN 1 END) as completed_count,
          COUNT(CASE WHEN us.ended_reason = 'expired' THEN 1 END) as expired_count
        FROM access_codes c
        LEFT JOIN user_sessions us ON c.id = us.access_code_id
        GROUP BY c.id, c.code, c.duration_seconds
        ORDER BY times_used DESC
        LIMIT 10
      `);

      const recentEvents = await query(`
        SELECT 
          ae.*,
          ac.code
        FROM analytics_events ae
        LEFT JOIN access_codes ac ON ae.access_code_id = ac.id
        ORDER BY ae.created_at DESC
        LIMIT 50
      `);

      return res.status(200).json({
        totals: totals.rows[0] || {
          codes_generated: 0,
          sessions_total: 0,
          sessions_expired: 0,
        },
        daily: daily.rows,
        codePerformance: codePerformance.rows,
        events: recentEvents.rows,
      });
    } catch (error) {
      console.error("Analytics error:", error);
      return res.status(500).json({ error: "Database error" });
    }
  }

  // POST - Track event
  if (req.method === "POST") {
    const { eventType, code, duration, sessionId, metadata } = req.body;

    try {
      let accessCodeId = null;

      if (code) {
        const codeResult = await query(
          "SELECT id FROM access_codes WHERE code = $1",
          [code],
        );
        if (codeResult.rows[0]) accessCodeId = codeResult.rows[0].id;
      }

      await query(
        `INSERT INTO analytics_events (event_type, access_code_id, user_session_id, duration_value, metadata, ip_address)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [
          eventType,
          accessCodeId,
          sessionId,
          duration,
          metadata || {},
          req.headers["x-forwarded-for"] || req.socket.remoteAddress,
        ],
      );

      return res.status(200).json({ success: true });
    } catch (error) {
      console.error("Track event error:", error);
      return res.status(500).json({ error: "Database error" });
    }
  }

  return res.status(405).json({ error: "Method not allowed" });
};

// module.exports = { handler };
module.exports = handler;
