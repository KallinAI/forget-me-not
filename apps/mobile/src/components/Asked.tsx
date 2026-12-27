import type { AskedDTO, AskedKind } from "@forget-me-not/schema";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { StyleSheet, Text, TextInput, View } from "react-native";
import { api } from "@/lib/api";
import { plural } from "@/lib/format";
import { keptWords } from "@/lib/keep";
import { hasMoved, useThereForAMoment } from "@/lib/oneTap";
import { refreshLog } from "@/lib/refresh";
import { space, type Theme, useTheme } from "@/lib/theme";
import { useKeptWords } from "@/lib/useKeptWords";
import { Photos } from "./Photos";
import { Chip, TextLink } from "./ui";

const EXAMPLES: Partial<Record<AskedKind, string>> = {
  who: "Names, like Dana and Sam",
  which: "Their whole name, or who they are",
  where: "The name of the place",
  birthday: "Like March 14, or March 14, 1990",
};

/** Where an answer is kept until it is sent: by what is asked, since the same question can get another id. */
const placeOf = ({ noteId, text }: AskedDTO) => `answer ${noteId} ${text}`;

/**
 * What the assistant wants to know about an entry, one question after the
 * other. The entry is in the log already, so all of them can wait, or be
 * skipped for good.
 */
export function Asked({ questions }: { questions: AskedDTO[] }) {
  const theme = useTheme();
  const styles = makeStyles(theme);
  // An entry that is read again is asked about anew: the same question has another id then, and may no
  // longer be the first one. The one you are answering stays in front, also when you come back to the page.
  const [answering, setAnswering] = useState<{ key: string; id: string; text: string } | null>(() => {
    const begun = questions.find((one) => keptWords(placeOf(one)));
    return begun ? { key: begun.id, id: begun.id, text: begun.text } : null;
  });
  const same = answering && questions.find(({ id, text }) => id === answering.id || text === answering.text);
  const question = same || questions[0];
  if (!question) return null;
  const key = same ? answering.key : question.id;
  const after = questions.length - 1;
  return (
    <View style={styles.block}>
      <Question
        key={key}
        question={question}
        onType={() => setAnswering({ key, id: question.id, text: question.text })}
        onDone={() => setAnswering(null)}
        theme={theme}
      />
      {after > 0 ? <Text style={styles.small}>{plural(after, "more question", "more questions")} after this one.</Text> : null}
    </View>
  );
}

function Question(props: { question: AskedDTO; onType: () => void; onDone: () => void; theme: Theme }) {
  const { question, theme } = props;
  const styles = makeStyles(theme);
  const client = useQueryClient();
  const [typed, type, forget] = useKeptWords(placeOf(question));
  const [picked, setPicked] = useState<string | null>(null);
  const reply = useMutation({
    mutationFn: (answer: string | null) => api.answerQuestion(question.id, answer === null ? { skip: true } : { answer }),
    // Not done before the page has what became of it, so an answered question does not stand there for a moment.
    onSuccess: () => {
      forget();
      return refreshLog(client).then(props.onDone);
    },
    onError: () => setPicked(null),
  });
  const busy = reply.isPending;
  const isNew = !useThereForAMoment();
  useEffect(() => hasMoved, []);

  function answer(value: string) {
    if (busy) return;
    setPicked(value);
    reply.mutate(value);
  }

  return (
    <>
      <Text style={styles.question}>{question.text}</Text>
      {question.photos ? <Photos photos={question.photos} atFirst={4} /> : null}
      {question.choices.length > 0 ? (
        <View style={styles.chips}>
          {question.choices.map(({ value, label }) => (
            <Chip key={value} label={label} selected={picked === value} onPress={() => answer(value)} isNew={isNew} accessibilityLabel={`${question.text} ${label}`} />
          ))}
        </View>
      ) : null}
      {question.typed ? (
        <TextInput
          style={styles.input}
          value={typed}
          onChangeText={(words) => {
            type(words);
            props.onType();
          }}
          onSubmitEditing={() => (typed.trim() ? answer(typed.trim()) : undefined)}
          returnKeyType="done"
          editable={!busy}
          maxLength={500}
          placeholder={EXAMPLES[question.kind] ?? "Your answer"}
          placeholderTextColor={theme.muted}
          accessibilityLabel={question.text}
        />
      ) : null}
      {reply.error ? <Text style={styles.problem}>{reply.error.message}</Text> : null}
      <View style={styles.actions}>
        {question.typed ? <TextLink label="Answer" onPress={() => answer(typed.trim())} disabled={busy || typed.trim() === ""} accessibilityLabel={`Answer: ${question.text}`} /> : null}
        <TextLink label="Skip" onPress={() => reply.mutate(null)} disabled={busy} isNew={isNew} accessibilityLabel={`Skip: ${question.text}`} />
      </View>
    </>
  );
}

function makeStyles(theme: Theme) {
  return StyleSheet.create({
    block: { backgroundColor: theme.background, borderRadius: 12, padding: space.md, gap: space.sm, marginTop: space.sm },
    question: { color: theme.text, fontSize: 16, fontWeight: "600", lineHeight: 22 },
    small: { color: theme.muted, fontSize: 13, lineHeight: 18 },
    chips: { flexDirection: "row", flexWrap: "wrap", gap: space.sm },
    input: {
      borderWidth: 1,
      borderColor: theme.border,
      backgroundColor: theme.surface,
      color: theme.text,
      borderRadius: 12,
      paddingHorizontal: space.md,
      paddingVertical: space.sm + 2,
      fontSize: 16,
    },
    actions: { flexDirection: "row", gap: space.xl },
    problem: { color: theme.danger, fontSize: 15, lineHeight: 21 },
  });
}
