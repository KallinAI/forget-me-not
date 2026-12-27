import { useIsFocused } from "expo-router";
import { useEffect, useEffectEvent } from "react";
import { BackHandler } from "react-native";

/** While something is going on, Android's way back ends that first, and only then leaves the page. The browser version is useBackEnds.ts. */
export function useBackEnds(goingOn: boolean, end: () => void) {
  const showing = useIsFocused();
  const back = useEffectEvent(end);
  useEffect(() => {
    if (!goingOn || !showing) return;
    const listening = BackHandler.addEventListener("hardwareBackPress", () => {
      back();
      return true;
    });
    return () => listening.remove();
  }, [goingOn, showing]);
}

/** Only a browser has steps that could be lost. */
export function keepTheStep() {}
