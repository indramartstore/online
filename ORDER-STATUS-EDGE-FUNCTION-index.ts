import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Content-Type": "application/json",
};

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "GET") return new Response(JSON.stringify({ error: "Method not allowed" }), { status: 405, headers: corsHeaders });
  const token = new URL(req.url).searchParams.get("token") || "";
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(token)) {
    return new Response(JSON.stringify({ error: "Invalid tracking token" }), { status: 400, headers: corsHeaders });
  }
  const url = Deno.env.get("SUPABASE_URL");
  const publicKey = req.headers.get("apikey") || Deno.env.get("SUPABASE_ANON_KEY");
  if (!url || !publicKey) return new Response(JSON.stringify({ error: "Server configuration unavailable" }), { status: 500, headers: corsHeaders });
  const db = createClient(url, publicKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data, error } = await db.rpc("get_order_status_by_tracking_token", { p_token: token });
  if (error) {
    console.error("order-status RPC failed:", error.message);
    return new Response(JSON.stringify({ error: "Unable to load order status" }), { status: 500, headers: corsHeaders });
  }
  const row = Array.isArray(data) ? data[0] : data;
  if (!row) return new Response(JSON.stringify({ error: "Order not found" }), { status: 404, headers: corsHeaders });
  return new Response(JSON.stringify({
    id: row.id,
    order_number: row.order_number,
    status: row.status,
    items: row.items,
    total_amount: row.total_amount,
    created_at: row.created_at,
    updated_at: row.updated_at,
  }), { status: 200, headers: corsHeaders });
});
