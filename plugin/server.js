import v1Plugin from "./dist/plugin.js"
import v2Plugin from "./v2/index.js"

export default { id: v2Plugin.id, setup: v2Plugin.setup, server: v1Plugin }
