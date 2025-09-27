import cors from 'cors';
import express from 'express';
import { requireAuth } from './middleware/auth';
import { authRouter } from './routes/auth';
import { promptsRouter } from './routes/prompts';
import { storiesRouter } from './routes/stories';

export const app = express();

app.use(cors());
app.use(express.json());

app.get('/health', (_req, res) => {
  res.json({ status: 'ok' });
});

app.use('/auth', requireAuth, authRouter);
app.use('/prompts', requireAuth, promptsRouter);
app.use('/stories', requireAuth, storiesRouter);
