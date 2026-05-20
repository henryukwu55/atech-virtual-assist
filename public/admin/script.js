// State Management
const state = {
  sessionToken: null,
  durationSeconds: 0,
  secondsUsed: 0,
  timerInterval: null,
  anamClient: null,
  isConnected: false,
  isMicOn: false,
  accessCode: null,
};

// DOM Elements
const codeEntryScreen = document.getElementById("code-entry-screen");
const appScreen = document.getElementById("app-screen");
const codeInput = document.getElementById("access-code-input");
const submitCodeBtn = document.getElementById("submit-code-btn");
const codeError = document.getElementById("code-error");
const connectBtn = document.getElementById("connect-btn");
const disconnectBtn = document.getElementById("disconnect-btn");
const micBtn = document.getElementById("mic-btn");
const sendBtn = document.getElementById("send-btn");
const ttsBtn = document.getElementById("tts-btn");
const messageInput = document.getElementById("message-input");
const ttsInput = document.getElementById("tts-input");
const transcriptEl = document.getElementById("transcript");
const clearBtn = document.getElementById("clear-btn");
const statusDot = document.querySelector(".status-dot");
const statusText = document.querySelector(".connection-status span:last-child");
const micStatus = document.getElementById("mic-status");
const timerDisplay = document.getElementById("timer-display");
const endSessionBtn = document.getElementById("end-session-btn");
const restartBtn = document.getElementById("restart-btn");
const expiredOverlay = document.getElementById("expired-overlay");

// Initialize
function init() {
  setupEventListeners();
}

function setupEventListeners() {
  submitCodeBtn.addEventListener("click", validateCode);
  codeInput.addEventListener("keypress", (e) => {
    if (e.key === "Enter") validateCode();
  });

  connectBtn.addEventListener("click", connect);
  disconnectBtn.addEventListener("click", disconnect);
  micBtn.addEventListener("click", toggleMicrophone);
  sendBtn.addEventListener("click", sendTextMessage);
  ttsBtn.addEventListener("click", sendDirectSpeech);
  clearBtn.addEventListener("click", clearTranscript);
  endSessionBtn.addEventListener("click", () => endSession("manual"));
  restartBtn.addEventListener("click", () => {
    expiredOverlay.classList.add("hidden");
    location.reload();
  });

  messageInput.addEventListener("keypress", (e) => {
    if (e.key === "Enter") sendTextMessage();
  });
  ttsInput.addEventListener("keypress", (e) => {
    if (e.key === "Enter") sendDirectSpeech();
  });
}

// Format code input
codeInput.addEventListener("input", () => {
  let v = codeInput.value.toUpperCase().replace(/[^A-Z0-9\-]/g, "");
  if (v.length >= 2 && !v.includes("-")) {
    v = v.slice(0, 2) + "-" + v.slice(2);
  }
  codeInput.value = v.slice(0, 8);
});

// Validate Code
async function validateCode() {
  let rawCode = codeInput.value.trim();
  codeError.textContent = "";

  if (!rawCode || rawCode.length < 7) {
    codeError.textContent = "Please enter a valid code (e.g., AT-X7K9P)";
    return;
  }

  // Clean and format code
  let cleanCode = rawCode.toUpperCase();
  if (!cleanCode.startsWith("AT-")) {
    cleanCode = cleanCode.replace(/^AT-?/i, "");
    cleanCode = "AT-" + cleanCode;
  }

  const match = cleanCode.match(/^AT-([A-Z0-9]+)/);
  if (match) {
    cleanCode = `AT-${match[1]}`;
  }

  submitCodeBtn.disabled = true;
  submitCodeBtn.textContent = "Verifying...";

  try {
    const res = await fetch("/api/get-token", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code: cleanCode }),
    });

    const data = await res.json();

    if (!data.success) {
      codeError.textContent = data.error || "Invalid or expired code.";
      submitCodeBtn.disabled = false;
      submitCodeBtn.textContent = "Start Session";
      return;
    }

    state.sessionToken = data.sessionToken;
    state.durationSeconds = data.duration;
    state.accessCode = cleanCode;

    // Show main app
    codeEntryScreen.classList.add("hidden");
    appScreen.classList.remove("hidden");

    // Start timer
    startTimer();

    addTranscript(
      "system",
      `✓ Session started — ${formatDuration(state.durationSeconds)} remaining`,
    );
  } catch (err) {
    console.error("Validation error:", err);
    codeError.textContent = "Network error. Please try again.";
    submitCodeBtn.disabled = false;
    submitCodeBtn.textContent = "Start Session";
  }
}

// Timer Functions
function startTimer() {
  updateTimerDisplay();
  state.timerInterval = setInterval(() => {
    state.secondsUsed++;
    updateTimerDisplay();
    if (state.secondsUsed >= state.durationSeconds) {
      expireSession();
    }
  }, 1000);
}

function updateTimerDisplay() {
  const remaining = Math.max(0, state.durationSeconds - state.secondsUsed);
  const mins = Math.floor(remaining / 60);
  const secs = remaining % 60;
  const urgent = remaining < 60;

  timerDisplay.textContent = `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;

  if (urgent) {
    timerDisplay.classList.add("urgent");
    if (remaining === 10) {
      addTranscript("system", "⚠️ 10 seconds remaining");
    }
  } else {
    timerDisplay.classList.remove("urgent");
  }
}

// Connect to Anam
async function connect() {
  if (!state.sessionToken) {
    addTranscript("system", "❌ No session token. Please restart session.");
    return;
  }

  setConnectionStatus("connecting");
  addTranscript("system", "Connecting to Cara...");

  try {
    // Request microphone permission
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });

    // For now, just simulate connection
    // When you have Anam SDK, replace this with actual Anam connection

    state.isConnected = true;
    setConnectionStatus("connected");
    setControlsEnabled(true);
    addTranscript(
      "system",
      "✓ Connected to Cara! You can now start speaking or typing.",
    );

    // Store stream for later use
    state.localStream = stream;
  } catch (err) {
    console.error("Connection error:", err);
    setConnectionStatus("disconnected");
    addTranscript("system", `❌ Connection failed: ${err.message}`);
  }
}

// Disconnect
function disconnect() {
  if (state.localStream) {
    state.localStream.getTracks().forEach((track) => track.stop());
    state.localStream = null;
  }

  if (
    state.anamClient &&
    typeof state.anamClient.stopStreaming === "function"
  ) {
    state.anamClient.stopStreaming();
  }

  state.isConnected = false;
  state.isMicOn = false;
  setConnectionStatus("disconnected");
  setControlsEnabled(false);
  micBtn.classList.remove("active");
  micStatus.textContent = "Microphone: off";
  addTranscript("system", "Session disconnected.");
}

// Toggle Microphone
function toggleMicrophone() {
  if (!state.isConnected) {
    addTranscript("system", "Please connect to Cara first.");
    return;
  }

  if (!state.isMicOn) {
    // Enable microphone
    if (
      state.anamClient &&
      typeof state.anamClient.unmuteInputAudio === "function"
    ) {
      state.anamClient.unmuteInputAudio();
    }
    state.isMicOn = true;
    micBtn.classList.add("active");
    micStatus.textContent = "Microphone: active — Cara is listening";
    addTranscript("system", "🎤 Microphone enabled. Start speaking naturally.");
  } else {
    // Disable microphone
    if (
      state.anamClient &&
      typeof state.anamClient.muteInputAudio === "function"
    ) {
      state.anamClient.muteInputAudio();
    }
    state.isMicOn = false;
    micBtn.classList.remove("active");
    micStatus.textContent = "Microphone: off";
    addTranscript("system", "🔇 Microphone disabled.");
  }
}

// Send Text Message
function sendTextMessage() {
  const message = messageInput.value.trim();
  if (!message || !state.isConnected) return;

  addTranscript("user", message);

  if (
    state.anamClient &&
    typeof state.anamClient.sendUserMessage === "function"
  ) {
    state.anamClient.sendUserMessage(message);
  } else {
    // Simulate response
    setTimeout(() => {
      addTranscript(
        "assistant",
        `You said: "${message}". This is a simulated response. The Anam AI integration will provide real responses when configured.`,
      );
    }, 500);
  }

  messageInput.value = "";
}

// Send Direct Speech (TTS)
function sendDirectSpeech() {
  const text = ttsInput.value.trim();
  if (!text || !state.isConnected) return;

  if (state.anamClient && typeof state.anamClient.talk === "function") {
    state.anamClient.talk(text);
    addTranscript("system", `📢 Cara speaking: "${text}"`);
  } else {
    addTranscript(
      "system",
      `📢 Direct speech: "${text}" (Anam integration required for actual speech)`,
    );
  }

  ttsInput.value = "";
}

// Transcript Functions
function addTranscript(role, content) {
  const messageDiv = document.createElement("div");
  messageDiv.className = `message ${role}`;

  const roleLabels = { user: "You", assistant: "Cara", system: "System" };

  messageDiv.innerHTML = `
    <div class="role">${roleLabels[role]}</div>
    <div class="content">${escapeHtml(content)}</div>
    <div class="timestamp">${new Date().toLocaleTimeString()}</div>
  `;

  transcriptEl.appendChild(messageDiv);
  messageDiv.scrollIntoView({ behavior: "smooth", block: "nearest" });

  // Keep only last 100 messages
  while (transcriptEl.children.length > 100) {
    transcriptEl.removeChild(transcriptEl.firstChild);
  }
}

function clearTranscript() {
  transcriptEl.innerHTML = "";
  addTranscript("system", "Transcript cleared.");
}

function escapeHtml(text) {
  const div = document.createElement("div");
  div.textContent = text;
  return div.innerHTML;
}

// UI Helpers
function setConnectionStatus(status) {
  const statusMap = {
    connected: { text: "Connected", dotClass: "connected" },
    connecting: { text: "Connecting...", dotClass: "" },
    disconnected: { text: "Disconnected", dotClass: "" },
  };

  const current = statusMap[status];
  if (current) {
    statusText.textContent = current.text;
    statusDot.className = `status-dot ${current.dotClass}`;
  }
}

function setControlsEnabled(enabled) {
  const controls = [micBtn, sendBtn, ttsBtn, messageInput, ttsInput];
  controls.forEach((control) => {
    if (control) control.disabled = !enabled;
  });
  connectBtn.disabled = enabled;
  disconnectBtn.disabled = !enabled;
}

function formatDuration(seconds) {
  if (seconds < 60) return `${seconds} seconds`;
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return secs > 0 ? `${mins}m ${secs}s` : `${mins} minutes`;
}

// Session End
async function expireSession() {
  clearInterval(state.timerInterval);
  await endSession("expired");
  expiredOverlay.classList.remove("hidden");
}

async function endSession(reason) {
  clearInterval(state.timerInterval);

  if (state.localStream) {
    state.localStream.getTracks().forEach((track) => track.stop());
  }

  if (
    state.anamClient &&
    typeof state.anamClient.stopStreaming === "function"
  ) {
    state.anamClient.stopStreaming();
  }

  if (!state.sessionToken) return;

  try {
    await fetch("/api/track/session-end", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        session_token: state.sessionToken,
        duration_used: state.secondsUsed,
        ended_reason: reason,
      }),
    });
  } catch (err) {
    console.error("Failed to track session end:", err);
  }

  if (reason === "manual") {
    location.reload();
  }
}

// Cleanup on page unload
window.addEventListener("beforeunload", () => {
  if (state.localStream) {
    state.localStream.getTracks().forEach((track) => track.stop());
  }
  if (
    state.anamClient &&
    typeof state.anamClient.stopStreaming === "function"
  ) {
    state.anamClient.stopStreaming();
  }
});

// Start the app
init();
