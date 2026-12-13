# What was wrong with the new UX

A hard look at my own work of 12 December 2026, done the day after. Every bug below was first made to happen in a browser or a
test, then fixed. The behaviour described in [ux-plan.md](ux-plan.md) includes these changes.

## Bugs

Losing the user's work:

1. Two tabs open on one conversation: the second one to save erased the other one's questions.
2. Closing or reloading the tab while an answer was coming lost the question.
3. One damaged conversation in storage made all of History unreadable.
4. Going back to the start page with the browser's Back button erased a half-typed question.
5. **Edit question** replaced a half-typed question without a word.
6. Clicking an answer the AI offered, an example, or **Try again** erased a half-typed question.
7. Sending while offline took the question out of the text box and turned it into a failed answer.
8. Edits in the data grid vanished when an answer changed the same visual.
9. **Leave out** on one of two rows with the same name removed both.
10. Of two dropped files, the second was ignored without a word.

Saying something untrue:

11. Numbers written without spaces ("120,180,240") were read as one number, so every number was called "not yours".
12. A minus that became a plus still counted as your number.
13. "Highlight the Price column" answered "Price highlighted" and highlighted nothing.
14. A table column mixing GB and MB became bars, with 500 MB drawn 250 times taller than 2 GB.
15. Turning a price column into bars lost the ₹.
16. Leaving out one of two equal numbers didn't warn that the sentence above was older.
17. A new question that happened to contain an offered answer ("not 20 years") was filed under the old question.
18. Deleting an answer the AI had asked back about left the first question in storage.

Getting in the way:

19. After Undo, a new change and Undo again, you got a version you had already thrown away.
20. Saving the data grid without changing anything made a new version.
21. **Copy** ignored the order you had sorted a table in, and the order was lost when you switched to bars and back.
22. **Try again** on a failed answer from before a reload kept the failed one too.
23. A search left in History hid answers in **Compare with**, where the search box may not even show.
24. The up arrow skipped follow-ups and brought back an older question.
25. Clicking a chart in the moment before it was drawn threw an error.
26. **Only this** and **Leave out** stayed on screen while the data was being edited, over the Save button.
27. On a phone, the value bubble covered the bar next to the one you tapped.

For people using a keyboard or a screen reader:

28. Focus was lost after the last Undo or Redo, and after Previous or Next.
29. Focus was lost after Only this, Leave out, Highlight and the × next to them.
30. Focus was lost after closing the data grid, closing full screen, and removing a visual.
31. On a phone, the list of a chart's parts could be read out but not used.

## Wrong decisions

32. Reloading sent you to the start page. Now you stay on the same answer.
33. The 51st conversation quietly deleted the oldest. Now nothing is deleted for you; if the browser is full, the app says so.
34. **Clear everything** cleared at once, with six seconds to undo. Now it asks first.
35. A removed visual was gone after six seconds. Now **Put it back** stays in its place.
36. Undo messages left after six seconds, even while you were reading them. Now ten, and they wait while you point at them.
37. Text over 1,200 characters skipped the conversation: no words, no follow-up. Now it goes along as a file.
38. A dropped file was poured into the text box as raw text. Now it is a file above the box, and you write a question about it.
39. Enter in the data grid saved and closed it. Now it goes down a row, as in a sheet.
40. **Previous** crossed into other conversations and ended the current one. Now it stays inside.
41. Previous didn't show on the newest answer, where you need it most.
42. Asking the AI to undo made another version, while the Undo button stepped back. Now both step back.
43. **Edit question** left the old answer beside the new one. Now the new one replaces it, with **Keep both** and Undo.
44. **Show them** threw away your chart and showed a table. Now the numbers are marked on the chart itself.
45. A total worked out from your own numbers was called "not yours". Now it says "worked out from them".
46. An answer in words kept the last visual on the page without saying it was from another question.
47. When the AI asks something back by voice, it only spoke the question. Now it says the answers too.
48. In full screen you could pick parts but do nothing with them.
49. Highlight could be put on but not taken off.
50. Only the AI could sort a chart. Now **Largest first** is in More.
51. "This was written before the numbers changed" was a dead end. Now **Write it again** is next to it.

## Added

52. **Add a file** next to the microphone, so it works on a phone too.
53. Long pasted text becomes a file by itself.
54. The AI can see the start of the file, and the visual is made from all of it, for this question and the next ones.
55. Pick two parts and the app says the difference; pick more and it says the total and the average. No AI, so no mistakes.
56. Shift+click picks everything in between.
57. Ctrl+Z and Ctrl+Shift+Z undo and redo a change to the visual.
58. Press ? for the list of keys.
59. The data grid also edits the title, the unit and the headings.
60. Arrow keys move between cells, and Ctrl+Enter saves.
61. Unsaved edits come back when you open the grid again.
62. **Save as CSV** for charts, tables and maps.
63. **Compare with before** puts a changed visual next to the version it came from.
64. While comparing, picking "Nov" in one chart marks it in the other.
65. A whole conversation can be deleted at once, with Undo.
66. Numbers you say in words ("three hundred and twenty") count as your numbers. English only so far.
67. History's search also finds what is inside a chart or table, and files by name.
68. **Copy image** puts the picture on the clipboard, ready to paste into a chat or a slide.
69. **Compare with before** says what changed: "Dec added. Jul was 120, now 130".
70. Comparing two charts that measure the same thing says both totals.
71. Click the file's name under the question to read it.
72. History shows which file an answer was made from.

## Found while checking the fixes

73. After **Edit question**, clearing the box and asking something else still replaced the old answer.
74. In full screen, the bar for picked parts covered the labels under the chart.
75. Clicking a chart could put a heavy box around the whole visual.
76. **Compare with before** used two scales when the edit had changed the unit.
77. The line with Previous and Next pushed the chart behind the text box. It now shares a line with Copy answer.
78. With few results, History's search box stretched over the whole panel.

## How it was checked

- 84 tests of the web code and 96 of the server. Each rule above that can be tested without a browser has a test.
- Browser scripts for every item above, on top of the earlier ones: voice, demo mode, sandbox, offline, and widths from 320 to
  1440 pixels. I looked at the changed screens on desktop and phone.
- Not checked: a real AI model choosing the new tools, real voices, a real phone, and a real screen reader.
