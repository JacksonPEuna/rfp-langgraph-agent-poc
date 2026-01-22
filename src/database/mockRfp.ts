/**
 * Mock RFP Database
 *
 * Simulates a database containing RFP documents for the procurement platform.
 * In production, this would be replaced with actual database queries.
 */

export interface RfpSection {
  id: string;
  title: string;
  content: string;
  order: number;
}

export interface RfpDocument {
  id: string;
  title: string;
  agency: string;
  deadline: string;
  estimatedValue: string;
  status: "draft" | "review" | "submitted";
  sections: RfpSection[];
}

export interface SectionRecommendation {
  sectionId: string;
  sectionTitle: string;
  issues: string[];
  recommendations: string[];
  priority: "high" | "medium" | "low";
  score: number;
}

// Mock RFP Database
const rfpDatabase: Map<string, RfpDocument> = new Map([
  [
    "RFP-2024-001",
    {
      id: "RFP-2024-001",
      title: "Enterprise Cloud Infrastructure Modernization Services",
      agency: "State Department of Technology",
      deadline: "2024-03-15",
      estimatedValue: "$2.5M - $5M",
      status: "draft",
      sections: [
        {
          id: "exec-summary",
          title: "Executive Summary",
          order: 1,
          content: `Our company provides cloud services. We have been in business for 10 years and have many customers. We think we would be good for this project because we have experience with cloud things.

We will move your systems to the cloud and make them better. Our team knows about AWS and Azure. We have done similar projects before.

Please choose us for this contract.`,
        },
        {
          id: "tech-approach",
          title: "Technical Approach",
          order: 2,
          content: `We will use a phased approach:

Phase 1: Look at current systems
Phase 2: Plan the migration
Phase 3: Do the migration
Phase 4: Test everything
Phase 5: Go live

We will use containerization and maybe Kubernetes. Our team will work with your team to figure out the details. We have tools that help with migrations.

Security will be important and we will make sure things are secure.`,
        },
        {
          id: "qualifications",
          title: "Company Qualifications",
          order: 3,
          content: `Founded in 2014
50 employees
Based in Austin, TX

We have done projects for:
- A healthcare company
- Some government agencies
- A few financial institutions

Our team has certifications in various cloud platforms.`,
        },
        {
          id: "staffing",
          title: "Staffing Plan",
          order: 4,
          content: `Project Manager - John Smith (15 years experience)
Lead Architect - TBD
Development Team - 4-6 developers as needed
QA Lead - Jane Doe

We will assign resources based on project needs. Additional staff can be brought in if required.`,
        },
        {
          id: "pricing",
          title: "Pricing Structure",
          order: 5,
          content: `We offer competitive rates:

Senior Consultant: $200/hour
Consultant: $150/hour
Junior Consultant: $100/hour

Project estimate: $2.8M (rough estimate, subject to change based on requirements)

Travel and expenses billed separately.`,
        },
        {
          id: "timeline",
          title: "Project Timeline",
          order: 6,
          content: `Total project duration: 12-18 months

Key milestones:
- Start: Month 1
- Assessment complete: Month 3
- Migration planning: Month 4-6
- Migration execution: Month 7-14
- Testing and go-live: Month 15-18

Timeline subject to change based on scope.`,
        },
        {
          id: "risk-mgmt",
          title: "Risk Management",
          order: 7,
          content: `Risks we might encounter:
- Technical issues during migration
- Staff availability
- Scope changes
- Budget overruns

We will manage risks by having meetings and updating stakeholders. Our PM will track risks in a spreadsheet.`,
        },
        {
          id: "references",
          title: "Past Performance & References",
          order: 8,
          content: `Reference 1:
Company: ABC Healthcare
Contact: Bob Johnson
Project: Cloud migration
Outcome: Successful

Reference 2:
A state agency (name withheld for confidentiality)
We did a similar project for them.

We can provide more references upon request.`,
        },
      ],
    },
  ],
]);

/**
 * Fetches an RFP document by ID from the mock database
 */
export function fetchRfpById(rfpId: string): RfpDocument | null {
  return rfpDatabase.get(rfpId) || null;
}

/**
 * Fetches a specific section from an RFP document
 */
export function fetchRfpSection(rfpId: string, sectionId: string): RfpSection | null {
  const rfp = rfpDatabase.get(rfpId);
  if (!rfp) return null;
  return rfp.sections.find((s) => s.id === sectionId) || null;
}

/**
 * Lists all available RFP IDs in the database
 */
export function listAvailableRfps(): string[] {
  return Array.from(rfpDatabase.keys());
}

/**
 * Gets RFP metadata without full section content
 */
export function getRfpMetadata(rfpId: string): Omit<RfpDocument, "sections"> & { sectionIds: string[] } | null {
  const rfp = rfpDatabase.get(rfpId);
  if (!rfp) return null;

  const { sections, ...metadata } = rfp;
  return {
    ...metadata,
    sectionIds: sections.map((s) => s.id),
  };
}
