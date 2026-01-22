/**
 * Agent State Definition
 *
 * Defines the state structure for the RFP Solicitation Advisor agent.
 * Includes shared global context that flows between orchestrator and section agents.
 */

import { Annotation, messagesStateReducer } from "@langchain/langgraph";
import { BaseMessage } from "@langchain/core/messages";

/**
 * RFP Global Context - shared across all agents
 * This provides the holistic view needed for cross-section awareness
 */
export interface RfpGlobalContext {
  rfpId: string;
  title: string;
  agency: string;
  deadline: string;
  estimatedValue: string;

  // Full document content for reference
  sections: {
    id: string;
    title: string;
    content: string;
    order: number;
  }[];

  // Dependencies and relationships between sections
  sectionDependencies: {
    sectionId: string;
    dependsOn: string[];
    description: string;
  }[];

  // Baseline expectations derived from initial analysis
  baselines: {
    expectedTeamSize: string;
    expectedTimeline: string;
    expectedBudgetRange: string;
    keyRequirements: string[];
    complianceNeeds: string[];
  };
}

/**
 * Section Review Result
 */
export interface SectionReview {
  sectionId: string;
  sectionTitle: string;
  score: number;
  priority: "high" | "medium" | "low";
  issues: string[];
  recommendations: string[];
  crossSectionConcerns: string[];
  reviewedAt: string;
}

/**
 * Cross-Section Issue from integration check
 */
export interface CrossSectionIssue {
  id: string;
  severity: "critical" | "warning" | "info";
  sections: string[];
  issue: string;
  recommendation: string;
}

/**
 * Overall RFP State
 */
export interface RfpState {
  status: "pending" | "reviewing" | "reviewed" | "edited" | "ready";
  overallScore: number;
  totalIssues: number;
  highPriorityCount: number;
  mediumPriorityCount: number;
  lowPriorityCount: number;
  lastReviewedAt: string;
  sectionsReviewed: string[];
}

/**
 * Agent State Annotation for LangGraph
 */
export const AgentState = Annotation.Root({
  messages: Annotation<BaseMessage[]>({
    reducer: messagesStateReducer,
  }),

  // Global context shared across all agents
  globalContext: Annotation<RfpGlobalContext | null>({
    reducer: (_, next) => next,
  }),

  // Section reviews indexed by section ID
  sectionReviews: Annotation<Record<string, SectionReview>>({
    reducer: (prev, next) => ({ ...prev, ...next }),
  }),

  // Cross-section issues from integration check
  crossSectionIssues: Annotation<CrossSectionIssue[]>({
    reducer: (_, next) => next,
  }),

  // Overall RFP state
  rfpState: Annotation<RfpState>({
    reducer: (prev, next) => ({ ...prev, ...next }),
  }),

  // Current operation being performed
  currentOperation: Annotation<string>({
    reducer: (_, next) => next,
  }),
});

export type AgentStateType = typeof AgentState.State;
