import type { DayPhotosDTO, PhotoRef } from "@forget-me-not/schema";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "./api";
import { refreshEntries, refreshLog } from "./refresh";

/** By then the server has gone over the day once more: who was there, and where, may have come from one of the photos. */
const LOOKED_AGAIN_MS = 6_000;

/** Takes photos off a day, or puts them back on it. `onDone` is called once the day's photos show that. */
export function usePhotosOff(date: string, onDone: (photos: PhotoRef[]) => void) {
  const client = useQueryClient();
  const queryKey = ["photos", date];
  return useMutation({
    mutationFn: ({ photos, off }: { photos: PhotoRef[]; off: boolean }) => api.takePhotosOff(date, { photos: photos.map(({ id }) => id), off }),
    onSuccess: async (_, { photos, off }) => {
      if (off) client.setQueryData<DayPhotosDTO>(queryKey, (was) => was && without(was, photos));
      void refreshLog(client);
      // Which card one belongs on that comes back is for the server to say.
      if (!off) await client.refetchQueries({ queryKey }, { cancelRefetch: false });
      onDone(photos);
      setTimeout(() => void refreshEntries(client), LOOKED_AGAIN_MS);
    },
  });
}

function without(its: DayPhotosDTO, photos: readonly PhotoRef[]): DayPhotosDTO {
  const off = new Set(photos.map(({ id }) => id));
  const stops = its.stops.map((stop) => ({ ...stop, photos: stop.photos.filter(({ id }) => !off.has(id)) }));
  return { ...its, stops: stops.filter((stop) => stop.photos.length > 0), removed: [...its.removed, ...photos] };
}
