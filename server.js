const express = require("express");
const app = express();
app.use(express.json({ limit: "20kb" }));
app.use(express.static("public"));

const KEY = process.env.ANTHROPIC_API_KEY;
const MODEL = process.env.MODEL || "claude-haiku-5-5";
const DAILY_LIMIT = Number(process.env.DAILY_LIMIT || 30);

const SUBJECTS = {
  all: "any technical subject",
  ca: "Computer Applications",
  web: "Website design, HTML, CSS",
  c: "C Programming",
  cpp: "C++ and OOP",
  dbms: "DBMS and SQL",
  hw: "Computer hardware",
  dd: "Digital design: logic gates, Boolean algebra, flip-flops",
  elec: "Electrical systems and basic electronics",
};

const hits = new Map();
function allowed(ip) {
  const day = new Date().toISOString().slice(0, 10);
  const k = ip + day;
  const n = (hits.get(k) || 0) + 1;
  hits.set(k, n);
  if (hits.size > 5000) hits.clear();
  return n <= DAILY_LIMIT;
}

app.post("/api/ask", async (req, res) => {
  try {
    if (!KEY) return res.status(500).json({ error: "Server me API key set nahi hai." });
    const ip = req.headers["x-forwarded-for"] || req.ip;
    if (!allowed(ip)) return res.status(429).json({ error: "Aaj ke sawal poore ho gaye. Kal phir aao." });

    const { subject, question, history } = req.body || {};
    const q = String(question || "").trim().slice(0, 600);
    if (!q) return res.status(400).json({ error: "Sawal likho." });

    const system =
      "You are a friendly tutor for class 9 and 10 students in India. Subject focus: " +
      (SUBJECTS[subject] || SUBJECTS.all) +
      ". Answer in the same language the student writes in (Hinglish in Roman script, or English). " +
      "Use very simple words, short steps and a real-life example. For programming, give a small code example in a ``` block with comments. " +
      "Keep it under 180 words. No markdown headings or tables. " +
      "If the question is outside technical/computer/electronics topics or unsafe, politely say you only help with these subjects. " +
      "If unsure, say so instead of guessing.";

    const msgs = [];
    for (const m of (Array.isArray(history) ? history : []).slice(-6)) {
      if (m && (m.role === "user" || m.role === "assistant") && typeof m.content === "string") {
        msgs.push({ role: m.role, content: m.content.slice(0, 1500) });
      }
    }
    while (msgs.length && msgs[0].role !== "user") msgs.shift();
    const clean = [];
    for (const m of msgs) if (!clean.length || clean[clean.length - 1].role !== m.role) clean.push(m);
    if (clean.length && clean[clean.length - 1].role === "user") clean.pop();
    clean.push({ role: "user", content: q });

    const r = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "content-type": "application/json", "x-api-key": KEY, "anthropic-version": "2023-06-01" },
      body: JSON.stringify({ model: MODEL, max_tokens: 700, system, messages: clean }),
    });
    const data = await r.json();
    if (!r.ok) return res.status(502).json({ error: "AI se jawab nahi mila." });
    const text = (data.content || []).filter(b => b.type === "text").map(b => b.text).join("\n");
    res.json({ text });
  } catch (e) {
    res.status(500).json({ error: "Kuch gadbad ho gayi. Dobara try karo." });
  }
});

app.listen(process.env.PORT || 3000, () => console.log("Running"));
