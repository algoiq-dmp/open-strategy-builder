export interface TopologyNode {
  id: string;
  label: string;
  tier: number;
  description: string;
  responsibilities: string[];
  connectedTo: string[];
}

export const ecosystemTopology: { nodes: TopologyNode[]; layers: string[] } = {
  layers: [
    "Security & Communication",
    "Market Data Pipeline",
    "Intelligence & Analytics",
    "Strategy & Execution",
    "Community & Management",
  ],
  nodes: [
    { id: "suraksha", label: "Suraksha", tier: 0, description: "Universal Security Framework", responsibilities: ["Authentication", "Authorization", "Encryption"], connectedTo: ["narad", "rakshak"] },
    { id: "narad", label: "Narad", tier: 0, description: "Enterprise Communication Layer", responsibilities: ["Inter-service messaging", "Event streaming", "Service discovery"], connectedTo: ["all"] },
    { id: "extranet", label: "Extranet", tier: 1, description: "Market Data Gateway", responsibilities: ["Exchange connectivity", "Data ingestion"], connectedTo: ["ganesh"] },
    { id: "ganesh", label: "Ganesh", tier: 1, description: "Data Validation Engine", responsibilities: ["Data cleansing", "Quality checks"], connectedTo: ["lakshmi", "garuda"] },
    { id: "lakshmi", label: "Lakshmi", tier: 1, description: "Data Enrichment Engine", responsibilities: ["Greeks", "Indicators", "Analytics"], connectedTo: ["suchak", "manthan", "strategy-factory"] },
    { id: "suchak", label: "Suchak", tier: 1, description: "Signal & Alert Engine", responsibilities: ["Signal generation", "Alert management"], connectedTo: ["kavach", "strategy-factory"] },
    { id: "garuda", label: "Garuda", tier: 1, description: "Low-Latency Distribution", responsibilities: ["High-speed data delivery"], connectedTo: ["delta-xi"] },
    { id: "manthan", label: "Manthan", tier: 2, description: "AI/ML Research Platform", responsibilities: ["ML models", "Predictive analytics"], connectedTo: ["strategy-factory", "talkdelta", "talkoptions", "ai-agents"] },
    { id: "kavach", label: "Kavach", tier: 2, description: "Risk Management System", responsibilities: ["Risk limits", "Circuit breakers"], connectedTo: ["dxcc", "kuber-alpha"] },
    { id: "rakshak", label: "Rakshak", tier: 2, description: "Compliance Enforcement", responsibilities: ["Audit logging", "Policy enforcement"], connectedTo: ["suraksha"] },
    { id: "strategy-factory", label: "Strategy Factory", tier: 3, description: "Strategy Development Platform", responsibilities: ["AI strategy builder", "Backtesting", "Optimization"], connectedTo: ["dxcc", "ai-agents"] },
    { id: "delta-xi", label: "Delta XI", tier: 3, description: "Arbitrage Engine", responsibilities: ["Delta-one", "Index arbitrage"], connectedTo: ["kuber-alpha"] },
    { id: "spread-watch", label: "Spread Watch", tier: 3, description: "Options Spread Monitor", responsibilities: ["Spread detection", "Opportunity scoring"], connectedTo: ["strategy-factory"] },
    { id: "dxcc", label: "DXCC", tier: 3, description: "Strategy Compiler", responsibilities: ["Compilation", "DNA validation"], connectedTo: ["kuber-alpha"] },
    { id: "kuber-alpha", label: "Kuber Alpha", tier: 3, description: "Portfolio & Execution", responsibilities: ["Capital allocation", "Order execution"], connectedTo: ["vega"] },
    { id: "vega", label: "Vega OMS", tier: 3, description: "Order Management", responsibilities: ["Order routing", "FIX protocol"], connectedTo: ["broker"] },
    { id: "ai-agents", label: "AI Agents", tier: 3, description: "Autonomous Trading Agents", responsibilities: ["Autonomous research", "Self-optimization"], connectedTo: ["strategy-factory"] },
    { id: "talkdelta", label: "TalkDelta", tier: 4, description: "Delta Trading Community", responsibilities: ["Community", "AI assistant"], connectedTo: ["manthan"] },
    { id: "talkoptions", label: "TalkOptions", tier: 4, description: "Options Community", responsibilities: ["Education", "Community"], connectedTo: ["manthan"] },
    { id: "aalap-mis", label: "AALAP MIS", tier: 4, description: "Management Information", responsibilities: ["Reporting", "BI dashboards"], connectedTo: ["all"] },
  ],
};
