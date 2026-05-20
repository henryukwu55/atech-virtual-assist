const express = require("express");
const path = require("path");
const cors = require("cors");
require("dotenv").config({ path: ".env.local" });

// Import routes
const authRoutes = require("./routes/auth");
const codesRoutes = require("./routes/codes");
const analyticsRoutes = require("./routes/analytics");
const anamRoutes = require("./routes/anam");

// Import middleware
const { authenticate } = require("./middleware/auth");

const app = express();

// Middleware
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Request logging middleware
app.use((req, res, next) => {
  console.log(`${req.method} ${req.url}`);
  next();
});

// Serve static files from public folder
app.use(express.static(path.join(__dirname, "public")));

// Health check endpoint
app.get("/api/health", (req, res) => {
  res.json({ status: "ok", timestamp: new Date().toISOString() });
});

// ============================================
// API ROUTES - MOUNT THE ROUTERS DIRECTLY
// ============================================

// Auth routes (no authentication required for login)
app.use("/api/auth", authRoutes);

// Codes routes - mount the entire router
// The router handles /validate, /end-session, /generate, etc.
app.use("/api/codes", codesRoutes);

// Analytics routes (require authentication)
app.use("/api/analytics", authenticate, analyticsRoutes);

// Anam routes (no authentication required)
app.use("/api/anam", anamRoutes);

// Test endpoint to verify API is working
app.get("/api/test", (req, res) => {
  res.json({ message: "API is working!", timestamp: new Date().toISOString() });
});

// ============================================
// HTML ROUTES
// ============================================

// User interface
app.get("/", (req, res) => {
  res.sendFile(path.join(__dirname, "public", "user", "index.html"));
});

// Admin interface
app.get("/admin", (req, res) => {
  res.sendFile(path.join(__dirname, "public", "admin", "index.html"));
});

// ============================================
// ERROR HANDLING
// ============================================

// 404 handler for API routes (returns JSON)
app.use("/api/*", (req, res) => {
  console.log(`API route not found: ${req.method} ${req.url}`);
  res.status(404).json({
    error: "API endpoint not found",
    path: req.url,
    method: req.method,
  });
});

// 404 handler for everything else (returns HTML)
app.use((req, res) => {
  if (req.path.startsWith("/api")) {
    res.status(404).json({ error: "API endpoint not found" });
  } else {
    res.status(404).send("Page not found");
  }
});

// Error handling middleware
app.use((err, req, res, next) => {
  console.error("❌ Server error:", err.stack);
  res
    .status(500)
    .json({ error: "Something went wrong!", message: err.message });
});

// Add this before your other routes
app.get("/api/debug/env", (req, res) => {
  const hasAnamKey = !!process.env.ANAM_API_KEY;
  const keyPreview = process.env.ANAM_API_KEY
    ? process.env.ANAM_API_KEY.substring(0, 10) + "..."
    : "not set";

  res.json({
    hasAnamKey,
    keyPreview,
    anamKeyLength: process.env.ANAM_API_KEY?.length || 0,
  });
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`\n🚀 Server running at http://localhost:${PORT}`);
  console.log(`📊 Admin panel: http://localhost:${PORT}/admin`);
  console.log(`👤 User interface: http://localhost:${PORT}`);
  console.log(`\n📡 API Endpoints:`);
  console.log(`   POST /api/codes/validate    - Validate user code`);
  console.log(`   POST /api/codes/end-session - End user session`);
  console.log(`   POST /api/codes/generate    - Generate new code (admin)`);
  console.log(`   GET  /api/codes             - List all codes (admin)`);
  console.log(`   GET  /api/anam/token        - Get Anam session token`);
  console.log(`   POST /api/auth/login        - Admin login`);
  console.log(`   GET  /api/analytics/summary - Analytics summary`);
  console.log(`   GET  /api/test              - Test API`);
});
