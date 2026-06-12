import { bootstrapTwinnyHome, createTwinnyConfig } from "../src/config/index.js";

const home = process.argv[2];

if (!home) {
  console.error("usage: debug-bootstrap.mts <home>");
  process.exit(2);
}

const config = createTwinnyConfig({
  home,
  homeRandom: "0123456789abcdef0123456789abcdef",
  codex: {
    backend: "traecli",
    binary: "traecli"
  },
  auth: {
    larkAppId: "cli_test",
    larkBrand: "feishu",
    ownerOpenId: "ou_test",
    displayName: "Owner"
  },
  profiles: {
    host: {},
    guest: {}
  }
});

try {
  const result = await bootstrapTwinnyHome(config);
  console.log(JSON.stringify(result, null, 2));
} catch (error) {
  console.error(error);
  process.exit(1);
}
