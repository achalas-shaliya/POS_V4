const path = require("node:path");
const os = require("node:os");

require(path.join(os.homedir(), "pos-backend-current", "dist", "server.js"));
