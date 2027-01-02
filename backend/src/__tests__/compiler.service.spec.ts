import { describe, it, expect, vi, beforeEach } from 'vitest';
import { Test, TestingModule } from '@nestjs/testing';
import { CompilerService } from '../modules/compiler/compiler.service';
import { PrismaService } from '../common/prisma.service';
import { LlmService } from '../modules/llm/llm.service';
import { NotFoundException } from '@nestjs/common';

describe('CompilerService', () => {
  let service: CompilerService;
  let prisma: any;
  let llmService: any;

  const mockSession = {
    id: 'session-1',
    title: 'Test Session',
    status: 'COLLECTING',
    inputType: 'TEXT',
    inputRaw: null,
    aiModel: 'gpt-4o',
    aiProvider: 'openai',
    userId: 'user-1',
    createdAt: new Date(),
    updatedAt: new Date(),
    messages: [],
    requirements: [],
    _count: { messages: 0, requirements: 0 },
  };

  const mockKnowledge = {
    id: 'kb-1',
    title: 'Short Straddle Guide',
    category: 'STRATEGY',
    content: 'A short straddle involves selling both a call and a put at the same strike.',
    tags: ['short-straddle', 'neutral'],
    source: 'MANUAL',
    sourceSessionId: null,
    embedding: [],
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  const mockPrisma = {
    compilerSession: {
      findMany: vi.fn().mockResolvedValue([mockSession]),
      findUnique: vi.fn().mockResolvedValue(mockSession),
      create: vi.fn().mockResolvedValue({ ...mockSession, id: 'new-session-1' }),
      update: vi.fn().mockResolvedValue({ ...mockSession, title: 'Updated Session' }),
      delete: vi.fn().mockResolvedValue(mockSession),
    },
    compilerMessage: {
      findMany: vi.fn().mockResolvedValue([]),
      create: vi.fn().mockResolvedValue({ id: 'msg-1', sessionId: 'session-1', role: 'USER', content: 'Hello', messageType: 'ANSWER' }),
      count: vi.fn().mockResolvedValue(10),
    },
    compilerRequirement: {
      findMany: vi.fn().mockResolvedValue([]),
      findUnique: vi.fn().mockResolvedValue({ id: 'req-1', sessionId: 'session-1', field: 'family', value: '', status: 'OPEN' }),
      update: vi.fn().mockResolvedValue({ id: 'req-1', value: 'SHORT_STRADDLE', status: 'COLLECTED' }),
    },
    knowledgeEntry: {
      findMany: vi.fn().mockResolvedValue([mockKnowledge]),
      findUnique: vi.fn().mockResolvedValue(mockKnowledge),
      create: vi.fn().mockResolvedValue({ ...mockKnowledge, id: 'new-kb-1' }),
      delete: vi.fn().mockResolvedValue(mockKnowledge),
      count: vi.fn().mockResolvedValue(5),
    },
  };

  const mockLlmService = {
    chat: vi.fn().mockResolvedValue({ text: 'AI response' }),
    generateStrategy: vi.fn(),
    generateText: vi.fn(),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        CompilerService,
        { provide: PrismaService, useValue: mockPrisma },
        { provide: LlmService, useValue: mockLlmService },
      ],
    }).compile();

    service = module.get(CompilerService);
    prisma = module.get(PrismaService);
    llmService = module.get(LlmService);
    vi.clearAllMocks();
  });

  // ---- Sessions ----

  describe('listSessions', () => {
    it('should return all sessions when no userId', async () => {
      const result = await service.listSessions();
      expect(result).toEqual([mockSession]);
      expect(prisma.compilerSession.findMany).toHaveBeenCalledWith({
        where: {},
        orderBy: { updatedAt: 'desc' },
        include: { _count: { select: { messages: true, requirements: true } } },
      });
    });

    it('should filter sessions by userId', async () => {
      const result = await service.listSessions('user-1');
      expect(result).toEqual([mockSession]);
      expect(prisma.compilerSession.findMany).toHaveBeenCalledWith({
        where: { userId: 'user-1' },
        orderBy: { updatedAt: 'desc' },
        include: { _count: { select: { messages: true, requirements: true } } },
      });
    });
  });

  describe('getSession', () => {
    it('should return a session with messages and requirements', async () => {
      const result = await service.getSession('session-1');
      expect(result).toEqual(mockSession);
    });

    it('should throw NotFoundException when session not found', async () => {
      prisma.compilerSession.findUnique.mockResolvedValueOnce(null);
      await expect(service.getSession('nonexistent')).rejects.toThrow(NotFoundException);
    });
  });

  describe('createSession', () => {
    it('should create a new session with userId', async () => {
      const dto = { title: 'New Session', inputType: 'TEXT' };
      const result = await service.createSession(dto as any, 'user-1');
      expect(result.id).toBe('new-session-1');
      expect(prisma.compilerSession.create).toHaveBeenCalledWith({
        data: expect.objectContaining({ title: 'New Session', userId: 'user-1' }),
      });
    });

    it('should default userId to anonymous when not provided', async () => {
      const dto = { title: 'Anonymous Session' };
      await service.createSession(dto as any);
      expect(prisma.compilerSession.create).toHaveBeenCalledWith({
        data: expect.objectContaining({ userId: 'anonymous' }),
      });
    });
  });

  describe('updateSession', () => {
    it('should update an existing session', async () => {
      const dto = { title: 'Updated Session' };
      const result = await service.updateSession('session-1', dto as any);
      expect(result.title).toBe('Updated Session');
    });

    it('should throw NotFoundException when session not found', async () => {
      prisma.compilerSession.findUnique.mockResolvedValueOnce(null);
      await expect(service.updateSession('nonexistent', {} as any)).rejects.toThrow(NotFoundException);
    });
  });

  describe('deleteSession', () => {
    it('should delete a session', async () => {
      const result = await service.deleteSession('session-1');
      expect(result).toEqual(mockSession);
      expect(prisma.compilerSession.delete).toHaveBeenCalledWith({ where: { id: 'session-1' } });
    });

    it('should throw NotFoundException when session not found', async () => {
      prisma.compilerSession.findUnique.mockResolvedValueOnce(null);
      await expect(service.deleteSession('nonexistent')).rejects.toThrow(NotFoundException);
    });
  });

  // ---- Messages ----

  describe('getMessages', () => {
    it('should return messages for a session', async () => {
      const result = await service.getMessages('session-1');
      expect(result).toEqual([]);
      expect(prisma.compilerMessage.findMany).toHaveBeenCalledWith({
        where: { sessionId: 'session-1' },
        orderBy: { createdAt: 'asc' },
      });
    });
  });

  describe('sendMessage', () => {
    it('should create a user message and auto-generate AI response', async () => {
      const dto = { content: 'Hello', role: 'USER', messageType: 'ANSWER' };
      const result = await service.sendMessage('session-1', dto as any);
      expect(result).toEqual(mockSession);
      expect(prisma.compilerMessage.create).toHaveBeenCalledTimes(2);
      expect(prisma.compilerMessage.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ content: 'Hello', role: 'USER' }),
        }),
      );
    });

    it('should force client messages to USER and auto-generate response', async () => {
      const dto = { content: 'System message', role: 'SYSTEM' };
      await service.sendMessage('session-1', dto as any);
      expect(prisma.compilerMessage.create).toHaveBeenCalledWith(
        expect.objectContaining({ data: expect.objectContaining({ role: 'USER' }) }),
      );
      expect(prisma.compilerMessage.create).toHaveBeenCalledTimes(2);
    });

    it('should throw NotFoundException when session not found', async () => {
      prisma.compilerSession.findUnique.mockResolvedValueOnce(null);
      await expect(
        service.sendMessage('nonexistent', { content: 'Hello' } as any),
      ).rejects.toThrow(NotFoundException);
    });

    it('should handle LLM failure gracefully', async () => {
      mockLlmService.chat.mockRejectedValueOnce(new Error('LLM unavailable'));
      const dto = { content: 'Hello', role: 'USER' };
      const result = await service.sendMessage('session-1', dto as any);
      expect(result).toEqual(mockSession);
    });
  });

  // ---- Requirements ----

  describe('getRequirements', () => {
    it('should return requirements for a session', async () => {
      const result = await service.getRequirements('session-1');
      expect(result).toEqual([]);
      expect(prisma.compilerRequirement.findMany).toHaveBeenCalledWith({
        where: { sessionId: 'session-1' },
        orderBy: { createdAt: 'asc' },
      });
    });
  });

  describe('updateRequirement', () => {
    it('should update a requirement value and status', async () => {
      const result = await service.updateRequirement('req-1', 'SHORT_STRADDLE', 'COLLECTED');
      expect(result.value).toBe('SHORT_STRADDLE');
      expect(result.status).toBe('COLLECTED');
    });

    it('should only update provided fields and preserve status when omitted', async () => {
      await service.updateRequirement('req-1', 'ATM');
      expect(prisma.compilerRequirement.update).toHaveBeenCalledWith({
        where: { id: 'req-1' },
        data: { value: 'ATM' },
      });
    });

    it('should throw NotFoundException when requirement not found', async () => {
      prisma.compilerRequirement.findUnique.mockResolvedValueOnce(null);
      await expect(
        service.updateRequirement('nonexistent', 'value'),
      ).rejects.toThrow(NotFoundException);
    });
  });

  // ---- Knowledge ----

  describe('listKnowledge', () => {
    it('should return all knowledge entries', async () => {
      const result = await service.listKnowledge();
      expect(result).toEqual([mockKnowledge]);
      expect(prisma.knowledgeEntry.findMany).toHaveBeenCalledWith({
        where: {},
        orderBy: { updatedAt: 'desc' },
      });
    });

    it('should filter knowledge by category', async () => {
      const result = await service.listKnowledge('STRATEGY');
      expect(result).toEqual([mockKnowledge]);
      expect(prisma.knowledgeEntry.findMany).toHaveBeenCalledWith({
        where: { category: 'STRATEGY' },
        orderBy: { updatedAt: 'desc' },
      });
    });
  });

  describe('searchKnowledge', () => {
    it('should search knowledge by title, content, and tags', async () => {
      const result = await service.searchKnowledge('straddle');
      expect(result).toEqual([mockKnowledge]);
      expect(prisma.knowledgeEntry.findMany).toHaveBeenCalledWith({
        where: {
          OR: [
            { title: { contains: 'straddle', mode: 'insensitive' } },
            { content: { contains: 'straddle', mode: 'insensitive' } },
            { tags: { has: 'straddle' } },
          ],
        },
        orderBy: { updatedAt: 'desc' },
        take: 20,
      });
    });
  });

  describe('createKnowledge', () => {
    it('should create a knowledge entry', async () => {
      const dto = { title: 'New Entry', category: 'STRATEGY', content: 'Content here', tags: ['tag1'], source: 'MANUAL' };
      const result = await service.createKnowledge(dto as any);
      expect(result.id).toBe('new-kb-1');
      expect(prisma.knowledgeEntry.create).toHaveBeenCalledWith({
        data: expect.objectContaining({ title: 'New Entry', category: 'STRATEGY', embedding: [] }),
      });
    });
  });

  describe('getKnowledge', () => {
    it('should return a knowledge entry by id', async () => {
      const result = await service.getKnowledge('kb-1');
      expect(result).toEqual(mockKnowledge);
    });

    it('should throw NotFoundException when knowledge entry not found', async () => {
      prisma.knowledgeEntry.findUnique.mockResolvedValueOnce(null);
      await expect(service.getKnowledge('nonexistent')).rejects.toThrow(NotFoundException);
    });
  });

  describe('deleteKnowledge', () => {
    it('should delete a knowledge entry', async () => {
      const result = await service.deleteKnowledge('kb-1');
      expect(result).toEqual(mockKnowledge);
      expect(prisma.knowledgeEntry.delete).toHaveBeenCalledWith({ where: { id: 'kb-1' } });
    });

    it('should throw NotFoundException when knowledge entry not found', async () => {
      prisma.knowledgeEntry.findUnique.mockResolvedValueOnce(null);
      await expect(service.deleteKnowledge('nonexistent')).rejects.toThrow(NotFoundException);
    });
  });

  // ---- Stats ----

  describe('getStats', () => {
    it('should return compiler stats', async () => {
      const result = await service.getStats();
      expect(result).toEqual({
        totalSessions: 1,
        activeSessions: 1,
        completedSessions: 0,
        totalMessages: 10,
        totalKnowledge: 5,
      });
    });

    it('should filter stats by userId', async () => {
      const result = await service.getStats('user-1');
      expect(result.totalSessions).toBe(1);
    });
  });
});
