import type { types } from "@slack/bolt";

export type Verdict =
  | { action: "ignore" }
  | { action: "flag"; reason: string }
  | { action: "delete"; reason: string }
  | { action: "soft"; reason: string }
  | { action: "warn"; reason: string };

const IGNORE: Verdict = { action: "ignore" };

// todo: things like streamlit.app, localhost, or onecompiler.com are most likely also not good but not per se vibecoded
const SLOP_HOSTS = [
  "lovable.app",
  "lovable.dev",
  "base44.app",
  "bolt.new",
  "bolt.host",
  "v0.app",
  "v0.dev",
  "appdeploy.ai",
  "emergent.sh",
  "same.new",
  "rocket.new",
  "trickle.so",
  "create.xyz",
  "softgen.ai",
];

const AI_TELLS = [
  "delve into",
  "isn't just",
  "it's not just",
  "not just a",
  "game-changer",
  "game changer",
  "game-changing",
  "in today's fast-paced",
  "look no further",
  "at its core",
  "testament to",
  "pave the way",
  "unlock the",
  "elevate your",
  "seamless",
  "revolutioniz",
  "cutting-edge",
  "whether you're a",
  "say goodbye to",
  "embark on",
  "dive into",
  "harness the power",
  "robust",
  "leverage",
  "furthermore",
  "moreover",
  "additionally",
  "comprehensive",
  "intricate",
  "underscores",
  "showcases",
  "vibrant",
  "boasts",
  "meticulous",
  "innovative",
  "empower",
  "fosters",
  "myriad",
  "plethora",
  "in conclusion",
  "pivotal",
  "crucial",
  "excited to share",
  "excited to announce",
  "let's dive in",
  "ever-evolving",
  "landscape of",
  "stands as a",
  "serves as a",
  "it's worth noting",
  "the world of",
  "level up",
  "supercharge",
  "transformative",
  ":sparkles:",
  ":dizzy:",
  ":magic_wand:",
  ":robot_face:",
  ":brain:",
  ":bulb:",
  ":dart:",
  ":pushpin:",
  ":white_check_mark:",
  ":zap:",
  ":star2:",
  ":jigsaw:",
  ":chart_with_upwards_trend:",
  ":mag:",
  ":trophy:",
  ":rocket:",
  ":tada:",
  ":link:",
  ":computer:",
  ":globe_with_meridians:",
  ":iphone:",
  ":wrench:",
  ":gear:",
  ":wave:",
  "–",
  "—",
];

export function moderate(event: types.MessageEvent, text: string): Verdict {
  const { subtype } = event;

  if (
    event.subtype === "thread_broadcast" ||
    (event.subtype === "message_changed" && event.message?.subtype === "thread_broadcast")
  )
    return { action: "delete", reason: "Please don't send to channel!" };
  if (subtype?.startsWith("channel_") || subtype?.startsWith("group_") || subtype?.startsWith("message_"))
    return IGNORE;
  if ("thread_ts" in event && event.thread_ts) return IGNORE;
  // I have used a bot before to show off something cool (fd deleted it), just flag
  if (subtype === "bot_message") return { action: "flag", reason: "Bot message" };
  if (subtype && subtype !== "file_share")
    return { action: "delete", reason: `Message subtype ${subtype} not allowed. dm felix if his code sucks` };

  if (!text)
    return { action: "delete", reason: "No text in message? Please include a description of your project and repost!" };

  if (SLOP_HOSTS.some(host => text.includes(host)))
    return {
      action: "delete",
      reason:
        "Howdy, unfortunately #ship doesn't allow projects hosted on vibecoding platforms although we'd be glad to accept any human made, organically grown projects you may smash together in the future.",
    };

  const hasMedia = !!(
    event.files?.some(file => file.mimetype?.startsWith("image/") || file.mimetype?.startsWith("video/")) ||
    event.attachments?.some(attachment => attachment.image_url || attachment.thumb_url) ||
    event.blocks?.some(block => block.type === "image")
  );
  const hasLink = /https?:\/\//.test(text);

  if (!hasLink && !hasMedia)
    return {
      action: "delete",
      reason:
        "Hold up cowboy! Not so fast. This channel is for sharing projects you finished. Make sure to include at least one link in your post. You should include both a demo anyone in the channel can use if possible and a link to the source code or the sources of whatever else witchcraft your project is composed of :wizardgnome:.",
    };

  const issues: string[] = [];
  if (!hasLink)
    issues.push(
      "Consider adding a link to a demo and the source code so others can try it and see how it works.",
    );
  // If it has a custom emoji it's most likely not AI
  const pending: any[] = [...(event.blocks ?? [])];
  while (pending.length > 0) {
    const value = pending.pop();
    if (Array.isArray(value)) pending.push(...value);
    else if (value["type"] === "emoji" && !("unicode" in value)) break;
    else if (typeof value === "object") pending.push(...Object.values(value));
    if (!pending.length && AI_TELLS.filter(tell => text.includes(tell)).length >= 2)
      issues.push(
        "This reads like AI wrote it according to a cheap check. Tell us in your own words. If this isn't true and you just write like that then you can ignore this but please don't let AI write your ship for you, even if you are not a native English speaker.",
      );
  }

  if (
    text
      .replace(/<https?:\/\/[^|>]+(?:\|([^>]+))?>/g, (_, label) => label || " ")
      .replace(/<[@#!][^>]+>/g, " ")
      .replace(/\s+/g, " ")
      .trim().length < 100
  )
    issues.push(
      "Your message is a bit on the short side :P consider adding a description of what it is, how it works and telling us a bit about your journey.",
    );

  const tips = hasMedia
    ? []
    : ["Adding a screenshot, photo or video makes your project a whole lot easier to ingest."];

  if (issues.length > 0) return { action: "soft", reason: [...issues, ...tips].join("\n") };
  return tips.length > 0 ? { action: "warn", reason: tips.join("\n") } : IGNORE;
}
