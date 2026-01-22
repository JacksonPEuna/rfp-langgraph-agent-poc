/**
 * RFP Solicitation Advisor - Demo Runner
 *
 * This demonstrates the LangGraph-based agent reviewing an RFP document
 * and providing section-by-section recommendations.
 */

import { runAdvisor } from "./agent/graph.js";
import { getStoredRecommendations, clearRecommendations } from "./tools/rfpTools.js";
import { fetchRfpById } from "./database/mockRfp.js";

// ANSI color codes for terminal output
const colors = {
  reset: "\x1b[0m",
  bright: "\x1b[1m",
  dim: "\x1b[2m",
  green: "\x1b[32m",
  yellow: "\x1b[33m",
  blue: "\x1b[34m",
  magenta: "\x1b[35m",
  cyan: "\x1b[36m",
  red: "\x1b[31m",
};

function log(message: string, color: keyof typeof colors = "reset") {
  console.log(`${colors[color]}${message}${colors.reset}`);
}

function separator() {
  console.log(colors.dim + "─".repeat(70) + colors.reset);
}

async function main() {
  const rfpId = "RFP-2024-001";

  // Clear any previous recommendations
  clearRecommendations(rfpId);

  // Display header
  console.log("\n");
  log("╔══════════════════════════════════════════════════════════════════════╗", "cyan");
  log("║           AI SOLICITATION ADVISOR - LangGraph Agent Demo             ║", "cyan");
  log("╚══════════════════════════════════════════════════════════════════════╝", "cyan");
  console.log("\n");

  // Display RFP info
  const rfp = fetchRfpById(rfpId);
  if (!rfp) {
    log(`Error: RFP ${rfpId} not found`, "red");
    return;
  }

  log("📄 RFP DOCUMENT INFORMATION", "bright");
  separator();
  console.log(`   ID:       ${rfp.id}`);
  console.log(`   Title:    ${rfp.title}`);
  console.log(`   Agency:   ${rfp.agency}`);
  console.log(`   Deadline: ${rfp.deadline}`);
  console.log(`   Value:    ${rfp.estimatedValue}`);
  console.log(`   Sections: ${rfp.sections.length}`);
  separator();
  console.log("\n");

  log("🤖 AGENT EXECUTION LOG", "bright");
  separator();
  log("Starting agent analysis...\n", "dim");

  let stepCount = 0;

  // Run the advisor agent
  await runAdvisor(rfpId, (step) => {
    stepCount++;

    if (step.type === "agent" && step.content) {
      log(`\n💭 Agent Thinking:`, "magenta");
      // Truncate long content for readability
      const content = step.content.length > 500 ? step.content.substring(0, 500) + "..." : step.content;
      console.log(colors.dim + content + colors.reset);
    } else if (step.type === "tool_call") {
      log(`\n🔧 ${step.content}`, "yellow");
    } else if (step.type === "tool_result") {
      log(`   ✓ ${step.content}`, "green");
    }
  });

  separator();
  log(`\nAgent completed in ${stepCount} steps\n`, "dim");

  // Display final recommendations
  const recommendations = getStoredRecommendations(rfpId);

  if (recommendations.length === 0) {
    log("No recommendations were generated.", "red");
    return;
  }

  log("📊 RECOMMENDATIONS SUMMARY", "bright");
  separator();

  // Calculate statistics
  const avgScore = recommendations.reduce((sum, r) => sum + r.score, 0) / recommendations.length;
  const highPriority = recommendations.filter((r) => r.priority === "high").length;
  const mediumPriority = recommendations.filter((r) => r.priority === "medium").length;
  const lowPriority = recommendations.filter((r) => r.priority === "low").length;

  console.log(`   Sections Reviewed: ${recommendations.length}/${rfp.sections.length}`);
  console.log(`   Average Score:     ${avgScore.toFixed(1)}/10`);
  console.log(`   Priority Breakdown:`);
  console.log(`     🔴 High:   ${highPriority}`);
  console.log(`     🟡 Medium: ${mediumPriority}`);
  console.log(`     🟢 Low:    ${lowPriority}`);
  separator();
  console.log("\n");

  // Display individual section recommendations
  log("📝 SECTION-BY-SECTION RECOMMENDATIONS", "bright");
  separator();

  // Sort by priority (high first)
  const sorted = [...recommendations].sort((a, b) => {
    const order = { high: 0, medium: 1, low: 2 };
    return order[a.priority] - order[b.priority];
  });

  for (const rec of sorted) {
    const priorityIcon = rec.priority === "high" ? "🔴" : rec.priority === "medium" ? "🟡" : "🟢";
    const priorityColor = rec.priority === "high" ? "red" : rec.priority === "medium" ? "yellow" : "green";

    console.log("\n");
    log(`${priorityIcon} ${rec.sectionTitle.toUpperCase()}`, "bright");
    log(`   Priority: ${rec.priority.toUpperCase()} | Score: ${rec.score}/10`, priorityColor);

    console.log("\n   Issues Identified:");
    for (const issue of rec.issues) {
      console.log(`   • ${issue}`);
    }

    console.log("\n   Recommendations:");
    for (const suggestion of rec.recommendations) {
      console.log(colors.green + `   → ${suggestion}` + colors.reset);
    }

    separator();
  }

  console.log("\n");
  log("✅ Analysis complete!", "green");
  log("   These recommendations are now ready to be displayed in the procurement platform.", "dim");
  console.log("\n");
}

// Run the demo
main().catch((error) => {
  console.error("Error running advisor:", error);
  process.exit(1);
});
