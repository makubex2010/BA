import { utils } from "bahamut-automation";
var utils_default = {
  name: "Utils",
  description: "\u901A\u7528\u51FD\u5F0F\u5EAB",
  async run({ logger, shared }) {
    var _a;
    shared.flags.installed = { ...(_a = shared.flags) == null ? void 0 : _a.installed, utils: true };
    logger.info("\u5DF2\u8A3B\u518A\u901A\u7528\u51FD\u5F0F\u5EAB");
    return utils;
  }
};
export {
  utils_default as default
};
