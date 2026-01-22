/**
 * LangGraph Agent Definition
 *
 * Multi-agent architecture for RFP review:
 * 1. Orchestrator Agent - Loads full RFP, establishes baselines and dependencies
 * 2. Section Agents - Review individual sections with global context
 * 3. Integration Agent - Checks cross-section consistency
 */

import { StateGraph } from "@langchain/langgraph";
import { ToolNode } from "@langchain/langgraph/prebuilt";
import { ChatAnthropic } from "@langchain/anthropic";
import { AIMessage, HumanMessage, SystemMessage } from "@langchain/core/messages";

import { AgentState, type AgentStateType } from "./state.js";
import {
  allTools,
  orchestratorTools,
  sectionAgentTools,
  integrationAgentTools,
  getStoredContext,
  getStoredReviews,
} from "../tools/rfpTools.js";

// Event emitter for streaming updates to frontend
export type AgentEvent = {
  type: "phase" | "tool_call" | "tool_result" | "thinking" | "section_complete" | "complete" | "error";
  agent: string;
  message: string;
  data?: any;
  timestamp: string;
};

export type EventCallback = (event: AgentEvent) => void;

let eventCallback: EventCallback | null = null;

export function setEventCallback(callback: EventCallback | null): void {
  eventCallback = callback;
}

function emit(event: Omit<AgentEvent, "timestamp">): void {
  if (eventCallback) {
    eventCallback({ ...event, timestamp: new Date().toISOString() });
  }
}

/**
 * System Prompts
 */
const ORCHESTRATOR_PROMPT = `You are the Orchestrator Agent for an RFP Solicitation Advisor. Your role is to:

1. Load the full RFP document using the loadFullRfp tool
2. Analyze the complete document to understand:
   - The project scope and requirements
   - Expected team size, timeline, and budget
   - Key compliance and technical requirements
   - Dependencies between sections
3. Use the setBaselines tool to establish these baselines that section agents will reference

After loading the RFP, analyze ALL sections to understand the full picture before setting baselines.
Be specific about dependencies (e.g., "staffing must align with technical approach", "timeline must match project phases").

You have access to the full document - use this to establish a coherent baseline that all section reviews will reference.`;

const SECTION_AGENT_PROMPT = `You are a Section Review Agent for an RFP Solicitation Advisor. You are reviewing a specific section with awareness of the full RFP context.

First, call getGlobalContext to retrieve:
- The full RFP content (all sections)
- Baselines established by the orchestrator
- Section dependencies

Then analyze the assigned section considering:
1. **Internal Quality**: Clarity, specificity, professionalism, completeness
2. **Cross-Section Consistency**: Does this section align with what other sections claim?
   - Does staffing match the technical approach complexity?
   - Does pricing align with the staffing plan?
   - Does timeline match the proposed phases?
   - Do references support the claimed qualifications?
3. **Baseline Alignment**: Does this section meet the established expectations?

Submit your review using submitSectionReview, including any crossSectionConcerns you identify.
Be specific about inconsistencies - cite the conflicting information from other sections.`;

const INTEGRATION_AGENT_PROMPT = `You are the Integration Check Agent for an RFP Solicitation Advisor. Your role is the final quality gate before submission.

1. Call getGlobalContext to get the full RFP context
2. Call getAllReviews to see what section agents found

Analyze the ENTIRE proposal for cross-section issues:
- Contradictions between sections (different team sizes, conflicting timelines)
- Missing connections (technical approach mentions tools not in qualifications)
- Inconsistent tone or level of detail across sections
- Claims in one section not supported by evidence in others

Submit your findings using submitCrossSectionIssues with severity levels:
- critical: Would likely result in disqualification or major scoring penalty
- warning: Notable inconsistency that evaluators may catch
- info: Minor issue worth addressing but not critical

Be the final defense against submitting an inconsistent proposal.`;

/**
 * Create model instances
 */
function createModel(tools: any[]) {
  const model = new ChatAnthropic({
    model: "claude-sonnet-4-20250514",
    temperature: 0,
  });
  return model.bindTools(tools);
}

/**
 * Orchestrator Agent Node
 */
async function orchestratorNode(state: AgentStateType): Promise<Partial<AgentStateType>> {
  emit({ type: "phase", agent: "orchestrator", message: "Starting orchestrator analysis" });

  const model = createModel(orchestratorTools);
  const messages = [new SystemMessage(ORCHESTRATOR_PROMPT), ...state.messages];
  const response = await model.invoke(messages);

  return {
    messages: [response],
    currentOperation: "orchestrator",
  };
}

/**
 * Section Agent Node - reviews a specific section
 */
function createSectionAgentNode(sectionId: string, sectionTitle: string) {
  const systemPrompt = `${SECTION_AGENT_PROMPT}

YOUR ASSIGNED SECTION: "${sectionTitle}" (ID: ${sectionId})

Review this section thoroughly, considering its relationship to all other sections in the RFP.
First call getGlobalContext, then analyze and call submitSectionReview with your findings.`;

  return async (state: AgentStateType): Promise<Partial<AgentStateType>> => {
    emit({
      type: "phase",
      agent: "section",
      message: `Reviewing section: ${sectionTitle}`,
      data: { sectionId },
    });

    const model = createModel(sectionAgentTools);

    // Build messages: system prompt + accumulated conversation
    const messages = [
      new SystemMessage(systemPrompt),
      ...(state.messages.length === 0
        ? [new HumanMessage(`Please review the section "${sectionTitle}" (${sectionId})`)]
        : state.messages),
    ];

    const response = await model.invoke(messages);

    return {
      messages: [response],
      currentOperation: `section:${sectionId}`,
    };
  };
}

/**
 * Integration Agent Node
 */
async function integrationNode(state: AgentStateType): Promise<Partial<AgentStateType>> {
  emit({ type: "phase", agent: "integration", message: "Running integration check" });

  const model = createModel(integrationAgentTools);

  // Build messages: system prompt + accumulated conversation
  const messages = [
    new SystemMessage(INTEGRATION_AGENT_PROMPT),
    ...(state.messages.length === 0
      ? [new HumanMessage("Please perform the integration check across all sections.")]
      : state.messages),
  ];

  const response = await model.invoke(messages);

  return {
    messages: [response],
    currentOperation: "integration",
  };
}

/**
 * Tool node with event emission
 */
function createToolNodeWithEvents(tools: any[]) {
  const toolNode = new ToolNode(tools);

  return async (state: AgentStateType): Promise<Partial<AgentStateType>> => {
    const lastMessage = state.messages[state.messages.length - 1];

    if (lastMessage instanceof AIMessage && lastMessage.tool_calls?.length) {
      for (const tc of lastMessage.tool_calls) {
        emit({
          type: "tool_call",
          agent: state.currentOperation || "unknown",
          message: `Calling: ${tc.name}`,
          data: { tool: tc.name, args: tc.args },
        });
      }
    }

    const result = await toolNode.invoke(state);

    // Emit tool results
    if (result.messages) {
      for (const msg of result.messages) {
        if (msg._getType() === "tool") {
          const toolMsg = msg as any;
          try {
            const parsed = JSON.parse(toolMsg.content);
            emit({
              type: "tool_result",
              agent: state.currentOperation || "unknown",
              message: parsed.message || `${toolMsg.name} completed`,
              data: { tool: toolMsg.name, success: parsed.success },
            });
          } catch {
            emit({
              type: "tool_result",
              agent: state.currentOperation || "unknown",
              message: `${toolMsg.name} completed`,
            });
          }
        }
      }
    }

    return result;
  };
}

/**
 * Router function
 */
function shouldContinue(state: AgentStateType): "tools" | "end" {
  const lastMessage = state.messages[state.messages.length - 1];
  if (lastMessage instanceof AIMessage && lastMessage.tool_calls?.length) {
    return "tools";
  }
  return "end";
}

/**
 * Create Full Review Agent
 * Orchestrator -> Section Agents (all) -> Integration Check
 */
export function createFullReviewAgent() {
  const toolNode = createToolNodeWithEvents(allTools);

  const workflow = new StateGraph(AgentState)
    .addNode("orchestrator", orchestratorNode)
    .addNode("tools", toolNode)
    .addEdge("__start__", "orchestrator")
    .addConditionalEdges("orchestrator", shouldContinue, { tools: "tools", end: "__end__" })
    .addEdge("tools", "orchestrator");

  return workflow.compile();
}

/**
 * Create Section Review Agent (for re-reviewing a single section)
 */
export function createSectionReviewAgent(sectionId: string, sectionTitle: string) {
  const toolNode = createToolNodeWithEvents(sectionAgentTools);
  const sectionNode = createSectionAgentNode(sectionId, sectionTitle);

  const workflow = new StateGraph(AgentState)
    .addNode("section", sectionNode)
    .addNode("tools", toolNode)
    .addEdge("__start__", "section")
    .addConditionalEdges("section", shouldContinue, { tools: "tools", end: "__end__" })
    .addEdge("tools", "section");

  return workflow.compile();
}

/**
 * Create Integration Check Agent
 */
export function createIntegrationAgent() {
  const toolNode = createToolNodeWithEvents(integrationAgentTools);

  const workflow = new StateGraph(AgentState)
    .addNode("integration", integrationNode)
    .addNode("tools", toolNode)
    .addEdge("__start__", "integration")
    .addConditionalEdges("integration", shouldContinue, { tools: "tools", end: "__end__" })
    .addEdge("tools", "integration");

  return workflow.compile();
}

/**
 * Run full RFP review
 */
export async function runFullReview(rfpId: string): Promise<void> {
  emit({ type: "phase", agent: "system", message: "Starting full RFP review" });

  // Phase 1: Orchestrator loads and analyzes full RFP
  const orchestrator = createFullReviewAgent();
  await orchestrator.invoke(
    {
      messages: [new HumanMessage(`Load and analyze the RFP with ID "${rfpId}". Establish baselines and section dependencies.`)],
      globalContext: null,
      sectionReviews: {},
      crossSectionIssues: [],
      rfpState: {
        status: "reviewing",
        overallScore: 0,
        totalIssues: 0,
        highPriorityCount: 0,
        mediumPriorityCount: 0,
        lowPriorityCount: 0,
        lastReviewedAt: new Date().toISOString(),
        sectionsReviewed: [],
      },
      currentOperation: "orchestrator",
    },
    { recursionLimit: 15 }
  );

  // Phase 2: Section agents review each section
  const context = getStoredContext();
  if (!context) {
    emit({ type: "error", agent: "system", message: "Failed to load RFP context" });
    return;
  }

  for (const section of context.sections) {
    emit({
      type: "phase",
      agent: "section",
      message: `Starting review of: ${section.title}`,
      data: { sectionId: section.id },
    });

    const sectionAgent = createSectionReviewAgent(section.id, section.title);
    await sectionAgent.invoke(
      {
        messages: [],
        globalContext: context,
        sectionReviews: {},
        crossSectionIssues: [],
        rfpState: { status: "reviewing" } as any,
        currentOperation: `section:${section.id}`,
      },
      { recursionLimit: 15 }
    );

    emit({
      type: "section_complete",
      agent: "section",
      message: `Completed review of: ${section.title}`,
      data: { sectionId: section.id, review: getStoredReviews()[section.id] },
    });
  }

  // Phase 3: Integration check
  emit({ type: "phase", agent: "integration", message: "Starting integration check" });

  const integrationAgent = createIntegrationAgent();
  await integrationAgent.invoke(
    {
      messages: [],
      globalContext: context,
      sectionReviews: getStoredReviews(),
      crossSectionIssues: [],
      rfpState: { status: "reviewing" } as any,
      currentOperation: "integration",
    },
    { recursionLimit: 15 }
  );

  emit({
    type: "complete",
    agent: "system",
    message: "Full review complete",
    data: { reviews: getStoredReviews() },
  });
}

/**
 * Re-review a single section after edit
 */
export async function reReviewSection(sectionId: string): Promise<void> {
  const context = getStoredContext();
  if (!context) {
    emit({ type: "error", agent: "system", message: "No RFP context available" });
    return;
  }

  const section = context.sections.find((s) => s.id === sectionId);
  if (!section) {
    emit({ type: "error", agent: "system", message: `Section ${sectionId} not found` });
    return;
  }

  emit({
    type: "phase",
    agent: "section",
    message: `Re-reviewing section: ${section.title}`,
    data: { sectionId },
  });

  const sectionAgent = createSectionReviewAgent(section.id, section.title);
  await sectionAgent.invoke(
    {
      messages: [],
      globalContext: context,
      sectionReviews: {},
      crossSectionIssues: [],
      rfpState: { status: "reviewing" } as any,
      currentOperation: `section:${section.id}`,
    },
    { recursionLimit: 15 }
  );

  emit({
    type: "section_complete",
    agent: "section",
    message: `Re-review complete: ${section.title}`,
    data: { sectionId, review: getStoredReviews()[sectionId] },
  });
}

/**
 * Run integration check only
 */
export async function runIntegrationCheck(): Promise<void> {
  const context = getStoredContext();
  if (!context) {
    emit({ type: "error", agent: "system", message: "No RFP context available" });
    return;
  }

  emit({ type: "phase", agent: "integration", message: "Running pre-publish integration check" });

  const integrationAgent = createIntegrationAgent();
  await integrationAgent.invoke(
    {
      messages: [],
      globalContext: context,
      sectionReviews: getStoredReviews(),
      crossSectionIssues: [],
      rfpState: { status: "reviewing" } as any,
      currentOperation: "integration",
    },
    { recursionLimit: 15 }
  );

  emit({
    type: "complete",
    agent: "integration",
    message: "Integration check complete",
  });
}
