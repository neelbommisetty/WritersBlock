import { createApp } from './app.ts';

const port = Number.parseInt(process.env.PORT ?? '4000', 10);
const host = process.env.HOST ?? '0.0.0.0';

const app = createApp();

app.listen(port, host, () => {
  // eslint-disable-next-line no-console
  console.log(`WritersBlock API listening on http://${host}:${port}`);
});
