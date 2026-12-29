/** POST /api/contracts/:id/send-reading – one click: the latest reading goes to the grid operator. */
import { apiRoute, idParam, mutate } from "@/server/http/apiRoute";

export const POST = apiRoute((ctx) => mutate(ctx, () => ctx.services.dispatches.sendReading(ctx.principal, idParam(ctx.params))));
