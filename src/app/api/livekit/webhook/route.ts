import { WebhookReceiver } from "livekit-server-sdk";
import { handleWebhook } from "@/lib/livekit-webhook";
import { createServiceClient } from "@/lib/supabase/admin";

/**
 * LiveKit reports who joined and left, for the administrator's usage report only. Meetings and
 * automatic failover do not depend on it. Signed with the project's API key, checked before anything.
 */
export async function POST(request: Request) {
  const { LIVEKIT_API_KEY: key, LIVEKIT_API_SECRET: secret } = process.env;
  const service = createServiceClient();
  if (!key || !secret || !service) return new Response(null, { status: 503 });
  const receiver = new WebhookReceiver(key, secret);
  const status = await handleWebhook(await request.text(), request.headers.get("authorization"), {
    receive: (body, auth) => receiver.receive(body, auth),
    save: async (record) => {
      const { error } = await service.rpc("lk_record", record);
      if (error) console.error("LiveKit webhook not saved", error.code);
      return !error;
    },
  });
  return new Response(null, { status, headers: { "Cache-Control": "no-store" } });
}
