import { apiRoute, mutate } from "@/server/http/apiRoute";

/** POST /api/demo/reset – restores the demo data ("Demodaten zurücksetzen"). */
export const POST = apiRoute((ctx) => mutate(ctx, () => ctx.services.demo.reset(ctx.principal)));
