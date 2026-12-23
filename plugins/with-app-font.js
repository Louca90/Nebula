const { withDangerousMod, withMainApplication } = require('expo/config-plugins');
const fs = require('fs');
const path = require('path');

// La police de l'app (planche « Une seule lumière ») : Host Grotesk, sous licence SIL Open Font License 1.1.
// Quatre graisses en ressources Android, déclarées comme une seule famille : fontWeight choisit la bonne.
// Embarquée dans l'APK (environ 60 Ko par graisse), rien n'est téléchargé.
const WEIGHTS = [400, 500, 600, 700];
const FAMILY = 'HostGrotesk';
const IMPORT = 'import com.facebook.react.common.assets.ReactFontManager';
const CALL = `ReactFontManager.getInstance().addCustomFont(this, "${FAMILY}", R.font.host_grotesk)`;

const withFontFiles = (config) =>
  withDangerousMod(config, [
    'android',
    (result) => {
      const source = path.join(result.modRequest.projectRoot, 'assets', 'fonts', 'app');
      const target = path.join(result.modRequest.platformProjectRoot, 'app', 'src', 'main', 'res', 'font');
      fs.mkdirSync(target, { recursive: true });
      for (const weight of WEIGHTS) fs.copyFileSync(path.join(source, `host_grotesk_${weight}.ttf`), path.join(target, `host_grotesk_${weight}.ttf`));
      const fonts = WEIGHTS.map((weight) => `  <font app:fontStyle="normal" app:fontWeight="${weight}" app:font="@font/host_grotesk_${weight}" android:fontStyle="normal" android:fontWeight="${weight}" android:font="@font/host_grotesk_${weight}" />`);
      fs.writeFileSync(
        path.join(target, 'host_grotesk.xml'),
        `<?xml version="1.0" encoding="utf-8"?>\n<font-family xmlns:android="http://schemas.android.com/apk/res/android" xmlns:app="http://schemas.android.com/apk/res-auto">\n${fonts.join('\n')}\n</font-family>\n`,
      );
      return result;
    },
  ]);

const withFontRegistered = (config) =>
  withMainApplication(config, (result) => {
    let source = result.modResults.contents;
    if (source.includes(CALL)) return result;
    if (!/super\.onCreate\(\)/.test(source)) throw new Error('with-app-font : super.onCreate() introuvable dans MainApplication');
    if (!source.includes(IMPORT)) source = source.replace(/^(package [^\n]+\n)/, `$1\n${IMPORT}\n`);
    source = source.replace(/super\.onCreate\(\)/, `super.onCreate()\n    ${CALL}`);
    result.modResults.contents = source;
    return result;
  });

module.exports = (config) => withFontRegistered(withFontFiles(config));
