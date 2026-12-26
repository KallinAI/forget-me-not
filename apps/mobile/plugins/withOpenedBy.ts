import { CodeGenerator, type ConfigPlugin, withMainActivity } from "expo/config-plugins";

/**
 * Android closes the app in the background when it needs the room, and makes its
 * window again when you come back. It does that with whatever opened the app the
 * first time: a button of the widget, or something shared, that was dealt with
 * long ago. React Native would open it once more, so it is let go here.
 *
 * Something shared that was neither saved nor discarded is still there.
 */
const IMPORTS = `import android.content.Intent
import androidx.core.os.BundleCompat
import expo.modules.sharing.SharingSingleton`;

const ON_CREATE = `    if (savedInstanceState != null || intent.flags and Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY != 0) {
      intent = savedInstanceState?.let { BundleCompat.getParcelable(it, "shared", Intent::class.java) } ?: Intent(Intent.ACTION_MAIN)
    }
    SharingSingleton.intent = null`;

const METHODS = `  override fun onSaveInstanceState(outState: Bundle) {
    super.onSaveInstanceState(outState)
    outState.putParcelable("shared", SharingSingleton.intent)
  }`;

const withOpenedBy: ConfigPlugin = (config) =>
  withMainActivity(config, (activity) => {
    const add = (what: string, newSrc: string, anchor: RegExp, offset: number) => {
      const src = activity.modResults.contents;
      activity.modResults.contents = CodeGenerator.mergeContents({ src, newSrc, tag: `opened-by-${what}`, anchor, offset, comment: "//" }).contents;
    };
    add("imports", IMPORTS, /^import android\.os\.Bundle/, 1);
    add("create", ON_CREATE, /super\.onCreate\(/, 0);
    add("methods", METHODS, /^class MainActivity/, 1);
    return activity;
  });

export default withOpenedBy;
