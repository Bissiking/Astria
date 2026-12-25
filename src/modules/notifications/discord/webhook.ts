import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from "node:crypto";
import { request } from "node:https";
import { env } from "@/lib/env";
import { badRequest } from "@/lib/api";
import type { Embed } from "./embed";

function endpoint(input: string) {
  const match = /^https:\/\/discord\.com\/api\/(?:v10\/)?webhooks\/(\d{15,22})\/([A-Za-z0-9_.-]{30,200})$/.exec(input.trim());
  if (!match) throw badRequest("Utilisez l’URL complète du webhook copié depuis discord.com.");
  return "https://discord.com/api/v10/webhooks/" + match[1] + "/" + match[2] + "?wait=true";
}

function key() {
  return Buffer.from(hkdfSync("sha256", env().AUTH_SECRET, "astria", "discord-webhook-v1", 32));
}

export function seal(input: string) {
  endpoint(input);
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(), iv);
  const encrypted = Buffer.concat([cipher.update(input.trim(), "utf8"), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), encrypted]).toString("base64");
}

export function unlock(secret: string) {
  try {
    const bytes = Buffer.from(secret, "base64");
    const decipher = createDecipheriv("aes-256-gcm", key(), bytes.subarray(0,12));
    decipher.setAuthTag(bytes.subarray(12,28));
    return endpoint(Buffer.concat([decipher.update(bytes.subarray(28)), decipher.final()]).toString());
  } catch { throw badRequest("Webhook illisible. Enregistrez à nouveau son URL."); }
}

export type Delivery = { status: "SENT" | "UNKNOWN" | "FAILED" | "PENDING"; retryAt?: Date };
export function payload(embeds: Embed[]) {
  return { username: "Astria", allowed_mentions: { parse: [] }, embeds };
}

// Pas de redirection, de trace fetch Next ni de répétition automatique après un délai dépassé.
export function send(secret: string, embeds: Embed[]): Promise<Delivery> {
  const url = unlock(secret);
  return new Promise(resolve => {
    const unknown = () => resolve({ status: "UNKNOWN" });
    const req = request(url, { method: "POST", headers: { "Content-Type": "application/json" },
      signal: AbortSignal.timeout(8000) }, response => {
      const code = response.statusCode ?? 0;
      response.on("error", unknown);
      response.resume();
      if (code === 200) resolve({ status: "SENT" });
      else if (code === 429) {
        const delay = Number(response.headers["retry-after"]);
        resolve({ status: "PENDING", retryAt: new Date(Date.now() + (Number.isFinite(delay) ? Math.max(1, delay) : 60) * 1000) });
      } else if (code >= 400 && code < 500 && code !== 408) resolve({ status: "FAILED" });
      else unknown();
    });
    req.on("error", unknown);
    req.end(JSON.stringify(payload(embeds)));
  });
}
