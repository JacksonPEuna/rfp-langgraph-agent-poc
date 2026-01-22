# RFP Solicitation Advisor

A LangGraph-based AI agent that reviews RFP (Request for Proposal) documents and provides section-by-section recommendations for improvement.

## Overview

This project demonstrates the power of an **agentic approach** versus a traditional system prompt approach for RFP analysis. Instead of sending the entire document to an LLM in one call, the agent:

1. Queries the database to fetch the RFP document
2. Iterates through each section independently
3. Analyzes content and submits structured recommendations
4. Compiles a prioritized final report

## Architecture

```
┌─────────────────────────────────────────────────────────────────┐
│                        LangGraph Agent                          │
├─────────────────────────────────────────────────────────────────┤
│                                                                 │
│   ┌──────────┐     ┌───────────┐     ┌──────────────────┐      │
│   │  Agent   │────▶│   Tools   │────▶│  Recommendations │      │
│   │  (LLM)   │◀────│   Node    │     │      Store       │      │
│   └──────────┘     └───────────┘     └──────────────────┘      │
│        │                                                        │
│        ▼                                                        │
│   ┌──────────────────────────────────────────────────────┐     │
│   │                    Tool Functions                     │     │
│   ├──────────────┬──────────────┬─────────────────┬──────┤     │
│   │getRfpDocument│getRfpSection │submitRecommend- │getAll│     │
│   │              │              │ation            │Recom-│     │
│   │              │              │                 │menda-│     │
│   │              │              │                 │tions │     │
│   └──────────────┴──────────────┴─────────────────┴──────┘     │
│                                                                 │
└─────────────────────────────────────────────────────────────────┘
```

## Project Structure

```
src/
├── agent/
│   ├── state.ts      # LangGraph state annotation
│   └── graph.ts      # Agent graph definition
├── database/
│   └── mockRfp.ts    # Mock RFP data and types
├── tools/
│   └── rfpTools.ts   # Tool definitions for the agent
└── index.ts          # Demo runner with formatted output
```

## Tools

| Tool | Description |
|------|-------------|
| `getRfpDocument` | Fetches RFP metadata and list of sections |
| `getRfpSection` | Retrieves full content of a specific section |
| `submitRecommendation` | Records analysis results for a section |
| `getAllRecommendations` | Compiles the final prioritized report |

## Recommendation Output

Each section receives a structured recommendation:

```typescript
interface SectionRecommendation {
  sectionId: string;
  sectionTitle: string;
  issues: string[];           // Specific problems identified
  recommendations: string[];  // Actionable improvements
  priority: "high" | "medium" | "low";
  score: number;              // Quality score 1-10
}
```

## Setup

1. **Install dependencies**
   ```bash
   npm install
   ```

2. **Configure environment**
   ```bash
   cp .env.example .env
   # Edit .env and add your Anthropic API key
   ```

3. **Run the agent**
   ```bash
   npm run dev
   ```

## Example Output

```
📄 RFP DOCUMENT INFORMATION
──────────────────────────────────────────────────────────────────────
   ID:       RFP-2024-001
   Title:    Enterprise Cloud Infrastructure Modernization Services
   Agency:   State Department of Technology
   Sections: 8

🤖 AGENT EXECUTION LOG
──────────────────────────────────────────────────────────────────────
🔧 Calling tool: getRfpDocument
   ✓ Tool getRfpDocument completed successfully
🔧 Calling tool: getRfpSection
   ✓ Tool getRfpSection completed successfully
🔧 Calling tool: submitRecommendation
   ✓ Recommendation submitted for section 'Executive Summary'
...

📊 RECOMMENDATIONS SUMMARY
──────────────────────────────────────────────────────────────────────
   Sections Reviewed: 8/8
   Average Score:     2.8/10
   Priority Breakdown:
     🔴 High:   6
     🟡 Medium: 2
     🟢 Low:    0
```

## Why Agentic?

| Traditional Approach | LangGraph Agent |
|---------------------|-----------------|
| Single LLM call with full document | Focused analysis per section |
| No visibility into reasoning | Full execution trace |
| Unstructured output | Typed, mappable recommendations |
| Hard to extend | Add tools without changing core logic |
| Context limits with large RFPs | Manages context efficiently |

## Integration

The recommendation structure maps directly to section IDs, making it straightforward to display recommendation cards in a frontend:

```typescript
// Fetch recommendations for display
const recommendations = getStoredRecommendations("RFP-2024-001");

// Map to UI components
recommendations.forEach(rec => {
  displayCard(rec.sectionId, {
    title: rec.sectionTitle,
    priority: rec.priority,
    score: rec.score,
    issues: rec.issues,
    suggestions: rec.recommendations
  });
});
```

## License

MIT
