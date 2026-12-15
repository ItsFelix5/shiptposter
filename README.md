# CensorShip

Little Slack app in Bun with @slack/bolt that:

- Listens for new messages in #ship and
  - _Deletes_ messages without a link, links to a slop host like lovable and thread broadcasts
  - _Soft deletes_ posts that look AI (2+ string flags), are very short or have no image/video
  - _Flags_ bot messages to the stewards
  - _Reacts_ with emojis matching keywords in the message
- Adds a message shortcut that
  - Reports the message to the channel stewards
  - If a steward uses it, opens a modal with template reasons to rip the thread

A soft delete sends the author hints on how to improve it. First time posters get their message removed are forced to acknowledge the channel rules before reposting.

## Running

Create a slack app using `slack-manifest.yaml` and fill in `.env` based on `.env.example`. Then run:

```sh
bun install
bun run start
```
