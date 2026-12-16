import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireUser } from "./auth-middleware";
import { documents } from "./documents/workbench.server.js";
import { environment } from "./documents/assets.server.js";

export const documentAction = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(
    z
      .object({
        action: z.enum(["list", "read", "advance", "accept", "dismiss"]),
        id: z.string().max(10).optional(),
        revision: z.number().int().optional(),
      })
      .strict(),
  )
  .handler(({ context, data }) => documents(context, data, environment));
