import "dotenv/config";
import express from "express";
import path from "path";
import { fileURLToPath } from "url";
import { processChatMessage, notifyHrDecision, pollSessionNotifications } from "./services/cohereAgent.js";
import { getLeaveBalance, decideLeaveApplication } from "./services/leaveData.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.use(express.json());
app.use(express.static(path.join(__dirname, "public")));

app.get("/api/balance", (req, res) => {
  res.json(getLeaveBalance("EMP101"));
});

app.post("/api/chat", async (req, res) => {
  try {
    const { sessionId, message } = req.body;
    if (!message || !message.trim()) {
      return res.status(400).json({ error: "Message is required." });
    }
    const sid = sessionId || "default-session";
    const result = await processChatMessage(sid, message.trim());
    res.json(result);
  } catch (error) {
    console.error("Agent Error:", error);
    res.status(500).json({
      reply: "I encountered an issue processing your request. Please check your Cohere API key or try again."
    });
  }
});

// HR Approve / Reject webhook (works from email links or API calls)
app.all("/api/hr/decision", async (req, res) => {
  try {
    const id = req.query.id || req.body?.id || req.body?.applicationId;
    const decision = req.query.decision || req.body?.decision;
    const note = req.query.note || req.body?.note || "";
    const sessionId = req.query.sessionId || req.body?.sessionId || "default-session";

    const updated = decideLeaveApplication(id, decision, note);
    const assistantReply = await notifyHrDecision(sessionId, updated);

    if (req.method === "GET") {
      return res.send(`
        <div style="font-family:sans-serif;max-width:480px;margin:40px auto;padding:24px;border:1px solid #e2e8f0;border-radius:10px;">
          <h2 style="margin-top:0;color:${updated.status === "APPROVED" ? "#16a34a" : "#dc2626"};">
            Leave ${updated.status}
          </h2>
          <p>Reference ID: <strong>${updated.applicationId}</strong></p>
          <p>The employee's AI chat assistant has been notified automatically.</p>
        </div>
      `);
    }

    res.json({ application: updated, assistantReply });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// Polling endpoint for real-time HR decision messages in the chat UI
app.get("/api/notifications", (req, res) => {
  const sid = req.query.sessionId || "default-session";
  res.json({ notifications: pollSessionNotifications(sid) });
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`Office Leave Assistant running at http://localhost:${PORT}`);
});
