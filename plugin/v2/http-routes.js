import { createActivityRoutes } from "./activity-routes.js"
import { createAnnotationRoutes } from "./annotation-routes.js"
import { createClaimRoutes } from "./claim-routes.js"
import { createHealthRoutes } from "./health-routes.js"
import { createPermissionRoutes } from "./permission-routes.js"
import { createTargetSessionRoutes } from "./target-session-routes.js"

export function createPluginRoutes(dependencies) {
  return Object.freeze({
    ...createHealthRoutes(dependencies),
    ...createActivityRoutes(dependencies),
    ...createClaimRoutes(dependencies),
    ...createPermissionRoutes(dependencies),
    ...createAnnotationRoutes(dependencies),
    ...createTargetSessionRoutes(dependencies)
  })
}
