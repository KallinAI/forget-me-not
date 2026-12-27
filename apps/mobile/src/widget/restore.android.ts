import { requestWidgetUpdate } from "react-native-android-widget";
import { QuickCaptureWidget } from "./QuickCaptureWidget";

/**
 * After an update of the app, say, Android asks for the widget to be drawn. When the app is opened at that
 * very moment, nothing comes of it and nobody asks again: the widget is gone from the home screen, or its
 * buttons do nothing. So it is drawn whenever the app opens.
 */
export async function restoreWidget(): Promise<void> {
  try {
    await requestWidgetUpdate({ widgetName: "QuickCapture", renderWidget: QuickCaptureWidget });
  } catch {
    // Not worth interrupting anything for. It is tried again the next time the app opens.
  }
}
