var test_default = {
  name: "\u6E2C\u8A66\u7528\u6A21\u7D44",
  description: "\u6E2C\u8A66\u7528\u6A21\u7D44\uFF0C\u6E2C\u8A66\u700F\u89BD\u5668\u652F\u4E0D\u652F\u63F4 MP4",
  async run({ page, logger }) {
    await import("./video").then((m) => m.default(page, logger));
  }
};
export {
  test_default as default
};
