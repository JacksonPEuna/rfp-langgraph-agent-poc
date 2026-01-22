/**
 * RFP Agent Tools
 *
 * Tools for the orchestrator and section agents to interact with
 * the RFP database and submit analysis results.
 */

import { tool } from "@langchain/core/tools";
import { z } from "zod";
import { fetchRfpById, listAvailableRfps } from "../database/mockRfp.js";
import type { RfpGlobalContext, SectionReview, CrossSectionIssue } from "../agent/state.js";

// In-memory stores (in production, these would be database tables)
let globalContextStore: RfpGlobalContext | null = null;
let sectionReviewsStore: Record<string, SectionReview> = {};
let crossSectionIssuesStore: CrossSectionIssue[] = [];

/**
 * Tool: Load Full RFP Document
 * Used by orchestrator to load the complete RFP and establish global context
 */
export const loadFullRfpTool = tool(
  async ({ rfpId }: { rfpId: string }): Promise<string> => {
    const rfp = fetchRfpById(rfpId);

    if (!rfp) {
      return JSON.stringify({
        success: false,
        error: `RFP '${rfpId}' not found`,
        availableRfps: listAvailableRfps(),
      });
    }

    // Build initial global context
    const context: RfpGlobalContext = {
      rfpId: rfp.id,
      title: rfp.title,
      agency: rfp.agency,
      deadline: rfp.deadline,
      estimatedValue: rfp.estimatedValue,
      sections: rfp.sections.map((s) => ({
        id: s.id,
        title: s.title,
        content: s.content,
        order: s.order,
      })),
      sectionDependencies: [],
      baselines: {
        expectedTeamSize: "",
        expectedTimeline: "",
        expectedBudgetRange: rfp.estimatedValue,
        keyRequirements: [],
        complianceNeeds: [],
      },
    };

    globalContextStore = context;

    return JSON.stringify({
      success: true,
      message: "RFP loaded successfully",
      rfp: {
        id: rfp.id,
        title: rfp.title,
        agency: rfp.agency,
        deadline: rfp.deadline,
        estimatedValue: rfp.estimatedValue,
        sectionCount: rfp.sections.length,
        sections: rfp.sections.map((s) => ({
          id: s.id,
          title: s.title,
          order: s.order,
          wordCount: s.content.split(/\s+/).length,
          content: s.content,
        })),
      },
    });
  },
  {
    name: "loadFullRfp",
    description:
      "Loads the complete RFP document including all section content. Use this first to understand the full document before analyzing individual sections.",
    schema: z.object({
      rfpId: z.string().describe("The RFP document ID"),
    }),
  }
);

/**
 * Tool: Set RFP Baselines
 * Used by orchestrator after initial analysis to establish baselines
 */
export const setBaselinesTool = tool(
  async ({
    expectedTeamSize,
    expectedTimeline,
    expectedBudgetRange,
    keyRequirements,
    complianceNeeds,
    sectionDependencies,
  }: {
    expectedTeamSize: string;
    expectedTimeline: string;
    expectedBudgetRange: string;
    keyRequirements: string[];
    complianceNeeds: string[];
    sectionDependencies: { sectionId: string; dependsOn: string[]; description: string }[];
  }): Promise<string> => {
    if (!globalContextStore) {
      return JSON.stringify({ success: false, error: "No RFP loaded. Call loadFullRfp first." });
    }

    globalContextStore.baselines = {
      expectedTeamSize,
      expectedTimeline,
      expectedBudgetRange,
      keyRequirements,
      complianceNeeds,
    };
    globalContextStore.sectionDependencies = sectionDependencies;

    return JSON.stringify({
      success: true,
      message: "Baselines and dependencies established",
      baselines: globalContextStore.baselines,
      dependencyCount: sectionDependencies.length,
    });
  },
  {
    name: "setBaselines",
    description:
      "Sets the baseline expectations and section dependencies after analyzing the full RFP. This context will be used by section agents.",
    schema: z.object({
      expectedTeamSize: z.string().describe("Expected team size based on project scope"),
      expectedTimeline: z.string().describe("Expected timeline based on project scope"),
      expectedBudgetRange: z.string().describe("Expected budget range"),
      keyRequirements: z.array(z.string()).describe("Key requirements that must be addressed"),
      complianceNeeds: z.array(z.string()).describe("Compliance requirements identified"),
      sectionDependencies: z
        .array(
          z.object({
            sectionId: z.string(),
            dependsOn: z.array(z.string()),
            description: z.string(),
          })
        )
        .describe("Dependencies between sections"),
    }),
  }
);

/**
 * Tool: Submit Section Review
 * Used by section agents to submit their analysis
 */
export const submitSectionReviewTool = tool(
  async ({
    sectionId,
    sectionTitle,
    score,
    priority,
    issues,
    recommendations,
    crossSectionConcerns,
  }: {
    sectionId: string;
    sectionTitle: string;
    score: number;
    priority: "high" | "medium" | "low";
    issues: string[];
    recommendations: string[];
    crossSectionConcerns: string[];
  }): Promise<string> => {
    const review: SectionReview = {
      sectionId,
      sectionTitle,
      score,
      priority,
      issues,
      recommendations,
      crossSectionConcerns,
      reviewedAt: new Date().toISOString(),
    };

    sectionReviewsStore[sectionId] = review;

    return JSON.stringify({
      success: true,
      message: `Review submitted for '${sectionTitle}'`,
      review,
    });
  },
  {
    name: "submitSectionReview",
    description:
      "Submits the analysis results for a specific section. Include any concerns about consistency with other sections.",
    schema: z.object({
      sectionId: z.string().describe("The section ID"),
      sectionTitle: z.string().describe("The section title"),
      score: z.number().min(1).max(10).describe("Quality score 1-10"),
      priority: z.enum(["high", "medium", "low"]).describe("Priority level for improvements"),
      issues: z.array(z.string()).describe("Specific issues identified"),
      recommendations: z.array(z.string()).describe("Actionable recommendations"),
      crossSectionConcerns: z
        .array(z.string())
        .describe("Concerns about consistency with other sections"),
    }),
  }
);

/**
 * Tool: Submit Cross-Section Issues
 * Used by integration agent to flag issues spanning multiple sections
 */
export const submitCrossSectionIssuesTool = tool(
  async ({
    issues,
  }: {
    issues: { severity: "critical" | "warning" | "info"; sections: string[]; issue: string; recommendation: string }[];
  }): Promise<string> => {
    crossSectionIssuesStore = issues.map((issue, index) => ({
      id: `cross-${index + 1}`,
      ...issue,
    }));

    return JSON.stringify({
      success: true,
      message: `Submitted ${issues.length} cross-section issues`,
      issues: crossSectionIssuesStore,
    });
  },
  {
    name: "submitCrossSectionIssues",
    description: "Submits issues that span multiple sections, identified during integration check.",
    schema: z.object({
      issues: z
        .array(
          z.object({
            severity: z.enum(["critical", "warning", "info"]),
            sections: z.array(z.string()).describe("Section IDs involved"),
            issue: z.string().describe("Description of the inconsistency"),
            recommendation: z.string().describe("How to resolve it"),
          })
        )
        .describe("Cross-section issues found"),
    }),
  }
);

/**
 * Tool: Get Global Context
 * Used by section agents to access shared context
 */
export const getGlobalContextTool = tool(
  async (): Promise<string> => {
    if (!globalContextStore) {
      return JSON.stringify({ success: false, error: "No global context available" });
    }

    return JSON.stringify({
      success: true,
      context: globalContextStore,
    });
  },
  {
    name: "getGlobalContext",
    description: "Retrieves the global RFP context including baselines and all section content.",
    schema: z.object({}),
  }
);

/**
 * Tool: Get All Reviews
 * Used to compile final results
 */
export const getAllReviewsTool = tool(
  async (): Promise<string> => {
    const reviews = Object.values(sectionReviewsStore);

    if (reviews.length === 0) {
      return JSON.stringify({ success: true, message: "No reviews submitted yet", reviews: [] });
    }

    const avgScore = reviews.reduce((sum, r) => sum + r.score, 0) / reviews.length;
    const highCount = reviews.filter((r) => r.priority === "high").length;
    const mediumCount = reviews.filter((r) => r.priority === "medium").length;
    const lowCount = reviews.filter((r) => r.priority === "low").length;

    return JSON.stringify({
      success: true,
      summary: {
        sectionsReviewed: reviews.length,
        averageScore: avgScore.toFixed(1),
        highPriority: highCount,
        mediumPriority: mediumCount,
        lowPriority: lowCount,
        totalIssues: reviews.reduce((sum, r) => sum + r.issues.length, 0),
      },
      reviews: reviews.sort((a, b) => {
        const order = { high: 0, medium: 1, low: 2 };
        return order[a.priority] - order[b.priority];
      }),
      crossSectionIssues: crossSectionIssuesStore,
    });
  },
  {
    name: "getAllReviews",
    description: "Retrieves all section reviews and cross-section issues for final compilation.",
    schema: z.object({}),
  }
);

// Export tools grouped by agent type
export const orchestratorTools = [loadFullRfpTool, setBaselinesTool, getGlobalContextTool, getAllReviewsTool];

export const sectionAgentTools = [getGlobalContextTool, submitSectionReviewTool];

export const integrationAgentTools = [getGlobalContextTool, getAllReviewsTool, submitCrossSectionIssuesTool];

export const allTools = [
  loadFullRfpTool,
  setBaselinesTool,
  getGlobalContextTool,
  submitSectionReviewTool,
  submitCrossSectionIssuesTool,
  getAllReviewsTool,
];

// Helper functions for external access
export function getStoredContext(): RfpGlobalContext | null {
  return globalContextStore;
}

export function getStoredReviews(): Record<string, SectionReview> {
  return sectionReviewsStore;
}

export function getStoredCrossSectionIssues(): CrossSectionIssue[] {
  return crossSectionIssuesStore;
}

export function clearAllStores(): void {
  globalContextStore = null;
  sectionReviewsStore = {};
  crossSectionIssuesStore = [];
}

export function updateSectionContent(sectionId: string, newContent: string): boolean {
  if (!globalContextStore) return false;

  const section = globalContextStore.sections.find((s) => s.id === sectionId);
  if (!section) return false;

  section.content = newContent;

  // Mark the section review as stale by removing it
  delete sectionReviewsStore[sectionId];

  return true;
}
