# UX plan

> The page is now a scrolling chat: [chat-plan.md](chat-plan.md) replaces what is said here about one answer at a time,
> the headline question and History. Everything about visuals still holds.

How the app behaves. How it looks is in [ui-plan.md](ui-plan.md). Drawn mainly from the UX report in `docs/research/`,
checked against what the app really does. What I got wrong the first time is in [ux-review.md](ux-review.md).

## The idea

**An answer is something you work on, not a message you scroll past.**

Until now the app did two steps: ask, see. Anything after that was a new question and a new drawing. The full loop is:

> **Ask → See → Point → Change → Check → Keep**

## 1. Point at it

Saying "the third bar from the left" is slow and easy to get wrong.

- Click or tap a bar, a point on a line, a table row, a box in a diagram or a pin. It shows above the text box, for
  example "Nov: 390". Pick several; click again to drop one; Esc drops them all.
- The next question, typed or spoken, is about what you picked.
- Three buttons sit next to it: **Only this**, **Leave out**, **Highlight**. They work at once, with no AI, also in full screen.
- Pick two numbers and the app says the difference. Pick more and it says the total and the average.
- Shift+click picks everything in between.
- With a keyboard: Tab to the chart, arrow keys to move, Enter to pick.
- The text box says this is possible ("or click a bar to ask about it") until you have done it once.

## 2. Change it in place

- "Make it a line chart", "leave out July" and "sort it" change the visual on the page. The heading stays your original
  question. Before, the heading became "make it a line chart" and History filled up with commands.
- Simple changes are made by the app, not rewritten by the AI. They take no drawing time, and the numbers cannot drift.
- Bigger changes are redrawn by the AI. The old version stays up until the new one is complete, and stays if it fails.
- Every change is a version, with **Undo** and **Redo** next to what changed. The sentence above goes back with it.
  Ctrl+Z works too, and so does asking for it. As anywhere else, a new change after Undo drops what was undone.
- If you change the numbers and the sentence above is older, the page says so, and **Write it again** gets a new one.

## 3. Check it

- **The app counts.** It compares every number in a chart or table with what you typed or said. "2 of 5 numbers didn't
  come from you", and **Show them** outlines which ones, on the chart itself. This does not rely on the AI being honest about itself.
- A total or an average of your own numbers is "worked out from them", not doubted.
- **Edit data** opens the numbers as a grid. Fix one, add or delete a row, change the title, or paste cells from
  a sheet. Enter goes down a row. Edits you did not save are there when you open it again, and the AI cannot change a visual
  while you are editing it.
- If the AI had to assume something ("20 years, 8.5% interest"), the visual says so under its title.
- Guesses are labelled as the AI's estimate.
- If a question could mean different things, the AI asks one short question with two or three answers to click. The same
  goes for numbers it cannot know: paste yours, or see an estimate.

## 4. Compare two

**Compare** puts a second answer's visual next to this one (under it on a phone). Two charts of the same kind and unit
share one scale, so their bars can be compared by eye. Questions then cover both, and
picking "Nov" in one marks it in the other. **Compare with before** does the same with an earlier version of one visual.

## 5. While you wait

| Time | What you see |
|---|---|
| At once | Your question, above the text box, with "Thinking". The answer on the page stays, and still works |
| When there is something to show | The page turns to the new answer, or the visual changes in place |
| While drawing | What is being drawn and how far it is: "Drawing a bar chart, 3 bars so far" |
| After 10 seconds | It says it is slow. You can stop it, or read earlier answers; it tells you when the new one is ready |

## 6. Talk, dictate, type

- **Dictate** writes your words into the text box so you can fix a number or a name before sending. **Talk** is the live
  conversation. They are separate buttons.
- Typing during a conversation turns the microphone off until you send, so it does not hear the keys.
- Leaving the tab puts the microphone on hold. It never listens to a page you are not looking at.

## 7. Give it a file

- Add, drop or paste a .csv or a text. It shows above the text box and goes along with your question. Long pasted text
  becomes a file by itself.
- The AI sees how the file starts. The visual is made from all of it, up to 16,000 characters; beyond that, the first lines
  that fit, and the app says how many.
- Later questions in the conversation can still use it, and its numbers count as yours.

## 8. Come back to it

- Opening an old answer puts you back in that conversation. Follow-ups join it, and the AI knows what was said.
- The browser's Back and Forward buttons move between answers. **Previous** and **Next** do the same within a conversation.
- Reloading keeps you on the same answer. An answer that was still coming is kept as stopped, with **Try again**.
- Editing a question replaces its answer, once the new one is there. **Keep both** and Undo are offered.
- Two tabs on one conversation never overwrite each other: both are kept.
- The app never deletes a conversation by itself. A removed visual leaves **Put it back** in its place.
- The start page shows your last three conversations in place of the examples, once you have some.
- A question you had not sent yet survives a reload.
- One line on the start page says what the app can do.

## What I left out, and why

| The report suggests | Choice |
|---|---|
| A chat column taking 30% of the screen, and a strip of thumbnails | Left out. You chose one answer at a time, and History, Back and Compare do the same jobs |
| Grey placeholder shapes while loading | Left out. It also says they can make waits feel longer. The old answer stays up instead |
| "Checking sources…" and numbered citations | Left out. The app does not search the web, so they would be invented |
| Dragging across a chart to pick a range | Pick several marks instead. It works the same with a finger and a keyboard |
| Suggested follow-up questions | Left out. They are filler; picking part of the visual offers real actions |
| A Hindi version of the buttons and labels | Not yet. Answers already come in your language. The wording needs a Hindi speaker to check it |
| Picking parts of a formula or a widget | Not yet. A widget is sealed off from the page for safety, so the page cannot see inside |
