import { buildCastingTraditionBuilderBodiesFromContent } from "@/spheres/castingTraditions/pageData";

export const GET = async () => {
  const bodies = await buildCastingTraditionBuilderBodiesFromContent();
  return new Response(JSON.stringify(bodies), {
    headers: { "Content-Type": "application/json; charset=utf-8" },
  });
};
