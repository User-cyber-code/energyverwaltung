/** POST /api/demo/reset – restores the demo data ("Demodaten zurücksetzen"). */
import { apiRoute, mutate } from "@/server/http/apiRoute";

export const POST = apiRoute((ctx) => mutate(ctx, () => ctx.services.demo.reset(ctx.principal)));
