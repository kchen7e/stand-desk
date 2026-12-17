// The Next standalone server under .next/standalone has its own traced
// node_modules. Skip electron-builder's root production-dependency copy/rebuild
// so app.asar doesn't duplicate the whole Next/Ant Design dependency tree.
exports.default = async function beforeBuild() {
  return false;
};
