import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { createHash } from 'crypto';
import { PrismaService } from '../../common/prisma.service';
import { CreateSessionDto, UpdateSessionDto, SendMessageDto, CreateKnowledgeEntryDto, SaveCompiledExecutionDto } from './dto/compiler.dto';
import { LlmService } from '../llm/llm.service';

type CompilerActor = { sub?: string; role?: string } | undefined;

@Injectable()
export class CompilerService {
  constructor(
    private prisma: PrismaService,
    private readonly llmService: LlmService,
  ) {}

  // ---- Sessions ----

  async listSessions(userId?: string) {
    const where = userId ? { userId } : {};
    return this.prisma.compilerSession.findMany({
      where,
      orderBy: { updatedAt: 'desc' },
      include: { _count: { select: { messages: true, requirements: true } } },
    });
  }

  private async assertSessionAccess(sessionId: string, user?: CompilerActor) {
    const session = await this.prisma.compilerSession.findUnique({ where: { id: sessionId } });
    if (!session) throw new NotFoundException('Session not found');
    if (user && user.role !== 'admin' && session.userId !== user.sub) {
      throw new ForbiddenException('You do not have access to this compiler session');
    }
    return session;
  }

  async getSession(id: string, user?: CompilerActor) {
    await this.assertSessionAccess(id, user);
    const session = await this.prisma.compilerSession.findUnique({
      where: { id },
      include: {
        messages: { orderBy: { createdAt: 'asc' } },
        requirements: { orderBy: { createdAt: 'asc' } },
      },
    });
    if (!session) throw new NotFoundException('Session not found');
    return session;
  }

  async createSession(dto: CreateSessionDto, userId?: string) {
    return this.prisma.compilerSession.create({
      data: {
        title: dto.title,
        inputType: dto.inputType || 'TEXT',
        inputRaw: dto.inputRaw,
        aiModel: dto.aiModel || 'gpt-4o',
        aiProvider: dto.aiProvider || 'openai',
        userId: userId || 'anonymous',
      },
    });
  }

  async updateSession(id: string, dto: UpdateSessionDto, user?: CompilerActor) {
    await this.assertSessionAccess(id, user);
    return this.prisma.compilerSession.update({
      where: { id },
      data: dto as unknown as Parameters<typeof this.prisma.compilerSession.update>[0]['data'],
    });
  }

  async deleteSession(id: string, user?: CompilerActor) {
    await this.assertSessionAccess(id, user);
    return this.prisma.compilerSession.delete({ where: { id } });
  }

  // ---- Messages ----

  async getMessages(sessionId: string, user?: CompilerActor) {
    await this.assertSessionAccess(sessionId, user);
    return this.prisma.compilerMessage.findMany({
      where: { sessionId },
      orderBy: { createdAt: 'asc' },
    });
  }

  async sendMessage(sessionId: string, dto: SendMessageDto, user?: CompilerActor) {
    const session = await this.assertSessionAccess(sessionId, user);

    // Client messages are always USER; server owns AI/SYSTEM roles.
    await this.prisma.compilerMessage.create({
      data: {
        sessionId,
        role: 'USER',
        content: dto.content,
        messageType: dto.messageType || 'ANSWER',
        metadata: dto.metadata as never,
      },
    });

    await this.prisma.compilerSession.update({
      where: { id: sessionId },
      data: { updatedAt: new Date() },
    });

    try {
      const recentMessages = await this.prisma.compilerMessage.findMany({
        where: { sessionId },
        orderBy: { createdAt: 'asc' },
        take: 20,
      });

      const chatMessages = recentMessages
        .filter((m) => m.role === 'USER' || m.role === 'AI')
        .map((m) => ({ role: m.role === 'AI' ? 'assistant' as const : 'user' as const, content: m.content }));

      const aiResponse = await this.llmService.chat(
        chatMessages,
        `You are Kuber Alpha's Strategy Compiler Engine - an AI that helps traders design options strategies.
You are assisting with session: "${session.title}".
Be concise, helpful, and ask targeted questions to gather strategy requirements.
If the user provides strategy details, extract and confirm them.
Keep responses under 3 paragraphs.`,
      );

      if (aiResponse.text) {
        await this.prisma.compilerMessage.create({
          data: {
            sessionId,
            role: 'AI',
            content: aiResponse.text,
            messageType: 'QUESTION',
          },
        });
      }
    } catch {
      // LLM unavailable - silently skip auto-response
    }

    return this.getSession(sessionId, user);
  }

  // ---- Requirements ----

  async getRequirements(sessionId: string, user?: CompilerActor) {
    await this.assertSessionAccess(sessionId, user);
    return this.prisma.compilerRequirement.findMany({
      where: { sessionId },
      orderBy: { createdAt: 'asc' },
    });
  }

  async updateRequirement(id: string, value: string | undefined, status?: string, user?: CompilerActor) {
    const req = await this.prisma.compilerRequirement.findUnique({ where: { id } });
    if (!req) throw new NotFoundException('Requirement not found');
    await this.assertSessionAccess(req.sessionId, user);
    if (value === undefined && status === undefined) {
      throw new BadRequestException('value or status is required');
    }
    const data: { value?: string; status?: string } = {};
    if (value !== undefined) data.value = value;
    if (status !== undefined) data.status = status;
    return this.prisma.compilerRequirement.update({ where: { id }, data });
  }

  // ---- Knowledge ----

  async listKnowledge(category?: string) {
    const where = category ? { category } : {};
    return this.prisma.knowledgeEntry.findMany({
      where,
      orderBy: { updatedAt: 'desc' },
    });
  }

  async searchKnowledge(query: string) {
    return this.prisma.knowledgeEntry.findMany({
      where: {
        OR: [
          { title: { contains: query, mode: 'insensitive' } },
          { content: { contains: query, mode: 'insensitive' } },
          { tags: { has: query } },
        ],
      },
      orderBy: { updatedAt: 'desc' },
      take: 20,
    });
  }

  async createKnowledge(dto: CreateKnowledgeEntryDto) {
    return this.prisma.knowledgeEntry.create({
      data: {
        title: dto.title,
        category: dto.category,
        content: dto.content,
        tags: dto.tags || [],
        source: dto.source || 'MANUAL',
        sourceSessionId: dto.sourceSessionId,
        embedding: [],
      },
    });
  }

  async getKnowledge(id: string) {
    const entry = await this.prisma.knowledgeEntry.findUnique({ where: { id } });
    if (!entry) throw new NotFoundException('Knowledge entry not found');
    return entry;
  }

  async deleteKnowledge(id: string) {
    const entry = await this.prisma.knowledgeEntry.findUnique({ where: { id } });
    if (!entry) throw new NotFoundException('Knowledge entry not found');
    return this.prisma.knowledgeEntry.delete({ where: { id } });
  }

  // ---- Compiled execution objects (Sprint 32: persisted instead of localStorage only) ----

  async listCompiledExecutions(limit = 100) {
    return this.prisma.compiledExecution.findMany({
      orderBy: { compiledAt: 'desc' },
      take: Math.min(Math.max(limit, 1), 300),
    });
  }

  async saveCompiledExecution(dto: SaveCompiledExecutionDto, user?: CompilerActor) {
    // Deterministic fallback id prevents duplicate rows when the client omits configId.
    const configId =
      dto.configId ||
      createHash('sha256')
        .update(JSON.stringify({ name: dto.name, payload: dto.payload }))
        .digest('hex')
        .slice(0, 32);
    const existing = await this.prisma.compiledExecution.findFirst({
      where: { configId },
      select: { id: true },
    });
    if (existing) {
      return this.prisma.compiledExecution.update({
        where: { id: existing.id },
        data: {
          name: dto.name,
          family: dto.family ?? null,
          hash: dto.hash ?? null,
          payload: dto.payload as object,
          compiledAt: new Date(),
          ...(user?.sub ? { createdById: user.sub } : {}),
        },
      });
    }
    return this.prisma.compiledExecution.create({
      data: {
        configId,
        name: dto.name,
        family: dto.family ?? null,
        hash: dto.hash ?? null,
        payload: dto.payload as object,
        createdById: user?.sub ?? null,
      },
    });
  }

  async deleteCompiledExecution(id: string, user?: CompilerActor) {
    const existing = await this.prisma.compiledExecution.findUnique({
      where: { id },
      select: { id: true, createdById: true },
    });
    if (!existing) throw new NotFoundException('Compiled execution not found');
    if (user && user.role !== 'admin' && existing.createdById && existing.createdById !== user.sub) {
      throw new ForbiddenException('You can only delete your own compiled executions');
    }
    await this.prisma.compiledExecution.delete({ where: { id } });
    return { deleted: true, id };
  }

  // ---- Stats ----

  async getStats(userId?: string) {
    const where = userId ? { userId } : {};
    const [sessions, messages, knowledge] = await Promise.all([
      this.prisma.compilerSession.findMany({ where, select: { status: true } }),
      this.prisma.compilerMessage.count(),
      this.prisma.knowledgeEntry.count(),
    ]);
    return {
      totalSessions: sessions.length,
      activeSessions: sessions.filter((s) => s.status === 'COLLECTING' || s.status === 'ANALYZING').length,
      completedSessions: sessions.filter((s) => s.status === 'COMPLETE').length,
      totalMessages: messages,
      totalKnowledge: knowledge,
    };
  }
}
