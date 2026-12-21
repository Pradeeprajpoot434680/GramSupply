import { useRef, useState, type ReactNode } from "react";
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  type TextInputProps,
} from "react-native";
import { errorText } from "./api";

export const colors = {
  ink: "#182b23",
  muted: "#52655a",
  green: "#18543d",
  light: "#e5efe7",
  paper: "#f5f6ef",
  white: "#ffffff",
  line: "#d8e2d7",
  error: "#9b3028",
};

export const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.paper },
  content: {
    paddingHorizontal: 18,
    paddingTop: 18,
    paddingBottom: 26,
    gap: 14,
  },
  heading: {
    color: colors.ink,
    fontSize: 28,
    fontWeight: "800",
    letterSpacing: -0.8,
  },
  title: { color: colors.ink, fontSize: 17, fontWeight: "700" },
  text: { color: colors.ink, fontSize: 14, lineHeight: 21 },
  muted: { color: colors.muted, fontSize: 14, lineHeight: 21 },
  error: { color: colors.error, fontSize: 14, lineHeight: 21 },
  row: { flexDirection: "row", gap: 8, flexWrap: "wrap", alignItems: "center" },
  spread: {
    flexDirection: "row",
    gap: 10,
    justifyContent: "space-between",
    alignItems: "center",
  },
  card: {
    padding: 15,
    borderRadius: 16,
    gap: 8,
    backgroundColor: colors.white,
    borderColor: colors.line,
    borderWidth: 1,
  },
  input: {
    minHeight: 46,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    backgroundColor: colors.white,
    color: colors.ink,
    fontSize: 16,
  },
  button: {
    backgroundColor: colors.green,
    minHeight: 44,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 10,
    justifyContent: "center",
    alignItems: "center",
  },
  outline: { backgroundColor: colors.light },
  buttonText: {
    color: colors.white,
    fontSize: 14,
    fontWeight: "700",
    textAlign: "center",
  },
});

export function Button({
  label,
  onPress,
  disabled,
  secondary,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  secondary?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        secondary && styles.outline,
        (pressed || disabled) && { opacity: 0.56 },
      ]}
    >
      <Text style={[styles.buttonText, secondary && { color: colors.green }]}>
        {label}
      </Text>
    </Pressable>
  );
}

export function Field({ label, ...props }: TextInputProps & { label: string }) {
  return (
    <View style={{ gap: 5 }}>
      <Text style={styles.text}>{label}</Text>
      <TextInput
        {...props}
        accessibilityLabel={label}
        placeholderTextColor={colors.muted}
        style={styles.input}
      />
    </View>
  );
}

export function Heading({
  title,
  description,
}: {
  title: string;
  description?: string;
}) {
  return (
    <View style={{ gap: 3 }}>
      <Text accessibilityRole="header" style={styles.heading}>
        {title}
      </Text>
      {description && <Text style={styles.muted}>{description}</Text>}
    </View>
  );
}

export function Card({ children }: { children: ReactNode }) {
  return <View style={styles.card}>{children}</View>;
}
export function Notice({ text, error }: { text?: string; error?: boolean }) {
  return text ? (
    <Text
      accessibilityLiveRegion="polite"
      style={error ? styles.error : styles.muted}
    >
      {text}
    </Text>
  ) : null;
}

export function DataState({
  loading,
  error,
  retry,
}: {
  loading: boolean;
  error?: string;
  retry: () => void;
}) {
  if (loading)
    return (
      <ActivityIndicator color={colors.green} accessibilityLabel="Loading" />
    );
  return error ? (
    <Card>
      <Notice text={error} error />
      <Button label="Try again" onPress={retry} secondary />
    </Card>
  ) : null;
}

export function Pages({
  page,
  next,
  change,
}: {
  page: number;
  next: boolean;
  change: (page: number) => void;
}) {
  if (!next && page === 1) return null;
  return (
    <View style={styles.spread}>
      <Button
        label="Previous"
        disabled={page === 1}
        onPress={() => change(page - 1)}
        secondary
      />
      <Text style={styles.muted}>Page {page}</Text>
      <Button
        label="Next"
        disabled={!next}
        onPress={() => change(page + 1)}
        secondary
      />
    </View>
  );
}
export function useAction() {
  const running = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [notice, setNotice] = useState<string>();
  async function run(work: () => Promise<unknown>, success?: string) {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setError(undefined);
    setNotice(undefined);
    try {
      await work();
      setNotice(success);
    } catch (error) {
      setError(errorText(error));
    } finally {
      running.current = false;
      setBusy(false);
    }
  }
  return { busy, error, notice, run };
}

export function ActionState({
  error,
  notice,
}: {
  error?: string;
  notice?: string;
}) {
  return (
    <>
      <Notice text={error} error />
      <Notice text={notice} />
    </>
  );
}

export const money = (value: string | number) =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
  }).format(Number(value));
export const label = (value: string) => {
  const words = value.toLowerCase().replaceAll("_", " ");
  return words.charAt(0).toUpperCase() + words.slice(1);
};
