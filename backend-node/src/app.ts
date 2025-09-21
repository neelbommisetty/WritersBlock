import cors from 'cors';
import express from 'express';
import { requireAuth } from './middleware/auth';
import { storiesRouter } from './routes/stories';

export const app = express();

app.use(cors());
app.use(express.json());

app.get('/health', (_req, res) => {
  res.json({ status: 'ok' });
});

app.use('/stories', requireAuth, storiesRouter);
