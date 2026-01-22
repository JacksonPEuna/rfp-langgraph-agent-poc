/**
 * Agent State Definition
 *
 * Defines the state structure for the RFP Solicitation Advisor agent.
 * The state tracks the conversation history and any metadata needed
 * during the agent's execution.
 */

import { Annotation, messagesStateReducer } from "@langchain/langgraph";
import { BaseMessage } from "@langchain/core/messages";

/**
 * Agent State Annotation
 *
 * Uses LangGraph's Annotation system to define the state schema.
 * The messages array uses the built-in reducer to properly handle
 * message accumulation across agent turns.
 */
export const AgentState = Annotation.Root({
  // The conversation messages - uses built-in reducer for proper message handling
  messages: Annotation<BaseMessage[]>({
    reducer: messagesStateReducer,
  }),

  // The RFP ID being analyzed (set at the start of the session)
  rfpId: Annotation<string>({
    reducer: (_, next) => next,
  }),

  // Tracks which sections have been reviewed
  reviewedSections: Annotation<string[]>({
    reducer: (prev, next) => [...new Set([...(prev || []), ...next])],
  }),

  // Flag indicating if the review is complete
  isComplete: Annotation<boolean>({
    reducer: (_, next) => next,
  }),
});

export type AgentStateType = typeof AgentState.State;
