import type { types } from "@slack/bolt";
import { WebClient } from "@slack/web-api";

export const plain = (text: string): types.PlainTextElement => ({ type: "plain_text", text });

export const shipLink = (ts: string): string =>
  `https://hackclub.enterprise.slack.com/archives/${process.env.SHIP_CHANNEL}/p${ts.replace(".", "")}`;

const searcher = new WebClient(process.env.SLACK_USER_TOKEN);

export async function hasPostedBefore(userId: string): Promise<boolean> {
  const result = await searcher.search.messages({
    query: `from:<@${userId}> in:<#${process.env.SHIP_CHANNEL}>`,
    count: 100,
  });
  return result.messages?.matches?.some(match => match.channel?.id === process.env.SHIP_CHANNEL) ?? false;
}

export async function notifyStewards(client: WebClient, text: string): Promise<void> {
  console.log(text);
  try {
    await client.chat.postMessage({
      channel: process.env.STEWARDS_CHANNEL!,
      text,
      unfurl_links: true,
    });
  } catch (error) {
    console.error("Could not notify stewards:", error);
  }
}

export async function deleteMessage(client: WebClient, ts: string, reason: string, thread = false): Promise<boolean> {
  if (!process.env.PROMETHEUS_KEY) {
    await notifyStewards(client, `Prometheus key not set. Can't delete ${shipLink(ts)} for: ${reason}`);
    return false;
  }

  try {
    const response = await fetch(`https://prometheus.hackclub.com/api/v1/${thread ? "threads" : "messages"}/delete`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${process.env.PROMETHEUS_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(thread ? { thread_ts: ts, reason } : { ts, reason }),
    });
    const data: any = await response.json();
    if (typeof data === "object" && data !== null && "ok" in data && data.ok === true) return true;
    await notifyStewards(client, `Prometheus could not delete ${shipLink(ts)}: ${JSON.stringify(data)}`);
  } catch (error) {
    await notifyStewards(client, `Prometheus error deleting ${shipLink(ts)}: ${error}`);
  }
  return false;
}
