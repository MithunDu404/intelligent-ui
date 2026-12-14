# Audit of the whole app, December 2026

Found by reading all of the code, by walking every screen and every kind of visual at six sizes in both themes, and by a second model's review. Each line was confirmed in the code or on the screen before it was changed, and all are fixed unless it says otherwise.

## How it looks (41)

1. On a phone an answer with code was wider than the screen and cut off, its text too.
2. A chat name too long for the top bar cut the marks below Bengali and Hindi letters.
3. The same letters were cut in a collapsed question and in map labels.
4. Hindi and Bengali lines lost their extra height inside chat text.
5. A long first-page name (a connector's) ran out of the page.
6. A large photo with a see-through background sat on a white block wider than itself.
7. Printing from the dark theme gave dark charts on dark paper.
8. Print kept the faded edges of wide tables and code.
9. Print showed buttons that do nothing on paper (zoom, sliders, pick bar, message, map controls).
10. Timeline bars were too pale to see their ends.
11. The part of a sound still to come was nearly invisible.
12. Notes of a chord were too pale against the sheet.
13. In full screen a visual kept rounded corners at the screen's edge.
14. The frame around a focused video was cut off.
15. Focus rings were black in five places and blue everywhere else.
16. Switched-off switches, lists, boxes and selects looked the same as working ones.
17. Buttons that can't be used still underlined when pointed at.
18. A pressed switch, the open chat, the bubble and marked rows could not be told apart in Windows high contrast.
19. Dialog titles were larger than the size in `docs/look.md`.
20. A chosen model was bolder than the look allows.
21. Six small texts were 12 or 12.5 px, under the 13 px minimum.
22. The hint in the empty text box was cut in the middle of a letter on narrow phones.
23. What a tool does was cut after one line with no way to read the rest.
24. Keys, facts and the foot of Settings squeezed their text instead of wrapping.
25. In Settings on the narrowest phone, Save fell onto a line of its own.
26. The list of keys did not fit a narrow phone.
27. Labels of two key combinations ran into their meaning.
28. On a low window the channels left no room for the chats.
29. The open menu of the sidebar could lie under other things.
30. A menu near the top or left edge opened outside the window.
31. Sideways bars below zero drew their value over the name.
32. The right side of a bar chart without labels kept empty room.
33. A long title and its unit ran out of a saved picture.
34. A molecule with long labels was drawn wider than its room.
35. Numbers on the x axis lay under those of the y axis.
36. Dates on a timeline overlapped when they were years apart.
37. A long row name in a narrow timeline ran off the edge.
38. Words on pie and Gantt diagrams had too little contrast.
39. Countries cut by the edge of the globe showed stray lines.
40. The arrow to the end of the chat lay over the boxes while editing data.
41. Styles for a tag that no longer exists were still there.

## How it works for people (50)

42. Keyboard focus fell back to the top of the page whenever the used button went away.
43. Menus could not be walked with the arrow keys.
44. Esc could stay stuck in Settings after one refusal.
45. Chrome could close Settings past the question about unsaved changes.
46. Enter sent a question that was over the length limit.
47. The Stop button vanished as soon as a new question was typed.
48. Nothing showed that a conversation by voice was starting.
49. Examples, choices and Try again failed with no reason when offline.
50. Rewording a question while offline lost the old answer.
51. When the server came back, the page did not notice until it was reloaded.
52. Check again gave no sign that it was checking.
53. Deleting a second chat took away the undo of the first.
54. The message with Undo ran out while the pointer was on it.
55. Undo after Delete all left out what was still being drawn.
56. Delete all did not say that it covers every channel.
57. A key was removed with no question asked.
58. A memory note was forgotten with no way back.
59. Memory and Connectors were blank while loading.
60. Memory and Connectors could not be tried again after an error.
61. Memory kept pointing at a channel that was gone.
62. An error about one thing overwrote the error about another.
63. An error stayed after its cause was gone.
64. Leaving a chat while changing a question kept the old answer hidden.
65. Parts picked in one chat were sent along with a question in another.
66. The compare window stayed open over another chat.
67. Clearing the text box ended the editing of a question.
68. Starting a new chat from the keyboard did not put the cursor in the box.
69. Hiding the sidebar lost the keyboard's place.
70. Ctrl+Z did nothing in full screen.
71. Other keys worked behind a visual in full screen.
72. Pressing Yes twice could count twice.
73. A channel that is switched off or failing looked like any other.
74. The number of chats found was not told to screen readers.
75. A failed step sounded the same as one done for screen readers.
76. A finished answer and its status were read as one.
77. Buttons to delete and rename did not say which chat.
78. On touch many buttons were under 44 px: switches, links, sliders, lists, tables, code lines, map zoom.
79. With a mouse many buttons were under 24 px: table heads, table rows, code lines.
80. Hints said "Point at" on phones, where nothing can be pointed at.
81. Shift and click did not pick a range in diagrams.
82. Dragging from a fixed point of a drawing did nothing instead of moving the view.
83. A 3D view or globe could go on turning after the mouse had left.
84. A curve that goes round could not be walked with the keys.
85. A plot's reading of y was rounded by the steps of x.
86. The tappable area of a timeline event was smaller than its text.
87. The button of a table row with no name had no name for screen readers.
88. Only this and Leave out were offered where they would leave nothing to draw.
89. A row with no value in the data editor was refused with no mark on it.
90. Stopping a sound early showed an error.
91. "Loading of a photo" never ended when its address was refused.

## Faults underneath (56)

92. One damaged chat blanked the whole page.
93. A chat with an unexpected shape was loaded as if it were fine.
94. A damaged place, file or channel list in the browser stopped the page from starting.
95. A chat that found no room in the browser was counted as saved.
96. A question could be asked in the channel of the chat left behind.
97. The view did not follow a chat that another tab had moved.
98. Two visuals made by hand could get the same place in the chat.
99. An agent that was stopped could still finish its task and write.
100. Deleted questions still counted as proof when numbers were checked.
101. Files of deleted questions were still offered to the agent.
102. The agent stayed in the channel of an app that was removed.
103. A damaged `memory.json` or `connectors.json` was a bare crash with no words.
104. Two connectors could have one name, and nobody could tell their channels apart.
105. A check of a connector could overwrite changes made meanwhile.
106. The sign-in's own questions were counted as the app's answers.
107. An app that first answered 401 and then worked was shown as needing a sign-in.
108. An old key was still sent after signing in.
109. Two requests at once could pass the limit on how often.
110. That limit could crash when its list emptied.
111. Two changes to the keys at once could lose one.
112. Spoken text could pass its limit when requests ran side by side.
113. Spoken text that failed was still counted.
114. A broken answer from the speech service left the connection open.
115. An unreadable answer from Deepgram was a crash.
116. A strange Host header was a crash.
117. A cost that arrived in two pieces was read from its first piece alone.
118. YouTube being down was taken as a good key.
119. "Graph of costs" was drawn as cos(x).
120. "Plot of logistics" was drawn as a logarithm.
121. An answer with braces in its first words was not found.
122. A second try of a visual could grow without end.
123. A model that never answered held the request for ten minutes.
124. Hindi and Bengali searches for photos were cut at vowel signs.
125. A photo or video with no size was a crash.
126. The reason why a video was not found named the wrong place.
127. A route with more than eight stops lost some without a word.
128. A flow that goes round crashed the chart while it was being drawn.
129. The model was not asked again for a visual with numbers that can't be drawn.
130. Parts with the same name in a treemap shared their children.
131. Points straight across the earth had no flight line.
132. A map over the date line was split in two.
133. An empty molecule was drawn with endless size.
134. Absolute bars inside brackets were refused in formulas.
135. A plot with its limits swapped was empty.
136. A mark outside what a formula allows was drawn at a place that is none.
137. A drawing whose points can't be placed was an empty frame.
138. A fixed point could be moved by an old drag.
139. A widget could grow for ever, or stop short of its height.
140. A message that was not JSON from YouTube was an error.
141. Copy and CSV took the raw data in place of what is shown.
142. "2 lakh", "3 cr" and "5 thousand" were sorted as 2, 3 and 5.
143. Numbers in Hindi and Bengali digits were not numbers.
144. "Model 5 Pro" counted as the number 5.
145. Very small numbers were shown as 0.
146. Names of dates that came twice were left in their raw form.
147. Leaving out points left a line with nothing in it.

## What was missing, now there (18)

148. Rename a chat.
149. Find a chat by the name it was given.
150. Save a copy of every chat to a file.
151. Put such a copy back, in this browser or another.
152. Say how many chats could not go into the copy.
153. Change a memory note.
154. Bring back a note just forgotten.
155. Rename a connector.
156. Search the tools of a connector that has many.
157. Set what all its tools may do at once.
158. Ctrl+Shift+O for a new chat.
159. Ctrl+B for the sidebar.
160. The list of keys in Settings too.
161. Copy a question.
162. See when a question was asked.
163. Undo for what was typed, when editing puts it aside.
164. Channels say when they need attention.
165. Hints for a model's own name in Settings.

## Looked at and left as it is

- A line of code on a phone is 30 px high, not 44: code would fall apart otherwise. The link to OpenStreetMap is as high as its text.
- Molecules, photos and videos were tried with stand-in data only, not with their real services.
- Voice was covered by its tests, not by speaking.
