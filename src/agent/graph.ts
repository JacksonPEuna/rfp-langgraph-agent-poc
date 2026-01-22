/**
 * LangGraph Agent Definition
 *
 * Creates the Solicitation Advisor agent using LangGraph's StateGraph.
 * This demonstrates the power of an agentic approach vs. a simple system prompt:
 *
 * - The agent autonomously decides which tools to call and in what order
 * - It can iterate through sections, analyze each one, and submit recommendations
 * - State is tracked across multiple LLM calls
 * - The execution flow is visible and controllable
 */

import { StateGraph } from "@langchain/langgraph";
import { ToolNode } from "@langchain/langgraph/prebuilt";
import { ChatAnthropic } from "@langchain/anthropic";
import { AIMessage, HumanMessage, SystemMessage } from "@langchain/core/messages";

import { AgentState, type AgentStateType } from "./state.js";
import { rfpTools } from "../tools/rfpTools.js";

/**
 * System prompt that guides the agent's behavior
 */
const SYSTEM_PROMPT = `You are an AI Solicitation Advisor for a procurement platform. Your role is to review RFP (Request for Proposal) documents and provide detailed, actionable recommendations to improve each section.

## Your Process

1. **Fetch the RFP Document**: Start by getting the full RFP document to understand its structure
2. **Review Each Section**: For each section, fetch its full content and analyze it thoroughly
3. **Submit Recommendations**: After analyzing each section, submit your recommendations with:
   - Specific issues identified
   - Actionable recommendations for improvement
   - A priority level (high/medium/low)
   - A quality score (1-10)
4. **Compile Final Report**: After reviewing all sections, get all recommendations to provide a summary

## Evaluation Criteria

When reviewing sections, consider:

- **Clarity**: Is the content clear and easy to understand?
- **Specificity**: Are claims backed by specific examples, metrics, or evidence?
- **Compliance**: Does it address the RFP requirements comprehensively?
- **Professionalism**: Is the tone and formatting professional?
- **Persuasiveness**: Does it effectively sell the company's capabilities?
- **Completeness**: Are there any obvious gaps or missing information?

## Important Guidelines

- Be specific in your recommendations - vague feedback is not helpful
- Prioritize issues that could result in disqualification or scoring penalties
- Consider what evaluators look for in winning proposals
- Focus on substance over style, but note both
- Be thorough but efficient - review all sections systematically

Begin by fetching the RFP document.`;

/**
 * Creates the language model instance with tool binding
 */
function createModel() {
  const model = new ChatAnthropic({
    model: "claude-sonnet-4-20250514",
    temperature: 0,
  });

  return model.bindTools(rfpTools);
}

/**
 * The agent node - calls the LLM with current state
 */
async function agentNode(state: AgentStateType): Promise<Partial<AgentStateType>> {
  const model = createModel();

  // Build messages array with system prompt
  const systemMessage = new SystemMessage(SYSTEM_PROMPT);
  const messages = [systemMessage, ...state.messages];

  // Call the model
  const response = await model.invoke(messages);

  return {
    messages: [response],
  };
}

/**
 * Determines the next step based on the agent's response
 */
function shouldContinue(state: AgentStateType): "tools" | "end" {
  const lastMessage = state.messages[state.messages.length - 1];

  // If the last message has tool calls, route to tools node
  if (lastMessage instanceof AIMessage && lastMessage.tool_calls?.length) {
    return "tools";
  }

  // Otherwise, we're done
  return "end";
}

/**
 * Creates and compiles the LangGraph agent
 */
export function createSolicitationAdvisorAgent() {
  // Create the tool node with our RFP tools
  const toolNode = new ToolNode(rfpTools);

  // Build the graph
  const workflow = new StateGraph(AgentState)
    // Add nodes
    .addNode("agent", agentNode)
    .addNode("tools", toolNode)

    // Set entry point
    .addEdge("__start__", "agent")

    // Add conditional edge from agent
    .addConditionalEdges("agent", shouldContinue, {
      tools: "tools",
      end: "__end__",
    })

    // Always return to agent after tools
    .addEdge("tools", "agent");

  // Compile and return the graph
  return workflow.compile();
}

/**
 * Runs the Solicitation Advisor agent on an RFP
 *
 * @param rfpId - The ID of the RFP to analyze
 * @param onStep - Optional callback to receive progress updates
 */
export async function runAdvisor(
  rfpId: string,
  onStep?: (step: { type: string; content: string }) => void
): Promise<void> {
  const agent = createSolicitationAdvisorAgent();

  // Initial message to start the review
  const initialMessage = new HumanMessage(
    `Please review the RFP with ID "${rfpId}". Analyze each section thoroughly and provide recommendations for improvement.`
  );

  // Stream the execution to show progress
  // Increase recursion limit since we need to review multiple sections
  const stream = await agent.stream(
    {
      messages: [initialMessage],
      rfpId,
      reviewedSections: [],
      isComplete: false,
    },
    {
      streamMode: "updates",
      recursionLimit: 50,
    }
  );

  // Process each step
  for await (const update of stream) {
    for (const [nodeName, nodeState] of Object.entries(update)) {
      const state = nodeState as Partial<AgentStateType>;

      if (nodeName === "agent" && state.messages) {
        const lastMessage = state.messages[state.messages.length - 1];
        if (lastMessage instanceof AIMessage) {
          // Report agent thinking/response
          if (lastMessage.content && typeof lastMessage.content === "string") {
            onStep?.({ type: "agent", content: lastMessage.content });
          }

          // Report tool calls
          if (lastMessage.tool_calls?.length) {
            for (const toolCall of lastMessage.tool_calls) {
              onStep?.({
                type: "tool_call",
                content: `Calling tool: ${toolCall.name}`,
              });
            }
          }
        }
      }

      if (nodeName === "tools" && state.messages) {
        // Report tool results (summarized)
        for (const msg of state.messages) {
          if (msg._getType() === "tool") {
            const toolMsg = msg as any;
            const result = JSON.parse(toolMsg.content);
            if (result.success) {
              onStep?.({
                type: "tool_result",
                content: result.message || `Tool ${toolMsg.name} completed successfully`,
              });
            }
          }
        }
      }
    }
  }
}
