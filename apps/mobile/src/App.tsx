import { useCallback, useEffect, useMemo, useState } from "react";
import {
  BackHandler,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import * as SecureStore from "expo-secure-store";
import { type Account, ApiError, client, errorText, Session } from "./api";
import { AccountAccess } from "./account";
import { CashCollection, Tickets } from "./support";
import { Shop } from "./shop";
import {
  Deliveries,
  DeliveryDetails,
  Inventory,
  OrderDetails,
  Orders,
} from "./operations";
import {
  ActionState,
  Button,
  Card,
  colors,
  DataState,
  Field,
  Heading,
  styles,
  useAction,
} from "./ui";

const tokenKey = "gramsupply.mobile.session";
const anonymous = client();
type Tabs =
  | "products"
  | "saved"
  | "cart"
  | "location"
  | "orders"
  | "inventory"
  | "offers"
  | "deliveries"
  | "support"
  | "cash";
type Tab = { id: Tabs; name: string };
const tabs: Record<Account["user"]["role"], Tab[]> = {
  SHOPKEEPER: [
    { id: "products", name: "Market" },
    { id: "saved", name: "Saved" },
    { id: "cart", name: "Cart" },
    { id: "orders", name: "Orders" },
    { id: "support", name: "Support" },
  ],
  WHOLESALER: [
    { id: "orders", name: "Orders" },
    { id: "inventory", name: "Inventory" },
    { id: "deliveries", name: "Deliveries" },
    { id: "support", name: "Support" },
  ],
  DELIVERY_PERSON: [
    { id: "offers", name: "Offers" },
    { id: "deliveries", name: "Deliveries" },
    { id: "support", name: "Support" },
  ],
  ADMIN: [
    { id: "orders", name: "Orders" },
    { id: "deliveries", name: "Dispatch" },
    { id: "cash", name: "Cash" },
    { id: "support", name: "Support" },
  ],
};

function SignIn({
  onSignIn,
}: {
  onSignIn: (token: string, account: Account) => void;
}) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [challenge, setChallenge] = useState("");
  const [mode, setMode] = useState<"register" | "recover">();
  const action = useAction();
  function submit() {
    void action.run(async () => {
      if (!challenge) {
        const result = await anonymous<{ challenge: string }>(
          "/api/mobile/auth/start",
          { body: { email: email.trim(), password } },
        );
        setChallenge(result.challenge);
        setPassword("");
        return;
      }
      const { token } = await anonymous<{ token: string }>(
        "/api/mobile/auth/verify",
        { body: { challenge, code } },
      );
      const account = await client(token)<Account>("/api/mobile/account");
      await SecureStore.setItemAsync(tokenKey, token);
      onSignIn(token, account);
    });
  }
  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === "ios" ? "padding" : undefined}
      style={styles.screen}
    >
      <ScrollView
        contentContainerStyle={[styles.content, appStyles.login]}
        keyboardShouldPersistTaps="handled"
      >
        <View style={appStyles.brandBlock}>
          <Text style={appStyles.wordmark}>GramSupply</Text>
        </View>
        <Heading
          title={
            mode === "register"
              ? "Create an account"
              : mode === "recover"
                ? "Reset your password"
                : challenge
                  ? "Check your email"
                  : "Sign in"
          }
          description={
            challenge
              ? `Enter the six-digit code sent to ${email.trim()}.`
              : undefined
          }
        />
        {mode ? (
          <AccountAccess
            key={mode}
            mode={mode}
            onBack={() => setMode(undefined)}
          />
        ) : (
          <Card>
            {challenge ? (
              <Field
                label="Email sign-in code"
                value={code}
                onChangeText={setCode}
                maxLength={6}
                keyboardType="number-pad"
                autoComplete="one-time-code"
              />
            ) : (
              <>
                <Field
                  label="Email address"
                  value={email}
                  onChangeText={setEmail}
                  keyboardType="email-address"
                  autoCapitalize="none"
                  autoComplete="email"
                />
                <Field
                  label="Password"
                  value={password}
                  onChangeText={setPassword}
                  secureTextEntry
                  autoComplete="current-password"
                />
              </>
            )}
            <Button
              label={
                action.busy
                  ? "Please wait…"
                  : challenge
                    ? "Verify code"
                    : "Send sign-in code"
              }
              disabled={
                action.busy ||
                (challenge ? !/^\d{6}$/.test(code) : !email.trim() || !password)
              }
              onPress={submit}
            />
            {challenge && (
              <Button
                label="Start over"
                secondary
                disabled={action.busy}
                onPress={() => {
                  setChallenge("");
                  setCode("");
                }}
              />
            )}
            {!challenge && (
              <View style={styles.row}>
                <Button
                  label="Create account"
                  secondary
                  disabled={action.busy}
                  onPress={() => setMode("register")}
                />
                <Button
                  label="Forgot password"
                  secondary
                  disabled={action.busy}
                  onPress={() => setMode("recover")}
                />
              </View>
            )}
            <ActionState {...action} />
          </Card>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

type Detail = { orderId?: string; deliveryId?: string };
function Workspace({
  account,
  logout,
}: {
  account: Account;
  logout: () => Promise<void>;
}) {
  const navigation = tabs[account.user.role];
  const [tab, setTab] = useState<Tabs>(navigation[0].id);
  const [detail, setDetail] = useState<Detail>({});
  const [previous, setPrevious] = useState<Tabs>("products");
  const signOut = useAction();
  const navigate = (to: Tabs) => {
    if (to === "location") setPrevious(tab);
    setTab(to);
    setDetail({});
  };
  const goBack = useCallback(() => {
    if (detail.deliveryId) {
      setDetail((current) => ({ orderId: current.orderId }));
      return true;
    }
    if (detail.orderId) {
      setDetail({});
      return true;
    }
    if (tab === "location") {
      setTab(previous);
      return true;
    }
    return false;
  }, [detail.deliveryId, detail.orderId, previous, tab]);
  useEffect(() => {
    const subscription = BackHandler.addEventListener(
      "hardwareBackPress",
      goBack,
    );
    return () => subscription.remove();
  }, [goBack]);

  let screen;
  const openDelivery = (id: string) =>
    setDetail((current) => ({ ...current, deliveryId: id }));
  if (detail.deliveryId)
    screen = (
      <DeliveryDetails
        key={detail.deliveryId}
        id={detail.deliveryId}
        orderId={detail.orderId}
      />
    );
  else if (detail.orderId)
    screen = (
      <OrderDetails
        key={detail.orderId}
        id={detail.orderId}
        openDelivery={openDelivery}
      />
    );
  else if (tab === "orders")
    screen = <Orders openOrder={(id) => setDetail({ orderId: id })} />;
  else if (tab === "inventory") screen = <Inventory />;
  else if (tab === "support") screen = <Tickets />;
  else if (tab === "cash") screen = <CashCollection />;
  else if (tab === "offers" || tab === "deliveries")
    screen = (
      <Deliveries
        key={tab}
        offers={tab === "offers"}
        openDelivery={openDelivery}
      />
    );
  else
    screen = (
      <Shop
        key={tab}
        mode={tab}
        navigate={navigate}
        openOrders={() => navigate("orders")}
      />
    );

  return (
    <View style={styles.screen}>
      <View style={appStyles.header}>
        <View style={{ flex: 1 }}>
          <Text style={appStyles.wordmark}>GramSupply</Text>
          <Text style={appStyles.name} numberOfLines={1}>
            {account.user.name}
          </Text>
        </View>
        {(detail.orderId || detail.deliveryId || tab === "location") && (
          <Button label="Back" secondary onPress={goBack} />
        )}
        <Button
          label={signOut.busy ? "Signing out…" : "Sign out"}
          secondary
          disabled={signOut.busy}
          onPress={() => void signOut.run(logout)}
        />
      </View>
      {signOut.error && (
        <View style={{ padding: 8 }}>
          <ActionState {...signOut} />
        </View>
      )}
      <View style={{ flex: 1 }}>{screen}</View>
      <View style={appStyles.tabs} accessibilityRole="tablist">
        {navigation.map((item) => (
          <Pressable
            key={item.id}
            accessibilityRole="tab"
            accessibilityState={{ selected: tab === item.id }}
            onPress={() => navigate(item.id)}
            style={[appStyles.tab, tab === item.id && appStyles.selectedTab]}
          >
            <Text
              style={[
                appStyles.tabLabel,
                tab === item.id && { color: colors.green },
              ]}
            >
              {item.name}
            </Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

function Root() {
  const [state, setState] = useState<{ token: string; account: Account }>();
  const [boot, setBoot] = useState({
    loading: true,
    error: undefined as string | undefined,
  });
  const [attempt, setAttempt] = useState(0);
  const dropSession = useCallback(() => {
    setState(undefined);
    void SecureStore.deleteItemAsync(tokenKey).catch(() => undefined);
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    SecureStore.getItemAsync(tokenKey)
      .then(async (token) => {
        if (!token || controller.signal.aborted) return;
        const account = await client(token)<Account>("/api/mobile/account", {
          signal: controller.signal,
        });
        if (!controller.signal.aborted) setState({ token, account });
      })
      .then(() => {
        if (!controller.signal.aborted)
          setBoot({ loading: false, error: undefined });
      })
      .catch((error) => {
        if (controller.signal.aborted) return;
        if (error instanceof ApiError && [401, 403].includes(error.status)) {
          dropSession();
          setBoot({ loading: false, error: undefined });
        } else setBoot({ loading: false, error: errorText(error) });
      });
    return () => controller.abort();
  }, [attempt, dropSession]);
  const token = state?.token;
  const api = useMemo(() => client(token, dropSession), [token, dropSession]);
  async function logout() {
    await api("/api/mobile/auth/logout", { body: {} });
    await SecureStore.deleteItemAsync(tokenKey);
    setState(undefined);
  }
  return (
    <SafeAreaView style={styles.screen}>
      {boot.loading || boot.error ? (
        <View style={styles.content}>
          <Heading title="GramSupply" />
          <DataState
            {...boot}
            retry={() => {
              setBoot({ loading: true, error: undefined });
              setAttempt((value) => value + 1);
            }}
          />
          {boot.error && (
            <Button
              label="Return to sign in"
              secondary
              onPress={() => {
                dropSession();
                setBoot({ loading: false, error: undefined });
              }}
            />
          )}
        </View>
      ) : state ? (
        <Session.Provider
          value={{ api, account: state.account, token: state.token }}
        >
          <Workspace
            key={state.account.user.id}
            account={state.account}
            logout={logout}
          />
        </Session.Provider>
      ) : (
        <SignIn onSignIn={(token, account) => setState({ token, account })} />
      )}
    </SafeAreaView>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <Root />
    </SafeAreaProvider>
  );
}

const appStyles = StyleSheet.create({
  login: { flexGrow: 1, justifyContent: "center", paddingBottom: 50 },
  brandBlock: { backgroundColor: colors.green, borderRadius: 20, padding: 24 },
  wordmark: {
    color: colors.white,
    fontSize: 23,
    fontWeight: "900",
    letterSpacing: -0.6,
  },
  header: {
    backgroundColor: colors.green,
    paddingHorizontal: 16,
    paddingVertical: 12,
    flexDirection: "row",
    gap: 8,
    alignItems: "center",
  },
  name: { color: "#d7e9db", fontSize: 12, marginTop: 2 },
  tabs: {
    backgroundColor: colors.white,
    borderTopWidth: 1,
    borderColor: colors.line,
    flexDirection: "row",
    padding: 6,
    gap: 4,
  },
  tab: {
    flex: 1,
    minHeight: 46,
    justifyContent: "center",
    borderRadius: 10,
    padding: 4,
  },
  selectedTab: { backgroundColor: colors.light },
  tabLabel: {
    textAlign: "center",
    fontSize: 13,
    fontWeight: "700",
    color: colors.muted,
  },
});
