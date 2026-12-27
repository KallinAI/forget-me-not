import { type ComponentRef, type RefObject, useEffect, useEffectEvent, useRef } from "react";
import { type GestureResponderEvent, Keyboard, type LayoutChangeEvent, type NativeScrollEvent, type NativeSyntheticEvent, Platform, type ScrollView, TextInput, useWindowDimensions, type View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { space } from "./theme";

/**
 * Told which part of the page opened, grew or is being typed in, so that the
 * page can bring it out from behind the keyboard. `anywhere` is for what opens
 * far from where it was asked for, which a wide page has to scroll to as well.
 * `nearby` is for what opens where you pressed: the page moves only as far as it
 * takes to see all of that.
 */
export type MakeRoom = (part: ComponentRef<typeof View>, opens?: "anywhere" | "nearby") => void;

/** Wide enough to put things side by side, as on a desktop, where no keyboard covers the page. */
export const WIDE_FROM = 960;

/**
 * Scrolls a page so that one part of it starts at the top. What is found while
 * you type a name shows under the box, which on a phone is where the keyboard is.
 */
export function useBringUp(scroller: RefObject<ComponentRef<typeof ScrollView> | null>): MakeRoom {
  const wide = useWindowDimensions().width >= WIDE_FROM;
  const { bottom } = useSafeAreaInsets();
  return (part, opens) => {
    const page = scroller.current?.getInnerViewRef();
    if ((wide && !opens) || !page) return;
    part.measureLayout(page, (_x, y, _width, its) => {
      const start = Math.max(0, y - space.md);
      if (opens !== "nearby") return scroller.current?.scrollTo({ y: start, animated: true });
      // The phone's own bar lies over the end of the page, or the keyboard is there and has made the page smaller.
      const end = y + its + space.md + (Keyboard.isVisible() ? 0 : bottom);
      scroller.current?.getNativeScrollRef()?.measureInWindow((_left, top, _across, height) =>
        page.measureInWindow((_from, above) => {
          const to = Math.min(start, Math.max(top - above, end - height));
          if (to !== top - above) scroller.current?.scrollTo({ y: to, animated: true });
        }),
      );
    });
  };
}

/** The part around a box that has one, for the page the two are on (`useBoxInSight`). */
const partAround = new WeakMap<object, ComponentRef<typeof View>>();

/**
 * For what scrolls: on a phone, dragging the page puts the keyboard away. A browser takes any scrolling for that, the
 * wheel and what the page does by itself too, and then the next letter goes nowhere.
 */
export const DRAG_ENDS_TYPING = Platform.OS === "web" ? "none" : "on-drag";

/**
 * For a part of a page with boxes to type in: keeps all of it in sight while
 * one of them is typed in. Give it the `part` as its ref and each box the rest.
 */
export function useRoomToType(onGrow: MakeRoom | undefined) {
  const part = useRef<ComponentRef<typeof View>>(null);
  const typing = useRef(false);
  function makeRoom() {
    if (part.current) onGrow?.(part.current);
  }
  // The page can only scroll that far once the keyboard has taken its place.
  const keyboardUp = useEffectEvent(() => {
    if (typing.current) makeRoom();
  });
  useEffect(() => {
    const shown = Keyboard.addListener("keyboardDidShow", () => keyboardUp());
    return () => shown.remove();
  }, []);
  return {
    part,
    makeRoom,
    box: {
      onFocus: () => {
        typing.current = true;
        // A browser does not know which box that is.
        const box = Platform.OS === "web" ? null : TextInput.State.currentlyFocusedInput();
        if (box && part.current) partAround.set(box, part.current);
        makeRoom();
      },
      onBlur: () => {
        typing.current = false;
      },
    },
  };
}

/**
 * For a box with its button under it, below something you look at while you
 * type: scrolls only as far as it takes to see the button above the keyboard,
 * also when the box grows. `page` goes on the page, `part` around the box and
 * the button, `box` on the box. `toTop` is for when the next thing to type about
 * takes its place: a box that goes away while you are in it does not say so.
 */
export function useButtonInSight(scroller: RefObject<ComponentRef<typeof ScrollView> | null>) {
  const part = useRef<ComponentRef<typeof View>>(null);
  const typing = useRef(false);
  const height = useRef(0);
  const top = useRef(0);
  function show() {
    const page = scroller.current?.getInnerViewRef();
    if (!typing.current || !page) return;
    part.current?.measureLayout(page, (_x, y, _width, its) => {
      const missing = y + its + space.md - height.current;
      if (missing > top.current) scroller.current?.scrollTo({ y: missing, animated: true });
    });
  }
  return {
    page: {
      // The keyboard takes its place by making the page smaller.
      onLayout: ({ nativeEvent }: LayoutChangeEvent) => {
        height.current = nativeEvent.layout.height;
        show();
      },
      onScroll: ({ nativeEvent }: NativeSyntheticEvent<NativeScrollEvent>) => {
        top.current = nativeEvent.contentOffset.y;
      },
      scrollEventThrottle: 16,
    },
    part: { ref: part, onLayout: show },
    box: {
      onFocus: () => {
        typing.current = true;
        show();
      },
      onBlur: () => {
        typing.current = false;
      },
    },
    toTop: () => {
      typing.current = false;
      scroller.current?.scrollTo({ y: 0, animated: false });
    },
  };
}

/** A button under a box, with the space around the two. */
const A_BUTTON = 84;

/**
 * For any other page with boxes to type in. What it gives goes on the page:
 * whichever box is typed in stays in sight above the keyboard, with room for the
 * button under it, also when the box grows. Of a box that is higher than the
 * screen, the line you pressed does. If the box is in a part with
 * `useRoomToType`, that part starts at the top, as far as the box allows. The
 * part asks for that as well, but before the page has made room for the
 * keyboard, and near the end of a page Android then brings the box to the very
 * edge of the keyboard after all. A browser sees to all of it by itself.
 */
export function useBoxInSight(scroller: RefObject<ComponentRef<typeof ScrollView> | null>) {
  const height = useRef(0);
  const top = useRef(0);
  const box = useRef<ReturnType<typeof TextInput.State.currentlyFocusedInput>>(null);
  const boxHeight = useRef(0);
  const pressed = useRef<{ on: unknown; at: number }>({ on: null, at: 0 });
  const line = useRef(0);
  function show(hasGrown = false) {
    const page = scroller.current?.getInnerViewRef();
    if (!page || !box.current || box.current !== TextInput.State.currentlyFocusedInput()) return;
    const part = hasGrown ? undefined : partAround.get(box.current);
    box.current.measureLayout(page, (_x, y, _width, its) => {
      const before = boxHeight.current;
      boxHeight.current = its;
      // Something else on the page changed, or you are further up in a long text.
      if (hasGrown && (its <= before || y + before > top.current + height.current)) return;
      const toButton = y + its + A_BUTTON - height.current;
      // Of a box that is higher than what is left of the screen, its beginning and the line you pressed, until you write on at its end.
      const missing = hasGrown ? toButton : Math.min(toButton, Math.max(y - space.md, y + line.current + A_BUTTON - height.current));
      if (part) part.measureLayout(page, (_left, start) => scroller.current?.scrollTo({ y: Math.max(0, start - space.md, missing), animated: true }));
      else if (missing > top.current) scroller.current?.scrollTo({ y: missing, animated: true });
    });
  }
  return {
    onTouchStart: ({ target, nativeEvent }: GestureResponderEvent) => {
      pressed.current = { on: target, at: nativeEvent.locationY };
    },
    // From one box to the next the keyboard stays, so nothing else would say so.
    onFocus: () => {
      // Nor does a browser know which box that is.
      if (Platform.OS === "web") return;
      box.current = TextInput.State.currentlyFocusedInput();
      line.current = pressed.current.on === box.current ? pressed.current.at : 0;
      show();
    },
    onContentSizeChange: () => show(true),
    // The keyboard takes its place by making the page smaller.
    onLayout: ({ nativeEvent }: LayoutChangeEvent) => {
      height.current = nativeEvent.layout.height;
      show();
    },
    onScroll: ({ nativeEvent }: NativeSyntheticEvent<NativeScrollEvent>) => {
      top.current = nativeEvent.contentOffset.y;
    },
    scrollEventThrottle: 16,
  };
}
