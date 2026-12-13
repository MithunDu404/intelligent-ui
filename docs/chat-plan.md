# Chat plan

Intelligent UI is a chatbot. You type or talk, and it answers in words, with a visual, or with both, whichever answers best.
This replaces the "one answer at a time" page of [ui-plan.md](ui-plan.md). The colours, type and chart style there still hold,
and so does what you can do with a visual ([ux-plan.md](ux-plan.md)).

## Words, a visual, or both

| The question | The answer | Example |
|---|---|---|
| Is about why, how, what it means, or is small talk | Words, as long as they need to be | "Why is the sky blue?" |
| Has numbers, places, steps or a comparison to see, and something to say about it | The point in words, the visual, then the rest in words if there is more | "How did my signups do?" |
| Asks for a thing | The visual alone, without a filler sentence | "Make an EMI calculator" |

- The AI decides, with these rules in its instructions (`SYSTEM_PROMPT` in `web/src/agent.ts`).
- Words and visuals stand in the order they were written, so text can come before and after a chart.
- When you are talking, a visual always comes with one short spoken line, so there is never silence.

## The page

| Part | What it is |
|---|---|
| Sidebar | New chat, your chats (latest used first, by day), search, Settings. It folds away, and is a drawer on a phone |
| Conversation | Your message on the right in a quiet box. The answer below it on the page itself, full width, no box, no avatar |
| Text box | At the bottom: add a file, dictate, talk, send. While you talk, the sound line moves inside it |

- **Scrolling:** a new question goes to the top of the window and the answer fills in under it. The page does not chase the text
  while you read. A button goes to the end when there is more below.
- **Changing a visual:** it moves down to the new reply. Its old place keeps one line that leads to it, so there is one copy.
- **Undo, Edit data and picking** work where the visual stands.
- **Edit a message:** that answer and everything after it are replaced. They come back if the new one fails, and Undo brings
  them back too.
- **Compare:** the second visual opens next to the first, in its reply.
- **Old chats:** opening one tells the AI what was said in it, up to 12,000 characters.

## Left out

| Idea | Why |
|---|---|
| Boxes around the answers, avatars, sparkles | They add nothing, and they are what makes chatbots look alike |
| Follow-up questions to click | Filler. Picking part of a chart offers real actions |
| Renaming chats | Not yet. The first question is the name |
