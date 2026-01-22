/**
 * RFP Agent Tools
 *
 * These tools allow the agent to interact with the RFP database and
 * submit recommendations. The agent decides which tools to call and when,
 * demonstrating agentic behavior vs. a simple prompt-based approach.
 */

import { tool } from "@langchain/core/tools";
import { z } from "zod";
import {
  fetchRfpById,
  fetchRfpSection,
  getRfpMetadata,
  listAvailableRfps,
  type RfpDocument,
  type RfpSection,
  type SectionRecommendation,
} from "../database/mockRfp.js";

// Store for recommendations (in production, this would be a database)
const recommendationsStore: Map<string, SectionRecommendation[]> = new Map();

/**
 * Tool: Get RFP Document
 * Fetches the complete RFP document including all sections
 */
export const getRfpDocumentTool = tool(
  async ({ rfpId }: { rfpId: string }): Promise<string> => {
    const rfp = fetchRfpById(rfpId);

    if (!rfp) {
      const available = listAvailableRfps();
      return JSON.stringify({
        error: `RFP with ID '${rfpId}' not found`,
        availableRfps: available,
      });
    }

    return JSON.stringify({
      success: true,
      document: {
        id: rfp.id,
        title: rfp.title,
        agency: rfp.agency,
        deadline: rfp.deadline,
        estimatedValue: rfp.estimatedValue,
        status: rfp.status,
        totalSections: rfp.sections.length,
        sections: rfp.sections.map((s) => ({
          id: s.id,
          title: s.title,
          order: s.order,
          contentPreview: s.content.substring(0, 100) + "...",
          wordCount: s.content.split(/\s+/).length,
        })),
      },
    });
  },
  {
    name: "getRfpDocument",
    description:
      "Fetches an RFP document from the database by its ID. Returns document metadata and a list of all sections with previews. Use this first to understand the structure of the RFP before analyzing individual sections.",
    schema: z.object({
      rfpId: z.string().describe("The unique identifier of the RFP document (e.g., 'RFP-2024-001')"),
    }),
  }
);

/**
 * Tool: Get RFP Section
 * Fetches a specific section's full content for detailed analysis
 */
export const getRfpSectionTool = tool(
  async ({ rfpId, sectionId }: { rfpId: string; sectionId: string }): Promise<string> => {
    const section = fetchRfpSection(rfpId, sectionId);

    if (!section) {
      const rfp = fetchRfpById(rfpId);
      if (!rfp) {
        return JSON.stringify({ error: `RFP '${rfpId}' not found` });
      }
      return JSON.stringify({
        error: `Section '${sectionId}' not found in RFP '${rfpId}'`,
        availableSections: rfp.sections.map((s) => s.id),
      });
    }

    return JSON.stringify({
      success: true,
      section: {
        id: section.id,
        title: section.title,
        order: section.order,
        content: section.content,
        wordCount: section.content.split(/\s+/).length,
      },
    });
  },
  {
    name: "getRfpSection",
    description:
      "Fetches the full content of a specific section from an RFP document. Use this to get detailed content for analysis after identifying which sections need review.",
    schema: z.object({
      rfpId: z.string().describe("The unique identifier of the RFP document"),
      sectionId: z.string().describe("The section identifier (e.g., 'exec-summary', 'tech-approach')"),
    }),
  }
);

/**
 * Tool: Submit Section Recommendation
 * Submits improvement recommendations for a specific RFP section
 */
export const submitRecommendationTool = tool(
  async ({
    rfpId,
    sectionId,
    sectionTitle,
    issues,
    recommendations,
    priority,
    score,
  }: {
    rfpId: string;
    sectionId: string;
    sectionTitle: string;
    issues: string[];
    recommendations: string[];
    priority: "high" | "medium" | "low";
    score: number;
  }): Promise<string> => {
    const recommendation: SectionRecommendation = {
      sectionId,
      sectionTitle,
      issues,
      recommendations,
      priority,
      score,
    };

    // Store the recommendation
    const existing = recommendationsStore.get(rfpId) || [];
    const filtered = existing.filter((r) => r.sectionId !== sectionId);
    filtered.push(recommendation);
    recommendationsStore.set(rfpId, filtered);

    return JSON.stringify({
      success: true,
      message: `Recommendation submitted for section '${sectionTitle}'`,
      recommendation,
    });
  },
  {
    name: "submitRecommendation",
    description:
      "Submits improvement recommendations for a specific RFP section. Call this after analyzing a section to record your findings and suggestions.",
    schema: z.object({
      rfpId: z.string().describe("The RFP document ID"),
      sectionId: z.string().describe("The section ID being reviewed"),
      sectionTitle: z.string().describe("The human-readable section title"),
      issues: z
        .array(z.string())
        .describe("List of specific issues or weaknesses identified in this section"),
      recommendations: z
        .array(z.string())
        .describe("List of specific, actionable recommendations to improve this section"),
      priority: z
        .enum(["high", "medium", "low"])
        .describe("Priority level: high = critical issues, medium = important improvements, low = minor enhancements"),
      score: z
        .number()
        .min(1)
        .max(10)
        .describe("Quality score from 1-10, where 10 is excellent and 1 is very poor"),
    }),
  }
);

/**
 * Tool: Get All Recommendations
 * Retrieves all submitted recommendations for an RFP
 */
export const getAllRecommendationsTool = tool(
  async ({ rfpId }: { rfpId: string }): Promise<string> => {
    const recommendations = recommendationsStore.get(rfpId) || [];

    if (recommendations.length === 0) {
      return JSON.stringify({
        success: true,
        message: "No recommendations have been submitted yet for this RFP",
        recommendations: [],
      });
    }

    // Calculate overall statistics
    const avgScore = recommendations.reduce((sum, r) => sum + r.score, 0) / recommendations.length;
    const highPriority = recommendations.filter((r) => r.priority === "high").length;
    const mediumPriority = recommendations.filter((r) => r.priority === "medium").length;
    const lowPriority = recommendations.filter((r) => r.priority === "low").length;

    return JSON.stringify({
      success: true,
      summary: {
        totalSectionsReviewed: recommendations.length,
        averageScore: avgScore.toFixed(1),
        priorityBreakdown: {
          high: highPriority,
          medium: mediumPriority,
          low: lowPriority,
        },
      },
      recommendations: recommendations.sort((a, b) => {
        const priorityOrder = { high: 0, medium: 1, low: 2 };
        return priorityOrder[a.priority] - priorityOrder[b.priority];
      }),
    });
  },
  {
    name: "getAllRecommendations",
    description:
      "Retrieves all submitted recommendations for an RFP, including summary statistics. Use this to compile the final report after reviewing all sections.",
    schema: z.object({
      rfpId: z.string().describe("The RFP document ID"),
    }),
  }
);

// Export all tools as an array for easy registration with the agent
export const rfpTools = [
  getRfpDocumentTool,
  getRfpSectionTool,
  submitRecommendationTool,
  getAllRecommendationsTool,
];

// Helper to clear recommendations (useful for testing)
export function clearRecommendations(rfpId?: string): void {
  if (rfpId) {
    recommendationsStore.delete(rfpId);
  } else {
    recommendationsStore.clear();
  }
}

// Helper to get recommendations directly (for displaying results)
export function getStoredRecommendations(rfpId: string): SectionRecommendation[] {
  return recommendationsStore.get(rfpId) || [];
}
