/** POST /api/invoices/:id/send-bill – one click: the bill goes to the bookkeeping as PDF. */
import { apiRoute, idParam, mutate } from "@/server/http/apiRoute";

export const POST = apiRoute((ctx) => mutate(ctx, () => ctx.services.dispatches.sendBill(ctx.principal, idParam(ctx.params))));
