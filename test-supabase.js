require('dotenv').config({ path: '.env.local' });
const { Pool } = require('pg');

async function testSupabase() {
  console.log('🔍 Testing Supabase PostgreSQL connection...\n');

  if (process.env.DATABASE_URL) {
    console.log('  Config: DATABASE_URL (hidden)');
  } else {
    console.log(`  Host:     ${process.env.DB_HOST}`);
    console.log(`  Port:     ${process.env.DB_PORT}`);
    console.log(`  Database: ${process.env.DB_NAME}`);
    console.log(`  User:     ${process.env.DB_USER}`);
  }
  console.log(`  Password: ${process.env.DB_PASSWORD ? '✓ Set' : '✗ Missing'}`);

  const config = process.env.DATABASE_URL
    ? { connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false }, connectionTimeoutMillis: 10000 }
    : {
        host: process.env.DB_HOST,
        port: parseInt(process.env.DB_PORT) || 5432,
        database: process.env.DB_NAME,
        user: process.env.DB_USER,
        password: process.env.DB_PASSWORD,
        ssl: { rejectUnauthorized: false },
        connectionTimeoutMillis: 10000,
      };

  const pool = new Pool(config);

  try {
    console.log('\n⏳ Connecting...');
    const client = await pool.connect();
    console.log('✅ Connected!\n');

    const { rows: [info] } = await client.query(
      'SELECT NOW() as now, version() as version, current_database() as db'
    );
    console.log(`📅 Time:     ${info.now}`);
    console.log(`🗄️  Database: ${info.db}`);
    console.log(`🐘 PG:       ${info.version.split(',')[0]}`);

    const { rows: tables } = await client.query(`
      SELECT table_name FROM information_schema.tables
      WHERE table_schema = 'public' ORDER BY table_name
    `);
    console.log(`\n📊 Tables (${tables.length}):`);
    tables.forEach(r => console.log(`   • ${r.table_name}`));
    if (tables.length === 0) console.log('   (none — run: npm run setup-supabase)');

    client.release();
    await pool.end();
    console.log('\n🎉 Supabase is ready!');
  } catch (err) {
    console.error('\n❌ Failed:', err.message);
    console.error('\n💡 Troubleshooting:');
    console.error('  1. Check DATABASE_URL in .env.local');
    console.error('  2. Verify Supabase project is active');
    console.error('  3. Reset password in Supabase dashboard if needed');
  }
}

testSupabase();
