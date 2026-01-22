/**
 * Express API Server
 *
 * Provides REST API and Server-Sent Events for the RFP Solicitation Advisor.
 * The frontend connects via SSE to receive real-time agent updates.
 */

import express from "express";
import cors from "cors";
import { fileURLToPath } from "url";
import { dirname, join } from "path";

import { setEventCallback, runFullReview, reReviewSection, runIntegrationCheck } from "./agent/graph.js";
import {
  clearAllStores,
  getStoredContext,
  getStoredReviews,
  getStoredCrossSectionIssues,
  updateSectionContent,
} from "./tools/rfpTools.js";
import { fetchRfpById, listAvailableRfps } from "./database/mockRfp.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const app = express();
app.use(cors());
app.use(express.json());

// Serve static frontend files
app.use(express.static(join(__dirname, "../public")));

// Store active SSE connections
const sseConnections: Set<express.Response> = new Set();

// Broadcast event to all SSE connections
function broadcast(event: any) {
  const data = `data: ${JSON.stringify(event)}\n\n`;
  for (const res of sseConnections) {
    res.write(data);
  }
}

// Set up agent event callback to broadcast to SSE clients
setEventCallback((event) => {
  console.log(`[${event.agent}] ${event.type}: ${event.message}`);
  broadcast(event);
});

/**
 * SSE endpoint for real-time agent updates
 */
app.get("/api/events", (req, res) => {
  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");

  // Send initial connection event
  res.write(`data: ${JSON.stringify({ type: "connected", message: "SSE connection established" })}\n\n`);

  sseConnections.add(res);

  req.on("close", () => {
    sseConnections.delete(res);
  });
});

/**
 * Get list of available RFPs
 */
app.get("/api/rfps", (req, res) => {
  const rfpIds = listAvailableRfps();
  const rfps = rfpIds.map((id) => {
    const rfp = fetchRfpById(id);
    return rfp
      ? {
          id: rfp.id,
          title: rfp.title,
          agency: rfp.agency,
          deadline: rfp.deadline,
          estimatedValue: rfp.estimatedValue,
          sectionCount: rfp.sections.length,
        }
      : null;
  });
  res.json({ rfps: rfps.filter(Boolean) });
});

/**
 * Get RFP details
 */
app.get("/api/rfps/:id", (req, res) => {
  const rfp = fetchRfpById(req.params.id);
  if (!rfp) {
    return res.status(404).json({ error: "RFP not found" });
  }
  res.json({ rfp });
});

/**
 * Get current review state
 */
app.get("/api/state", (req, res) => {
  const context = getStoredContext();
  const reviews = getStoredReviews();
  const crossSectionIssues = getStoredCrossSectionIssues();

  // Calculate summary stats
  const reviewList = Object.values(reviews);
  const avgScore = reviewList.length > 0 ? reviewList.reduce((sum, r) => sum + r.score, 0) / reviewList.length : 0;

  res.json({
    hasContext: !!context,
    context: context
      ? {
          rfpId: context.rfpId,
          title: context.title,
          agency: context.agency,
          baselines: context.baselines,
          sectionCount: context.sections.length,
          sections: context.sections.map((s) => ({
            id: s.id,
            title: s.title,
            order: s.order,
            hasReview: !!reviews[s.id],
          })),
        }
      : null,
    reviews,
    crossSectionIssues,
    summary: {
      sectionsReviewed: reviewList.length,
      averageScore: avgScore.toFixed(1),
      highPriority: reviewList.filter((r) => r.priority === "high").length,
      mediumPriority: reviewList.filter((r) => r.priority === "medium").length,
      lowPriority: reviewList.filter((r) => r.priority === "low").length,
      totalIssues: reviewList.reduce((sum, r) => sum + r.issues.length, 0),
      crossSectionIssueCount: crossSectionIssues.length,
    },
  });
});

/**
 * Start full RFP review
 */
app.post("/api/review/:rfpId", async (req, res) => {
  const { rfpId } = req.params;

  const rfp = fetchRfpById(rfpId);
  if (!rfp) {
    return res.status(404).json({ error: "RFP not found" });
  }

  // Clear previous state
  clearAllStores();

  // Start review (non-blocking)
  res.json({ status: "started", message: "Full review started", rfpId });

  try {
    await runFullReview(rfpId);
  } catch (error) {
    console.error("Review error:", error);
    broadcast({ type: "error", agent: "system", message: `Review failed: ${error}` });
  }
});

/**
 * Update section content and trigger re-review
 */
app.put("/api/sections/:sectionId", async (req, res) => {
  const { sectionId } = req.params;
  const { content } = req.body;

  if (!content) {
    return res.status(400).json({ error: "Content is required" });
  }

  const updated = updateSectionContent(sectionId, content);
  if (!updated) {
    return res.status(404).json({ error: "Section not found or no RFP loaded" });
  }

  res.json({ status: "updated", message: "Section updated", sectionId });

  // Trigger re-review
  try {
    await reReviewSection(sectionId);
  } catch (error) {
    console.error("Re-review error:", error);
    broadcast({ type: "error", agent: "system", message: `Re-review failed: ${error}` });
  }
});

/**
 * Run integration check
 */
app.post("/api/integration-check", async (req, res) => {
  const context = getStoredContext();
  if (!context) {
    return res.status(400).json({ error: "No RFP loaded. Run full review first." });
  }

  res.json({ status: "started", message: "Integration check started" });

  try {
    await runIntegrationCheck();
  } catch (error) {
    console.error("Integration check error:", error);
    broadcast({ type: "error", agent: "system", message: `Integration check failed: ${error}` });
  }
});

/**
 * Reset state
 */
app.post("/api/reset", (req, res) => {
  clearAllStores();
  broadcast({ type: "phase", agent: "system", message: "State reset" });
  res.json({ status: "reset", message: "All state cleared" });
});

// Start server
const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`
╔══════════════════════════════════════════════════════════════════════╗
║           AI SOLICITATION ADVISOR - Server Running                   ║
╚══════════════════════════════════════════════════════════════════════╝

  Server:    http://localhost:${PORT}
  Frontend:  http://localhost:${PORT}
  API:       http://localhost:${PORT}/api

  Endpoints:
    GET  /api/events          - SSE stream for real-time updates
    GET  /api/rfps            - List available RFPs
    GET  /api/rfps/:id        - Get RFP details
    GET  /api/state           - Get current review state
    POST /api/review/:rfpId   - Start full review
    PUT  /api/sections/:id    - Update section & re-review
    POST /api/integration-check - Run pre-publish check
    POST /api/reset           - Clear all state
`);
});
