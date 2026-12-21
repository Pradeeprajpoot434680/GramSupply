import { useState } from "react";
import { ScrollView, Text, View } from "react-native";
import { useData, useSession } from "./api";
import {
  ActionState,
  Button,
  Card,
  DataState,
  Field,
  Heading,
  label,
  money,
  Pages,
  styles,
  useAction,
} from "./ui";

type Ticket = {
  id: string;
  ticketNumber: string;
  subject: string;
  status: string;
  priority: string;
  description: string;
  assignedAdminId: string | null;
  messages: {
    id: string;
    message: string;
    internal: boolean;
    sender: { name: string };
    hasAttachment: boolean;
  }[];
};
type Cash = {
  id: string;
  amount: string;
  remittedAt: string | null;
  delivery: { deliveryNumber: string };
  deliveryPartner: { name: string };
};

const transitions: Record<string, string[]> = {
  OPEN: ["IN_PROGRESS", "WAITING_FOR_USER", "RESOLVED"],
  IN_PROGRESS: ["WAITING_FOR_USER", "RESOLVED"],
  WAITING_FOR_USER: ["IN_PROGRESS", "RESOLVED"],
  RESOLVED: ["IN_PROGRESS", "CLOSED"],
  CLOSED: [],
};
const categories = [
  "ORDER",
  "PAYMENT",
  "DELIVERY",
  "ACCOUNT",
  "STORE",
  "PRODUCT",
  "REFUND",
  "SETTLEMENT",
  "TECHNICAL",
  "OTHER",
] as const;

export function Tickets() {
  const { api, account } = useSession();
  const admin = account.user.role === "ADMIN";
  const [page, change] = useState(1);
  const [id, select] = useState<string>();
  const [subject, setSubject] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] =
    useState<(typeof categories)[number]>("ORDER");
  const [message, setMessage] = useState("");
  const [reason, setReason] = useState("");
  const [internal, setInternal] = useState(false);
  const tickets = useData<{ items: Ticket[]; hasNext: boolean }>(
    id ? null : `/api/mobile/support?page=${page}`,
  );
  const details = useData<Ticket>(id ? `/api/mobile/support/${id}` : null);
  const action = useAction();
  const ticket = details.data;
  return (
    <ScrollView
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
    >
      <Heading
        title={id ? "Support ticket" : admin ? "Support inbox" : "Support"}
      />
      <DataState {...tickets} retry={tickets.reload} />
      <DataState {...details} retry={details.reload} />
      <ActionState {...action} />
      {id && (
        <Button
          label="All tickets"
          secondary
          onPress={() => {
            select(undefined);
            tickets.reload();
          }}
        />
      )}
      {!id && !admin && (
        <Card>
          <Text style={styles.title}>Create a ticket</Text>
          <View style={styles.row}>
            {categories.map((item) => (
              <Button
                key={item}
                label={label(item)}
                secondary={item !== category}
                onPress={() => setCategory(item)}
              />
            ))}
          </View>
          <Field
            label="Subject"
            value={subject}
            onChangeText={setSubject}
            maxLength={140}
          />
          <Field
            label="Description"
            value={description}
            onChangeText={setDescription}
            multiline
            maxLength={4000}
          />
          <Button
            label="Create ticket"
            disabled={
              action.busy ||
              subject.trim().length < 5 ||
              description.trim().length < 10
            }
            onPress={() =>
              void action.run(async () => {
                const created = await api<{ id: string }>(
                  "/api/mobile/support",
                  { body: { subject, description, category } },
                );
                setSubject("");
                setDescription("");
                select(created.id);
              }, "Ticket created.")
            }
          />
        </Card>
      )}
      {!id && tickets.data?.items.length === 0 && (
        <Text style={styles.muted}>No support tickets.</Text>
      )}
      {tickets.data?.items.map((row) => (
        <Card key={row.id}>
          <Text style={styles.title}>{row.subject}</Text>
          <Text style={styles.text}>
            {label(row.status)} · {row.ticketNumber}
          </Text>
          <Button
            label="Open ticket"
            secondary
            onPress={() => {
              setMessage("");
              setInternal(false);
              select(row.id);
            }}
          />
        </Card>
      ))}
      {!id && (
        <Pages
          page={page}
          next={tickets.data?.hasNext ?? false}
          change={change}
        />
      )}
      {ticket && (
        <>
          <Card>
            <Text style={styles.title}>{ticket.subject}</Text>
            <Text style={styles.muted}>
              {ticket.ticketNumber} · {label(ticket.status)}
            </Text>
            <Text style={styles.text}>{ticket.description}</Text>
          </Card>
          {admin && (transitions[ticket.status]?.length ?? 0) > 0 && (
            <Card>
              <Field
                label="Reason for status change"
                value={reason}
                onChangeText={setReason}
                maxLength={500}
              />
              <View style={styles.row}>
                {transitions[ticket.status].map((status) => (
                  <Button
                    key={status}
                    label={label(status)}
                    secondary
                    disabled={action.busy || reason.trim().length < 3}
                    onPress={() =>
                      void action.run(async () => {
                        await api(`/api/mobile/support/${ticket.id}/manage`, {
                          body: {
                            status,
                            reason,
                            priority: ticket.priority,
                            assignedAdminId: ticket.assignedAdminId,
                          },
                        });
                        setReason("");
                        details.reload();
                      }, "Ticket status updated.")
                    }
                  />
                ))}
              </View>
            </Card>
          )}
          {[...ticket.messages].reverse().map((row) => (
            <Card key={row.id}>
              <Text style={styles.title}>
                {row.sender.name}
                {row.internal ? " · Internal note" : ""}
              </Text>
              <Text style={styles.text}>{row.message}</Text>
              {row.hasAttachment && (
                <Text style={styles.muted}>
                  Attachment available on the website.
                </Text>
              )}
            </Card>
          ))}
          {ticket.status !== "CLOSED" && (
            <Card>
              <Field
                label={internal ? "Internal note" : "Reply"}
                value={message}
                onChangeText={setMessage}
                multiline
                maxLength={4000}
              />
              {admin && (
                <Button
                  label={internal ? "Use public reply" : "Add internal note"}
                  secondary
                  onPress={() => setInternal(!internal)}
                />
              )}
              <Button
                label={internal ? "Save note" : "Send reply"}
                disabled={action.busy || !message.trim()}
                onPress={() =>
                  void action.run(async () => {
                    await api(`/api/mobile/support/${ticket.id}/reply`, {
                      body: { message, internal },
                    });
                    setMessage("");
                    details.reload();
                  }, "Reply saved.")
                }
              />
            </Card>
          )}
        </>
      )}
    </ScrollView>
  );
}

export function CashCollection() {
  const { api } = useSession();
  const [page, change] = useState(1);
  const [selected, select] = useState<string>();
  const action = useAction();
  const rows = useData<{ items: Cash[]; hasNext: boolean }>(
    `/api/mobile/cash?page=${page}`,
  );
  return (
    <ScrollView contentContainerStyle={styles.content}>
      <Heading title="Cash collections" />
      <DataState {...rows} retry={rows.reload} />
      <ActionState {...action} />
      {rows.data?.items.length === 0 && (
        <Text style={styles.muted}>No collections recorded.</Text>
      )}
      {rows.data?.items.map((row) => (
        <Card key={row.id}>
          <Text style={styles.title}>
            {money(row.amount)} ·{" "}
            {row.remittedAt ? "Remitted" : "Held by partner"}
          </Text>
          <Text style={styles.muted}>
            {row.deliveryPartner.name} · {row.delivery.deliveryNumber}
          </Text>
          {!row.remittedAt && (
            <Button
              label={
                selected === row.id
                  ? "Confirm cash received"
                  : "Record remittance"
              }
              secondary={selected !== row.id}
              disabled={action.busy}
              onPress={() => {
                if (selected !== row.id) {
                  select(row.id);
                  return;
                }
                void action.run(async () => {
                  await api(`/api/mobile/cash/${row.id}/remit`, { body: {} });
                  select(undefined);
                  rows.reload();
                }, "Remittance recorded.");
              }}
            />
          )}
        </Card>
      ))}
      <Pages page={page} next={rows.data?.hasNext ?? false} change={change} />
    </ScrollView>
  );
}
