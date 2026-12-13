# UI review: 60 things wrong with the first rebuild

Found by re-reading the code and by feeding the page awkward data and odd click orders.

## 20 bugs

| # | What went wrong | Fix |
|---|---|---|
| 1 | A follow-up question reset the calculator on screen: what you had typed was gone | The visual stays mounted across follow-ups |
| 2 | After **New**, the first answer in words showed the last conversation's chart | Visuals only carry over inside one conversation |
| 3 | **Draw again** showed a different answer's visual until the new one started | The visual keeps its place while it is redrawn |
| 4 | **Draw again** lost the visual for good when nothing fitted, and could undo newer changes when it failed | The old visual comes back, and only that one is touched |
| 5 | "Visual removed. Undo" stayed on the page after **New** | It goes with the conversation |
| 6 | Pasting more than 20,000 characters cut the text without a word | Nothing is cut; it says how much to remove |
| 7 | A broken diagram or formula had no **Draw again**, and offered to copy itself | Any visual that can't be shown offers **Draw again** |
| 8 | One bad moment while a visual was arriving left it broken even when the rest came in fine | It tries again with each new piece |
| 9 | Lists in answers had no bullets or numbers | They have them |
| 10 | Screen readers were never told the answer | The finished answer is read out |
| 11 | During long speech, the live words showed the beginning, not what you just said | Shows the latest words |
| 12 | "To talk, add a key" stayed on the page for every later answer | Goes when you type or ask |
| 13 | Selecting text in Settings and letting go outside closed Settings | Only a real click outside closes it |
| 14 | The Settings tabs ignored the arrow keys | Arrow keys, Home and End work |
| 15 | The page scrolled behind an open History or Settings | It stays still |
| 16 | The phone browser's bar ignored the theme chosen in the app | It follows |
| 17 | Values on negative bars sat at the wrong end, on top of the axis | They sit at the bar's end |
| 18 | Long values were cut off beside sideways bars on a phone | Room is measured from the longest value |
| 19 | A table row with a missing cell broke the lines and the alignment | Missing cells are filled in |
| 20 | The first value on a line chart printed on top of the axis numbers | Points start inside the axis |

## 20 bad decisions

| # | What I had decided | Better |
|---|---|---|
| 1 | Enter did nothing while an answer was being written | A new question takes over, and the button turns back into Send as you type |
| 2 | The visual faded to a third and locked while thinking, just when you are asking about it | Stays clear and usable until its replacement starts |
| 3 | A reload deleted everything | History is kept in this browser |
| 4 | Settings, with the theme in it, was off when the server was down | Always opens |
| 5 | On wide screens the header hugged the window's edges, away from the content | Header and content share the same edges |
| 6 | Line charts always started at zero, so a fever looked like a flat line | The axis fits the data when the changes are small |
| 7 | "114,000,000,000" was printed on a bar | "114B" on the chart, the full number on hover and in the table |
| 8 | Model prices were hidden on phones | Shown |
| 9 | Nothing said you were looking at an old answer, or how to get back | A line says so, with Previous, Next and Newest |
| 10 | A follow-up from an old answer reached the agent without that answer | The agent is told what is open |
| 11 | A map with more than four pins had no names until you hovered, so never on a phone | The places are listed under the map; pick one to find it |
| 12 | On a phone, a finger on the map moved the map instead of the page | One finger scrolls the page, two move the map |
| 13 | Clearing History and leaving Settings used the browser's grey pop-ups | Undo for clearing, a question in place for Settings |
| 14 | Dates were printed as 2026-01-01 and the last one was missing | "1 Jan", with both ends named |
| 15 | Thirty short bars went sideways, three screens tall | They stay upright with fewer labels |
| 16 | The largest bar was highlighted even when the story was gains and losses | Gains and losses get two colours |
| 17 | Tall widgets got their own scrollbar inside the page | They take the height they need |
| 18 | "Thinking" looked the same after one second and after one minute | It says when it is taking longer than usual |
| 19 | Errors such as "Out of credit." were dead ends | They say what to do next |
| 20 | Settings claimed GLM costs "about a quarter" of Haiku; its live price says otherwise | No cost claims that the live price can contradict |

## 20 improvements

| # | What is new |
|---|---|
| 1 | **Save image**: charts and diagrams as a PNG, with title and source |
| 2 | **Full screen** for every visual |
| 3 | **Copy answer** |
| 4 | **Edit question**, or press the up arrow in an empty box |
| 5 | Click a column's name to sort a table |
| 6 | Units in the chart's hover box |
| 7 | The browser tab shows your question |
| 8 | History is grouped by conversation and time, and says what kind of visual each answer has |
| 9 | Delete one answer from History, with Undo |
| 10 | Search in History |
| 11 | Wide tables, diagrams and formulas fade at the edge that has more; the Tab key skips them when they fit |
| 12 | Drop a text or CSV file on the page to ask about it |
| 13 | Printing gives the answer alone |
| 14 | The keyboard shortcuts are listed in Settings |
| 15 | On a phone, the keyboard closes after sending, so the answer is visible |
| 16 | Bengali, Tamil, Telugu, Gujarati, Punjabi, Kannada, Malayalam and Odia get the right language tag and line height |
| 17 | The font loads with the page, so the headline doesn't jump |
| 18 | Formulas are read out as maths, not as LaTeX code |
| 19 | An empty table says so |
| 20 | Switch a chart between bars and lines where both make sense |

## How it was checked

All of it in a real browser, with stand-ins for the AI and speech services, except two: bug 8 (I could not make a visual
crash halfway on purpose) and the screen reader items, which were checked in the page's code but not by ear.
