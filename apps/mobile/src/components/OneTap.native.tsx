import type { ReactNode } from "react";
import { type GestureResponderEvent, StyleSheet, View } from "react-native";
import { isLeftOver, mayTapAgain } from "@/lib/oneTap";

/** Whoever holds a touch keeps the buttons from hearing of it. */
function takes(event: GestureResponderEvent): boolean {
  const { timestamp, pageX, pageY, touches } = event.nativeEvent;
  return touches.length < 2 && isLeftOver({ at: timestamp, x: pageX, y: pageY, on: event.target });
}

/** The phone version of OneTap.tsx. Where the page is scrolled, that is told as a touch that was given up, and was no tap. */
export const OneTap = ({ children }: { children: ReactNode }) => (
  <View style={styles.all} onStartShouldSetResponderCapture={takes} onTouchCancel={mayTapAgain}>
    {children}
  </View>
);

const styles = StyleSheet.create({ all: { flex: 1 } });
