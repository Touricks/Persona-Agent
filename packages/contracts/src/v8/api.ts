import { z } from "zod";

import { requestIdSchema } from "../shared/ids.js";

export const apiSuccessResponseSchema = z
  .object({
    data: z.unknown(),
    meta: z
      .object({
        requestId: requestIdSchema.optional()
      })
      .passthrough()
      .optional()
  })
  .strict();

export const p0BoundaryResponseSchema = z
  .object({
    status: z.literal("boundary"),
    code: z.literal("p0_boundary"),
    requestedFeature: z.string().min(1),
    message: z.string().min(1)
  })
  .strict();

export const routeRegistryEntrySchema = z
  .object({
    method: z.enum(["GET", "POST", "PUT", "PATCH", "DELETE"]),
    path: z.string().min(1),
    phase: z.string().min(1),
    status: z.enum(["mounted", "planned"])
  })
  .strict();

export const routeRegistryResponseSchema = apiSuccessResponseSchema.extend({
  data: z
    .object({
      routes: z.array(z.string().min(1)),
      entries: z.array(routeRegistryEntrySchema)
    })
    .strict()
});

export type ApiSuccessResponse = z.infer<typeof apiSuccessResponseSchema>;
export type P0BoundaryResponse = z.infer<typeof p0BoundaryResponseSchema>;
export type RouteRegistryEntry = z.infer<typeof routeRegistryEntrySchema>;
export type RouteRegistryResponse = z.infer<typeof routeRegistryResponseSchema>;
