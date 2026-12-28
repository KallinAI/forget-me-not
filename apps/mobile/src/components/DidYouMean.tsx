import { StyleSheet, Text, View } from "react-native";
import { useThereForAMoment } from "@/lib/oneTap";
import { space, type Theme, useTheme } from "@/lib/theme";
import { useGoOn } from "@/lib/useYourPlace";
import { Chip } from "./ui";

/**
 * What was typed with a slip put right, where the log has nothing like it. Pressing one looks for that. `isOld` while
 * something else is being looked for already.
 */
export function DidYouMean({ ways, isOld = false, onPick }: { ways: readonly string[]; isOld?: boolean; onPick: (text: string) => void }) {
  const styles = makeStyles(useTheme());
  const goOn = useGoOn(isOld);
  const isNew = !useThereForAMoment(ways.join("\n"));
  return (
    <View style={styles.row}>
      <Text style={styles.text}>Did you mean</Text>
      {ways.map((way) => (
        <Chip
          key={way}
          label={way}
          isNew={isNew || isOld}
          onPress={() => {
            goOn();
            onPick(way);
          }}
        />
      ))}
    </View>
  );
}

function makeStyles(theme: Theme) {
  return StyleSheet.create({
    row: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: space.sm },
    text: { color: theme.muted, fontSize: 15, lineHeight: 21 },
  });
}
