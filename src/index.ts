import { createApp } from "./app";

const port = Number(process.env.PORT ?? 3005);
const app = createApp();

console.log(`SolTrace running at http://localhost:${port}`);

export default {
  port,
  fetch: app.fetch,
};
