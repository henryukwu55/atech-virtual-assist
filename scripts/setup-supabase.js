require("dotenv").config({ path: ".env.local" });
const { Pool } = require("pg");
const bcrypt = require("bcryptjs");
const fs = require("fs");
const path = require("path");

async function setupSupabase() {
  console.log("🚀 Setting up Supabase PostgreSQL...\n");

  const config = process.env.DATABASE_URL
    ? {
        connectionString: process.env.DATABASE_URL,
        ssl: { rejectUnauthorized: false },
      }
    : {
        host: process.env.DB_HOST,
        port: parseInt(process.env.DB_PORT) || 5432,
        database: process.env.DB_NAME,
        user: process.env.DB_USER,
        password: process.env.DB_PASSWORD,
        ssl: { rejectUnauthorized: false },
      };

  const pool = new Pool(config);

  try {
    await pool.connect();
    console.log("✅ Connected to Supabase");

    const sqlPath = path.join(__dirname, "init-db.sql");
    if (!fs.existsSync(sqlPath)) {
      throw new Error(`SQL file not found: ${sqlPath}`);
    }
    const sql = fs.readFileSync(sqlPath, "utf8");

    // Split on semicolons, skip empty statements
    // const statements = sql
    //   .split(';')
    //   .map(s => s.trim())
    //   .filter(s => s.length > 0 && !s.startsWith('--'));

    // let ok = 0,
    // skipped = 0;
    // for (const stmt of statements) {
    //   try {
    //     await pool.query(stmt);
    //     ok++;
    //   } catch (err) {
    //     if (err.message.includes('already exists') || err.message.includes('duplicate')) {
    //       skipped++;
    //     } else {
    //       console.warn('⚠️', err.message.substring(0, 120));
    //     }
    //   }
    // }
    // console.log(
    //   `✅ Schema applied (${ok} statements, ${skipped} skipped as already existing)`,
    // );

    await pool.query(sql);
    console.log("✅ Schema applied successfully");

    // Hash and set admin password
    const email = process.env.ADMIN_EMAIL || "henry@amsterdam.tech";
    const password = process.env.ADMIN_PASSWORD;
    if (!password) throw new Error("ADMIN_PASSWORD not set in .env.local");

    const hash = await bcrypt.hash(password, 12);
    const res = await pool.query(
      `UPDATE admin_users SET password_hash = $1 WHERE email = $2 RETURNING id`,
      [hash, email],
    );
    if (res.rowCount === 0) {
      // Insert if not present
      await pool.query(
        `INSERT INTO admin_users (email, password_hash) VALUES ($1, $2)`,
        [email, hash],
      );
    }
    console.log(`✅ Admin user ready: ${email}`);

    const { rows } = await pool.query(
      "SELECT COUNT(*) as count FROM admin_users",
    );
    console.log(`\n📊 Total admin users: ${rows[0].count}`);
    console.log("\n🎉 Setup complete!");
    console.log("\n📝 Next:");
    console.log("  npm run dev");
    console.log(`  http://localhost:${process.env.PORT || 3000}/admin`);
    console.log(`  Login: ${email} / ${password}`);
  } catch (err) {
    console.error("❌ Setup error:", err.message);
    console.log("\n💡 Check your DATABASE_URL / credentials in .env.local");
  } finally {
    await pool.end();
  }
}

setupSupabase();
