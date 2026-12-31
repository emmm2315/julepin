import { api, type Party, type Profile } from "./shared";

type Info = Pick<Party, "Title" | "Zone" | "Budget" | "Start" | "Note">;
export type Creation = {
  requestID: string;
  details?: Info;
  profile?: Profile;
  remember?: boolean;
};

export function newRequestID() {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (v) =>
    v.toString(16).padStart(2, "0"),
  ).join("");
}

// Replaying the frozen payload keeps a delayed response, browser reload and
// manual retry on the same intent. Starting a new party always gets a new ID.
export async function submitCreation(intent: Creation) {
  await api("/session", undefined, AbortSignal.timeout(10000));
  const details = intent.details
    ? { ...intent.details, Profile: intent.profile }
    : { Example: true };
  return api(
    "",
    { ...details, RequestID: intent.requestID },
    AbortSignal.timeout(15000),
  );
}
