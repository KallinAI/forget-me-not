import { CodeGenerator, type ConfigPlugin, withMainActivity } from "expo/config-plugins";

/**
 * The phone's own bar with the three buttons is light or dark like the app.
 * React Native sees to that once, when it makes the window, and Android keeps the
 * window for days. In the evening the phone goes dark and the app with it, and
 * the bar would stay white.
 */
const IMPORTS = `import android.content.res.Configuration
import androidx.core.view.WindowCompat`;

const METHODS = `  override fun onConfigurationChanged(newConfig: Configuration) {
    super.onConfigurationChanged(newConfig)
    // Before Android 10 the bar has a color of its own, which stays.
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) return
    val isDark = resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK == Configuration.UI_MODE_NIGHT_YES
    WindowCompat.getInsetsController(window, window.decorView).isAppearanceLightNavigationBars = !isDark
  }`;

const withPhoneBar: ConfigPlugin = (config) =>
  withMainActivity(config, (activity) => {
    const add = (what: string, newSrc: string, anchor: RegExp) => {
      const src = activity.modResults.contents;
      activity.modResults.contents = CodeGenerator.mergeContents({ src, newSrc, tag: `phone-bar-${what}`, anchor, offset: 1, comment: "//" }).contents;
    };
    add("imports", IMPORTS, /^import android\.os\.Bundle/);
    add("method", METHODS, /^class MainActivity/);
    return activity;
  });

export default withPhoneBar;
