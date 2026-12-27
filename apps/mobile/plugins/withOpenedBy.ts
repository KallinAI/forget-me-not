import { CodeGenerator, type ConfigPlugin, withMainActivity } from "expo/config-plugins";

/**
 * Android closes the app in the background when it needs the room, and makes its
 * window again when you come back. It does that with whatever opened the app the
 * first time: a button of the widget, or something shared, that was dealt with
 * long ago. React Native would open it once more, so it is let go here.
 *
 * What you come back with is told a moment later. React Native drops that while
 * its code is loading, and asks what the app was opened with when it is done. So
 * it goes in the place of the first. The icon brings nothing of its own.
 *
 * Something shared that was neither saved nor discarded is still there.
 *
 * Back closes a window that a button of the widget or a link has opened, but
 * Android takes its time over that. For whatever opens the app within that
 * second, React Native would still look at the window before, and open what that
 * one was opened with. So it lets go of it first.
 */
const IMPORTS = `import android.content.Intent
import android.net.Uri
import androidx.core.os.BundleCompat
import com.facebook.react.ReactApplication
import expo.modules.sharing.SharingSingleton`;

const ON_CREATE = `    if (savedInstanceState != null || intent.flags and Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY != 0) {
      intent = savedInstanceState?.let { BundleCompat.getParcelable(it, "shared", Intent::class.java) } ?: Intent(Intent.ACTION_MAIN)
    }
    SharingSingleton.intent = null
    (application as ReactApplication).reactHost?.onHostDestroy()`;

const METHODS = `  override fun onNewIntent(intent: Intent) {
    super.onNewIntent(intent)
    when (intent.action) {
      Intent.ACTION_MAIN -> {}
      Intent.ACTION_SEND, Intent.ACTION_SEND_MULTIPLE ->
        setIntent(Intent(Intent.ACTION_VIEW, Uri.parse(getString(R.string.share_into_scheme) + "://expo-sharing")))
      else -> setIntent(intent)
    }
  }

  override fun onSaveInstanceState(outState: Bundle) {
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
