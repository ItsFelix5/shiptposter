# CensorShip

Little Slack app in Bun with @slack/bolt that:

- Listens for new messages in #ship and
  - _Deletes_ messages with neither a link nor an image/video, links to a slop host like lovable and thread broadcasts
  - _Warns_ posts that look AI (2+ string flags), are very short, have no image/video or have no link
  - _Flags_ bot messages to the stewards
  - _Reacts_ with emojis matching keywords in the message, unless the poster turned that off with `/ship-reactions`
- Adds a message shortcut that
  - Reports the message to the channel stewards
  - If a steward uses it, opens a modal with template reasons to rip the thread

First time posters that get a warning get their message removed and are forced to acknowledge the channel rules before reposting.

## Running

Create a slack app using `slack-manifest.yaml` and fill in `.env` based on `.env.example`. Then run:

```sh
bun install
bun run start
```
