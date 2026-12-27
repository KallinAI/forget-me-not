import Storage from "expo-sqlite/kv-store";

/**
 * What the app keeps on the phone for itself. It is opened here, before anybody asks for something.
 * Left to the first one who does, somebody who waits for it and somebody who does not can open it
 * at the same moment, and then neither gets what is in there.
 */
try {
  Storage.getLengthSync();
} catch {
  // Whoever asks next tries again.
}

export default Storage;
