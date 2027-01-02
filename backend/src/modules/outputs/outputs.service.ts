import { Injectable, NotFoundException } from '@nestjs/common';
import * as crypto from 'crypto';
import { PrismaService } from '../../common/prisma.service';

@Injectable()
export class OutputsService {
  constructor(private prisma: PrismaService) {}

  async generate(strategyId: string) {
    const strategy = await this.prisma.strategy.findUnique({
      where: { id: strategyId },
      include: { dna: true, legs: { orderBy: { legNumber: 'asc' } } },
    });
    if (!strategy) throw new NotFoundException('Strategy not found');

    const date = new Date().toISOString();
    const versionNum = parseInt(strategy.version || '1', 10) || 1;

    const outputs = {
      strategyDocument: this.generateDoc(strategy, date, strategy.version || '1.0.0'),
      developerLogic: this.generateDeveloperLogic(strategy, strategy.version || '1.0.0'),
      tradePlan: this.generateTradePlan(strategy),
      stateMachine: this.generateStateMachine(strategy),
      flowDiagram: this.generateFlowDiagram(strategy),
      strategyJSON: JSON.stringify(strategy, null, 2),
      configurationSummary: this.generateConfigSummary(strategy, strategy.version || '1.0.0'),
      developerChecklist: this.generateChecklist(strategy),
    };

    const components = {
      family: strategy.family,
      version: strategy.version,
      legs: (strategy as any).legs || [],
      market: strategy.marketSelection || {},
      entry: strategy.entryRules || {},
      strike: strategy.strikeConfig || {},
      hedge: strategy.hedgeConfig || {},
      adjustments: strategy.adjustments || [],
      position: strategy.positionSizing || {},
      stopLoss: strategy.stopLossConfig || {},
      exit: strategy.exitConfig || {},
      portfolio: strategy.portfolioRules || {},
    };
    const hash = this.hashComponents(components);
    const signature = `KUBER-${strategy.family || 'GEN'}-${strategy.version || '1.0.0'}-${hash.slice(2, 10)}`;

    const dna = await this.prisma.strategyDNA.upsert({
      where: { strategyId },
      update: { version: versionNum, signature, hash, components },
      create: { strategyId, version: versionNum, signature, hash, components },
    });

    const records = Object.entries(outputs).map(([type, content]) => ({
      strategyId,
      type,
      content: typeof content === 'string' ? content : JSON.stringify(content),
      version: versionNum,
    }));
    await this.prisma.generatedOutput.createMany({ data: records });

    return { ...outputs, strategyDNA: dna };
  }

  private hashComponents(components: unknown): string {
    const digest = crypto.createHash('sha256').update(JSON.stringify(components)).digest('hex');
    return `0x${digest.slice(0, 32)}`;
  }

  private legLines(s: any): string {
    const legs: any[] = s.legs || [];
    if (legs.length === 0) return '_No legs configured._';
    return legs
      .map((leg, index) => {
        const distance = leg.strikeDistance ? ` +${leg.strikeDistance}` : '';
        return `${index + 1}. **${leg.action}** ${leg.quantity ?? 1} × ${leg.side} — ${leg.strikeMethod}${distance}, ${leg.expiry}, lot ratio ${leg.lotRatio ?? 1}`;
      })
      .join('\n');
  }

  private generateDoc(s: any, date: string, version: string): string {
    return `# ${s.name}
## Version ${version}

**Family:** ${s.family || 'N/A'} | **Category:** ${s.category || 'N/A'}
**Owner:** ${s.owner || 'N/A'} | **Generated:** ${date}
**Risk profile:** ${s.riskProfile || 'N/A'} | **Objective:** ${s.objective || 'N/A'}

### Description
${s.description || '_No description._'}

### Legs
${this.legLines(s)}

### Market selection
\`\`\`json
${JSON.stringify(s.marketSelection || {}, null, 2)}
\`\`\`

### Entry rules
\`\`\`json
${JSON.stringify(s.entryRules || {}, null, 2)}
\`\`\`

### Risk and exit
- Stop loss: \`${JSON.stringify(s.stopLossConfig || {})}\`
- Exit: \`${JSON.stringify(s.exitConfig || {})}\`
- Portfolio: \`${JSON.stringify(s.portfolioRules || {})}\`
`;
  }

  private generateDeveloperLogic(s: any, version: string): string {
    const legs: any[] = s.legs || [];
    const entry = s.entryRules || {};
    const adjustments: any[] = s.adjustments || [];
    return `# Developer Logic: ${s.name}
## Version ${version}

## Legs
${this.legLines(s)}

## Entry
\`\`\`json
${JSON.stringify(entry, null, 2)}
\`\`\`

## Adjustments (${adjustments.length})
${adjustments.length ? adjustments.map((a, i) => `${i + 1}. ${a.name || a.type || 'Adjustment'} — ${a.action || ''} (priority ${a.priority ?? 1}, max ${a.maxExecutions ?? 1})`).join('\n') : '_None configured._'}

## Risk controls
- Stop loss: \`${JSON.stringify(s.stopLossConfig || {})}\`
- Position sizing: \`${JSON.stringify(s.positionSizing || {})}\`
- Portfolio limits: \`${JSON.stringify(s.portfolioRules || {})}\`

## Exit
\`\`\`json
${JSON.stringify(s.exitConfig || {}, null, 2)}
\`\`\`

## Execution
\`\`\`
WHEN entry conditions are satisfied:
  for each of ${legs.length} leg(s): place the configured order
  apply hedge if hedgeEnabled
  register stop loss and exit rules
  monitor adjustments in priority order
\`\`\`
`;
  }

  private generateTradePlan(s: any): string {
    const legs: any[] = s.legs || [];
    return `# Trade Plan: ${s.name}

## Pre-trade checklist
- [ ] Market regime matches \`${s.riskProfile || 'configured profile'}\`
- [ ] Expiry selected: ${[...new Set(legs.map((l) => l.expiry))].join(', ') || 'n/a'}
- [ ] Margin available for ${legs.length} leg(s)
- [ ] Entry rules evaluated

## Legs
${this.legLines(s)}

## Execution sequence
1. Evaluate entry rules.
2. Place ${legs.length} leg(s) as configured.
3. Apply hedge where enabled.
4. Register stop loss, target and time exit.
5. Track adjustments in priority order.
`;
  }

  private generateStateMachine(s: any): string {
    const states = ['MONITORING', 'ENTERED'];
    if (s.hedgeConfig && s.hedgeConfig.type && s.hedgeConfig.type !== 'NONE') states.push('HEDGED');
    if ((s.adjustments || []).length) states.push('ADJUSTING');
    if (s.stopLossConfig && Object.keys(s.stopLossConfig).length) states.push('STOPPED');
    states.push('EXITED', 'DISABLED');
    return `# Strategy State Machine: ${s.name}

States:
${states.map((x) => `- ${x}`).join('\n')}

Transitions:
- MONITORING → ENTERED when entry rules pass
- ENTERED → HEDGED when hedge is applied
- ENTERED → ADJUSTING when an adjustment trigger fires
- ENTERED/HEDGED/ADJUSTING → STOPPED when the stop loss triggers
- ENTERED/HEDGED/ADJUSTING → EXITED when exit rules trigger
- Any → DISABLED on manual disable
`;
  }

  private generateFlowDiagram(s: any): string {
    return `# Strategy Flow Diagram: ${s.name}

\`\`\`mermaid
flowchart LR
  M[Monitoring] -->|entry rules| E[Entered]
  E -->|hedge| H[Hedged]
  E -->|adjustment| A[Adjusting]
  H --> A
  E -->|stop| S[Stopped]
  H -->|stop| S
  A -->|stop| S
  E -->|exit| X[Exited]
  H -->|exit| X
  A -->|exit| X
\`\`\`
`;
  }

  private generateConfigSummary(s: any, version: string): string {
    return `# Configuration Summary: ${s.name}

- Version: ${version}
- Family: ${s.family || 'N/A'}
- Risk profile: ${s.riskProfile || 'N/A'}
- Legs: ${(s.legs || []).length}
- Markets: ${JSON.stringify(s.marketSelection || {})}
- Entry groups: ${(s.entryRules?.groups || []).length}
- Adjustments: ${(s.adjustments || []).length}
- Stop loss: ${JSON.stringify(s.stopLossConfig || {})}
- Exit: ${JSON.stringify(s.exitConfig || {})}
`;
  }

  private generateChecklist(s: any): string {
    const legs = (s.legs || []).length;
    return `# Developer Checklist: ${s.name}

## Configuration
- [${legs > 0 ? 'x' : ' '}] Legs configured (${legs})
- [${s.entryRules ? 'x' : ' '}] Entry rules defined
- [${s.strikeConfig ? 'x' : ' '}] Strike selection defined
- [${s.hedgeConfig ? 'x' : ' '}] Hedge defined
- [${s.stopLossConfig ? 'x' : ' '}] Stop loss defined
- [${s.exitConfig ? 'x' : ' '}] Exit rules defined

## Implementation
- [ ] Entry evaluator matches the rule JSON
- [ ] Order placement uses the leg configuration
- [ ] Position sizing matches the configured unit
- [ ] Risk checks run before every order
- [ ] Adjustments execute in priority order

## Testing
- [ ] Replay a historical session
- [ ] Verify stop-loss and exit triggers
- [ ] Verify hedge and adjustment paths
`;
  }
}
