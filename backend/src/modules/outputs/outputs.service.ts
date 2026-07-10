import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../common/prisma.service';

@Injectable()
export class OutputsService {
  constructor(private prisma: PrismaService) {}

  async generate(strategyId: string) {
    const strategy = await this.prisma.strategy.findUnique({
      where: { id: strategyId },
      include: { dna: true },
    });
    if (!strategy) throw new Error('Strategy not found');

    const date = new Date().toISOString();
    const versionNum = parseInt(strategy.version || '1', 10) || 1;

    const outputs = {
      strategyDocument: this.generateDoc(strategy, date, strategy.version || '1.0.0'),
      developerLogic: this.generateDeveloperLogic(strategy, strategy.version || '1.0.0'),
      tradePlan: this.generateTradePlan(strategy),
      stateMachine: this.generateStateMachine(),
      flowDiagram: this.generateFlowDiagram(),
      strategyJSON: JSON.stringify(strategy, null, 2),
      configurationSummary: this.generateConfigSummary(strategy, strategy.version || '1.0.0'),
      developerChecklist: this.generateChecklist(),
    };

    // Generate DNA
    const dna = await this.prisma.strategyDNA.upsert({
      where: { strategyId },
      update: {
        version: versionNum,
        signature: `KUBER-${strategy.family || 'GEN'}-${strategy.version || '1.0.0'}-${date.substring(0, 10)}`,
        hash: `0x${Buffer.from(strategy.id).toString('hex').substring(0, 16)}`,
        components: {
          market: strategy.marketSelection || {},
          entry: strategy.entryRules || {},
          adjustments: strategy.adjustments || [],
        },
      },
      create: {
        strategyId,
        version: versionNum,
        signature: `KUBER-${strategy.family || 'GEN'}-${strategy.version || '1.0.0'}-${date.substring(0, 10)}`,
        hash: `0x${Buffer.from(strategy.id).toString('hex').substring(0, 16)}`,
        components: {
          market: strategy.marketSelection || {},
          entry: strategy.entryRules || {},
          adjustments: strategy.adjustments || [],
        },
      },
    });

    // Persist outputs to GeneratedOutput table
    const records = Object.entries(outputs).map(([type, content]) => ({
      strategyId,
      type,
      content: typeof content === 'string' ? content : JSON.stringify(content),
      version: versionNum,
    }));
    await this.prisma.generatedOutput.createMany({ data: records });

    return { ...outputs, strategyDNA: dna };
  }

  private generateDoc(s: any, date: string, version: string): string {
    return `# ${s.name}
## Version ${version}
**Family:** ${s.family || 'N/A'} | **Category:** ${s.category || 'N/A'}
**Owner:** ${s.owner || 'N/A'} | **Created:** ${date}

### Description
${s.description || ''}

### Configuration
${JSON.stringify(s, null, 2)}`;
  }

  private generateDeveloperLogic(s: any, version: string): string {
    return `# Developer Logic: ${s.name}
## Version ${version}

## Entry Logic
\`\`\`
WHEN EntryConditions ARE MET:
  SELECT Strike
  CALCULATE Position
  APPLY Hedge
\`\`\`

## Risk Management
- Stop Loss configured
- Portfolio limits applied
`;
  }

  private generateTradePlan(s: any): string {
    return `# Trade Plan: ${s.name}

## Pre-Trade Checklist
- [ ] Market conditions verified
- [ ] Entry conditions monitored
- [ ] Risk limits confirmed

## Execution Plan
1. Monitor for eligible conditions
2. Execute entry on signal
3. Apply hedge
4. Set stop loss & target
`;
  }

  private generateStateMachine(): string {
    return `# Strategy State Machine

States:
- MONITORING
- ENTERED
- HEDGED
- ADJUSTING
- STOPPED
- EXITED
- DISABLED
`;
  }

  private generateFlowDiagram(): string {
    return `# Strategy Flow Diagram

MONITORING → ENTERED → HEDGED → [ADJUSTING] → EXITED
                              ↓
                           STOPPED
`;
  }

  private generateConfigSummary(s: any, version: string): string {
    return `# Configuration Summary: ${s.name}

- Version: ${version}
- Markets: ${JSON.stringify(s.marketSelection || {})}
- Risk Profile: ${s.riskProfile || 'N/A'}
`;
  }

  private generateChecklist(): string {
    return `# Developer Checklist

## Pre-Development
- [ ] Strategy document reviewed
- [ ] Trade plan understood

## Implementation
- [ ] Entry logic
- [ ] Risk management
- [ ] Exit logic

## Testing
- [ ] Unit tests
- [ ] Edge cases
`;
  }
}
