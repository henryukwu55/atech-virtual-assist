require("dotenv").config({ path: ".env.local" });

async function testAnamKey() {
  const API_KEY = process.env.ANAM_API_KEY;

  console.log("Testing Anam API Key...");
  console.log("Key exists:", !!API_KEY);
  console.log("Key length:", API_KEY?.length);

  if (!API_KEY) {
    console.log("❌ No API key found in .env.local");
    console.log("Make sure ANAM_API_KEY=your_key_here is in the file");
    return;
  }

  try {
    const response = await fetch("https://api.anam.ai/v1/auth/session-token", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${API_KEY}`,
      },
      body: JSON.stringify({
        personaConfig: {
          name: "Cara",
          avatarId: "30fa96d0-26c4-4e55-94a0-517025942e18",
          voiceId: "6bfbe25a-979d-40f3-a92b-5394170af54b",
          llmId: "a7cf662c-2ace-4de1-a21e-ef0fbf144bb7",
          systemPrompt: "You are a helpful assistant.",
        },
      }),
    });

    if (response.ok) {
      const data = await response.json();
      console.log("✅ API Key is VALID!");
      console.log(
        "Session token received:",
        data.sessionToken?.substring(0, 20) + "...",
      );
    } else {
      const error = await response.text();
      console.log("❌ API Key is INVALID or INACTIVE");
      console.log("Status:", response.status);
      console.log("Error:", error);
    }
  } catch (err) {
    console.error("❌ Connection error:", err.message);
  }
}

testAnamKey();
