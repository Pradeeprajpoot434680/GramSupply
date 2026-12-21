import { useState } from "react";
import { Linking, Text, View } from "react-native";
import { client, origin, type Role } from "./api";
import {
  ActionState,
  Button,
  Card,
  Field,
  label,
  styles,
  useAction,
} from "./ui";

export function AccountAccess({
  mode,
  onBack,
}: {
  mode: "register" | "recover";
  onBack: () => void;
}) {
  const action = useAction();
  const [form, setForm] = useState({
    email: "",
    name: "",
    phone: "",
    password: "",
    confirmPassword: "",
  });
  const [role, setRole] = useState<Exclude<Role, "ADMIN">>("SHOPKEEPER");
  const [terms, setTerms] = useState(false);
  const signup = mode === "register";
  const change = (key: keyof typeof form) => (value: string) =>
    setForm((current) => ({ ...current, [key]: value }));
  function openPolicy(path: string) {
    void action.run(() => Linking.openURL(origin + path));
  }
  return (
    <Card>
      {signup && (
        <>
          <View style={styles.row}>
            {(["SHOPKEEPER", "WHOLESALER", "DELIVERY_PERSON"] as const).map(
              (item) => (
                <Button
                  key={item}
                  label={label(item)}
                  secondary={role !== item}
                  onPress={() => setRole(item)}
                  disabled={action.busy}
                />
              ),
            )}
          </View>
          <Field
            label="Full name"
            value={form.name}
            onChangeText={change("name")}
            autoComplete="name"
          />
          <Field
            label="Phone number"
            value={form.phone}
            onChangeText={change("phone")}
            keyboardType="phone-pad"
            autoComplete="tel"
          />
        </>
      )}
      <Field
        label="Email address"
        value={form.email}
        onChangeText={change("email")}
        keyboardType="email-address"
        autoCapitalize="none"
        autoComplete="email"
      />
      {signup && (
        <>
          <Field
            label="Password"
            value={form.password}
            onChangeText={change("password")}
            secureTextEntry
            autoComplete="new-password"
          />
          <Field
            label="Confirm password"
            value={form.confirmPassword}
            onChangeText={change("confirmPassword")}
            secureTextEntry
            autoComplete="new-password"
          />
          <View style={styles.row}>
            <Button
              label="Terms"
              secondary
              onPress={() => openPolicy("/terms")}
            />
            <Button
              label="Privacy policy"
              secondary
              onPress={() => openPolicy("/privacy")}
            />
          </View>
          <Button
            label={terms ? "Terms accepted" : "Accept terms and privacy policy"}
            secondary={!terms}
            onPress={() => setTerms(!terms)}
          />
        </>
      )}
      {!signup && (
        <Text style={styles.muted}>
          Open the link from your email to set a new password.
        </Text>
      )}
      <Button
        label={signup ? "Create account" : "Send reset link"}
        disabled={
          action.busy ||
          !form.email.trim() ||
          (signup &&
            (!terms ||
              form.password.length < 12 ||
              form.password !== form.confirmPassword))
        }
        onPress={() =>
          void action.run(
            async () => {
              await client()(`/api/mobile/auth/${mode}`, {
                body: signup ? { ...form, role, terms } : form.email,
              });
              setForm((current) => ({
                ...current,
                password: "",
                confirmPassword: "",
              }));
            },
            signup
              ? "Account created. Check your email or return to sign in."
              : "If the account is eligible, a link will arrive shortly.",
          )
        }
      />
      <ActionState {...action} />
      <Button
        label="Back to sign in"
        secondary
        disabled={action.busy}
        onPress={onBack}
      />
    </Card>
  );
}
