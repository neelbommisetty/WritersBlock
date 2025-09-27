import type { Story } from '@prisma/client';
import { Router } from 'express';
import { prisma } from '../prisma';

type CreateStoryRequestBody = {
  title?: string;
  content?: string;
  prompt_id?: number | null;
};

type StoryResponse = {
  id: number;
  user_id: string;
  prompt_id: number | null;
  title: string;
  content: string;
  language: string;
  is_public: boolean;
  is_nsfw: boolean;
  nsfw_confidence: number;
  created_at: string;
  updated_at: string;
};

function toStoryResponse(story: Story): StoryResponse {
  return {
    id: story.id,
    user_id: story.authorId,
    prompt_id: story.promptId ?? null,
    title: story.title,
    content: story.content,
    language: story.language,
    is_public: story.isPublic,
    is_nsfw: story.isNsfw,
    nsfw_confidence: story.nsfwConfidence,
    created_at: story.createdAt.toISOString(),
    updated_at: story.updatedAt.toISOString()
  };
}

export const storiesRouter = Router();

storiesRouter.get('/', async (req, res) => {
  const user = req.user;

  if (!user) {
    res.status(500).json({ error: 'Authenticated user not found on request object' });
    return;
  }

  const stories = await prisma.story.findMany({
    where: { authorId: user.id },
    orderBy: { updatedAt: 'desc' }
  });

  res.json({ stories: stories.map(toStoryResponse) });
});

storiesRouter.post('/', async (req, res) => {
  const user = req.user;

  if (!user) {
    res.status(500).json({ error: 'Authenticated user not found on request object' });
    return;
  }

  const { title, content, prompt_id } = req.body as CreateStoryRequestBody;

  if (!title || !content) {
    res.status(400).json({ error: 'title and content are required' });
    return;
  }

  let promptId: number | null | undefined;

  if (prompt_id === null) {
    promptId = null;
  } else if (typeof prompt_id === 'number') {
    if (!Number.isInteger(prompt_id)) {
      res.status(400).json({ error: 'prompt_id must be an integer' });
      return;
    }

    const prompt = await prisma.prompt.findUnique({
      where: { id: prompt_id }
    });

    if (!prompt) {
      res.status(404).json({ error: 'Prompt not found' });
      return;
    }

    promptId = prompt.id;
  } else if (prompt_id !== undefined) {
    res.status(400).json({ error: 'prompt_id must be a number or null' });
    return;
  }

  const story = await prisma.story.create({
    data: {
      title,
      content,
      authorId: user.id,
      ...(promptId !== undefined ? { promptId } : {})
    }
  });

  res.status(201).json({ story: toStoryResponse(story) });
});
