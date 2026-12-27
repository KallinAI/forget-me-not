/** A name or a code, such as "ECONNREFUSED" or "entries_day_idx". Whatever is more than one word is none. */
export const isOneWord = (said: unknown): said is string => typeof said === "string" && /^[\w.:-]{1,80}$/.test(said);

/** The errors behind an error, from the outermost to the one that began it. */
function causesOf(error: unknown): Error[] {
  const causes: Error[] = [];
  for (let one = error; one instanceof Error && causes.length < 4; one = one.cause) causes.push(one);
  return causes;
}

/** What a thing that went wrong is called, on one line. What the database turned down says which table and which rule it was. */
export function kindOf(error: unknown): string {
  const names = causesOf(error).map((one) => {
    const { code, table, constraint } = one as { code?: unknown; table?: unknown; constraint?: unknown };
    return [one.name === "Error" ? one.constructor.name : one.name, code, table, constraint].filter(isOneWord).join(" ");
  });
  return names.join(", because of ") || "something that is no error";
}

/** The first places in the code that it came through. A message can have any words in it, also ones that look like such a line, so that goes first. */
const placesOf = ({ message, stack = "" }: Error): string[] =>
  (stack.includes(message) ? stack.slice(stack.indexOf(message) + message.length) : "")
    .split("\n")
    .filter((line) => /^\s+at .*:\d+:\d+\)?$/.test(line))
    .slice(0, 6);

/**
 * What went wrong, for the server's log: what sort of fault it is, and where in
 * the code. Never its message. The database puts everything into that which was
 * being saved or looked for, and none of it belongs in a log.
 */
export const faultOf = (error: unknown): string => [kindOf(error), ...(error instanceof Error ? placesOf(error) : [])].join("\n");
