import { Router } from 'express';
import { prisma } from '../prisma';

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

  res.json({ stories });
});

storiesRouter.post('/', async (req, res) => {
  const user = req.user;

  if (!user) {
    res.status(500).json({ error: 'Authenticated user not found on request object' });
    return;
  }

  const { title, content } = req.body as { title?: string; content?: string };

  if (!title || !content) {
    res.status(400).json({ error: 'title and content are required' });
    return;
  }

  const story = await prisma.story.create({
    data: {
      title,
      content,
      authorId: user.id
    }
  });

  res.status(201).json({ story });
});
