# RFP Solicitation Advisor

A LangGraph-based multi-agent system that reviews RFP (Request for Proposal) documents and provides intelligent, cross-section-aware recommendations.

## Overview

This demonstrates the power of an **agentic approach** versus a traditional system prompt:

- **Orchestrator Agent** - Analyzes the full RFP to establish baselines and section dependencies
- **Section Agents** - Review individual sections with awareness of the entire document
- **Integration Agent** - Performs pre-publish cross-section consistency checks

## Architecture

```
┌─────────────────────────────────────────────────────────────────────────┐
│                         Full Review Workflow                             │
├─────────────────────────────────────────────────────────────────────────┤
│                                                                          │
│   ┌──────────────────────────────────────────────────────────────────┐  │
│   │                     PHASE 1: ORCHESTRATOR                         │  │
│   │  • Loads complete RFP document                                    │  │
│   │  • Analyzes all sections to understand scope                      │  │
│   │  • Establishes baselines (team size, timeline, budget)            │  │
│   │  • Maps section dependencies                                      │  │
│   └────────────────────────────┬─────────────────────────────────────┘  │
│                                │                                         │
│                                ▼                                         │
│   ┌──────────────────────────────────────────────────────────────────┐  │
│   │                  PHASE 2: SECTION AGENTS                          │  │
│   │  For each section (with global context):                          │  │
│   │  • Evaluate internal quality                                      │  │
│   │  • Check cross-section consistency                                │  │
│   │  • Verify alignment with baselines                                │  │
│   │  • Submit review with issues, recommendations, concerns           │  │
│   └────────────────────────────┬─────────────────────────────────────┘  │
│                                │                                         │
│                                ▼                                         │
│   ┌──────────────────────────────────────────────────────────────────┐  │
│   │                PHASE 3: INTEGRATION CHECK                         │  │
│   │  • Reviews all section analyses                                   │  │
│   │  • Identifies cross-section contradictions                        │  │
│   │  • Flags critical issues before submission                        │  │
│   └──────────────────────────────────────────────────────────────────┘  │
│                                                                          │
└─────────────────────────────────────────────────────────────────────────┘
```

## Features

### Full Review
- Orchestrator establishes global context and baselines
- Each section is reviewed with awareness of the entire document
- Sections can reference and check consistency with other sections

### Per-Section Re-review
- After editing a section, only that section is re-reviewed
- Maintains full RFP context for consistency checking
- Faster than full re-review

### Pre-publish Integration Check
- Lightweight agent scans for cross-section issues
- Categorizes by severity: critical, warning, info
- Catches contradictions before submission

## Project Structure

```
src/
├── agent/
│   ├── state.ts      # State with global context, reviews, issues
│   └── graph.ts      # Multi-agent graphs (orchestrator, section, integration)
├── database/
│   └── mockRfp.ts    # Mock RFP data
├── tools/
│   └── rfpTools.ts   # Tools for each agent type
└── server.ts         # Express API + SSE streaming

public/
└── index.html        # Frontend with live agent activity
```

## Setup

1. **Install dependencies**
   ```bash
   npm install
   ```

2. **Configure environment**
   ```bash
   cp .env.example .env
   # Add your ANTHROPIC_API_KEY
   ```

3. **Run the server**
   ```bash
   npm run dev
   ```

4. **Open the frontend**
   ```
   http://localhost:3000
   ```

## API Endpoints

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/api/events` | SSE stream for real-time agent updates |
| GET | `/api/rfps` | List available RFPs |
| GET | `/api/rfps/:id` | Get RFP details |
| GET | `/api/state` | Get current review state |
| POST | `/api/review/:rfpId` | Start full review |
| PUT | `/api/sections/:id` | Update section & trigger re-review |
| POST | `/api/integration-check` | Run pre-publish check |
| POST | `/api/reset` | Clear all state |

## Frontend Features

The frontend demonstrates the agent's capabilities:

- **Live Activity Log** - Watch the agent work in real-time
- **Section List** - See review status and scores at a glance
- **Section Editor** - Edit content and trigger re-review
- **Recommendations Panel** - View issues and suggestions per section
- **Cross-Section Issues** - See integration check results
- **Summary Stats** - Overall score and issue counts

## Why Multi-Agent?

| Single Prompt | Multi-Agent System |
|---------------|-------------------|
| Reviews in isolation | Full document awareness |
| No baseline context | Orchestrator establishes expectations |
| No cross-checks | Section agents verify consistency |
| Single pass | Per-section re-review on edit |
| No final validation | Integration agent catches issues |

## Data Structures

### Section Review
```typescript
interface SectionReview {
  sectionId: string;
  sectionTitle: string;
  score: number;              // 1-10
  priority: "high" | "medium" | "low";
  issues: string[];           // Problems found
  recommendations: string[];  // Suggestions
  crossSectionConcerns: string[];  // Inconsistencies
  reviewedAt: string;
}
```

### Cross-Section Issue
```typescript
interface CrossSectionIssue {
  id: string;
  severity: "critical" | "warning" | "info";
  sections: string[];         // Affected section IDs
  issue: string;              // Description
  recommendation: string;     // How to fix
}
```

## Demo Workflow

1. Click **Start Review** to begin full analysis
2. Watch the **Agent Activity** panel as:
   - Orchestrator loads and analyzes the RFP
   - Section agents review each section with context
   - Integration agent checks for cross-section issues
3. Click a section to view its recommendations
4. Edit the content and click **Save & Re-review**
5. Click **Pre-publish Check** before final submission

## License

MIT
