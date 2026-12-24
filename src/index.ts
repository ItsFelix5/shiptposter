import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { App } from "@slack/bolt";
import { deleteMessage, hasPostedBefore, notifyStewards, plain, shipLink } from "./apis";
import { moderate } from "./moderation";
import REACTIONS from "./reactions";

const { SHIP_CHANNEL = "", STEWARDS_CHANNEL = "" } = process.env;

const app = new App({
  token: process.env.SLACK_BOT_TOKEN,
  socketMode: true,
  appToken: process.env.SLACK_APP_TOKEN,
});

const reported = new Set<string>();
const acknowledged = new Set<string>();

const NO_REACTIONS_FILE = "no-reactions.json";
const noReactions = new Set<string>(
  existsSync(NO_REACTIONS_FILE) ? JSON.parse(readFileSync(NO_REACTIONS_FILE, "utf8")) : [],
);

const suggest = (client: App["client"], user: string, reason: string) =>
  client.chat
    .postEphemeral({
      channel: SHIP_CHANNEL,
      user,
      text:
        "Hey you, yes you! Our clanker has a couple suggestions for your post that perhaps you could still edit into your ship. Keep in mind that low quality ships may be deleted :neocat_shocked:\n" +
        reason,
    })
    .catch(console.error);

app.event("message", async ({ event, client }) => {
  if (event.channel !== SHIP_CHANNEL) return;

  let text = "";
  const walk = (value: unknown): void => {
    if (typeof value === "string") {
      if (value) text += " " + value;
    } else if (Array.isArray(value)) for (const item of value) walk(item);
    else if (value && typeof value === "object")
      for (const key of [
        "text",
        "url",
        "elements",
        "fields",
        "blocks",
        "pretext",
        "title",
        "title_link",
        "fallback",
        "original_url",
      ])
        walk(Reflect.get(value, key));
  };

  if ("text" in event) walk(event.text);
  if ("blocks" in event) walk(event.blocks);
  if ("attachments" in event) walk(event.attachments);

  const ts = event.subtype === "message_changed" ? event.message.ts : event.ts;
  const userId = "user" in event ? event.user : undefined;
  if (userId && stewards.includes(userId)) return;
  const verdict = moderate(event, text);

  switch (verdict.action) {
    case "flag":
      await notifyStewards(client, verdict.reason + ` (${shipLink(ts)})`);
      break;
    case "warn":
      if (userId) await suggest(client, userId, verdict.reason);
      break;
    case "delete":
    case "soft": {
      const newcomer = !!userId && !acknowledged.has(userId) && !(await hasPostedBefore(userId));
      if (verdict.action === "soft" && !newcomer) {
        if (userId) await suggest(client, userId, verdict.reason);
        break;
      }
      if (!(await deleteMessage(client, ts, verdict.reason)) || !newcomer) return;
      await client.chat
        .postEphemeral({
          channel: SHIP_CHANNEL,
          user: userId,
          text: "Welcome to #ship",
          blocks: [
            {
              type: "section",
              text: {
                type: "mrkdwn",
                text: `Hmmm, hi there... I don't think I recognise your face.
Welcome to #ship! This channel was made for sharing the coolest most awesomest projects you built yourself! This can be anything from a personal website to doom running on your toothbrush (or something idk) to the evil murder robot you just put together (wait... where did it go? :neocat-ohno:) as long as you put some proper thought in it yourself and you are proud of it (no asking AI "make me a billion dollar AI SaaS, make no mistakes" :claw'd:, AI is allowed as long as you worked hard on it yourself).
A good post should include: what your project is/does, why you made it and how, what you used and how we can use it. Ideally this should also include an image or video and links to the code and a hosted demo or download page.
Oh and one last thing: *DO NOT USE AI TO WRITE THESE POSTS*. We are all human here (I hope). This isn't a sales pitch. You are showing off something *you* made and we wanna hear it! Not a soulless summary by a clanker.
Now go forth and ship :D`,
              },
            },
            {
              type: "actions",
              elements: [{ type: "button", action_id: "ack_rules", text: plain("Got it"), style: "primary" }],
            },
          ],
        })
        .catch(console.error);
      return;
    }
  }

  const isReply = "thread_ts" in event && !!event.thread_ts && event.thread_ts !== ts;
  if (userId && !isReply && !noReactions.has(userId)) {
    for (const name of Object.entries(REACTIONS)
      .filter(([k]) => new RegExp(k.length < 5 ? `(?<!\\w)${k}(?!\\w)` : k, "i").test(text))
      .map(([, emoji]) => emoji)) {
      try {
        await client.reactions.add({ channel: SHIP_CHANNEL, timestamp: ts, name });
      } catch (error) {
        console.error(`Could not react with :${name}:`, error);
      }
    }
  }
});

const TEMPLATES = {
  "Off topic":
    "Hey there! This channel is only for sharing finished projects you made. Please go to #lounge for chatting, #present for ads and #help to get help!",
  "Already posted recently":
    "Heyo! It seems like this project was already posted here recently. Please only send new projects and very large updates you worked very long on.",
  Thread: "Please use :thread: threads to reply",
  "AI post":
    "Hi, please write your message without AI. We want to hear what YOU made and how you did it, not a soulless AI summary. Even if you aren't great at English a human written post is much better than something fully written by AI. This isn't a sales pitch, you are showing off your project to technical people. You can look around to see what a good post looks like but ideally it includes a description, the journey, technologies used, links to try it out and an image or video",
  "Too short":
    "Howdy, your message was removed from #ship because its a bit to short, please tell us more about what it is, how you made it, what you used, how to use it, an image/video and whatever else your heart desires.",
  "Root message deleted": "Root message deleted, cleaning up thread :blobhaj_knife:",
  "Non technical/not yours":
    "Hello, this channel is only for technical projects you made yourself. This can be a website, a robot, a game or whatever but it must be something technical you built and are proud of.",
  "AI slop/No creative input":
    "Hey there! Your message was removed because your project seems to be mostly with AI generated without much creative input from you. It's fine to use AI but it should help you write code faster, not do all the thinking and creating for you. This channel is about showing off what YOU made, and we wanna see your ideas, effort and creativity!",
};

app.shortcut({ type: "message_action", callback_id: "report_ship" }, async ({ shortcut, ack, respond, client }) => {
  await ack();
  if (shortcut.channel.id !== SHIP_CHANNEL)
    return void respond({ response_type: "ephemeral", text: "Only works in #ship." });
  const threadTs = shortcut.message.thread_ts;
  if (typeof threadTs === "string" && threadTs !== shortcut.message.ts)
    return void respond({ response_type: "ephemeral", text: "Only works on posts, not replies." });

  if (stewards.includes(shortcut.user.id)) {
    await client.views.open({
      trigger_id: shortcut.trigger_id,
      view: {
        type: "modal",
        callback_id: "delete_post",
        private_metadata: shortcut.message.ts,
        title: plain("EVIL CENSORSHIP MENU"),
        submit: plain("DELETE!!!!"),
        close: plain("nvm"),
        blocks: [
          {
            type: "section",
            text: {
              type: "mrkdwn",
              text: (shortcut.message.text || "No text in message.").slice(0, 2900),
            },
          },
          {
            type: "input",
            block_id: "reason",
            label: plain("Why?"),
            element: {
              type: "radio_buttons",
              action_id: "reason",
              options: Object.keys(TEMPLATES).map(key => ({ text: plain(key) })),
            },
          },
          {
            type: "alert",
            text: {
              type: "mrkdwn",
              text: "power and responsibility or smth. this can't be undone",
              verbatim: false,
            },
            level: "warning",
          },
        ],
      },
    });
    return;
  }

  if (!reported.has(shortcut.message.ts)) {
    reported.add(shortcut.message.ts);
    await notifyStewards(client, `${shipLink(shortcut.message.ts)} reported by <@${shortcut.user.id}>`);
  }
  await respond({ response_type: "ephemeral", text: "Reported, thanks!" });
});

app.view({ type: "view_submission", callback_id: "delete_post" }, async ({ view, ack, body }) => {
  await ack();
  const selected = view.state.values.reason?.reason?.selected_option?.text.text;
  if (!view.private_metadata || !selected || !(selected in TEMPLATES)) return;
  await deleteMessage(app.client, view.private_metadata, TEMPLATES[selected as keyof typeof TEMPLATES], true);
  console.log(`<@${body.user.id}> deleted ${(view.blocks[0] as any).text.text}: ${selected}`);
});

app.command("/ship-reactions", async ({ command, ack, respond }) => {
  await ack();
  const disabled = !noReactions.delete(command.user_id);
  if (disabled) noReactions.add(command.user_id);
  writeFileSync(NO_REACTIONS_FILE, JSON.stringify([...noReactions]));
  await respond({
    response_type: "ephemeral",
    text: disabled
      ? "Okay, no more emoji reactions on your ships. Run `/ship-reactions` again if you miss them."
      : "Emoji reactions are back on for your ships!",
  });
});

app.action("ack_rules", async ({ ack, respond, body }) => {
  await ack();
  acknowledged.add(body.user.id);
  await respond({ replace_original: true, text: "Aye aye. Repost when it's shipshape." });
});

app.error(async error => {
  console.error(error);
  await notifyStewards(app.client, `Shiptposter error: ${error}`);
});

let stewards: string[] = [];
try {
  stewards = (await app.client.conversations.members({ channel: STEWARDS_CHANNEL, limit: 200 })).members ?? [];
  console.log(`Loaded ${stewards.length} stewards`);
} catch (error) {
  console.error(`Could not load members of ${STEWARDS_CHANNEL}:`, error);
}
await app.start();
console.log("deleting all messages...");
