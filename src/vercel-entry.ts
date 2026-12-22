import type { IncomingMessage, ServerResponse } from "node:http";
import { createApp } from "./app.js";

const app = createApp();

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  const protoHeader = req.headers["x-forwarded-proto"];
  const proto = Array.isArray(protoHeader) ? protoHeader[0] : protoHeader || "https";
  const host = req.headers.host || "localhost";
  const url = `${proto}://${host}${req.url || "/"}`;
  const method = req.method || "GET";

  let body: Buffer | undefined;
  if (method !== "GET" && method !== "HEAD") {
    const chunks: Buffer[] = [];
    for await (const chunk of req) {
      chunks.push(typeof chunk === "string" ? Buffer.from(chunk) : chunk);
    }
    if (chunks.length > 0) {
      body = Buffer.concat(chunks);
    }
  }

  const headers = new Headers();
  for (const [key, val] of Object.entries(req.headers)) {
    if (typeof val === "string") headers.set(key, val);
    else if (Array.isArray(val)) headers.set(key, val.join(", "));
  }

  const webReq = new Request(url, {
    method,
    headers,
    body: body ? new Uint8Array(body) : undefined,
  });

  const webRes = await app.fetch(webReq);
  res.statusCode = webRes.status;
  webRes.headers.forEach((value, key) => {
    res.setHeader(key, value);
  });
  const buf = Buffer.from(await webRes.arrayBuffer());
  res.end(buf);
}
