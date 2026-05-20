-- ============================================================
-- Atech Virtual Assistant — Supabase PostgreSQL Schema
-- Run this in Supabase SQL Editor OR via setup-supabase.js
-- ============================================================

-- 1. Admin users
CREATE TABLE IF NOT EXISTS admin_users (
    id SERIAL PRIMARY KEY,
    email VARCHAR(255) UNIQUE NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    last_login TIMESTAMPTZ,
    is_active BOOLEAN DEFAULT true
);

-- 2. Admin sessions
CREATE TABLE IF NOT EXISTS admin_sessions (
    id SERIAL PRIMARY KEY,
    admin_id INTEGER REFERENCES admin_users(id) ON DELETE CASCADE,
    session_token VARCHAR(255) UNIQUE NOT NULL,
    ip_address VARCHAR(45),
    user_agent TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    expires_at TIMESTAMPTZ NOT NULL,
    is_valid BOOLEAN DEFAULT true
);

-- 3. Access codes
CREATE TABLE IF NOT EXISTS access_codes (
    id SERIAL PRIMARY KEY,
    code VARCHAR(10) UNIQUE NOT NULL,
    duration_seconds INTEGER NOT NULL,
    created_by INTEGER REFERENCES admin_users(id),
    created_at TIMESTAMPTZ DEFAULT NOW(),
    expires_at TIMESTAMPTZ NOT NULL,
    is_used BOOLEAN DEFAULT false,
    used_at TIMESTAMPTZ,
    used_by_ip VARCHAR(45),
    session_token_generated BOOLEAN DEFAULT false
);

-- 4. User sessions
CREATE TABLE IF NOT EXISTS user_sessions (
    id SERIAL PRIMARY KEY,
    access_code_id INTEGER REFERENCES access_codes(id),
    session_token VARCHAR(255) UNIQUE NOT NULL,
    started_at TIMESTAMPTZ DEFAULT NOW(),
    ended_at TIMESTAMPTZ,
    duration_used INTEGER,
    ended_reason VARCHAR(50),
    ip_address VARCHAR(45),
    user_agent TEXT
);

-- 5. Analytics events
CREATE TABLE IF NOT EXISTS analytics_events (
    id BIGSERIAL PRIMARY KEY,
    event_type VARCHAR(50) NOT NULL,
    access_code_id INTEGER REFERENCES access_codes(id),
    user_session_id INTEGER REFERENCES user_sessions(id),
    duration_value INTEGER,
    metadata JSONB,
    ip_address VARCHAR(45),
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 6. Voice interactions
CREATE TABLE IF NOT EXISTS voice_interactions (
    id BIGSERIAL PRIMARY KEY,
    user_session_id INTEGER REFERENCES user_sessions(id),
    interaction_type VARCHAR(20),
    message_length INTEGER,
    response_time_ms INTEGER,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Indexes
CREATE INDEX IF NOT EXISTS idx_access_codes_code ON access_codes(code);
CREATE INDEX IF NOT EXISTS idx_access_codes_expires_at ON access_codes(expires_at);
CREATE INDEX IF NOT EXISTS idx_admin_sessions_token ON admin_sessions(session_token);
CREATE INDEX IF NOT EXISTS idx_user_sessions_token ON user_sessions(session_token);
CREATE INDEX IF NOT EXISTS idx_analytics_events_type ON analytics_events(event_type);
CREATE INDEX IF NOT EXISTS idx_analytics_events_date ON analytics_events(created_at);

-- Auto-expire sessions function
CREATE OR REPLACE FUNCTION expire_old_sessions()
RETURNS TRIGGER AS $$
BEGIN
    UPDATE admin_sessions SET is_valid = false WHERE expires_at < NOW();
    RETURN NULL;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trigger_expire_sessions ON admin_sessions;
CREATE TRIGGER trigger_expire_sessions
    AFTER INSERT ON admin_sessions
    EXECUTE FUNCTION expire_old_sessions();

-- Analytics views
CREATE OR REPLACE VIEW daily_analytics_summary AS
SELECT
    DATE(created_at) as date,
    COUNT(CASE WHEN event_type = 'session_start' THEN 1 END) as sessions_started,
    COUNT(CASE WHEN event_type = 'session_end' THEN 1 END) as sessions_ended,
    COUNT(CASE WHEN event_type = 'session_expired' THEN 1 END) as sessions_expired,
    COUNT(DISTINCT CASE WHEN event_type = 'session_start' THEN access_code_id END) as unique_codes_used,
    COUNT(CASE WHEN event_type = 'code_generated' THEN 1 END) as codes_generated
FROM analytics_events
GROUP BY DATE(created_at)
ORDER BY date DESC;

CREATE OR REPLACE VIEW code_performance AS
SELECT
    c.code,
    c.duration_seconds,
    c.created_at,
    COUNT(DISTINCT us.id) as times_used,
    AVG(us.duration_used) as avg_duration_used,
    COUNT(CASE WHEN us.ended_reason = 'expired' THEN 1 END) as expired_count,
    COUNT(CASE WHEN us.ended_reason = 'completed' THEN 1 END) as completed_count
FROM access_codes c
LEFT JOIN user_sessions us ON c.id = us.access_code_id
GROUP BY c.id, c.code, c.duration_seconds, c.created_at
ORDER BY times_used DESC;

CREATE OR REPLACE VIEW realtime_stats AS
SELECT
    COUNT(DISTINCT us.id) as active_sessions,
    COUNT(DISTINCT ac.id) as active_codes,
    (SELECT COUNT(*) FROM analytics_events WHERE created_at > NOW() - INTERVAL '1 hour') as events_last_hour
FROM user_sessions us
LEFT JOIN access_codes ac ON us.access_code_id = ac.id
WHERE us.ended_at IS NULL AND us.started_at > NOW() - INTERVAL '24 hours';

-- RLS
ALTER TABLE admin_users ENABLE ROW LEVEL SECURITY;
ALTER TABLE admin_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE access_codes ENABLE ROW LEVEL SECURITY;
ALTER TABLE user_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE analytics_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE voice_interactions ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Allow all access" ON admin_users FOR ALL USING (true);
CREATE POLICY "Allow all access" ON admin_sessions FOR ALL USING (true);
CREATE POLICY "Allow all access" ON access_codes FOR ALL USING (true);
CREATE POLICY "Allow all access" ON user_sessions FOR ALL USING (true);
CREATE POLICY "Allow all access" ON analytics_events FOR ALL USING (true);
CREATE POLICY "Allow all access" ON voice_interactions FOR ALL USING (true);

-- Seed default admin (password updated by setup script)
INSERT INTO admin_users (email, password_hash)
VALUES ('admin@atech.com', 'temporary_hash')
ON CONFLICT (email) DO NOTHING;
