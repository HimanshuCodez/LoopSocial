const { withAndroidManifest, withStringsXml } = require('expo/config-plugins');
module.exports = function withAppLabel(config) {
  config = withStringsXml(config, (mod) => {
    const strings = mod.modResults.resources.string || [];
    mod.modResults.resources.string = [
      ...strings.filter((item) => item.$.name !== 'app_name'),
      { $: { name: 'app_name' }, _: config.name },
    ];
    return mod;
  });
  return withAndroidManifest(config, (mod) => {
    for (const app of mod.modResults.manifest.application || []) {
      app.$['android:label'] = '@string/app_name';
      for (const activity of app.activity || []) {
        if (activity.$['android:name']?.endsWith('MainActivity'))
          activity.$['android:label'] = '@string/app_name';
      }
    }
    return mod;
  });
};
